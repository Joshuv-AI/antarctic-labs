/* GLOBE TERRAIN + IMAGERY FLOOR (Integration Wave 1, 2026-12-31).
 *
 * The globe stops being a smooth ball:
 * 1. TERRAIN — Mapterhorn terrarium tiles (the open compilation NOCTVRN
 *    ships: national LiDAR DEMs over Copernicus GLO-30) served by our
 *    own /api/terrain/tile endpoint (disk store + upstream fill) and fed
 *    to Cesium as a CustomHeightmapTerrainProvider on the WebMercator
 *    tiling scheme, so tile coords are XYZ 1:1. LOD budget (N1-A):
 *    provider ceiling z14 — full geometry inside ~3 km viewing distance,
 *    simplified to ~18 km, drape only beyond; deeper requests are served
 *    from the z14 parent (clampZoom, mirrored from src/navterrain.js).
 *    Vertical scale is TRUE — the provider carries real metres and no
 *    exaggeration is applied. The provider is only installed after a
 *    real tile has been fetched AND decoded through this page (the
 *    globe-imagery proof standard): until then the ellipsoid stays and
 *    nothing claims ground it does not have.
 * 2. IMAGERY FLOOR — above the Blue Marble refinement, two openly
 *    licensed rungs of the ladder (Esri's free tier is NOT one: it
 *    excludes revenue apps):
 *      - Sentinel-2 cloudless (EOX mosaic over Copernicus Sentinel
 *        data — free, full and open) as the global low-altitude floor.
 *        When a probe tile has actually loaded, the honest zoom floor
 *        drops to 20 km via CIGlobeImagery.noteProvenFloor.
 *      - USGS NAIP orthophotos (public domain, via The National Map)
 *        over CONUS, probe-gated the same way.
 *    Layer order contract: base(0) < GIBS refinement < S2 < NAIP <
 *    terminator < radar — this module inserts directly above the
 *    refinement layer, wherever the terminator later parks itself is
 *    its own contract (it keys off the refinement layer too).
 *
 * Deliberately NOT changed: scene lighting. app.js keeps
 * globe.enableLighting=false because the terminator module owns
 * day/night as an imagery shade; real sun/moon light over this terrain
 * is the N4 light-band wave, not a silent flip here.
 */
(function () {
  'use strict';

  var TILE_URL = '/api/terrain/tile/{z}/{x}/{y}.webp';
  var MAX_LEVEL = 14;
  var GRID = 128;                 // heightmap samples per tile edge
  var TILE_PX = 512;
  var S2_URL = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg';
  var NAIP_URL = '/tiles/naip/{z}/{x}/{y}.png';
  var FLOOR_S2_M = 20000;         // Sentinel-2 is 10 m/px: honest at ~20 km and above
  var PROBE_INTERVAL_MS = 45000;
  var PROBE_MAX_TRIES = 40;

  var store = {
    viewer: null, terrainLive: false, s2Live: false, naipLive: false,
    probeTries: 0, probeTimer: null, gridCache: new Map(),
  };

  /* ---------- terrarium decode + sampling (mirrors src/navterrain.js) ---------- */
  function clampZoom(z, x, y) {
    if (z <= MAX_LEVEL) return { z: z, x: x, y: y, sub: null };
    var dz = z - MAX_LEVEL, f = Math.pow(2, dz);
    return { z: MAX_LEVEL, x: Math.floor(x / f), y: Math.floor(y / f),
             sub: { x: (x % f) / f, y: (y % f) / f, w: 1 / f, h: 1 / f } };
  }
  function sampleGrid(grid, fx, fy) {
    var x0 = Math.max(0, Math.min(TILE_PX - 1, Math.floor(fx)));
    var y0 = Math.max(0, Math.min(TILE_PX - 1, Math.floor(fy)));
    var x1 = Math.min(TILE_PX - 1, x0 + 1), y1 = Math.min(TILE_PX - 1, y0 + 1);
    var tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
    var a = grid[y0 * TILE_PX + x0], b = grid[y0 * TILE_PX + x1];
    var c = grid[y1 * TILE_PX + x0], d = grid[y1 * TILE_PX + x1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  function fetchGrid(z, x, y) {
    var key = z + '/' + x + '/' + y;
    var hit = store.gridCache.get(key);
    if (hit) { store.gridCache.delete(key); store.gridCache.set(key, hit); return hit; }
    var p = fetch(TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y))
      .then(function (r) { if (!r.ok) throw new Error('terrain tile ' + r.status); return r.blob(); })
      .then(function (blob) { return createImageBitmap(blob); })
      .then(function (bmp) {
        var cv = document.createElement('canvas'); cv.width = TILE_PX; cv.height = TILE_PX;
        var cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(bmp, 0, 0, TILE_PX, TILE_PX);
        var data = cx.getImageData(0, 0, TILE_PX, TILE_PX).data;
        var grid = new Float32Array(TILE_PX * TILE_PX);
        for (var i = 0; i < TILE_PX * TILE_PX; i++) {
          var o = i * 4;
          grid[i] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768;
        }
        if (store.gridCache.size >= 64) store.gridCache.delete(store.gridCache.keys().next().value);
        store.gridCache.set(key, grid);
        return grid;
      });
    store.gridCache.set(key, p);
    p.catch(function () { if (store.gridCache.get(key) === p) store.gridCache.delete(key); });
    return p;
  }
  function heightmap(x, y, level) {
    var c = clampZoom(level, x, y);
    return fetchGrid(c.z, c.x, c.y).then(function (grid) {
      var out = new Float32Array(GRID * GRID);
      for (var j = 0; j < GRID; j++) {
        for (var i = 0; i < GRID; i++) {
          var fx = c.sub ? (c.sub.x + (i + 0.5) / GRID * c.sub.w) * TILE_PX : (i + 0.5) / GRID * TILE_PX;
          var fy = c.sub ? (c.sub.y + (j + 0.5) / GRID * c.sub.h) * TILE_PX : (j + 0.5) / GRID * TILE_PX;
          out[j * GRID + i] = sampleGrid(grid, fx, fy);
        }
      }
      return out;
    });
  }

  /* ---------- probes (a layer exists only once its data has loaded) ---------- */
  function probeImage(url, timeoutMs) {
    return new Promise(function (resolve) {
      var img = new Image(); var done = false;
      var to = setTimeout(function () { if (!done) { done = true; resolve(false); } }, timeoutMs || 20000);
      img.onload = function () { if (!done) { done = true; clearTimeout(to); resolve(true); } };
      img.onerror = function () { if (!done) { done = true; clearTimeout(to); resolve(false); } };
      img.src = url;
    });
  }
  function insertionIndex(viewer) {
    try {
      var ref = window.__globeRefinementLayer;
      if (ref) { var i = viewer.imageryLayers.indexOf(ref); if (i >= 0) return i + 1; }
    } catch (e) {}
    return 1;
  }
  function addS2(viewer) {
    var C = window.Cesium;
    var provider = new C.UrlTemplateImageryProvider({
      url: S2_URL, maximumLevel: 13,
      credit: new C.Credit('Sentinel-2 cloudless © EOX — Copernicus Sentinel data'),
    });
    var layer = viewer.imageryLayers.addImageryProvider(provider, insertionIndex(viewer));
    store.s2Live = true;
    if (window.CIGlobeImagery && window.CIGlobeImagery.noteProvenFloor) {
      window.CIGlobeImagery.noteProvenFloor(FLOOR_S2_M, 'Sentinel-2 floor proven');
    }
    return layer;
  }
  function addNaip(viewer) {
    var C = window.Cesium;
    var provider = new C.UrlTemplateImageryProvider({
      url: NAIP_URL, maximumLevel: 16,
      rectangle: C.Rectangle.fromDegrees(-125.1, 24.4, -66.9, 49.4),
      credit: new C.Credit('USGS NAIP (public domain) via The National Map'),
    });
    var layer = viewer.imageryLayers.addImageryProvider(provider, insertionIndex(viewer) + (store.s2Live ? 1 : 0));
    store.naipLive = true;
    return layer;
  }
  function installTerrain(viewer) {
    var C = window.Cesium;
    var provider = new C.CustomHeightmapTerrainProvider({
      width: GRID, height: GRID,
      tilingScheme: new C.WebMercatorTilingScheme(),
      callback: heightmap,
    });
    viewer.terrainProvider = provider;
    store.terrainLive = true;
    try { viewer.scene.requestRender(); } catch (e) {}
  }
  function probe() {
    var v = store.viewer;
    if (!v) return;
    store.probeTries++;
    var jobs = [];
    if (!store.terrainLive) {
      // Hallstatt z10 — inside the first pulled region, real LiDAR country.
      jobs.push(fetchGrid(10, 550, 357).then(function () { installTerrain(v); }).catch(function () {}));
    }
    if (!store.s2Live) {
      jobs.push(probeImage(S2_URL.replace('{z}', 6).replace('{y}', 20).replace('{x}', 33)).then(function (ok) { if (ok) addS2(v); }));
    }
    if (!store.naipLive) {
      jobs.push(probeImage(NAIP_URL.replace('{z}', 10).replace('{x}', 276).replace('{y}', 388)).then(function (ok) { if (ok) addNaip(v); }));
    }
    Promise.all(jobs).then(function () {
      if ((!store.terrainLive || !store.s2Live || !store.naipLive) && store.probeTries < PROBE_MAX_TRIES) {
        clearTimeout(store.probeTimer);
        store.probeTimer = setTimeout(probe, PROBE_INTERVAL_MS);
      }
    });
  }

  function attach(viewer) {
    if (!viewer || store.viewer === viewer) return;
    store.viewer = viewer;
    probe();
  }

  /* app.js creates the Cesium viewer on its own schedule; poll for it
     (same pattern as globe-imagery.js). */
  var poll = setInterval(function () {
    try {
      var v = (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null;
      if (v && window.Cesium) { attach(v); clearInterval(poll); }
    } catch (e) {}
  }, 800);
  setTimeout(function () { clearInterval(poll); }, 180000);

  window.CIGlobeTerrain = {
    stats: function () {
      return { terrainLive: store.terrainLive, s2Live: store.s2Live, naipLive: store.naipLive,
        maxLevel: MAX_LEVEL, probeTries: store.probeTries, gridCache: store.gridCache.size };
    },
    _attach: attach,
  };
})();
