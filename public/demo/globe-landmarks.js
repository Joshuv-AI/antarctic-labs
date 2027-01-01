/* GLOBE LANDMARKS LAYER — additive module for the Cesium parent globe.
   The labeled tier of the landmarks pack (feeds/landmarks.js) via
   /api/landmarks?famous=1: wonders reference tiers, geographic
   curiosities/extremes, and the famous anchors of every harvested
   class. Points colored per class; wonders + curiosities carry labels.
   The FULL harvested universe (tens of thousands) is board-scale and
   lives on the daughter boards — the layers-panel note says so in
   writing, with counts, so the globe showing only the labeled tier is
   a stated scope, not a burial. Own primitive collections, so app.js's
   entities.removeAll() never touches them; app.js calls
   GlobeLandmarks.attach(cesiumViewer) beside GlobeUniversities.attach. */
(function () {
  'use strict';
  var CLS = {
    crater:    { label: 'Impact craters',            color: '#C89B5A' },
    waterfall: { label: 'Waterfalls',                color: '#3E9BD8' },
    cave:      { label: 'Caves',                     color: '#C08552' },
    volcano:   { label: 'Volcanoes — landmarks',     color: '#E4572E' },
    summit:    { label: 'Great summits & peaks',     color: '#B8C4CE' },
    canyon:    { label: 'Canyons & gorges',          color: '#D97B29' },
    sinkhole:  { label: 'Cenotes & sinkholes',       color: '#2E7FC2' },
    geyser:    { label: 'Geysers & hot springs',     color: '#34E0C8' },
    glacier:   { label: 'Famous glaciers',           color: '#BFE9FF' },
    dam:       { label: 'Great dams',                color: '#3D7EA6' },
    bridge:    { label: 'Bridges — length on record', color: '#8A9BA8' },
    tunnel:    { label: 'Tunnels — length on record', color: '#7A6FD0' },
    lock:      { label: 'Canal locks & great canals', color: '#0EBCBA' },
    structure: { label: 'Tallest structures',        color: '#E8B33C' },
    mine:      { label: 'Deep & famous mines',       color: '#A08B6D' },
    lighthouse: { label: 'Lighthouses',               color: '#F2C230' },
    monument:  { label: 'Monuments & memorials',     color: '#C8A24A' },
    sacred:    { label: 'Pilgrimage & sacred sites', color: '#B48CE8' },
    cemetery:  { label: 'Famous cemeteries',         color: '#7A9A3D' },
    wonders:   { label: 'Wonders — reference tiers', color: '#E8B33C' },
    embassy:   { label: 'Embassies & consulates',    color: '#4C7DD9' },
    crossing:  { label: 'Border crossings',          color: '#E8862E' },
    curiosity: { label: 'Curiosities & extremes',    color: '#FFE066' },
  };
  var ORDER = Object.keys(CLS);
  var store = { viewer: null, built: false, points: null, labels: null, records: [], total: 0, counts: null, lastFetch: 0, panelObs: false };
  var on = {};
  ORDER.forEach(function (k) { on[k] = false; }); /* CALM DEFAULT; saved lmLayers.v1 wins */
  try {
    var v = JSON.parse(localStorage.getItem('lmLayers.v1') || '{}');
    ORDER.forEach(function (k) { if (typeof v[k] === 'boolean') on[k] = v[k]; });
  } catch (e) {}
  function saveOn() { try { localStorage.setItem('lmLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  function fetchFamous() {
    store.lastFetch = Date.now();
    return fetch('/api/landmarks?famous=1&limit=60000').then(function (r) { return r.json(); }).then(function (j) {
      store.records = (j.records || []).filter(function (r) { return r.lat != null && r.lon != null; });
      store.total = j.total || 0;
      store.counts = j.counts || null;
      build();
      window.GlobeLandmarks.ready = true;
      injectPanelSection(true);
    }).catch(function () { /* last-good stays */ });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    /* Icon audit (Lane 6): the famous tier (221 records) renders as the
       boards' per-class icon chips (board.js LMETA icons — crater, falls,
       volcano, peak, dam, light, temple, ...) via GlobeGlyphs.chip, so a
       volcano reads as a volcano on both surfaces. The full 14.7k
       universe stays board-scale, as the panel note already states.
       Falls back to class-color points if the glyph module is missing. */
    var LM_CHIP = { crater: 'crater', waterfall: 'falls', cave: 'cavearch', volcano: 'volcano', summit: 'peak', canyon: 'canyon', sinkhole: 'drop', geyser: 'spring', glacier: 'glacier', dam: 'dam', bridge: 'bridge', tunnel: 'tunnel', lock: 'lockgate', structure: 'spire', mine: 'pick', lighthouse: 'light', monument: 'column', sacred: 'temple', cemetery: 'grave', wonders: 'whs', embassy: 'flag', crossing: 'border', curiosity: 'signpost' };
    var G = window.GlobeGlyphs;
    var pts = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    store.records.forEach(function (r, i) {
      if (!on[r.cls]) return;
      var def = CLS[r.cls] || { color: '#9AA7B4' };
      var big = r.cls === 'wonders' || r.cls === 'curiosity';
      var pt = G ? pts.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        image: G.chip(LM_CHIP[r.cls] || 'signpost'),
        width: big ? 19 : 15, height: big ? 19 : 15,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      }) : pts.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        color: C.Color.fromCssColorString(def.color),
        pixelSize: big ? 10 : 7,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 1,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { lmIdx: i };
      if (big) {
        var lb = lbs.add({
          position: C.Cartesian3.fromDegrees(r.lon, r.lat),
          text: r.name,
          font: '11px "Space Grotesk", sans-serif',
          fillColor: C.Color.fromCssColorString('#F4E9C8'),
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -14),
        });
        lb.id = { lmIdx: i };
      }
    });
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    applyVisibility();
  }

  /* Zoom gating (the operator item 15): this module fetches ONLY the famous
     tier (?famous=1) — the full OSM catalog is board-scale and never
     reaches the globe — so the tier as a whole is the top tier: visible
     from CONTINENT band (B1) down, nothing drawn at full-global (B0).
     Labels (wonders + curiosities) ride the same band. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  function applyVisibility() {
    var show = ORDER.some(function (k) { return on[k]; }) && zg('B1');
    if (store.points) store.points.show = show;
    if (store.labels) store.labels.show = show;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('lm-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'lm-card'; card.hidden = true;
    card.innerHTML = '<button id="lm-card-x" aria-label="Close">×</button><div id="lm-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#lm-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idx) {
    var r = store.records[idx];
    if (!r) return false;
    var card = ensureCard(); card.hidden = false;
    var def = CLS[r.cls] || { label: r.cls };
    var body = document.getElementById('lm-card-body');
    body.innerHTML =
      '<div class="lm-card-k">LANDMARK · ' + esc(def.label.toUpperCase()) + (r.famous ? ' · FAMOUS TIER' : '') + '</div>' +
      '<div class="lm-card-t">' + esc(r.name) + '</div>' +
      (r.note ? '<div class="lm-card-r">' + esc(r.note) + '</div>' : '') +
      (r.measure ? '<div class="lm-card-r gold">' + esc(r.measure.label) + ' ' + esc(r.measure.text) + '</div>' : '') +
      (r.country ? '<div class="lm-card-r">' + esc(r.country) + '</div>' : '') +
      (r.asOf ? '<div class="lm-card-r dim">' + esc(r.asOf) + '</div>' : '') +
      '<div class="lm-card-r dim">' + r.lat.toFixed(3) + '°, ' + r.lon.toFixed(3) + '° · ' + esc(r.srcLabel || r.src || '') + '</div>';
    return true;
  }
  function flyTo(r, dist) {
    var C = window.Cesium;
    if (!store.viewer || !C || !r) return;
    store.viewer.camera.flyTo({
      destination: C.Cartesian3.fromDegrees(r.lon, Math.max(-82, r.lat - 16), dist || 2800000),
      orientation: { heading: 0, pitch: C.Math.toRadians(-55), roll: 0 },
      duration: 1.5,
    });
  }
  function selectCls(cls, flyDist) {
    for (var i = 0; i < store.records.length; i++) {
      if (store.records[i].cls === cls) { if (!on[cls]) { on[cls] = true; saveOn(); build(); injectPanelSection(true); } select(i); flyTo(store.records[i], flyDist); return true; }
    }
    return false;
  }

  /* ---------- layers panel section ---------- */
  function countFor(cls) { return store.records.filter(function (r) { return r.cls === cls; }).length; }
  function panelHtml() {
    var byClass = (store.counts && store.counts.byClass) || {};
    var rows = ORDER.map(function (k) {
      var n = countFor(k);
      var full = byClass[k] || 0;
      return '<label class="lp-row' + (on[k] ? '' : ' off') + '"><input type="checkbox" data-lm-key="' + k + '"' + (on[k] ? ' checked' : '') + '><span><span class="lm-dot" style="background:' + CLS[k].color + '"></span>' + esc(CLS[k].label) + '</span><span class="cnt">' + n + (full > n ? ' / ' + full.toLocaleString() : '') + '</span></label>';
    }).join('');
    return '<div class="lp-sec">LANDMARKS</div>' +
      '<div class="lp-note">Labeled tier on the globe: ' + store.records.length + ' famous / reference landmarks. The full catalog — ' + (store.total ? store.total.toLocaleString() : '…') + ' records across ' + ORDER.length + ' classes — is on the daughter boards (LANDMARKS group).</div>' + rows;
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('lm-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'lm-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }

  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.points = null; store.labels = null; }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && typeof picked.id.lmIdx === 'number') select(picked.id.lmIdx);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchFamous();
      if (window.CIZoom) window.CIZoom.register('landmarks', applyVisibility);
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchFamous(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.lmKey) return;
          on[cb.dataset.lmKey] = cb.checked; saveOn(); build(); injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeLandmarks = {
    attach: attach,
    ready: false,
    select: select,
    selectCls: selectCls,
    stats: function () { return { shown: store.records.length, total: store.total, counts: store.counts }; },
    _store: store,
  };
})();
