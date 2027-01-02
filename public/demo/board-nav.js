/* BOARD NAVIGATION (2026-12-29) — unified place search, place cards,
   directions with multi-stop routes, SAFER ROUTE badges, what's-ahead
   strip, and the in-route STATE (compact HUD, never a takeover) on the
   flat board map. Server: src/navgeo.js + src/navroute.js + src/navsafe.js
   via /api/nav/*. Removal: delete this file + nav.css + the two tags in
   board.html; the server lanes are independently removable.

   IN-ROUTE LAW (the operator, Dec 29): starting a route makes it the ACTIVE
   PLAN — a state, not a screen. The dashboard stays fully alive; guidance
   shrinks to the compact HUD; the operator may pan/zoom/click anywhere
   without disturbing the route; the HUD fades back while exploring and
   hazard alerts escalate THROUGH the fade; a standard recenter control
   glides back. Position is permission-based, accuracy is drawn honestly,
   and without a position the route runs in labeled MANUAL mode. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hav = (aLat, aLon, bLat, bLon) => { const R = 6371, d = Math.PI / 180, dLa = (bLat - aLat) * d, dLo = (bLon - aLon) * d; const h = Math.sin(dLa / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const fmtDist = km => km == null ? '—' : km < 1 ? Math.round(km * 1000) + ' m' : km < 10 ? km.toFixed(1) + ' km' : Math.round(km) + ' km';
  const fmtDistDual = km => km == null ? '—' : fmtDist(km) + ' · ' + (km * 0.621371).toFixed(km < 16 ? 1 : 0) + ' mi';
  const fmtDur = s => { if (s == null) return '—'; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? h + ' h ' + String(m).padStart(2, '0') : m + ' min'; };
  const fmtAge = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
  const params = new URLSearchParams(location.search);
  const boardId = params.get('id') || 'new-york-25';

  /* project a point onto a [lon,lat] polyline -> {distKm, alongKm} (client
     mirror of src/navsafe.js projectAlong; same equirectangular math) */
  function projectAlong(coords, lat, lon) {
    let best = { distKm: Infinity, alongKm: 0 }, acc = 0;
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i], b = coords[i + 1];
      const kx = 111.32 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), ky = 110.57;
      const ax = a[0] * kx, ay = a[1] * ky, bx = b[0] * kx, by = b[1] * ky, px = lon * kx, py = lat * ky;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = clamp(t, 0, 1);
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      const segLen = Math.hypot(dx, dy);
      if (d < best.distKm) best = { distKm: d, alongKm: acc + t * segLen };
      acc += segLen;
    }
    return best;
  }
  function ptAtKm(coords, km) {
    let acc = 0;
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i], b = coords[i + 1], seg = hav(a[1], a[0], b[1], b[0]);
      if (acc + seg >= km) { const t = seg ? (km - acc) / seg : 0; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }
      acc += seg;
    }
    return coords[coords.length - 1];
  }

  const S = {
    tab: 'search', q: '', suggestSeq: 0,
    anchor: null,            // {lat, lon, label} — stated in the UI, never silent
    place: null,              // open place (pinned card)
    stops: [],                // [{name, lat, lon, source}]
    routes: [], routeMeta: null, sel: 0,
    opts: { avoid: {}, roundTrip: false, by: 'duration', maxSpeedKmh: null, profile: 'driving', expoCameras: true, expoListed: true, expoSightline: true },
    alongRoute: false,
    plans: [], planAlerts: {},   // planId -> [alerts]
    active: null,             // in-route state (see startRoute)
    layersSnapshot: null, densityApplied: false,
    pos: null,                // last accepted position fix {lat, lon, acc, t}
  };
  const map = () => window.__boardMap || null;
  /* No-void jumps (2026-12-29): nav jumps are worldwide — a place found
     from a Florida board can sit outside the board archive entirely.
     Route them through the jump gate (prefetch + underlay + arc); raw
     camera calls remain the fallback. The in-route recenter is exempt
     by construction: it targets the operator's own position/route,
     already in view. */
  const jumpFly = (opts) => { const m = map(); if (!m) return; if (window.CrucixJump) window.CrucixJump.gatedFlyTo(m, opts); else m.flyTo(opts); };
  const jumpFit = (bounds, opts) => { const m = map(); if (!m) return; if (window.CrucixJump) window.CrucixJump.gatedFitBounds(m, bounds, opts); else m.fitBounds(bounds, opts); };
  /* Stroke-icon set (spec C1, 2026-12-29): one Lucide-style 24px stroke
     family replaces all emoji glyphs in the nav UI. */
  const ic = (paths) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + paths + '</svg>';
  const IC_FUEL = ic('<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5"/>');
  const IC_MED = ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 8v8"/><path d="M8 12h8"/>');
  const IC_PILL = ic('<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>');
  const IC_ZAP = ic('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>');
  const IC_BED = ic('<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>');
  const IC_FOOD = ic('<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>');
  const IC_PARK = ic('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>');
  const IC_TENT = ic('<path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/>');
  const IC_COMPASS = ic('<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>');
  const IC_GLOBE = ic('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>');
  const CAT_CHIPS = [[IC_FUEL, 'gas station'], [IC_MED, 'hospital'], [IC_PILL, 'pharmacy'], [IC_ZAP, 'charging station'], [IC_BED, 'hotel'], [IC_FOOD, 'restaurant'], [IC_PARK, 'parking'], [IC_TENT, 'shelter']];
  const CAT_WORDS = ['gas station', 'fuel', 'charging station', 'ev charging', 'hospital', 'pharmacy', 'hotel', 'motel', 'restaurant', 'cafe', 'coffee', 'supermarket', 'grocery', 'bank', 'atm', 'police', 'parking', 'airport', 'train station', 'bus station', 'shelter'];

  /* ---------------- DOM skeleton ---------------- */
  function buildDom() {
    if ($('nav-panel')) return;
    const open = document.createElement('button');
    open.id = 'nav-open'; open.innerHTML = IC_COMPASS + ' NAVIGATE';
    open.onclick = () => { $('nav-panel').hidden = false; open.hidden = true; };
    document.body.appendChild(open);
    const p = document.createElement('section');
    p.id = 'nav-panel'; p.hidden = true;
    p.innerHTML =
      '<div class="nav-head"><span class="nav-title">NAVIGATE</span>' +
      '<button type="button" class="nav-tab" data-tab="search">Search</button>' +
      '<button type="button" class="nav-tab" data-tab="directions">Directions</button>' +
      '<button type="button" class="nav-tab" data-tab="plans">Plans <span id="nav-plan-badge"></span></button>' +
      '<button type="button" class="nav-tab" data-tab="grid">Grid</button>' +
      '<button type="button" class="nav-x" id="nav-close" aria-label="Close navigation panel">×</button></div>' +
      '<div class="nav-body" id="nav-body"></div>';
    document.body.appendChild(p);
    p.querySelectorAll('.nav-tab').forEach(b => b.onclick = () => setTab(b.dataset.tab));
    $('nav-close').onclick = () => { p.hidden = true; open.hidden = false; };
    const card = document.createElement('section');
    card.id = 'nav-card'; card.hidden = true;
    document.body.appendChild(card);
    const hud = document.createElement('div');
    hud.id = 'nav-hud'; hud.hidden = true;
    document.body.appendChild(hud);
  }
  function setTab(t) {
    S.tab = t;
    document.querySelectorAll('#nav-panel .nav-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    if (t === 'search') renderSearch();
    else if (t === 'directions') renderDirections();
    else if (t === 'grid') renderGrid();
    else renderPlans();
  }
  function openPanel(tab) { $('nav-panel').hidden = false; $('nav-open').hidden = true; if (tab) setTab(tab); }

  /* ---------------- pinned card (one at a time; X or swap only) --------- */
  function openCard(html) { const c = $('nav-card'); c.innerHTML = html; c.hidden = false; }
  function closeCard() { const c = $('nav-card'); c.hidden = true; c.innerHTML = ''; S.place = null; }
  function cardHead(name, cat) {
    return '<div class="nc-head"><div><div class="nc-name">' + esc(name) + '</div>' +
      (cat ? '<div class="nc-cat">' + esc(cat) + '</div>' : '') + '</div>' +
      '<button type="button" class="nav-x" style="margin-left:auto" onclick="window.CINav.closeCard()" aria-label="Close card">×</button></div>';
  }

  /* ---------------- anchor ---------------------------------------------- */
  function currentAnchor() {
    if (S.anchor) return S.anchor;
    const m = map();
    if (m) { const c = m.getCenter(); return { lat: c.lat, lon: c.lng, label: 'map center' }; }
    /* No map yet (item 23): the user's home when one is set, else a neutral
       world center — never a shipped-in home town. */
    const h = (window.CIHome && CIHome.get()) || null;
    if (h) return { lat: h.lat, lon: h.lon, label: 'home' };
    return { lat: 20, lon: 0, label: 'world view (no home set)' };
  }

  /* ---------------- POI pins (NAV-RESTORE, verdict round) -----------------
     Category and search results land on the MAP as numbered pins as well
     as in the list — before this, a category click produced list rows
     only and nothing on the map, which read as "the button does nothing"
     from the user's seat. Clicking a pin opens the same place card. */
  let poiMarkers = [];
  function clearPoiPins() { poiMarkers.forEach(mk => { try { mk.remove(); } catch (e) {} }); poiMarkers = []; }
  function drawPoiPins(places) {
    clearPoiPins();
    const m = map(); if (!m || !window.maplibregl) return;
    (places || []).slice(0, 30).forEach((pl, i) => {
      if (pl.lat == null || pl.lon == null) return;
      try {
        const el = document.createElement('div');
        el.className = 'nav-poi-mk'; el.textContent = String(i + 1); el.title = pl.name || '';
        el.addEventListener('click', () => openPlace(pl));
        poiMarkers.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([pl.lon, pl.lat]).addTo(m));
      } catch (e) {}
    });
  }

  /* ---------------- search tab ------------------------------------------ */
  function renderSearch() {
    const a = currentAnchor();
    $('nav-body').innerHTML =
      '<div class="nav-searchbox"><input id="nav-q" type="search" placeholder="Search address, place, or our records…" autocomplete="off" value="' + esc(S.q) + '">' +
      '<button type="button" class="nav-clear" id="nav-q-clear" aria-label="Clear search">×</button>' +
      '<button type="button" class="nav-btn" id="nav-q-go">Search</button></div>' +
      '<div class="nav-scope" id="nav-cats">' + CAT_CHIPS.map(c => '<button type="button" class="nav-chip" data-cat="' + c[1] + '">' + c[0] + ' ' + c[1] + '</button>').join('') + '</div>' +
      '<label class="nav-check" id="nav-along-wrap" ' + (S.routes.length ? '' : 'hidden') + '><input type="checkbox" id="nav-along" ' + (S.alongRoute ? 'checked' : '') + '> Along this route <span class="why">search the corridor of the selected route, with detour cost</span></label>' +
      '<div class="nav-anchor" id="nav-anchor-line">Results ranked from: <b>' + esc(a.label) + '</b> — distances are from there.</div>' +
      '<div id="nav-results"></div>';
    const inp = $('nav-q');
    let timer = null;
    inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => runSuggest(inp.value), 220); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(timer); runSuggest(inp.value, true); } });
    $('nav-q-go').onclick = () => runSuggest(inp.value, true);
    $('nav-q-clear').onclick = () => { inp.value = ''; S.q = ''; clearPoiPins(); const b = $('nav-results'); if (b) b.innerHTML = ''; inp.focus(); };
    $('nav-cats').querySelectorAll('[data-cat]').forEach(b => b.onclick = () => runNearby(b.dataset.cat));
    const al = $('nav-along'); if (al) al.onchange = () => { S.alongRoute = al.checked; if (S.q) runSuggest(S.q, true); };
    inp.focus();
  }
  function isCategoryQuery(q) {
    const s = ' ' + q.toLowerCase().trim() + ' ';
    return CAT_WORDS.some(w => s.includes(' ' + w + ' ') || s.trim() === w);
  }
  async function runSuggest(qRaw, force) {
    const q = (qRaw || '').trim(); S.q = q;
    const box = $('nav-results'); if (!box) return;
    if (!q) { box.innerHTML = ''; return; }
    const seq = ++S.suggestSeq;
    box.innerHTML = '<div class="nav-empty">Searching…</div>';
    const a = currentAnchor();
    if (S.alongRoute && S.routes.length) return runAlongRoute(q);
    if (isCategoryQuery(q)) return runNearby(q);
    try {
      const [sg, intel] = await Promise.all([
        fetch('/api/nav/suggest?q=' + encodeURIComponent(q) + '&lat=' + a.lat + '&lon=' + a.lon + '&limit=8').then(r => r.json()).catch(() => null),
        fetch('/api/search?q=' + encodeURIComponent(q) + '&limit=4').then(r => r.json()).catch(() => null),
      ]);
      if (seq !== S.suggestSeq || !$('nav-results')) return;
      const liveBox = $('nav-results'); // re-query: never write into a node captured before an await
      let html = '';
      const places = (sg && sg.results) || [];
      html += '<div class="nav-group"><h4>PLACES · © OpenStreetMap contributors' + (sg && sg.provider ? ' · ' + esc(sg.provider) : '') + '</h4>';
      html += (sg && sg.error) ? '<div class="nav-empty">Place search unavailable (' + esc(sg.error) + '). Our records below still work.</div>'
        : places.length ? places.map((pl, i) => rowHtml(pl, 'place', i)).join('') : '<div class="nav-empty">No places matched — try a fuller address or the local-language name.</div>';
      html += '</div>';
      const groups = (intel && intel.groups) || [];
      const flat = [];
      for (const g of groups) for (const it of (g.items || []).slice(0, 4)) flat.push({ g: g.type, it });
      if (flat.length) {
        html += '<div class="nav-group"><h4>INTEL — OUR RECORDS</h4>' + flat.map((f, i) =>
          '<button type="button" class="nav-row" data-intel="' + i + '"><span><span class="nm">' + esc(f.it.name) + '</span>' +
          (f.it.sub ? '<span class="sub">' + esc(f.it.sub) + '</span>' : '') + '</span><span class="src">' + esc(f.g) + '</span></button>').join('') + '</div>';
        liveBox._intel = flat;
      }
      liveBox._places = places;
      liveBox.innerHTML = html;
      drawPoiPins(places);
      wireResultRows(liveBox);
    } catch (e) { if (seq === S.suggestSeq && $('nav-results')) $('nav-results').innerHTML = '<div class="nav-empty">Search unavailable.</div>'; }
  }
  function rowHtml(pl, kind, i) {
    return '<button type="button" class="nav-row" data-' + kind + '="' + i + '"><span><span class="nm">' + esc(pl.name) + '</span>' +
      (pl.addressLine ? '<span class="sub">' + esc(pl.addressLine) + '</span>' : pl.category ? '<span class="sub">' + esc(pl.category) + '</span>' : '') +
      '</span>' + (pl.distanceKm != null ? '<span class="dist">' + fmtDist(pl.distanceKm) + '</span>' : '') +
      '<span class="src">' + esc(pl.source || '') + '</span></button>';
  }
  function wireResultRows(box) {
    box.querySelectorAll('[data-place]').forEach(b => b.onclick = () => {
      const pl = (box._places || [])[+b.dataset.place]; if (pl) openPlace(pl);
    });
    box.querySelectorAll('[data-intel]').forEach(b => b.onclick = () => {
      const f = (box._intel || [])[+b.dataset.intel]; if (!f) return;
      const it = f.it;
      if (it.lat != null && map()) jumpFly({ center: [it.lon, it.lat], zoom: Math.max(map().getZoom(), 9), essential: true });
    });
  }
  async function runNearby(cat) {
    const box = $('nav-results'); if (!box) return;
    const a = currentAnchor();
    box.innerHTML = '<div class="nav-empty">Searching ' + esc(cat) + ' near ' + esc(a.label) + '…</div>';
    try {
      const j = await fetch('/api/nav/nearby?cat=' + encodeURIComponent(cat) + '&lat=' + a.lat + '&lon=' + a.lon + '&radiusKm=15&limit=30').then(r => r.json());
      const liveBox = $('nav-results'); if (!liveBox) return;
      if (j.error) { liveBox.innerHTML = '<div class="nav-empty">' + esc(j.error) + (j.knownCategories ? ' Known: ' + esc(j.knownCategories.join(', ')) : '') + '</div>'; return; }
      const res = j.results || [];
      liveBox._places = res;
      drawPoiPins(res);
      document.querySelectorAll('#nav-cats [data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
      liveBox.innerHTML = '<div class="nav-group"><h4>' + esc(cat.toUpperCase()) + ' NEAR ' + esc(a.label.toUpperCase()) + ' · nearest first</h4>' +
        (res.length ? res.map((pl, i) => rowHtml(pl, 'place', i)).join('') : '<div class="nav-empty">None found within 15 km in OpenStreetMap or our catalogs. Coverage is thin in some regions — absence here is a data limit, not proof none exist.</div>') + '</div>';
      wireResultRows(liveBox);
    } catch (e) { if ($('nav-results')) $('nav-results').innerHTML = '<div class="nav-empty">Nearby search unavailable (network).</div>'; }
  }
  async function runAlongRoute(q) {
    const box = $('nav-results'); if (!box) return;
    const route = S.routes[S.sel]; if (!route) { S.alongRoute = false; return runSuggest(q, true); }
    box.innerHTML = '<div class="nav-empty">Searching along the route…</div>';
    const coords = route.geometry;
    const totalKm = route.distanceKm || 1;
    const samples = []; const step = Math.max(8, totalKm / 6);
    for (let km = 0; km <= totalKm; km += step) samples.push(ptAtKm(coords, km));
    try {
      const seen = new Map();
      for (const [lon, lat] of samples) {
        const j = await fetch('/api/nav/nearby?cat=' + encodeURIComponent(q) + '&lat=' + lat + '&lon=' + lon + '&radiusKm=9&limit=15').then(r => r.json()).catch(() => null);
        for (const pl of (j && j.results) || []) {
          const key = (pl.name || '') + '@' + (pl.lat || 0).toFixed(3) + ',' + (pl.lon || 0).toFixed(3);
          if (seen.has(key)) continue;
          const pr = projectAlong(coords, pl.lat, pl.lon);
          seen.set(key, { ...pl, _alongKm: pr.alongKm, _offKm: pr.distKm });
        }
      }
      const list = [...seen.values()].sort((x, y) => x._alongKm - y._alongKm).slice(0, 12);
      /* detour cost for the top candidates: one bounded routing call each */
      for (const pl of list.slice(0, 8)) {
        try {
          const stops2 = insertStopByAlong([...S.stops], pl, route);
          const rj = await fetch('/api/nav/route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stops: stops2, opts: { profile: S.opts.profile } }) }).then(r => r.json());
          const best = rj && rj.routes && rj.routes[0];
          if (best) pl._detourMin = Math.max(0, Math.round((best.durationS - route.durationS) / 60));
        } catch (e) { /* detour stays unknown, labeled as such */ }
      }
      if (!$('nav-results')) return;
      box._places = list;
      box.innerHTML = '<div class="nav-group"><h4>ALONG THIS ROUTE · ' + esc(q.toUpperCase()) + '</h4>' +
        (list.length ? list.map((pl, i) =>
          '<button type="button" class="nav-row" data-place="' + i + '"><span><span class="nm">' + esc(pl.name) + '</span>' +
          '<span class="sub">at ' + fmtDist(pl._alongKm) + ' along · ' + fmtDist(pl._offKm) + ' off the line</span></span>' +
          (pl._detourMin != null ? '<span class="nav-detour">+' + pl._detourMin + ' min</span>' : '<span class="nav-detour">detour n/a</span>') +
          '<span class="src">' + esc(pl.source || '') + '</span></button>').join('')
          : '<div class="nav-empty">Nothing of that kind found along this route in OSM or our catalogs.</div>') + '</div>';
      wireResultRows(box);
    } catch (e) { if ($('nav-results')) $('nav-results').innerHTML = '<div class="nav-empty">Along-route search unavailable.</div>'; }
  }
  function insertStopByAlong(stops, pl, route) {
    const withAlong = stops.map(s => ({ ...s, _a: projectAlong(route.geometry, s.lat, s.lon).alongKm }));
    const mine = projectAlong(route.geometry, pl.lat, pl.lon).alongKm;
    let idx = withAlong.findIndex(s => s._a > mine); if (idx < 0) idx = withAlong.length - 1; if (idx === 0) idx = 1;
    const out = stops.map(s => ({ name: s.name, lat: s.lat, lon: s.lon }));
    out.splice(idx, 0, { name: pl.name, lat: pl.lat, lon: pl.lon });
    return out;
  }

  /* ---------------- place card ------------------------------------------- */
  async function openPlace(pl) {
    S.place = pl;
    const a = currentAnchor();
    const d = hav(a.lat, a.lon, pl.lat, pl.lon);
    if (map()) jumpFly({ center: [pl.lon, pl.lat], zoom: Math.max(map().getZoom(), 11), essential: true });
    openCard(cardHead(pl.name, pl.category || pl.source || '') +
      '<div class="nc-body">' +
      (pl.addressLine ? '<div class="nc-addr">' + esc(pl.addressLine) + '</div>' : '') +
      '<div class="nc-addr">' + fmtDistDual(d) + ' from ' + esc(a.label) + '</div>' +
      '<div class="nc-actions">' +
      '<button type="button" class="nav-btn primary" id="nc-dir">Directions</button>' +
      '<button type="button" class="nav-btn" id="nc-pin">Pin</button>' +
      (S.stops.length >= 2 ? '<button type="button" class="nav-btn" id="nc-addstop">Add as stop</button>' : '') +
      '<button type="button" class="nav-btn" id="nc-here">Route starts here</button>' +
      '</div><div class="nc-intel" id="nc-intel"><h5>OUR INTEL NEAR HERE</h5><div class="nc-note">Loading…</div></div></div>');
    $('nc-dir').onclick = () => { setDestination(pl); openPanel('directions'); };
    $('nc-here').onclick = () => { S.anchor = { lat: pl.lat, lon: pl.lon, label: pl.name }; if (S.tab === 'search') renderSearch(); };
    $('nc-pin').onclick = () => {
      if (window.BoardPins && BoardPins.addAt) { try { BoardPins.addAt(pl.lat, pl.lon, { name: pl.name }); } catch (e) {} }
    };
    const add = $('nc-addstop');
    if (add) add.onclick = () => {
      const route = S.routes[S.sel];
      if (route) { S.stops = insertStopByAlong(S.stops, pl, route); }
      else S.stops.splice(Math.max(1, S.stops.length - 1), 0, { name: pl.name, lat: pl.lat, lon: pl.lon });
      openPanel('directions'); computeRoutes();
    };
    try {
      const j = await fetch('/api/nav/place?lat=' + pl.lat + '&lon=' + pl.lon).then(r => r.json());
      const host = $('nc-intel'); if (!host || !S.place || S.place.name !== pl.name) return;
      let h = '<h5>OUR INTEL NEAR HERE</h5>';
      if (j.error) h += '<div class="nc-note">Intel extras unavailable (' + esc(j.error) + ').</div>';
      else {
        const re = j.recentEvents || {};
        h += '<div class="nc-note">' + (re.count72h != null ? re.count72h + ' events in the last 72 h within ' + (re.radiusKm || 25) + ' km' : 'No recent events on record near here') +
          (j.country ? ' · ' + esc(j.country.name || '') : '') + (j.region ? ' · ' + esc(j.region.name || '') : '') +
          (j.posture ? ' · posture: <b>' + esc(j.posture.status || '') + '</b>' : '') +
          (j.nearestChokepoint ? ' · nearest chokepoint: ' + esc(typeof j.nearestChokepoint === 'string' ? j.nearestChokepoint : (j.nearestChokepoint.name || '')) : '') + '</div>';
        for (const ev of (re.top || [])) h += '<div class="nc-ev"><span class="sev sev-' + esc(ev.severity || 'low') + '">' + esc((ev.severity || '').toUpperCase()) + '</span> ' + esc(ev.title || '') + ' <span style="color:var(--nav-dim)">' + fmtAge(ev.time) + ' · ' + esc(ev.source || '') + '</span></div>';
        if (!(re.top || []).length) h += '<div class="nc-note">Nothing significant in our sources near this place right now — that is a statement about our coverage, not a guarantee about the place.</div>';
      }
      host.innerHTML = h;
      const mh = document.createElement('div');
      host.appendChild(mh);
      if (window.CrossTile) CrossTile.mountMarkets(mh, { name: pl.name, lat: pl.lat, lon: pl.lon, country: (j.country && j.country.name) || '' });
    } catch (e) { const host = $('nc-intel'); if (host) host.innerHTML = '<h5>OUR INTEL NEAR HERE</h5><div class="nc-note">Intel extras unavailable (network).</div>'; }
  }
  function setDestination(pl) {
    const a = currentAnchor();
    if (!S.stops.length) S.stops = [{ name: a.label === 'map center' ? 'Map center' : a.label, lat: a.lat, lon: a.lon, source: 'anchor' }];
    const dest = { name: pl.name, lat: pl.lat, lon: pl.lon, source: pl.source };
    if (S.stops.length === 1) S.stops.push(dest);
    else S.stops[S.stops.length - 1] = dest;
  }

  /* ---------------- directions composer ---------------------------------- */
  function renderDirections() {
    const o = S.opts;
    $('nav-body').innerHTML =
      '<div id="nav-stops">' + S.stops.map((s, i) => stopFieldHtml(s, i)).join('') + '</div>' +
      '<div class="nav-inline"><button type="button" class="nav-btn" id="nav-swap">⇅ Swap start &amp; destination</button>' +
      '<button type="button" class="nav-btn" id="nav-addstop">＋ Add stop</button>' +
      '<button type="button" class="nav-btn" id="nav-bulk-btn">Paste list / CSV</button>' +
      '<button type="button" class="nav-btn" id="nav-myloc">◎ My location as start</button></div>' +
      '<div class="nav-bulk" id="nav-bulk" hidden><textarea id="nav-bulk-text" placeholder="One address or place per line (max 26 stops)…"></textarea>' +
      '<div class="nav-inline"><button type="button" class="nav-btn primary" id="nav-bulk-go">Resolve lines</button>' +
      '<label class="nav-btn" style="cursor:pointer">Import CSV<input type="file" id="nav-csv" accept=".csv,.txt" hidden></label>' +
      '<button type="button" class="nav-btn" id="nav-gpx-btn">Import GPX track</button>' +
      '<input type="file" id="nav-gpx" accept=".gpx" hidden></div>' +
      '<div class="nav-bulkstat" id="nav-bulk-stat"></div></div>' +
      '<details class="nav-opts"><summary>ROUTE OPTIONS</summary>' +
      ['tolls', 'highways', 'ferries', 'unpaved'].map(k =>
        '<label class="nav-check"><input type="checkbox" data-avoid="' + k + '" ' + (o.avoid[k] ? 'checked' : '') + '> Avoid ' + k + '</label>').join('') +
      '<label class="nav-check"><input type="checkbox" id="nav-expocams" ' + (o.expoCameras !== false ? 'checked' : '') + '> Avoid known cameras <span class="why">adds the SAFEST option — routes ranked by mapped camera exposure, on top of the SAFE hazard scoring</span></label>' +
      '<label class="nav-check"><input type="checkbox" id="nav-expolisted" ' + (o.expoListed !== false ? 'checked' : '') + '> Avoid listed-entity buildings <span class="why">SAFEST also avoids buildings matched to sanctions-listed entities (OFAC / EU / UK lists) — high-confidence matches are avoided, every match is named on the card</span></label>' +
      '<label class="nav-check"><input type="checkbox" id="nav-exposight" ' + (o.expoSightline !== false ? 'checked' : '') + '> Limit sightline dwell <span class="why" id="nav-exposight-why">SAFEST also keeps any single rooftop or elevated vantage from holding the route in view longer than 8 s — rooftop-level model from the area\'s sightline data pack (LiDAR / DEM / footprints, named on the card); where no pack supports it, this turns off with its reason</span></label>' +
      '<label class="nav-check"><input type="checkbox" id="nav-roundtrip" ' + (o.roundTrip ? 'checked' : '') + '> Round trip <span class="why">return to the start at the end</span></label>' +
      '<label class="nav-check"><input type="checkbox" id="nav-optimize" ' + (o.optimize ? 'checked' : '') + '> Re-order stops for me <span class="why">first and last stay fixed</span></label>' +
      '<div class="nav-inline"><span style="font-size:12.5px;color:var(--nav-dim)">Optimize by</span>' +
      '<button type="button" class="nav-chip ' + (o.by === 'duration' ? 'on' : '') + '" data-by="duration">time</button>' +
      '<button type="button" class="nav-chip ' + (o.by === 'distance' ? 'on' : '') + '" data-by="distance">distance</button></div>' +
      '<div class="nav-inline"><span style="font-size:12.5px;color:var(--nav-dim)">Vehicle max speed</span>' +
      '<input class="nav-num" id="nav-maxspeed" type="number" min="10" max="250" style="max-width:76px" placeholder="km/h" value="' + (o.maxSpeedKmh || '') + '">' +
      '<span style="font-size:11px;color:var(--nav-dim)">re-times the route for a slower vehicle</span></div>' +
      '<div class="nav-inline"><span style="font-size:12.5px;color:var(--nav-dim)">Profile</span>' +
      ['driving', 'foot', 'bike'].map(pf => '<button type="button" class="nav-chip ' + (o.profile === pf ? 'on' : '') + '" data-profile="' + pf + '">' + pf + '</button>').join('') +
      (o.profile === 'foot' ? '<label class="nav-check"><input type="checkbox" id="nav-mainroads" ' + (o.mainRoads ? 'checked' : '') + '> Prefer main roads <span class="why">a preference, not a safety rating</span></label>' : '') +
      '</details>' +
      '<div class="nav-inline"><button type="button" class="nav-btn primary" id="nav-go" ' + (S.stops.length >= 2 ? '' : 'disabled') + '>Get routes</button>' +
      '<span class="nav-note" style="font-size:11px;color:var(--nav-dim)">Times are free-flow estimates — no live traffic data exists in our stack.</span></div>' +
      '<div id="nav-unhonored"></div><div id="nav-routes"></div>';
    wireDirections();
    if (S.routes.length) renderRoutes();
  }
  function stopFieldHtml(s, i) {
    const cls = i === 0 ? 'first' : (i === S.stops.length - 1 && S.stops.length > 1 ? 'last' : '');
    const letter = String.fromCharCode(65 + i);
    return '<div class="nav-stopfield nav-suggest"><span class="dot ' + cls + '">' + letter + '</span>' +
      '<input data-stop="' + i + '" value="' + esc(s.name || '') + '" placeholder="' + (i === 0 ? 'Start — address or place' : 'Destination — address or place') + '" autocomplete="off">' +
      (S.stops.length > 2 ? '<button type="button" class="mv" data-mvup="' + i + '" title="Move up">↑</button><button type="button" class="mv" data-mvdn="' + i + '" title="Move down">↓</button>' : '') +
      (S.stops.length > 2 || i > 0 ? '<button type="button" class="rm" data-rm="' + i + '" title="Remove stop">×</button>' : '') +
      '<div class="nav-suggest-list" data-sug="' + i + '" hidden></div></div>';
  }
  function wireDirections() {
    document.querySelectorAll('#nav-stops input[data-stop]').forEach(inp => {
      let timer = null;
      inp.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const q = inp.value.trim(), idx = +inp.dataset.stop, list = document.querySelector('[data-sug="' + idx + '"]');
          if (!list) return;
          if (q.length < 3) { list.hidden = true; return; }
          const a = currentAnchor();
          const j = await fetch('/api/nav/suggest?q=' + encodeURIComponent(q) + '&lat=' + a.lat + '&lon=' + a.lon + '&limit=6').then(r => r.json()).catch(() => null);
          if (!j || !document.querySelector('[data-sug="' + idx + '"]')) return;
          const res = j.results || [];
          list.innerHTML = res.length ? res.map((pl, i) => rowHtml(pl, 'place', i)).join('') : '<div class="nav-empty">No matches.</div>';
          list._places = res; list.hidden = false;
          list.querySelectorAll('[data-place]').forEach(b => b.onclick = () => {
            const pl = res[+b.dataset.place];
            S.stops[idx] = { name: pl.name, lat: pl.lat, lon: pl.lon, source: pl.source };
            list.hidden = true; renderDirections();
          });
        }, 240);
      });
      inp.addEventListener('change', () => { const s = S.stops[+inp.dataset.stop]; if (s && inp.value.trim() && inp.value.trim() !== s.name) { s.name = inp.value.trim(); s.lat = null; s.lon = null; s.unresolved = true; } });
    });
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { S.stops.splice(+b.dataset.rm, 1); renderDirections(); });
    document.querySelectorAll('[data-mvup]').forEach(b => b.onclick = () => { const i = +b.dataset.mvup; if (i > 0) { [S.stops[i - 1], S.stops[i]] = [S.stops[i], S.stops[i - 1]]; renderDirections(); } });
    document.querySelectorAll('[data-mvdn]').forEach(b => b.onclick = () => { const i = +b.dataset.mvdn; if (i < S.stops.length - 1) { [S.stops[i + 1], S.stops[i]] = [S.stops[i], S.stops[i + 1]]; renderDirections(); } });
    const sw = $('nav-swap'); if (sw) sw.onclick = () => { if (S.stops.length >= 2) { S.stops.reverse(); S.routes = []; renderDirections(); } };
    $('nav-addstop').onclick = () => { if (S.stops.length >= 26) return; S.stops.splice(Math.max(1, S.stops.length - 1), 0, { name: '', lat: null, lon: null }); renderDirections(); };
    $('nav-bulk-btn').onclick = () => { $('nav-bulk').hidden = !$('nav-bulk').hidden; };
    $('nav-bulk-go').onclick = resolveBulk;
    $('nav-csv').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => { $('nav-bulk-text').value = csvToLines(t); resolveBulk(); }); };
    $('nav-gpx-btn').onclick = () => $('nav-gpx').click();
    $('nav-gpx').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(importTrack); };
    $('nav-myloc').onclick = () => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(pos => {
        const s = { name: 'My location', lat: pos.coords.latitude, lon: pos.coords.longitude, source: 'geolocation' };
        if (S.stops.length) S.stops[0] = s; else S.stops = [s];
        S.anchor = { lat: s.lat, lon: s.lon, label: 'my location' };
        renderDirections();
      }, () => { const u = $('nav-unhonored'); if (u) u.innerHTML = '<div class="nav-unhonored">Location permission was not granted — pick a start place instead.</div>'; }, { timeout: 12000 });
    };
    document.querySelectorAll('[data-avoid]').forEach(cb => cb.onchange = () => { S.opts.avoid[cb.dataset.avoid] = cb.checked; });
    const rt = $('nav-roundtrip'); if (rt) rt.onchange = () => { S.opts.roundTrip = rt.checked; };
    const op = $('nav-optimize'); if (op) op.onchange = () => { S.opts.optimize = op.checked; };
    document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { S.opts.by = b.dataset.by; renderDirections(); });
    document.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => { S.opts.profile = b.dataset.profile; renderDirections(); });
    const ms = $('nav-maxspeed'); if (ms) ms.onchange = () => { S.opts.maxSpeedKmh = ms.value ? +ms.value : null; };
    const mr = $('nav-mainroads'); if (mr) mr.onchange = () => { S.opts.mainRoads = mr.checked; };
    const ec = $('nav-expocams'); if (ec) ec.onchange = () => { S.opts.expoCameras = ec.checked; };
    const el = $('nav-expolisted'); if (el) el.onchange = () => { S.opts.expoListed = el.checked; };
    const es = $('nav-exposight'); if (es) es.onchange = () => { S.opts.expoSightline = es.checked; };
    $('nav-go').onclick = computeRoutes;
  }
  function csvToLines(text) {
    return text.split(/\r?\n/).map(line => {
      const cells = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      if (cells.length >= 2 && !isNaN(parseFloat(cells[cells.length - 2])) && !isNaN(parseFloat(cells[cells.length - 1])) && Math.abs(parseFloat(cells[cells.length - 2])) <= 90)
        return cells.join(','); // lat,lon present — geocoder path handles coordinates poorly; keep as one query line, resolveBulk special-cases it
      return cells.filter(Boolean).join(', ');
    }).filter(Boolean).join('\n');
  }
  async function resolveBulk() {
    const stat = $('nav-bulk-stat');
    const lines = $('nav-bulk-text').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 26);
    if (!lines.length) { stat.textContent = 'Paste at least one line.'; return; }
    const a = currentAnchor(); const out = []; let bad = 0;
    stat.textContent = 'Resolving 0 / ' + lines.length + '…';
    for (const line of lines) {
      const coord = line.match(/^(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
      if (coord) { out.push({ name: line, lat: parseFloat(coord[1]), lon: parseFloat(coord[2]), source: 'coords' }); continue; }
      const j = await fetch('/api/nav/geocode?q=' + encodeURIComponent(line) + '&lat=' + a.lat + '&lon=' + a.lon).then(r => r.json()).catch(() => null);
      const best = j && j.results && j.results[0];
      if (best) out.push({ name: best.name, lat: best.lat, lon: best.lon, source: best.source });
      else { bad++; out.push({ name: line, lat: null, lon: null, unresolved: true }); }
      stat.textContent = 'Resolving ' + out.length + ' / ' + lines.length + '…';
    }
    S.stops = out;
    stat.innerHTML = 'Resolved ' + (out.length - bad) + ' of ' + lines.length + ' lines' + (bad ? ' — <span class="line-bad">' + bad + ' could not be resolved</span> (kept, fix or remove them before routing).' : '.');
    renderDirections(); $('nav-bulk').hidden = false; $('nav-bulk-stat').innerHTML = stat.innerHTML;
  }
  async function importTrack(text) {
    const stat = $('nav-bulk-stat');
    try {
      const j = await fetch('/api/nav/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).then(r => r.json());
      if (j.error) { stat.textContent = 'Import failed: ' + j.error; return; }
      const wps = j.waypoints || [];
      if (wps.length >= 2) {
        S.stops = wps.slice(0, 26).map((w, i) => ({ name: w.name || ('Track point ' + (i + 1)), lat: w.lat, lon: w.lon, source: 'gpx' }));
        stat.textContent = 'Imported ' + S.stops.length + ' waypoints as stops.';
      } else if ((j.points || []).length >= 2) {
        const pts = j.points, n = Math.min(8, pts.length), picked = [];
        for (let i = 0; i < n; i++) picked.push(pts[Math.floor(i * (pts.length - 1) / (n - 1))]);
        S.stops = picked.map((p, i) => ({ name: i === 0 ? 'Track start' : i === picked.length - 1 ? 'Track end' : 'Track point ' + (i + 1), lat: p.lat, lon: p.lon, source: 'gpx' }));
        stat.textContent = 'Track had no waypoints — sampled ' + S.stops.length + ' points along it as stops to plan over.';
      } else { stat.textContent = 'No usable points in that file.'; return; }
      renderDirections();
    } catch (e) { stat.textContent = 'Import unavailable (network).'; }
  }

  /* ---------------- routing ---------------------------------------------- */
  async function computeRoutes() {
    const bad = S.stops.filter(s => s.lat == null);
    const routesBox = $('nav-routes');
    if (bad.length) { if (routesBox) routesBox.innerHTML = '<div class="nav-empty">Some stops are not resolved to a place yet: ' + bad.map(s => esc(s.name || '(empty)')).join(', ') + '. Pick them from the suggestions first.</div>'; return; }
    if (routesBox) routesBox.innerHTML = '<div class="nav-empty">Routing…</div>';
    let stops = S.stops.map(s => ({ name: s.name, lat: s.lat, lon: s.lon }));
    try {
      if (S.opts.optimize && stops.length >= 4) {
        const oj = await fetch('/api/nav/optimize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stops, by: S.opts.by, roundTrip: S.opts.roundTrip }) }).then(r => r.json());
        if (oj && oj.order && oj.after) {
          S.optimizeNote = 'Re-ordered: ' + fmtDur(oj.before.durationS) + ' · ' + fmtDist(oj.before.distanceKm) + ' → ' + fmtDur(oj.after.durationS) + ' · ' + fmtDist(oj.after.distanceKm);
          stops = oj.order.map(i => stops[i]);
          S.stops = stops.map(s => ({ ...s }));
          if (S.opts.roundTrip) S.stops.push({ ...S.stops[0] });
        }
      } else if (S.opts.roundTrip && stops.length >= 2) {
        stops = [...stops, stops[0]];
      }
      const j = await fetch('/api/nav/route', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stops, opts: { profile: S.opts.profile, avoid: S.opts.avoid, maxSpeedKmh: S.opts.maxSpeedKmh, mainRoads: S.opts.mainRoads, expoCameras: S.opts.expoCameras !== false, expoListed: S.opts.expoListed !== false, expoSightline: S.opts.expoSightline !== false } }),
      }).then(r => r.json());
      if (j.error) { if ($('nav-routes')) $('nav-routes').innerHTML = '<div class="nav-empty">Routing unavailable: ' + esc(j.error) + (j.provider ? ' (' + esc(j.provider) + ')' : '') + '. The road network may also have no route between these points.</div>'; S.routes = []; return; }
      S.routes = j.routes || []; S.routeMeta = j; S.sel = 0;
      /* WATCH JOURNAL (Debrief C): a planned route is a watch event,
         with its line so the debrief map can draw it. */
      if (window.CIWatch && S.routes.length) {
        const r0 = S.routes[0];
        const from = stops[0], to = stops[stops.length - 1];
        CIWatch.log('route', {
          title: 'Route planned — ' + (from && from.name ? from.name : 'Start') + ' → ' + (to && to.name ? to.name : 'Destination'),
          source: (j.meta && j.meta.providerLabel) || 'NAV', note: 'ROUTE DRAWN',
          lat: to ? to.lat : null, lon: to ? to.lon : null,
          geometry: r0 && r0.geometry ? { type: 'LineString', coordinates: r0.geometry } : null,
        });
      }
      applySightToggleState(j.safest);
      const uh = $('nav-unhonored');
      const unhonored = (j.meta && j.meta.unhonored) || j.unhonored || [];
      if (uh) uh.innerHTML = unhonored.length
        ? '<div class="nav-unhonored">Could not apply: ' + unhonored.map(esc).join(', ') + ' — the current routing provider (' + esc((j.meta && j.meta.providerLabel) || 'the current routing provider') + ') does not support it. Nothing was silently dropped.</div>' : '';
      renderDirections();
      drawRoutes();
    } catch (e) { if ($('nav-routes')) $('nav-routes').innerHTML = '<div class="nav-empty">Routing unavailable (network).</div>'; }
  }

  /* ---------------- route rendering --------------------------------------- */
  function ensureNavLayers() {
    const m = map(); if (!m) return false;
    try {
      if (!m.getSource('nav-lines')) {
        m.addSource('nav-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'nav-casing', type: 'line', source: 'nav-lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#03090F', 'line-width': 8, 'line-opacity': 0.65 } });
        m.addLayer({ id: 'nav-alt', type: 'line', source: 'nav-lines', filter: ['==', ['get', 'role'], 'alt'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7FCEF0', 'line-width': 3.5, 'line-opacity': 0.35 } });
        m.addLayer({ id: 'nav-chosen', type: 'line', source: 'nav-lines', filter: ['==', ['get', 'role'], 'chosen'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#34E0C8', 'line-width': 5, 'line-opacity': 0.95 } });
        m.addLayer({ id: 'nav-chosen-safer', type: 'line', source: 'nav-lines', filter: ['==', ['get', 'role'], 'chosen-safer'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3ED67A', 'line-width': 5, 'line-opacity': 0.95 } });
      }
      return true;
    } catch (e) { return false; }
  }
  let navMarkers = [];
  function clearNavMarkers() { navMarkers.forEach(mk => { try { mk.remove(); } catch (e) {} }); navMarkers = []; }
  function drawRoutes() {
    if (!ensureNavLayers()) { setTimeout(drawRoutes, 600); return; }
    const m = map();
    const feats = S.routes.map((r, i) => ({
      type: 'Feature',
      properties: { role: i === S.sel ? (hasBadge(r, 'SAFER') ? 'chosen-safer' : 'chosen') : 'alt' },
      geometry: { type: 'LineString', coordinates: r.geometry },
    }));
    m.getSource('nav-lines').setData({ type: 'FeatureCollection', features: feats });
    clearNavMarkers();
    S.stops.forEach((s, i) => {
      if (s.lat == null) return;
      const el = document.createElement('div');
      el.className = 'nav-stopmk' + (i === S.stops.length - 1 ? ' last' : '');
      el.textContent = String.fromCharCode(65 + i);
      navMarkers.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([s.lon, s.lat]).addTo(m));
    });
    drawIncidentPins();
    const sel = S.routes[S.sel];
    if (sel && sel.geometry && sel.geometry.length) {
      const b = sel.geometry.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(sel.geometry[0], sel.geometry[0]));
      jumpFit(b, { padding: 70, essential: true, maxZoom: 13 });
    }
  }
  function hasBadge(r, b) { return (r.badges || []).includes(b); }
  function drawIncidentPins() {
    const m = map(); if (!m) return;
    navMarkers = navMarkers.filter(mk => !mk._navInc);
    const r = S.routes[S.sel]; if (!r || !r.safety) return;
    let areas = [...(r.safety.areas || [])].sort((x, y) => (y.weight || 0) - (x.weight || 0));
    /* declutter: grid-merge areas closer than ~0.02° at street scale, cap 60 */
    const merged = [];
    for (const ar of areas) {
      const near = merged.find(x => Math.abs(x.lat - ar.lat) < 0.02 && Math.abs(x.lon - ar.lon) < 0.02);
      if (near) { near.count += ar.count || 1; near.weight = Math.max(near.weight || 0, ar.weight || 0); if ((ar.weight || 0) > (near._w0 || 0)) { near.topTitle = ar.topTitle; near._w0 = ar.weight; } }
      else merged.push({ ...ar });
    }
    merged.slice(0, 60).forEach((ar, i) => {
      const el = document.createElement('div');
      el.className = 'nav-incmk' + (i === 0 ? ' corridor-first' : '');
      el.style.background = ar.topSeverity === 'critical' ? '#FF2E2E' : ar.topSeverity === 'high' ? '#FF7A29' : ar.topSeverity === 'moderate' ? '#E8B33C' : '#8FA8BF';
      el.textContent = ar.count > 1 ? ar.count : '!';
      el.title = ar.topTitle || 'Incident area';
      el.onclick = () => openIncidentCard(ar);
      const mk = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([ar.lon, ar.lat]).addTo(m);
      mk._navInc = true; navMarkers.push(mk);
    });
  }
  function openIncidentCard(ar) {
    openCard(cardHead(ar.topTitle || 'Incident area', 'Incident area · ' + (ar.corroboration || '') ) +
      '<div class="nc-body"><div class="nc-addr">' + (ar.count || 1) + ' event(s) · ' + (ar.sources || 1) + ' source(s) · ' +
      (ar.corroboration === 'corroborated' ? 'Corroborated' : 'Single-source — treat with care') +
      (ar.newestTime ? ' · newest ' + fmtAge(ar.newestTime) : '') + (ar.region ? ' · ' + esc(ar.region) : '') + '</div>' +
      '<div class="nc-note">From our event store, last 72 h. ' + (ar.geoApprox ? 'Location is approximate. ' : '') + 'Corroboration is automatic: 2+ independent sources, or one official source.</div>' +
      '<div class="nc-actions"><button type="button" class="nav-btn" onclick="window.CINav.closeCard()">Close</button></div></div>');
  }
  /* Sightline toggle state (SAFEST Slice 4): the response's sight
     summary says whether the area's pack can support the layer. Where
     it cannot (no pack / partial coverage / footprint gate), the
     toggle renders DISABLED WITH ITS REASON — the Spec D pattern, same
     as the other exposure toggles' honest states. Where it can, the
     toggle is live and the card carries the pack's data line. */
  function applySightToggleState(safest) {
    const box = $('nav-exposight'); if (!box) return;
    const why = $('nav-exposight-why');
    const sight = safest && safest.sight;
    if (sight && (sight.state === 'unavailable' || sight.state === 'no-data')) {
      box.disabled = true; box.checked = false;
      if (why) why.textContent = 'Unavailable here: ' + (sight.reason || 'no sightline data pack covers this area yet.');
    } else {
      box.disabled = false; box.checked = S.opts.expoSightline !== false;
      if (why && sight && sight.dataLine) why.textContent = sight.dataLine;
    }
  }

  /* SAFEST — the fourth route card (navexpo Slice 1). Renders from the
     response's `safest` summary: 'ok' = a winning route with the full
     hazard assessment + camera-exposure readout; the other states render
     their honest explanation instead of a badge (sparse data, no data,
     no materially less-exposed route). 'disabled' renders nothing —
     with the camera toggle off, SAFEST collapses to the SAFE pick. */
  function safestCardHtml() {
    const sum = (S.routeMeta || {}).safest;
    if (!sum || sum.state === 'disabled') return '';
    const ex = sum.explanation;
    if (sum.state === 'ok' && sum.routeIndex != null) {
      const r = S.routes[sum.routeIndex]; if (!r || !ex) return '';
      const expo = r.expo || {};
      const kinds = [];
      if (expo.seeingByKind) {
        if (expo.seeingByKind.alpr) kinds.push(expo.seeingByKind.alpr + ' ALPR');
        if (expo.seeingByKind['speed-camera']) kinds.push(expo.seeingByKind['speed-camera'] + ' speed camera' + (expo.seeingByKind['speed-camera'] === 1 ? '' : 's'));
        if (expo.seeingByKind.cctv) kinds.push(expo.seeingByKind.cctv + ' CCTV');
      }
      return '<div class="nav-routecard safest-card' + (sum.routeIndex === S.sel ? ' sel' : '') + '" data-safest="' + sum.routeIndex + '">' +
        '<div class="rc-top"><span class="rc-time">' + fmtDur(r.durationS) + '</span><span class="rc-dist">' + fmtDistDual(r.distanceKm) + '</span>' +
        '<span class="rc-eta">free-flow estimate<br>' + (r.safety ? r.safety.eventCount + (r.safety.eventCount === 1 ? ' event' : ' events') + ' near corridor (72 h)' : '') + '</span></div>' +
        '<div><span class="badge safest">SAFEST</span></div>' +
        '<div class="rc-expo"><b>' + esc(ex.headline) + '</b>' + (kinds.length ? ' <span class="rc-kinds">(' + esc(kinds.join(' · ')) + ')</span>' : '') +
        '<span class="rc-expo-text">' + esc(ex.text) + '</span>' +
        (ex.dataLine ? '<span class="disc">' + esc(ex.dataLine) + '</span>' : '') +
        (ex.listedDataLine ? '<span class="disc">' + esc(ex.listedDataLine) + '</span>' : '') +
        (ex.sightDataLine ? '<span class="disc">' + esc(ex.sightDataLine) + '</span>' : '') +
        '<span class="disc">' + esc(ex.disclaimer || '') + '</span></div>' +
        (sum.routeIndex === S.sel ? '' : '<div class="rc-actions"><button type="button" class="nav-btn" data-safest-btn="' + sum.routeIndex + '">Select</button></div>') +
        '</div>';
    }
    if (!ex) return '';
    return '<div class="nav-routecard safest-card nostate">' +
      '<div><span class="badge safest dim">SAFEST</span></div>' +
      '<div class="rc-expo"><b>' + esc(ex.headline) + '</b><span class="rc-expo-text">' + esc(ex.text) + '</span>' +
      (ex.dataLine ? '<span class="disc">' + esc(ex.dataLine) + '</span>' : '') +
      (ex.listedDataLine ? '<span class="disc">' + esc(ex.listedDataLine) + '</span>' : '') +
      (ex.sightDataLine ? '<span class="disc">' + esc(ex.sightDataLine) + '</span>' : '') +
      '<span class="disc">' + esc(ex.disclaimer || '') + '</span></div></div>';
  }
  function renderRoutes() {
    const box = $('nav-routes'); if (!box) return;
    const meta = S.routeMeta || {};
    let h = '';
    if (S.optimizeNote) h += '<div class="nav-note" style="color:var(--nav-accent);font-size:12.5px;margin-top:6px">' + esc(S.optimizeNote) + '</div>';
    h += S.routes.map((r, i) => {
      const badges = (r.badges || []).map(b =>
        '<span class="badge ' + (b === 'SAFER' ? 'safer' : b === 'SAFEST' ? 'safest' : b === 'FASTEST' ? 'fastest' : b === 'SHORTEST' ? 'shortest' : b === 'FEWEST INCIDENTS' ? 'fewest' : b === 'MOST PAVED' ? 'paved' : 'toll') + '">' + esc(b === 'SAFER' ? 'SAFE' : b) + '</span>').join('');
      const comp = r.composition;
      const wt = comp && (comp.wayType || comp.wayTypes);
      const compHtml = wt ? '<div class="rc-comp">Road mix: ' + Object.entries(wt).filter(([k, v]) => k !== 'coveragePct' && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + ' ' + Math.round(v) + '%').join(' · ') +
        ' (road class known for ' + Math.round(wt.coveragePct != null ? wt.coveragePct : (comp.coveragePct || 0)) + '% of the route)' +
        (comp.surface && comp.surface.coveragePct >= 25 ? '<br>Surface known for ' + Math.round(comp.surface.coveragePct) + '% — unpaved ≈ ' + Math.round(comp.surface.unpavedPct || 0) + '% of known.' : '<br>Surface: the routing provider carries no surface data — no split is shown rather than a fabricated one.') + '</div>' : '';
      const why = r.saferExplanation ? '<div class="rc-why">' + esc(r.saferExplanation.text) + '<span class="disc">' + esc(r.saferExplanation.disclaimer || '') + '</span></div>' : '';
      const wx = (r.weather || []).length ? '<div class="rc-comp">Weather on route: ' + r.weather.map(w => esc(w.label) + ' (' + fmtDist(w.alongKm) + ')').join(' · ') + ' — forecast, Open-Meteo.</div>' : '';
      return '<div class="nav-routecard' + (i === S.sel ? ' sel' : '') + '" data-route="' + i + '">' +
        '<div class="rc-top"><span class="rc-time">' + fmtDur(r.durationS) + '</span><span class="rc-dist">' + fmtDistDual(r.distanceKm) + '</span>' +
        '<span class="rc-eta">free-flow estimate<br>' + (r.safety ? r.safety.eventCount + (r.safety.eventCount === 1 ? ' event' : ' events') + ' near corridor (72 h)' : '') + '</span></div>' +
        '<div>' + badges + '</div>' + why + compHtml + wx +
        (i === S.sel ? '<div class="rc-actions">' +
          '<button type="button" class="nav-btn primary" data-start="' + i + '">▶ Start route</button>' +
          '<button type="button" class="nav-btn" data-saveplan="' + i + '">Save plan</button>' +
          '<button type="button" class="nav-btn" data-export="' + i + '">Export GPX</button>' +
          '<button type="button" class="nav-btn" data-mv="' + i + '">' + (S.showManeuvers ? 'Hide steps' : 'Turn-by-turn') + '</button>' +
          '</div>' : '<div class="rc-actions"><button type="button" class="nav-btn" data-route="' + i + '">Select</button></div>') +
        '</div>';
    }).join('');
    h += safestCardHtml();
    const sel = S.routes[S.sel];
    if (sel) {
      const items = (sel.strip && (sel.strip.callouts || sel.strip.items)) || [];
      if (items.length) h += '<div class="nav-group"><h4>WHAT\'S AHEAD</h4><div class="nav-strip">' + items.map((it, i) =>
        '<button type="button" class="chip ' + esc(it.type || '') + ' ' + esc(it.severity || '') + '" data-strip="' + i + '"><b>' + esc(it.label) + '</b><span>in ' + fmtDist(it.alongKm) + (it.ageMin != null ? ' · ' + it.ageMin + ' min old' : '') + (it.sources ? ' · ' + it.sources + ' src' : '') + '</span></button>').join('') + '</div></div>';
      if (S.showManeuvers) h += '<div class="nav-maneuvers">' + maneuverRows(sel, -1) + '</div>';
    }
    box.innerHTML = h;
    box.querySelectorAll('[data-route]').forEach(el => el.onclick = e => { if (e.target.closest('button') && e.target.dataset.route == null) return; selectRoute(+el.dataset.route); });
    box.querySelectorAll('[data-safest]').forEach(el => el.onclick = () => selectRoute(+el.dataset.safest));
    box.querySelectorAll('[data-start]').forEach(b => b.onclick = e => { e.stopPropagation(); startRoute(+b.dataset.start); });
    box.querySelectorAll('[data-saveplan]').forEach(b => b.onclick = e => { e.stopPropagation(); savePlan(+b.dataset.saveplan); });
    box.querySelectorAll('[data-export]').forEach(b => b.onclick = e => { e.stopPropagation(); exportRoute(+b.dataset.export); });
    box.querySelectorAll('[data-mv]').forEach(b => b.onclick = e => { e.stopPropagation(); S.showManeuvers = !S.showManeuvers; renderRoutes(); });
    box.querySelectorAll('[data-strip]').forEach(b => b.onclick = () => {
      const it = ((sel.strip && (sel.strip.callouts || sel.strip.items)) || [])[+b.dataset.strip];
      if (!it) return;
      if (it.lat != null && map()) jumpFly({ center: [it.lon, it.lat], zoom: Math.max(map().getZoom(), 10), essential: true });
      openCard(cardHead(it.label, it.type + (it.severity ? ' · ' + it.severity : '')) +
        '<div class="nc-body"><div class="nc-addr">' + fmtDist(it.alongKm) + ' along the selected route' + (it.detail ? ' · ' + esc(it.detail) : '') + '</div>' +
        '<div class="nc-note">' + (it.corroboration ? 'Corroboration: ' + esc(it.corroboration) + '. ' : '') + (it.ageMin != null ? 'Reported ~' + it.ageMin + ' min ago. ' : '') + 'Positions and ages are as our sources reported them.</div></div>');
    });
  }
  function maneuverRows(r, nextIdx) {
    return (r.maneuvers || []).map((mv, i) =>
      '<div class="mv-row' + (nextIdx >= 0 && i < nextIdx ? ' done' : '') + (i === nextIdx ? ' next' : '') + '">' +
      '<span class="mv-ic">' + mvIcon(mv) + '</span><span>' + esc(mv.instruction) +
      (mv.incidentNote ? '<span class="mv-note">' + esc(mv.incidentNote) + '</span>' : '') +
      '</span><span class="mv-d">' + fmtDist(mv.distanceKm) + '</span></div>').join('');
  }
  function mvIcon(mv) {
    const t = (mv.type || '') + ' ' + (mv.modifier || '');
    if (/roundabout|rotary/.test(t)) return '↻';
    if (/left/.test(t)) return '↰'; if (/right/.test(t)) return '↱';
    if (/uturn/.test(t)) return '↩'; if (/arrive/.test(t)) return '⚑';
    if (/depart/.test(t)) return '▲'; if (/merge/.test(t)) return '⤴';
    return '↑';
  }
  function selectRoute(i) {
    S.sel = i;
    if (S.tab === 'directions') renderRoutes();
    drawRoutes();
    /* WATCH JOURNAL (Debrief C): choosing a different route redraws the
       plan — the mock's "your Route B redrawn" entry. */
    const r = S.routes[i];
    if (window.CIWatch && r) CIWatch.log('route', {
      title: 'Route ' + 'ABCDEFGH'[i] + ' selected — plan redrawn',
      source: 'NAV', note: 'ROUTE REDRAWN',
      geometry: r.geometry ? { type: 'LineString', coordinates: r.geometry } : null,
    });
  }
  async function exportRoute(i) {
    const r = S.routes[i]; if (!r) return;
    try {
      const resp = await fetch('/api/nav/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'gpx', route: r, stops: S.stops }) });
      const text = await resp.text();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' }));
      a.download = 'crucix-route.gpx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {}
  }

  /* ---------------- grid converter (NAV-RESTORE item 7, 2027-01-01) -------
     The Grid Converter MOVED here from Tools (the operator: it belongs with the
     map visible). Function is unchanged: this mounts the SAME pane
     (window.CIToolsGrid, public/tools-grid.js) on the SAME core
     (window.CIGrid, src/tools/grid-core.js) — same detect/convert/leg
     math, nothing re-implemented. Plain-language framing added around
     it: what to type, what you get. SHOW ON MAP flies the board (still
     visible beside the panel) and drops a pin, panel stays open. */
  function renderGrid() {
    $('nav-body').innerHTML =
      '<p class="nav-grid-intro"><b>Type a point in any format you have it</b> — decimal coordinates ' +
      '(40.7128, -74.0060), degrees/minutes/seconds, an MGRS grid reference, a Maidenhead radio locator, ' +
      'or a Plus Code. <b>You get that same point back in every format</b>, and when you enter two points, ' +
      'the distance and bearing between them. <span class="dim">Conversions run on this device. ' +
      'SHOW ON MAP flies the map beside this panel to the point and drops a pin.</span></p>' +
      '<div id="nav-grid-host"></div>';
    const host = $('nav-grid-host');
    if (window.CIToolsGrid && window.CIGrid) {
      window.CIToolsGrid.pane(host, {
        showOnMap: (pt) => {
          try { if (window.BoardPins && BoardPins.addAt) BoardPins.addAt(pt.lat, pt.lon, { name: pt.label }); } catch (e) {}
          if (map()) jumpFly({ center: [pt.lon, pt.lat], zoom: Math.max(map().getZoom(), 13), essential: true });
        },
      });
      /* Plain labels (item N-10): rename the pane's jargon caps in place. */
      host.querySelectorAll('.tzg-cap').forEach(c => {
        const t = c.textContent.trim();
        if (t === 'POINT A') c.textContent = 'FIRST POINT — TYPE ITS COORDINATES OR GRID REFERENCE';
        else if (t === 'POINT B') c.textContent = 'SECOND POINT — THE PLACE YOU WANT TO COMPARE IT WITH';
        else if (t === 'A → B') c.textContent = 'BETWEEN THE TWO POINTS';
        else if (t === 'BOTH POINTS · EVERY SYSTEM') c.textContent = 'YOUR POINTS, IN EVERY FORMAT';
      });
      const note = host.querySelector('.tools-note');
      if (note) note.innerHTML = 'Each box reads what you type <b>on its own</b> — the two points can be in different formats. The label beside a box names the format it detected.';
    } else {
      host.innerHTML = '<div class="nav-empty">The converter core (tools-grid-core.js) did not load — conversions are unavailable rather than faked.</div>';
    }
  }

  /* ---------------- plans -------------------------------------------------- */
  async function loadPlans() {
    try { const j = await fetch('/api/nav/plans').then(r => r.json()); S.plans = j.plans || []; } catch (e) { S.plans = []; }
    const badge = $('nav-plan-badge');
    const alerts = Object.values(S.planAlerts).reduce((n, arr) => n + arr.length, 0);
    if (badge) badge.textContent = alerts ? ' ●' + alerts : '';
    if (S.tab === 'plans') renderPlans();
  }
  async function savePlan(routeIdx) {
    const r = S.routes[routeIdx]; if (!r) return;
    const name = (S.stops[S.stops.length - 1] && S.stops[S.stops.length - 1].name) || 'Route';
    try {
      const j = await fetch('/api/nav/plans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'To ' + name, stops: S.stops, routeIdx, geometry: downsample(r.geometry, 500), threshold: 'high', durationS: r.durationS, distanceKm: r.distanceKm }),
      }).then(x => x.json());
      if (j && j.plan) { S.plans.unshift(j.plan); openPanel('plans'); }
    } catch (e) {}
  }
  function downsample(coords, max) {
    if (!coords || coords.length <= max) return coords;
    const step = coords.length / max, out = [];
    for (let i = 0; i < max; i++) out.push(coords[Math.floor(i * step)]);
    out.push(coords[coords.length - 1]);
    return out;
  }
  function renderPlans() {
    const box = $('nav-body'); if (!box) return;
    box.innerHTML = '<div class="nav-note" style="font-size:12.5px;color:var(--nav-dim)">Saved plans are watched: when a new or escalated high-severity event lands in a plan\'s corridor, a notice appears here and in the route HUD. Watching continues after a route ends, until you remove the plan.</div>' +
      (S.plans.length ? S.plans.map(pl => {
        const alerts = S.planAlerts[pl.id] || [];
        return '<div class="nav-plan"><div class="pl-name">' + esc(pl.name) + '</div>' +
          '<div class="pl-meta">' + (pl.distanceKm ? fmtDistDual(pl.distanceKm) + ' · ' : '') + (pl.durationS ? fmtDur(pl.durationS) + ' · ' : '') + 'watching: ' + esc(pl.threshold || 'high') + '+</div>' +
          alerts.map(al => '<div class="pl-alert">New incident on this route — ' + esc(al.title || '') + ' (' + fmtAge(al.time) + ', ' + (al.sources || 1) + ' src)<br><button type="button" class="nav-btn" data-alt="' + pl.id + '">See alternate</button> <button type="button" class="nav-btn" data-dismiss="' + pl.id + '">Dismiss</button></div>').join('') +
          '<div class="nc-actions"><button type="button" class="nav-btn" data-loadplan="' + pl.id + '">Load route</button>' +
          '<button type="button" class="nav-btn" data-exportplan="' + pl.id + '">Export GPX</button>' +
          '<button type="button" class="nav-btn danger" data-removeplan="' + pl.id + '">Remove</button></div></div>';
      }).join('') : '<div class="nav-empty">No saved plans yet. Build a route and choose “Save plan”.</div>');
    box.querySelectorAll('[data-removeplan]').forEach(b => b.onclick = async () => {
      await fetch('/api/nav/plans/' + encodeURIComponent(b.dataset.removeplan) + '/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
      delete S.planAlerts[b.dataset.removeplan]; loadPlans();
    });
    box.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = () => { S.planAlerts[b.dataset.dismiss] = []; renderPlans(); });
    box.querySelectorAll('[data-loadplan]').forEach(b => b.onclick = () => {
      const pl = S.plans.find(x => x.id === b.dataset.loadplan); if (!pl) return;
      S.stops = (pl.stops || []).map(s => ({ ...s })); openPanel('directions'); computeRoutes();
    });
    box.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => {
      const pl = S.plans.find(x => x.id === b.dataset.alt); if (!pl) return;
      S.stops = (pl.stops || []).map(s => ({ ...s })); openPanel('directions'); computeRoutes();
    });
    box.querySelectorAll('[data-exportplan]').forEach(b => b.onclick = async () => {
      const pl = S.plans.find(x => x.id === b.dataset.exportplan); if (!pl || !pl.geometry) return;
      const r = { geometry: pl.geometry, durationS: pl.durationS, distanceKm: pl.distanceKm, maneuvers: [] };
      const resp = await fetch('/api/nav/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'gpx', route: r, stops: pl.stops }) }).catch(() => null);
      if (!resp) return;
      const text = await resp.text();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' }));
      a.download = 'crucix-plan.gpx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  }
  async function pollWatch() {
    for (const pl of S.plans) {
      try {
        /* seen-state lives server-side on the plan (persisted via config
           mutate); the client sends nothing so the server's record rules */
        const j = await fetch('/api/nav/plans/' + encodeURIComponent(pl.id) + '/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.json());
        if (j && j.alerts && j.alerts.length) {
          S.planAlerts[pl.id] = [...(S.planAlerts[pl.id] || []), ...j.alerts];
          if (S.active && S.active.planId === pl.id) hudWatchAlert(j.alerts[0]);
          loadPlansBadgeOnly();
          if (S.tab === 'plans') renderPlans();
        }
      } catch (e) { /* watch is best-effort per sweep */ }
    }
  }
  function loadPlansBadgeOnly() {
    const badge = $('nav-plan-badge');
    const alerts = Object.values(S.planAlerts).reduce((n, arr) => n + arr.length, 0);
    if (badge) badge.textContent = alerts ? ' ●' + alerts : '';
  }

  /* ---------------- street-level detail mode -------------------------------
     Progressive detail by zoom band, applied at runtime over the shipped
     Protomaps style (no style-file edits): buildings gain an outline,
     address numbers arrive a band earlier, POI symbols step up. TRUE DATA
     CEILINGS (verified from the PMTiles headers, stated in the build
     report): florida.pmtiles carries native geometry to z14, the world
     tileset only to z6 — past those, MapLibre overzooms the vector data
     (lines/labels stay vector-crisp; no new detail appears). */
  let streetApplied = false;
  function applyStreetMode(on) {
    const m = map(); if (!m || on === streetApplied) return;
    try {
      // Style-readiness gate: if the basemap style has not loaded its
      // buildings layer yet, do NOT latch streetApplied — leaving it
      // unlatched is what makes the "retried on next zoomend" contract
      // below true instead of aspirational (a latched-but-layerless
      // state would strand the outline + 3D layers for the session).
      if (on && !m.getLayer('buildings')) return;
      if (on) {
        if (!m.getLayer('nav-bldg-outline') && m.getLayer('buildings')) {
          m.addLayer({ id: 'nav-bldg-outline', type: 'line', source: 'basemap', 'source-layer': 'buildings', minzoom: 15,
            paint: { 'line-color': 'rgba(160,200,230,0.55)', 'line-width': 0.7 } }, 'address_label');
        }
        if (m.getLayer('nav-bldg-outline')) m.setLayoutProperty('nav-bldg-outline', 'visibility', 'visible');
        /* M1 (SAFEST Slice 4, options doc §3.1): 3D building massing from
           the height attribute the shipped tiles ALREADY carry (Protomaps
           profile: OSM height, else levels x3 + 2). DISPLAY ONLY — it
           extrudes strictly where a height attribute exists (no default
           height, which would fabricate a city) and it carries NO label
           or legend: it must never imply sightline/analytical coverage.
           The sightline layer's claims live on the SAFEST card, sourced
           from its data packs, not from this style layer. */
        if (!m.getLayer('nav-bldg-3d') && m.getLayer('buildings')) {
          m.addLayer({ id: 'nav-bldg-3d', type: 'fill-extrusion', source: 'basemap', 'source-layer': 'buildings', minzoom: 15,
            filter: ['>', ['coalesce', ['get', 'height'], 0], 0],
            paint: {
              'fill-extrusion-color': 'rgba(140,180,215,0.55)',
              'fill-extrusion-height': ['coalesce', ['get', 'height'], 0],
              'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
              'fill-extrusion-opacity': 0.55,
            } }, 'address_label');
        }
        if (m.getLayer('nav-bldg-3d')) m.setLayoutProperty('nav-bldg-3d', 'visibility', 'visible');
        if (m.getLayer('buildings')) m.setPaintProperty('buildings', 'fill-opacity', 0.82);
        if (m.getLayer('address_label')) m.setLayerZoomRange('address_label', 17, 24);
        streetApplied = true;
      } else {
        if (m.getLayer('nav-bldg-outline')) m.setLayoutProperty('nav-bldg-outline', 'visibility', 'none');
        if (m.getLayer('nav-bldg-3d')) m.setLayoutProperty('nav-bldg-3d', 'visibility', 'none');
        if (m.getLayer('buildings')) m.setPaintProperty('buildings', 'fill-opacity', 0.5);
        if (m.getLayer('address_label')) m.setLayerZoomRange('address_label', 18, 24);
        streetApplied = false;
      }
    } catch (e) { /* style not ready — retried on next zoomend */ }
  }

  /* ---------------- density inversion (in-route, street zoom) --------------
     In-route at street zoom the board's layers ALL turn on: at that scale
     the visible count is naturally small and everything visible is
     relevant. The wide-zoom governor in board.js is untouched and still
     governs wide views. Implemented through the layer panel's own
     checkboxes (their handlers do the work); the pre-route state is
     snapshotted and restored on End. */
  function layerBoxes() {
    return [...document.querySelectorAll('.map-layers input[type="checkbox"][data-key], .map-layers input[type="checkbox"][data-advkey]')];
  }
  function applyDensityInversion() {
    if (S.densityApplied) return;
    const boxes = layerBoxes(); if (!boxes.length) return;
    if (!S.layersSnapshot) S.layersSnapshot = boxes.map(b => ({ key: b.dataset.key || ('adv:' + b.dataset.advkey), checked: b.checked }));
    let clicked = 0;
    for (const b of boxes) if (!b.checked) { b.click(); clicked++; }
    S.densityApplied = true;
    S._densityClicked = clicked;
  }
  function restoreLayers() {
    if (!S.layersSnapshot) return;
    const snap = new Map(S.layersSnapshot.map(s => [s.key, s.checked]));
    for (const b of layerBoxes()) {
      const key = b.dataset.key || ('adv:' + b.dataset.advkey);
      if (snap.has(key) && b.checked !== snap.get(key)) b.click();
    }
    S.layersSnapshot = null; S.densityApplied = false;
  }

  /* ---------------- in-route state ------------------------------------------
     A STATE, not a screen: the dashboard stays alive; guidance lives in
     the compact HUD; exploring fades the HUD back (alerts never fade);
     the recenter control glides back to follow framing. */
  let recenterCtl = null;
  function ensureRecenter() {
    const m = map(); if (!m || recenterCtl) return;
    const el = document.createElement('button');
    el.className = 'nav-recenter'; el.innerHTML = '◎'; el.title = 'Return to route'; el.hidden = true;
    el.onclick = recenterToRoute;
    recenterCtl = { onAdd: () => el, onRemove: () => el.remove(), _el: el };
    try { m.addControl(recenterCtl, 'bottom-right'); } catch (e) {}
  }
  function recenterToRoute() {
    const m = map(), A = S.active; if (!m || !A) return;
    const target = S.pos ? [S.pos.lon, S.pos.lat] : ptAtKm(A.route.geometry, A.alongKm);
    m.flyTo({ center: target, zoom: Math.max(m.getZoom(), 15), essential: true, duration: 1400 });
  }
  async function startRoute(idx) {
    const r = S.routes[idx]; if (!r) return;
    S.sel = idx; drawRoutes();
    /* FIX-4 (2027-01-02): the HUD comes up FIRST, synchronously. The
       save-as-plan POST below is best-effort bookkeeping, but it used to
       be awaited BEFORE S.active was set and the HUD unhidden — on the
       loaded production server that POST takes seconds (measured
       2.8 s; the fetch has no timeout, so a hung POST stranded the HUD
       indefinitely), and Start read as dead on every real route even
       though the route itself was fine. Guidance feedback must never
       wait on a network round-trip that has nothing to do with it. */
    S.active = {
      route: r, planId: null, startedAt: Date.now(), alongKm: 0, maneuverIdx: 0,
      mode: 'manual', watchId: null, offStreak: 0, arrived: false,
      hazardsAhead: (r.strip && r.strip.items ? r.strip.items : []).filter(it => it.type === 'incident'),
    };
    $('nav-hud').hidden = false;
    ensureRecenter(); if (recenterCtl) recenterCtl._el.hidden = false;
    /* follow framing: glide to the start at street zoom */
    const m = map();
    if (m && r.geometry && r.geometry.length) jumpFly({ center: r.geometry[0], zoom: 15, essential: true, duration: 1600 });
    if (m && m.getZoom() >= 13) applyDensityInversion();
    applyStreetMode(true);
    renderHud();
    /* position: only with the operator's standing permission */
    if (localStorage.getItem('ci.nav.position') === 'on') startPositionWatch();
    /* the active route becomes a saved, watched plan — in the
       background; when the save lands, backfill the plan id onto the
       still-active route so watch alerts attach to it as before */
    try {
      const j = await fetch('/api/nav/plans', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'To ' + ((S.stops[S.stops.length - 1] || {}).name || 'destination'), stops: S.stops, routeIdx: idx, geometry: downsample(r.geometry, 500), threshold: 'high', durationS: r.durationS, distanceKm: r.distanceKm }) }).then(x => x.json());
      if (j && j.plan) {
        S.plans.unshift(j.plan);
        if (S.active && S.active.route === r) S.active.planId = j.plan.id;
      }
    } catch (e) {}
  }
  function endRoute() {
    const A = S.active; if (!A) return;
    stopPositionWatch();
    S.active = null;
    $('nav-hud').hidden = true;
    if (recenterCtl) recenterCtl._el.hidden = true;
    restoreLayers(); applyStreetMode(false);
    clearPosMarker();
    /* the plan persists in Plans with its watch armed — stated in the UI */
  }
  function startPositionWatch() {
    const A = S.active; if (!A || A.watchId != null || !navigator.geolocation) return;
    A.mode = 'gps-pending';
    A.watchId = navigator.geolocation.watchPosition(
      pos => acceptFix({ lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy }),
      () => { const a = S.active; if (a && a.mode === 'gps-pending') { a.mode = 'manual'; renderHud(); } },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
    renderHud();
  }
  function stopPositionWatch() {
    const A = S.active;
    if (A && A.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(A.watchId);
    if (A) A.watchId = null;
  }
  let posMarker = null, posCircle = null;
  function drawPosMarker() {
    const m = map(); if (!m || !S.pos) return;
    const el = posMarker ? posMarker.getElement() : document.createElement('div');
    el.className = 'nav-posmk' + (S.pos.acc > 100 ? ' approx' : '');
    if (!posMarker) { posMarker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([S.pos.lon, S.pos.lat]).addTo(m); }
    else posMarker.setLngLat([S.pos.lon, S.pos.lat]);
    /* accuracy circle as a generated polygon — never a confident dot from
       a sloppy fix: radius = the fix's own accuracy in meters */
    const pts = [], R = 6371000, d = S.pos.acc / R, la = S.pos.lat * Math.PI / 180, lo = S.pos.lon * Math.PI / 180;
    for (let i = 0; i <= 48; i++) {
      const br = i / 48 * 2 * Math.PI;
      const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
      const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
      pts.push([lo2 * 180 / Math.PI, la2 * 180 / Math.PI]);
    }
    const data = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] } };
    try {
      if (!m.getSource('nav-pos')) { m.addSource('nav-pos', { type: 'geojson', data }); m.addLayer({ id: 'nav-pos-fill', type: 'fill', source: 'nav-pos', paint: { 'fill-color': '#4FA8D8', 'fill-opacity': 0.13 } }); m.addLayer({ id: 'nav-pos-line', type: 'line', source: 'nav-pos', paint: { 'line-color': '#4FA8D8', 'line-opacity': 0.5, 'line-width': 1 } }); }
      else m.getSource('nav-pos').setData(data);
    } catch (e) {}
  }
  function clearPosMarker() {
    if (posMarker) { try { posMarker.remove(); } catch (e) {} posMarker = null; }
    const m = map();
    if (m) { try { if (m.getLayer('nav-pos-fill')) m.removeLayer('nav-pos-fill'); if (m.getLayer('nav-pos-line')) m.removeLayer('nav-pos-line'); if (m.getSource('nav-pos')) m.removeSource('nav-pos'); } catch (e) {} }
    S.pos = null;
  }
  function acceptFix(fix) {
    const A = S.active; if (!A) { S.pos = fix; drawPosMarker(); return; }
    S.pos = fix;
    if (A.mode !== 'gps') { A.mode = 'gps'; }
    drawPosMarker();
    const pr = projectAlong(A.route.geometry, fix.lat, fix.lon);
    A.lastDistKm = pr.distKm;
    if (pr.distKm > 0.15) { A.offStreak++; } else A.offStreak = 0;
    A.offRoute = A.offStreak >= 2;
    if (!A.offRoute) A.alongKm = Math.max(A.alongKm, pr.alongKm - 0.02);
    advanceManeuvers();
    renderHud();
    evalHudFade();
  }
  function maneuverAlong(r, i) {
    const mv = (r.maneuvers || [])[i]; if (!mv || !mv.location) return null;
    return projectAlong(r.geometry, mv.location[1], mv.location[0]).alongKm;
  }
  function advanceManeuvers() {
    const A = S.active; if (!A) return;
    const mvs = A.route.maneuvers || [];
    while (A.maneuverIdx < mvs.length) {
      const al = maneuverAlong(A.route, A.maneuverIdx);
      if (al == null || A.alongKm >= al - 0.03) A.maneuverIdx++;
      else break;
    }
    if (A.alongKm >= (A.route.distanceKm || 0) - 0.05 && !A.arrived) { A.arrived = true; }
  }
  function manualAdvance() {
    const A = S.active; if (!A) return;
    const al = maneuverAlong(A.route, A.maneuverIdx);
    if (al != null) A.alongKm = Math.max(A.alongKm, al);
    A.maneuverIdx = Math.min(A.maneuverIdx + 1, (A.route.maneuvers || []).length);
    if (A.alongKm >= (A.route.distanceKm || 0) - 0.05) A.arrived = true;
    renderHud();
  }
  async function rerouteFromPosition() {
    const A = S.active; if (!A || !S.pos) return;
    const remaining = S.stops.slice(A.stopIdx || 0);
    const stops = [{ name: 'My position', lat: S.pos.lat, lon: S.pos.lon }, ...S.stops.slice(1)];
    S.stops = stops;
    await computeRoutes();
    if (S.routes.length) {
      const keepPlan = A.planId;
      S.active = { ...A, route: S.routes[S.sel], alongKm: 0, maneuverIdx: 0, offStreak: 0, offRoute: false, planId: keepPlan, reroutedAt: Date.now() };
      drawRoutes(); renderHud();
    }
  }
  function hudWatchAlert(alert) {
    const A = S.active; if (!A) return;
    A.watchAlert = alert; renderHud();
  }
  function evalHudFade() {
    const m = map(), A = S.active, hud = $('nav-hud');
    if (!m || !A || !hud) return;
    const c = m.getCenter();
    const pr = projectAlong(A.route.geometry, c.lat, c.lng);
    const exploring = pr.distKm > 1.5 || m.getZoom() < 11;
    hud.classList.toggle('faded', exploring);
    if (recenterCtl) recenterCtl._el.classList.toggle('following', !exploring);
    A.exploring = exploring;
  }
  function renderHud() {
    const A = S.active, hud = $('nav-hud'); if (!A || !hud) return;
    const r = A.route, mvs = r.maneuvers || [];
    const next = mvs[A.maneuverIdx];
    const nextAlong = next ? maneuverAlong(r, A.maneuverIdx) : null;
    const toNext = nextAlong != null ? Math.max(0, nextAlong - A.alongKm) : null;
    const remainKm = Math.max(0, (r.distanceKm || 0) - A.alongKm);
    const remainS = (r.durationS || 0) * (r.distanceKm ? remainKm / r.distanceKm : 0);
    const hazards = A.hazardsAhead.filter(hz => hz.alongKm == null || hz.alongKm >= A.alongKm - 0.2);
    const pct = r.distanceKm ? clamp(A.alongKm / r.distanceKm * 100, 0, 100) : 0;
    hud.innerHTML =
      '<div class="hud-next"><span class="hud-ic">' + (A.arrived ? '⚑' : next ? mvIcon(next) : '◎') + '</span>' +
      '<span class="hud-inst">' + (A.arrived ? 'You have arrived' : next ? esc(next.instruction) : 'Route active') + '</span>' +
      (toNext != null && !A.arrived ? '<span class="hud-ind">in ' + fmtDist(toNext) + '</span>' : '') + '</div>' +
      '<div class="hud-meta"><span>' + fmtDist(remainKm) + ' left</span><span>≈ ' + fmtDur(remainS) + ' (free-flow)</span>' +
      (hazards.length ? '<span style="color:var(--nav-warn)">⚠ ' + hazards.length + ' incident area' + (hazards.length > 1 ? 's' : '') + ' ahead</span>' : '') +
      '<span class="hud-mode ' + (A.mode === 'gps' ? 'gps' : '') + '">' + (A.mode === 'gps' ? 'GPS · ±' + Math.round(S.pos ? S.pos.acc : 0) + ' m' + (S.pos && S.pos.acc > 100 ? ' · approximate' : '') : A.mode === 'gps-pending' ? 'GPS · waiting for a fix…' : 'MANUAL PROGRESS — no position; advance by hand') + '</span></div>' +
      '<div class="hud-bar"><i style="width:' + pct + '%"></i></div>' +
      (A.watchAlert ? '<div class="hud-alert">New incident on your route — ' + esc(A.watchAlert.title || '') + ' (' + fmtAge(A.watchAlert.time) + '). <button type="button" class="nav-btn" id="hud-alt">See alternate</button> <button type="button" class="nav-btn" id="hud-alert-x">Dismiss</button></div>' : '') +
      (A.offRoute ? '<div class="hud-alert">You appear to be off this route. <button type="button" class="nav-btn" id="hud-reroute">Re-route from here</button> <button type="button" class="nav-btn" id="hud-off-x">Stay</button></div>' : '') +
      '<div class="hud-row">' +
      (A.mode !== 'gps' ? '<button type="button" class="nav-btn" id="hud-advance">Advance ▸</button><button type="button" class="nav-btn" id="hud-usegps">Use my location</button>' : '') +
      '<button type="button" class="nav-btn" id="hud-steps">Steps</button>' +
      '<button type="button" class="nav-btn" id="hud-gpx">GPX</button>' +
      '<button type="button" class="nav-btn danger" id="hud-end">End route</button></div>' +
      '<div id="hud-steps-box"></div>';
    const adv = $('hud-advance'); if (adv) adv.onclick = manualAdvance;
    const ug = $('hud-usegps'); if (ug) ug.onclick = () => { localStorage.setItem('ci.nav.position', 'on'); startPositionWatch(); };
    $('hud-end').onclick = endRoute;
    $('hud-gpx').onclick = () => exportRoute(S.sel);
    $('hud-steps').onclick = () => {
      const box = $('hud-steps-box');
      box.innerHTML = box.innerHTML ? '' : '<div class="nav-maneuvers" style="max-height:30vh;overflow-y:auto">' + maneuverRows(r, A.maneuverIdx) + '</div>';
    };
    const alt = $('hud-alt'); if (alt) alt.onclick = async () => { A.watchAlert = null; await computeRoutes(); if (S.routes.length > 1) { const safer = S.routes.findIndex(x => hasBadge(x, 'SAFER')); selectRoute(safer >= 0 ? safer : 0); } renderHud(); };
    const ax = $('hud-alert-x'); if (ax) ax.onclick = () => { A.watchAlert = null; renderHud(); };
    const rr = $('hud-reroute'); if (rr) rr.onclick = rerouteFromPosition;
    const ox = $('hud-off-x'); if (ox) ox.onclick = () => { A.offRoute = false; A.offStreak = 0; renderHud(); };
  }

  /* ---------------- boot + handoffs ---------------------------------------- */
  function wireMapEvents() {
    const m = map(); if (!m || m._navWired) return;
    m._navWired = true;
    m.on('moveend', evalHudFade);
    m.on('zoomend', () => {
      evalHudFade();
      if (S.active) {
        if (m.getZoom() >= 13) applyDensityInversion();
        applyStreetMode(m.getZoom() >= 15);
      }
    });
  }
  function boot() {
    if (!map()) { setTimeout(boot, 350); return; }
    buildDom(); wireMapEvents();
    setTab('search');
    loadPlans();
    setInterval(pollWatch, 90000);
    /* globe -> board continuity: a place handed off from the home surface */
    const navto = params.get('navto');
    if (navto) {
      const [lat, lon] = navto.split(',').map(Number);
      if (!isNaN(lat) && !isNaN(lon)) {
        const pl = { name: params.get('name') || 'Place', lat, lon, category: params.get('cat') || '', addressLine: params.get('addr') || '', source: 'handoff' };
        setTimeout(() => openPlace(pl), 700);
      }
    }
    /* Globe button REMOVED from Navigate (finding 28, the operator — unconditional).
       It ran location.href='/' and ejected demo visitors to the homepage. */
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  /* QA / agent surface — also how the test harness drives in-route
     fixtures (simulated position feed) on a desktop with no GPS. */
  window.CINav = {
    state: S,
    openPanel, setTab, openPlace, closeCard, setDestination,
    setStops(stops) { S.stops = stops; },
    computeRoutes, selectRoute, startRoute, endRoute,
    injectFix: fix => acceptFix(fix),
    injectWatchAlert: hudWatchAlert,
    advance: manualAdvance,
    hudState() { const h = $('nav-hud'); return { hidden: h.hidden, faded: h.classList.contains('faded'), active: !!S.active, mode: S.active && S.active.mode, alongKm: S.active && S.active.alongKm, maneuverIdx: S.active && S.active.maneuverIdx, exploring: S.active && S.active.exploring, densityApplied: S.densityApplied }; },
    streetMode: () => streetApplied,
  };
})();
