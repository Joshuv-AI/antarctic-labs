/* BOARD MARKUP — the operator's own ink on a daughter board (the operator,
   2026-12-28, Apple-Markup spirit). A MODE, not a screen: entering it
   changes nothing else on the board — route plans, alternates, the PLAN
   panel and every layer stay exactly as they were; ink renders above the
   map's data layers (routes included) and below the DOM cards. While the
   mode is on, drawing owns the pointer (route-selection clicks and marker
   clicks stand down); on exit, the board is handed back untouched.

   GEO-ANCHORED, GROUND-WIDTH strokes: a stroke stores [lon,lat] points
   and its width in GROUND METERS (wM) — the chosen screen width converted
   through the meters-per-pixel of the zoom it was drawn at. Rendering
   converts wM back to pixels at the current zoom, so fine marks drawn
   zoomed-in stay fine on the ground and broad bands drawn zoomed-out stay
   broad: ink on a real map, not screen graffiti. Two width classes
   (THIN / THICK) are two ground widths at draw time.

   Tools (the whole set): PEN · MARKER (highlighter) · ARROW · TEXT ·
   ERASE (stroke-level), 4 palette colors, UNDO, CLEAR. Markups persist
   per board via /api/markups (server store, audit-logged) and show/hide
   with the MARKUP row in the layer panel. Navigation mid-session: wheel /
   pinch zoom stays live, hold SPACE to pan, two-finger touch navigates.
   Esc exits the mode. */
(function () {
  'use strict';
  var COLORS = ['#FF7A29', '#34E0C8', '#E8B33C', '#FF2E2E'];
  var WIDTHS = { pen: { thin: 2.5, thick: 6 }, hl: { thin: 14, thick: 28 }, arrow: { thin: 2.5, thick: 6 } };
  var S = { active: false, tool: 'pen', color: COLORS[0], thick: false,
    strokes: [], draft: null, history: [], notes: [], scope: null, loaded: false,
    drawing: false, erasing: false, erasedAny: false, spaceHeld: false, pointers: 0,
    saveTimer: null, wired: false, textPending: null, lastMpp: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function boardScope() { try { return 'board:' + boardId; } catch (e) { return 'board:unknown'; } }
  function isVis() { try { return typeof vis === 'undefined' || vis.markup !== false; } catch (e) { return true; } }

  /* ---------- ground math (board.js helpers are shared globals) ---------- */
  function metersPerPixel() {
    if (!map) return 1;
    var c = map.getCenter(), p = map.project(c), ll = map.unproject([p.x + 100, p.y]);
    var m = havKm([c.lat, c.lng], [ll.lat, ll.lng]) * 1000 / 100;
    return m > 0 ? m : 1;
  }
  function destLonLat(lon, lat, distM, brgDeg) {
    var p = destPt(lat, lon, distM / 1000, brgDeg); // board.js destPt -> [lat, lon]
    return [p[1], p[0]];
  }
  function strokeSegments(st) {
    // Render segments for a stroke: shaft lines (+ arrow barbs). Each entry
    // is an array of [lon,lat] forming one LineString.
    if (st.tool === 'text') return [];
    if (st.tool !== 'arrow' || st.pts.length < 2) return st.pts.length > 1 ? [st.pts] : [];
    var a = st.pts[0], b = st.pts[st.pts.length - 1];
    var brg = bearingDeg({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] });
    var barb = st.barbM || Math.max(10, st.wM * 4);
    var b1 = destLonLat(b[0], b[1], barb, brg + 180 - 32);
    var b2 = destLonLat(b[0], b[1], barb, brg + 180 + 32);
    return [st.pts, [b, b1], [b, b2]];
  }
  function buildFeatures() {
    var mpp = metersPerPixel(); S.lastMpp = mpp;
    var feats = [];
    var all = S.draft ? S.strokes.concat([S.draft]) : S.strokes;
    for (var i = 0; i < all.length; i++) {
      var st = all[i];
      var wPx = Math.min(240, Math.max(st.tool === 'hl' ? 1.5 : 0.6, st.wM / mpp));
      var segs = strokeSegments(st);
      for (var j = 0; j < segs.length; j++) feats.push({ type: 'Feature',
        geometry: { type: 'LineString', coordinates: segs[j] },
        properties: { kind: st.tool === 'hl' ? 'hl' : 'line', color: st.color, wPx: Math.round(wPx * 10) / 10 } });
    }
    return { type: 'FeatureCollection', features: feats };
  }

  /* ---------- rendering ---------- */
  function ensureLayers() {
    if (!map) return false;
    // Do NOT gate on map.isStyleLoaded(): with any remote source pending
    // (dead-egress tile hosts) it can stay false forever while the style
    // itself is fully usable — that starved this layer of its source in
    // every capture session (probe 2026-12-28: strokes loaded, layers
    // never created). Adding to a set style is legal while it loads.
    try {
      if (!map.getStyle()) return false;
      if (!map.getSource('markup-src')) {
        map.addSource('markup-src', { type: 'geojson', data: buildFeatures() });
        map.addLayer({ id: 'markup-hl', type: 'line', source: 'markup-src',
          filter: ['==', ['get', 'kind'], 'hl'],
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: isVis() ? 'visible' : 'none' },
          paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'wPx'], 'line-opacity': 0.32 } });
        map.addLayer({ id: 'markup-line', type: 'line', source: 'markup-src',
          filter: ['==', ['get', 'kind'], 'line'],
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: isVis() ? 'visible' : 'none' },
          paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'wPx'], 'line-opacity': 0.95 } });
      }
      return !!map.getSource('markup-src');
    } catch (e) { return false; }
  }
  function render() {
    if (!map) return;
    if (ensureLayers()) { var src = map.getSource('markup-src'); if (src) src.setData(buildFeatures()); }
    // Ink stays above every data layer — the planner's route lines included
    // (they render as a normal layer set; markup is a mode drawn over them).
    try { if (map.getLayer('markup-hl')) map.moveLayer('markup-hl'); if (map.getLayer('markup-line')) map.moveLayer('markup-line'); } catch (e) {}
    for (var i = 0; i < S.notes.length; i++) S.notes[i].remove();
    S.notes = [];
    if (isVis()) {
      for (var j = 0; j < S.strokes.length; j++) {
        var st = S.strokes[j];
        if (st.tool !== 'text') continue;
        var el = document.createElement('div');
        el.className = 'markup-note';
        el.style.color = st.color; el.style.borderColor = st.color;
        el.textContent = st.text;
        S.notes.push(new maplibregl.Marker({ element: el, anchor: 'left', offset: [10, -10] })
          .setLngLat(st.pts[0]).addTo(map));
      }
    }
    paintBar();
  }
  function applyVisibility() {
    if (!map) return;
    var v = isVis() ? 'visible' : 'none';
    if (map.getLayer('markup-hl')) map.setLayoutProperty('markup-hl', 'visibility', v);
    if (map.getLayer('markup-line')) map.setLayoutProperty('markup-line', 'visibility', v);
    render();
  }

  /* ---------- persistence (server store, audit-logged) ---------- */
  function save() {
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(function () {
      fetch('/api/markups', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: S.scope, strokes: S.strokes, reason: 'board markup edit' }) }).catch(function () {});
      /* WATCH JOURNAL (Debrief C): markup saves are watch events —
         coalesced journal-side so a drawing session is one timeline
         entry, not one per stroke. */
      if (window.CIWatch) CIWatch.log('markup', {
        title: 'Markup saved — ' + S.strokes.length + ' stroke' + (S.strokes.length === 1 ? '' : 's') + ' on this board',
        source: 'YOU', note: 'MARKUP SAVED', coalesceMs: 30000,
      });
    }, 350);
  }
  function loadScope() {
    var sc = boardScope();
    if (sc === S.scope && S.loaded) return;
    S.scope = sc; S.loaded = false; S.history = [];
    fetch('/api/markups?scope=' + encodeURIComponent(sc)).then(function (r) { return r.json(); })
      .then(function (j) { if (S.scope !== sc) return; S.strokes = Array.isArray(j.strokes) ? j.strokes : []; S.loaded = true; render(); })
      .catch(function () { S.strokes = []; S.loaded = true; render(); });
  }

  /* ---------- history ---------- */
  function snapshotHistory() {
    S.history.push(JSON.stringify(S.strokes));
    if (S.history.length > 40) S.history.shift();
  }
  function undo() {
    var prev = S.history.pop();
    if (prev == null) return;
    S.strokes = JSON.parse(prev); S.draft = null;
    save(); render();
  }
  function clearAll() {
    if (!S.strokes.length) return;
    snapshotHistory(); S.strokes = []; save(); render();
  }
  function addStroke(st) { // QA + programmatic entry — same path as a drawn commit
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

  /* ---------- toolbar ---------- */
  function ensureBar() {
    var bar = $('markup-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'markup-bar'; bar.hidden = true;
    var tools = [['pen', 'PEN'], ['hl', 'MARKER'], ['arrow', 'ARROW'], ['text', 'TEXT'], ['erase', 'ERASE']];
    var h = '<span class="mk-label">MARKUP</span>';
    tools.forEach(function (t) { h += '<button type="button" class="mk-btn" data-tool="' + t[0] + '">' + t[1] + '</button>'; });
    h += '<span class="mk-sep"></span>';
    COLORS.forEach(function (c) { h += '<button type="button" class="mk-swatch" data-color="' + c + '" style="background:' + c + '" aria-label="color ' + c + '"></button>'; });
    h += '<button type="button" class="mk-btn" id="mk-width">THIN</button>';
    h += '<span class="mk-sep"></span>';
    h += '<button type="button" class="mk-btn" id="mk-undo">UNDO</button>';
    h += '<button type="button" class="mk-btn" id="mk-clear">CLEAR</button>';
    h += '<button type="button" class="mk-btn mk-done" id="mk-done">DONE</button>';
    h += '<div class="mk-hint">Draw on the map · scroll / pinch zooms · hold SPACE to pan · Esc exits</div>';
    bar.innerHTML = h;
    document.body.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tool]');
      if (t) { setTool(t.dataset.tool); return; }
      var sw = e.target.closest('[data-color]');
      if (sw) { S.color = sw.dataset.color; paintBar(); return; }
      if (e.target.id === 'mk-width') { S.thick = !S.thick; paintBar(); }
      else if (e.target.id === 'mk-undo') undo();
      else if (e.target.id === 'mk-clear') clearAll();
      else if (e.target.id === 'mk-done') setActive(false);
    });
    var inp = document.createElement('input');
    inp.id = 'markup-text-input'; inp.type = 'text'; inp.maxLength = 120;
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
    var bar = $('markup-bar'); if (!bar) return;
    bar.hidden = !S.active;
    bar.querySelectorAll('[data-tool]').forEach(function (b) { b.classList.toggle('on', b.dataset.tool === S.tool); });
    bar.querySelectorAll('[data-color]').forEach(function (b) { b.classList.toggle('on', b.dataset.color === S.color); });
    var w = $('mk-width'); if (w) w.textContent = S.thick ? 'THICK' : 'THIN';
  }
  function setTool(t) { S.tool = t; cancelText(); paintBar(); if (map) map.getCanvas().style.cursor = 'crosshair'; }

  /* ---------- text notes ---------- */
  function openText(lonlat, px) {
    var inp = $('markup-text-input'); if (!inp) return;
    S.textPending = { lonlat: lonlat };
    inp.value = ''; inp.hidden = false;
    inp.style.left = Math.min(window.innerWidth - 250, Math.max(8, px.x + 12)) + 'px';
    inp.style.top = Math.max(8, px.y - 14) + 'px';
    setTimeout(function () { inp.focus(); }, 0);
  }
  function commitText() {
    var inp = $('markup-text-input'); if (!inp || !S.textPending) return;
    var txt = inp.value.trim(), at = S.textPending.lonlat;
    S.textPending = null; inp.hidden = true;
    if (txt) addStroke({ tool: 'text', color: S.color, wM: 5, pts: [at], text: txt });
  }
  function cancelText() { var inp = $('markup-text-input'); S.textPending = null; if (inp) inp.hidden = true; }

  /* ---------- drawing ---------- */
  function canvasPoint(e) {
    var r = map.getCanvas().getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function draftWidthM(tool) {
    var base = (WIDTHS[tool] || WIDTHS.pen)[S.thick ? 'thick' : 'thin'];
    return Math.max(0.05, base * metersPerPixel());
  }
  function pushDraftPoint(lonlat) {
    var d = S.draft; if (!d) return;
    var last = d.pts[d.pts.length - 1];
    if (last) {
      var p1 = map.project([last[0], last[1]]), p2 = map.project([lonlat.lng, lonlat.lat]);
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 2.5) return;
    }
    if (d.tool === 'arrow') d.pts = [d.pts[0], [lonlat.lng, lonlat.lat]];
    else d.pts.push([lonlat.lng, lonlat.lat]);
    render();
  }
  function eraseAt(px) {
    var hit = null;
    for (var i = S.strokes.length - 1; i >= 0 && !hit; i--) {
      var st = S.strokes[i];
      var segs = st.tool === 'text' ? [[st.pts[0], st.pts[0]]] : strokeSegments(st);
      for (var j = 0; j < segs.length && !hit; j++) {
        var pts = segs[j];
        for (var k = 0; k < pts.length; k++) {
          var q = map.project([pts[k][0], pts[k][1]]);
          var dist = k === 0 ? Math.hypot(px.x - q.x, px.y - q.y) : segDist(px, map.project([pts[k - 1][0], pts[k - 1][1]]), q);
          if (dist < 14) { hit = i; break; }
        }
      }
    }
    if (hit != null) { S.strokes.splice(hit, 1); S.erasedAny = true; render(); }
  }
  function segDist(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    var t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function onDown(e) {
    if (!S.active || !map) return;
    if (e.target !== map.getCanvas()) return; // only strokes that start on the map itself draw (cards/panels keep their clicks)
    S.pointers++;
    if (S.spaceHeld) return; // pan gesture — the map keeps it
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) { // second finger: cancel the stroke, let the pinch navigate
      if (S.draft) { S.draft = null; render(); }
      map.dragPan.enable(); return;
    }
    var px = canvasPoint(e), lonlat = map.unproject([px.x, px.y]);
    if (S.tool === 'text') { openText([lonlat.lng, lonlat.lat], px); return; }
    map.dragPan.disable(); // this gesture draws; pan returns on release
    if (S.tool === 'erase') { snapshotHistory(); S.erasing = true; S.erasedAny = false; eraseAt(px); return; }
    S.drawing = true;
    S.draft = { id: 'draft', tool: S.tool, color: S.color, wM: draftWidthM(S.tool), pts: [[lonlat.lng, lonlat.lat]], ts: Date.now() };
    if (S.draft.tool === 'arrow') S.draft.barbM = Math.max(10, S.draft.wM * 4);
    render();
  }
  function onMove(e) {
    if (!S.active || !map || !e.isPrimary) return;
    var px = canvasPoint(e);
    if (S.erasing) { eraseAt(px); return; }
    if (!S.drawing || !S.draft) return;
    pushDraftPoint(map.unproject([px.x, px.y]));
  }
  function onUp(e) {
    if (S.pointers > 0) S.pointers--;
    if (!map) return;
    if (S.erasing) { S.erasing = false; if (S.erasedAny) { save(); } else S.history.pop(); render(); }
    if (S.drawing && S.draft) {
      var d = S.draft; S.draft = null; S.drawing = false;
      if (d.pts.length > 1 || d.tool === 'arrow') addStroke(d); else render();
    }
    S.drawing = false;
    if (S.active) map.dragPan.enable(); // navigation back between strokes
  }

  /* ---------- mode ---------- */
  function setActive(v) {
    S.active = !!v;
    cancelText();
    // Shared contract with the field planner (board-plan.js): it suspends
    // its own input while markup is active and resumes untouched on exit.
    window.__ciMarkup = { active: S.active };
    try { window.dispatchEvent(new CustomEvent('ci-markup', { detail: { active: S.active } })); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('ci-markup-mode', { detail: { active: S.active } })); } catch (e) {}
    if (map) {
      map.getCanvas().style.cursor = S.active ? 'crosshair' : '';
      map.dragPan.enable();
      map.getContainer().classList.toggle('markup-on', S.active);
    }
    paintBar();
    try { renderLayerControl(); } catch (e) {}
  }
  function wire() {
    if (S.wired || !map) return;
    S.wired = true;
    ensureBar();
    var container = map.getContainer();
    container.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    var raf = null;
    var syncData = function () { // ground widths re-convert at the new zoom; ink re-tops the layer stack
      if (!ensureLayers()) return;
      var src = map.getSource('markup-src'); if (src) src.setData(buildFeatures());
      try { if (map.getLayer('markup-hl')) map.moveLayer('markup-hl'); if (map.getLayer('markup-line')) map.moveLayer('markup-line'); } catch (e) {}
    };
    map.on('zoom', function () { if (raf) return; raf = requestAnimationFrame(function () { raf = null; syncData(); }); });
    map.on('moveend', syncData);
    map.on('style.load', function () { ensureLayers(); render(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === ' ' && S.active && !S.textPending && document.activeElement !== $('markup-text-input')) { S.spaceHeld = true; }
      if (e.key === 'Escape') {
        if (S.textPending) cancelText();
        else if (S.active) setActive(false);
      }
    });
    document.addEventListener('keyup', function (e) { if (e.key === ' ') S.spaceHeld = false; });
    setInterval(loadScope, 800); // board switches swap the scope's ink
    loadScope(); render();
  }
  function boot() {
    if (!window.__boardMap) { setTimeout(boot, 300); return; }
    if (map.loaded()) wire();
    else map.on('load', wire);
    setTimeout(wire, 2500); // style-gated fallback — wire() is idempotent
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.BoardMarkup = {
    toggle: function () { setActive(!S.active); },
    setActive: setActive,
    isActive: function () { return S.active; },
    setTool: setTool,
    addStroke: addStroke,
    undo: undo, clearAll: clearAll,
    applyVisibility: applyVisibility,
    count: function () { return S.strokes.length; },
    stats: function () { return { active: S.active, tool: S.tool, scope: S.scope, strokes: S.strokes.length, loaded: S.loaded, lastMpp: S.lastMpp }; },
    _store: S,
  };
})();

