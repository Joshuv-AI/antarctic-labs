/* GLOBE UNIVERSITIES LAYER — additive module for the Cesium parent globe.
   The ranked tier of the universities catalog (feeds/universities.js) via
   /api/universities?ranked=1: institutions with a published top-200 rank
   (QS / THE / ARWU — list + year carried on every record). Gold points in
   the established accent treatment; labels for the top 25. The FULL
   universe (tens of thousands) is board-scale and lives on the daughter
   boards — the layers-panel note says so in writing, with counts, so the
   globe showing only the ranked tier is a stated scope, not a burial.
   Own primitive collections, so app.js's entities.removeAll() never
   touches them; app.js calls GlobeUniversities.attach(cesiumViewer)
   beside GlobeWanted.attach. */
(function () {
  'use strict';
  var GOLD = '#E8B33C';
  var TYPE_LABEL = { university: 'University', college: 'College', 'institute-of-technology': 'Institute of technology', 'liberal-arts-college': 'Liberal arts college', other: 'Higher education institution' };
  var store = { viewer: null, built: false, points: null, labels: null, records: [], total: 0, counts: null, lastFetch: 0, panelObs: false };
  var on = false; /* CALM DEFAULT; saved uniLayers.v1 wins */
  try { var v = JSON.parse(localStorage.getItem('uniLayers.v1') || '{}'); if (typeof v.ranked === 'boolean') on = v.ranked; } catch (e) {}
  function saveOn() { try { localStorage.setItem('uniLayers.v1', JSON.stringify({ ranked: on })); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function fmtN(n) { return n == null ? null : Number(n).toLocaleString('en-US'); }

  function fetchRanked() {
    store.lastFetch = Date.now();
    return fetch('/api/universities?ranked=1&limit=2000').then(function (r) { return r.json(); }).then(function (j) {
      store.records = (j.records || []).filter(function (r) { return r.lat != null && r.lon != null && r.rank; });
      store.total = j.total || 0;
      store.counts = j.counts || null;
      build();
      window.GlobeUniversities.ready = true;
      injectPanelSection(true);
    }).catch(function () { /* last-good stays */ });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    /* Icon audit (Lane 6): ranked universities render as the boards'
       mortarboard chip (gold, mortarGold) — the same mark as board.js
       'mortar'/'mortarGold' — sized by rank tier, not as bare gold dots.
       Falls back to points if the glyph module failed to load. */
    var G = window.GlobeGlyphs;
    var pts = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    store.records.forEach(function (r, i) {
      var rk = r.rank.rank;
      var pt = G ? pts.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        image: G.chip('mortarGold'),
        /* Icon audit completion: chip sizes stepped into the shared chip
           family (22–30px) — were 20/17/14, below family. Rank tiers keep
           their relative step. */
        width: rk <= 10 ? 28 : rk <= 50 ? 25 : 22, height: rk <= 10 ? 28 : rk <= 50 ? 25 : 22,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      }) : pts.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        color: C.Color.fromCssColorString(GOLD),
        pixelSize: rk <= 10 ? 12 : rk <= 50 ? 9 : 7,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 1,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { uniIdx: i };
      if (rk <= 25) {
        var lb = lbs.add({
          position: C.Cartesian3.fromDegrees(r.lon, r.lat),
          text: r.name,
          font: '11px "Space Grotesk", sans-serif',
          fillColor: C.Color.fromCssColorString('#F4D58A'),
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -14),
        });
        lb.id = { uniIdx: i };
      }
    });
    var show0 = on && zg('B1');
    pts.show = show0; lbs.show = show0;
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    v.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('uni-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'uni-card'; card.hidden = true;
    card.innerHTML = '<button id="uni-card-x" aria-label="Close">×</button><div id="uni-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#uni-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idx) {
    var r = store.records[idx];
    if (!r) return;
    var card = ensureCard(); card.hidden = false;
    var body = document.getElementById('uni-card-body');
    var place = [r.city, r.country].filter(Boolean).join(', ');
    body.innerHTML =
      '<div class="un-card-k">' + esc((TYPE_LABEL[r.type] || r.type || 'University').toUpperCase()) + '</div>' +
      '<div class="un-card-t">' + esc(r.name) + '</div>' +
      (place ? '<div class="un-card-r">' + esc(place) + '</div>' : '') +
      (r.founded ? '<div class="un-card-r">Founded ' + r.founded + '</div>' : '') +
      (r.students ? '<div class="un-card-r">' + fmtN(r.students) + ' students</div>' : '') +
      (r.rank ? '<div class="un-card-r gold">Ranked #' + r.rank.rank + ' · band ' + esc(r.rank.band) + ' — ' + esc(r.rank.list) + ' ' + r.rank.year + '</div>' : '') +
      (r.website ? '<div class="un-card-r dim">' + esc(r.website) + '</div>' : '') +
      '<div class="un-card-r dim">' + r.lat.toFixed(3) + '°, ' + r.lon.toFixed(3) + '° · source ' + esc(r.src || '') + '</div>';
  }
  function selectTop() {
    if (!store.records.length) return false;
    var best = 0;
    store.records.forEach(function (r, i) { if (r.rank && store.records[best].rank && r.rank.rank < store.records[best].rank.rank) best = i; });
    select(best);
    var r = store.records[best], C = window.Cesium;
    if (store.viewer && C) {
      store.viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(r.lon, r.lat - 18, 2600000),
        orientation: { heading: 0, pitch: C.Math.toRadians(-55), roll: 0 },
        duration: 1.5,
      });
    }
    return true;
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var ranked = store.records.length;
    return '<div class="lp-sec">UNIVERSITIES</div>' +
      '<div class="lp-note">Ranked tier only on the globe: ' + ranked + ' institutions with a published top-200 rank (gold). The full catalog — ' + (store.total ? store.total.toLocaleString() : '…') + ' universities &amp; colleges — is on the daughter boards (SITES group).</div>' +
      '<label class="lp-row' + (on ? '' : ' off') + '"><input type="checkbox" data-uni-key="ranked"' + (on ? ' checked' : '') + '><span><span class="un-dot"></span>Ranked universities (top 200)</span><span class="cnt">' + ranked + '</span></label>';
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('uni-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'uni-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  /* Zoom gating (the operator item 15): the globe carries ONLY the ranked
     tier (190 gold chips) — this layer's capitals-tier: visible from
     CONTINENT band (B1) down, hidden at full-global (B0) where 190
     chips still clutter. Labels (top 25) ride the same band. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  function applyVisibility() {
    var show = on && zg('B1');
    if (store.points) store.points.show = show;
    if (store.labels) store.labels.show = show;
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
        if (picked && picked.id && typeof picked.id.uniIdx === 'number') select(picked.id.uniIdx);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchRanked();
      if (window.CIZoom) window.CIZoom.register('universities', applyVisibility);
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchRanked(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.uniKey) return;
          on = cb.checked; saveOn(); applyVisibility(); injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeUniversities = {
    attach: attach,
    ready: false,
    selectTop: selectTop,
    select: select,
    stats: function () { return { ranked: store.records.length, total: store.total }; },
    _store: store,
  };
})();
