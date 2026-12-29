/* GLOBE WANTED LAYER — additive module for the Cesium parent globe.
   Country-level most-wanted markers from feeds/wanted.js via
   /api/wanted/markers. GRANULARITY CONTRACT: a marker sits at a country
   centroid and means exactly "a public source list states this country
   as a possible / last-known location" — never a precise location.
   Records whose source states no location are panel-only and never
   reach this layer. Own primitive collections, so app.js's
   entities.removeAll() never touches them; app.js calls
   GlobeWanted.attach(cesiumViewer) beside GlobeSites.attach. The
   layers-panel section states the granularity in writing. */
(function () {
  'use strict';
  var COLOR = '#FF5340';
  var store = { viewer: null, built: false, points: null, labels: null, markers: [], lastFetch: 0, panelObs: false };
  var on = false; /* CALM DEFAULT; saved wantedLayers.v1 wins */
  try { var v = JSON.parse(localStorage.getItem('wantedLayers.v1') || '{}'); if (typeof v.markers === 'boolean') on = v.markers; } catch (e) {}
  function saveOn() { try { localStorage.setItem('wantedLayers.v1', JSON.stringify({ markers: on })); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  function fetchMarkers() {
    store.lastFetch = Date.now();
    return fetch('/api/wanted/markers').then(function (r) { return r.json(); }).then(function (j) {
      store.markers = j.markers || [];
      build();
      window.GlobeWanted.ready = true;
      injectPanelSection(true);
    }).catch(function () { /* last-good stays */ });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    /* Icon audit (Lane 6): country markers render as the star chip
       (GlobeGlyphs 'star', wanted red) sized by count — a most-wanted
       marker reads as an alert mark, not an anonymous red dot. The
       country + count label stays. Point fallback if glyphs missing. */
    var G = window.GlobeGlyphs;
    var pts = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    store.markers.forEach(function (m, i) {
      var size = Math.min(20, 9 + Math.round(Math.sqrt(m.count) * 1.6));
      var pt = G ? pts.add({
        position: C.Cartesian3.fromDegrees(m.lon, m.lat),
        image: G.chip('star'),
        width: size + 7, height: size + 7,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      }) : pts.add({
        position: C.Cartesian3.fromDegrees(m.lon, m.lat),
        color: C.Color.fromCssColorString(COLOR),
        pixelSize: size,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 1,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { wantedCountry: m.country, idx: i };
      var lb = lbs.add({
        position: C.Cartesian3.fromDegrees(m.lon, m.lat),
        text: m.country.toUpperCase() + ' · ' + m.count,
        font: '11px "Space Grotesk", sans-serif',
        fillColor: C.Color.fromCssColorString('#FFD9D2'),
        outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -16),
      });
      lb.id = { wantedCountry: m.country, idx: i };
    });
    pts.show = on; lbs.show = on;
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    v.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('wanted-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'wanted-card'; card.hidden = true;
    card.innerHTML = '<button id="wanted-card-x" aria-label="Close">×</button><div id="wanted-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#wanted-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idObj) {
    if (!idObj || !idObj.wantedCountry) return;
    var m = store.markers[idObj.idx];
    if (!m) return;
    var card = ensureCard(); card.hidden = false;
    var body = document.getElementById('wanted-card-body');
    body.innerHTML =
      '<div class="wd-card-k">MOST WANTED — LAST KNOWN · COUNTRY LEVEL ONLY</div>' +
      '<div class="wd-card-t">' + esc(m.country) + ' · ' + m.count + ' record' + (m.count === 1 ? '' : 's') + '</div>' +
      '<div class="wd-card-r">Marker position is the country centroid — it shows the country a source names, never a precise location.</div>' +
      (m.basis ? '<div class="wd-card-r dim">' + esc(m.basis) + '</div>' : '') +
      (m.names && m.names.length ? '<div class="wd-card-r">' + m.names.map(esc).join(' · ') + (m.count > m.names.length ? ' · …' : '') + '</div>' : '') +
      '<div class="wd-card-r dim">Lists: ' + (m.lists || []).map(esc).join(' · ') + '</div>';
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var total = store.markers.reduce(function (n, m) { return n + m.count; }, 0);
    return '<div class="lp-sec">MOST WANTED</div>' +
      '<div class="lp-note">Last-known location — COUNTRY LEVEL ONLY. A marker sits at the country centroid and shows the country a public source list states; it is never a precise location. Records with no source-stated location are panel-only and do not appear here.</div>' +
      '<label class="lp-row' + (on ? '' : ' off') + '"><input type="checkbox" data-wanted-key="markers"' + (on ? ' checked' : '') + '><span><span class="wd-dot"></span>Country markers</span><span class="cnt">' + total + '</span></label>';
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('wanted-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'wanted-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  function applyVisibility() {
    if (store.points) store.points.show = on;
    if (store.labels) store.labels.show = on;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.points = null; store.labels = null; }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.wantedCountry) select(picked.id);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchMarkers();
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchMarkers(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.wantedKey) return;
          on = cb.checked; saveOn(); applyVisibility(); injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeWanted = {
    attach: attach,
    ready: false,
    stats: function () { return { markers: store.markers.length, total: store.markers.reduce(function (n, m) { return n + m.count; }, 0) }; },
    _store: store,
  };
})();
