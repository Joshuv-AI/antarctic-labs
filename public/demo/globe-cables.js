/* GLOBE CABLE LAYER — additive module for the Cesium parent globe.
   TeleGeography's published submarine-cable routes + landing points (the
   /api/cables catalog, feeds/cables.js), drawn as HAIRLINES: the operator's
   spec (2026-12-28) — "thin but nice, smooth and clean." One calm glacier
   accent at low alpha, width 1, so bundled corridors brighten only where
   cables genuinely overlap; landing points are dots at the same weight.
   Lives entirely outside app.js's entity system (scene.primitives), so
   the snapshot renderer's entities.removeAll() never touches it; app.js
   calls GlobeCables.attach(cesiumViewer) once per renderGlobeEntities().
   HONESTY: the published routes are SCHEMATIC paths (TeleGeography draws
   them from research; operators do not publish exact seabed routes) —
   the panel section and every cable card say so in one line. Data is
   TeleGeography's, CC BY-NC-SA 3.0, attributed in the panel.
   SMOOTHING (the operator, 2026-12-28: "thin, smooth, clean" — the geodesic
   chords read jagged): rendered lines are a centripetal Catmull-Rom
   spline THROUGH the published waypoints — every waypoint and landing
   point stays exact — sampled ~33 km, with two bounds that keep the
   truth in charge: (1) no sample may sit more than 50 km from the
   published chord (measured over the full catalog: mean deviation
   5.6 km, p99 35 km, max 50 km); (2) a land guard — where the published
   chord of a span lies entirely in water (landmask check), a smoothed
   span that would clip a land cell is tightened back to the published
   chord for that span (5 of 12,500 spans in the current catalog). */
(function () {
  'use strict';
  var LINE_COLOR = '#7FCEF0';        // glacier — the parent palette's calm blue
  var LINE_ALPHA = 0.34;             // CLOSE-IN weight: overlaps accumulate -> density reads, nothing shouts
  var lineMat = null;                // shared line material — its alpha is driven by camera height (below)
  /* Cable restraint (Dec 28 globe fix pass): at full-globe distance the
     old constant alpha turned 735 cables into white spaghetti over the
     whole disc (frames 132/148). Alpha now scales with camera height —
     a faint hairline at orbit distance, full calm weight only when
     zoomed in close where individual cables are actually readable. */
  function cableAlphaForHeight(h) {
    if (!isFinite(h) || h <= 0) return LINE_ALPHA;
    var a = LINE_ALPHA * Math.pow(1400000 / h, 0.8);
    return Math.max(0.035, Math.min(LINE_ALPHA, a));
  }
  function updateCableAlpha() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C || !v.camera) return;
    var h = 0; try { h = v.camera.positionCartographic.height; } catch (e) { return; }
    if (!h) return;
    var a = cableAlphaForHeight(h);
    if (lineMat && lineMat.uniforms && lineMat.uniforms.color)
      lineMat.uniforms.color = C.Color.fromCssColorString(LINE_COLOR).withAlpha(a);
    if (store.dots) {
      var dotA = 0.75 * Math.max(0.15, a / LINE_ALPHA);
      var dotCol = C.Color.fromCssColorString(DOT_COLOR).withAlpha(dotA);
      for (var i = 0; i < store.dots.length; i++) { var p = store.dots.get(i); if (p) p.color = dotCol; }
    }
    if (v.scene) v.scene.requestRender();
  }
  var DOT_COLOR = '#BFE9FF';
  var ALT_M = 6000;                  // slight lift so densified chords never graze the surface
  var SMOOTH_STEP_DEG = 0.30;        // ~33 km sampling along the smoothed curve
  var SMOOTH_CAP_KM = 50;            // max distance a smoothed sample may sit from the published chord
  var EARTH_R_KM = 6371;
  var store = { viewer: null, built: false, catalog: null, lines: null, dots: null, hi: null, hiDots: null,
    byId: {}, selected: null, lastFetch: 0 };
  var on = { routes: true, landings: false }; /* CALM DEFAULT: routes faint ON, landing dots OFF; saved gcLayers.v1 wins */
  try { var saved = JSON.parse(localStorage.getItem('gcLayers.v1') || '{}'); if (typeof saved.routes === 'boolean') on.routes = saved.routes; if (typeof saved.landings === 'boolean') on.landings = saved.landings; } catch (e) {}
  function saveOn() { try { localStorage.setItem('gcLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function fmtKm(n) { return n == null ? null : Math.round(n).toLocaleString('en-US') + ' km'; }

  /* ---------- data ---------- */
  function fetchCatalog() {
    store.lastFetch = Date.now();
    fetch('/api/cables').then(function (r) { return r.json(); }).then(function (cat) {
      store.catalog = cat;
      store.byId = {};
      (cat.cables || []).forEach(function (c) { store.byId[c.id] = c; });
      buildLines();
      buildDots();
      window.GlobeCables.ready = true;
      injectPanelSection();
      var sec = document.getElementById('gc-lp-sec'); if (sec) sec.innerHTML = panelHtml();
    }).catch(function () { /* last-good stays on screen; next cycle retries */ });
  }

  /* ---------- smoothing (twin of the board's smoothCableCoords) ----------
     Published waypoints -> unit vectors -> centripetal Catmull-Rom through
     EVERY waypoint (waypoints exact), clamped to SMOOTH_CAP_KM of the
     geodesic chord, with a per-span land guard (see header). Returns
     Cartesian3 positions at ALT_M. */
  var _lmBits = null, _lmTried = false;
  function landBits() {
    if (_lmTried) return _lmBits;
    _lmTried = true;
    try {
      if (!window.__LANDMASK) return null;
      var bin = atob(window.__LANDMASK.b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      _lmBits = arr;
    } catch (e) { _lmBits = null; }
    return _lmBits;
  }
  function isLand(lat, lon) {
    var bits = landBits(); if (!bits) return false;
    var M = window.__LANDMASK;
    var row = Math.floor((90 - lat) / (180 / M.h)); if (row < 0) row = 0; if (row >= M.h) row = M.h - 1;
    var col = Math.floor((lon + 180) / (360 / M.w)); if (col < 0) col = 0; if (col >= M.w) col = M.w - 1;
    var i = row * M.w + col;
    return (bits[i >> 3] & (1 << (i & 7))) !== 0;
  }
  function vOf(lon, lat) {
    var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  }
  function llOf(v) {
    var n = Math.hypot(v[0], v[1], v[2]);
    return [Math.atan2(v[1] / n, v[0] / n) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, v[2] / n))) * 180 / Math.PI];
  }
  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vMul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vDist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function angKm(a, b) { return Math.acos(Math.max(-1, Math.min(1, vDot(a, b)))) * EARTH_R_KM; }
  function slerpV(a, b, t) {
    var th = Math.acos(Math.max(-1, Math.min(1, vDot(a, b))));
    if (th < 1e-9) return a.slice();
    var s = Math.sin(th);
    return vMul(vAdd(vMul(a, Math.sin((1 - t) * th)), vMul(b, Math.sin(t * th))), 1 / s);
  }
  // Centripetal Catmull-Rom (alpha 0.5) point at t in [0,1] for span p1->p2.
  function crPoint(p0, p1, p2, p3, t) {
    function knot(pa, pb, t0) { return t0 + Math.pow(Math.max(vDist(pa, pb), 1e-9), 0.5); }
    var t0 = 0, t1 = knot(p0, p1, t0), t2 = knot(p1, p2, t1), t3 = knot(p2, p3, t2);
    var tt = t1 + t * (t2 - t1);
    var A1 = vAdd(vMul(p0, (t1 - tt) / (t1 - t0)), vMul(p1, (tt - t0) / (t1 - t0)));
    var A2 = vAdd(vMul(p1, (t2 - tt) / (t2 - t1)), vMul(p2, (tt - t1) / (t2 - t1)));
    var A3 = vAdd(vMul(p2, (t3 - tt) / (t3 - t2)), vMul(p3, (tt - t2) / (t3 - t2)));
    var B1 = vAdd(vMul(A1, (t2 - tt) / (t2 - t0)), vMul(A2, (tt - t0) / (t2 - t0)));
    var B2 = vAdd(vMul(A2, (t3 - tt) / (t3 - t1)), vMul(A3, (tt - t1) / (t3 - t1)));
    return vAdd(vMul(B1, (t2 - tt) / (t2 - t1)), vMul(B2, (tt - t1) / (t2 - t1)));
  }
  function smoothPositions(part) {
    var C = window.Cesium;
    var P = part.map(function (pt) { return vOf(pt[0], pt[1]); });
    var out = [];
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      var spanKm = angKm(p1, p2);
      var n = Math.min(64, Math.max(1, Math.ceil(spanKm / EARTH_R_KM / (SMOOTH_STEP_DEG * Math.PI / 180))));
      var sm = [], geo = [], k, t;
      for (k = 0; k <= n; k++) {
        t = k / n;
        var g = slerpV(p1, p2, t);
        geo.push(g);
        var c = crPoint(p0, p1, p2, p3, t);
        var cn = Math.hypot(c[0], c[1], c[2]);
        c = cn > 1e-12 ? vMul(c, 1 / cn) : g;
        var d = angKm(c, g);
        sm.push(d <= SMOOTH_CAP_KM ? c : slerpV(g, c, SMOOTH_CAP_KM / d));
      }
      var use = sm;
      // Land guard: published chord entirely in water, but the smoothed
      // span clips a land cell -> tighten this span back to the chord.
      if (landBits()) {
        var a = part[i], b = part[i + 1];
        if (!isLand(a[1], a[0]) && !isLand(b[1], b[0])) {
          var geoWater = true, smLand = false, ll;
          for (k = 0; k <= n; k++) { ll = llOf(geo[k]); if (isLand(ll[1], ll[0])) { geoWater = false; break; } }
          if (geoWater) {
            for (k = 0; k <= n; k++) { ll = llOf(sm[k]); if (isLand(ll[1], ll[0])) { smLand = true; break; } }
            if (smLand) use = geo;
          }
        }
      }
      for (k = (i === 0 ? 0 : 1); k < use.length; k++) {
        var llp = llOf(use[k]);
        out.push(C.Cartesian3.fromDegrees(llp[0], llp[1], ALT_M));
      }
    }
    return out;
  }

  function buildLines() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    if (store.lines) { v.scene.primitives.remove(store.lines); store.lines = null; }
    var coll = new C.PolylineCollection();
    var mat = C.Material.fromType('Color', { color: C.Color.fromCssColorString(LINE_COLOR).withAlpha(LINE_ALPHA) });
    lineMat = mat;
    store.lineCount = 0;
    (cat.cables || []).forEach(function (cable) {
      (cable.paths || []).forEach(function (part) {
        if (!part || part.length < 2) return;
        var line = coll.add({ positions: smoothPositions(part), width: 1, material: mat });
        line.id = { gcKind: 'cable', cableId: cable.id };
        store.lineCount++;
      });
    });
    coll.show = on.routes;
    store.lines = coll;
    v.scene.primitives.add(coll);
    updateCableAlpha();
    if (store.selected) drawHighlight(store.byId[store.selected]);
  }
  function buildDots() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    if (store.dots) { v.scene.primitives.remove(store.dots); store.dots = null; }
    var coll = new C.PointPrimitiveCollection();
    (cat.landings || []).forEach(function (l, i) {
      var pt = coll.add({ position: C.Cartesian3.fromDegrees(l.lon, l.lat, ALT_M), color: C.Color.fromCssColorString(DOT_COLOR).withAlpha(0.75), pixelSize: 3 });
      pt.id = { gcKind: 'landing', idx: i };
    });
    coll.show = on.landings;
    store.dots = coll;
    v.scene.primitives.add(coll);
    updateCableAlpha();
  }

  /* ---------- selection ---------- */
  function clearHighlight() {
    if (!store.viewer) return;
    if (store.hi) { store.viewer.scene.primitives.remove(store.hi); store.hi = null; }
    if (store.hiDots) { store.viewer.scene.primitives.remove(store.hiDots); store.hiDots = null; }
  }
  function drawHighlight(cable) {
    clearHighlight();
    if (!cable || !store.viewer) return;
    var C = window.Cesium;
    var coll = new C.PolylineCollection();
    var mat = C.Material.fromType('Color', { color: C.Color.fromCssColorString(LINE_COLOR) });
    (cable.paths || []).forEach(function (part) {
      if (!part || part.length < 2) return;
      coll.add({ positions: smoothPositions(part), width: 2, material: mat });
    });
    store.hi = coll; store.viewer.scene.primitives.add(coll);
    if ((cable.landingPoints || []).length) {
      var dots = new C.PointPrimitiveCollection();
      cable.landingPoints.forEach(function (l) {
        dots.add({ position: C.Cartesian3.fromDegrees(l.lon, l.lat, ALT_M), color: C.Color.fromCssColorString('#E8F0F2'), pixelSize: 5, outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 1 });
      });
      store.hiDots = dots; store.viewer.scene.primitives.add(dots);
    }
    store.viewer.scene.requestRender();
  }
  function ensureCard() {
    var card = document.getElementById('gc-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'gc-card'; card.hidden = true;
    card.innerHTML = '<button id="gc-card-x" aria-label="Close">×</button><div id="gc-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#gc-card-x').addEventListener('click', deselect);
    return card;
  }
  function paintCard() {
    var cable = store.byId[store.selected]; if (!cable) return;
    var body = document.getElementById('gc-card-body'); if (!body) return;
    var lenLine = cable.lengthKm != null
      ? fmtKm(cable.lengthKm) + ' (as published)'
      : fmtKm(cable.computedKm) + ' of published path';
    var lp = cable.landingPoints || [];
    var lpNames = lp.slice(0, 8).map(function (l) { return esc(l.name); }).join(' · ');
    if (lp.length > 8) lpNames += ' · +' + (lp.length - 8) + ' more';
    body.innerHTML = '<div class="gc-card-k">SUBMARINE CABLE</div>' +
      '<div class="gc-card-t">' + esc(cable.name) + '</div>' +
      '<div class="gc-card-r mono">' + lenLine + (cable.rfs ? ' · RFS ' + esc(cable.rfs) : '') + '</div>' +
      (cable.owners && cable.owners.length ? '<div class="gc-card-r">' + esc(cable.owners.join(', ')) + '</div>' : '') +
      (lp.length ? '<div class="gc-card-r">Lands: ' + lpNames + '</div>' : '<div class="gc-card-r dim">landing points not joined in the published data</div>') +
      '<div class="gc-card-r dim">Published schematic route — exact seabed paths are not published. TeleGeography Submarine Cable Map · CC BY-NC-SA 3.0</div>';
  }
  function select(cableId) {
    var cable = store.byId[cableId]; if (!cable) return;
    store.selected = cableId;
    drawHighlight(cable);
    ensureCard().hidden = false;
    paintCard();
  }
  function deselect() {
    store.selected = null; clearHighlight();
    var card = document.getElementById('gc-card'); if (card) card.hidden = true;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var cat = store.catalog;
    var status = !cat ? 'catalog loading…'
      : (cat.total || 0) + ' cables · ' + fmtKm(cat.totalKm) + ' of published route · ' + (cat.landingTotal || 0) + ' landing points';
    var h = '<div class="lp-sec">INTERNET</div>';
    h += '<div class="lp-note" id="gc-lp-status">' + esc(status) + '</div>';
    h += '<label class="lp-row' + (on.routes ? '' : ' off') + '"><input type="checkbox" data-gc-key="routes"' + (on.routes ? ' checked' : '') + '><span><span class="gc-dot" style="background:' + LINE_COLOR + '"></span>Cable routes</span><span class="cnt">' + (cat ? (cat.total || 0) : 0) + '</span></label>';
    h += '<label class="lp-row' + (on.landings ? '' : ' off') + '"><input type="checkbox" data-gc-key="landings"' + (on.landings ? ' checked' : '') + '><span><span class="gc-dot" style="background:' + DOT_COLOR + '"></span>Landing points</span><span class="cnt">' + (cat ? (cat.landingTotal || 0) : 0) + '</span></label>';
    h += '<div class="lp-note dim">Published schematic routes — exact seabed paths are not published. TeleGeography · CC BY-NC-SA 3.0</div>';
    return h;
  }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gc-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gc-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }
  function applyVisibility() {
    if (store.lines) store.lines.show = on.routes;
    if (store.dots) store.dots.show = on.landings;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.lines = null; store.dots = null; store.hi = null; store.hiDots = null; store.selected = null;
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.gcKind === 'cable') select(picked.id.cableId);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchCatalog();
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchCatalog(); }, 60000);
      viewer.camera.moveEnd.addEventListener(updateCableAlpha);
      setInterval(updateCableAlpha, 3000); /* flights/animations that settle without a clean moveEnd still restrain */
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gcKey) return;
          on[cb.dataset.gcKey] = cb.checked; saveOn(); applyVisibility();
          var sec = document.getElementById('gc-lp-sec'); if (sec) sec.innerHTML = panelHtml();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeCables = {
    attach: attach,
    ready: false,
    selectById: function (id) { select(id); },
    deselect: deselect,
    stats: function () { return { total: store.catalog ? store.catalog.total : 0, totalKm: store.catalog ? store.catalog.totalKm : 0, landings: store.catalog ? store.catalog.landingTotal : 0, joined: store.catalog ? store.catalog.joinedCables : 0, selected: store.selected, linesBuilt: store.lineCount || 0 }; },
    _store: store,
  };
})();
