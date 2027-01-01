/* GLOBE MARKUP — the operator's own ink on the Cesium globe (the operator,
   2026-12-28; sibling of board-markup.js). Same contract as the boards:
   GEO-ANCHORED strokes (lat/lon paths) with GROUND-METER widths (wM) —
   drawn fine zoomed-in, broad zoomed-out, converted back to screen pixels
   at the current camera on every rebuild, so proportions behave like ink
   on a real globe. Tools: PEN · MARKER · ARROW · TEXT · ERASE, 4 palette
   colors, THIN/THICK (two ground-width classes), UNDO, CLEAR. Persists
   under scope "globe" via /api/markups. Rendering lives in
   scene.primitives (PolylineCollection + LabelCollection), so the
   snapshot renderer's entities.removeAll() never touches it. While a
   stroke is being drawn the camera controller's inputs are disabled for
   that gesture only — between strokes the globe navigates exactly as
   before, and the mode exits only on toggle / DONE / Esc. */
(function () {
  'use strict';
  var COLORS = ['#FF7A29', '#34E0C8', '#E8B33C', '#FF2E2E'];
  var WIDTHS = { pen: { thin: 2.5, thick: 6 }, hl: { thin: 14, thick: 28 }, arrow: { thin: 2.5, thick: 6 } };
  var store = { viewer: null, built: false };
  var S = { active: false, tool: 'pen', color: COLORS[0], thick: false, show: true,
    strokes: [], draft: null, history: [], lines: null, labels: null,
    drawing: false, erasing: false, erasedAny: false, textPending: null, saveTimer: null, loaded: false };
  try { var saved = JSON.parse(localStorage.getItem('gmkLayers.v1') || '{}');
    if (typeof saved.show === 'boolean') S.show = saved.show; } catch (e) {}
  function savePref() { try { localStorage.setItem('gmkLayers.v1', JSON.stringify({ show: S.show })); } catch (e) {} }
  function $(id) { return document.getElementById(id); }

  /* ---------- sphere math ---------- */
  function destPt(lat, lon, distKm, brgDeg) { var d = distKm / 6371, br = brgDeg * Math.PI / 180, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
    var lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [lo2 * 180 / Math.PI, la2 * 180 / Math.PI]; } // -> [lon, lat]
  function bearingDeg(a, b) { var dLo = (b[0] - a[0]) * Math.PI / 180, la1 = a[1] * Math.PI / 180, la2 = b[1] * Math.PI / 180;
    var y = Math.sin(dLo) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
  function mPerPxAt(lon, lat) {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return 1000;
    var pt = C.Cartesian3.fromDegrees(lon, lat);
    var dist = C.Cartesian3.distance(v.camera.position, pt);
    var hPx = v.scene.canvas.clientHeight || 1000;
    var fovy = (v.scene.camera.frustum && v.scene.camera.frustum.fovy) || 1.0;
    return Math.max(0.01, (2 * dist * Math.tan(fovy / 2)) / hPx);
  }
  function strokeSegments(st) {
    if (st.tool === 'text') return [];
    if (st.tool !== 'arrow' || st.pts.length < 2) return st.pts.length > 1 ? [st.pts] : [];
    var a = st.pts[0], b = st.pts[st.pts.length - 1];
    var brg = bearingDeg(a, b), barb = st.barbM || Math.max(10, st.wM * 4);
    return [st.pts, [b, destPt(b[1], b[0], barb / 1000, brg + 180 - 32)], [b, destPt(b[1], b[0], barb / 1000, brg + 180 + 32)]];
  }

  /* ---------- rendering ---------- */
  function clearPrims() {
    var v = store.viewer; if (!v) return;
    ['lines', 'labels'].forEach(function (k) { if (S[k]) { v.scene.primitives.remove(S[k]); S[k] = null; } });
  }
  function render() {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return;
    clearPrims();
    if (!S.show) { paintPanel(); return; }
    var lines = new C.PolylineCollection(), labels = new C.LabelCollection();
    var all = S.draft ? S.strokes.concat([S.draft]) : S.strokes;
    all.forEach(function (st) {
      var col = C.Color.fromCssColorString(st.color);
      if (st.tool === 'text') {
        labels.add({ position: C.Cartesian3.fromDegrees(st.pts[0][0], st.pts[0][1], 6000), text: st.text,
          font: '600 13px "Space Grotesk", sans-serif', fillColor: col,
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(10, -8) });
        return;
      }
      var mpp = mPerPxAt(st.pts[0][0], st.pts[0][1]);
      var wPx = Math.min(240, Math.max(st.tool === 'hl' ? 1.5 : 1, st.wM / mpp));
      var mat = C.Material.fromType('Color', { color: st.tool === 'hl' ? col.withAlpha(0.32) : col.withAlpha(0.95) });
      strokeSegments(st).forEach(function (seg) {
        var flat = []; seg.forEach(function (p) { flat.push(p[0], p[1]); });
        lines.add({ positions: C.Cartesian3.fromDegreesArrayHeights(flatHeights(flat)), width: wPx, material: mat });
      });
    });
    S.lines = lines; S.labels = labels;
    v.scene.primitives.add(lines); v.scene.primitives.add(labels);
    v.scene.requestRender();
    paintPanel();
  }
  function flatHeights(flat) { var out = []; for (var i = 0; i < flat.length; i += 2) out.push(flat[i], flat[i + 1], 4000); return out; }

  /* ---------- persistence ---------- */
  function save() {
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(function () {
      fetch('/api/markups', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'globe', strokes: S.strokes, reason: 'globe markup edit' }) }).catch(function () {});
    }, 350);
  }
  function load() {
    fetch('/api/markups?scope=globe').then(function (r) { return r.json(); })
      .then(function (j) { S.strokes = Array.isArray(j.strokes) ? j.strokes : []; S.loaded = true; render(); })
      .catch(function () { S.loaded = true; });
  }
  function snapshotHistory() { S.history.push(JSON.stringify(S.strokes)); if (S.history.length > 40) S.history.shift(); }
  function undo() { var p = S.history.pop(); if (p == null) return; S.strokes = JSON.parse(p); S.draft = null; save(); render(); }
  function clearAll() { if (!S.strokes.length) return; snapshotHistory(); S.strokes = []; save(); render(); }
  function addStroke(st) {
    if (!st || !st.tool || !Array.isArray(st.pts) || !st.pts.length) return null;
    snapshotHistory();
    var full = { id: 'mk-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e5).toString(36),
      tool: st.tool, color: /^#[0-9a-fA-F]{6}$/.test(st.color || '') ? st.color : S.color,
      wM: Number(st.wM) > 0 ? Number(st.wM) : 5, pts: st.pts, ts: Date.now() };
    if (st.tool === 'arrow') full.barbM = Number(st.barbM) > 0 ? Number(st.barbM) : Math.max(10, full.wM * 4);
    if (st.tool === 'text') { full.text = String(st.text || '').slice(0, 120); if (!full.text) { S.history.pop(); return null; } }
    S.strokes.push(full); save(); render();
    return full;
  }

  /* ---------- toolbar (same tray as the boards) ---------- */
  function ensureBar() {
    var bar = $('globe-markup-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'globe-markup-bar'; bar.hidden = true;
    var tools = [['pen', 'PEN'], ['hl', 'MARKER'], ['arrow', 'ARROW'], ['text', 'TEXT'], ['erase', 'ERASE']];
    var h = '<span class="mk-label">MARKUP</span>';
    tools.forEach(function (t) { h += '<button type="button" class="mk-btn" data-tool="' + t[0] + '">' + t[1] + '</button>'; });
    h += '<span class="mk-sep"></span>';
    COLORS.forEach(function (c) { h += '<button type="button" class="mk-swatch" data-color="' + c + '" style="background:' + c + '" aria-label="color ' + c + '"></button>'; });
    h += '<button type="button" class="mk-btn" id="gmk-width">THIN</button>';
    h += '<span class="mk-sep"></span>';
    h += '<button type="button" class="mk-btn" id="gmk-undo">UNDO</button>';
    h += '<button type="button" class="mk-btn" id="gmk-clear">CLEAR</button>';
    h += '<button type="button" class="mk-btn mk-done" id="gmk-done">DONE</button>';
    h += '<div class="mk-hint">Draw on the globe · drag between strokes to orbit · Esc exits</div>';
    bar.innerHTML = h;
    document.body.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tool]'); if (t) { setTool(t.dataset.tool); return; }
      var sw = e.target.closest('[data-color]'); if (sw) { S.color = sw.dataset.color; paintBar(); return; }
      if (e.target.id === 'gmk-width') { S.thick = !S.thick; paintBar(); }
      else if (e.target.id === 'gmk-undo') undo();
      else if (e.target.id === 'gmk-clear') clearAll();
      else if (e.target.id === 'gmk-done') setActive(false);
    });
    var inp = document.createElement('input');
    inp.id = 'globe-markup-text'; inp.type = 'text'; inp.maxLength = 120;
    inp.placeholder = 'Note…  (Enter to pin, Esc to cancel)'; inp.hidden = true;
    document.body.appendChild(inp);
    inp.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') commitText();
      else if (e.key === 'Escape') cancelText();
    });
    inp.addEventListener('blur', function () { if (!inp.hidden && S.textPending) commitText(); });
    return bar;
  }
  function paintBar() {
    var bar = $('globe-markup-bar'); if (!bar) return;
    bar.hidden = !S.active;
    bar.querySelectorAll('[data-tool]').forEach(function (b) { b.classList.toggle('on', b.dataset.tool === S.tool); });
    bar.querySelectorAll('[data-color]').forEach(function (b) { b.classList.toggle('on', b.dataset.color === S.color); });
    var w = $('gmk-width'); if (w) w.textContent = S.thick ? 'THICK' : 'THIN';
  }
  function setTool(t) { S.tool = t; cancelText(); paintBar(); }
  function openText(lonlat, px) {
    var inp = $('globe-markup-text'); if (!inp) return;
    S.textPending = { lonlat: lonlat };
    inp.value = ''; inp.hidden = false;
    var r = store.viewer.scene.canvas.getBoundingClientRect();
    inp.style.left = Math.min(window.innerWidth - 250, Math.max(8, r.left + px.x + 12)) + 'px';
    inp.style.top = Math.max(8, r.top + px.y - 14) + 'px';
    setTimeout(function () { inp.focus(); }, 0);
  }
  function commitText() {
    var inp = $('globe-markup-text'); if (!inp || !S.textPending) return;
    var txt = inp.value.trim(), at = S.textPending.lonlat;
    S.textPending = null; inp.hidden = true;
    if (txt) addStroke({ tool: 'text', color: S.color, wM: 5, pts: [at], text: txt });
  }
  function cancelText() { var inp = $('globe-markup-text'); S.textPending = null; if (inp) inp.hidden = true; }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var h = '<div class="lp-sec">MARKUP</div>';
    h += '<div class="gm-btn-row"><button type="button" id="gmk-toggle" class="gm-btn' + (S.active ? ' on' : '') + '">' + (S.active ? 'MARKUP — ON' : 'MARKUP — DRAW ON THE GLOBE') + '</button></div>';
    h += '<label class="lp-row' + (S.show ? '' : ' off') + '"><input type="checkbox" data-gmk-key="show"' + (S.show ? ' checked' : '') + '><span><span class="gmk-dot"></span>Show markups</span><span class="cnt">' + S.strokes.length + '</span></label>';
    h += '<div class="lp-note dim">Your own ink: geo-anchored, ground-width, saved per surface. Not data — never an event or a source.</div>';
    return h;
  }
  function paintPanel() { var sec = document.getElementById('gmk-lp-sec'); if (sec) sec.innerHTML = panelHtml(); }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gmk-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gmk-lp-sec'; sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }

  /* ---------- drawing ---------- */
  function pickLonLat(winPos) {
    var v = store.viewer, C = window.Cesium;
    var cart = v.camera.pickEllipsoid(winPos, v.scene.globe.ellipsoid);
    if (!cart) return null;
    var carto = C.Cartographic.fromCartesian(cart);
    return [C.Math.toDegrees(carto.longitude), C.Math.toDegrees(carto.latitude)];
  }
  function draftWidthM(tool, lonlat) {
    var base = (WIDTHS[tool] || WIDTHS.pen)[S.thick ? 'thick' : 'thin'];
    return Math.max(0.05, base * mPerPxAt(lonlat[0], lonlat[1]));
  }
  var lastPx = null;
  function pushPoint(lonlat, px) {
    var d = S.draft; if (!d) return;
    if (lastPx && Math.hypot(px.x - lastPx.x, px.y - lastPx.y) < 3) return;
    lastPx = px;
    if (d.tool === 'arrow') d.pts = [d.pts[0], lonlat];
    else d.pts.push(lonlat);
    render();
  }
  function eraseAt(winPos) {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return;
    for (var i = S.strokes.length - 1; i >= 0; i--) {
      var st = S.strokes[i], segs = st.tool === 'text' ? [[st.pts[0], st.pts[0]]] : strokeSegments(st), hit = false;
      for (var j = 0; j < segs.length && !hit; j++) for (var k = 0; k < segs[j].length && !hit; k++) {
        var w = C.SceneTransforms.worldToWindowCoordinates(v.scene, C.Cartesian3.fromDegrees(segs[j][k][0], segs[j][k][1], 4000));
        if (w && Math.hypot(winPos.x - w.x, winPos.y - w.y) < 16) hit = true;
      }
      if (hit) { S.strokes.splice(i, 1); S.erasedAny = true; render(); return; }
    }
  }
  function setCamInputs(onoff) {
    var v = store.viewer; if (v) v.scene.screenSpaceCameraController.enableInputs = onoff;
  }
  function setActive(v) {
    S.active = !!v;
    cancelText();
    if (!S.active) { S.draft = null; S.drawing = false; S.erasing = false; setCamInputs(true); render(); }
    paintBar(); paintPanel();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; S.lines = S.labels = null; }
    if (store.built) return;
    store.built = true;
    ensureBar();
    var C = window.Cesium;
    var handler = new C.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(function (down) {
      if (!S.active) return;
      var ll = pickLonLat(down.position); if (!ll) return;
      if (S.tool === 'text') { openText(ll, down.position); return; }
      if (S.tool === 'erase') { snapshotHistory(); S.erasing = true; S.erasedAny = false; setCamInputs(false); eraseAt(down.position); return; }
      setCamInputs(false);
      S.drawing = true; lastPx = { x: down.position.x, y: down.position.y };
      S.draft = { id: 'draft', tool: S.tool, color: S.color, wM: draftWidthM(S.tool, ll), pts: [ll], ts: Date.now() };
      if (S.draft.tool === 'arrow') S.draft.barbM = Math.max(10, S.draft.wM * 4);
      render();
    }, C.ScreenSpaceEventType.LEFT_DOWN);
    handler.setInputAction(function (move) {
      if (!S.active) return;
      if (S.erasing) { eraseAt(move.endPosition); return; }
      if (!S.drawing || !S.draft) return;
      var ll = pickLonLat(move.endPosition); if (!ll) return;
      pushPoint(ll, move.endPosition);
    }, C.ScreenSpaceEventType.MOUSE_MOVE);
    var endStroke = function () {
      if (S.erasing) { S.erasing = false; if (S.erasedAny) save(); else S.history.pop(); render(); }
      if (S.drawing && S.draft) { var d = S.draft; S.draft = null; if (d.pts.length > 1 || d.tool === 'arrow') addStroke(d); else render(); }
      S.drawing = false; lastPx = null;
      setCamInputs(true);
    };
    handler.setInputAction(endStroke, C.ScreenSpaceEventType.LEFT_UP);
    viewer.camera.moveEnd.addEventListener(function () { render(); }); // ground widths re-convert at the new camera
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (S.textPending) cancelText();
      else if (S.active) setActive(false);
    });
    var lb = document.getElementById('layers-body');
    if (lb && !store._panelObs) {
      store._panelObs = new MutationObserver(function () { injectPanelSection(); });
      store._panelObs.observe(lb, { childList: true });
      lb.addEventListener('change', function (e) {
        var cb = e.target;
        if (!cb || !cb.dataset || cb.dataset.gmkKey !== 'show') return;
        S.show = cb.checked; savePref(); render();
      });
      lb.addEventListener('click', function (e) { if (e.target && e.target.id === 'gmk-toggle') setActive(!S.active); });
      injectPanelSection();
    }
    load(); render();
  }

  window.GlobeMarkup = {
    attach: attach,
    toggle: function () { setActive(!S.active); },
    setActive: setActive,
    isActive: function () { return S.active; },
    addStroke: addStroke,
    setShow: function (v) { S.show = !!v; savePref(); render(); },
    stats: function () { return { active: S.active, strokes: S.strokes.length, loaded: S.loaded, show: S.show }; },
    _store: S,
  };
})();

