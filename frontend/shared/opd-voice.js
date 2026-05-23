/**
 * opd-voice.js — OPD's voice / STT client.
 *
 * Same wire patterns the IPD `Live Capture.html` uses, packaged so the
 * design-system JSX (intake-step-2.jsx, consult-live.jsx) can drop in a
 * single hook and get:
 *
 *   • live waveform from AnalyserNode.getByteFrequencyData()
 *   • mic states (idle / recording / paused / processing / done)
 *   • pulse ring animation hooks (driven by RAF when level > threshold)
 *   • interim transcript ticker (Deepgram WebSocket, `is_final: false`)
 *   • final settle (Deepgram `is_final: true`)
 *   • offline-first IndexedDB chunk persistence with background upload
 *     (reuses the existing AudioCaptureSession in audio-capture.js)
 *   • chunked-REST fallback when WebSocket is blocked
 *
 * Exposed:
 *
 *   const session = OPDVoice.create({
 *     encounterId, sessionType: 'opd-intake'|'opd-consult',
 *     speaker: 'Doctor'|'Patient',
 *     onLevel: (n01) => …,          // 0..1, ~60Hz from RAF
 *     onInterim: (text) => …,       // partial transcript
 *     onFinal: (text, meta) => …,   // finalized phrase
 *     onState: (state) => …,        // idle|recording|paused|processing|done|error
 *     onError: (err) => …,
 *   });
 *
 *   await session.start();
 *   session.pause();
 *   session.resume();
 *   await session.stop();           // returns full transcript + audio meta
 */
(function (g) {
  'use strict';

  // ── Deepgram streaming URL builder (mirrors IPD live capture) ───────
  function buildDeepgramWsUrl(keyterms) {
    const params = new URLSearchParams({
      // Keep these in lockstep with IPD `Live Capture.html`.
      // Do not force `encoding` / `sample_rate` here: MediaRecorder sends a
      // WebM/Opus container, and the working IPD path lets Deepgram detect it.
      model: 'nova-3',
      language: 'multi',
      punctuate: 'true',
      smart_format: 'true',
      numerals: 'true',
      diarize: 'false',
      utterances: 'true',
      interim_results: 'true',
      vad_events: 'true',
      filler_words: 'false',
      profanity_filter: 'false',
      endpointing: '600',
      utterance_end_ms: '1200',
    });
    (keyterms || []).forEach((k) => params.append('keyterm', k));
    return `wss://api.deepgram.com/v1/listen?${params.toString()}`;
  }

  async function getDeepgramToken() {
    const r = await fetch('/api/v1/stt/deepgram-token?ttl=30');
    if (r.status === 503) {
      const e = new Error('STT_NOT_CONFIGURED');
      e.code = 'NOT_CONFIGURED';
      throw e;
    }
    if (!r.ok) throw new Error('deepgram-token failed: ' + r.status);
    return r.json();
  }

  // ── AnalyserNode → RAF level loop ────────────────────────────────
  function attachAnalyser(stream, onLevel) {
    const AC = g.AudioContext || g.webkitAudioContext;
    if (!AC) return { stop() {} };
    const ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf;
    let alive = true;
    function tick() {
      if (!alive) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length / 255;
      try { onLevel && onLevel(Math.min(1, avg * 1.6)); } catch (e) {}
      raf = g.requestAnimationFrame(tick);
    }
    tick();
    return {
      stop() {
        alive = false;
        cancelAnimationFrame(raf);
        try { src.disconnect(); } catch (e) {}
        try { ctx.close(); } catch (e) {}
      },
    };
  }

  // ── Session ──────────────────────────────────────────────────────
  function create(opts = {}) {
    const o = Object.assign({
      encounterId: null,
      sessionType: 'opd-intake',
      speaker: 'Patient',
      lang: (g.OPDBridge?.lang) || 'en',
      onLevel: () => {},
      onInterim: () => {},
      onFinal: () => {},
      onState: () => {},
      onError: () => {},
    }, opts);

    let state = 'idle';
    let stream = null;
    let recorder = null;
    let ws = null;
    let analyser = null;
    let chunks = [];
    let finalSegments = [];
    let pendingInterim = '';
    let upload; // AudioCaptureSession instance for offline-first storage
    let useStreaming = true;
    let startedAtMs = 0;
    let wsOpened = false;

    function setState(s) { state = s; try { o.onState(s); } catch (e) {} }
    function waitForWsOpen(socket, ms = 1800) {
      return new Promise((resolve) => {
        if (!socket) return resolve(false);
        if (socket.readyState === WebSocket.OPEN) return resolve(true);
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          socket.removeEventListener('open', onOpen);
          socket.removeEventListener('error', onError);
          resolve(ok);
        };
        const onOpen = () => finish(true);
        const onError = () => finish(false);
        socket.addEventListener('open', onOpen);
        socket.addEventListener('error', onError);
        setTimeout(() => finish(socket.readyState === WebSocket.OPEN), ms);
      });
    }

    // ─── prewarm ──────────────────────────────────────────────────
    // Open the microphone + cache a Deepgram token BEFORE the user taps
    // record. The patient triggers this implicitly by landing on Step 1,
    // which calls `session.prewarm()` once on mount. After that the
    // first record tap reuses the warm `stream`/`tokenCache`, dropping
    // the visible `connecting` phase from ~1.3s → <250ms.
    //
    // Safe to call repeatedly: subsequent invocations are no-ops while
    // the stream is alive. We deliberately don't open the WebSocket
    // here — Deepgram closes idle sockets in ~10s, which would defeat
    // the purpose; instead we fetch the token (which IS cacheable)
    // and let `start()` open the WS at the exact moment we need it.
    let warmStream = null;
    let warmToken = null;
    let warmTokenAt = 0;
    async function prewarm() {
      if (state !== 'idle') return false;
      let ok = true;
      try {
        if (!warmStream) {
          warmStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        }
      } catch (e) {
        // Permission not granted yet — fail soft. The user will see the
        // real prompt on the first tap. Don't flip state to 'error' for
        // a pre-warm failure; the UI shouldn't show a red anything.
        ok = false;
      }
      try {
        // Cache the Deepgram short-lived token (good for ~60s). If the
        // patient sits on the page longer than the TTL, `start()` re-
        // fetches; no harm done.
        if (!warmToken || (Date.now() - warmTokenAt) > 45000) {
          warmToken = await getDeepgramToken();
          warmTokenAt = Date.now();
        }
      } catch (e) {
        ok = false;
      }
      return ok;
    }

    async function start() {
      if (state !== 'idle') return;
      setState('processing');
      startedAtMs = Date.now();
      try {
        // Reuse the pre-warmed mic stream if one is alive. Otherwise
        // request now — which prompts for permission the first time.
        if (warmStream && warmStream.active) {
          stream = warmStream;
          warmStream = null;
        } else {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        }
      } catch (e) {
        setState('error');
        o.onError(new Error('Microphone permission denied: ' + e.message));
        return;
      }
      analyser = attachAnalyser(stream, o.onLevel);

      // 1) Try streaming Deepgram. Reuse the prewarmed token if it's
      //    still fresh — Deepgram tokens last about 60 seconds. Step
      //    pages call `OPDVoice.getDeepgramToken()` on mount and stash
      //    the result on `OPDVoice.__warmToken` so this branch hits
      //    immediately without an HTTP round-trip.
      try {
        const warm = g.OPDVoice && g.OPDVoice.__warmToken;
        const fresh = warm && (Date.now() - warm.at) < 45000 ? warm.tok : null;
        const localFresh = (warmToken && (Date.now() - warmTokenAt) < 45000) ? warmToken : null;
        const tok = fresh || localFresh || await getDeepgramToken();
        // Single-use: clear after consuming so the next session re-fetches.
        if (fresh && g.OPDVoice) g.OPDVoice.__warmToken = null;
        ws = new WebSocket(buildDeepgramWsUrl(tok.keyterms), ['bearer', tok.access_token]);
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => { wsOpened = true; };
        ws.onmessage = (ev) => {
          try {
            const m = JSON.parse(ev.data);
            if (m.type === 'Results') {
              const alt = m.channel?.alternatives?.[0];
              if (!alt) return;
              const t = (alt.transcript || '').trim();
              if (!t) return;
              if (m.is_final) {
                finalSegments.push({ text: t, ts: new Date().toISOString(), conf: alt.confidence ?? null, speaker: o.speaker });
                pendingInterim = '';
                try { o.onFinal(t, { confidence: alt.confidence, speaker: o.speaker }); } catch (e) {}
              } else {
                pendingInterim = t;
                try { o.onInterim(t); } catch (e) {}
              }
            }
          } catch (e) {}
        };
        ws.onerror = (e) => {
          // Fall back to chunked REST if the socket fails before it opens.
          if (!wsOpened) useStreaming = false;
          else o.onError(new Error('Deepgram websocket error'));
        };
        ws.onclose = () => { ws = null; };
      } catch (e) {
        // Streaming not available → fall back to chunked REST.
        useStreaming = false;
      }

      // 2) MediaRecorder feeds both: (a) Deepgram WS when up, (b) IndexedDB
      //    via AudioCaptureSession for the offline-first persistence path.
      try {
        recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      } catch (e) {
        try { recorder = new MediaRecorder(stream); } catch (e2) {
          setState('error');
          o.onError(new Error('MediaRecorder unsupported: ' + e2.message));
          return;
        }
      }

      // Offline-first chunk store (kept regardless of streaming success).
      if (g.AudioCaptureSession && o.encounterId) {
        try {
          upload = new g.AudioCaptureSession({
            sessionType: o.sessionType,
            encounterId: o.encounterId,
            speaker: o.speaker,
          });
          await upload.start();
        } catch (e) { /* not fatal */ }
      }

      recorder.ondataavailable = (ev) => {
        if (!ev.data || ev.data.size === 0) return;
        chunks.push(ev.data);
        if (useStreaming && ws && ws.readyState === WebSocket.OPEN) {
          ev.data.arrayBuffer().then((buf) => {
            try { ws.send(buf); } catch (e) {}
          });
        }
        if (upload) {
          try { upload.pushChunk(ev.data); } catch (e) {}
        }
      };

      recorder.onstart = () => setState('recording');
      recorder.onpause = () => setState('paused');
      recorder.onresume = () => setState('recording');
      recorder.onstop = () => { /* stop handled in stop() */ };

      // Wait briefly for the live socket so the first words are not silently
      // dropped. If it cannot open, keep recording and use REST fallback on stop.
      if (useStreaming && ws) {
        const opened = await waitForWsOpen(ws);
        if (!opened) useStreaming = false;
      }
      // 250ms timeslice → keeps Deepgram interim ticker responsive.
      recorder.start(250);
    }

    function pause() {
      if (recorder && recorder.state === 'recording') recorder.pause();
    }
    function resume() {
      if (recorder && recorder.state === 'paused') recorder.resume();
    }

    async function stop() {
      if (!recorder) return { transcript: '', durationMs: 0, segments: [], audioBlob: null, audioUrl: null };
      setState('processing');
      // Drain the recorder.
      await new Promise((resolve) => {
        recorder.onstop = () => resolve();
        try { recorder.stop(); } catch (e) { resolve(); }
      });
      // Drain Deepgram (give it 1s to flush finals).
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'Finalize' })); } catch (e) {}
        await new Promise((r) => setTimeout(r, 800));
        try { ws.close(); } catch (e) {}
      }
      // Stop analyser & mic.
      if (analyser) analyser.stop();
      if (stream) stream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });

      // If streaming didn't yield any finals (or it never connected), fall
      // back to chunked-REST transcription on the buffered blob.
      let transcript = finalSegments.map((s) => s.text).join(' ').trim();
      let durationMs = Math.max(0, Date.now() - startedAtMs);
      const audioBlob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null;
      const audioUrl = audioBlob ? URL.createObjectURL(audioBlob) : null;
      if (!transcript && audioBlob) {
        try {
          const fd = new FormData();
          fd.append('audio', audioBlob, 'capture.webm');
          fd.append('encounterId', o.encounterId || '');
          fd.append('sessionType', o.sessionType);
          fd.append('speaker', o.speaker);
          const r = await fetch('/api/v1/shared/audio/transcribe', { method: 'POST', body: fd });
          if (r.ok) {
            const j = await r.json();
            transcript = j.transcript || '';
            durationMs = j.durationMs || durationMs;
            if (transcript) try { o.onFinal(transcript, { confidence: j.confidence || null, speaker: o.speaker, fallback: 'chunked-rest' }); } catch (e) {}
          }
        } catch (e) {}
      }

      // Finalize offline-first session.
      let media = null;
      if (upload) {
        try { media = await upload.finalize({ transcript }); } catch (e) {}
      }

      setState('done');
      const out = {
        transcript,
        durationMs,
        segments: finalSegments,
        media,
        audioBlob,
        audioUrl,
      };
      // Reset for next use
      recorder = null; ws = null; analyser = null; stream = null; chunks = []; finalSegments = []; pendingInterim = ''; startedAtMs = 0; state = 'idle';
      return out;
    }

    return {
      start, pause, resume, stop, prewarm,
      get state() { return state; },
      get pendingInterim() { return pendingInterim; },
    };
  }

  g.OPDVoice = { create, buildDeepgramWsUrl, getDeepgramToken };
})(typeof window !== 'undefined' ? window : globalThis);
