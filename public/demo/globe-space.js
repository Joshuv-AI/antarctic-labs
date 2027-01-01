/* GLOBE SPACE LAYER — additive module for the Cesium parent globe.
   Satellites (SGP4-propagated client-side from the /api/space TLE catalog
   via satellite.js), SatNOGS ground stations, and spaceports, as their own
   primitive collections on the globe. Lives entirely outside app.js's
   entity system (scene.primitives, not viewer.entities) so the snapshot
   renderer's entities.removeAll() never touches it; app.js calls
   GlobeSpace.attach(cesiumViewer) once per renderGlobeEntities() pass.
   Layer toggles are appended into the globe's layers panel (#layers-body)
   by a MutationObserver, since the panel re-renders on every snapshot.
   Honesty rules: no satellite.js -> no satellite positions are drawn at
   all (never faked); every surface labels the TLE epoch and its age. */
(function () {
  'use strict';
  var CLASSES = [
    { key: 'station', label: 'Space stations', color: '#E8B33C', size: 13, def: false, labeled: true },
    { key: 'navigation', label: 'Navigation / GNSS', color: '#7FCEF0', size: 6, def: false },
    { key: 'weather', label: 'Weather', color: '#34E0C8', size: 6, def: false },
    { key: 'comms', label: 'Comms constellations', color: 'rgba(127,206,240,.55)', size: 4, def: false },
    { key: 'earth-observation', label: 'Earth observation', color: 'rgba(232,240,242,.85)', size: 5, def: false },
    { key: 'science', label: 'Science / amateur', color: '#FF9A3C', size: 5, def: false },
    { key: 'debris', label: 'Rocket bodies (major, curated)', color: 'rgba(160,170,182,.6)', size: 4, def: false },
  ];
  var GS_COLOR = '#2DD4BF', PORT_COLOR = '#FF9A3C';
  var store = { viewer: null, built: false, catalog: null, satrecs: {}, points: {}, labels: null,
    gsPoints: null, portPoints: null, orbitPrim: null, selected: null, tickN: 0, lastFetch: 0 };
  var on = {};
  try { on = JSON.parse(localStorage.getItem('gsLayers.v1') || '{}'); } catch (e) { on = {}; }
  CLASSES.forEach(function (c) { if (typeof on[c.key] !== 'boolean') on[c.key] = c.def; });
  if (typeof on.groundStations !== 'boolean') on.groundStations = false; /* CALM DEFAULT; saved gsLayers.v1 wins */
  if (typeof on.spaceports !== 'boolean') on.spaceports = false;
  function saveOn() { try { localStorage.setItem('gsLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function ageLabel(iso) {
    if (!iso) return 'no TLE epoch';
    var d = (Date.now() - Date.parse(iso)) / 86400e3;
    return 'TLE epoch ' + iso.slice(0, 10) + ' · ' + (d < 1 ? (d * 24).toFixed(1) + ' h' : d.toFixed(1) + ' d') + ' old';
  }

  /* ---------- data ---------- */
  function fetchCatalog() {
    store.lastFetch = Date.now();
    fetch('/api/space?limit=30000').then(function (r) { return r.json(); }).then(function (cat) {
      store.catalog = cat;
      buildSatellites();
      buildStatics();
      window.GlobeSpace.ready = true;
      injectPanelSection();
    }).catch(function () { /* last-good stays on screen; next cycle retries */ });
  }

  function buildSatellites() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    // tear down previous satellite primitives
    CLASSES.forEach(function (c) {
      if (store.points[c.key]) { v.scene.primitives.remove(store.points[c.key]); store.points[c.key] = null; }
    });
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    store.satrecs = {};
    var haveSgp4 = typeof window.satellite !== 'undefined';
    /* Icon audit (Lane 6): satellites render as SATELLITE GLYPHS
       (GlobeGlyphs.bare('satellite'), tinted by class color), not bare
       dots — a satellite must read as a satellite without clicking.
       Billboard exposes the same .position/.show/.id surface the
       propagation tick already drives. Falls back to points if the
       glyph module failed to load. */
    var G = window.GlobeGlyphs;
    var SAT_PX = { station: 26, navigation: 15, weather: 15, comms: 11, 'earth-observation': 13, science: 13, debris: 11 };
    CLASSES.forEach(function (c) {
      var coll = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
      coll.show = on[c.key] && haveSgp4;
      store.points[c.key] = coll;
      v.scene.primitives.add(coll);
    });
    store.labels = new C.LabelCollection();
    store.labels.show = on.station && haveSgp4;
    v.scene.primitives.add(store.labels);
    if (!haveSgp4) return; // positions are never faked
    (cat.satellites || []).forEach(function (s) {
      var coll = store.points[s.cls]; if (!coll) return;
      var rec = null;
      try { rec = window.satellite.twoline2satrec(s.tle[0], s.tle[1]); } catch (e) { rec = null; }
      if (!rec) return;
      var meta = CLASSES.find(function (x) { return x.key === s.cls; });
      var pt = G ? coll.add({
        position: C.Cartesian3.fromDegrees(0, 0, 0),
        image: G.bare('satellite'),
        width: SAT_PX[s.cls] || 13, height: SAT_PX[s.cls] || 13,
        color: C.Color.fromCssColorString(meta.color),
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      }) : coll.add({
        position: C.Cartesian3.fromDegrees(0, 0, 0),
        color: C.Color.fromCssColorString(meta.color),
        pixelSize: meta.size,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: s.cls === 'station' ? 1.5 : 0.5,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { gsKind: 'sat', noradId: s.noradId };
      var recObj = { sat: s, rec: rec, point: pt };
      store.satrecs[s.noradId] = recObj;
      if (meta.labeled) {
        var lb = store.labels.add({
          position: C.Cartesian3.fromDegrees(0, 0, 0),
          text: s.name, font: '11px "Space Grotesk", sans-serif',
          fillColor: C.Color.fromCssColorString('#F4D58A'),
          outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, -13),
        });
        lb.id = { gsKind: 'sat', noradId: s.noradId };
        recObj.label = lb;
      }
    });
    propagateAll(true);
  }

  function buildStatics() {
    var v = store.viewer, C = window.Cesium, cat = store.catalog;
    if (!v || !C || !cat) return;
    if (store.gsPoints) { v.scene.primitives.remove(store.gsPoints); store.gsPoints = null; }
    if (store.portPoints) { v.scene.primitives.remove(store.portPoints); store.portPoints = null; }
    fetch('/api/space?kind=stations').then(function (r) { return r.json(); }).then(function (j) {
      var coll = new C.PointPrimitiveCollection();
      coll.show = on.groundStations && zg('B2');
      (j.groundStations || []).forEach(function (g, i) {
        var pt = coll.add({ position: C.Cartesian3.fromDegrees(g.lon, g.lat, (g.alt || 0) * 1), color: C.Color.fromCssColorString(GS_COLOR), pixelSize: 4, outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 0.5 });
        pt.id = { gsKind: 'ground', idx: i };
      });
      store.gsPoints = coll; store._ground = j.groundStations || [];
      v.scene.primitives.add(coll);
    }).catch(function () {});
    fetch('/api/space?kind=ports').then(function (r) { return r.json(); }).then(function (j) {
      var G = window.GlobeGlyphs;
      var coll = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
      coll.show = on.spaceports && zg('B1');
      (j.spaceports || []).forEach(function (p, i) {
        var pt = G
          /* Icon audit completion: spaceports render as the 'rocket' CHIP
             (24px), the same mark as the science catalog's spaceport class
             in globe-sites — one spaceport icon on every surface. Was a
             bare tinted rocket glyph at 18px. */
          ? coll.add({ position: C.Cartesian3.fromDegrees(p.lon, p.lat), image: G.chip('rocket'), width: 24, height: 24 })
          : coll.add({ position: C.Cartesian3.fromDegrees(p.lon, p.lat), color: C.Color.fromCssColorString(PORT_COLOR), pixelSize: 8, outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 1.2 });
        pt.id = { gsKind: 'port', idx: i };
      });
      store.portPoints = coll; store._ports = j.spaceports || [];
      v.scene.primitives.add(coll);
    }).catch(function () {});
  }

  /* ---------- propagation ---------- */
  function propagateOne(ro, date, gmst) {
    var C = window.Cesium;
    var pv = null;
    try { pv = window.satellite.propagate(ro.rec, date); } catch (e) { pv = null; }
    if (!pv || !pv.position || typeof pv.position.x !== 'number') { ro.point.show = false; if (ro.label) ro.label.show = false; return null; }
    var geo = window.satellite.eciToGeodetic(pv.position, gmst);
    var lon = window.satellite.degreesLong(geo.longitude), lat = window.satellite.degreesLat(geo.latitude), altKm = geo.height;
    var pos = C.Cartesian3.fromRadians(geo.longitude, geo.latitude, altKm * 1000);
    ro.point.position = pos;
    ro.point.show = true;
    if (ro.label) { ro.label.position = pos; ro.label.show = true; }
    var vel = pv.velocity ? Math.sqrt(pv.velocity.x ** 2 + pv.velocity.y ** 2 + pv.velocity.z ** 2) : null;
    return { lon: lon, lat: lat, altKm: altKm, velKmS: vel, pos: pos };
  }
  function propagateAll(force) {
    if (!store.viewer || typeof window.satellite === 'undefined' || !store.catalog) return;
    var date = new Date();
    var gmst = window.satellite.gstime(date);
    store.tickN++;
    Object.keys(store.satrecs).forEach(function (id) {
      var ro = store.satrecs[id];
      if (!on[ro.sat.cls]) return;
      // heavy classes tick slower: comms/debris every 5th pass (~10 s)
      if ((ro.sat.cls === 'comms' || ro.sat.cls === 'debris') && !force && store.tickN % 5 !== 0) return;
      var cur = propagateOne(ro, date, gmst);
      if (cur && store.selected && store.selected.noradId === ro.sat.noradId) { store.selected.cur = cur; paintCard(); }
    });
    // selection ring: a soft halo tracking the selected satellite
    if (store.selected && store.selected.cur && store.selected.cur.pos) {
      var C2 = window.Cesium;
      if (!store.selPoints) { store.selPoints = new C2.PointPrimitiveCollection(); store.viewer.scene.primitives.add(store.selPoints); store.selPt = store.selPoints.add({ pixelSize: 26, color: C2.Color.WHITE.withAlpha(0.22), outlineColor: C2.Color.fromCssColorString('#E8B33C'), outlineWidth: 2 }); }
      store.selPt.position = store.selected.cur.pos; store.selPt.show = true;
    } else if (store.selPt) store.selPt.show = false;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- selection: orbit path + card ---------- */
  function clearOrbit() {
    if (store.orbitPrim && store.viewer) { store.viewer.scene.primitives.remove(store.orbitPrim); store.orbitPrim = null; }
  }
  function drawOrbit(ro) {
    clearOrbit();
    var C = window.Cesium, sat = window.satellite;
    var periodMin = 2 * Math.PI / (ro.rec.no_kozai != null ? ro.rec.no_kozai : ro.rec.no);
    if (!isFinite(periodMin) || periodMin <= 0) return;
    var pts = [], now = Date.now();
    for (var i = 0; i <= 90; i++) {
      var d = new Date(now + (periodMin * 60000 * i) / 90);
      var pv = null;
      try { pv = sat.propagate(ro.rec, d); } catch (e) { pv = null; }
      if (!pv || !pv.position || typeof pv.position.x !== 'number') continue;
      var geo = sat.eciToGeodetic(pv.position, sat.gstime(d));
      pts.push(C.Cartesian3.fromRadians(geo.longitude, geo.latitude, geo.height * 1000));
    }
    if (pts.length < 4) return;
    var geom = new C.PolylineGeometry({ positions: pts, width: 1.4, arcType: C.ArcType.NONE, vertexFormat: C.PolylineMaterialAppearance.VERTEX_FORMAT });
    var inst = new C.GeometryInstance({ geometry: geom });
    store.orbitPrim = new C.Primitive({ geometryInstances: inst, appearance: new C.PolylineMaterialAppearance({ material: C.Material.fromType('Color', { color: C.Color.fromCssColorString('#E8B33C').withAlpha(0.75) }) }), asynchronous: false });
    store.viewer.scene.primitives.add(store.orbitPrim);
  }
  function ensureCard() {
    var card = document.getElementById('gs-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'gs-card'; card.hidden = true;
    card.innerHTML = '<button id="gs-card-x" aria-label="Close">×</button><div id="gs-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#gs-card-x').addEventListener('click', deselect);
    return card;
  }
  function paintCard() {
    var sel = store.selected; if (!sel) return;
    var body = document.getElementById('gs-card-body'); if (!body) return;
    if (sel.kind === 'sat') {
      var s = sel.rec.sat, cur = sel.cur;
      body.innerHTML = '<div class="gs-card-k">SATELLITE · ' + esc(s.cls.toUpperCase()) + '</div>' +
        '<div class="gs-card-t">' + esc(s.name) + '</div>' +
        '<div class="gs-card-r">NORAD ' + s.noradId + (s.operator ? ' · ' + esc(s.operator) : '') + (s.country ? ' · ' + esc(s.country) : '') + '</div>' +
        (cur ? '<div class="gs-card-r mono">ALT ' + cur.altKm.toFixed(0) + ' KM · ' + (cur.velKmS ? cur.velKmS.toFixed(2) + ' KM/S · ' : '') + cur.lat.toFixed(1) + '°, ' + cur.lon.toFixed(1) + '°</div>' : '<div class="gs-card-r">position unavailable for this epoch</div>') +
        '<div class="gs-card-r dim">' + ageLabel(s.epoch) + ' · source ' + esc(s.source || 'tle') + '</div>';
    } else if (sel.kind === 'ground') {
      var g = sel.rec;
      body.innerHTML = '<div class="gs-card-k">GROUND STATION · SATNOGS</div><div class="gs-card-t">' + esc(g.name) + '</div>' +
        '<div class="gs-card-r mono">' + g.lat.toFixed(2) + '°, ' + g.lon.toFixed(2) + '°' + (g.alt != null ? ' · ' + g.alt + ' M' : '') + (g.status ? ' · ' + esc(g.status) : '') + '</div>';
    } else if (sel.kind === 'port') {
      var p = sel.rec;
      body.innerHTML = '<div class="gs-card-k">SPACEPORT</div><div class="gs-card-t">' + esc(p.name) + '</div>' +
        '<div class="gs-card-r">' + esc(p.country || '') + (p.operator ? ' · ' + esc(p.operator) : '') + '</div>' +
        '<div class="gs-card-r mono">' + p.lat.toFixed(2) + '°, ' + p.lon.toFixed(2) + '° · source ' + esc(p.source || '') + '</div>';
    }
  }
  function select(idObj) {
    if (!idObj) return;
    if (idObj.gsKind === 'sat') {
      var ro = store.satrecs[idObj.noradId]; if (!ro) return;
      store.selected = { kind: 'sat', noradId: idObj.noradId, rec: ro, cur: null };
      drawOrbit(ro);
      var date = new Date();
      store.selected.cur = propagateOne(ro, date, window.satellite ? window.satellite.gstime(date) : 0);
    } else if (idObj.gsKind === 'ground') {
      store.selected = { kind: 'ground', rec: (store._ground || [])[idObj.idx] }; clearOrbit();
    } else if (idObj.gsKind === 'port') {
      store.selected = { kind: 'port', rec: (store._ports || [])[idObj.idx] }; clearOrbit();
    } else return;
    ensureCard().hidden = false;
    paintCard();
  }
  function deselect() {
    store.selected = null; clearOrbit();
    var card = document.getElementById('gs-card'); if (card) card.hidden = true;
  }

  /* ---------- layers panel section ---------- */
  function counts() { return (store.catalog && store.catalog.counts) || {}; }
  function panelHtml() {
    var cat = store.catalog, c = counts();
    var haveSgp4 = typeof window.satellite !== 'undefined';
    var status;
    if (!cat) status = 'catalog loading…';
    else if (!haveSgp4) status = (cat.total || 0) + ' satellites cataloged · SGP4 library NOT loaded — positions not drawn (never faked) · ' + ageLabel(cat.tleEpoch);
    else status = (cat.total || 0) + ' satellites · ' + ageLabel(cat.tleEpoch);
    var h = '<div class="lp-sec">SPACE</div>';
    h += '<div class="lp-note" id="gs-lp-status">' + esc(status) + '</div>';
    CLASSES.forEach(function (m) {
      h += '<label class="lp-row' + (on[m.key] ? '' : ' off') + '"><input type="checkbox" data-gs-key="' + m.key + '"' + (on[m.key] ? ' checked' : '') + '><span><span class="gs-dot" style="background:' + m.color + '"></span>' + m.label + '</span><span class="cnt">' + (c[m.key] || 0) + '</span></label>';
    });
    h += '<label class="lp-row' + (on.groundStations ? '' : ' off') + '"><input type="checkbox" data-gs-key="groundStations"' + (on.groundStations ? ' checked' : '') + '><span><span class="gs-dot" style="background:' + GS_COLOR + '"></span>Ground stations (SatNOGS)</span><span class="cnt">' + (cat ? (cat.groundStationTotal || 0) : 0) + '</span></label>';
    h += '<label class="lp-row' + (on.spaceports ? '' : ' off') + '"><input type="checkbox" data-gs-key="spaceports"' + (on.spaceports ? ' checked' : '') + '><span><span class="gs-dot" style="background:' + PORT_COLOR + '"></span>Spaceports</span><span class="cnt">' + (cat ? (cat.spaceportTotal || 0) : 0) + '</span></label>';
    return h;
  }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gs-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gs-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }
  /* Zoom gating (the operator item 15): satellite glyphs are sparse and ARE
     the headline layer — always visible at every band (their class
     toggles still govern them), station labels ride with them.
     Spaceport chips are a named top tier → CONTINENT band (B1).
     Ground-station points (~4,653) → REGION band (B2). There are no
     SatNOGS labels in this module; ground stations carry points only. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  function applyVisibility() {
    CLASSES.forEach(function (m) { if (store.points[m.key]) store.points[m.key].show = on[m.key] && typeof window.satellite !== 'undefined'; });
    if (store.labels) store.labels.show = on.station && typeof window.satellite !== 'undefined';
    if (store.gsPoints) store.gsPoints.show = on.groundStations && zg('B2');
    if (store.portPoints) store.portPoints.show = on.spaceports && zg('B1');
    propagateAll(true);
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.points = {}; store.labels = null; store.gsPoints = null; store.portPoints = null; store.orbitPrim = null; store.selected = null;
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.gsKind) { select(picked.id); }
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchCatalog();
      if (window.CIZoom) window.CIZoom.register('space', applyVisibility);
      setInterval(function () { propagateAll(false); }, 2000);
      setInterval(function () { if (Date.now() - store.lastFetch > 10 * 60e3) fetchCatalog(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gsKey) return;
          on[cb.dataset.gsKey] = cb.checked; saveOn(); applyVisibility();
          var sec = document.getElementById('gs-lp-sec'); if (sec) sec.innerHTML = panelHtml();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeSpace = {
    attach: attach,
    ready: false,
    selectByNorad: function (id) { select({ gsKind: 'sat', noradId: Number(id) }); },
    stats: function () { return { total: store.catalog ? store.catalog.total : 0, counts: counts(), propagated: Object.keys(store.satrecs).length, ground: store._ground ? store._ground.length : 0, ports: store._ports ? store._ports.length : 0, selected: store.selected ? store.selected.noradId || null : null }; },
    _store: store,
  };
})();
