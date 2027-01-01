/* Zoom-gated visibility — the globe governor (the operator item 15, Dec 28).
   Every indicator class gets a judged zoom range. Too far out, dense
   catalogs do not render as individual points: they are hidden, or
   thinned to a top tier, per class. Core situational layers (events,
   clusters, cables, airspace, weather warnings, pins, wanted markers)
   stay visible at every zoom — they ARE the global picture.

   Bands, by Cesium camera height:
     B0 GLOBAL    > 7,000 km   whole-planet / hemisphere view
     B1 CONTINENT 2,800–7,000 km
     B2 REGION    800–2,800 km
     B3 METRO     220–800 km
     B4 LOCAL     < 220 km

   Modules opt in two ways:
     1. In their applyVisibility: show = on[key] && CIZoom.atLeast('B3')
        (defensive: if this file failed to load, atLeast defaults true —
        layers behave exactly as before, nothing can break).
     2. CIZoom.register(key, fn): fn re-runs whenever the band changes,
        so visibility tracks the camera without the module wiring its
        own camera listeners.
   The legend derives from the same checkbox state as before; a layer
   that is ON but zoom-gated out is simply not drawn — the layers panel
   row count badge still shows its catalog size. */
(function () {
  'use strict';
  var BANDS = ['B0', 'B1', 'B2', 'B3', 'B4'];
  var current = 'B0';
  var registry = {};
  var viewerRef = null;

  function bandForHeight(h) {
    if (h > 7000000) return 'B0';
    if (h > 2800000) return 'B1';
    if (h > 800000) return 'B2';
    if (h > 220000) return 'B3';
    return 'B4';
  }
  function recompute() {
    var v = viewerRef;
    if (!v || !v.camera) return;
    var h = 9200000;
    try { h = v.camera.positionCartographic.height; } catch (e) {}
    var b = bandForHeight(h);
    if (b === current) return;
    current = b;
    Object.keys(registry).forEach(function (k) {
      try { registry[k](); } catch (e) {}
    });
    try { v.scene.requestRender(); } catch (e) {}
  }
  function attach(viewer) {
    if (!viewer || viewerRef === viewer) return;
    viewerRef = viewer;
    try { viewer.camera.moveEnd.addEventListener(recompute); } catch (e) {}
    setInterval(recompute, 2500); /* flights that settle without a clean moveEnd still re-gate */
    recompute();
  }
  /* app.js creates the Cesium viewer on its own schedule; poll for it. */
  var poll = setInterval(function () {
    try {
      var v = (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null;
      if (v) { attach(v); clearInterval(poll); }
    } catch (e) {}
  }, 800);
  setTimeout(function () { clearInterval(poll); }, 120000);

  /* M4 — ZOOM DETAIL LADDER, globe twin (UI-3, 2026-12-31). The board's
     written ladder (board.js, ZOOM_MIN / LADDER_RICH_ZOOM) in Cesium
     bands: AGGREGATE = B0–B1 (aggregates + highest-severity only),
     CLASS = B2 (top tiers materialise), INDIVIDUAL = B3 (catalog
     classes render individually — the band the catalog modules already
     gate on via atLeast('B3')), PREVIEW-RICH = B4. Per-class minimum
     bands below are the audit result across the globe-* modules: core
     situational classes have no floor (they ARE the global picture);
     dense catalogs floor at B3; the densest (landmarks/universities
     full catalogs) keep their top tier at B2, full set at B3. */
  var LADDER_MIN_BAND = {
    events: 'B0', clusters: 'B0', cables: 'B0', airspace: 'B0', wx: 'B0', pins: 'B0', wanted: 'B0',
    movement: 'B0', space: 'B0', radio: 'B1', internet: 'B1', exchanges: 'B1', rail: 'B2',
    energy: 'B2', sites: 'B3', landmarks: 'B3', universities: 'B3', humanitarian: 'B3',
    imagery: 'B2', terrain: 'B2', radar: 'B1',
  };
  var LADDER_PHASE = { B0: 'aggregate', B1: 'aggregate', B2: 'class', B3: 'individual', B4: 'preview-rich' };

  window.CIZoom = {
    band: function () { return current; },
    ladderPhase: function () { return LADDER_PHASE[current]; },
    ladderMinBand: function (cls) { return LADDER_MIN_BAND[cls] || 'B0'; },
    ladderAllows: function (cls) {
      var min = LADDER_MIN_BAND[cls];
      if (!min) return true;
      return BANDS.indexOf(current) >= BANDS.indexOf(min);
    },
    previewRich: function () { return current === 'B4'; },
    LADDER_MIN_BAND: LADDER_MIN_BAND,
    atLeast: function (minBand) {
      return BANDS.indexOf(current) >= BANDS.indexOf(minBand);
    },
    register: function (key, fn) {
      if (typeof fn === 'function') registry[key] = fn;
    },
    _attach: attach,
    _recompute: recompute,
  };
})();
