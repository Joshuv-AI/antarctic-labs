/* GLOBE AIRSPACE LAYER — additive module for the Cesium parent globe.
   Closed / restricted airspace (feeds/airspace.js via /api/airspace):
   standing conflict-zone prohibitions (soft red) and advisories (amber)
   drawn as translucent country tints with border lines, plus temporary
   FAA TFR geometry (orange) when that catalog has landed. Lives entirely
   outside app.js's entity system (scene.groundPrimitives + primitives),
   so the snapshot renderer's entities.removeAll() never touches it;
   app.js calls GlobeAirspace.attach(cesiumViewer) beside the other
   globe layers.
   GRANULARITY CONTRACT: standing areas are drawn at COUNTRY granularity
   from the published authority lists (EASA CZIB · FAA · UK CAA) — this
   is NOT FIR boundary precision, and the panel + every card say so.
   Entries whose published FIR geometry has landed (VATSPY open dataset)
   carry geometryBasis 'fir' and draw the real FIR polygons instead.
   Temporary entries are expiry-pruned server-side at serve time. */
(function () {
  'use strict';
  var COLORS = {
    prohibited: '#FF4030',
    advisory: '#FFB340',
    temporary: '#FF7A40',
  };
  var FILL_ALPHA = { prohibited: 0.30, advisory: 0.22, temporary: 0.38 };
  var store = { viewer: null, built: false, catalog: null, countries: null, featByName: {},
    prims: {}, borders: null, labels: null, lastFetch: 0, panelObs: false, geoFailed: 0 };
  var on = { prohibited: true, advisory: true, temporary: true };
  try { var saved = JSON.parse(localStorage.getItem('gaLayers.v1') || '{}');
    for (var k in on) if (typeof saved[k] === 'boolean') on[k] = saved[k]; } catch (e) {}
  function saveOn() { try { localStorage.setItem('gaLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  /* ---------- data ---------- */
  function fetchCountries() {
    if (store.countries) return Promise.resolve(store.countries);
    return fetch('/assets/countries.geojson').then(function (r) { return r.json(); }).then(function (j) {
      store.countries = j;
      (j.features || []).forEach(function (f) { store.featByName[f.properties.name] = f; });
      return j;
    });
  }
  function fetchCatalog() {
    store.lastFetch = Date.now();
    return Promise.all([fetch('/api/airspace').then(function (r) { return r.json(); }), fetchCountries()])
      .then(function (res) {
        store.catalog = res[0];
        buildAll();
        window.GlobeAirspace.ready = true;
        injectPanelSection(true);
      }).catch(function () { /* last-good stays on screen; next cycle retries */ });
  }

  /* ---------- geometry helpers ---------- */
  // polygons for an area: FIR geometry when the catalog carries it for
  // every named FIR, else the country feature's polygons. A polygon is an
  // array of rings; a ring is [[lon,lat],...].
  function areaPolygons(area) {
    var cat = store.catalog || {};
    if (area.geometryBasis === 'fir' && cat.firGeometry) {
      var out = [];
      (area.firsDrawn || area.firs || []).forEach(function (code) {
        (cat.firGeometry[code] || []).forEach(function (poly) { out.push(poly); });
      });
      if (out.length) return out;
    }
    var f = store.featByName[area.country];
    if (!f || !f.geometry) return [];
    return f.geometry.type === 'Polygon' ? [f.geometry.coordinates]
      : (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
  }
  function centroidOf(polys) {
    var best = null, bestLen = -1, sx = 0, sy = 0;
    polys.forEach(function (poly) { if (poly[0] && poly[0].length > bestLen) { best = poly[0]; bestLen = poly[0].length; } });
    if (!best) return null;
    best.forEach(function (pt) { sx += pt[0]; sy += pt[1]; });
    return [sx / best.length, sy / best.length];
  }
  function hierarchy(C, ring) {
    var holes = ring.slice(1).map(function (h) {
      return new C.PolygonHierarchy(h.map(function (pt) { return C.Cartesian3.fromDegrees(pt[0], pt[1]); }));
    });
    return new C.PolygonHierarchy(ring[0].map(function (pt) { return C.Cartesian3.fromDegrees(pt[0], pt[1]); }), holes);
  }

  /* ---------- build ---------- */
  function clearLevel(level) {
    var v = store.viewer; if (!v) return;
    if (store.prims[level]) { try { v.scene.groundPrimitives.remove(store.prims[level]); } catch (e) {} store.prims[level] = null; }
  }
  function buildLevel(level, areas) {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    clearLevel(level);
    var instances = [];
    areas.forEach(function (area) {
      areaPolygons(area).forEach(function (poly) {
        try {
          var geom = new C.PolygonGeometry({ polygonHierarchy: hierarchy(C, poly) });
          instances.push(new C.GeometryInstance({
            geometry: geom,
            id: { gaKind: 'area', country: area.country, level: level },
            attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromCssColorString(COLORS[level]).withAlpha(FILL_ALPHA[level])) },
          }));
        } catch (e) { store.geoFailed++; }
      });
    });
    if (!instances.length) return;
    var prim = new C.GroundPrimitive({
      geometryInstances: instances,
      appearance: new C.PerInstanceColorAppearance({ translucent: true, flat: true }),
    });
    prim.show = on[level];
    store.prims[level] = prim;
    v.scene.groundPrimitives.add(prim);
  }
  function buildTemporary() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    clearLevel('temporary');
    var instances = [];
    (cat.temporary || []).forEach(function (t) {
      try {
        if (t.geometry && t.geometry.kind === 'polygon') {
          t.geometry.rings.forEach(function (ring, ri) {
            if (ri > 0) return; // outer ring only at this scale
            instances.push(new C.GeometryInstance({
              geometry: new C.PolygonGeometry({ polygonHierarchy: hierarchy(C, [ring]) }),
              id: { gaKind: 'temporary', tid: t.id },
              attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromCssColorString(COLORS.temporary).withAlpha(FILL_ALPHA.temporary)) },
            }));
          });
        } else if (t.geometry && t.geometry.kind === 'circle') {
          instances.push(new C.GeometryInstance({
            geometry: new C.CircleGeometry({ center: C.Cartesian3.fromDegrees(t.geometry.lon, t.geometry.lat), radius: (t.geometry.radiusNm || 5) * 1852 }),
            id: { gaKind: 'temporary', tid: t.id },
            attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromCssColorString(COLORS.temporary).withAlpha(FILL_ALPHA.temporary)) },
          }));
        }
      } catch (e) { store.geoFailed++; }
    });
    if (!instances.length) return;
    var prim = new C.GroundPrimitive({
      geometryInstances: instances,
      appearance: new C.PerInstanceColorAppearance({ translucent: true, flat: true }),
    });
    prim.show = on.temporary;
    store.prims.temporary = prim;
    v.scene.groundPrimitives.add(prim);
  }
  function buildBordersAndLabels() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    if (store.borders) { v.scene.primitives.remove(store.borders); store.borders = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    var lines = new C.PolylineCollection();
    var lbs = new C.LabelCollection();
    (cat.areas || []).forEach(function (area) {
      var polys = areaPolygons(area);
      polys.forEach(function (poly) {
        var ring = poly[0]; if (!ring || ring.length < 2) return;
        var flat = [];
        ring.forEach(function (pt) { flat.push(pt[0], pt[1], 5000); });
        var line = lines.add({
          positions: C.Cartesian3.fromDegreesArrayHeights(flat),
          width: 1,
          material: C.Material.fromType('Color', { color: C.Color.fromCssColorString(COLORS[area.level]).withAlpha(0.65) }),
        });
        line.id = { gaKind: 'area', country: area.country, level: area.level };
      });
      var c = centroidOf(polys);
      if (c) {
        var lb = lbs.add({
          position: C.Cartesian3.fromDegrees(c[0], c[1]),
          text: area.country.toUpperCase(),
          font: '10px "Space Grotesk", sans-serif',
          fillColor: C.Color.fromCssColorString(area.level === 'prohibited' ? '#FFD9D2' : '#FFE9C4'),
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          scaleByDistance: new C.NearFarScalar(3.0e6, 1.0, 2.8e7, 0.55),
        });
        lb.id = { gaKind: 'area', country: area.country, level: area.level };
      }
    });
    store.borders = lines; store.labels = lbs;
    v.scene.primitives.add(lines); v.scene.primitives.add(lbs);
    applyVisibility();
  }
  function buildAll() {
    var cat = store.catalog; if (!cat) return;
    buildLevel('prohibited', (cat.areas || []).filter(function (a) { return a.level === 'prohibited'; }));
    buildLevel('advisory', (cat.areas || []).filter(function (a) { return a.level === 'advisory'; }));
    buildTemporary();
    buildBordersAndLabels();
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ageText(iso) {
    if (!iso) return null;
    var ms = Date.now() - Date.parse(iso); if (!Number.isFinite(ms) || ms < 0) return null;
    var months = Math.floor(ms / (30.44 * 24 * 3600e3));
    if (months < 1) return 'this month';
    if (months < 12) return months + (months === 1 ? ' month' : ' months');
    var y = Math.floor(months / 12), m = months % 12;
    return y + (y === 1 ? ' yr' : ' yrs') + (m ? ' ' + m + ' mo' : '');
  }
  function ensureCard() {
    var card = document.getElementById('ga-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'ga-card'; card.hidden = true;
    card.innerHTML = '<button id="ga-card-x" aria-label="Close">×</button><div id="ga-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#ga-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idObj) {
    var cat = store.catalog; if (!cat || !idObj) return;
    if (idObj.gaKind === 'temporary') {
      var t = (cat.temporary || []).find(function (x) { return x.id === idObj.tid; });
      if (!t) return;
      ensureCard().hidden = false;
      document.getElementById('ga-card-body').innerHTML =
        '<div class="ga-card-k" style="color:' + COLORS.temporary + '">TEMPORARY FLIGHT RESTRICTION — FAA TFR</div>' +
        '<div class="ga-card-t">' + esc(t.title) + '</div>' +
        (t.notamId ? '<div class="ga-card-r mono">NOTAM ' + esc(t.notamId) + '</div>' : '') +
        '<div class="ga-card-r">' + (t.notamStart ? 'From ' + esc(t.notamStart.slice(0, 16).replace('T', ' ')) + ' UTC' : '') +
        (t.notamEnd ? ' · until ' + esc(t.notamEnd.slice(0, 16).replace('T', ' ')) + ' UTC' : '') + '</div>' +
        '<div class="ga-card-r dim">Published geometry as issued. Expired restrictions leave this layer automatically.</div>';
      return;
    }
    if (idObj.gaKind !== 'area') return;
    var a = (cat.areas || []).find(function (x) { return x.country === idObj.country; });
    if (!a) return;
    ensureCard().hidden = false;
    var sinceLine = a.since ? 'In force since ' + esc(a.sinceNote || a.since) + (ageText(a.since) ? ' — ' + ageText(a.since) + ' ago' : '') : 'Standing listing — see the issuing authority for the current instrument';
    document.getElementById('ga-card-body').innerHTML =
      '<div class="ga-card-k" style="color:' + COLORS[a.level] + '">AIRSPACE — ' + (a.level === 'prohibited' ? 'PROHIBITED' : 'ADVISORY') + '</div>' +
      '<div class="ga-card-t">' + esc(a.country) + '</div>' +
      '<div class="ga-card-r">' + esc(a.reason || '') + '</div>' +
      '<div class="ga-card-r"><span class="dim">Authority:</span> ' + (a.authorities || []).map(esc).join(' · ') + '</div>' +
      (a.bulletin ? '<div class="ga-card-r"><span class="dim">Bulletin:</span> ' + esc(a.bulletin.ref) + ' (' + esc(a.bulletin.authority) + ', live-checked ' + esc(String(a.bulletin.fetchedAt || '').slice(0, 10)) + ')</div>' : '') +
      '<div class="ga-card-r"><span class="dim">' + sinceLine + '</span></div>' +
      ((a.firs && a.firs.length) ? '<div class="ga-card-r mono dim">FIRs: ' + a.firs.map(esc).join(' ') + '</div>' : '') +
      '<div class="ga-card-r dim">' + (a.geometryBasis === 'fir'
        ? 'Drawn from published FIR boundaries (VATSPY open dataset).'
        : 'Drawn at country granularity — published FIR boundary precision is not claimed.') + '</div>';
  }

  /* ---------- layers panel section ---------- */
  function srcStatus() {
    var s = (store.catalog && store.catalog.sources) || {};
    var parts = [];
    ['reference', 'easa', 'faa_list', 'faa_tfr', 'fir_geometry'].forEach(function (k) {
      if (s[k]) parts.push(k.replace('_', ' ') + ': ' + s[k].status);
    });
    return parts.join(' · ');
  }
  function panelHtml() {
    var cat = store.catalog;
    var counts = (cat && cat.counts) || { byLevel: {}, temporary: 0 };
    var h = '<div class="lp-sec">AIRSPACE</div>';
    h += '<div class="lp-note">Closed + restricted airspace from the published authority lists (EASA CZIB · FAA · UK CAA). Drawn at COUNTRY granularity — not FIR boundary precision — unless an entry states FIR geometry. Temporary FAA restrictions render with their published geometry and expire out of the layer automatically.</div>';
    h += '<label class="lp-row' + (on.prohibited ? '' : ' off') + '"><input type="checkbox" data-ga-key="prohibited"' + (on.prohibited ? ' checked' : '') + '><span><span class="ga-dot" style="background:' + COLORS.prohibited + '"></span>Prohibited</span><span class="cnt">' + (counts.byLevel.prohibited || 0) + '</span></label>';
    h += '<label class="lp-row' + (on.advisory ? '' : ' off') + '"><input type="checkbox" data-ga-key="advisory"' + (on.advisory ? ' checked' : '') + '><span><span class="ga-dot" style="background:' + COLORS.advisory + '"></span>Advisory</span><span class="cnt">' + (counts.byLevel.advisory || 0) + '</span></label>';
    h += '<label class="lp-row' + (on.temporary ? '' : ' off') + '"><input type="checkbox" data-ga-key="temporary"' + (on.temporary ? ' checked' : '') + '><span><span class="ga-dot" style="background:' + COLORS.temporary + '"></span>Temporary (FAA TFR)</span><span class="cnt">' + (counts.temporary || 0) + '</span></label>';
    h += '<div class="lp-note dim">' + (cat ? 'Catalog ' + esc(String(cat.updatedAt || '').slice(0, 16).replace('T', ' ')) + (ageText(cat.updatedAt) ? ' · ' + ageText(cat.updatedAt) + ' old' : '') + ' · ' + esc(srcStatus()) : 'catalog loading…') + '</div>';
    return h;
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('ga-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'ga-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  function applyVisibility() {
    ['prohibited', 'advisory', 'temporary'].forEach(function (level) {
      if (store.prims[level]) store.prims[level].show = on[level];
    });
    if (store.borders) store.borders.show = on.prohibited || on.advisory;
    if (store.labels) store.labels.show = on.prohibited || on.advisory;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.prims = {}; store.borders = null; store.labels = null;
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.gaKind) select(picked.id);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchCatalog();
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchCatalog(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gaKey) return;
          on[cb.dataset.gaKey] = cb.checked; saveOn(); applyVisibility(); injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeAirspace = {
    attach: attach,
    ready: false,
    stats: function () {
      var cat = store.catalog;
      return { areas: cat ? (cat.areas || []).length : 0,
        prohibited: cat ? (cat.areas || []).filter(function (a) { return a.level === 'prohibited'; }).length : 0,
        advisory: cat ? (cat.areas || []).filter(function (a) { return a.level === 'advisory'; }).length : 0,
        temporary: cat ? (cat.temporary || []).length : 0,
        tinted: ['prohibited', 'advisory', 'temporary'].filter(function (l) { return !!store.prims[l]; }).length,
        geoFailed: store.geoFailed };
    },
    selectArea: function (country) { select({ gaKind: 'area', country: country }); },
    frame: function (lon, lat, alt) {
      if (!store.viewer || !window.Cesium) return;
      store.viewer.camera.flyTo({
        destination: window.Cesium.Cartesian3.fromDegrees(lon, lat, alt || 9000000),
        orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 }, duration: 2.5,
      });
    },
    _store: store,
  };
})();
