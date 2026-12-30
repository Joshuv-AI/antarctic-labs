/* GLOBE MEASURE + DISTANCE RINGS — additive module for the Cesium globe.
   MEASURE: a consumer-map-simple distance tool. Arm it from the layers
   panel (MEASURE & RINGS section) or GlobeMeasure.toggle(); then clicks on
   EMPTY globe drop points (a click that picks an existing indicator is
   left alone — cards keep working even while measuring), a glacier line
   joins them, each vertex is labeled with its cumulative distance, and the
   bar under the globe reads the last leg (distance + initial bearing) and
   the total. Esc clears the points. Disarming clears too.
   RINGS: 10/25/50/100 km geodesic circles around the user's HOME (the
   CIHome per-user setting; personal edition seeds it) with labels — a
   scale reference that rides along when the camera dives. No home set:
   no rings, and the panel row says so plainly.
   Both live in scene.primitives (never entities), so the snapshot
   renderer's entities.removeAll() never touches them. */
(function () {
  'use strict';
  var RING_KM = [10, 25, 50, 100];
  var store = { viewer: null, built: false, active: false, pts: [], line: null, dots: null, labels: null,
    rings: null, ringLabels: null, bar: null };
  var on = { rings: false };
  try { var saved = JSON.parse(localStorage.getItem('gmLayers.v1') || '{}');
    if (typeof saved.rings === 'boolean') on.rings = saved.rings; } catch (e) {}
  function saveOn() { try { localStorage.setItem('gmLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function home() { try { return (window.CIHome && CIHome.get()) || null; } catch (e) { return null; } }
  /* spherical helpers (same math family as board.js destPt/havKm) */
  function havKm(a, b) { var R = 6371, dLa = (b.lat - a.lat) * Math.PI / 180, dLo = (b.lon - a.lon) * Math.PI / 180;
    var h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h)); }
  function bearingDeg(a, b) { var dLo = (b.lon - a.lon) * Math.PI / 180, la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var y = Math.sin(dLo) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
  function destPt(lat, lon, distKm, brgDeg) { var d = distKm / 6371, br = brgDeg * Math.PI / 180, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
    var lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return { lat: la2 * 180 / Math.PI, lon: lo2 * 180 / Math.PI }; }
  function fmtKm(km) { return km < 10 ? km.toFixed(2) + ' KM' : km < 100 ? km.toFixed(1) + ' KM' : Math.round(km) + ' KM'; }

  /* ---------- measure rendering ---------- */
  function clearMeasurePrims() {
    var v = store.viewer; if (!v) return;
    ['line', 'dots', 'labels'].forEach(function (k) { if (store[k]) { v.scene.primitives.remove(store[k]); store[k] = null; } });
  }
  function renderMeasure() {
    var v = store.viewer, C = window.Cesium; if (!v || !C) return;
    clearMeasurePrims();
    if (store.pts.length) {
      var dots = new C.PointPrimitiveCollection(), labels = new C.LabelCollection();
      var cum = 0;
      store.pts.forEach(function (p, i) {
        if (i > 0) cum += havKm(store.pts[i - 1], p);
        var pos = C.Cartesian3.fromDegrees(p.lon, p.lat, 4000);
        dots.add({ position: pos, color: C.Color.fromCssColorString('#34E0C8'), pixelSize: 9,
          outlineColor: C.Color.WHITE, outlineWidth: 1.5 });
        labels.add({ position: pos, text: i === 0 ? 'START' : fmtKm(cum), font: '10px "JetBrains Mono", monospace',
          fillColor: C.Color.fromCssColorString('#DFF6FF'), outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -15) });
      });
      store.dots = dots; store.labels = labels;
      v.scene.primitives.add(dots); v.scene.primitives.add(labels);
      if (store.pts.length > 1) {
        var flat = []; store.pts.forEach(function (p) { flat.push(p.lon, p.lat); });
        var coll = new C.PolylineCollection();
        coll.add({ positions: C.Cartesian3.fromDegreesArrayHeights(buildHeights(flat)), width: 2,
          material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#34E0C8').withAlpha(0.9) }) });
        store.line = coll; v.scene.primitives.add(coll);
      }
      v.scene.requestRender();
    }
    paintBar(); paintPanel();
  }
  function buildHeights(flat) { var out = []; for (var i = 0; i < flat.length; i += 2) out.push(flat[i], flat[i + 1], 4000); return out; }
  function totals() {
    var total = 0, last = null;
    for (var i = 1; i < store.pts.length; i++) { var d = havKm(store.pts[i - 1], store.pts[i]); total += d; last = { km: d, brg: bearingDeg(store.pts[i - 1], store.pts[i]) }; }
    return { total: total, last: last };
  }
  function addPoint(lon, lat) {
    store.pts.push({ lon: lon, lat: lat });
    renderMeasure();
  }
  function clearPoints() { store.pts = []; renderMeasure(); }

  /* ---------- readout bar ---------- */
  function ensureBar() {
    if (store.bar) return store.bar;
    var bar = document.createElement('div');
    bar.id = 'gm-bar'; bar.hidden = true;
    bar.innerHTML = '<span id="gm-bar-text" class="mono"></span><button type="button" id="gm-bar-clear">CLEAR</button>';
    document.body.appendChild(bar);
    bar.querySelector('#gm-bar-clear').addEventListener('click', clearPoints);
    store.bar = bar;
    return bar;
  }
  function paintBar() {
    var bar = ensureBar(); if (!bar) return;
    if (!store.active && !store.pts.length) { bar.hidden = true; return; }
    var t = totals(), txt;
    if (!store.pts.length) txt = 'MEASURE — click empty globe to drop points · Esc clears';
    else if (store.pts.length === 1) txt = '1 POINT · click to extend the line';
    else txt = 'TOTAL ' + fmtKm(t.total) + ' · LAST LEG ' + fmtKm(t.last.km) + ' · BRG ' + String(Math.round(t.last.brg)).padStart(3, '0') + '° · ' + store.pts.length + ' PTS';
    bar.querySelector('#gm-bar-text').textContent = txt;
    bar.hidden = false;
  }

  /* ---------- HOME rings ---------- */
  function buildRings() {
    var v = store.viewer, C = window.Cesium; if (!v || !C || store.rings) return;
    var h = home(); if (!h) return; /* no home set — no rings to build */
    var coll = new C.PolylineCollection(), labels = new C.LabelCollection();
    RING_KM.forEach(function (r) {
      var pts = [];
      for (var i = 0; i <= 128; i++) { var p = destPt(h.lat, h.lon, r, i * 360 / 128); pts.push(C.Cartesian3.fromDegrees(p.lon, p.lat, 2500)); }
      coll.add({ positions: pts, width: 1.2, material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#7FCEF0').withAlpha(0.55) }) });
      var lp = destPt(h.lat, h.lon, r, 45);
      labels.add({ position: C.Cartesian3.fromDegrees(lp.lon, lp.lat, 2500), text: r + ' KM', font: '10px "JetBrains Mono", monospace',
        fillColor: C.Color.fromCssColorString('#BFE3F7'), outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE });
    });
    coll.show = on.rings; labels.show = on.rings;
    store.rings = coll; store.ringLabels = labels; store.ringHome = h.lat + ',' + h.lon;
    v.scene.primitives.add(coll); v.scene.primitives.add(labels);
  }
  function applyRings() {
    /* Home changed or cleared since the rings were built: drop the stale
       primitives and rebuild around the current setting (or nothing). */
    var h = home(), key = h ? h.lat + ',' + h.lon : null;
    if (store.rings && store.ringHome !== key) {
      var v0 = store.viewer;
      if (v0) { v0.scene.primitives.remove(store.rings); v0.scene.primitives.remove(store.ringLabels); }
      store.rings = store.ringLabels = null; store.ringHome = null;
    }
    buildRings();
    if (store.rings) store.rings.show = on.rings;
    if (store.ringLabels) store.ringLabels.show = on.rings;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var h = '<div class="lp-sec">MEASURE &amp; RINGS</div>';
    h += '<div class="gm-btn-row"><button type="button" id="gm-toggle" class="gm-btn' + (store.active ? ' on' : '') + '">' + (store.active ? 'MEASURE — ARMED' : 'MEASURE DISTANCE') + '</button></div>';
    var hset = home();
    h += hset
      ? '<label class="lp-row' + (on.rings ? '' : ' off') + '"><input type="checkbox" data-gm-key="rings"' + (on.rings ? ' checked' : '') + '><span><span class="gm-dot"></span>Distance rings — HOME (10/25/50/100 km)</span><span class="cnt">' + (on.rings ? 'ON' : '') + '</span></label>'
      : '<label class="lp-row off"><input type="checkbox" disabled><span><span class="gm-dot"></span>Distance rings — HOME (no home set)</span><span class="cnt"></span></label>';
    h += '<div class="lp-note dim">Measure: click empty globe to drop points — clicks on indicators still open their cards. Esc clears.</div>';
    return h;
  }
  function paintPanel() { var sec = document.getElementById('gm-lp-sec'); if (sec) sec.innerHTML = panelHtml(); }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gm-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gm-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }
  function setActive(v) {
    store.active = !!v;
    if (!store.active) clearPoints();
    paintBar(); paintPanel();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.line = store.dots = store.labels = store.rings = store.ringLabels = null;
      /* store.pts deliberately SURVIVES a viewer swap: the Cesium viewer is
         recreated in place by view/stage transitions (observed live Dec 28 —
         points vanished mid-measurement while the tool stayed armed). The
         points are operator data, not viewer state; they are repainted onto
         the new viewer below. */
    }
    if (!store.built) {
      store.built = true;
      ensureBar();
      var C = window.Cesium;
      var handler = new C.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        if (!store.active) return;
        var picked = null;
        try { picked = viewer.scene.pick(click.position); } catch (e) {}
        if (picked && picked.id) return; // an indicator owns this click — its card opens as usual
        var cart = viewer.camera.pickEllipsoid(click.position, viewer.scene.globe.ellipsoid);
        if (!cart) return;
        var carto = C.Cartographic.fromCartesian(cart);
        addPoint(C.Math.toDegrees(carto.longitude), C.Math.toDegrees(carto.latitude));
      }, C.ScreenSpaceEventType.LEFT_CLICK);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && store.pts.length) clearPoints(); });
      applyRings();
      if (store.pts.length) renderMeasure(); else paintBar(); // repaint surviving points onto a fresh viewer
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gmKey) return;
          on[cb.dataset.gmKey] = cb.checked; saveOn(); applyRings(); paintPanel();
        });
        lb.addEventListener('click', function (e) {
          if (e.target && e.target.id === 'gm-toggle') setActive(!store.active);
        });
        injectPanelSection();
      }
    }
  }

  if (window.CIHome) CIHome.onChange(function () { applyRings(); paintPanel(); });

  window.GlobeMeasure = {
    attach: attach,
    toggle: function () { setActive(!store.active); },
    setActive: setActive,
    add: addPoint,
    clear: clearPoints,
    setRings: function (v) { on.rings = !!v; saveOn(); applyRings(); paintPanel(); },
    stats: function () { var t = totals(); return { active: store.active, points: store.pts.length, totalKm: t.total, lastLeg: t.last, rings: on.rings }; },
    _store: store,
  };
})();
