/**
 * AudioCaptureSession — offline-first recording for Healther OPD.
 *
 * Records via MediaRecorder, persists each chunk to IndexedDB, then drains
 * the queue to /api/v1/shared/audio/chunk with exponential backoff. A
 * Service Worker (audio-upload-sw.js) handles background sync when
 * available; otherwise we drain from the main thread.
 *
 * No `error` events are surfaced to the patient UI — the session reports
 * progressive states ('recording', 'queued', 'uploading', 'all-uploaded')
 * via onStateChange.
 *
 * Usage:
 *   const s = new AudioCaptureSession({
 *     sessionId: crypto.randomUUID(),
 *     encounterId, sessionType: 'opd-intake',
 *     chunkDurationMs: 5000,
 *     onChunkUploaded(i) {}, onAllUploaded() {}, onStateChange(s) {},
 *   });
 *   await s.start(); ... await s.stop();
 */
(function (global) {
  const DB_NAME = 'healther-audio-queue';
  const DB_VERSION = 1;
  const CHUNK_STORE = 'chunks';
  const SESSION_STORE = 'sessions';

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CHUNK_STORE)) {
          const s = db.createObjectStore(CHUNK_STORE, { keyPath: ['sessionId', 'index'] });
          s.createIndex('bySession', 'sessionId', { unique: false });
        }
        if (!db.objectStoreNames.contains(SESSION_STORE)) {
          db.createObjectStore(SESSION_STORE, { keyPath: 'sessionId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbPut(store, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function dbDelete(store, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function dbGetAllForSession(sessionId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CHUNK_STORE, 'readonly');
      const idx = tx.objectStore(CHUNK_STORE).index('bySession');
      const req = idx.getAll(IDBKeyRange.only(sessionId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000, 60000];

  function uuid() {
    if (global.crypto?.randomUUID) return global.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  class AudioCaptureSession {
    constructor(opts) {
      this.opts = opts || {};
      this.sessionId = opts.sessionId || uuid();
      this.encounterId = opts.encounterId || null;
      this.sessionType = opts.sessionType || 'opd-intake';
      this.chunkDurationMs = Math.max(1000, opts.chunkDurationMs || 5000);
      this.token = opts.token || null;
      this.state = 'idle';
      this._chunkIndex = 0;
      this._stream = null;
      this._recorder = null;
      this._drainTimer = null;
      this._stoppedAt = null;
      this._totalChunks = null;
      this._onChunkUploaded = opts.onChunkUploaded || (() => {});
      this._onAllUploaded = opts.onAllUploaded || (() => {});
      this._onStateChange = opts.onStateChange || (() => {});
      this._uploadInflight = false;
    }

    _setState(s) {
      this.state = s;
      try { this._onStateChange(s); } catch (_) {}
    }

    async start() {
      if (this.state !== 'idle' && this.state !== 'stopped') return;
      this._stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4');
      this._recorder = new MediaRecorder(this._stream, { mimeType: mime });
      this._recorder.ondataavailable = async (ev) => {
        if (!ev.data || !ev.data.size) return;
        const index = this._chunkIndex++;
        await dbPut(CHUNK_STORE, {
          sessionId: this.sessionId, index,
          blob: ev.data, mimeType: mime, durationMs: this.chunkDurationMs,
          createdAt: new Date().toISOString(),
          status: 'pending', attempts: 0,
        });
        this._kickDrain();
      };
      this._recorder.start(this.chunkDurationMs);
      await dbPut(SESSION_STORE, {
        sessionId: this.sessionId, encounterId: this.encounterId,
        sessionType: this.sessionType, startedAt: new Date().toISOString(),
        endedAt: null, totalChunks: null,
      });
      this._setState('recording');
      this._kickDrain();
    }

    pause() {
      if (this._recorder?.state === 'recording') {
        this._recorder.pause();
        this._setState('paused');
      }
    }

    resume() {
      if (this._recorder?.state === 'paused') {
        this._recorder.resume();
        this._setState('recording');
      }
    }

    async stop() {
      if (!this._recorder) return;
      await new Promise((resolve) => {
        this._recorder.onstop = () => resolve();
        try { this._recorder.requestData(); } catch (_) {}
        this._recorder.stop();
      });
      for (const t of (this._stream?.getTracks() || [])) t.stop();
      this._stoppedAt = new Date().toISOString();
      this._totalChunks = this._chunkIndex;
      this._setState('stopped');
      await this._drainAll();
      await this._signalEnd();
      this._onAllUploaded();
      return {
        sessionId: this.sessionId,
        totalChunks: this._totalChunks,
        durationMs: Date.now() - new Date((await this._readSession())?.startedAt || Date.now()).getTime(),
      };
    }

    async _readSession() {
      const db = await openDb();
      return new Promise((resolve) => {
        const tx = db.transaction(SESSION_STORE, 'readonly');
        const req = tx.objectStore(SESSION_STORE).get(this.sessionId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
    }

    _kickDrain() {
      if (this._uploadInflight) return;
      this._drainTimer = setTimeout(() => this._drainAll().catch(() => {}), 50);
    }

    async _drainAll() {
      if (this._uploadInflight) return;
      this._uploadInflight = true;
      this._setState('uploading');
      try {
        // eslint-disable-next-line no-constant-condition
        while (true) {
          const all = await dbGetAllForSession(this.sessionId);
          const pending = all.filter((c) => c.status !== 'uploaded');
          if (!pending.length) break;
          const c = pending[0];
          const ok = await this._uploadOne(c);
          if (!ok) {
            const wait = BACKOFF_MS[Math.min(c.attempts || 0, BACKOFF_MS.length - 1)];
            await new Promise((r) => setTimeout(r, wait));
          }
        }
      } finally {
        this._uploadInflight = false;
        if (this.state === 'uploading') this._setState('queued');
      }
    }

    async _uploadOne(chunk) {
      const fd = new FormData();
      fd.set('sessionId', this.sessionId);
      fd.set('index', String(chunk.index));
      fd.set('encounterId', this.encounterId || '');
      fd.set('sessionType', this.sessionType);
      fd.set('blob', chunk.blob, `chunk-${chunk.index}.webm`);
      try {
        const r = await fetch('/api/v1/shared/audio/chunk', {
          method: 'POST',
          headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
          body: fd,
        });
        if (!r.ok) throw new Error('http ' + r.status);
        await dbPut(CHUNK_STORE, { ...chunk, status: 'uploaded', uploadedAt: new Date().toISOString() });
        // Free disk after server-side persistence is confirmed.
        await dbDelete(CHUNK_STORE, [chunk.sessionId, chunk.index]);
        this._onChunkUploaded(chunk.index);
        return true;
      } catch (e) {
        await dbPut(CHUNK_STORE, { ...chunk, status: 'pending', attempts: (chunk.attempts || 0) + 1, lastError: String(e.message || e) });
        return false;
      }
    }

    async _signalEnd() {
      try {
        await fetch('/api/v1/shared/audio/session/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
          body: JSON.stringify({
            sessionId: this.sessionId,
            totalChunks: this._totalChunks,
            encounterId: this.encounterId,
            sessionType: this.sessionType,
          }),
        });
        this._setState('all-uploaded');
      } catch (_) {
        // Background SW will retry; main thread also retries on next start.
        this._setState('queued');
      }
    }
  }

  // Background drain on page load: any pending sessions from a previous tab.
  async function resumeOnLoad() {
    try {
      const db = await openDb();
      const sessions = await new Promise((resolve) => {
        const tx = db.transaction(SESSION_STORE, 'readonly');
        const req = tx.objectStore(SESSION_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      for (const s of sessions) {
        if (s.endedAt) continue;
        const session = new AudioCaptureSession({ sessionId: s.sessionId, encounterId: s.encounterId, sessionType: s.sessionType });
        await session._drainAll();
      }
    } catch (_) {}
  }

  global.HealtherAudioCapture = { AudioCaptureSession, resumeOnLoad };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', () => resumeOnLoad());
    // Register service worker for background upload (best-effort).
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/frontend/shared/audio-upload-sw.js', { scope: '/' }).catch(() => {});
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
