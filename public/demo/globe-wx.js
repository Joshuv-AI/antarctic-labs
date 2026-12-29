/* GLOBE WEATHER-VISUALS LAYER — additive module for the Cesium parent globe.
   Severe-weather GEOMETRY from /api/wx-polygons (feeds/wxpoly.js): live
   NWS warning polygons, SPC convective outlooks, NHC forecast cones and
   Meteoalarm polygons — drawn as soft fills + outlines UNDER the event
   markers (ground primitives + a polyline collection, never entities, so
   the snapshot renderer's entities.removeAll() never touches them, and
   ground fills can never bury a point). Every polygon carries a hard
   expiry: the client drops expired shapes on every fetch AND on a 60 s
   local tick, so a dead warning cannot linger on screen.
   LIGHTNING: renders the store's density cells contract
   (lightning.cells = [{lat, lon, n, ts}]) as a subtle flicker layer.
   There is NO live source tonight — GOES GLM is NetCDF4-only (no
   zero-dependency reader exists), Blitzortung/WWLLN terms don't clear —
   so the toggle ships with the verdict printed in the panel, cells empty,
   nothing faked. When a converter lands, this layer lights up unchanged.
   Clicking a polygon opens the EXISTING event detail card
   (app.js openEventDetail): NWS polygons resolve to their fused event by
   id; outlook/cone polygons present their own facts through the same
   card. No forked card system. */
(function () {
  'use strict';
  var FILL_ALPHA = { warning: 0.20, outlook: 0.15, 'tropical-cone': 0.18 };
  var OUTLINE_ALT_M = 1500;
  var STEP_RAD = 0.02;
  var store = { viewer: null, built: false, data: null, byId: {}, fillWarn: null, fillOut: null,
    lineWarn: null, lineOut: null, boltPts: null, selected: null, lastFetch: 0, flick: false };
  var on = { warnings: true, outlooks: false, lightning: false }; /* CALM DEFAULT; saved gwLayers.v1 wins */
  try { var saved = JSON.parse(localStorage.getItem('gwLayers.v1') || '{}');
    ['warnings', 'outlooks', 'lightning'].forEach(function (k) { if (typeof saved[k] === 'boolean') on[k] = saved[k]; });
  } catch (e) {}
  function saveOn() { try { localStorage.setItem('gwLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function livePolys() {
    var now = Date.now();
    return ((store.data && store.data.polygons) || []).filter(function (p) { return Date.parse(p.expires || '') > now; });
  }

  /* ---------- data ---------- */
  function fetchPolys() {
    store.lastFetch = Date.now();
    fetch('/api/wx-polygons?limit=1200').then(function (r) { return r.json(); }).then(function (j) {
      store.data = j;
      store.byId = {};
      (j.polygons || []).forEach(function (p) { store.byId[p.id] = p; });
      buildAll();
      window.GlobeWx.ready = true;
      injectPanelSection();
      var sec = document.getElementById('gw-lp-sec'); if (sec) sec.innerHTML = panelHtml();
    }).catch(function () { /* last-good stays on screen; next cycle retries */ });
  }

  /* ---------- geometry ---------- */
  function ringPositions(ring) {
    var C = window.Cesium, pts = ring.slice();
    if (pts.length > 1) { var f = pts[0], l = pts[pts.length - 1]; if (f[0] === l[0] && f[1] === l[1]) pts = pts.slice(0, -1); }
    var flat = []; pts.forEach(function (p) { flat.push(p[0], p[1]); });
    return C.Cartesian3.fromDegreesArray(flat);
  }
  function densifyRing(ring) {
    var C = window.Cesium, out = [];
    var pts = ring.slice();
    for (var i = 0; i < pts.length; i++) {
      var lon = pts[i][0], lat = pts[i][1];
      if (i > 0) {
        var prev = pts[i - 1];
        var g = new C.EllipsoidGeodesic(C.Cartographic.fromDegrees(prev[0], prev[1]), C.Cartographic.fromDegrees(lon, lat));
        var steps = Math.min(48, Math.max(0, Math.floor(g.surfaceDistance / 6371000 / STEP_RAD)));
        for (var k = 1; k <= steps; k++) {
          var c = g.interpolateUsingFraction(k / (steps + 1));
          out.push(C.Cartesian3.fromRadians(c.longitude, c.latitude, OUTLINE_ALT_M));
        }
      }
      out.push(C.Cartesian3.fromDegrees(lon, lat, OUTLINE_ALT_M));
    }
    return out;
  }
  function eachPoly(geom, fn) {
    if (!geom) return;
    if (geom.type === 'Polygon') fn(geom.coordinates);
    else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(fn);
  }
  function buildGroup(list, fillAlpha) {
    var C = window.Cesium, v = store.viewer;
    var instances = [], lineColl = new C.PolylineCollection();
    list.forEach(function (p) {
      var base = C.Color.fromCssColorString(p.color || '#8FA8BF');
      eachPoly(p.geometry, function (rings) {
        if (!rings || !rings.length) return;
        var holes = rings.slice(1).map(function (r) { return new C.PolygonHierarchy(ringPositions(r)); });
        var hier = new C.PolygonHierarchy(ringPositions(rings[0]), holes);
        var inst = new C.GeometryInstance({
          geometry: new C.PolygonGeometry({ polygonHierarchy: hier, perPositionHeight: false }),
          attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(base.withAlpha(fillAlpha)) },
          id: { gwKind: 'wx', polyId: p.id },
        });
        instances.push(inst);
        rings.forEach(function (r) {
          var line = lineColl.add({ positions: densifyRing(r), width: 1.2,
            material: C.Material.fromType('Color', { color: base.withAlpha(0.85) }) });
          line.id = { gwKind: 'wx', polyId: p.id };
        });
      });
    });
    var fill = null;
    if (instances.length) {
      fill = new C.GroundPrimitive({ geometryInstances: instances, appearance: new C.PerInstanceColorAppearance({ flat: true, translucent: true }), asynchronous: false });
      v.scene.primitives.add(fill);
    }
    lineColl.show = true;
    v.scene.primitives.add(lineColl);
    return { fill: fill, lines: lineColl };
  }
  function teardown() {
    var v = store.viewer; if (!v) return;
    [['fillWarn'], ['fillOut'], ['lineWarn'], ['lineOut'], ['boltPts']].forEach(function (k) {
      if (store[k[0]]) { v.scene.primitives.remove(store[k[0]]); store[k[0]] = null; }
    });
  }
  function buildAll() {
    var v = store.viewer; if (!v || !window.Cesium || !store.data) return;
    teardown();
    var polys = livePolys();
    var warn = polys.filter(function (p) { return p.kind !== 'outlook'; });
    var out = polys.filter(function (p) { return p.kind === 'outlook'; });
    var gw = buildGroup(warn, FILL_ALPHA.warning); store.fillWarn = gw.fill; store.lineWarn = gw.lines;
    var go = buildGroup(out, FILL_ALPHA.outlook); store.fillOut = go.fill; store.lineOut = go.lines;
    buildLightning();
    applyVisibility();
    v.scene.requestRender();
  }
  function buildLightning() {
    var C = window.Cesium, v = store.viewer;
    var li = (store.data && store.data.lightning) || {};
    var cells = (li.cells || []).filter(function (c) { return Date.now() - (c.ts || 0) <= 30 * 60e3; });
    if (!cells.length) { store.boltPts = null; return; }
    var coll = new C.PointPrimitiveCollection();
    cells.forEach(function (c) {
      var size = Math.max(4, Math.min(11, 3 + Math.sqrt(Math.max(1, c.n))));
      var pt = coll.add({ position: C.Cartesian3.fromDegrees(c.lon, c.lat, 2500),
        color: C.Color.fromCssColorString('#FFE066').withAlpha(0.75), pixelSize: size,
        outlineColor: C.Color.fromCssColorString('#FFF6C8').withAlpha(0.5), outlineWidth: 1 });
      pt.id = { gwKind: 'bolt' };
    });
    coll.show = on.lightning;
    store.boltPts = coll;
    v.scene.primitives.add(coll);
  }
  function flicker() {
    if (!store.boltPts) return;
    store.flick = !store.flick;
    var n = store.boltPts.length;
    for (var i = 0; i < n; i++) {
      var pt = store.boltPts.get(i);
      pt.color = window.Cesium.Color.fromCssColorString('#FFE066').withAlpha(store.flick ? 0.45 : 0.8);
    }
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- selection -> the EXISTING event card ---------- */
  function fmtT(iso) { if (!iso) return '—'; var d = new Date(iso); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' · ' + d.toLocaleDateString(); }
  function select(polyId) {
    var p = store.byId[polyId]; if (!p) return;
    store.selected = polyId;
    var open = function (ev) { if (typeof window.openEventDetail === 'function') window.openEventDetail(ev); };
    if (p.eventId) {
      var ev = null;
      try { if (typeof window.findEvent === 'function') ev = window.findEvent(p.eventId); } catch (e) {}
      if (ev) { open(ev); return; }
      fetch('/api/events').then(function (r) { return r.json(); }).then(function (j) {
        var found = ((j && j.events) || []).find(function (e) { return e.id === p.eventId; });
        open(found || pseudoEvent(p));
      }).catch(function () { open(pseudoEvent(p)); });
      return;
    }
    open(pseudoEvent(p));
  }
  function pseudoEvent(p) {
    var srcName = { nws: 'NWS', spc: 'NOAA Storm Prediction Center', nhc: 'NOAA National Hurricane Center', meteoalarm: 'Meteoalarm (EUMETNET)' }[p.source] || p.source;
    return { title: p.headline || p.label || p.eventType || 'Weather polygon',
      severity: p.sevWord || 'low', source: p.source, attribution: srcName,
      time: p.onset || (store.data && store.data.updatedAt) || null,
      region: p.area || null, domain: 'environment', url: p.url || null,
      summary: (p.eventType || '') + (p.area ? ' — ' + p.area : '') +
        ' · polygon expires ' + fmtT(p.expires) + (p.expiresApprox ? ' (approximate — the source publishes no expiry for this shape)' : '') +
        '. Geometry: ' + (p.source === 'spc' ? 'SPC convective outlook (published shape)' : p.source === 'nhc' ? 'NHC forecast cone (published shape)' : 'warning polygon as published by the source') + '.' };
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var d = store.data, li = (d && d.lightning) || {};
    var polys = livePolys();
    var nWarn = polys.filter(function (p) { return p.kind !== 'outlook'; }).length;
    var nOut = polys.length - nWarn;
    var bySrc = (d && d.sources) || {};
    var srcBits = Object.keys(bySrc).map(function (k) { return k.toUpperCase() + ' ' + (bySrc[k].count || 0); }).join(' · ');
    var status = !d ? 'loading…' : polys.length + ' live shapes' + (srcBits ? ' · ' + srcBits : '') + (d.updatedAt ? ' · updated ' + fmtT(d.updatedAt) : '');
    var boltStatus = li.status === 'live'
      ? (li.cells || []).length + ' density cells · ' + esc(li.coverage || '')
      : 'NO LIVE SOURCE — GOES GLM is NetCDF4-only (no zero-dep reader); Blitzortung/WWLLN terms don\u2019t clear. Coverage when it lands: GOES-East/West (Americas), NOT global.';
    var h = '<div class="lp-sec">WEATHER</div>';
    h += '<div class="lp-note" id="gw-lp-status">' + esc(status) + '</div>';
    h += '<label class="lp-row' + (on.warnings ? '' : ' off') + '"><input type="checkbox" data-gw-key="warnings"' + (on.warnings ? ' checked' : '') + '><span><span class="gw-dot" style="background:#FFB35C"></span>Warning polygons</span><span class="cnt">' + nWarn + '</span></label>';
    h += '<label class="lp-row' + (on.outlooks ? '' : ' off') + '"><input type="checkbox" data-gw-key="outlooks"' + (on.outlooks ? ' checked' : '') + '><span><span class="gw-dot" style="background:#F2C230"></span>SPC convective outlooks</span><span class="cnt">' + nOut + '</span></label>';
    h += '<label class="lp-row' + (on.lightning ? '' : ' off') + '"><input type="checkbox" data-gw-key="lightning"' + (on.lightning ? ' checked' : '') + '><span><span class="gw-dot" style="background:#FFE066"></span>Lightning density</span><span class="cnt">' + ((li.cells || []).length) + '</span></label>';
    h += '<div class="lp-note dim">' + boltStatus + '</div>';
    h += '<div class="lp-note dim">Polygons expire with their warnings — an expired shape is never drawn.</div>';
    return h;
  }
  function injectPanelSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('gw-lp-sec')) return;
    var sec = document.createElement('div');
    sec.id = 'gw-lp-sec';
    sec.innerHTML = panelHtml();
    body.appendChild(sec);
  }
  function applyVisibility() {
    if (store.fillWarn) store.fillWarn.show = on.warnings;
    if (store.lineWarn) store.lineWarn.show = on.warnings;
    if (store.fillOut) store.fillOut.show = on.outlooks;
    if (store.lineOut) store.lineOut.show = on.outlooks;
    if (store.boltPts) store.boltPts.show = on.lightning;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.fillWarn = store.fillOut = store.lineWarn = store.lineOut = store.boltPts = null; store.selected = null;
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.gwKind === 'wx') select(picked.id.polyId);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchPolys();
      setInterval(function () { if (Date.now() - store.lastFetch > 5 * 60e3) fetchPolys(); }, 60000);
      setInterval(function () { // local expiry tick: shapes die on time even between fetches
        if (!store.data) return;
        var before = (store.data.polygons || []).length;
        var alive = livePolys().length;
        if (alive !== (store._aliveCount == null ? alive : store._aliveCount)) { store._aliveCount = alive; buildAll(); var sec = document.getElementById('gw-lp-sec'); if (sec) sec.innerHTML = panelHtml(); }
        store._aliveCount = alive; void before;
      }, 60000);
      setInterval(flicker, 1100);
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.gwKey) return;
          on[cb.dataset.gwKey] = cb.checked; saveOn(); applyVisibility();
          var sec = document.getElementById('gw-lp-sec'); if (sec) sec.innerHTML = panelHtml();
        });
        injectPanelSection();
      }
    }
  }

  window.GlobeWx = {
    attach: attach,
    ready: false,
    selectById: function (id) { select(id); },
    stats: function () {
      var polys = livePolys();
      return { total: polys.length, warnings: polys.filter(function (p) { return p.kind !== 'outlook'; }).length,
        outlooks: polys.filter(function (p) { return p.kind === 'outlook'; }).length,
        bySource: (store.data && store.data.sources) || {}, lightning: (store.data && store.data.lightning) ? { status: store.data.lightning.status, cells: (store.data.lightning.cells || []).length } : null,
        fillsBuilt: !!store.fillWarn || !!store.fillOut, selected: store.selected };
    },
    _store: store,
  };
})();
