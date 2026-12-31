/* CAMERA INTELLIGENCE VIEW (2026-12-30) — click a camera, get the feed
   full-screen with an on-device detection overlay: boxes, labels,
   counts. Detection runs in a Web Worker on the USER's machine
   (cam-detect-worker.js, YOLOX-Nano via ONNX Runtime Web); frames are
   fetched through the catalog allowlist relay (/api/camframe,
   /api/camstream) so the canvas can read their pixels. Detection only —
   objects, never identity (see cam-detect-core.js).

   Board contract: the view is a fixed overlay ABOVE the board. The map
   is never touched; opening records the board-side state it must hand
   back (the preview card, if one was open) and closing restores it —
   the in-route persistent-state pattern. Removable: delete this file +
   camview.css + cam-detect-*.js + the board.html tags and the
   cam-card expand button. */
(function () {
  'use strict';
  const D = window.CICamDetect;
  if (!D) return;
  const $id = id => document.getElementById(id);
  const SNAP_MS = 5000, SAMPLE_MS = 600;

  let state = D.initialState();
  let els = null;
  let worker = null, workerStatus = 'idle', awaiting = false; // idle | starting | ready | failed
  let snapTimer = null, sampleTimer = null, ageTimer = null;
  let hls = null;
  let sampleTimes = [];        // rolling window of completed analyses (fps)
  let prevDets = [], nextTrackId = 1;
  let destroyed = false;
  const stats = { opens: 0, frames: 0, analyses: 0, lastInferMs: null, provider: null, fps: 0, lastCamera: null };

  /* ---------------- DOM ---------------- */
  function build() {
    const root = document.createElement('section');
    root.id = 'camview'; root.hidden = true;
    root.innerHTML =
      '<div class="cv-stage" id="cv-stage">' +
        '<canvas id="cv-frame" class="cv-media" hidden></canvas>' +
        '<video id="cv-video" class="cv-media" hidden playsinline muted controls crossorigin="anonymous"></video>' +
        '<canvas id="cv-overlay" class="cv-canvas" hidden></canvas>' +
        '<div class="cv-nofeed" id="cv-nofeed" hidden><div class="cv-nofeed-title">NO LIVE FEED</div>' +
          '<div class="cv-nofeed-sub" id="cv-nofeed-sub"></div></div>' +
        '<div class="cv-stagechip" id="cv-chip"><span class="dot"></span><span id="cv-chip-text">CAMERA</span></div>' +
        '<button type="button" class="cv-close" id="cv-close" aria-label="Close camera view">✕</button>' +
      '</div>' +
      '<aside class="cv-panel">' +
        '<span class="micro-label">Road camera · Intelligence view</span>' +
        '<div class="cv-name" id="cv-name">—</div>' +
        '<div class="cv-meta" id="cv-meta"></div>' +
        '<div class="cv-sec"><span class="micro-label">Feed</span>' +
          '<div class="cv-row" id="cv-mode-row"></div>' +
          '<div class="cv-row"><span class="cv-mono" id="cv-age">no frame analyzed yet</span></div>' +
          '<div class="cv-row"><span class="cv-note" id="cv-feed-note"></span></div>' +
        '</div>' +
        '<div class="cv-sec"><span class="micro-label">Detection · on-device</span>' +
          '<div class="cv-row"><label class="cv-switch"><input type="checkbox" id="cv-detect-toggle" checked><span class="cv-track"></span></label>' +
            '<span class="cv-note" id="cv-model-status">Detection off</span></div>' +
          '<div class="cv-row"><span class="cv-note">Confidence</span>' +
            '<input type="range" class="cv-slider" id="cv-threshold" min="10" max="90" step="5" value="30">' +
            '<span class="cv-mono" id="cv-threshold-val">0.30</span></div>' +
          '<div class="cv-row"><button type="button" class="cv-btn" id="cv-pause">PAUSE ANALYSIS</button>' +
            '<span class="cv-mono" id="cv-infer"></span></div>' +
          '<div class="cv-counts" id="cv-counts"></div>' +
          '<div id="cv-dets"></div>' +
          '<div class="cv-note" id="cv-track-note"></div>' +
        '</div>' +
        '<div class="cv-info"><b>On-device detection — objects only, no identification.</b> ' +
          'Frames are analyzed in your browser by an open-source model (YOLOX-Nano, Apache-2.0); nothing is uploaded. ' +
          'No faces, no plates, no tracking of people between cameras.</div>' +
      '</aside>';
    document.body.appendChild(root);
    els = {
      root, stage: $id('cv-stage'), frame: $id('cv-frame'), video: $id('cv-video'),
      overlay: $id('cv-overlay'), nofeed: $id('cv-nofeed'), nofeedSub: $id('cv-nofeed-sub'),
      chip: $id('cv-chip'), chipText: $id('cv-chip-text'),
      name: $id('cv-name'), meta: $id('cv-meta'), modeRow: $id('cv-mode-row'),
      age: $id('cv-age'), feedNote: $id('cv-feed-note'),
      toggle: $id('cv-detect-toggle'), modelStatus: $id('cv-model-status'),
      threshold: $id('cv-threshold'), thresholdVal: $id('cv-threshold-val'),
      pause: $id('cv-pause'), infer: $id('cv-infer'),
      counts: $id('cv-counts'), dets: $id('cv-dets'), trackNote: $id('cv-track-note'),
    };
    $id('cv-close').onclick = () => close();
    els.toggle.onchange = () => { dispatch({ type: 'TOGGLE_DETECT' }); if (state.detectOn) analyzeCurrent(); };
    els.threshold.oninput = () => { dispatch({ type: 'SET_THRESHOLD', value: Number(els.threshold.value) / 100 }); analyzeCurrent(); };
    els.pause.onclick = () => { dispatch({ type: state.paused ? 'RESUME' : 'PAUSE' }); if (!state.paused) { if (state.feedMode === 'snapshot') loadSnapshot(); analyzeCurrent(); } };
    window.addEventListener('resize', () => { layoutOverlay(); drawOverlay(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.open) close(); });
  }

  function dispatch(action) {
    state = D.reduce(state, action);
    render();
  }

  /* ---------------- worker ---------------- */
  function ensureWorker() {
    if (workerStatus === 'ready') { dispatch({ type: 'MODEL_READY', provider: stats.provider }); return; }
    if (workerStatus === 'starting') return;
    try { worker = new Worker('/cam-detect-worker.js'); }
    catch (e) { workerStatus = 'failed'; dispatch({ type: 'MODEL_FAIL', message: 'Detection worker could not start (' + e.message + '). The feed still plays without the overlay.' }); return; }
    workerStatus = 'starting';
    worker.onmessage = ev => {
      const m = ev.data || {};
      if (m.type === 'ready') {
        workerStatus = 'ready'; stats.provider = m.provider;
        dispatch({ type: 'MODEL_READY', provider: m.provider });
        analyzeCurrent();
      } else if (m.type === 'model-error') {
        workerStatus = 'failed';
        dispatch({ type: 'MODEL_FAIL', message: m.message });
      } else if (m.type === 'detections') {
        awaiting = false;
        stats.analyses++; stats.lastInferMs = Math.round(m.inferMs);
        const now = performance.now();
        sampleTimes = sampleTimes.filter(t => now - t < 4000); sampleTimes.push(now);
        stats.fps = Math.round((sampleTimes.length / 4) * 10) / 10;
        let dets = m.dets || [], tracked = false;
        if (state.feedMode === 'stream' && D.trackingAllowed(stats.fps)) {
          const r = D.trackIds(prevDets, dets, nextTrackId);
          dets = r.dets; nextTrackId = r.nextId; prevDets = dets; tracked = true;
        } else { prevDets = []; }
        dispatch({ type: 'DETECTIONS', dets, inferMs: stats.lastInferMs, tracked });
        drawOverlay();
      } else if (m.type === 'frame-error') {
        awaiting = false;
      }
    };
    worker.onerror = () => {
      if (workerStatus !== 'ready') { workerStatus = 'failed'; dispatch({ type: 'MODEL_FAIL', message: 'Detection worker failed. The feed still plays without the overlay.' }); }
      awaiting = false;
    };
    worker.postMessage({ type: 'init' });
  }

  /* ---------------- feed ---------------- */
  function frameSrc() { return '/api/camframe?u=' + encodeURIComponent(state.rec.imageUrl) + '&t=' + Date.now(); }
  function streamSrc() { return '/api/camstream?u=' + encodeURIComponent(state.rec.streamUrl); }

  async function loadSnapshot() {
    if (!state.open || state.feedMode !== 'snapshot' || !state.rec || !state.rec.imageUrl) return;
    if (loadSnapshot.inFlight) return; // slow upstreams: never stack fetches
    loadSnapshot.inFlight = true;
    const seq = (loadSnapshot.seq = (loadSnapshot.seq || 0) + 1);
    try {
      const r = await fetch(frameSrc());
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      const bmp = await createImageBitmap(blob);
      if (!state.open || seq !== loadSnapshot.seq) { bmp.close(); return; }
      const cv = els.frame;
      if (cv.width !== bmp.width || cv.height !== bmp.height) { cv.width = bmp.width; cv.height = bmp.height; }
      cv.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close();
      cv.hidden = false; els.video.hidden = true; els.nofeed.hidden = true;
      stats.frames++;
      dispatch({ type: 'FRAME_OK', at: Date.now(), note: '' });
      layoutOverlay();
      analyzeCurrent();
    } catch (e) {
      if (state.open && seq === loadSnapshot.seq) dispatch({ type: 'FRAME_FAIL', message: 'Snapshot unreachable (' + e.message + ') — retrying.' });
    } finally { loadSnapshot.inFlight = false; }
  }

  function startStream() {
    const vid = els.video;
    vid.hidden = false; els.frame.hidden = true; els.nofeed.hidden = true;
    const url = streamSrc();
    if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ maxBufferLength: 12 });
      hls.loadSource(url); hls.attachMedia(vid);
      hls.on(window.Hls.Events.ERROR, (ev, data) => {
        if (data && data.fatal && state.open && state.feedMode === 'stream') {
          dispatch({ type: 'FRAME_FAIL', message: 'Stream unreachable from here — ' + (state.rec.imageUrl ? 'falling back to snapshots.' : 'the feed cannot play in this browser.') });
          if (state.rec.imageUrl) { stopStream(); dispatch({ type: 'SNAPSHOT_MODE' }); startSnapshot(); }
        }
      });
    } else { vid.src = url; }
    const p = vid.play(); if (p && p.catch) p.catch(() => {});
    vid.onplaying = () => { if (state.open && state.feedMode === 'stream') dispatch({ type: 'FRAME_OK', at: Date.now(), note: '' }); };
  }

  function stopStream() {
    if (hls) { try { hls.destroy(); } catch {} hls = null; }
    const vid = els.video;
    try { vid.pause(); } catch {}
    vid.removeAttribute('src'); vid.load(); vid.hidden = true;
  }

  function startSnapshot() {
    stopStream();
    clearInterval(sampleTimer); sampleTimer = null;
    loadSnapshot();
    clearInterval(snapTimer);
    snapTimer = setInterval(() => { if (!state.paused) loadSnapshot(); }, SNAP_MS);
  }

  function startSampling() {
    clearInterval(sampleTimer);
    sampleTimer = setInterval(() => {
      if (!state.open || state.feedMode !== 'stream') return;
      if (els.video.readyState >= 2 && !els.video.paused) analyzeCurrent();
    }, SAMPLE_MS);
  }

  function stopTimers() {
    clearInterval(snapTimer); clearInterval(sampleTimer); clearInterval(ageTimer);
    snapTimer = sampleTimer = ageTimer = null;
  }

  /* ---------------- analysis ---------------- */
  async function analyzeCurrent() {
    if (!D.shouldAnalyze(state) || awaiting || !worker || workerStatus !== 'ready') return;
    const src = state.feedMode === 'stream' ? els.video : els.frame;
    if (!src || src.hidden) return;
    if (state.feedMode === 'stream' && (src.readyState < 2 || !src.videoWidth)) return;
    if (state.feedMode === 'snapshot' && !src.width) return;
    let bmp;
    try { bmp = await createImageBitmap(src); } catch { return; }
    awaiting = true;
    worker.postMessage({ type: 'frame', bitmap: bmp, threshold: state.threshold }, [bmp]);
    if (state.feedMode === 'stream') dispatch({ type: 'FRAME_OK', at: Date.now(), note: state.note });
  }

  /* ---------------- overlay drawing ---------------- */
  function contentRect() {
    const sw = els.stage.clientWidth, sh = els.stage.clientHeight;
    const src = state.feedMode === 'stream' ? els.video : els.frame;
    const w = state.feedMode === 'stream' ? src.videoWidth : src.width;
    const h = state.feedMode === 'stream' ? src.videoHeight : src.height;
    if (!w || !h || !sw || !sh) return null;
    const scale = Math.min(sw / w, sh / h);
    const cw = w * scale, ch = h * scale;
    return { left: (sw - cw) / 2, top: (sh - ch) / 2, cw, ch, w, h };
  }

  function layoutOverlay() {
    const r = contentRect(); if (!r) return;
    const o = els.overlay;
    if (o.width !== r.w || o.height !== r.h) { o.width = r.w; o.height = r.h; }
    o.style.left = r.left + 'px'; o.style.top = r.top + 'px';
    o.style.width = r.cw + 'px'; o.style.height = r.ch + 'px';
  }

  const PALETTE = ['#7fcdf0', '#34e0c8', '#ffb35c', '#e5484d', '#b18cff', '#8ee08a', '#f2e37c', '#ff8fb2'];
  function classColor(label) {
    let h = 0; for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  function drawOverlay() {
    const o = els.overlay, ctx = o.getContext('2d');
    if (!D.overlayVisible(state)) { o.hidden = true; return; }
    layoutOverlay();
    if (!o.width) { o.hidden = true; return; }
    o.hidden = false;
    ctx.clearRect(0, 0, o.width, o.height);
    const lw = Math.max(2, o.width / 480);
    ctx.lineWidth = lw;
    ctx.font = `600 ${Math.max(11, o.width / 46)}px var(--mono, monospace)`;
    for (const d of state.dets) {
      const c = classColor(d.label);
      ctx.strokeStyle = c;
      ctx.strokeRect(d.x, d.y, d.w, d.h);
      const label = d.label + ' ' + Math.round(d.score * 100) + '%' + (state.tracked && d.id != null ? ' #' + d.id : '');
      const tw = ctx.measureText(label).width + 10;
      const th = Math.max(16, o.width / 46) + 6;
      const ly = d.y > th ? d.y - th : d.y;
      ctx.fillStyle = c;
      ctx.fillRect(d.x, ly, tw, th);
      ctx.fillStyle = '#04121f';
      ctx.fillText(label, d.x + 5, ly + th - 6);
    }
  }

  /* ---------------- render ---------------- */
  function render() {
    if (!els) return;
    const s = state, rec = s.rec;
    els.root.hidden = !s.open;
    if (!s.open || !rec) return;
    els.name.textContent = rec.name || 'Unnamed camera';
    els.meta.innerHTML = '';
    const metaBits = [rec.networkName || rec.network, rec.region, rec.direction,
      (rec.lat != null && rec.lon != null) ? rec.lat.toFixed(4) + ', ' + rec.lon.toFixed(4) : null].filter(Boolean);
    els.meta.textContent = metaBits.join(' · ');
    /* feed mode row */
    let modeHtml = '';
    if (rec.imageUrl && rec.streamUrl) {
      modeHtml = '<button type="button" class="cv-btn' + (s.feedMode === 'snapshot' ? ' active' : '') + '" id="cv-mode-snap">SNAPSHOT</button>' +
        '<button type="button" class="cv-btn' + (s.feedMode === 'stream' ? ' active' : '') + '" id="cv-mode-stream">LIVE STREAM</button>';
    } else if (s.feedMode) {
      modeHtml = '<span class="cv-mono">' + (s.feedMode === 'stream' ? 'LIVE STREAM' : 'SNAPSHOT FEED') + '</span>';
    }
    if (els.modeRow.innerHTML !== modeHtml) {
      els.modeRow.innerHTML = modeHtml;
      const bS = $id('cv-mode-snap'), bL = $id('cv-mode-stream');
      if (bS) bS.onclick = () => { dispatch({ type: 'SNAPSHOT_MODE' }); startSnapshot(); };
      if (bL) bL.onclick = () => { dispatch({ type: 'STREAM_MODE' }); stopTimers2(); startStream(); startSampling(); };
    }
    els.chip.className = 'cv-stagechip ' + (s.feedMode === 'stream' ? 'live' : 'snap');
    els.chipText.textContent = s.feed === 'none' ? 'NO FEED' :
      s.feedMode === 'stream' ? 'LIVE STREAM' : 'SNAPSHOT · 5S';
    els.nofeed.hidden = s.feed !== 'none';
    if (s.feed === 'none') {
      els.nofeedSub.innerHTML = 'This catalog entry carries only a source page — no snapshot or stream to analyze.' +
        (rec.pageUrl ? '<br><a href="' + rec.pageUrl + '" target="_blank" rel="noopener">Open the source page ↗</a>' : '');
      els.frame.hidden = true; els.video.hidden = true; els.overlay.hidden = true;
    }
    els.feedNote.textContent = s.note || '';
    els.feedNote.className = 'cv-note' + (s.feed === 'down' || /unreachable/i.test(s.note || '') ? ' warn' : '');
    /* detection */
    els.toggle.checked = s.detectOn;
    els.threshold.value = String(Math.round(s.threshold * 100));
    els.thresholdVal.textContent = s.threshold.toFixed(2);
    els.pause.textContent = s.paused ? 'RESUME ANALYSIS' : 'PAUSE ANALYSIS';
    if (!s.detectOn) els.modelStatus.textContent = 'Detection off — plain feed';
    else if (s.model === 'loading') els.modelStatus.textContent = 'Loading detection model — one-time 3.5 MB download…';
    else if (s.model === 'ready') els.modelStatus.textContent = 'On-device · ' + (s.provider === 'webgpu' ? 'WebGPU' : 'WASM') + ' · YOLOX-Nano';
    else if (s.model === 'unavailable') els.modelStatus.textContent = 'Detection unavailable — plain feed shown';
    els.infer.textContent = s.inferMs != null ? 'last frame ' + s.inferMs + ' ms' : '';
    /* counts + detections */
    if (!s.detectOn || s.model !== 'ready') {
      els.counts.innerHTML = '<div class="cv-empty">' + (s.model === 'unavailable' ? 'The detection model could not load on this machine. The feed above is unaffected.' : 'Detection results will appear here.') + '</div>';
      els.dets.innerHTML = ''; els.trackNote.textContent = '';
    } else if (!s.dets.length) {
      els.counts.innerHTML = '<div class="cv-empty">Nothing over the confidence bar in the last analyzed frame.</div>';
      els.dets.innerHTML = ''; els.trackNote.textContent = trackNoteText();
    } else {
      els.counts.innerHTML = s.counts.map(c =>
        '<div class="cv-count"><span>' + c.label + '</span><b>× ' + c.n + '</b></div>').join('') +
        '<div class="cv-count"><span>Total objects</span><b>' + s.dets.length + '</b></div>';
      els.dets.innerHTML = s.dets.slice(0, 12).map(d =>
        '<div class="cv-det"><span class="cv-det-label">' + d.label + (s.tracked && d.id != null ? ' <span class="cv-det-id">#' + d.id + '</span>' : '') +
        '</span><span class="cv-det-conf">' + Math.round(d.score * 100) + '%</span></div>').join('');
      els.trackNote.textContent = trackNoteText();
    }
    els.age.textContent = D.frameAgeText(Date.now(), s.frameAt, s.feedMode);
  }

  function trackNoteText() {
    if (state.feedMode === 'stream') {
      return state.tracked
        ? 'Tracking IDs on — frames arriving at ' + stats.fps + '/s, fast enough to follow objects between samples.'
        : 'Per-frame detection — sampled at ' + stats.fps + '/s, too slow for honest tracking IDs.';
    }
    return 'Per-frame detection on each fresh snapshot.';
  }

  function stopTimers2() { clearInterval(snapTimer); snapTimer = null; }

  /* ---------------- open / close ---------------- */
  function open(rec) {
    if (!els) build();
    if (!rec) return;
    let restore = null;
    try {
      if (typeof camCard !== 'undefined' && camCard && camCard.rec) restore = { cardRec: camCard.rec };
      if (typeof closeCamCard === 'function') closeCamCard();
    } catch {}
    dispatch({ type: 'OPEN', rec, restore });
    stats.opens++; stats.lastCamera = rec.id || null;
    try {
      if (window.CIWatch) CIWatch.log('camera', {
        title: 'Camera intel view — ' + (rec.name || 'Unnamed camera'),
        source: rec.networkName || rec.network || '', note: 'FULL-SCREEN DETECTION VIEW',
        lat: rec.lat != null ? rec.lat : null, lon: rec.lon != null ? rec.lon : null,
      });
    } catch {}
    prevDets = []; nextTrackId = 1; sampleTimes = [];
    ensureWorker();
    stopTimers(); stopStream();
    if (state.feedMode === 'snapshot') startSnapshot();
    else if (state.feedMode === 'stream') { startStream(); startSampling(); }
    clearInterval(ageTimer);
    ageTimer = setInterval(() => { if (state.open) els.age.textContent = D.frameAgeText(Date.now(), state.frameAt, state.feedMode); }, 1000);
    render();
  }

  function close() {
    if (!state.open) return;
    const restore = state.restore;
    stopTimers(); stopStream();
    if (els) { els.frame.hidden = true; els.overlay.hidden = true; }
    dispatch({ type: 'CLOSE' });
    if (restore && restore.cardRec && typeof openCamCard === 'function') {
      try { openCamCard(restore.cardRec); } catch {}
    }
  }

  window.CICamView = {
    open, close,
    isOpen: () => state.open,
    stats: () => ({ ...stats, state: { feed: state.feed, feedMode: state.feedMode, model: state.model, provider: state.provider, detectOn: state.detectOn, paused: state.paused, threshold: state.threshold, detCount: state.dets.length, counts: state.counts, tracked: state.tracked, frameAt: state.frameAt } }),
    _dispatch: dispatch,
  };
})();
