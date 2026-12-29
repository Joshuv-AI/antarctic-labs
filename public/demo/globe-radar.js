/* GLOBE WEATHER RADAR + SATELLITE — additive module for the Cesium globe.
   RainViewer's keyless public API (api.rainviewer.com/public/weather-maps.json):
   radar past + nowcast frames and infrared satellite frames, animated as
   Cesium imagery layers ABOVE the base/terminator imagery and BELOW every
   indicator (entities/primitives always render over imagery), so weather
   can never bury a marker. One imagery layer per frame; the animation tick
   flips `show` on exactly one. Frame time is always on screen in the chip
   ("RADAR · 08:10 UTC") — an undated radar picture is a lie by omission.
   FALLBACK: if RainViewer cannot be reached from this network, the radar
   toggle falls back to the Iowa State IEM NEXRAD WMS composite (keyless,
   CONUS, static latest mosaic) and the chip/panel SAY so. If both fail the
   panel states the verdict plainly and nothing is drawn.
   The board surface runs the same engine inside board.js (applyRadar). */
(function () {
  'use strict';
  var RV_JSON = 'https://api.rainviewer.com/public/weather-maps.json';
  var IEM_WMS = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi';
  var RADAR_ALPHA = 0.55, SAT_ALPHA = 0.45, TICK_MS = 800, MAX_PAST = 8, MAX_NOW = 3;
  var store = { viewer: null, built: false, frames: [], satFrames: [], layers: [], satLayers: [],
    idx: 0, playing: true, timer: null, lastFetch: 0, source: 'none', err: null, chip: null };
  var on = { radar: false, satellite: false };
  try { var saved = JSON.parse(localStorage.getItem('gradar.v1') || '{}');
    ['radar', 'satellite'].forEach(function (k) { if (typeof saved[k] === 'boolean') on[k] = saved[k]; });
  } catch (e) {}
  function saveOn() { try { localStorage.setItem('gradar.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function fmtT(unixSec) { var d = new Date(unixSec * 1000); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC'; }
  function anyOn() { return on.radar || on.satellite; }

  /* ---------- data ---------- */
  function fetchMaps() {
    store.lastFetch = Date.now();
    return fetch(RV_JSON).then(function (r) { if (!r.ok) throw new Error('rainviewer ' + r.status); return r.json(); })
      .then(function (j) {
        var past = ((j.radar && j.radar.past) || []).slice(-MAX_PAST);
        var nowc = ((j.radar && j.radar.nowcast) || []).slice(0, MAX_NOW);
        store.frames = past.concat(nowc).map(function (f) { return { time: f.time, url: j.host + f.path + '/256/{z}/{x}/{y}/2/1_1.png' }; });
        store.satFrames = (((j.satellite || {}).infrared) || []).slice(-6).map(function (f) { return { time: f.time, url: j.host + f.path + '/256/{z}/{x}/{y}/0/0_0.png' }; });
        store.source = 'rainviewer'; store.err = null;
        buildLayers();
      })
      .catch(function (e) {
        store.err = 'RainViewer unreachable from this network (' + (e.message || 'fetch failed') + ')';
        if (on.radar) buildFallback(); else { store.source = 'none'; paintPanel(); paintChip(); }
      });
  }
  function clearLayers() {
    var v = store.viewer; if (!v) return;
    store.layers.concat(store.satLayers).forEach(function (l) { try { v.imageryLayers.remove(l, true); } catch (e) {} });
    store.layers = []; store.satLayers = [];
  }
  function buildLayers() {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return;
    clearLayers();
    if (on.satellite) store.satFrames.forEach(function (f) {
      var l = v.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({ url: f.url, maximumLevel: 9, credit: 'RainViewer satellite' }));
      l.alpha = SAT_ALPHA; l.show = false; store.satLayers.push(l);
    });
    if (on.radar) store.frames.forEach(function (f) {
      var l = v.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({ url: f.url, maximumLevel: 12, credit: 'RainViewer radar' }));
      l.alpha = RADAR_ALPHA; l.show = false; store.layers.push(l);
    });
    store.idx = Math.max(0, store.frames.length - MAX_NOW - 1); // start on the newest OBSERVED frame, not a forecast
    applyFrame(); paintPanel(); paintChip();
  }
  function buildFallback() {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return;
    clearLayers();
    try {
      var prov = new C.WebMapServiceImageryProvider({ url: IEM_WMS, layers: 'nexrad-n0r-900913',
        parameters: { transparent: true, format: 'image/png' }, credit: 'Iowa State IEM NEXRAD' });
      var l = v.imageryLayers.addImageryProvider(prov);
      l.alpha = RADAR_ALPHA; l.show = true;
      store.layers = [l]; store.frames = []; store.source = 'iem';
    } catch (e) { store.source = 'none'; }
    paintPanel(); paintChip();
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- animation ---------- */
  function applyFrame() {
    store.layers.forEach(function (l, i) { l.show = store.source === 'rainviewer' ? i === store.idx : true; });
    var satIdx = store.satFrames.length ? Math.min(store.satFrames.length - 1, Math.floor(store.idx / Math.max(1, store.frames.length) * store.satFrames.length)) : 0;
    store.satLayers.forEach(function (l, i) { l.show = i === satIdx; });
    if (store.viewer) store.viewer.scene.requestRender();
    paintChip();
  }
  function tick() {
    if (!store.playing || store.source !== 'rainviewer' || !store.frames.length) return;
    store.idx = (store.idx + 1) % store.frames.length;
    applyFrame();
  }
  function startStop() {
    if (store.timer) { clearInterval(store.timer); store.timer = null; }
    if (anyOn()) store.timer = setInterval(tick, TICK_MS);
  }

  /* ---------- chip (frame time + play/pause) ---------- */
  function ensureChip() {
    if (store.chip) return store.chip;
    var chip = document.createElement('div');
    chip.id = 'gradar-chip'; chip.hidden = true;
    chip.innerHTML = '<button type="button" id="gradar-play" aria-label="Play or pause radar animation">❚❚</button><span id="gradar-label" class="mono"></span>';
    document.body.appendChild(chip);
    chip.querySelector('#gradar-play').addEventListener('click', function () {
      store.playing = !store.playing;
      this.textContent = store.playing ? '❚❚' : '▶';
      if (store.playing) applyFrame();
    });
    store.chip = chip;
    return chip;
  }
  function paintChip() {
    var chip = ensureChip(); if (!chip) return;
    if (!anyOn() || store.source === 'none') { chip.hidden = true; return; }
    var lbl = chip.querySelector('#gradar-label');
    if (store.source === 'iem') lbl.textContent = 'RADAR · NEXRAD COMPOSITE (IEM FALLBACK) · LIVE MOSAIC';
    else {
      var parts = [];
      if (on.radar && store.frames.length) { var f = store.frames[store.idx]; parts.push((store.idx >= store.frames.length - MAX_NOW && store.frames.length > MAX_PAST ? 'RADAR FORECAST · ' : 'RADAR · ') + fmtT(f.time)); }
      if (on.satellite && store.satFrames.length) parts.push('SAT IR');
      lbl.textContent = parts.join('  +  ') || 'RADAR · LOADING…';
    }
    chip.hidden = false;
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var status;
    if (store.source === 'rainviewer') status = store.frames.length + ' radar frames (past + nowcast) · ' + store.satFrames.length +
      ' satellite frames · RainViewer (keyless) · tiles © RainViewer / NEXRAD / EUMETSAT contributors · refreshes 10 min';
    else if (store.source === 'iem') status = 'FALLBACK ACTIVE — ' + esc(store.err || '') + ' · showing the Iowa State IEM NEXRAD WMS composite (CONUS, latest mosaic, no animation)';
    else if (store.err) status = esc(store.err) + ' · IEM fallback also unavailable — nothing drawn';
    else status = 'RainViewer (keyless) · radar past + nowcast frames, infrared satellite · refreshes 10 min';
    var h = '<div class="lp-sec">WEATHER RADAR</div>';
    h += '<label class="lp-row' + (on.radar ? '' : ' off') + '"><input type="checkbox" data-gradar-key="radar"' + (on.radar ? ' checked' : '') + '><span><span class="gradar-dot" style="background:#4FA8D8"></span>Radar — animated</span><span class="cnt">' + (store.frames.length || '') + '</span></label>';
    h += '<label class="lp-row' + (on.satellite ? '' : ' off') + '"><input type="checkbox" data-gradar-key="satellite"' + (on.satellite ? ' checked' : '') + '><span><span class="gradar-dot" style="background:#B8C4CE"></span>Satellite IR — animated</span><span class="cnt">' + (store.satFrames.length || '') + '</span></label>';
    h += '<div class="lp-note" id="gradar-lp-status">' + status + '</div>';
    return h;
  }
  function paintPanel() { var sec = document.getElementById('gradar-lp-sec'); if (sec) sec.innerHTML = panelHtml(); }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gradar-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gradar-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }

  /* ---------- attach ---------- */
  function apply() {
    if (!anyOn()) { clearLayers(); store.source = 'none'; paintChip(); paintPanel(); startStop(); return; }
    fetchMaps().then(function () { startStop(); });
  }
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.layers = []; store.satLayers = []; }
    if (!store.built) {
      store.built = true;
      ensureChip();
      if (anyOn()) apply();
      setInterval(function () { if (anyOn() && Date.now() - store.lastFetch > 10 * 60e3) fetchMaps(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gradarKey) return;
          on[cb.dataset.gradarKey] = cb.checked; saveOn(); apply(); paintPanel();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeRadar = {
    attach: attach,
    setOn: function (patch) { Object.assign(on, patch || {}); saveOn(); apply(); paintPanel(); },
    stats: function () { return { on: { radar: on.radar, satellite: on.satellite }, source: store.source, frames: store.frames.length, satFrames: store.satFrames.length, idx: store.idx, err: store.err }; },
    _store: store,
  };
})();
