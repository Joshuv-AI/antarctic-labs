/* BOARD MESH LAYER — Meshtastic/LoRa mesh on the FLAT BOARD (MapLibre).
   This is the evidence surface for the mesh layer (the operator, Dec 29 2026:
   screenshot evidence comes from the flat board only, never the globe).
 *
 * PRESENCE RULE: nothing here exists until /api/mesh/status answers
 * present:true — no source, no layer, no marker, no row. On plug-in the
 * layers appear ACTIVE BY DEFAULT (no toggle-on step).
 *
 * Rendering grammar (own style, distinct from every other board class):
 *   nodes        — teal diamonds (self = ringed)
 *   reports      — round markers in the mesh violet; the CONFIDENCE
 *                  LADDER styles the geometry itself: unverified =
 *                  faint + dashed, firming = stronger + dashed,
 *                  verified = solid; stale reports fade further.
 *   segments     — thick translucent hazard bands ON the road
 *   areas        — translucent wash polygons
 *   chips        — HTML label chips readable at planning zoom with no
 *                  click: "Flood · Knee deep · Impassable · 3✓ · 12m"
 *   coverage     — node reach circles + sampled holes (labeled estimate)
 *   check-ins    — family-only green OK chips (never public data)
 *   swept geom.  — bridge-swept geometry in amber with "via sweep" chips
 *
 * Removable: delete this file + mesh-panel.{js,css} + the script tags in
 * board.html/index.html + src/routes-mesh.js + src/mesh/. */
(function () {
  'use strict';
  var POLL_MS = 20000;
  var state = { present: false, simulated: false, data: null, markers: [], drawMode: null, drawPts: [], drawCb: null, routeLine: null };
  var COLORS = { node: '#2DD4BF', self: '#2DD4BF', report: '#B388FF', verified: '#B388FF', area: '#B388FF', swept: '#E8B33C', ok: '#3ED67A', hole: '#FF7A29', inference: '#FF2E2E' };

  /* The board's MapLibre instance is board.js's `let map` binding - it
   * does NOT live on window (window.map resolves to the #map container
   * DIV via named-element access, truthy from parse time). Testing
   * window.map let boot() run while the real map was still null, and
   * map.on threw an uncaught TypeError that killed the layer for that
   * page load (Lane N finding, Dec 29). mapReady() tests the real
   * binding and survives the TDZ window before board.js executes. */
  function mapReady() { try { return typeof map !== 'undefined' && !!map && typeof map.on === 'function'; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function ageMin(ts) { return Math.max(0, Math.round((Date.now() - ts) / 60000)); }
  function circlePoly(lat, lon, radiusM, n) {
    var pts = [], dLat = radiusM / 111320, dLon = radiusM / (111320 * Math.cos(lat * Math.PI / 180) || 1);
    n = n || 40;
    for (var i = 0; i <= n; i++) { var th = i / n * 2 * Math.PI; pts.push([lon + dLon * Math.sin(th), lat + dLat * Math.cos(th)]); }
    return pts;
  }
  function styleFor(r) {
    var base = { unverified: { o: 0.25, dash: true }, firming: { o: 0.5, dash: true }, verified: { o: 0.85, dash: false } }[r.state] || { o: 0.25, dash: true };
    return { opacity: r.faded ? Math.round(base.o * 0.4 * 100) / 100 : base.o, dashed: base.dash };
  }
  function chipText(r) {
    var label = r.placeLabel || r.kind || 'report';
    var conf = (r.confirmations || 0) + '✓' + (r.denials ? ' ' + r.denials + '✗' : '');
    return label + ' · ' + conf + ' · ' + ageMin(r.createdAt) + 'm' + (r.needsPrompt ? ' · still there?' : '') + (r.viaBridge ? ' · via bridge' : '');
  }

  function ensureSources() {
    if (!mapReady() || !map.isStyleLoaded()) return false;
    var defs = {
      'mesh-segments': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'mesh-areas': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'mesh-nodes': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'mesh-draw': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'mesh-route': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    };
    for (var id in defs) if (!map.getSource(id)) map.addSource(id, defs[id]);
    if (!map.getLayer('mesh-areas-fill')) map.addLayer({ id: 'mesh-areas-fill', type: 'fill', source: 'mesh-areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
    if (!map.getLayer('mesh-areas-line')) map.addLayer({ id: 'mesh-areas-line', type: 'line', source: 'mesh-areas', paint: { 'line-color': ['get', 'color'], 'line-opacity': ['get', 'opacity'], 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    if (!map.getLayer('mesh-segments-line')) map.addLayer({ id: 'mesh-segments-line', type: 'line', source: 'mesh-segments', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 11, 'line-opacity': ['get', 'opacity'] } });
    if (!map.getLayer('mesh-segments-dash')) map.addLayer({ id: 'mesh-segments-dash', type: 'line', source: 'mesh-segments', filter: ['==', ['get', 'dashed'], true], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0B1220', 'line-width': 11, 'line-opacity': 0.001, 'line-dasharray': [0.1, 3] } });
    if (!map.getLayer('mesh-nodes-pt')) map.addLayer({ id: 'mesh-nodes-pt', type: 'circle', source: 'mesh-nodes', paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'color'], 'circle-opacity': 0.9, 'circle-stroke-color': '#0B1220', 'circle-stroke-width': 1.5 } });
    if (!map.getLayer('mesh-draw-line')) map.addLayer({ id: 'mesh-draw-line', type: 'line', source: 'mesh-draw', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFD166', 'line-width': 4, 'line-dasharray': [1.5, 1.2] } });
    if (!map.getLayer('mesh-route-line')) map.addLayer({ id: 'mesh-route-line', type: 'line', source: 'mesh-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3ED67A', 'line-width': 5, 'line-opacity': 0.95 } });
    return true;
  }
  function setData(id, features) { var s = mapReady() ? map.getSource(id) : null; if (s) s.setData({ type: 'FeatureCollection', features: features }); }
  function clearMarkers() { state.markers.forEach(function (m) { try { m.remove(); } catch (e) {} }); state.markers = []; }
  function chip(lon, lat, html, cls) {
    var el = document.createElement('div');
    el.className = 'mesh-chip ' + (cls || '');
    el.innerHTML = html;
    var mk = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([lon, lat]).addTo(map);
    state.markers.push(mk);
    return mk;
  }

  function render() {
    var d = state.data;
    if (!d || !state.present) return;
    if (!ensureSources()) { setTimeout(render, 800); return; }
    clearMarkers();
    var segs = [], areas = [], nodes = [];
    (d.nodes || []).forEach(function (n) {
      nodes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon, n.lat] }, properties: { color: COLORS.node, r: n.self ? 8 : 6 } });
      chip(n.lon, n.lat + 0.004, esc(n.name) + (n.self ? ' · YOU' : '') + (n.batteryPct != null ? ' · ' + n.batteryPct + '%' : ''), 'mesh-chip-node');
    });
    function addGeometry(g, r, color) {
      var st = styleFor(r);
      if (!g) return;
      if (g.shape === 'segment') segs.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: g.line.map(function (p) { return [p[1], p[0]]; }) }, properties: { color: color, opacity: st.opacity, dashed: st.dashed } });
      if (g.shape === 'area') areas.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [g.polygon.map(function (p) { return [p[1], p[0]]; }).concat([[g.polygon[0][1], g.polygon[0][0]]])] }, properties: { color: color, opacity: Math.min(0.4, st.opacity * 0.5) } });
    }
    (d.reports || []).forEach(function (r) {
      if (r.geometry) {
        addGeometry(r.geometry, r, COLORS.report);
        var rep = r.geometry.shape === 'segment' ? r.geometry.line[Math.floor(r.geometry.line.length / 2)] : r.geometry.polygon[0];
        chip(rep[1], rep[0], esc(chipText(r)), 'mesh-chip-report st-' + r.state);
      } else if (r.anchor) {
        nodes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.anchor.lon, r.anchor.lat] }, properties: { color: COLORS.report, r: 7 } });
        if (r.anchor.radiusM > 0) areas.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circlePoly(r.anchor.lat, r.anchor.lon, r.anchor.radiusM)] }, properties: { color: COLORS.report, opacity: 0.18 } });
        chip(r.anchor.lon, r.anchor.lat + 0.004, esc(chipText(r)), 'mesh-chip-report st-' + r.state);
      }
    });
    (d.zones || []).forEach(function (z) { addGeometry(z.geometry, z, COLORS.area); var p = z.geometry.polygon[0]; chip(p[1], p[0], esc(z.label), 'mesh-chip-report st-' + z.state); });
    (d.sweptGeometry || []).forEach(function (s) {
      addGeometry(s.geometry, { state: s.state, faded: false }, COLORS.swept);
      var rep = s.geometry.shape === 'segment' ? s.geometry.line[Math.floor(s.geometry.line.length / 2)] : (s.geometry.polygon || [[0, 0]])[0];
      chip(rep[1], rep[0], esc((s.title || 'swept report') + ' · via sweep ' + (s.bridgeName || '') + ' · as of ' + new Date(s.at).toLocaleTimeString()), 'mesh-chip-swept');
    });
    (d.inferences || []).forEach(function (inf) {
      areas.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circlePoly(inf.center.lat, inf.center.lon, inf.radiusKm * 1000)] }, properties: { color: COLORS.inference, opacity: 0.22 } });
      chip(inf.center.lon, inf.center.lat, 'INFERRED power outage · ' + esc(inf.nodes.map(function (n) { return n.name; }).join(', ')), 'mesh-chip-inference');
    });
    if (d.coverage) {
      (d.coverage.circles || []).forEach(function (c) { areas.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [circlePoly(c.lat, c.lon, c.radiusKm * 1000, 48)] }, properties: { color: COLORS.node, opacity: 0.07 } }); });
      (d.coverage.holes || []).forEach(function (h) { nodes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [h.lon, h.lat] }, properties: { color: COLORS.hole, r: 5 } }); });
      (d.coverage.holes || []).slice(0, 3).forEach(function (h) { chip(h.lon, h.lat, 'coverage hole (estimate)', 'mesh-chip-hole'); });
    }
    (d.checkins || []).forEach(function (c) { if (c.lat != null) chip(c.lon, c.lat + 0.004, '✓ ' + esc(c.name) + ' is OK · family', 'mesh-chip-ok'); });
    setData('mesh-segments', segs);
    setData('mesh-areas', areas);
    setData('mesh-nodes', nodes);
    var badge = $('mesh-sim-badge');
    if (state.simulated && !badge) {
      badge = document.createElement('div');
      badge.id = 'mesh-sim-badge';
      badge.textContent = 'MESH: SIMULATED — no real radio';
      document.body.appendChild(badge);
    }
    if (badge) badge.style.display = state.simulated ? '' : 'none';
  }

  function refresh() {
    return fetch('/api/mesh/status').then(function (r) { return r.json(); }).then(function (st) {
      state.present = !!st.present; state.simulated = !!st.simulated;
      if (!state.present) { clearMarkers(); ['mesh-segments', 'mesh-areas', 'mesh-nodes'].forEach(function (id) { setData(id, []); }); var b = $('mesh-sim-badge'); if (b) b.style.display = 'none'; return null; }
      return fetch('/api/mesh/map').then(function (r) { return r.json(); }).then(function (d) { state.data = d; render(); return d; });
    }).catch(function () { return null; });
  }

  /* Draw mode for markup: clicks collect points; the panel owns the
   * tag/send flow. mode: 'segment' | 'area' | 'point' | null */
  function setDrawMode(mode, cb) {
    state.drawMode = mode; state.drawPts = []; state.drawCb = cb || null;
    renderDraw();
    document.body.classList.toggle('mesh-drawing', !!mode);
  }
  function renderDraw() {
    if (!ensureSources()) return;
    var feats = [];
    if (state.drawPts.length > 1) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: state.drawPts }, properties: {} });
    state.drawPts.forEach(function (p) { feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} }); });
    setData('mesh-draw', feats);
  }
  function onMapClick(e) {
    if (!state.drawMode) return;
    state.drawPts.push([e.lngLat.lng, e.lngLat.lat]);
    renderDraw();
    if (state.drawMode === 'point' && state.drawCb) { var cb = state.drawCb; setDrawMode(null); cb(state.drawPts[0]); }
  }
  function finishDraw() {
    var pts = state.drawPts.map(function (p) { return [p[1], p[0]]; }); // -> [lat, lon]
    var cb = state.drawCb; setDrawMode(null);
    if (cb) cb(pts);
    return pts;
  }
  function showRoute(line, color) {
    if (!ensureSources()) { setTimeout(function () { showRoute(line, color); }, 800); return; }
    if (!line) { setData('mesh-route', []); return; }
    setData('mesh-route', [{ type: 'Feature', geometry: { type: 'LineString', coordinates: line.map(function (p) { return [p[1], p[0]]; }) }, properties: {} }]);
  }
  function flyTo(lat, lon, zoom) { if (mapReady()) map.flyTo({ center: [lon, lat], zoom: zoom || 13, duration: 900 }); }
  /* QA/driver helper: the board frames itself ONCE per board id
   * (board.js framedFor) shortly after load — a camera move before that
   * is overridden by the one-time framing. jumpWhenReady waits for the
   * framing, then jumps instantly (no animation, so tile queues drain
   * immediately instead of churning through a flight). */
  function jumpWhenReady(lat, lon, zoom) {
    return new Promise(function (resolve) {
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        var framed = false;
        try { framed = typeof framedFor !== 'undefined' && !!framedFor; } catch (e) { framed = false; }
        if ((framed && mapReady()) || tries > 80) { clearInterval(iv); if (mapReady()) map.jumpTo({ center: [lon, lat], zoom: zoom }); resolve(true); }
      }, 500);
    });
  }

  function boot() {
    if (!mapReady()) { setTimeout(boot, 700); return; }
    map.on('click', onMapClick);
    refresh();
    setInterval(refresh, POLL_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.BoardMesh = { refresh: refresh, setDrawMode: setDrawMode, finishDraw: finishDraw, drawPoints: function () { return state.drawPts; }, showRoute: showRoute, flyTo: flyTo, jumpWhenReady: jumpWhenReady, state: state };
})();
