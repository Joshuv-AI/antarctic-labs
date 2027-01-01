/* GLOBE RAIL LAYER — additive module for the Cesium parent globe.
   Major rail + metro stations as a toggleable point class (feeds/rail.js
   catalog, served through the ONE transit model at /api/transit-stops
   with major=1). Lines are board-scale data and deliberately NOT here —
   at globe scale a rail network is noise; stations of major systems are
   the global fact. Own PointPrimitiveCollections, so app.js's
   entities.removeAll() never touches them; app.js calls
   GlobeRail.attach(cesiumViewer) beside GlobeSpace/GlobeSites.
   ICON AUDIT (2026-12-28): dots + name labels BY DESIGN — audited, no
   change. Stations render at transit density (major-systems catalog);
   the prominent tier is already distinguished by the name labels
   (sitelinks ≥ 30, plus all Amtrak). The feed marks no interchange /
   hub flag a chip tier could key on (records carry sitelinks + source
   only), and chipping one tier on a guessed proxy would invent a
   distinction the data does not state. If the feed gains a real
   interchange field, chip that tier with GlobeGlyphs 'train'.
   Toggles
   are appended into the globe's layers panel (#layers-body) by a
   MutationObserver, since the panel re-renders on every snapshot. */
(function () {
  'use strict';
  var SETS = [
    { key: 'rail', mode: 'rail', label: 'Rail stations — major', color: '#B79CED', size: 5, def: false },
    { key: 'subway', mode: 'subway', label: 'Metro stations — major', color: '#7FCEF0', size: 5, def: false },
  ];
  var FETCH_CAP = 60000, LABEL_MIN_SITELINKS = 30;
  var store = { viewer: null, built: false, points: {}, labels: {}, data: { rail: [], subway: [] }, counts: {}, lastFetch: 0 };
  var on = {};
  try { on = JSON.parse(localStorage.getItem('railLayers.v1') || '{}'); } catch (e) { on = {}; }
  SETS.forEach(function (s) { if (typeof on[s.key] !== 'boolean') on[s.key] = s.def; });
  function saveOn() { try { localStorage.setItem('railLayers.v1', JSON.stringify(on)); } catch (e) {} }
  /* Zoom gating (the operator item 15): station points + labels are a
     metro-scale read → METRO band (B3). This module carries NO rail
     line geometry (lines are board-scale by design, see header), so
     there is no line layer here to floor at B2. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  function fetchSet(s) {
    return fetch('/api/transit-stops?mode=' + s.mode + '&major=1&limit=' + FETCH_CAP)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        store.data[s.key] = (j.stops || []).filter(function (r) { return r.lat != null && r.lon != null; });
        store.counts[s.key] = { matched: j.matched || 0, total: j.total || 0 };
      }).catch(function () { /* last-good stays */ });
  }
  function fetchAll() {
    store.lastFetch = Date.now();
    Promise.all(SETS.map(fetchSet)).then(function () {
      buildAll();
      window.GlobeRail.ready = true;
      window.__globeRailPoints = SETS.reduce(function (n, s) { return n + store.data[s.key].length; }, 0);
      injectPanelSection(true);
    });
  }

  function buildSet(s) {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points[s.key]) { v.scene.primitives.remove(store.points[s.key]); store.points[s.key] = null; }
    if (store.labels[s.key]) { v.scene.primitives.remove(store.labels[s.key]); store.labels[s.key] = null; }
    var recs = store.data[s.key];
    if (!recs.length) return;
    var coll = new C.PointPrimitiveCollection();
    var labels = new C.LabelCollection();
    var col = C.Color.fromCssColorString(s.color);
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      var pos = C.Cartesian3.fromDegrees(r.lon, r.lat);
      if (on[s.key]) coll.add({ position: pos, color: col, pixelSize: s.size, outlineColor: C.Color.BLACK, outlineWidth: 1 });
      if (on[s.key] && ((r.sitelinks || 0) >= LABEL_MIN_SITELINKS || r.source === 'amtrak')) {
        labels.add({ position: pos, text: r.name, font: '10px sans-serif', fillColor: C.Color.WHITE,
          outlineColor: C.Color.BLACK, outlineWidth: 2, style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(7, -4), scale: 0.9 });
      }
    }
    coll.show = !!on[s.key] && zg('B3'); labels.show = !!on[s.key] && zg('B3');
    v.scene.primitives.add(coll); v.scene.primitives.add(labels);
    store.points[s.key] = coll; store.labels[s.key] = labels;
  }
  function buildAll() { SETS.forEach(buildSet); store.built = true; }
  function applyVis() {
    SETS.forEach(function (s) {
      if (store.points[s.key]) store.points[s.key].show = !!on[s.key] && zg('B3');
      if (store.labels[s.key]) store.labels[s.key].show = !!on[s.key] && zg('B3');
    });
  }

  /* ---------- layers-panel section (MutationObserver, globe-space pattern) ---------- */
  function injectPanelSection() {
    var bodyEl = document.getElementById('layers-body');
    if (!bodyEl || bodyEl.querySelector('[data-rail-section]')) return;
    var sec = document.createElement('div');
    sec.setAttribute('data-rail-section', '1');
    var rows = SETS.map(function (s) {
      var n = store.data[s.key].length;
      var c = store.counts[s.key];
      var note = c && c.matched > n ? 'first ' + n + ' of ' + c.matched : String(n);
      return '<label class="lp-row"><input type="checkbox" data-rail-toggle="' + s.key + '"' + (on[s.key] ? ' checked' : '') + '>' +
        '<span class="lp-dot" style="background:' + s.color + '"></span><span class="lp-name">' + esc(s.label) + '</span>' +
        '<span class="lp-count">' + note + '</span></label>';
    }).join('');
    sec.innerHTML = '<div class="lp-group">RAIL — MAJOR STATIONS</div>' + rows +
      '<div class="lp-note">Major stations only (sitelink-ranked / network hubs). Rail + metro LINES are board-scale — open a daughter board.</div>';
    bodyEl.appendChild(sec);
    sec.querySelectorAll('[data-rail-toggle]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        on[cb.getAttribute('data-rail-toggle')] = cb.checked; saveOn(); applyVis();
      });
    });
  }
  var mo = new MutationObserver(function () { injectPanelSection(false); });
  function watchPanel() {
    var bodyEl = document.getElementById('layers-body');
    if (bodyEl) { mo.observe(bodyEl, { childList: true }); injectPanelSection(false); }
    else setTimeout(watchPanel, 1500);
  }

  window.GlobeRail = {
    ready: false,
    attach: function (viewer) {
      if (store.viewer || !viewer || !window.Cesium) return;
      store.viewer = viewer;
      if (window.CIZoom) window.CIZoom.register('rail', applyVis);
      watchPanel();
      fetchAll();
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60000) fetchAll(); }, 60000);
    },
    refresh: fetchAll,
    _store: store, _on: on,
  };
})();
