/* Zoom-gated visibility — the globe governor (Joshua item 15, Dec 28).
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

  window.CIZoom = {
    band: function () { return current; },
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
