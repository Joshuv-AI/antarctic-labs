/* CIFly — ONE eased fly-to helper (UI-3 MAP lane, M3 / Mo3, 2026-12-31).
 * Every programmatic camera move on the flat board goes through here so
 * the feel is uniform: MapLibre's own eased flight, with the duration
 * SCALED BY DISTANCE (short hops stay snappy, cross-region flights get
 * room to read as flights instead of cuts). Far moves (>150 km) hand off
 * to the jump gate (jump-gate.js) when it is present — the no-void
 * snapshot-hold discipline already governs those; near moves fly direct.
 *
 * API:
 *   CIFly.to(map, {center:[lon,lat], zoom?, pitch?, bearing?, duration?})
 *   CIFly.fit(map, bounds, {padding?, maxZoom?, duration?})
 *   CIFly.durationForKm(km) -> ms   (the one duration curve, exported so
 *                                     other surfaces — e.g. the Cesium
 *                                     globe hand-off in nav-home.js —
 *                                     scale by the same law)
 *   CIFly.havKm(aLat, aLon, bLat, bLon)
 *
 * Fallbacks are total: no jump gate -> plain flyTo; no map -> no-op.
 * Undefined option keys are stripped before any camera call (this
 * MapLibre build poisons its flight math on explicit undefined values —
 * the jump-gate.js cleanOpts lesson, applied here too). */
(function () {
  'use strict';
  var FAR_KM = 150;
  function havKm(aLat, aLon, bLat, bLon) {
    var R = 6371, dLa = (bLat - aLat) * Math.PI / 180, dLo = (bLon - aLon) * Math.PI / 180;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) +
      Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) *
      Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  /* The duration curve: 650 ms floor (a hop across the street still
     reads as a move, not a cut), ~+55 ms per sqrt-km of travel, capped
     at 2,800 ms so even a continental hop lands promptly. */
  function durationForKm(km) {
    if (!isFinite(km) || km <= 0) return 650;
    return Math.round(Math.max(650, Math.min(2800, 650 + 55 * Math.sqrt(km * 10))));
  }
  function clean(o) {
    var out = {};
    for (var k in o) if (o[k] !== undefined) out[k] = o[k];
    return out;
  }
  function to(map, opts) {
    if (!map || !opts || !opts.center) return;
    var c = map.getCenter();
    var km = havKm(c.lat, c.lng, opts.center[1], opts.center[0]);
    var o = clean({
      center: opts.center,
      zoom: opts.zoom, pitch: opts.pitch, bearing: opts.bearing,
      duration: opts.duration != null ? opts.duration : durationForKm(km),
      essential: opts.essential,
    });
    if (km > FAR_KM && window.CrucixJump && window.CrucixJump.gatedFlyTo) {
      window.CrucixJump.gatedFlyTo(map, o);
    } else {
      map.flyTo(o);
    }
  }
  function fit(map, bounds, opts) {
    if (!map || !bounds) return;
    var o = opts || {};
    var cam = null;
    try {
      var camOpts = { padding: o.padding != null ? o.padding : 60, bearing: o.bearing || 0, pitch: o.pitch || 0 };
      if (o.maxZoom != null) camOpts.maxZoom = o.maxZoom;
      cam = map.cameraForBounds(bounds, camOpts);
    } catch (e) { cam = null; }
    if (!cam) { map.fitBounds(bounds, o); return; }
    var c = map.getCenter();
    var km = havKm(c.lat, c.lng, cam.center.lat, cam.center.lng);
    if (km > FAR_KM && window.CrucixJump && window.CrucixJump.gatedFitBounds) {
      window.CrucixJump.gatedFitBounds(map, bounds, o);
      return;
    }
    map.flyTo(clean({
      center: [cam.center.lng, cam.center.lat], zoom: cam.zoom,
      bearing: cam.bearing, pitch: cam.pitch,
      duration: o.duration != null ? o.duration : durationForKm(km),
    }));
  }
  window.CIFly = { to: to, fit: fit, durationForKm: durationForKm, havKm: havKm, FAR_KM: FAR_KM };
})();
