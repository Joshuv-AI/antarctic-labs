/* FeedScope — viewport-aware Intel feed scoping (the operator, 2026-12-29).
   Pure math + naming + partitioning, shared by the home surface (app.js,
   Cesium globe) and the daughter boards (board.js, MapLibre). No DOM, no
   fetch — UMD so the QA node tests can require the exact shipped code.

   THE SCOPE RULE (exact):
     spanKm = max(viewport widthKm, viewport heightKm)
     spanKm >= 6000            -> GLOBAL (no filter)
     spanKm <  200             -> CIRCLE around the viewport center with
                                  R = clamp(halfDiagonalKm, 50, 100) km,
                                  halfDiagonalKm = 0.5 * sqrt(w^2 + h^2)
     otherwise                 -> BBOX: the viewport bounds themselves rule
   the operator's intent: deep zoom still shows a city-to-state bubble (50-100 km),
   mid zoom shows the visible region, full zoom-out is the global feed.

   PARTITION LAW (never hide by pan):
     - exempt items (critical lane / indicator tripwires / score >= 70 /
       watchlist hits) are PINNED above the filtered list, visibly marked.
     - geo items outside the scope leave the list.
     - location-less items (no resolvable coordinates) leave the main list
       in FOLLOW mode but are COUNTED on the scope chip and peekable.
   Hazard rationing is applied server-side before this partition ever sees
   the rows, so it still binds inside the filtered list. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FeedScope = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const GLOBAL_SPAN_KM = 6000, CIRCLE_SPAN_KM = 200, R_MIN_KM = 50, R_MAX_KM = 100;
  const EARTH_CIRC_KM = 40075, KM_PER_DEG_LAT = 111.32;

  function haversineKm(aLat, aLon, bLat, bLon) {
    if (aLat == null || bLat == null) return null;
    const R = 6371, d = Math.PI / 180;
    const dLat = (bLat - aLat) * d, dLon = (bLon - aLon) * d;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* Viewport from bounds (MapLibre getBounds / Cesium view rectangle).
     Lon span is wrap-aware: a 350°-wide view is 350, not -10. */
  function viewportFromBounds(w, s, e, n) {
    const spanLonDeg = ((e - w) % 360 + 360) % 360;
    const centerLat = (s + n) / 2;
    const centerLon = w + spanLonDeg / 2 > 180 ? w + spanLonDeg / 2 - 360 : w + spanLonDeg / 2;
    const widthKm = spanLonDeg / 360 * EARTH_CIRC_KM * Math.cos(clamp(centerLat, -85, 85) * Math.PI / 180);
    const heightKm = Math.max(0, (n - s)) * KM_PER_DEG_LAT;
    return { centerLat, centerLon, widthKm, heightKm, bbox: { w, s, e, n, wrapped: e < w } };
  }
  /* Globe fallback when no view rectangle is available: the FOV footprint
     (Cesium's default frustum is ~60°: ground span ≈ 2*h*tan(30°)), capped
     by the visible-disc diameter so low heights stay honest. */
  function viewportFromHeight(centerLat, centerLon, heightM) {
    const R = 6371000, h = Math.max(0, heightM || 0);
    const discKm = 2 * (R / 1000) * Math.acos(R / (R + h));
    const spanKm = Math.min(discKm, 1.155 * (h / 1000));
    return { centerLat, centerLon, widthKm: spanKm, heightKm: spanKm, bbox: null };
  }

  function computeScope(vp) {
    if (!vp || !isFinite(vp.centerLat) || !isFinite(vp.centerLon)) return { mode: 'global' };
    const spanKm = Math.max(vp.widthKm || 0, vp.heightKm || 0);
    if (spanKm >= GLOBAL_SPAN_KM) return { mode: 'global', spanKm };
    if (spanKm < CIRCLE_SPAN_KM) {
      const halfDiagKm = 0.5 * Math.sqrt((vp.widthKm || 0) ** 2 + (vp.heightKm || 0) ** 2);
      return { mode: 'circle', centerLat: vp.centerLat, centerLon: vp.centerLon, radiusKm: clamp(halfDiagKm, R_MIN_KM, R_MAX_KM), spanKm };
    }
    if (vp.bbox) return { mode: 'bbox', bbox: vp.bbox, centerLat: vp.centerLat, centerLon: vp.centerLon, spanKm };
    /* bbox-mode span without bounds (globe fallback): circle of half the span */
    return { mode: 'circle', centerLat: vp.centerLat, centerLon: vp.centerLon, radiusKm: spanKm / 2, spanKm, approx: true };
  }

  function inScope(scope, lat, lon) {
    if (!scope || scope.mode === 'global') return true;
    if (lat == null || lon == null) return false;
    if (scope.mode === 'circle') return haversineKm(scope.centerLat, scope.centerLon, lat, lon) <= scope.radiusKm;
    const b = scope.bbox;
    if (lat < b.s || lat > b.n) return false;
    if (b.wrapped) return lon >= b.w || lon <= b.e;
    return lon >= b.w && lon <= b.e;
  }

  function scopeSignature(scope) {
    if (!scope || scope.mode === 'global') return 'global';
    if (scope.mode === 'circle') return `c:${scope.centerLat.toFixed(2)},${scope.centerLon.toFixed(2)},${Math.round(scope.radiusKm)}`;
    const b = scope.bbox;
    return `b:${b.w.toFixed(1)},${b.s.toFixed(1)},${b.e.toFixed(1)},${b.n.toFixed(1)}`;
  }

  /* items: [{coords: [{lat, lon}...], exempt: bool}] — resolution of a feed
     row to coordinates/exemption is the caller's job (it owns the snapshot). */
  function partitionItems(items, scope) {
    const out = { pinned: [], main: [], out: [], wire: [] };
    if (!scope || scope.mode === 'global') { out.main = items.slice(); return out; }
    for (const it of items) {
      if (it.exempt) { out.pinned.push(it); continue; }
      if (!it.coords || !it.coords.length) { out.wire.push(it); continue; }
      if (it.coords.some(c => inScope(scope, c.lat, c.lon))) out.main.push(it); else out.out.push(it);
    }
    return out;
  }

  /* --- place resolution over places-lite.json (server gazetteer export) --- */
  function resolvePlaceLite(places, name) {
    if (!places || !name) return null;
    const q = String(name).trim().toLowerCase(); if (!q) return null;
    for (const p of places) if (p.name.toLowerCase() === q) return p;
    for (const p of places) if ((p.aliases || []).some(a => a === q)) return p;
    for (const p of places) if (p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase())) return p;
    return null;
  }
  /* Watchlist hit = any coord inside a watched place's radius (the server's
     withinPlace semantics), or the event's assigned country IS the place. */
  function watchlistHit(coords, eventCountry, watchPlaces) {
    if (!watchPlaces || !watchPlaces.length) return false;
    if (eventCountry) {
      const c = String(eventCountry).toLowerCase();
      if (watchPlaces.some(p => p.name.toLowerCase() === c)) return true;
    }
    for (const c of coords || []) for (const p of watchPlaces) {
      if (haversineKm(c.lat, c.lon, p.lat, p.lon) <= p.radiusKm) return true;
    }
    return false;
  }

  /* --- naming: "data we already have" — a curated metro table, US state
     boxes, named region boxes, and the gazetteer places themselves. --- */
  const METROS = [
    ['Orlando', 28.54, -81.38], ['Miami', 25.79, -80.22], ['Tampa', 27.95, -82.46], ['Jacksonville', 30.33, -81.66],
    ['Atlanta', 33.75, -84.39], ['Charlotte', 35.23, -80.84], ['Nashville', 36.16, -86.78], ['New Orleans', 29.95, -90.07],
    ['New York', 40.71, -74.01], ['Washington DC', 38.90, -77.04], ['Boston', 42.36, -71.06], ['Philadelphia', 39.95, -75.17],
    ['Pittsburgh', 40.44, -79.99], ['Chicago', 41.88, -87.63], ['Detroit', 42.33, -83.05], ['Minneapolis', 44.98, -93.27],
    ['St. Louis', 38.63, -90.20], ['Kansas City', 39.10, -94.58], ['Dallas', 32.78, -96.80], ['Houston', 29.76, -95.37],
    ['Austin', 30.27, -97.74], ['San Antonio', 29.42, -98.49], ['Denver', 39.74, -104.99], ['Phoenix', 33.45, -112.07],
    ['Las Vegas', 36.17, -115.14], ['Salt Lake City', 40.76, -111.89], ['Los Angeles', 34.05, -118.24], ['San Diego', 32.72, -117.16],
    ['San Francisco', 37.77, -122.42], ['Seattle', 47.61, -122.33], ['Portland', 45.52, -122.68], ['Anchorage', 61.22, -149.90],
    ['Honolulu', 21.31, -157.86], ['Toronto', 43.65, -79.38], ['Vancouver', 49.28, -123.12], ['Mexico City', 19.43, -99.13],
    ['London', 51.51, -0.13], ['Paris', 48.86, 2.35], ['Berlin', 52.52, 13.41], ['Madrid', 40.42, -3.70], ['Lisbon', 38.72, -9.14],
    ['Rome', 41.90, 12.50], ['Milan', 45.46, 9.19], ['Amsterdam', 52.37, 4.90], ['Rotterdam', 51.92, 4.48], ['Brussels', 50.85, 4.35], ['Vienna', 48.21, 16.37],
    ['Prague', 50.08, 14.42], ['Warsaw', 52.23, 21.01], ['Budapest', 47.50, 19.05], ['Athens', 37.98, 23.73], ['Dublin', 53.35, -6.26],
    ['Copenhagen', 55.68, 12.57], ['Stockholm', 59.33, 18.07], ['Oslo', 59.91, 10.75], ['Helsinki', 60.17, 24.94], ['Reykjavik', 64.15, -21.94],
    ['Kyiv', 50.45, 30.52], ['Minsk', 53.90, 27.56], ['Moscow', 55.76, 37.62], ['Istanbul', 41.01, 28.98],
    ['Cairo', 30.04, 31.24], ['Lagos', 6.52, 3.37], ['Nairobi', -1.29, 36.82], ['Johannesburg', -26.20, 28.05],
    ['Riyadh', 24.71, 46.68], ['Dubai', 25.20, 55.27], ['Doha', 25.29, 51.53], ['Tehran', 35.69, 51.39], ['Baghdad', 33.31, 44.36],
    ['Kabul', 34.53, 69.17], ['Islamabad', 33.73, 73.09], ['Delhi', 28.61, 77.21], ['Mumbai', 19.08, 72.88], ['Dhaka', 23.81, 90.41],
    ['Bangkok', 13.76, 100.50], ['Singapore', 1.35, 103.82], ['Jakarta', -6.21, 106.85], ['Manila', 14.60, 120.98],
    ['Hanoi', 21.03, 105.85], ['Hong Kong', 22.32, 114.17], ['Beijing', 39.90, 116.40], ['Shanghai', 31.23, 121.47],
    ['Taipei', 25.03, 121.57], ['Seoul', 37.57, 126.98], ['Tokyo', 35.68, 139.69], ['Sydney', -33.87, 151.21], ['Melbourne', -37.81, 144.96],
    ['São Paulo', -23.55, -46.63], ['Buenos Aires', -34.60, -58.38], ['Bogotá', 4.71, -74.07], ['Lima', -12.05, -77.04], ['Santiago', -33.45, -70.67],
  ];
  /* [name, minLat, maxLat, minLon, maxLon] */
  const US_STATES = [
    ['Alabama', 30.2, 35.0, -88.5, -84.9], ['Alaska', 51.2, 71.4, -179.9, -129.9], ['Arizona', 31.3, 37.0, -114.8, -109.0],
    ['Arkansas', 33.0, 36.5, -94.6, -89.6], ['California', 32.5, 42.0, -124.4, -114.1], ['Colorado', 37.0, 41.0, -109.1, -102.0],
    ['Connecticut', 41.0, 42.1, -73.7, -71.8], ['Delaware', 38.5, 39.9, -75.8, -75.0], ['Florida', 24.5, 31.2, -87.6, -79.8],
    ['Georgia', 30.4, 35.0, -85.6, -80.8], ['Hawaii', 18.9, 22.3, -160.3, -154.8], ['Idaho', 42.0, 49.0, -117.2, -111.0],
    ['Illinois', 37.0, 42.5, -91.5, -87.5], ['Indiana', 37.8, 41.8, -88.1, -84.8], ['Iowa', 40.4, 43.5, -96.6, -91.2],
    ['Kansas', 37.0, 40.0, -102.1, -94.6], ['Kentucky', 36.5, 39.1, -89.6, -81.9], ['Louisiana', 28.9, 33.1, -94.1, -89.0],
    ['Maine', 43.1, 47.5, -71.1, -66.9], ['Maryland', 37.9, 39.8, -79.5, -75.0], ['Massachusetts', 41.2, 42.9, -73.5, -69.9],
    ['Michigan', 41.7, 48.3, -90.4, -82.4], ['Minnesota', 43.5, 49.4, -97.2, -89.5], ['Mississippi', 30.2, 35.0, -91.7, -88.1],
    ['Missouri', 36.0, 40.6, -95.8, -89.1], ['Montana', 45.0, 49.0, -116.1, -104.0], ['Nebraska', 40.0, 43.0, -104.1, -95.3],
    ['Nevada', 35.0, 42.0, -120.0, -114.0], ['New Hampshire', 42.7, 45.3, -72.6, -70.6], ['New Jersey', 38.9, 41.4, -75.6, -73.9],
    ['New Mexico', 31.3, 37.0, -109.1, -103.0], ['New York', 40.5, 45.0, -79.8, -71.9], ['North Carolina', 33.8, 36.6, -84.3, -75.4],
    ['North Dakota', 45.9, 49.0, -104.1, -97.0], ['Ohio', 38.4, 42.3, -84.8, -80.5], ['Oklahoma', 33.6, 37.0, -103.0, -94.4],
    ['Oregon', 42.0, 46.3, -124.6, -116.5], ['Pennsylvania', 39.7, 42.5, -80.5, -74.7], ['Rhode Island', 41.3, 42.0, -71.9, -71.1],
    ['South Carolina', 32.0, 35.2, -83.4, -78.5], ['South Dakota', 42.5, 45.9, -104.1, -96.4], ['Tennessee', 34.9, 36.7, -90.3, -81.6],
    ['Texas', 25.8, 36.5, -106.6, -93.5], ['Utah', 37.0, 42.0, -114.1, -109.0], ['Vermont', 42.7, 45.0, -73.4, -71.5],
    ['Virginia', 36.5, 39.5, -83.7, -75.2], ['Washington', 45.5, 49.0, -124.7, -117.0], ['West Virginia', 37.2, 40.6, -82.7, -77.7],
    ['Wisconsin', 42.5, 47.3, -92.9, -86.8], ['Wyoming', 41.0, 45.0, -111.1, -104.0],
  ];
  /* Named macro regions for mid-zoom naming; smallest containing box wins. */
  const REGION_BOXES = [
    ['Florida', 24.5, 31.2, -87.6, -79.8], ['Caribbean', 8, 27, -86, -60], ['UK & Ireland', 49.5, 59.5, -11, 2],
    ['Iberia', 35.5, 44, -10, 4], ['Gulf States', 21, 30.5, 47, 60], ['Levant', 29, 37.5, 34, 43],
    ['Korean Peninsula', 33, 43.5, 124, 132], ['Taiwan Strait', 21, 28.5, 116, 123], ['US Northeast', 37, 47.5, -80, -66],
    ['Southeast US', 24.5, 37.5, -92, -75], ['US Midwest', 36.5, 49, -97, -75], ['US South Central', 25, 37, -107, -88],
    ['US Mountain West', 31, 49, -117, -102], ['US West Coast', 32, 49, -125, -116], ['Western Europe', 42, 55, -10, 15],
    ['Southern Europe', 35, 47, -10, 30], ['Scandinavia', 54, 71, 4, 32], ['Northern Europe', 53, 71, -10, 32],
    ['Eastern Europe', 41, 60, 15, 45], ['US East', 24.5, 47.5, -92, -66], ['US West', 31, 49, -125, -102],
    ['Central America', 7, 23, -92, -77], ['Middle East', 12, 42, 32, 63], ['South Asia', 5, 37, 60, 98],
    ['Southeast Asia', 5, 29, 92, 120], ['Central Asia', 35, 55, 46, 88], ['North Africa', 15, 37, -17, 35],
    ['West Africa', 3, 25, -17, 15], ['East Africa', -12, 18, 32, 52], ['Southern Africa', -35, -8, 11, 36],
    ['United States', 24.5, 49.5, -125, -66], ['Europe', 35, 71, -10, 45], ['East Asia', 18, 54, 98, 142],
    ['South America', -35, 10, -82, -34], ['Africa', -35, 37, -18, 52], ['Oceania', -48, -10, 112, 180],
    ['Arctic', 66, 90, -180, 180], ['North America', 7, 72, -168, -52], ['Asia', 5, 77, 45, 180],
  ];
  const boxArea = b => (b[2] - b[1]) * (b[4] - b[3]);
  const boxContains = (b, lat, lon) => lat >= b[1] && lat <= b[2] && lon >= b[3] && lon <= b[4];

  function nameCircle(scope, places) {
    const { centerLat: la, centerLon: lo } = scope;
    let best = null, bd = Infinity;
    for (const [name, mla, mlo] of METROS) { const d = haversineKm(la, lo, mla, mlo); if (d < bd) { bd = d; best = name; } }
    if (best && bd <= 160) return best + ' area';
    for (const st of US_STATES) if (boxContains(st, la, lo)) return st[0] + ' area';
    if (places) {
      let bp = null, br = Infinity;
      for (const p of places) { const d = haversineKm(la, lo, p.lat, p.lon); if (d != null && d <= p.radiusKm && p.radiusKm < br) { br = p.radiusKm; bp = p; } }
      if (bp) return bp.name;
    }
    return `${Math.abs(la).toFixed(1)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(1)}°${lo >= 0 ? 'E' : 'W'}`;
  }

  function nameBBox(scope, places) {
    const b = scope.bbox, la = scope.centerLat, lo = scope.centerLon;
    if (b && !b.wrapped) {
      let best = null;
      for (const rb of REGION_BOXES) {
        if (b.s >= rb[1] && b.n <= rb[2] && b.w >= rb[3] && b.e <= rb[4]) {
          if (!best || boxArea(rb) < boxArea(best)) best = rb;
        }
      }
      if (best) return best[0];
      for (const rb of REGION_BOXES) if (boxContains(rb, la, lo)) return rb[0];
    }
    if (places) {
      /* region place whose circle both contains the center and is sized to the span */
      let bp = null, br = Infinity;
      for (const p of places) {
        const d = haversineKm(la, lo, p.lat, p.lon);
        if (d == null) continue;
        if (p.kind === 'region' && d <= p.radiusKm && p.radiusKm >= scope.spanKm * 0.35 && p.radiusKm < br) { br = p.radiusKm; bp = p; }
      }
      if (bp) return bp.name;
      let bc = null, bcr = Infinity;
      for (const p of places) { const d = haversineKm(la, lo, p.lat, p.lon); if (d != null && d <= p.radiusKm && p.radiusKm < bcr) { bcr = p.radiusKm; bc = p; } }
      if (bc) return bc.name;
    }
    return `${Math.abs(la).toFixed(1)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(1)}°${lo >= 0 ? 'E' : 'W'} · ~${Math.round(scope.spanKm).toLocaleString('en-US')} km across`;
  }

  function nameScope(scope, places) {
    if (!scope || scope.mode === 'global') return 'Global';
    if (scope.mode === 'circle') return `${nameCircle(scope, places)} · ~${Math.round(scope.radiusKm / 5) * 5} km`;
    return nameBBox(scope, places);
  }

  return {
    GLOBAL_SPAN_KM, CIRCLE_SPAN_KM, R_MIN_KM, R_MAX_KM,
    haversineKm, viewportFromBounds, viewportFromHeight, computeScope, inScope,
    scopeSignature, partitionItems, resolvePlaceLite, watchlistHit,
    nameScope, nameCircle, nameBBox, METROS, US_STATES, REGION_BOXES,
  };
});
