/* GLOBE IMAGERY — tiled Blue Marble refinement + honest zoom floor.
   (Map-blur fix, 2026-12-29.)

   ROOT CAUSE of the recurring blurry-globe screenshots: the globe's only
   base imagery was a SINGLE-TILE texture (app.js: SingleTileImageryProvider
   over /assets/blue-marble.jpg, 4096x2048 for the whole planet = ~9.8 km
   per texture pixel at the equator). At the default 9,200 km framing that
   is ~1:1 and looks right; at 1,800 km it is ~5x stretched; at the 120 km
   "deep" views the QA harness flew to, the entire screen is ~50 texture
   pixels wide — featureless mush, guaranteed by arithmetic, at ANY wait
   time. No renderer setting can fix a source that fine detail is not in.

   THE FIX, in three parts:
   1. REFINEMENT LAYER — NASA GIBS Blue Marble Next Generation as real
      tiles (WMTS, epsg3857 GoogleMapsCompatible_Level8, free, no key —
      the same Blue Marble imagery as the bundled texture, tiled) stacked
      directly above the bundled single-tile base. The base still paints
      instantly and offline; tiles refine it where the network answers.
      Finest level 8 = ~611 m/px at the equator (20x the base's detail).
      If GIBS never answers, the layer simply never appears and the base
      behaves exactly as before.
   2. HONEST ZOOM FLOOR — the globe camera may not go below the height
      its LOADED imagery can honestly render:
        - base texture only: 4,200,000 m (worst case ~2x stretch)
        - refinement live:     400,000 m (worst case ~1.3x stretch)
      Enforced three ways: screenSpaceCameraController.minimumZoomDistance
      (user zoom), a moveEnd clamp (programmatic setView/flyTo from any
      module), and __crucixGlobeCam clamps in app.js. The floor only ever
      DROPS, once per session, when a probe tile from GIBS has actually
      loaded — the globe can never sit at a depth its imagery has not
      proven it can fill.
   3. HANDOFF, NOT BLUR — when a view is stopped at the floor, a chip
      says so and offers the flat board map at the same center (the
      standing zoom-continuity rule: globe = global view, board = detail
      view, switching preserves the place). Street detail lives there.

   Renderer sharpness, set here at attach: maximumScreenSpaceError 1.0
   (app.js set 1.5), tileCacheSize 256 (Cesium default 100), sibling +
   ancestor tile preloading on, so pans and zooms refine fast and stay
   sharp instead of re-stretching.

   Layer order contract: base(0) < refinement(1) < terminator < radar.
   globe-terminator.js inserts its shade ABOVE window.__globeRefinementLayer
   when present; radar appends on top as before. */
(function () {
  'use strict';

  var GIBS_URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/' +
    'BlueMarble_NextGeneration/default/2004-08-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg';
  var GIBS_MAX_LEVEL = 8;              // finest GIBS BMNG level (~611 m/px)
  var FLOOR_BASE_M = 4200000;          // single-tile texture only
  var FLOOR_REFINED_M = 400000;        // GIBS refinement proven live
  var PROBE_INTERVAL_MS = 45000;
  var PROBE_MAX_TRIES = 40;

  var store = {
    viewer: null, layer: null, refined: false,
    floor: FLOOR_BASE_M, probeTries: 0, probeTimer: null,
    clamping: false, lastHeights: [], chip: null, chipShownAt: 0,
    wheelIntent: [], handoffFired: false,
  };

  function floorM() { return store.floor; }

  /* PROVEN-FLOOR EXTENSION (Integration Wave 1, 2026-12-31): another
     module (globe-terrain.js) may lower the floor when a FINER imagery
     source has actually loaded a tile through the page — the same
     proof standard as the GIBS probe above, never a promise. The floor
     only ever drops, and the reason is recorded for the status readout. */
  function noteProvenFloor(m, why) {
    if (!isFinite(m) || m <= 0 || m >= store.floor) return false;
    store.floor = m;
    store.floorWhy = why || 'finer imagery proven';
    try { if (store.viewer) store.viewer.scene.screenSpaceCameraController.minimumZoomDistance = m; } catch (e) {}
    try { if (store.viewer) store.viewer.scene.requestRender(); } catch (e) {}
    return true;
  }

  /* Probe: fetch one real GIBS tile (through the page, so the browser's
     own network path is what gets proven) for the current view center at
     level 5. Only a loaded image counts — an error or a hang proves
     nothing and the floor stays at the base-texture value. */
  function probeTileUrl() {
    var v = store.viewer;
    var lon = 0, lat = 20; /* neutral world center — only used if the camera read below throws */
    try {
      var c = v.camera.positionCartographic;
      lon = c.longitude * 180 / Math.PI; lat = c.latitude * 180 / Math.PI;
    } catch (e) {}
    var z = 5, n = Math.pow(2, z);
    var x = Math.floor((lon + 180) / 360 * n);
    var phi = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
    var y = Math.floor((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2 * n);
    x = Math.max(0, Math.min(n - 1, x)); y = Math.max(0, Math.min(n - 1, y));
    return GIBS_URL.replace('{z}', z).replace('{y}', y).replace('{x}', x);
  }
  function probe() {
    if (store.refined || !store.viewer) return;
    store.probeTries++;
    var img = new Image();
    var done = false;
    var to = setTimeout(function () { if (!done) { done = true; scheduleProbe(); } }, 20000);
    img.onload = function () {
      if (done) return; done = true; clearTimeout(to);
      store.refined = true;
      store.floor = FLOOR_REFINED_M;
      try { store.viewer.scene.screenSpaceCameraController.minimumZoomDistance = store.floor; } catch (e) {}
      try { store.viewer.scene.requestRender(); } catch (e) {}
    };
    img.onerror = function () { if (!done) { done = true; clearTimeout(to); scheduleProbe(); } };
    img.src = probeTileUrl();
  }
  function scheduleProbe() {
    if (store.refined || store.probeTries >= PROBE_MAX_TRIES) return;
    clearTimeout(store.probeTimer);
    store.probeTimer = setTimeout(probe, PROBE_INTERVAL_MS);
  }

  /* ---------- floor handoff chip ---------- */
  function ensureChip() {
    if (store.chip) return store.chip;
    var el = document.createElement('div');
    el.id = 'globe-floor-chip';
    /* Chrome colours converge on the shared GlobeKit tokens (UI-3,
       2026-12-31); layout/typography of the chip are unchanged. */
    var TK = (window.GlobeKit && GlobeKit.chrome) || { panelBg: 'rgba(10,17,26,0.96)', panelBorder: 'rgba(87,230,201,0.35)', text: '#dbe7f3' };
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:86px;z-index:70;' +
      'display:none;align-items:center;gap:10px;padding:7px 10px 7px 12px;border-radius:4px;' +
      'background:' + TK.panelBg + ';border:1px solid ' + TK.panelBorder + ';color:' + TK.text + ';' +
      'font:11px "Space Grotesk",ui-monospace,monospace;letter-spacing:.07em;text-transform:uppercase;';
    var txt = document.createElement('span');
    txt.textContent = 'Globe is at its sharp limit here — street detail lives on the flat map';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Open flat map';
    btn.style.cssText = 'background:none;border:1px solid rgba(120,200,230,.5);border-radius:3px;' +
      'color:#9fd8ef;font:inherit;padding:3px 8px;cursor:pointer;text-transform:uppercase;letter-spacing:.07em;';
    btn.onclick = handoffToBoard;
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Dismiss');
    x.style.cssText = 'background:none;border:none;color:#7fa8ba;font:inherit;font-size:14px;cursor:pointer;padding:0 2px;';
    x.onclick = function () { el.style.display = 'none'; };
    el.appendChild(txt); el.appendChild(btn); el.appendChild(x);
    document.body.appendChild(el);
    store.chip = el;
    return el;
  }
  function showChip() {
    var now = Date.now();
    if (now - store.chipShownAt < 60000) return;
    store.chipShownAt = now;
    var el = ensureChip();
    el.style.display = 'flex';
    setTimeout(function () { el.style.display = 'none'; }, 12000);
  }
  async function handoffToBoard() {
    var v = store.viewer; if (!v) return;
    var lat = 20, lon = 0; /* neutral world center — only used if the camera read below throws */
    try {
      var c = v.camera.positionCartographic;
      lat = c.latitude * 180 / Math.PI; lon = c.longitude * 180 / Math.PI;
    } catch (e) {}
    var board = null, best = Infinity;
    var hav = function (a, b, c2, d) {
      var R = 6371, p = Math.PI / 180, dLa = (c2 - a) * p, dLo = (d - b) * p;
      var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a * p) * Math.cos(c2 * p) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
      return 2 * R * Math.asin(Math.sqrt(h));
    };
    try {
      var j = await (await fetch('/api/boards')).json();
      (j.boards || []).forEach(function (b) {
        if (!b.center || /^qa-/.test(b.id)) return;
        var d = hav(lat, lon, b.center.lat, b.center.lon);
        if (d < best) { best = d; board = b.id; }
      });
    } catch (e) {}
    /* No boards on this install: board.html itself states that plainly —
       never invent a board id (item 23: the old default was the operator's
       home board). */
    location.href = '/board.html?' + (board ? 'id=' + encodeURIComponent(board) + '&' : '') +
      'navto=' + lat.toFixed(5) + ',' + lon.toFixed(5) +
      '&name=' + encodeURIComponent('Globe view ' + lat.toFixed(2) + ', ' + lon.toFixed(2));
  }

  /* ---------- floor enforcement ---------- */
  function currentCenter() {
    var v = store.viewer;
    try {
      var c = v.camera.positionCartographic;
      return { lat: c.latitude * 180 / Math.PI, lon: c.longitude * 180 / Math.PI, h: c.height };
    } catch (e) { return null; }
  }
  function enforceFloor(fromClamp) {
    var v = store.viewer; if (!v || store.clamping) return;
    var cur = currentCenter(); if (!cur) return;
    if (cur.h < store.floor * 0.999) {
      store.clamping = true;
      try {
        v.camera.setView({ destination: window.Cesium.Cartesian3.fromDegrees(cur.lon, cur.lat, store.floor) });
      } catch (e) {}
      store.clamping = false;
      showChip();
    }
  }
  /* Height sampler (1s): enforces the floor for EVERY camera path and
     lets the chip fire when the user zooms down TO the floor. The
     moveEnd clamp alone is not sufficient: in this Cesium build a
     programmatic camera.setView can land below the floor without a
     moveEnd the clamp can catch (proven 2026-12-29: raw setView to
     120,000 m sat there unclamped), so the sampler re-checks the
     height every second and corrects any breach within ~1s. It also
     covers wheel/pinch zoom, which the controller stops AT the floor
     (no below-floor moveEnd ever fires for it). */
  function sampleHeight() {
    var cur = currentCenter(); if (!cur) return;
    if (cur.h < store.floor * 0.999) { enforceFloor(true); return; }
    var now = Date.now();
    store.lastHeights.push({ t: now, h: cur.h });
    store.lastHeights = store.lastHeights.filter(function (s) { return now - s.t < 4000; });
    if (cur.h <= store.floor * 1.005) {
      var wasHigh = store.lastHeights.some(function (s) { return s.h > store.floor * 1.15; });
      if (wasHigh) showChip();
    }
  }

  function attach(viewer) {
    if (!viewer || store.viewer === viewer) return;
    store.viewer = viewer;
    var C = window.Cesium, v = viewer;
    /* renderer sharpness */
    try {
      var gl = v.scene.globe;
      gl.maximumScreenSpaceError = 1.0;
      gl.tileCacheSize = 256;
      if ('preloadSiblings' in gl) gl.preloadSiblings = true;
      if ('preloadAncestors' in gl) gl.preloadAncestors = true;
      v.scene.screenSpaceCameraController.minimumZoomDistance = store.floor;
    } catch (e) {}
    /* refinement layer, directly above the base */
    try {
      var provider = new C.UrlTemplateImageryProvider({
        url: GIBS_URL, maximumLevel: GIBS_MAX_LEVEL, credit: 'NASA Blue Marble (GIBS)',
      });
      var layer = v.imageryLayers.addImageryProvider(provider, 1);
      /* match the accepted base tuning so refined tiles land in the
         same grade as the bundled texture */
      var base = v.imageryLayers.get(0);
      if (base) {
        layer.brightness = base.brightness; layer.contrast = base.contrast;
        layer.saturation = base.saturation; layer.gamma = base.gamma;
      }
      store.layer = layer;
      window.__globeRefinementLayer = layer;
    } catch (e) {}
    try { v.camera.moveEnd.addEventListener(function () { enforceFloor(false); }); } catch (e) {}
    /* AUTO-HANDOFF (Lane P, 2026-12-29 — demo feedback Note 1): the floor
       used to be a dead end — the user zoomed to the globe's sharp limit
       and then had to discover a BOARD button to see roads and detail.
       Now, continued zoom-in intent AT the floor (repeated wheel-in
       while the camera is pinned at the floor) hands off automatically
       to the flat board at the same center — zoom keeps meaning "show
       me more" all the way down. The chip remains as the explicit path. */
    try {
      v.scene.canvas.addEventListener('wheel', function (ev) {
        if (store.handoffFired || !(ev.deltaY < 0)) return;
        var cur = currentCenter(); if (!cur) return;
        if (cur.h > store.floor * 1.05) { store.wheelIntent = []; return; }
        var now = Date.now();
        store.wheelIntent = store.wheelIntent.filter(function (t) { return now - t < 1200; });
        store.wheelIntent.push(now);
        if (store.wheelIntent.length >= 3) { store.handoffFired = true; handoffToBoard(); }
      }, { passive: true });
    } catch (e) {}
    setInterval(sampleHeight, 1000);
    probe();
  }

  /* app.js creates the Cesium viewer on its own schedule; poll for it
     (same pattern as globe-zoom.js). */
  var poll = setInterval(function () {
    try {
      var v = (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null;
      if (v && window.Cesium) { attach(v); clearInterval(poll); }
    } catch (e) {}
  }, 800);
  setTimeout(function () { clearInterval(poll); }, 180000);

  window.CIGlobeImagery = {
    floorM: floorM,
    noteProvenFloor: noteProvenFloor,
    handoff: handoffToBoard,
    refined: function () { return store.refined; },
    stats: function () {
      return { floorM: store.floor, floorWhy: store.floorWhy || null, refined: store.refined, probeTries: store.probeTries,
        maxLevel: GIBS_MAX_LEVEL, layerPresent: !!store.layer };
    },
    _attach: attach,
  };
})();
