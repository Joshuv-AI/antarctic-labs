/* JUMP GATE — no-void camera moves (the operator, Dec 29 evening, "No-void
 * jumps" workstream). Removable: delete this file + the board.html mount
 * + the CrucixJump call sites in regions.js / board-nav.js /
 * command-bar.js (each falls back to the raw camera call) + the
 * worldbase underlay block in board.js.
 *
 * The defect: the board's basemap source is bound to the BOARD (a Florida
 * archive for Florida boards), so any camera move that lands outside that
 * archive's bounds paints the style background — a black void — forever.
 *
 * The fix, per the operator's direction ("hold the camera move until the
 * destination tiles are loaded, then move — the user just doesn't see
 * it"), in three parts:
 *
 *   1. UNDERLAY (board.js): a world.pmtiles (z0–6, full-planet) clone of
 *      the basemap layer stack sits UNDER the board's own archive layers,
 *      spatially gated — visible whenever the view is not comfortably
 *      inside the active archive's bounds. No point on Earth is ever
 *      without a basemap again; the worst case anywhere is the honest
 *      z6 world ceiling, never void. This also covers every UNGATED
 *      move (user pans/zooms, board switches).
 *   2. PREFETCH (here): before a far jump, the destination's tiles are
 *      fetched through the same PMTiles reader the map uses, so the
 *      bytes land in the browser HTTP cache (the /maps route serves
 *      Cache-Control: max-age=86400 on range responses). Measured on
 *      this box: ~200–450 ms for a region landing.
 *   3. SNAPSHOT HOLD (here): prefetch warms bytes, but the map must
 *      still PARSE the destination tiles — on a slow machine that parse
 *      takes seconds, and the first proof run caught the camera sitting
 *      on a painted-nothing destination while the world source parsed.
 *      So for far jumps the gate freezes the current, fully painted
 *      view as a snapshot overlay, cuts the camera to the destination
 *      underneath it, and lifts the snapshot (short fade) only when
 *      the destination's sources report loaded. The user sees exactly
 *      what the operator specified: the old view holds, then the new view is
 *      simply there — no flight through unloaded space, no void at any
 *      instant. A generous 25 s cap bounds the hold as a last resort
 *      (a tap skips it sooner); on expiry the snapshot fades anyway
 *      (the underlay guarantees the destination is painting by then,
 *      progressively at worst). Near jumps (<= 150 km — story and
 *      feed clicks, local nav hops) keep the plain flyTo: their tiles
 *      are local by construction.
 *
 * QA readback: window.__lastJumpGate = { ms (prefetch), tiles,
 * timedOut, revealMs, held, dest } after every gated move.
 */
(function () {
  'use strict';

  const WORLD_PATH = '/maps/world.pmtiles';
  const WORLD_MAXZOOM = 6;
  const DEFAULT_TIMEOUT_MS = 4000;
  /* The reveal cap is a last resort, not a target: the first snapshot-
     hold proof run on this (severely CPU-starved) box measured ~13 s
     for the world source to parse a dense z4 landing, so a 6 s cap
     expired early and exposed exactly what the hold exists to hide.
     25 s covers pathological parse times; a tap on the snapshot skips
     the hold at any moment (user agency beats the transition), and a
     caption fades in after 3 s so a long hold never looks frozen. */
  const REVEAL_CAP_MS = 25000;
  const FAR_KM = 150;
  const MAX_TILE_JOBS = 240;

  /* ---------------- slippy-tile math ---------------- */
  const clampLat = lat => Math.max(-85.0511, Math.min(85.0511, lat));
  function lon2x(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function lat2y(lat, z) {
    const r = clampLat(lat) * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z));
  }
  // Tile coords covering a bbox at zoom z. Antimeridian-crossing bboxes
  // (w > e) split into two longitude ranges.
  function tilesFor(bbox, z) {
    const n = Math.pow(2, z);
    const yTop = Math.max(0, lat2y(bbox.n, z));
    const yBot = Math.min(n - 1, lat2y(bbox.s, z));
    const ranges = bbox.w <= bbox.e ? [[bbox.w, bbox.e]] : [[bbox.w, 180], [-180, bbox.e]];
    const out = [];
    for (const [w, e] of ranges) {
      const x0 = Math.max(0, lon2x(w, z));
      const x1 = Math.min(n - 1, lon2x(e, z));
      for (let x = x0; x <= x1; x++) for (let y = yTop; y <= yBot; y++) out.push([x, y]);
    }
    return out;
  }
  function bboxIntersects(a, b) {
    if (!a || !b) return true;
    return a.w <= b.e && a.e >= b.w && a.s <= b.n && a.n >= b.s;
  }
  function havKm(aLat, aLon, bLat, bLon) {
    const R = 6371, dLa = (bLat - aLat) * Math.PI / 180, dLo = (bLon - aLon) * Math.PI / 180;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* ---------------- PMTiles prefetch ---------------- */
  const readers = new Map(); // path -> pmtiles.PMTiles
  function readerFor(path) {
    if (!readers.has(path)) {
      if (!window.pmtiles || !window.pmtiles.PMTiles) return null;
      readers.set(path, new window.pmtiles.PMTiles(path));
    }
    return readers.get(path);
  }
  async function prefetch(archives, bbox, targetZoom) {
    // Tiles at each archive's effective top zoom for this view (target
    // zoom clamped to the archive ceiling) plus the parent level —
    // MapLibre paints parents while children stream, so warming both
    // makes the destination paint as early as possible.
    const jobs = [];
    for (const a of archives) {
      if (a.bounds && !bboxIntersects(bbox, a.bounds)) continue;
      const reader = readerFor(a.path);
      if (!reader) continue;
      const zTop = Math.max(0, Math.min(Math.round(targetZoom), a.maxzoom));
      for (const z of [zTop, zTop - 1]) {
        if (z < 0) continue;
        for (const [x, y] of tilesFor(bbox, z)) jobs.push([reader, z, x, y]);
      }
    }
    let list = jobs;
    if (list.length > MAX_TILE_JOBS) {
      const topOnly = list.filter((_, i) => i % 2 === 0);
      list = topOnly.length <= MAX_TILE_JOBS ? topOnly : topOnly.filter((_, i) => i % Math.ceil(topOnly.length / MAX_TILE_JOBS) === 0);
    }
    await Promise.allSettled(list.map(([r, z, x, y]) => r.getZxy(z, x, y).catch(() => null)));
    return list.length;
  }

  /* ---------------- hold affordance (prefetch phase) ---------------- */
  let hairline = null, hairlineTimer = null;
  function hairlineShow() {
    hairlineTimer = setTimeout(() => {
      if (!hairline) {
        const st = document.createElement('style');
        st.textContent = '#ci-jump-hairline{position:fixed;top:0;left:0;height:2px;width:100%;z-index:9999;pointer-events:none;opacity:0;transition:opacity .18s ease;background:linear-gradient(90deg,transparent,#57e6c9,transparent);background-size:200% 100%;animation:ciJumpSlide 1.1s linear infinite}#ci-jump-hairline.on{opacity:1}@keyframes ciJumpSlide{from{background-position:200% 0}to{background-position:-200% 0}}';
        document.head.appendChild(st);
        hairline = document.createElement('div');
        hairline.id = 'ci-jump-hairline';
        document.body.appendChild(hairline);
      }
      hairline.classList.add('on');
    }, 250);
  }
  function hairlineHide() {
    if (hairlineTimer) { clearTimeout(hairlineTimer); hairlineTimer = null; }
    if (hairline) hairline.classList.remove('on');
  }

  /* ---------------- snapshot hold (reveal phase) ---------------- */
  // Freeze the live canvas right after a render tick (the drawing
  // buffer is only valid then — preserveDrawingBuffer is off).
  function snapshotCanvas(map) {
    return new Promise(res => {
      let done = false;
      const fin = () => {
        if (done) return; done = true;
        try {
          const url = map.getCanvas().toDataURL('image/png');
          res(url && url.length > 20000 ? url : null); // a blank buffer compresses to almost nothing
        } catch (e) { res(null); }
      };
      try { map.once('render', fin); map.triggerRepaint(); } catch (e) { fin(); }
      setTimeout(fin, 500);
    });
  }
  function mountHold(map, dataUrl) {
    dismissHold(true);
    const el = document.createElement('div');
    el.id = 'ci-jump-hold';
    el.style.cssText = 'position:absolute;inset:0;z-index:10;overflow:hidden;background:#0a0e13;transition:opacity .25s ease;';
    const img = document.createElement('img');
    img.src = dataUrl;
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
    el.appendChild(img);
    const cap = document.createElement('div');
    cap.textContent = 'Preparing the view — loading map data…';
    cap.style.cssText = 'position:absolute;left:50%;bottom:26px;transform:translateX(-50%);padding:5px 12px;border-radius:6px;background:rgba(10,16,22,.78);color:#bfe9dc;font:12px/1.4 system-ui,sans-serif;letter-spacing:.04em;opacity:0;animation:ciHoldCap .6s ease 3s forwards;pointer-events:none;';
    if (!document.getElementById('ci-hold-cap-style')) {
      const st = document.createElement('style');
      st.id = 'ci-hold-cap-style';
      st.textContent = '@keyframes ciHoldCap{to{opacity:1}}';
      document.head.appendChild(st);
    }
    el.appendChild(cap);
    map.getContainer().appendChild(el);
    return el;
  }
  function dismissHold(immediate) {
    const el = document.getElementById('ci-jump-hold');
    if (!el) return;
    if (immediate) { el.remove(); return; }
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 280);
  }
  function destSourcesLoaded(map) {
    try {
      if (!map.isSourceLoaded('basemap')) return false;
      const wb = map.getSource('worldbase');
      if (wb && window.__worldUnderlayOn && !map.isSourceLoaded('worldbase')) return false;
      return true;
    } catch (e) { return false; }
  }
  // Cut the camera under the snapshot; lift it when the destination
  // sources report loaded (or the cap expires). Resolves with the
  // reveal wait in ms.
  async function heldJump(map, jumpFn) {
    const t0 = performance.now();
    const snap = await snapshotCanvas(map);
    if (!snap) { jumpFn(); return 0; } // no snapshot available: plain cut, underlay still guarantees paint
    const el = mountHold(map, snap);
    jumpFn();
    const deadline = t0 + REVEAL_CAP_MS;
    await new Promise(res => {
      const skip = () => { clearInterval(iv); res(); };
      const iv = setInterval(() => {
        if (destSourcesLoaded(map) || performance.now() > deadline) { clearInterval(iv); res(); }
      }, 120);
      el.addEventListener('pointerdown', skip, { once: true }); // a deliberate tap skips the hold
    });
    // One rendered frame of the real destination before the fade.
    await new Promise(res => { try { map.once('render', () => res()); map.triggerRepaint(); } catch (e) { res(); } setTimeout(res, 400); });
    if (el.isConnected) dismissHold(false);
    return Math.round(performance.now() - t0);
  }

  /* ---------------- the gate ---------------- */
  function flyDuration(map, center) {
    const c = map.getCenter();
    const d = havKm(c.lat, c.lng, center[1], center[0]);
    return Math.round(Math.max(900, Math.min(2400, 900 + d * 0.12)));
  }
  /* This MapLibre build poisons its flight math on explicitly-undefined
     option values (pitch/bearing/maxZoom alike): an undefined overwrites
     the live camera value in the merged options and the Van Wijk path
     goes NaN. Strip undefined keys from every camera call we build. */
  function cleanOpts(o) {
    const out = {};
    for (const k of Object.keys(o)) if (o[k] !== undefined) out[k] = o[k];
    return out;
  }

  async function gate(map, destBbox, targetZoom, destCenter, opts, jumpFn) {
    const t0 = performance.now();
    let archives = [{ path: WORLD_PATH, maxzoom: WORLD_MAXZOOM }];
    try {
      if (typeof window.__crucixJumpPrep === 'function') {
        const prep = window.__crucixJumpPrep(destBbox);
        if (prep && Array.isArray(prep.archives) && prep.archives.length) archives = prep.archives;
      }
    } catch (e) { /* prep is an optimization; the world archive always applies */ }
    let tiles = 0, timedOut = false;
    hairlineShow();
    try {
      /* Winner-flagged race: the earlier shape let the cap timer set
         timedOut even after the prefetch had already won. */
      const winner = await Promise.race([
        prefetch(archives, destBbox, targetZoom).then(n => ({ n })),
        new Promise(res => setTimeout(() => res(null), opts.timeoutMs || DEFAULT_TIMEOUT_MS)),
      ]);
      if (winner) tiles = winner.n; else timedOut = true;
    } catch (e) { /* prefetch is best-effort; the underlay is the guarantee */ }
    hairlineHide();
    const c = map.getCenter();
    const far = havKm(c.lat, c.lng, destCenter[1], destCenter[0]) > FAR_KM;
    let revealMs = 0, held = false;
    if (far) {
      held = true;
      revealMs = await heldJump(map, jumpFn);
    } else {
      jumpFn();
    }
    window.__lastJumpGate = { ms: Math.round(performance.now() - t0) - revealMs, tiles, timedOut, revealMs, held, done: true, dest: destBbox };
    return window.__lastJumpGate;
  }

  // Viewport bbox estimate around a flyTo target, for prefetch coverage.
  function viewBbox(map, center, zoom) {
    const canvas = map.getCanvas();
    const wPx = (canvas && canvas.clientWidth) || 1200;
    const hPx = (canvas && canvas.clientHeight) || 800;
    const worldPx = 512 * Math.pow(2, zoom);
    const lonSpan = 360 * (wPx / worldPx) * 1.3;
    const latSpan = Math.min(170, lonSpan * (hPx / Math.max(1, wPx)) * 1.3);
    return {
      w: Math.max(-180, center[0] - lonSpan / 2), e: Math.min(180, center[0] + lonSpan / 2),
      s: clampLat(center[1] - latSpan / 2), n: clampLat(center[1] + latSpan / 2),
    };
  }

  async function gatedFlyTo(map, opts, gateOpts) {
    if (!map || !opts || !opts.center) return;
    const zoom = opts.zoom != null ? opts.zoom : map.getZoom();
    const fly = () => map.flyTo(cleanOpts({ ...opts, duration: opts.duration != null ? opts.duration : flyDuration(map, opts.center) }));
    const cut = () => map.jumpTo(cleanOpts({ center: opts.center, zoom, bearing: opts.bearing, pitch: opts.pitch }));
    // Far: snapshot-hold + cut. Near: the flyTo itself (its callback is
    // chosen inside gate by the same distance test — pass both).
    await gate(map, viewBbox(map, opts.center, zoom), zoom, opts.center, gateOpts || {}, () => {
      const c = map.getCenter();
      if (havKm(c.lat, c.lng, opts.center[1], opts.center[0]) > FAR_KM) cut(); else fly();
    });
  }

  async function gatedFitBounds(map, bounds, opts, gateOpts) {
    if (!map || !bounds) return;
    const o = opts || {};
    /* maxZoom goes in ONLY when set: this MapLibre build's
       cameraForBounds poisons its zoom math on an explicit
       maxZoom: undefined (Math.min(x, undefined) -> NaN -> the camera
       comes back NaN and flyTo throws). Diag-proven 2026-12-29. */
    const camOpts = { padding: o.padding != null ? o.padding : 40, bearing: o.bearing || 0, pitch: o.pitch || 0 };
    if (o.maxZoom != null) camOpts.maxZoom = o.maxZoom;
    const cam = map.cameraForBounds(bounds, camOpts);
    if (!cam) { map.fitBounds(bounds, o); return; }
    if (o.maxZoom != null && cam.zoom > o.maxZoom) cam.zoom = o.maxZoom; // fitBounds' maxZoom semantics, belt and braces
    const bb = Array.isArray(bounds)
      ? { w: bounds[0][0], s: bounds[0][1], e: bounds[1][0], n: bounds[1][1] }
      : { w: bounds.getWest(), s: bounds.getSouth(), e: bounds.getEast(), n: bounds.getNorth() };
    const center = [cam.center.lng, cam.center.lat];
    await gate(map, bb, cam.zoom, center, gateOpts || {}, () => {
      const c = map.getCenter();
      if (havKm(c.lat, c.lng, center[1], center[0]) > FAR_KM) {
        map.jumpTo(cleanOpts({ center, zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch }));
      } else {
        map.flyTo(cleanOpts({ center, zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch, duration: o.duration != null ? o.duration : flyDuration(map, center), essential: o.essential }));
      }
    });
  }

  /* ---------------- M5: no pop-in, extended to data layers ----------------
   * The jump gate's discipline was basemap-only: hold until the ground
   * can paint. M5 (UI-3, 2026-12-31) extends the same discipline to the
   * DEFAULT DATA LAYERS: after any camera move settles, watchSettle()
   * measures the time until the map reports its sources loaded and an
   * idle frame has rendered — the moment the default set is actually
   * painted — and records it as window.__lastSettlePaint =
   * { ms, ok, at }. The P2 budget is 600 ms: ok = ms <= 600. The board
   * renders its default set in ONE pooled pass with fadeDuration 0
   * (board.js), so there is no staggered fade-in to hide behind — this
   * watch is the measurement that proves it, run on every moveend.
   * It never blocks the camera or the render; it only measures. */
  const SETTLE_BUDGET_MS = 600;
  function watchSettle(map) {
    if (!map || map.__ciSettleWatch) return;
    map.__ciSettleWatch = true;
    let settleStart = null;
    map.on('movestart', () => { settleStart = performance.now(); });
    map.on('moveend', () => {
      const t0 = settleStart != null ? settleStart : performance.now();
      settleStart = null;
      const started = performance.now();
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        const ms = Math.round(performance.now() - t0);
        window.__lastSettlePaint = { ms, ok: ms <= SETTLE_BUDGET_MS, budgetMs: SETTLE_BUDGET_MS, at: Date.now() };
      };
      const poll = () => {
        if (done) return;
        let loaded = false;
        try { loaded = map.loaded(); } catch (e) { loaded = true; }
        if (loaded) {
          // One rendered frame past loaded() before calling it painted.
          try { map.once('render', finish); map.triggerRepaint(); } catch (e) { finish(); }
          setTimeout(finish, 120);
          return;
        }
        if (performance.now() - started > 4000) { finish(); return; } // honest cap: record the miss, never hang
        setTimeout(poll, 60);
      };
      poll();
    });
  }

  window.CrucixJump = { gatedFlyTo, gatedFitBounds, prefetch, watchSettle };
})();
