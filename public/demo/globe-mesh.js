/* GLOBE MESH LAYER — Meshtastic/LoRa mesh on the Cesium globe.
 * Feature parity with the flat-board layer (board-mesh.js); the BOARD
 * is the evidence surface, this is the same data on the globe for
 * orientation. Presence rule identical: nothing renders until
 * /api/mesh/status answers present:true, then layers are ON by default.
 * Same grammar: mesh violet reports, ladder-styled geometry (faint/
 * dashed → solid), teal nodes, amber swept geometry, family OK chips.
 * Removable with the mesh layer. */
(function () {
  'use strict';
  var viewerRef = null, prims = [], labels = null, on = false, data = null, present = false;
  var C_NODE = [0.18, 0.83, 0.75], C_REP = [0.70, 0.53, 1.0], C_SWEPT = [0.91, 0.70, 0.20], C_OK = [0.24, 0.84, 0.48];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ageMin(ts) { return Math.max(0, Math.round((Date.now() - ts) / 60000)); }
  function styleFor(r) {
    var base = { unverified: { o: 0.25, dash: true }, firming: { o: 0.5, dash: true }, verified: { o: 0.85, dash: false } }[r.state] || { o: 0.25, dash: true };
    return { opacity: r.faded ? base.o * 0.4 : base.o, dashed: base.dash };
  }
  function chipText(r) { return (r.placeLabel || r.kind || 'report') + ' · ' + (r.confirmations || 0) + '✓ · ' + ageMin(r.createdAt) + 'm'; }
  function rgba(c, a) { return new Cesium.Color(c[0], c[1], c[2], a); }
  function circlePts(lat, lon, radiusM, n) {
    var pts = [], dLat = radiusM / 111320, dLon = radiusM / (111320 * Math.cos(lat * Math.PI / 180) || 1);
    for (var i = 0; i < (n || 40); i++) { var th = i / (n || 40) * 2 * Math.PI; pts.push(Cesium.Cartesian3.fromDegrees(lon + dLon * Math.sin(th), lat + dLat * Math.cos(th))); }
    return pts;
  }

  function clearAll() {
    if (!viewerRef) return;
    prims.forEach(function (p) { try { viewerRef.scene.primitives.remove(p); } catch (e) {} });
    prims = [];
    if (labels) { try { viewerRef.scene.primitives.remove(labels); } catch (e) {} labels = null; }
  }
  function label(lon, lat, text) {
    if (!labels) labels = new Cesium.LabelCollection();
    labels.add({ position: Cesium.Cartesian3.fromDegrees(lon, lat, 60), text: text, font: '11px system-ui', fillColor: Cesium.Color.WHITE, outlineColor: Cesium.Color.BLACK, outlineWidth: 2, style: Cesium.LabelStyle.FILL_AND_OUTLINE, verticalOrigin: Cesium.VerticalOrigin.BOTTOM });
  }
  function addGeometry(g, r, color) {
    var st = styleFor(r);
    if (g.shape === 'segment') {
      var pts = g.line.map(function (p) { return Cesium.Cartesian3.fromDegrees(p[1], p[0]); });
      prims.push(viewerRef.scene.primitives.add(new Cesium.Primitive({
        geometryInstances: new Cesium.GeometryInstance({ geometry: new Cesium.PolylineGeometry({ positions: pts, width: 7, vertexFormat: Cesium.PolylineMaterialAppearance.VERTEX_FORMAT }) }),
        appearance: new Cesium.PolylineMaterialAppearance({ material: Cesium.Material.fromType(Cesium.Material.PolylineGlowMaterialType, { color: rgba(color, st.opacity), glowPower: 0.25 }) }),
      })));
    } else if (g.shape === 'area') {
      var ring = g.polygon.map(function (p) { return Cesium.Cartesian3.fromDegrees(p[1], p[0]); });
      prims.push(viewerRef.scene.groundPrimitives.add(new Cesium.GroundPrimitive({
        geometryInstances: new Cesium.GeometryInstance({ geometry: new Cesium.PolygonGeometry({ polygonHierarchy: new Cesium.PolygonHierarchy(ring), vertexFormat: Cesium.PerInstanceColorAppearance.VERTEX_FORMAT }), attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(rgba(color, Math.min(0.4, st.opacity * 0.5))) } }),
        appearance: new Cesium.PerInstanceColorAppearance({ flat: true }),
      })));
    }
  }

  function render() {
    if (!viewerRef || !window.Cesium || !present || !data) return;
    clearAll();
    var pts = new Cesium.PointPrimitiveCollection();
    (data.nodes || []).forEach(function (n) {
      pts.add({ position: Cesium.Cartesian3.fromDegrees(n.lon, n.lat, 30), pixelSize: n.self ? 11 : 9, color: rgba(C_NODE, 0.95), outlineColor: Cesium.Color.BLACK, outlineWidth: 1.5 });
      label(n.lon, n.lat, n.name + (n.self ? ' · YOU' : ''));
    });
    (data.reports || []).forEach(function (r) {
      if (r.geometry) { addGeometry(r.geometry, r, C_REP); var rep = r.geometry.shape === 'segment' ? r.geometry.line[Math.floor(r.geometry.line.length / 2)] : r.geometry.polygon[0]; label(rep[1], rep[0], chipText(r)); }
      else if (r.anchor) {
        pts.add({ position: Cesium.Cartesian3.fromDegrees(r.anchor.lon, r.anchor.lat, 30), pixelSize: 9, color: rgba(C_REP, styleFor(r).opacity + 0.2), outlineColor: Cesium.Color.BLACK, outlineWidth: 1 });
        label(r.anchor.lon, r.anchor.lat, chipText(r));
        if (r.anchor.radiusM > 0) prims.push(viewerRef.scene.groundPrimitives.add(new Cesium.GroundPrimitive({ geometryInstances: new Cesium.GeometryInstance({ geometry: new Cesium.PolygonGeometry({ polygonHierarchy: new Cesium.PolygonHierarchy(circlePts(r.anchor.lat, r.anchor.lon, r.anchor.radiusM)), vertexFormat: Cesium.PerInstanceColorAppearance.VERTEX_FORMAT }), attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(rgba(C_REP, 0.15)) } }), appearance: new Cesium.PerInstanceColorAppearance({ flat: true }) })));
      }
    });
    (data.zones || []).forEach(function (z) { addGeometry(z.geometry, z, C_REP); });
    (data.sweptGeometry || []).forEach(function (s) { addGeometry(s.geometry, { state: s.state }, C_SWEPT); var rep = s.geometry.shape === 'segment' ? s.geometry.line[Math.floor(s.geometry.line.length / 2)] : (s.geometry.polygon || [[0, 0]])[0]; label(rep[1], rep[0], (s.title || 'swept') + ' · via sweep'); });
    (data.checkins || []).forEach(function (c) { if (c.lat != null) { pts.add({ position: Cesium.Cartesian3.fromDegrees(c.lon, c.lat, 30), pixelSize: 9, color: rgba(C_OK, 0.95) }); label(c.lon, c.lat, '✓ ' + c.name + ' OK'); } });
    prims.push(viewerRef.scene.primitives.add(pts));
    if (labels) prims.push(viewerRef.scene.primitives.add(labels));
  }

  function refresh() {
    fetch('/api/mesh/status').then(function (r) { return r.json(); }).then(function (st) {
      present = !!st.present;
      if (!present) { clearAll(); return; }
      on = true; // plug-in = active by default
      return fetch('/api/mesh/map').then(function (r) { return r.json(); }).then(function (d) { data = d; render(); });
    }).catch(function () {});
  }
  function attach(viewer) {
    viewerRef = viewer;
    refresh();
    setInterval(refresh, 20000);
  }
  window.GlobeMesh = { attach: attach, refresh: refresh, stats: function () { return { present: present, on: on }; } };
})();
