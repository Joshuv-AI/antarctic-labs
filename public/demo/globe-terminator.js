/* GLOBE DAY/NIGHT TERMINATOR — additive module for the Cesium parent globe.
   The night side of the Earth, computed locally from NOAA solar math
   (solar.js): a soft equirectangular shade texture (canvas) laid on the
   globe as an imagery layer at index 1 — directly above the base imagery,
   below radar and below EVERY indicator (entities/primitives render above
   imagery layers, so the shade can never dim a marker; it only darkens the
   ground). Twilight is a smoothstep band: full day above +1° sun altitude,
   full night below −14°, so dawn/dusk read as a gradient, not a hard line.
   The subsolar point is marked with a small sun dot + coordinates label.
   Recomputed every 60 s (the terminator moves ~0.25°/min — invisible steps).
   No data source exists for this and none is needed: astronomy, not a feed. */
(function () {
  'use strict';
  var ALPHA = 0.60;              // shipped night strength: 0.42 read as a tint, not night, over the bright Blue Marble oceans (frame 128 first pass); 0.60 reads unmistakably as night while coasts stay legible; indicators render above imagery and are never dimmed
  var DAY_ALT = 1.0, NIGHT_ALT = -14.0; // degrees of sun altitude bounding the twilight band
  var TEX_W = 1024, TEX_H = 512;
  var store = { viewer: null, built: false, layer: null, sunPts: null, sunLbl: null, timer: null, sub: null };
  var on = { night: true };      // default ON (the operator's spec) at ALPHA strength
  try { var saved = JSON.parse(localStorage.getItem('gtLayers.v1') || '{}');
    if (typeof saved.night === 'boolean') on.night = saved.night; } catch (e) {}
  function saveOn() { try { localStorage.setItem('gtLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function fmtLL(lat, lon) {
    return Math.abs(lat).toFixed(1) + '°' + (lat >= 0 ? 'N' : 'S') + ' · ' + Math.abs(lon).toFixed(1) + '°' + (lon >= 0 ? 'E' : 'W');
  }

  /* ---------- shade texture ---------- */
  function buildTexture(date) {
    var sub = window.CISolar.subsolar(date);
    var cv = document.createElement('canvas'); cv.width = TEX_W; cv.height = TEX_H;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(TEX_W, TEX_H), d = img.data;
    var slat = sub.lat * Math.PI / 180, slon = sub.lon;
    var sinD = Math.sin(slat), cosD = Math.cos(slat);
    for (var y = 0; y < TEX_H; y++) {
      var latR = (90 - (y + 0.5) / TEX_H * 180) * Math.PI / 180;
      var s = Math.sin(latR), c = Math.cos(latR);
      for (var x = 0; x < TEX_W; x++) {
        var lon = -180 + (x + 0.5) / TEX_W * 360;
        var cosZ = s * sinD + c * cosD * Math.cos((lon - slon) * Math.PI / 180);
        var alt = Math.asin(Math.max(-1, Math.min(1, cosZ))) * 180 / Math.PI;
        var a = 0;
        if (alt <= NIGHT_ALT) a = ALPHA;
        else if (alt < DAY_ALT) { var t = (DAY_ALT - alt) / (DAY_ALT - NIGHT_ALT); a = ALPHA * t * t * (3 - 2 * t); }
        var i = (y * TEX_W + x) * 4;
        d[i] = 2; d[i + 1] = 5; d[i + 2] = 14; d[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return { url: cv.toDataURL('image/png'), sub: sub };
  }
  function makeProvider(url) {
    var C = window.Cesium;
    var credit = 'Day/night terminator — computed locally (NOAA solar math)';
    if (C.SingleTileImageryProvider && C.SingleTileImageryProvider.fromUrl)
      return C.SingleTileImageryProvider.fromUrl(url, { credit: credit });
    return Promise.resolve(new C.SingleTileImageryProvider({ url: url, credit: credit }));
  }

  /* ---------- apply ---------- */
  function clearLayer() {
    var v = store.viewer; if (!v) return;
    if (store.layer) { try { v.imageryLayers.remove(store.layer, true); } catch (e) {} store.layer = null; }
    if (store.sunPts) { v.scene.primitives.remove(store.sunPts); store.sunPts = null; }
    if (store.sunLbl) { v.scene.primitives.remove(store.sunLbl); store.sunLbl = null; }
  }
  function refresh() {
    var v = store.viewer; if (!v || !window.Cesium || !window.CISolar) return;
    if (!on.night) { clearLayer(); store.sub = window.CISolar.subsolar(new Date()); paintPanel(); return; }
    var C = window.Cesium;
    var built = buildTexture(new Date());
    store.sub = built.sub;
    makeProvider(built.url).then(function (prov) {
      if (!store.viewer || store.viewer.isDestroyed() || !on.night) return;
      var old = store.layer;
      /* Above base AND above the GIBS refinement layer when it is
         present (globe-imagery.js) — the night shade must darken the
         refined tiles too; still below radar + everything else. */
      var termIdx = 1;
      try { var rl = window.__globeRefinementLayer; if (rl) { var ri = v.imageryLayers.indexOf(rl); if (ri >= 0) termIdx = ri + 1; } } catch (e) {}
      store.layer = v.imageryLayers.addImageryProvider(prov, termIdx);
      if (old) { try { v.imageryLayers.remove(old, true); } catch (e) {} }
      // subsolar marker
      if (store.sunPts) { v.scene.primitives.remove(store.sunPts); store.sunPts = null; }
      if (store.sunLbl) { v.scene.primitives.remove(store.sunLbl); store.sunLbl = null; }
      var coll = new C.PointPrimitiveCollection();
      coll.add({ position: C.Cartesian3.fromDegrees(built.sub.lon, built.sub.lat, 25000),
        color: C.Color.fromCssColorString('#FFD76A'), pixelSize: 11,
        outlineColor: C.Color.fromCssColorString('#FFF3C4'), outlineWidth: 2 });
      store.sunPts = coll; v.scene.primitives.add(coll);
      var lbl = new C.LabelCollection();
      lbl.add({ position: C.Cartesian3.fromDegrees(built.sub.lon, built.sub.lat, 25000),
        text: 'SUBSOLAR · ' + fmtLL(built.sub.lat, built.sub.lon), font: '10px "JetBrains Mono", monospace',
        fillColor: C.Color.fromCssColorString('#FFE9A8'), outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -16) });
      store.sunLbl = lbl; v.scene.primitives.add(lbl);
      v.scene.requestRender();
      paintPanel();
    }).catch(function () { /* texture rebuild retries next minute */ });
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var sub = store.sub;
    var status = !window.CISolar ? 'solar math unavailable'
      : sub ? 'Subsolar point ' + fmtLL(sub.lat, sub.lon) + ' · night shade α ' + ALPHA.toFixed(2) +
        ' · twilight band +1° → −14° sun altitude · recomputed every minute · computed locally — no data source'
      : 'computing…';
    var h = '<div class="lp-sec">DAY / NIGHT</div>';
    h += '<label class="lp-row' + (on.night ? '' : ' off') + '"><input type="checkbox" data-gt-key="night"' + (on.night ? ' checked' : '') + '><span><span class="gt-dot"></span>Night shading (terminator)</span><span class="cnt">' + (on.night ? 'ON' : 'OFF') + '</span></label>';
    h += '<div class="lp-note" id="gt-lp-status">' + esc(status) + '</div>';
    return h;
  }
  function paintPanel() { var sec = document.getElementById('gt-lp-sec'); if (sec) sec.innerHTML = panelHtml(); }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gt-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gt-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.layer = null; store.sunPts = null; store.sunLbl = null; }
    if (!store.built) {
      store.built = true;
      refresh();
      store.timer = setInterval(refresh, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gtKey) return;
          on[cb.dataset.gtKey] = cb.checked; saveOn(); refresh(); paintPanel();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeTerminator = {
    attach: attach,
    refresh: refresh,
    stats: function () { return { on: on.night, alpha: ALPHA, subsolar: store.sub, layerLive: !!store.layer }; },
    _store: store,
  };
})();
