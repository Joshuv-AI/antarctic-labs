/* DRAW B — RADIUS REGION TOOL (2026-12-29, the operator's photographed pick:
 * Draw B "Radius / Corridor"). One flow, shape tools in effort order:
 * RADIUS is the default and the live tool — tap the map to place a
 * center, drag the ring's edge handle (or the slider) to size it, name
 * it, watch it, save. The saved region is a true circle on the server
 * (src/regions.js shape:{type:'circle'}): membership, pulse, page and
 * alerts all run on the ring, not its bounding box.
 *
 * CORRIDOR and POLYGON sit in the same SHAPE control as the pick's flow
 * orders them, labeled as not-yet-live rather than faked: corridor
 * buffers a route or sea lane (lands with the route-buffer pass) and
 * polygon is the advanced tool later in this same flow. Draw C
 * (admin-pick) is the remaining tab of the picked flow — also named in
 * the report, not built here.
 *
 * Entry: regions.js's "✎ DRAW A REGION" button delegates here via
 * CIRegions.armDraw -> CIDrawRegion.setArmed. The rectangle drag in
 * regions.js remains the fallback when this file is absent.
 * Removable: delete this file + draw-region.css + the board.html mounts
 * + the armDraw delegation in regions.js.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const state = {
    armed: false, center: null, radiusKm: 250,
    drag: null,           // 'radius' while the ring is being sized
    downAt: null,         // for tap-to-move detection
    preview: null, previewTimer: null, previewSeq: 0,
    name: '',
    watch: { alerts: true, chokepoints: true, cameras: true, weather: false },
    shapeNote: '',
    msg: '',
  };

  /* ---------------- geometry ---------------- */
  const R_EARTH = 6371;
  function havKm(aLat, aLon, bLat, bLon) {
    const d = Math.PI / 180;
    const dLat = (bLat - aLat) * d, dLon = (bLon - aLon) * d;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLon / 2) ** 2;
    return 2 * R_EARTH * Math.asin(Math.sqrt(h));
  }
  function dest(lat, lon, brgDeg, distKm) {
    const d = distKm / R_EARTH, b = brgDeg * Math.PI / 180;
    const p1 = lat * Math.PI / 180, l1 = lon * Math.PI / 180;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [l2 * 180 / Math.PI, p2 * 180 / Math.PI];
  }
  function ringCoords(lat, lon, rKm, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(dest(lat, lon, (i / n) * 360, rKm));
    return pts;
  }
  function fmtCoord(lat, lon) {
    return Math.abs(lat).toFixed(2) + '° ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(2) + '° ' + (lon >= 0 ? 'E' : 'W');
  }

  /* ---------------- map drawing ---------------- */
  const SRC = 'drawb';
  function ensureLayers(map) {
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'drawb-fill', type: 'fill', source: SRC, filter: ['==', ['get', 'kind'], 'ring'],
        paint: { 'fill-color': '#7FCEF0', 'fill-opacity': 0.10 } });
      map.addLayer({ id: 'drawb-outer', type: 'line', source: SRC, filter: ['==', ['get', 'kind'], 'outer'],
        paint: { 'line-color': '#7FCEF0', 'line-width': 2 } });
      map.addLayer({ id: 'drawb-inner', type: 'line', source: SRC, filter: ['==', ['get', 'kind'], 'inner'],
        paint: { 'line-color': '#7FCEF0', 'line-width': 1, 'line-dasharray': [4, 3], 'line-opacity': 0.75 } });
      map.addLayer({ id: 'drawb-spoke', type: 'line', source: SRC, filter: ['==', ['get', 'kind'], 'spoke'],
        paint: { 'line-color': '#7FCEF0', 'line-width': 1, 'line-dasharray': [2, 3], 'line-opacity': 0.8 } });
      map.addLayer({ id: 'drawb-center', type: 'circle', source: SRC, filter: ['==', ['get', 'kind'], 'center'],
        paint: { 'circle-radius': 5, 'circle-color': '#7FCEF0', 'circle-stroke-color': '#0B1622', 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'drawb-handle', type: 'circle', source: SRC, filter: ['==', ['get', 'kind'], 'handle'],
        paint: { 'circle-radius': 8, 'circle-color': '#0E2233', 'circle-stroke-color': '#7FCEF0', 'circle-stroke-width': 3 } });
    }
  }
  function features() {
    if (!state.center) return [];
    const { lat, lon } = state.center, r = state.radiusKm;
    const ring = ringCoords(lat, lon, r, 96);
    const inner = ringCoords(lat, lon, r / 2, 72);
    const edge = dest(lat, lon, 90, r);
    return [
      { type: 'Feature', properties: { kind: 'ring' }, geometry: { type: 'Polygon', coordinates: [ring] } },
      { type: 'Feature', properties: { kind: 'outer' }, geometry: { type: 'LineString', coordinates: ring } },
      { type: 'Feature', properties: { kind: 'inner' }, geometry: { type: 'LineString', coordinates: inner } },
      { type: 'Feature', properties: { kind: 'spoke' }, geometry: { type: 'LineString', coordinates: [[lon, lat], edge] } },
      { type: 'Feature', properties: { kind: 'center' }, geometry: { type: 'Point', coordinates: [lon, lat] } },
      { type: 'Feature', properties: { kind: 'handle' }, geometry: { type: 'Point', coordinates: edge } },
    ];
  }
  function paint() {
    const map = window.__boardMap; if (!map) return;
    ensureLayers(map);
    const src = map.getSource(SRC);
    if (src) src.setData({ type: 'FeatureCollection', features: features() });
    positionLabels();
  }
  function positionLabels() {
    const map = window.__boardMap;
    const lo = $('drawb-lbl-outer'), li = $('drawb-lbl-inner');
    if (!map || !state.center || !state.armed) { if (lo) lo.hidden = true; if (li) li.hidden = true; return; }
    const { lat, lon } = state.center, r = state.radiusKm;
    const pe = map.project(dest(lat, lon, 90, r));
    const pi = map.project(dest(lat, lon, 35, r / 2));
    if (lo) { lo.hidden = false; lo.style.left = pe.x + 'px'; lo.style.top = pe.y + 'px'; lo.textContent = Math.round(r) + ' KM'; }
    if (li) { li.hidden = false; li.style.left = pi.x + 'px'; li.style.top = pi.y + 'px'; li.textContent = Math.round(r / 2) + ' KM'; }
  }

  /* ---------------- preview counts ---------------- */
  function schedulePreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(fetchPreview, 220);
  }
  async function fetchPreview() {
    if (!state.center) return;
    const seq = ++state.previewSeq;
    const { lat, lon } = state.center, r = Math.round(state.radiusKm);
    try {
      const res = await fetch('/api/regions/preview?lat=' + lat.toFixed(5) + '&lon=' + lon.toFixed(5) + '&r=' + r);
      if (!res.ok) throw new Error('preview ' + res.status);
      const out = await res.json();
      if (seq !== state.previewSeq) return;
      state.preview = out;
    } catch (e) { if (seq === state.previewSeq) state.preview = null; }
    renderCounts();
  }
  /* Counts + center line update in place — a full panel re-render here
   * would rebuild the slider mid-drag and drop the user's input. */
  function renderCounts() {
    const panel = $('drawb-panel');
    if (!panel || !panel.querySelector('[data-k="cameras"]')) { renderPanel(); return; }
    const c = state.center, p = state.preview;
    const set = (k, v) => { const el = panel.querySelector('[data-k="' + k + '"]'); if (el) el.textContent = v; };
    set('center', c ? ((p && p.country) ? String(p.country).toUpperCase() + ' · ' : '') + fmtCoord(c.lat, c.lon) + ' · TAP TO MOVE' : 'NOT PLACED — TAP THE MAP');
    set('cameras', !c ? '—' : (p ? (p.cameras == null ? '—' : p.cameras.toLocaleString('en-US')) : '…'));
    set('events', !c ? '—' : (p ? String(p.events24h) : '…'));
    set('chokepoints', !c ? '—' : (p ? (p.chokepoints.length ? p.chokepoints.map(x => String(x).toUpperCase()).join(' · ') : 'NONE INSIDE') : '…'));
  }

  /* ---------------- DOM ---------------- */
  function buildDom() {
    if ($('drawb-panel')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML =
      '<section id="drawb-panel" hidden></section>' +
      '<section id="drawb-name" hidden></section>' +
      '<div id="drawb-steps" hidden></div>' +
      '<div id="drawb-lbl-outer" class="drawb-lbl" hidden></div>' +
      '<div id="drawb-lbl-inner" class="drawb-lbl" hidden></div>';
    document.body.appendChild(wrap);
  }
  function obstacleBottom(el, fallback) {
    if (!el) return fallback;
    const r = el.getBoundingClientRect();
    if (!r.height) return fallback;
    return Math.round(window.innerHeight - r.top) + 12;
  }
  function placeChrome() {
    const steps = $('drawb-steps'), name = $('drawb-name');
    if (steps) steps.style.bottom = obstacleBottom($('map-legend'), 52) + 'px';
    if (name) {
      const feed = $('feed-col');
      let bottom = 64;
      if (feed && !feed.hidden) { const r = feed.getBoundingClientRect(); if (r.height) bottom = Math.round(window.innerHeight - r.top) + 12; }
      name.style.bottom = Math.max(bottom, obstacleBottom($('map-legend'), 52)) + 'px';
    }
  }

  function renderPanel() {
    const panel = $('drawb-panel'); if (!panel) return;
    const c = state.center, p = state.preview;
    const centerTxt = c
      ? ((p && p.country) ? esc(String(p.country).toUpperCase()) + ' · ' : '') + fmtCoord(c.lat, c.lon) + ' · TAP TO MOVE'
      : 'NOT PLACED — TAP THE MAP';
    const cams = !c ? '—' : (p ? (p.cameras == null ? '—' : p.cameras.toLocaleString('en-US')) : '…');
    const evs = !c ? '—' : (p ? String(p.events24h) : '…');
    const chokes = !c ? '—' : (p ? (p.chokepoints.length ? p.chokepoints.map(x => esc(String(x).toUpperCase())).join(' · ') : 'NONE INSIDE') : '…');
    panel.innerHTML =
      '<div class="drawb-head"><span class="drawb-title">NEW REGION — RADIUS</span>' +
      '<span class="drawb-draft">DRAFT</span>' +
      '<button type="button" class="drawb-x" id="drawb-close" aria-label="Close draw tool">✕</button></div>' +
      '<div class="drawb-sec">SHAPE</div>' +
      '<div class="drawb-seg" role="tablist">' +
      '<button type="button" class="on" data-shape="radius">RADIUS</button>' +
      '<button type="button" data-shape="corridor">CORRIDOR</button>' +
      '<button type="button" data-shape="polygon">POLYGON</button></div>' +
      (state.shapeNote ? '<p class="drawb-note">' + esc(state.shapeNote) + '</p>' : '') +
      '<div class="drawb-row"><span class="drawb-k">Center</span><span class="drawb-v" data-k="center">' + centerTxt + '</span></div>' +
      '<div class="drawb-row"><span class="drawb-k">Radius</span><span class="drawb-v drawb-rkm">' + (c ? Math.round(state.radiusKm) + ' KM' : '—') + '</span></div>' +
      '<input id="drawb-slider" class="drawb-slider" type="range" min="10" max="1000" step="5" value="' + Math.round(clamp(state.radiusKm, 10, 1000)) + '" ' + (c ? '' : 'disabled') + ' aria-label="Radius in kilometers">' +
      '<div class="drawb-sec">INSIDE THE RING RIGHT NOW</div>' +
      '<div class="drawb-row"><span class="drawb-k">Cameras</span><span class="drawb-v" data-k="cameras">' + cams + '</span></div>' +
      '<div class="drawb-row"><span class="drawb-k">Events, last 24 h</span><span class="drawb-v" data-k="events">' + evs + '</span></div>' +
      '<div class="drawb-row"><span class="drawb-k">Chokepoints</span><span class="drawb-v" data-k="chokepoints">' + chokes + '</span></div>' +
      '<p class="drawb-note">CORRIDOR MODE BUFFERS A ROUTE OR SEA LANE INSTEAD — SAME PANEL, SAME COUNTS, WHEN THAT TOOL LANDS.</p>';
    $('drawb-close').onclick = () => { if (window.CIRegions) window.CIRegions.armDraw(false); else setArmed(false); };
    for (const b of panel.querySelectorAll('[data-shape]')) b.onclick = () => {
      const s = b.dataset.shape;
      if (s === 'corridor') state.shapeNote = 'Corridor buffers a route or sea lane — it lands with the route-buffer pass. Radius is the live tool.';
      else if (s === 'polygon') state.shapeNote = 'Polygon is the advanced tool, later in this same flow. Radius is the live tool.';
      else state.shapeNote = '';
      renderPanel();
    };
    const slider = $('drawb-slider');
    if (slider) slider.oninput = () => { state.radiusKm = Number(slider.value); paint(); renderSteps(); schedulePreview(); syncRadiusReadout(); };
  }
  function syncRadiusReadout() {
    const el = document.querySelector('.drawb-rkm');
    if (el && state.center) el.textContent = Math.round(state.radiusKm) + ' KM';
  }
  function renderName() {
    const box = $('drawb-name'); if (!box) return;
    const w = state.watch;
    const cb = (key, label, tag) =>
      '<label class="drawb-check"><input type="checkbox" data-watch="' + key + '"' + (w[key] ? ' checked' : '') + '>' +
      '<span>' + label + (tag ? ' <span class="drawb-tag">' + tag + '</span>' : '') + '</span></label>';
    box.innerHTML =
      '<div class="drawb-nhead">STEP 2 — NAME &amp; WATCH</div>' +
      '<input id="drawb-name-input" class="drawb-name-input" type="text" maxlength="60" placeholder="Name this region" value="' + esc(state.name) + '">' +
      cb('alerts', 'Alerts — hazards &amp; closures', '') +
      cb('chokepoints', 'Chokepoint status changes', '') +
      cb('cameras', 'New cameras coming online', 'NO STREAM YET') +
      cb('weather', 'Weather warnings', 'NO STREAM YET');
    const input = $('drawb-name-input');
    input.oninput = () => { state.name = input.value; renderSteps(); };
    for (const el of box.querySelectorAll('[data-watch]')) el.onchange = () => { state.watch[el.dataset.watch] = el.checked; };
  }
  function renderSteps() {
    const bar = $('drawb-steps'); if (!bar) return;
    const placed = !!state.center;
    const canSave = placed && state.name.trim().length >= 2;
    const hint = !placed ? 'Tap the map to place the center'
      : state.drag === 'radius' ? 'Release to set the ring'
      : 'Drag the ring\u2019s edge handle to resize';
    bar.innerHTML =
      '<span class="drawb-step' + (placed ? ' done' : ' on') + '">1 · PLACE' + (placed ? ' ✓' : '') + '</span>' +
      '<span class="drawb-step' + (placed ? ' on' : '') + '">2 · SIZE &amp; NAME</span>' +
      '<span class="drawb-step">3 · SAVE</span>' +
      '<span class="drawb-hint">' + esc(state.msg || hint) + '</span>' +
      '<button type="button" class="drawb-save" id="drawb-save" ' + (canSave ? '' : 'disabled') + '>SAVE REGION</button>';
    const btn = $('drawb-save');
    if (btn) btn.onclick = save;
  }
  function renderAll() { renderPanel(); renderName(); renderSteps(); placeChrome(); }

  /* ---------------- save ---------------- */
  async function save() {
    if (!state.center) { state.msg = 'Place the ring first — tap the map.'; renderSteps(); return; }
    const name = state.name.trim();
    if (name.length < 2) { state.msg = 'Name the region first (2+ characters).'; renderSteps(); const i = $('drawb-name-input'); if (i) i.focus(); return; }
    state.msg = 'Saving…'; renderSteps();
    try {
      const r = await fetch('/api/regions/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, shape: { type: 'circle', lat: state.center.lat, lon: state.center.lon, radiusKm: Math.round(state.radiusKm) }, watch: state.watch }) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || ('save failed: ' + r.status));
      const id = out.region && out.region.id;
      if (window.CIRegions) {
        window.CIRegions.armDraw(false);
        await window.CIRegions.refreshLists();
        if (id) window.CIRegions.enter(id);
      } else setArmed(false);
    } catch (e) {
      state.msg = 'Could not save: ' + e.message;
      renderSteps();
    }
  }

  /* ---------------- map interaction ---------------- */
  function handlePx(map) {
    if (!state.center) return null;
    const e = dest(state.center.lat, state.center.lon, 90, state.radiusKm);
    return map.project(e);
  }
  function onDown(e) {
    if (!state.armed) return;
    const map = window.__boardMap; if (!map) return;
    state.downAt = { x: e.point.x, y: e.point.y, lngLat: e.lngLat, moved: false };
    if (!state.center) {
      state.center = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      state.drag = 'radius';
      paint(); renderAll(); schedulePreview();
      return;
    }
    const hp = handlePx(map);
    if (hp && Math.hypot(hp.x - e.point.x, hp.y - e.point.y) <= 16) {
      state.drag = 'radius';
    }
  }
  function onMove(e) {
    if (!state.armed) return;
    const map = window.__boardMap; if (!map) return;
    if (state.downAt && Math.hypot(e.point.x - state.downAt.x, e.point.y - state.downAt.y) > 5) state.downAt.moved = true;
    if (state.drag === 'radius' && state.center) {
      state.radiusKm = clamp(havKm(state.center.lat, state.center.lon, e.lngLat.lat, e.lngLat.lng), 10, 1500);
      paint(); syncRadiusReadout(); renderSteps(); schedulePreview();
      const slider = $('drawb-slider');
      if (slider) slider.value = Math.round(clamp(state.radiusKm, 10, 1000));
    }
  }
  function onUp(e) {
    if (!state.armed) return;
    const wasDrag = state.drag === 'radius';
    state.drag = null;
    if (!wasDrag && state.downAt && !state.downAt.moved && state.center) {
      // A clean tap with a ring already placed moves the center.
      state.center = { lat: e.lngLat.lat, lon: e.lngLat.lng };
      paint(); renderAll(); schedulePreview();
    }
    state.downAt = null;
  }
  function bindMap(map) {
    if (!map || map.__drawbBound) return;
    map.__drawbBound = true;
    map.on('mousedown', onDown);
    map.on('mousemove', onMove);
    map.on('mouseup', onUp);
    map.on('move', positionLabels);
  }

  /* ---------------- arm / disarm ---------------- */
  function setArmed(on) {
    buildDom();
    const map = window.__boardMap;
    state.armed = !!on;
    const panel = $('drawb-panel'), name = $('drawb-name'), steps = $('drawb-steps');
    if (on) {
      if (window.CILeftSlot) window.CILeftSlot.claim('draw'); // left slot: one panel at a time
      /* dragPan stays disabled for the whole flow (the regions.js
       * rectangle pattern): MapLibre starts its pan on the same
       * mousedown that places the ring, so toggling mid-gesture would
       * fight the placement drag. Zoom and tap-to-move still work. */
      if (map) { bindMap(map); ensureLayers(map); map.dragPan.disable(); map.getCanvas().style.cursor = 'crosshair'; }
      if (panel) panel.hidden = false;
      if (name) name.hidden = false;
      if (steps) steps.hidden = false;
      renderAll(); paint();
    } else {
      if (map) { map.dragPan.enable(); map.getCanvas().style.cursor = ''; if (map.getSource(SRC)) map.getSource(SRC).setData({ type: 'FeatureCollection', features: [] }); }
      if (panel) panel.hidden = true;
      if (name) name.hidden = true;
      if (steps) steps.hidden = true;
      const lo = $('drawb-lbl-outer'), li = $('drawb-lbl-inner');
      if (lo) lo.hidden = true; if (li) li.hidden = true;
      state.drag = null; state.downAt = null; state.msg = '';
    }
  }

  window.CIDrawRegion = { setArmed, state };
})();
