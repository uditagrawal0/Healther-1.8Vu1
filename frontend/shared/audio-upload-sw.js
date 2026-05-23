/**
 * Background Service Worker for audio chunk uploads.
 *
 * Listens for `sync` events tagged 'healther-audio-drain'. The main-thread
 * AudioCaptureSession registers this tag whenever it queues a chunk; if the
 * browser supports BackgroundSync the SW drains the queue even when the
 * page is closed. If not supported, the main thread drains and this SW is
 * just a no-op safety net.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('sync', (event) => {
  if (event.tag !== 'healther-audio-drain') return;
  event.waitUntil(drainAll());
});

async function drainAll() {
  try {
    const db = await openDb();
    const sessions = await new Promise((resolve) => {
      const tx = db.transaction('sessions', 'readonly');
      const req = tx.objectStore('sessions').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
    for (const s of sessions) {
      const chunks = await getChunks(db, s.sessionId);
      for (const c of chunks) {
        if (c.status === 'uploaded') continue;
        const fd = new FormData();
        fd.set('sessionId', s.sessionId);
        fd.set('index', String(c.index));
        fd.set('encounterId', s.encounterId || '');
        fd.set('sessionType', s.sessionType || 'opd-intake');
        fd.set('blob', c.blob, `chunk-${c.index}.webm`);
        try {
          const r = await fetch('/api/v1/shared/audio/chunk', { method: 'POST', body: fd });
          if (r.ok) await markUploaded(db, c);
        } catch (_) {}
      }
    }
  } catch (_) {}
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('healther-audio-queue', 1);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function getChunks(db, sessionId) {
  return new Promise((resolve) => {
    const tx = db.transaction('chunks', 'readonly');
    const idx = tx.objectStore('chunks').index('bySession');
    const req = idx.getAll(IDBKeyRange.only(sessionId));
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}
function markUploaded(db, chunk) {
  return new Promise((resolve) => {
    const tx = db.transaction('chunks', 'readwrite');
    tx.objectStore('chunks').delete([chunk.sessionId, chunk.index]);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
