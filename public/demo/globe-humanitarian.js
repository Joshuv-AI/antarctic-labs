/* GLOBE HUMANITARIAN LAYER — additive module for the Cesium parent globe.
   Refugee / IDP camp points from feeds/humanitarian.js via
   /api/humanitarian (published HDX camp/site lists). Points are sized by
   the camp's published population (log-scaled, capped); a camp with no
   published population renders at the base size — size never invents a
   number. Population is only ever displayed WITH its source date: the
   selection card prints "as of <popDate>" or states plainly that no
   population was published. Own primitive collections, so app.js's
   entities.removeAll() never touches them; app.js calls
   GlobeHumanitarian.attach(cesiumViewer) beside GlobeWanted.attach. */
(function () {
  'use strict';
  var COLOR = '#E88CA0';
  var store = { viewer: null, built: false, points: null, labels: null, camps: [], lastFetch: 0, panelObs: false };
  var on = false; /* CALM DEFAULT; saved humLayers.v1 wins */
  try { var v = JSON.parse(localStorage.getItem('humLayers.v1') || '{}'); if (typeof v.camps === 'boolean') on = v.camps; } catch (e) {}
  function saveOn() { try { localStorage.setItem('humLayers.v1', JSON.stringify({ camps: on })); } catch (e) {} }
  /* Zoom gating (the operator item 15): camp/site points (and their labels)
     → REGION band (B2). The module has no country-level aggregate or
     label layer — the only country text is per-camp card/panel data,
     which is not rendered on the globe — so nothing here stays
     always-on. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function fmtN(n) { return n == null ? null : Number(n).toLocaleString('en-US'); }

  function fetchCamps() {
    store.lastFetch = Date.now();
    return fetch('/api/humanitarian?limit=20000').then(function (r) { return r.json(); }).then(function (j) {
      store.camps = (j.camps || []).filter(function (c) { return c.lat != null && c.lon != null; });
      build();
      window.GlobeHumanitarian.ready = true;
      injectPanelSection(true);
    }).catch(function () { /* last-good stays */ });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    /* Icon audit (Lane 6): camps render as the boards' camp chip
       (GlobeGlyphs 'camp' = board.js 'camp' tent+flag), sized by
       population — the same mark as the board HUMANITARIAN layer.
       Point fallback if the glyph module failed to load. */
    var G = window.GlobeGlyphs;
    var pts = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    store.camps.forEach(function (c, i) {
      var size = c.population ? Math.min(19, 8 + Math.round(Math.log10(Math.max(10, c.population)) * 2.2)) : 8;
      var pt = G ? pts.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        image: G.chip('camp'),
        width: size + 8, height: size + 8,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      }) : pts.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        color: C.Color.fromCssColorString(COLOR),
        pixelSize: size,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 1,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { humCamp: c.name, idx: i };
    });
    // Labels only for the largest dated camps — at globe scale a label
    // per camp would bury the map; the card carries the rest.
    var labeled = store.camps.filter(function (c) { return c.population; })
      .sort(function (a, b) { return b.population - a.population; }).slice(0, 40);
    labeled.forEach(function (c) {
      var lb = lbs.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        text: c.name.toUpperCase(),
        font: '10px "Space Grotesk", sans-serif',
        fillColor: C.Color.fromCssColorString('#F6DCE3'),
        outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -15),
      });
      lb.id = { humCamp: c.name, idx: store.camps.indexOf(c) };
    });
    pts.show = on && zg('B2'); lbs.show = on && zg('B2');
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    v.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('hum-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'hum-card'; card.hidden = true;
    card.innerHTML = '<button id="hum-card-x" aria-label="Close">×</button><div id="hum-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#hum-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idObj) {
    if (!idObj || !idObj.humCamp) return;
    var c = store.camps[idObj.idx];
    if (!c) return;
    var card = ensureCard(); card.hidden = false;
    var body = document.getElementById('hum-card-body');
    body.innerHTML =
      '<div class="hm-card-k">HUMANITARIAN — REFUGEE / IDP CAMP</div>' +
      '<div class="hm-card-t">' + esc(c.name) + '</div>' +
      '<div class="hm-card-r">' + [c.region, c.country].filter(Boolean).map(esc).join(' · ') + '</div>' +
      (c.population != null && c.popDate
        ? '<div class="hm-card-r">Population: <b>' + fmtN(c.population) + '</b> — as of ' + esc(c.popDate) + (c.popDateBasis ? ' (' + esc(c.popDateBasis) + ')' : '') + '</div>'
        : '<div class="hm-card-r dim">Population not published in the source list.</div>') +
      (c.org ? '<div class="hm-card-r dim">Listed by: ' + esc(c.org) + '</div>' : '') +
      (c.status ? '<div class="hm-card-r dim">Status (source-stated): ' + esc(c.status) + '</div>' : '') +
      (c.stories && c.stories.length ? c.stories.map(function (s) { return '<div class="hm-card-r">Thread: ' + esc(s.title) + '</div>'; }).join('') : '') +
      '<div class="hm-card-r dim">Source: ' + esc(c.datasetTitle || 'HDX camp list') + '</div>';
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var withPop = store.camps.filter(function (c) { return c.population != null; }).length;
    return '<div class="lp-sec">HUMANITARIAN</div>' +
      '<div class="lp-note">Refugee / IDP camps from published HDX camp &amp; site lists. Populations are shown only with their source date. Informal settlements are uncounted in every published list — absence here means absence from the lists, not from the ground.</div>' +
      '<label class="lp-row' + (on ? '' : ' off') + '"><input type="checkbox" data-hum-key="camps"' + (on ? ' checked' : '') + '><span><span class="hm-dot"></span>Camps &amp; sites</span><span class="cnt">' + store.camps.length + '</span></label>' +
      '<div class="lp-note">' + withPop + ' with dated populations</div>';
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('hum-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'hum-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  function applyVisibility() {
    if (store.points) store.points.show = on && zg('B2');
    if (store.labels) store.labels.show = on && zg('B2');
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
        if (picked && picked.id && picked.id.humCamp) select(picked.id);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchCamps();
      if (window.CIZoom) window.CIZoom.register('humanitarian', applyVisibility);
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchCamps(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.humKey) return;
          on = cb.checked; saveOn(); applyVisibility(); injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeHumanitarian = {
    attach: attach,
    ready: false,
    stats: function () { return { camps: store.camps.length, withPop: store.camps.filter(function (c) { return c.population != null; }).length }; },
    _store: store,
  };
})();
