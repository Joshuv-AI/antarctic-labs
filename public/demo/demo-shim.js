/* DEMO MODE — Antarctic Labs public web demo.
 *
 * This file is injected ONLY into the demo copies of the app pages
 * (index/board/terminal.html under /demo/). The app code itself is not
 * forked or modified: this shim runs first and retargets the platform
 * primitives the app uses.
 *
 * Semantics (the demo contract):
 *  - PULLS FRESH, SAVES NOTHING. Reads are served from the published
 *    snapshot files under demo/api + demo/data (refreshed from the live
 *    system by scripts/refresh-demo-snapshot.mjs) plus the same direct
 *    third-party fetches the app itself makes (RainViewer, Esri/USGS
 *    tiles, Binance WebSocket).
 *  - localStorage/sessionStorage are replaced with in-memory stores:
 *    preferences, pins, watchlists and paper state work during the
 *    visit and are gone on reload. Nothing is written to real storage.
 *  - Every non-GET /api/* call (pins, markups, control actions, paper
 *    orders, journal writes, strategy saves, backtest runs) resolves
 *    locally with the app's own error-envelope shape, labeled demo
 *    read-only. There is no server; no store can grow.
 */
(function () {
  'use strict';
  window.__CRUCIX_DEMO__ = true;
  var BASE = (function () {
    var s = document.currentScript;
    if (s && s.src) return s.src.replace(/demo-shim\.js.*$/, '');
    var p = location.pathname;
    return location.origin + p.slice(0, p.lastIndexOf('/') + 1);
  })();

  /* The REAL sessionStorage, captured before the in-memory replacement
     below: the shim keeps exactly one key of its own in it — the
     visitor's current board view ('ci-demo-view') — so the Terminal
     switch round-trip can restore the board the visitor left. Tab
     session only: it dies with the tab, holds no visitor data (a
     public board id + map center/zoom), and the app code never sees
     it (the app gets the in-memory store, per the demo contract). */
  var realSession = null;
  try { realSession = window.sessionStorage; } catch (e) { realSession = null; }

  /* Phone-width badge placement (2026-12-31): at desktop width the
     fixed top-center badge floats over the map; at phone width the
     rail panels are nearly full-screen and their headers sit at the
     top — the centered badge covered long panel titles ("LAYERS"
     rendered as "LAYE"). On narrow screens the badge (and the live
     stamp) move to the bottom, above the alert strip, where they
     overlay only scrollable panel content, never a title. */
  try {
    var badgeCss = document.createElement('style');
    badgeCss.textContent = '#demo-badge{ top:auto !important; bottom:14px; font-size:9px; white-space:nowrap; }' +
      '#demo-live-stamp{ top:auto !important; bottom:44px; }' /* fix pass I1 (finding 18): badge at the very bottom at ALL widths — it sat on the drone console tab row on desktop */;
    (document.head || document.documentElement).appendChild(badgeCss);
  } catch (e) {}

  /* ---------------- storage: memory only ---------------- */
  function MemStorage() { this.m = new Map(); }
  MemStorage.prototype.getItem = function (k) { k = String(k); return this.m.has(k) ? this.m.get(k) : null; };
  MemStorage.prototype.setItem = function (k, v) { this.m.set(String(k), String(v)); };
  MemStorage.prototype.removeItem = function (k) { this.m.delete(String(k)); };
  MemStorage.prototype.clear = function () { this.m.clear(); };
  MemStorage.prototype.key = function (i) { return Array.from(this.m.keys())[i] || null; };
  Object.defineProperty(MemStorage.prototype, 'length', { get: function () { return this.m.size; } });
  try {
    Object.defineProperty(window, 'localStorage', { value: new MemStorage(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: new MemStorage(), configurable: true });
  } catch (e) { /* if a browser refuses, the demo still runs; writes land in real storage only where the platform forces it */ }
  if (window.CESIUM_BASE_URL === undefined) window.CESIUM_BASE_URL = BASE + 'vendor/cesium/';

  /* ------------- public-edition owner-data strip -------------
   * The app ships with the owner's home board baked in as its default
   * (board.js / board-nav.js fall back to the home board id, debrief.js
   * renders a "HOME — <place>" option from the gazetteer, and the
   * gazetteer export carries the home as a 'local' place). The public
   * demo carries none of it: the board default is forced to a public
   * board here, the HOME gazetteer entry is filtered out of
   * places-lite.json, and the HOME option is removed from any dropdown
   * that renders it. The snapshot itself is scrubbed at capture time
   * (demo-scrub.mjs); these are demo-layer overrides as a second line
   * of defense. The app source is untouched. */
  var DEMO_DEFAULT_BOARD = 'new-york-25';
  try {
    if (/\/board\.html$/.test(location.pathname)) {
      var q0 = new URLSearchParams(location.search);
      if (!q0.get('id')) {
        q0.set('id', DEMO_DEFAULT_BOARD);
        history.replaceState(null, '', location.pathname + '?' + q0.toString() + location.hash);
      }
    }
  } catch (e) { /* non-fatal: board selector still lists public boards */ }
  function isHomePlace(p) {
    if (!p) return false;
    var aliases = (p.aliases || []).map(function (a) { return String(a).toLowerCase(); });
    return String(p.kind || '') === 'local' || aliases.indexOf('home') >= 0;
  }
  function stripHomeOptions() {
    try {
      document.querySelectorAll('option[value="home"]').forEach(function (o) { o.remove(); });
    } catch (e) {}
  }
  try {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        for (var j = 0; j < muts[i].addedNodes.length; j++) {
          var n = muts[i].addedNodes[j];
          if (n.nodeType === 1 && (n.tagName === 'SELECT' || n.tagName === 'OPTION' || (n.querySelector && n.querySelector('select,option')))) { stripHomeOptions(); return; }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  /* ---------------- helpers ---------------- */
  var realFetch = window.fetch.bind(window);
  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function textResponse(text, status) {
    return new Response(text, { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  var DEMO_WRITE_ERROR = { error: 'Public demo — read-only. The demo shows a recorded snapshot of the live system and saves nothing, so this change is disabled. It works in the desktop app.', demo: true };
  var DEMO_MISSING = { error: 'Not available in this demo snapshot.', demo: true };

  /* Snapshot/catalog files are stored gzip-compressed (the refresh script
     packs them); sniff the magic bytes so raw files also work. */
  function fetchText(url) {
    return realFetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var b = new Uint8Array(buf);
      if (b.length > 2 && b[0] === 0x1f && b[1] === 0x8b && window.DecompressionStream) {
        var stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Response(stream).text();
      }
      return new TextDecoder().decode(buf);
    });
  }
  function fetchJson(url) { return fetchText(url).then(function (t) { return JSON.parse(t); }); }

  var manifestP = null;
  function manifest() {
    if (!manifestP) {
      manifestP = realFetch(BASE + 'api/manifest.json').then(function (r) { return r.json(); }).then(function (m) {
        var canon = {};
        Object.keys(m.entries || {}).forEach(function (k) { canon[canonKey(k)] = m.entries[k]; });
        m.canon = canon;
        return m;
      }).catch(function () { return { entries: {}, canon: {} }; });
    }
    return manifestP;
  }
  function canonKey(pathAndQuery) {
    var i = pathAndQuery.indexOf('?');
    if (i < 0) return pathAndQuery;
    var p = pathAndQuery.slice(0, i);
    var q = new URLSearchParams(pathAndQuery.slice(i + 1));
    var pairs = Array.from(q.entries()).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : String(a[1]) < String(b[1]) ? -1 : 1; });
    var s = pairs.map(function (kv) { return kv[0] + '=' + kv[1]; }).join('&');
    return s ? p + '?' + s : p;
  }
  /* ---------------- source health: served verbatim (2026-12-31, S1) ----------------
     The 2026-12-30 curation filtered /api/health + /api/ingestion to
     ok-only sources and recomputed the counts over the kept set, so the
     demo's alert bar permanently read "ALL N SOURCES CURRENT" while the
     real system had stale and gated sources — false calm, and the exact
     "sources don't visibly work" complaint from the Dec 31 walkthrough.
     The demo now serves the captured health payload EXACTLY as recorded:
     real ok/stale/gated mix, real counts, real sweep time. The alert bar
     and Under the Hood then tell the same truth the desktop app tells. */
  function curateSourceSet(pathAndQuery, text) {
    return text;
  }
  /* Alert prefs (2026-12-31, S1): the captured /api/regions/alerts/prefs
     carries the owner's edition entitlement (tier pro via the owner
     edition) and his recorded alert deliveries. A public demo
     presents the free/public view: tier rewritten to free/demo and the
     owner's delivery history cleared. Preference VALUES (quiet hours
     etc.) are the shipped defaults and pass through unchanged. */
  function curatePrefs(pathAndQuery, text) {
    if (pathAndQuery.split('?')[0] !== '/api/regions/alerts/prefs') return text;
    try {
      var j = JSON.parse(text);
      if (!j || typeof j !== 'object') return text;
      j.tier = { tier: 'free', via: 'demo' };
      j.lastDeliveries = {};
      return JSON.stringify(j);
    } catch (e) { return text; }
  }
  /* Public board list (2026-12-31): the captured /api/boards carries
     the owner's own boards and internal QA boards — neither belongs in
     a public demo's board list, and the app falls back to boards[0]
     for any unknown id, so an unfiltered list could open a non-public
     board by default. The demo presents only the public boards, by
     ALLOWLIST (fail-closed: a board captured in the future ships only
     once it is added here AND in demo-scrub.mjs); order otherwise
     unchanged. */
  var PUBLIC_BOARD_IDS = ['rotterdam-100', 'new-york-25'];
  function curateBoards(pathAndQuery, text) {
    if (pathAndQuery.split('?')[0] !== '/api/boards') return text;
    try {
      var j = JSON.parse(text);
      if (!j || !Array.isArray(j.boards)) return text;
      j.boards = j.boards.filter(function (b) { return b && PUBLIC_BOARD_IDS.indexOf(String(b.id || '')) >= 0; });
      return JSON.stringify(j);
    } catch (e) { return text; }
  }
  /* Health + capabilities (2026-12-31, P1): the captured /api/health
     carries the owner's home preset (the homeDefault field) and the
     owner-edition marker, and /api/tools/capabilities carries the
     same edition marker. A public demo ships NO home preset — a fresh
     visitor has no home until they set one — and presents the public
     edition. Only those fields are touched: source states, counts and
     sweep times in the health payload serve exactly as recorded (the
     S1 verbatim rule above is about source truth, and it stands). The
     snapshot itself is scrubbed at capture time; this is the second
     line of defense if a raw capture is ever served. */
  function curateHealth(pathAndQuery, text) {
    var base = pathAndQuery.split('?')[0];
    if (base !== '/api/health' && base !== '/api/tools/capabilities') return text;
    try {
      var j = JSON.parse(text);
      if (!j || typeof j !== 'object') return text;
      if ('homeDefault' in j) delete j.homeDefault;
      if ('edition' in j) j.edition = 'public';
      return JSON.stringify(j);
    } catch (e) { return text; }
  }
  function present(pathAndQuery, text) {
    return curatePrefs(pathAndQuery, curateBoards(pathAndQuery, curateHealth(pathAndQuery, curateSourceSet(pathAndQuery, text))));
  }
  function recorded(pathAndQuery) {
    return manifest().then(function (m) {
      var e = m.canon[canonKey(pathAndQuery)];
      /* Panels are captured without a query string, but the panel
         loader appends ?win=<range> when a range chip is selected —
         serve the captured payload (its own win.applied flag tells
         the UI the truth) instead of 404ing the section. */
      if (!e && /^\/api\/panels\/[^/?]+$/.test(pathAndQuery.split('?')[0]) && pathAndQuery.indexOf('?') >= 0) {
        e = m.canon[canonKey(pathAndQuery.split('?')[0])];
      }
      /* Date-windowed Terminal reads (TT lane, 2027-01-01): the calendar
         view asks for windows anchored on the VISITOR's today
         (earnings/layer?from=..&to=.., journal/calendar?year=..&month=..),
         which can never equal the capture-day key on any later visit.
         Serve the captured payload for the path — it carries its own
         window and dates, so the UI renders the capture window's real
         data instead of a 404. */
      if (!e && pathAndQuery.indexOf('?') >= 0) {
        var dp = pathAndQuery.split('?')[0];
        if (dp === '/api/terminal/earnings/layer' || dp === '/api/terminal/journal/calendar') {
          var mk = Object.keys(m.entries || {}).filter(function (k) { return k.split('?')[0] === dp; }).sort()[0];
          if (mk) e = m.canon[canonKey(mk)];
        }
      }
      if (!e) return null;
      if (e.file) return fetchText(BASE + 'api/' + e.file).then(function (t) { return textResponse(present(pathAndQuery, t)); });
      return Promise.all(e.parts.map(function (p) { return fetchText(BASE + 'api/' + p); }))
        .then(function (chunks) { return textResponse(present(pathAndQuery, chunks.join(''))); });
    });
  }

  /* ---------------- media URL hygiene (Note 14) ----------------
     Camera/TV/radio streams load DIRECTLY from their sources in the
     demo — the fetch/XHR wrappers below pass every cross-origin request
     through untouched, and <img>/<video>/<audio> loads are never
     intercepted — so an HTTPS, embedding-friendly stream just plays.
     What the shim fixes at catalog-serve time is URL *shape*: a few
     catalog records carry schemeless or backslash-mangled URLs that a
     browser would resolve against the demo origin and kill. Those are
     normalized to explicit https:// here. http:// URLs are left exactly
     as published: the app itself labels them honestly in place
     ("BLOCKED — INSECURE STREAM (HTTP ON AN HTTPS PAGE)" in the TV and
     radio players; the camera card falls back to its snapshot with
     "FEED UNREACHABLE") — the shim never upgrades, proxies, or fakes a
     CAMERA stream. For broadcast (radio/TV) that doctrine is superseded
     by lane M2 (2027-01-01, ship S2): the app relays catalogued streams
     through the project's own stream relay (window.CI_STREAM_PROXY_BASE
     below — the hosted twin of production's /api/stream/* routes) when
     the source itself won't serve a playable HTTPS/CORS route. The
     relay only carries catalogued URLs, and health-dead streams are
     labeled, never faked; the shim itself still proxies nothing — the
     player chooses the relay route. */
  window.CI_STREAM_PROXY_BASE = 'https://streams.antarctic-labs.com';
  function mediaUrl(u) {
    if (typeof u !== 'string') return u;
    var s = u.trim();
    if (!s) return u;
    if (/^https?:\/\//i.test(s)) return s;
    if (s.indexOf('//') === 0) return 'https:' + s;
    var m = s.match(/^([a-z][a-z0-9+.-]*):[\\/]+(.+)$/i);
    if (m) return m[1].toLowerCase() + '://' + m[2].replace(/\\/g, '/');
    if (/^[\w.-]+\.[a-z]{2,}\//i.test(s)) return 'https://' + s;
    return u;
  }
  function fixMediaFields(rec, fields) {
    if (!rec) return rec;
    fields.forEach(function (f) { if (typeof rec[f] === 'string') rec[f] = mediaUrl(rec[f]); });
    return rec;
  }

  /* ---------------- catalogs (client-side replica of routes-read.js) ---------------- */
  var catCache = {};
  function catalog(file) {
    if (!catCache[file]) catCache[file] = fetchJson(BASE + 'data/' + file);
    return catCache[file];
  }
  function bboxFilter(items, q) {
    var b = q.get('bbox');
    if (!b) return items;
    var v = b.split(',').map(Number);
    if (v.length !== 4 || !v.every(isFinite)) return items;
    return items.filter(function (r) { return r.lon >= v[0] && r.lat >= v[1] && r.lon <= v[2] && r.lat <= v[3]; });
  }
  function page(items, q, defLimit, maxLimit) {
    var limit = Math.min(maxLimit, Math.max(1, Number(q.get('limit') || defLimit)));
    var off = Math.max(0, Number(q.get('offset') || 0));
    return { slice: items.slice(off, off + limit), returned: Math.min(limit, items.length - off), limit: limit, off: off };
  }
  function infraItems() {
    return catalog('infra--index.json').then(function (idx) {
      var names = Object.values(idx.sectors);
      return Promise.all(names.map(function (f) { return catalog(f); })).then(function (parts) {
        var items = [];
        parts.forEach(function (p) { items = items.concat(p.items || []); });
        return { idx: idx, items: items };
      });
    });
  }
  var CELL = 20;
  function sitesCatalog(name, whole) {
    if (whole) return catalog(name + '.json').then(function (c) { return { head: c, sites: c.sites || [] }; });
    return catalog(name + '--index.json').then(function (idx) { return { head: idx, index: idx }; });
  }
  function sitesItems(name, whole, q) {
    return sitesCatalog(name, whole).then(function (c) {
      if (whole) return { head: c.head, sites: c.sites };
      var b = (q.get('bbox') || '').split(',').map(Number);
      var files;
      if (b.length === 4 && b.every(isFinite)) {
        files = [];
        var x0 = Math.floor((b[0] + 180) / CELL), x1 = Math.floor((b[2] + 180) / CELL);
        var y0 = Math.floor((b[1] + 90) / CELL), y1 = Math.floor((b[3] + 90) / CELL);
        for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) {
          var f = c.index.cells[y + '_' + x];
          if (f) files.push(f);
        }
      } else {
        files = Object.values(c.index.cells);
      }
      return Promise.all(files.map(function (f) { return catalog(f); })).then(function (parts) {
        var sites = [];
        parts.forEach(function (p) { sites = sites.concat(p.sites || []); });
        return { head: c.head, sites: sites };
      });
    });
  }

  function catalogRoute(path, q) {
    var m;
    if (path === '/api/cameras') {
      return catalog('cameras.json').then(function (cat) {
        var items = (cat.cameras || []).map(function (c) { return fixMediaFields(c, ['imageUrl', 'streamUrl']); });
        var net = q.get('network'); if (net) items = items.filter(function (c) { return c.network === net; });
        items = bboxFilter(items, q);
        var p = page(items, q, 1000, 20000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, networks: cat.networks, cameras: p.slice });
      });
    }
    if (path === '/api/infra') {
      return infraItems().then(function (r) {
        var items = r.items;
        var sec = q.get('sector'); if (sec) items = items.filter(function (x) { return x.sector === sec; });
        var cls = q.get('cls'); if (cls) items = items.filter(function (x) { return x.cls === cls; });
        items = bboxFilter(items, q);
        var p = page(items, q, 1000, 20000);
        return jsonResponse({ total: r.idx.total, matched: items.length, returned: p.returned, updatedAt: r.idx.updatedAt, sources: r.idx.sources, items: p.slice });
      });
    }
    if (path === '/api/energy/plants') {
      return infraItems().then(function (r) {
        var items = r.items.filter(function (x) { return x.cls === 'power-plant'; });
        var total = items.length;
        var fuel = q.get('fuel'); if (fuel) items = items.filter(function (x) { return x.fuel === fuel; });
        var minCap = Number(q.get('minCapacity')); if (isFinite(minCap) && minCap > 0) items = items.filter(function (x) { return (x.capacityMw || 0) >= minCap; });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 20000);
        var slim = p.slice.map(function (x) { return { name: x.name, lat: x.lat, lon: x.lon, fuel: x.fuel || 'other', fuelLabel: x.fuelLabel || null, capacityMw: x.capacityMw != null ? x.capacityMw : null, operator: x.operator || null, country: x.country || null }; });
        return jsonResponse({ total: total, matched: items.length, returned: slim.length, updatedAt: r.idx.updatedAt, plants: slim });
      });
    }
    if ((m = path.match(/^\/api\/(ancient|military|science|bunkers|wrecks|unesco|archaeology)$/))) {
      var name = m[1], whole = (name === 'science' || name === 'wrecks' || name === 'unesco');
      return sitesItems(name, whole, q).then(function (r) {
        var items = r.sites;
        var cls = q.get('cls'); if (cls) items = items.filter(function (x) { return x.cls === cls; });
        var typ = q.get('type'); if (typ) items = items.filter(function (x) { return x.type === typ; });
        var st = q.get('status'); if (st) items = items.filter(function (x) { return x.status === st; });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 60000);
        var out = { total: r.head.total, matched: items.length, returned: p.returned, updatedAt: r.head.updatedAt, counts: r.head.counts, sources: r.head.sources, sites: p.slice };
        if (r.head.byStatus) out.byStatus = r.head.byStatus;
        return jsonResponse(out);
      });
    }
    if (path === '/api/landmarks') {
      return catalog('landmarks.json').then(function (cat) {
        var items = cat.records || [];
        var cls = q.get('cls'); if (cls) items = items.filter(function (x) { return x.cls === cls; });
        var grp = q.get('group'); if (grp) items = items.filter(function (x) { return x.group === grp; });
        if (q.get('famous')) items = items.filter(function (x) { return x.famous; });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.country || '')).toLowerCase().includes(s); });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 60000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources, records: p.slice });
      });
    }
    if (path === '/api/humanitarian') {
      return catalog('humanitarian.json').then(function (cat) {
        var items = (cat.camps || []).slice();
        var ctry = q.get('country'); if (ctry) items = items.filter(function (x) { return x.country && x.country.toLowerCase() === ctry.toLowerCase(); });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.region || '') + ' ' + (x.org || '')).toLowerCase().includes(s); });
        items = bboxFilter(items, q);
        items.sort(function (a, b) { return (b.population || 0) - (a.population || 0) || String(a.name).localeCompare(String(b.name)); });
        var p = page(items, q, 1000, 20000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.slice.length, updatedAt: cat.updatedAt, figuresYear: cat.figuresYear, counts: cat.counts, sources: cat.sources, coverageNote: cat.coverageNote, camps: p.slice });
      });
    }
    if (path === '/api/transit-stops') {
      return Promise.all([catalog('transit-stops.json'), catalog('rail-stops.json')]).then(function (cs) {
        var t = cs[0], r = cs[1];
        var items = (t.stops || []).slice();
        var seen = {};
        items.forEach(function (s) { seen[(s.name || '') + '@' + (s.lat || 0).toFixed(2) + ',' + (s.lon || 0).toFixed(2)] = 1; });
        (r.stops || []).forEach(function (s) { var k = (s.name || '') + '@' + (s.lat || 0).toFixed(2) + ',' + (s.lon || 0).toFixed(2); if (!seen[k]) items.push(s); });
        var networks = Object.assign({}, t.networks || {});
        Object.keys(r.sources || {}).forEach(function (k) { networks['rail:' + k] = { name: 'Rail catalog — ' + k, status: r.sources[k].status, count: r.sources[k].count || 0, fetchedAt: r.updatedAt || null }; });
        var net = q.get('network'); if (net) items = items.filter(function (x) { return x.network === net; });
        var mode = q.get('mode'); if (mode) items = items.filter(function (x) { return (x.modes || []).includes(mode); });
        if (q.get('major')) items = items.filter(function (x) { return x.major; });
        items = bboxFilter(items, q);
        var p = page(items, q, 1000, 60000);
        var upd = [t.updatedAt, r.updatedAt].filter(Boolean).sort().pop() || null;
        return jsonResponse({ total: (t.stops || []).length + (r.stops || []).length, matched: items.length, returned: p.returned, updatedAt: upd, networks: networks, stops: p.slice });
      });
    }
    if (path === '/api/transit-stops/networks') {
      return Promise.all([catalog('transit-stops.json'), catalog('rail-stops.json')]).then(function (cs) {
        var networks = Object.assign({}, cs[0].networks || {});
        Object.keys(cs[1].sources || {}).forEach(function (k) { networks['rail:' + k] = { name: 'Rail catalog — ' + k, status: cs[1].sources[k].status, count: cs[1].sources[k].count || 0, fetchedAt: cs[1].updatedAt || null }; });
        var upd = [cs[0].updatedAt, cs[1].updatedAt].filter(Boolean).sort().pop() || null;
        return jsonResponse({ total: (cs[0].stops || []).length + (cs[1].stops || []).length, updatedAt: upd, networks: networks });
      });
    }
    if (path === '/api/universities') {
      return catalog('universities.json').then(function (cat) {
        var items = cat.records || [];
        var typ = q.get('type'); if (typ) items = items.filter(function (x) { return x.type === typ; });
        if (q.get('ranked')) items = items.filter(function (x) { return x.rank; });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.city || '') + ' ' + (x.country || '')).toLowerCase().includes(s); });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 60000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources, records: p.slice });
      });
    }
    if (path === '/api/wanted') {
      return catalog('wanted.json').then(function (cat) {
        var items = (cat.records || []).slice();
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.charges || '') + ' ' + (x.list || '') + ' ' + (x.category || '')).toLowerCase().includes(s); });
        var lst = q.get('list'); if (lst) items = items.filter(function (x) { return x.list === lst; });
        var ag = q.get('agency'); if (ag) items = items.filter(function (x) { return x.agency === ag; });
        var ctry = q.get('country'); if (ctry) items = items.filter(function (x) { return x.lastKnown && x.lastKnown.country && x.lastKnown.country.toLowerCase() === ctry.toLowerCase(); });
        if (q.get('hasLocation')) items = items.filter(function (x) { return x.lastKnown && x.lastKnown.country; });
        items.sort(function (a, b) { return (Date.parse(b.listedAt || 0) || 0) - (Date.parse(a.listedAt || 0) || 0) || String(a.name).localeCompare(String(b.name)); });
        var p = page(items, q, 200, 2000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, sources: cat.sources, counts: cat.counts, removedLastRun: cat.removedLastRun || 0, records: p.slice });
      });
    }
    if (path === '/api/radio/near') {
      /* LISTEN HERE (2026-12-31, S1): board.js re-asks for the stations
         nearest the view center on every map move, and this was the ONE
         media endpoint with no demo route — its 404 wiped the working
         board-basis list and left "No geo-located stations within N km".
         The bundle's own radio.json holds the full catalog (490 stations
         within 25 km of the New York board center), so the route is
         computed client-side with the production route's exact shape:
         {lat, lon, km, total, geoTotal, matched, updatedAt, stations[]}
         with haversine distanceKm, nearest first. */
      return catalog('radio.json').then(function (cat) {
        var lat = Number(q.get('lat')), lon = Number(q.get('lon'));
        var km = Math.min(500, Math.max(1, Number(q.get('km') || 25)));
        var limit = Math.min(500, Math.max(1, Number(q.get('limit') || 50)));
        var recs = cat.records || [];
        var geo = recs.filter(function (x) { return x.lat != null && x.lon != null; });
        if (!isFinite(lat) || !isFinite(lon)) {
          return jsonResponse({ lat: lat, lon: lon, km: km, total: cat.total, geoTotal: geo.length, matched: 0, updatedAt: cat.updatedAt, stations: [] });
        }
        var rad = function (d) { return d * Math.PI / 180; };
        var st = [];
        geo.forEach(function (r) {
          var h = Math.sin(rad(r.lat - lat) / 2) * Math.sin(rad(r.lat - lat) / 2) +
            Math.cos(rad(lat)) * Math.cos(rad(r.lat)) * Math.sin(rad(r.lon - lon) / 2) * Math.sin(rad(r.lon - lon) / 2);
          var d = 2 * 6371 * Math.asin(Math.sqrt(h));
          if (d <= km) {
            var c = fixMediaFields(Object.assign({}, r), ['stream', 'urlResolved', 'favicon']);
            c.distanceKm = Math.round(d * 10) / 10;
            st.push(c);
          }
        });
        st.sort(function (a, b) { return a.distanceKm - b.distanceKm; });
        return jsonResponse({ lat: lat, lon: lon, km: km, total: cat.total, geoTotal: geo.length, matched: st.length, updatedAt: cat.updatedAt, stations: st.slice(0, limit) });
      });
    }
    if (path === '/api/radio') {
      return catalog('radio.json').then(function (cat) {
        var items = (cat.records || []).map(function (r) { return fixMediaFields(r, ['stream', 'urlResolved', 'favicon']); });
        if (q.get('geo')) items = items.filter(function (x) { return x.lat != null && x.lon != null; });
        var ctry = q.get('country'); if (ctry) items = items.filter(function (x) { return (x.country || '').toLowerCase() === ctry.toLowerCase() || (x.countryCode || '').toLowerCase() === ctry.toLowerCase(); });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.state || '') + ' ' + (x.tags || '')).toLowerCase().includes(s); });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 60000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources, records: p.slice });
      });
    }
    if (path === '/api/tv/summary') {
      return catalog('tv.json').then(function (cat) {
        return jsonResponse({ total: cat.total, newsTotal: cat.newsTotal, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources });
      });
    }
    if (path === '/api/tv') {
      /* The demo originally shipped without this route, so the WATCH
         panel's channel list 404'd and TV appeared entirely dead
         (Note 14). Serve the published tv.json catalog with the real
         route's shape and ordering (news first, then name). Stream
         URLs pass through mediaUrl() hygiene and then load DIRECTLY
         from the source — never through a recorded response. */
      return catalog('tv.json').then(function (cat) {
        var items = (cat.records || []).map(function (r) { return fixMediaFields(r, ['stream', 'logo']); });
        if (q.get('news')) items = items.filter(function (x) { return x.news; });
        var ctry = q.get('country'); if (ctry) items = items.filter(function (x) { return (x.country || '').toLowerCase() === ctry.toLowerCase(); });
        var categ = q.get('category'); if (categ) items = items.filter(function (x) { return (x.categories || []).some(function (c) { return String(c).toLowerCase() === categ.toLowerCase(); }); });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name || '').toLowerCase().includes(s); });
        items.sort(function (a, b) { return (b.news ? 1 : 0) - (a.news ? 1 : 0) || String(a.name).localeCompare(String(b.name)); });
        var p = page(items, q, 120, 20000);
        return jsonResponse({ total: cat.total, newsTotal: cat.newsTotal, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources, records: p.slice });
      });
    }
    if (path === '/api/search') {
      return basicSearch(q.get('q') || '');
    }
    return null;
  }

  function basicSearch(raw) {
    var needle = String(raw || '').trim().toLowerCase();
    if (!needle) return Promise.resolve(jsonResponse({ q: raw, intent: null, groups: [] }));
    var groups = [];
    return Promise.all([
      recorded('/api/places').then(function (r) { return r ? r.clone().json().catch(function () { return null; }) : null; }),
      recorded('/api/stories').then(function (r) { return r ? r.clone().json().catch(function () { return null; }) : null; }),
      catalog('landmarks.json').catch(function () { return null; }),
      catalog('universities.json').catch(function () { return null; })
    ]).then(function (rs) {
      var places = rs[0], stories = rs[1];
      if (places && places.places) {
        var pi = places.places.filter(function (p) { return p.name.toLowerCase().includes(needle); }).slice(0, 8)
          .map(function (p) { return { id: p.name, name: p.name, sub: p.kind + (p.capital ? ' · capital ' + p.capital : ''), lat: p.lat, lon: p.lon, ref: { kind: p.kind, radiusKm: p.radiusKm } }; });
        if (pi.length) groups.push({ type: 'place', label: 'PLACES', items: pi });
      }
      var storyList = stories && (stories.stories || stories.items || (Array.isArray(stories) ? stories : []));
      if (storyList && storyList.length) {
        var si = storyList.filter(function (s) { return (s.title || '').toLowerCase().includes(needle); }).slice(0, 8)
          .map(function (s) { return { id: s.id, name: s.title, sub: (s.domain || '') + (s.lastSeen ? ' · ' + s.lastSeen : ''), lat: s.lat != null ? s.lat : null, lon: s.lon != null ? s.lon : null, ref: { eventId: s.id } }; });
        if (si.length) groups.push({ type: 'story', label: 'STORIES', items: si });
      }
      [['landmarks.json', 'LANDMARKS', rs[2]], ['universities.json', 'UNIVERSITIES', rs[3]]].forEach(function (spec) {
        var cat = spec[2];
        if (!cat || !cat.records) return;
        var items = cat.records.filter(function (r) { return (r.name || '').toLowerCase().includes(needle); }).slice(0, 6)
          .map(function (r) { return { id: r.name, name: r.name, sub: r.country || '', lat: r.lat, lon: r.lon, ref: { kind: spec[1].toLowerCase() } }; });
        if (items.length) groups.push({ type: spec[1].toLowerCase(), label: spec[1], items: items });
      });
      return jsonResponse({ q: raw, intent: null, groups: groups });
    });
  }

  /* ---------------- tiles: same keyless upstreams, direct ---------------- */
  var TILE_UPSTREAM = {
    base: function (z, y, x) { return 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/' + z + '/' + y + '/' + x; },
    ref: function (z, y, x) { return 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/' + z + '/' + y + '/' + x; },
    usgs: function (z, y, x) { return 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/' + z + '/' + y + '/' + x; }
  };
  function tileUrl(path) {
    var m = path.match(/^\/tiles\/(base|ref|usgs)\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return TILE_UPSTREAM[m[1]](m[2], m[4], m[3]);
    m = path.match(/^\/tiles\/(\d+)\/(\d+)\/(\d+)\.png$/);
    if (m) return TILE_UPSTREAM.base(m[1], m[3], m[2]);
    return null;
  }

  /* ---------------- PMTiles byte serving (2026-12-31) ----------------
     The board's basemap archives are PMTiles files, read by the
     vendored pmtiles.js through HTTP Range requests — and that reader
     THROWS on any range request answered 200-with-full-body ("Check
     that your storage backend supports HTTP Byte Serving"). The live
     host does exactly that at least some of the time (observed on
     antarctic-labs.com/demo/maps/*.pmtiles: 200 + full Content-Length
     for a Range request), which kills the whole basemap — dark map,
     only the app's own overlay lines paint. So the demo serves the
     ranges itself: the first range request for an archive pulls the
     whole file once through the normal fetch path, and every range is
     sliced out of that in-memory copy with a proper 206. One download
     per archive per page load; the map can no longer be held hostage
     by the host's range behavior.

     R3 TILE HOST (2027-01-01, lane R3 map-speed; cut over in ship S2):
     the whole-file staging above exists only because Pages answers
     Range with 200 + full body. The archives also live on a range-true
     host (R2 bucket antarctic-tiles + the al-tiles Worker at
     tiles.antarctic-labs.com: 206 + Content-Range + stable ETag +
     immutable caching, byte-proven in the lane's fetch-proof). A range
     request is forwarded there FIRST and the genuine 206 returned
     untouched — tiles arrive per-tile (~50 KB) instead of per-archive
     (10–23 MB). Any failure (host down, non-206 answer) falls back to
     the staging path, so the host can only speed the map up, never
     break it. Cutover = this one constant; blank it to revert. */
  var TILE_HOST = 'https://tiles.antarctic-labs.com';
  /* Session negative cache for the tile host (Fix Lane 2, 2027-01-01 —
     audit S-5): an archive the host answers 404 for is remembered for
     the rest of the session and never requested from the host again;
     later range requests for it are answered locally (synthetic 404,
     no network). One network 404 per missing archive per session, not
     one per range request forever. A fresh session retries — the day
     the archive lands on the host, it serves again with no code
     change. */
  var tileHostDead = {};
  function tileHostServe(target, range) {
    if (!TILE_HOST) return null;
    var base = String(target).split('/').pop();
    if (!/\.pmtiles$/.test(base)) return null;
    if (tileHostDead[base]) return null;
    return realFetch(TILE_HOST + '/maps/' + base, {
      method: 'GET',
      headers: { 'Range': range },
      cache: 'default'
    }).then(function (r) {
      if (r.status === 206 || r.status === 416) return r;
      if (r.status === 404) {
        /* Authoritative miss: the range-true host is the demo's
           archive store — if it has no such archive, the archive does
           not exist in this demo, and the staged-bundle fallback would
           only chase two more 404s (bundle copy, then the raw request)
           on EVERY range request, forever (audit S-5). Return the 404
           itself: the reader marks the archive missing once, and the
           negative cache above keeps it from being asked again. Other
           failures (host down, non-206) still fall back to staging —
           the host can speed the map up or slow it down, never break
           an archive it actually holds. */
        tileHostDead[base] = true;
        return r;
      }
      throw new Error('tile host HTTP ' + r.status);
    });
  }
  var archiveCache = {};
  function archiveBuffer(target) {
    if (!archiveCache[target]) {
      var p = realFetch(target).then(function (r) {
        if (!r.ok) throw new Error('archive HTTP ' + r.status);
        var etag = r.headers.get('ETag');
        return r.arrayBuffer().then(function (buf) {
          /* M-13 hardening (FIX-2, 2027-01-02): the bundle host answers a
             missing .pmtiles path with its SPA fallback page — HTTP 200
             and an HTML body. Slicing ranges out of that page fed the
             PMTiles reader garbage and got real archives session-marked
             dead. A staged body that does not start with the PMTiles
             magic is not an archive: fail with a marked error so the
             caller answers an honest 404 instead. */
          var head = new TextDecoder().decode(buf.slice(0, 7));
          if (head !== 'PMTiles') { var e = new Error('staged body is not a PMTiles archive'); e.notArchive = true; throw e; }
          return { buf: buf, etag: etag };
        });
      });
      p.catch(function () { delete archiveCache[target]; });
      archiveCache[target] = p;
    }
    return archiveCache[target];
  }
  function pmtilesServe(input, init, target) {
    /* Session-dead archive (tile host already answered 404): answer
       locally with a synthetic 404 — no network request at all, so a
       caller that retries cannot mint fresh 404s in the log. */
    var deadBase = String(target).split('/').pop();
    if (tileHostDead[deadBase]) return Promise.resolve(new Response('no such archive', { status: 404 }));
    var range = null;
    try {
      var h = (init && init.headers) || (typeof input !== 'string' && input && input.headers) || null;
      if (h) range = new Headers(h).get('Range');
    } catch (e) { range = null; }
    if (!range) return null;
    var m = /^bytes=(\d+)-(\d*)$/.exec(String(range).trim());
    if (!m) return null;
    var start = Number(m[1]);
    var staged = function () {
      return archiveBuffer(target).then(function (a) {
        var total = a.buf.byteLength;
        if (start >= total) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
        var end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
        var headers = {
          'Content-Type': 'application/octet-stream',
          'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
          'Content-Length': String(end - start + 1),
          'Accept-Ranges': 'bytes'
        };
        if (a.etag) headers['ETag'] = a.etag;
        return new Response(a.buf.slice(start, end + 1), { status: 206, headers: headers });
      }).catch(function (e) {
        /* Not-an-archive (SPA fallback body): answer a clean 404 so the
           reader marks the archive missing once, instead of handing it
           the fallback page as if it were archive bytes (M-13, FIX-2). */
        if (e && e.notArchive) return new Response('no such archive', { status: 404 });
        return realFetch(input, init);
      });
    };
    var hosted = tileHostServe(target, range);
    return hosted ? hosted.catch(staged) : staged();
  }

  /* ---------------- fetch interception ---------------- */
  window.fetch = function (input, init) {
    var raw = typeof input === 'string' ? input : (input && input.url) || '';
    var method = ((init && init.method) || (typeof input !== 'string' && input && input.method) || 'GET').toUpperCase();
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return realFetch(input, init); }
    var sameOrigin = u.origin === location.origin;
    if (!sameOrigin) return realFetch(input, init);
    var path = u.pathname;

    // Demo bundle lives under its own prefix; app code uses absolute paths.
    var inDemo = path.indexOf(BASE_PATH()) === 0;
    function BASE_PATH() { return new URL(BASE).pathname.replace(/\/$/, ''); }
    var rel = inDemo ? path.slice(BASE_PATH().length) || '/' : path;

    if (/\.pmtiles$/.test(path)) {
      var pmTarget = inDemo ? u.href : (rel.indexOf('/maps/') === 0 ? BASE + rel.slice(1) : null);
      if (pmTarget) { var ps = pmtilesServe(input, init, pmTarget); if (ps) return ps; }
    }
    /* Terrain in the demo (Fix Lane 2, 2027-01-01 — audit S-5): the
       snapshot carries no terrain tile store, so /api/terrain/tile/*
       answered the generic demo-miss 404 forever and the board's DEM
       source never settled (the board now removes that source in demo
       mode — board.js). Any remaining terrain consumer (the globe's
       terrain probe) gets the honest no-data answer instead: tiles are
       204 No Content (no tile data in this demo — not a missing route,
       not invented elevation), and status reports the store as absent
       in the endpoint's own shape. No perpetual terrain 404s. */
    if (rel.indexOf('/api/terrain/tile/') === 0) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (rel === '/api/terrain/status') {
      return Promise.resolve(jsonResponse({ demo: true, available: false, tiles: 0, grids: 0, note: 'Terrain store is not part of this demo snapshot.' }));
    }
    if (rel.indexOf('/api/') === 0 || rel === '/api') {
      if (method !== 'GET') return Promise.resolve(jsonResponse(DEMO_WRITE_ERROR));
      var pq = rel + (u.search || '');
      return recorded(pq).then(function (rec) {
        if (rec) return appliedFeed ? transformLiveResponse(rel, rec) : rec;
        var cr = catalogRoute(rel, u.searchParams);
        if (cr) return cr;
        /* Honest-unavailable routes (2026-12-31, S1): these have no data
           source on the real system either — production answers 404
           "no such terminal route" (calendar) and 400 "setup required"
           (journal patterns). The generic demo-miss body would falsely
           imply the snapshot merely skipped them, so they answer with
           the plain truth in the app's own error-envelope shape. */
        var unavail = {
          '/api/terminal/calendar': 'Calendar has no data source — this view is not connected to a feed on the live system yet.',
          '/api/terminal/journal/patterns': 'Journal patterns are not set up on the live system yet.'
        }[rel];
        if (unavail) return jsonResponse({ error: unavail, demo: true, unavailable: true });
        return jsonResponse(DEMO_MISSING, 404);
      });
    }
    if (rel === '/assets/places-lite.json' && method === 'GET') {
      // Gazetteer export with the owner's HOME place filtered out (see
      // the owner-data strip above). Served from the bundle copy.
      var plTarget = inDemo ? raw : BASE + 'assets/places-lite.json';
      return realFetch(plTarget).then(function (r) { return r.json(); }).then(function (j) {
        if (Array.isArray(j)) j = j.filter(function (p) { return !isHomePlace(p); });
        else if (j && Array.isArray(j.places)) j.places = j.places.filter(function (p) { return !isHomePlace(p); });
        return jsonResponse(j);
      }).catch(function () { return realFetch(input, init); });
    }
    var t = tileUrl(rel);
    if (t) return realFetch(t, { headers: {} });
    if (!inDemo && /^\/(assets|vendor|maps)\//.test(rel)) {
      var target = BASE + rel.slice(1);
      if (typeof input === 'string') return realFetch(target, init);
      return realFetch(new Request(target, input), init);
    }
    return realFetch(input, init);
  };

  /* XHR: only path-prefix rewriting (MapLibre/Cesium aux loads). */
  var XO = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      var u = new URL(url, location.href);
      var bp = new URL(BASE).pathname.replace(/\/$/, '');
      if (u.origin === location.origin && u.pathname.indexOf(bp) !== 0 && /^\/(assets|vendor|maps)\//.test(u.pathname)) {
        arguments[1] = BASE + u.pathname.slice(1) + u.search;
      } else if (u.origin === location.origin) {
        var t = tileUrl(u.pathname);
        if (t) arguments[1] = t;
      }
    } catch (e) { /* leave url untouched */ }
    return XO.apply(this, arguments);
  };

  /* ---------------- board view memory (2026-12-31) ----------------
     The Terminal switch navigates away to terminal.html and back via
     index.html; without memory, the return trip landed on the default
     board instead of the board the visitor left, at its default
     framing. The shim now tracks the visitor's board + map view in
     real sessionStorage (see the capture note at the top): index.html
     reads the board id on the way back in, and restoreView() below
     re-applies the exact center/zoom once the board has framed —
     the same save/restore discipline camview and the Drone Console
     follow in-page. */
  var VIEW_KEY = 'ci-demo-view';
  function onBoardPage() { return /\/board(\.html)?$/.test(location.pathname); }
  function saveView() {
    if (!realSession || !onBoardPage()) return;
    try {
      var id = new URLSearchParams(location.search).get('id');
      if (!id) return;
      var v = { b: id };
      var m = window.__boardMap;
      if (m && m.getCenter && m.getZoom) { var c = m.getCenter(); v.c = [c.lng, c.lat]; v.z = m.getZoom(); }
      realSession.setItem(VIEW_KEY, JSON.stringify(v));
    } catch (e) { /* private mode etc.: the round trip just uses the default board */ }
  }
  setInterval(saveView, 1500);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#sys-switch')) saveView();
  }, true);
  window.addEventListener('pagehide', saveView);
  (function restoreView() {
    if (!realSession || !onBoardPage()) return;
    var v = null;
    try { v = JSON.parse(realSession.getItem(VIEW_KEY) || 'null'); } catch (e) { return; }
    if (!v || !v.b || !Array.isArray(v.c) || typeof v.z !== 'number') return;
    if (new URLSearchParams(location.search).get('id') !== v.b) return;
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      var m = window.__boardMap;
      var loading = document.getElementById('loading');
      if (m && m.jumpTo && loading && loading.hidden) {
        try { m.jumpTo({ center: v.c, zoom: v.z }); } catch (e) {}
        clearInterval(iv);
      } else if (tries > 40) clearInterval(iv);
    }, 500);
  })();

  /* ---------------- live feed overlay (Note 14: snapshot-first, live-on-top) ----------------
     The demo paints instantly from the baked snapshot, then a read-only
     public feed is polled on a slow cadence (first fetch ~15 s after
     load, then every ~30 min) and swapped in ONLY when a complete,
     validated new feed has arrived — the running state is never
     blanked or partially updated (Note 7 no-flicker rule). A failed or
     malformed fetch changes nothing and surfaces nothing: the visitor
     simply keeps the snapshot. The feed is a read; visitor writes stay
     neutralized exactly as before. Contract (fixed, do not change):
       GET https://raw.githubusercontent.com/Joshuv-AI/antarctic-labs/feed/public-feed.json
       { generatedAt, storeStamp,
         pulse: { topSignals[], instability{...}, chokepoints[],
                  disruptedCount, alerts[] },
         live: {...} }                                        */
  var FEED_URL = 'https://raw.githubusercontent.com/Joshuv-AI/antarctic-labs/feed/public-feed.json';
  var appliedFeed = null;      // last fully-validated feed object
  var appliedFeedGen = null;   // its generatedAt — re-applying the same one is a no-op
  var liveSources = new Set(); // open FakeEventSource instances, for snapshot pushes

  function stampMs(s) {
    if (typeof s === 'number' && isFinite(s)) return s;
    var n = Date.parse(s);
    return isNaN(n) ? null : n;
  }
  function validAlertItems(a) {
    return Array.isArray(a) && a.every(function (x) { return x && typeof x === 'object' && !Array.isArray(x) && (typeof x.title === 'string' || typeof x.headline === 'string'); });
  }
  /* Merge the applied feed into a fresh parse of the recorded snapshot.
     Pure and total: the result is a complete snapshot object, swapped in
     atomically by the caller — never a field-by-field live mutation. */
  function applyLiveToSnapshot(snap) {
    if (!appliedFeed || !snap || typeof snap !== 'object') return snap;
    var feed = appliedFeed, live = (feed.live && typeof feed.live === 'object') ? feed.live : {};
    if (live.snapshot && typeof live.snapshot === 'object' && !Array.isArray(live.snapshot)) {
      Object.keys(live.snapshot).forEach(function (k) { snap[k] = live.snapshot[k]; });
    }
    ['events', 'feed', 'clusters', 'connections', 'indicatorAlerts'].forEach(function (k) {
      if (Array.isArray(live[k]) && Array.isArray(snap[k])) snap[k] = live[k];
    });
    if (live.meta && typeof live.meta === 'object' && snap.meta) {
      Object.keys(live.meta).forEach(function (k) { snap.meta[k] = live.meta[k]; });
    }
    var alerts = Array.isArray(live.alerts) ? live.alerts : (feed.pulse && feed.pulse.alerts);
    if (validAlertItems(alerts)) snap.alerts = alerts;
    var ms = stampMs(feed.storeStamp);
    if (ms != null) {
      if (snap.meta) { snap.meta.lastSweep = ms; snap.meta.dataAsOf = ms; }
      snap.lastSweep = ms;
      if (snap.boot) snap.boot.dataAsOf = ms;
    }
    return snap;
  }
  function applyLiveToSnapshotText(text) {
    if (!appliedFeed) return text;
    try { return JSON.stringify(applyLiveToSnapshot(JSON.parse(text))); }
    catch (e) { return text; }
  }
  /* Board responses carry their own stamp (top-level asOf): point it at
     the feed's stamp so board headers stop claiming the snapshot's age
     once live data has landed. Board data itself stays snapshot-fed —
     the feed contract carries stamps for boards, not board payloads. */
  function applyLiveToBoardStamp(obj) {
    if (!appliedFeed || !obj || typeof obj !== 'object') return obj;
    var iso = typeof appliedFeed.storeStamp === 'string' ? appliedFeed.storeStamp : appliedFeed.generatedAt;
    if (typeof iso === 'string' && 'asOf' in obj) obj.asOf = iso;
    return obj;
  }
  function transformLiveResponse(rel, rec) {
    var isSnap = rel === '/api/snapshot';
    var isBoardSnap = /^\/api\/boards\/[^/]+\/snapshot$/.test(rel);
    if (!isSnap && !isBoardSnap) return Promise.resolve(rec);
    return rec.clone().text().then(function (text) {
      try {
        var obj = JSON.parse(text);
        return jsonResponse(isSnap ? applyLiveToSnapshot(obj) : applyLiveToBoardStamp(obj));
      } catch (e) { return rec; }
    }).catch(function () { return rec; });
  }

  /* ---------------- /api/stream: snapshot over a fake EventSource ---------------- */
  function FakeEventSource(url) {
    this.url = url; this.readyState = 0; this._listeners = {};
    var self = this;
    liveSources.add(self);
    recorded('/api/snapshot').then(function (rec) {
      if (!rec) return;
      return rec.text().then(function (data) {
        data = applyLiveToSnapshotText(data);
        self.readyState = 1;
        if (self.onopen) try { self.onopen(new Event('open')); } catch (e) {}
        self._emit('snapshot', data);
        self._emit('message', data);
      });
    }).catch(function () {});
  }
  FakeEventSource.prototype._emit = function (type, data) {
    var ev;
    try { ev = new MessageEvent(type, { data: data }); } catch (e) { ev = { type: type, data: data }; }
    (this._listeners[type] || []).forEach(function (f) { try { f(ev); } catch (e) {} });
    var h = this['on' + type];
    if (typeof h === 'function') try { h(ev); } catch (e) {}
  };
  FakeEventSource.prototype.addEventListener = function (t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); };
  FakeEventSource.prototype.removeEventListener = function (t, f) { var a = this._listeners[t] || []; var i = a.indexOf(f); if (i >= 0) a.splice(i, 1); };
  FakeEventSource.prototype.close = function () { this.readyState = 2; liveSources.delete(this); };
  var RealES = window.EventSource;
  window.EventSource = function (url, opts) {
    try {
      var u = new URL(url, location.href);
      if (u.origin === location.origin && u.pathname.indexOf('/api/stream') >= 0) return new FakeEventSource(url);
    } catch (e) {}
    return new RealES(url, opts);
  };
  window.EventSource.CONNECTING = 0; window.EventSource.OPEN = 1; window.EventSource.CLOSED = 2;

  /* ---------------- live feed client ---------------- */
  function validFeed(f) {
    return !!f && typeof f === 'object' &&
      (typeof f.generatedAt === 'string' || typeof f.generatedAt === 'number') &&
      !!f.pulse && typeof f.pulse === 'object' &&
      Array.isArray(f.pulse.topSignals) &&
      !!f.pulse.instability && typeof f.pulse.instability === 'object' &&
      Array.isArray(f.pulse.chokepoints) &&
      Array.isArray(f.pulse.alerts);
  }
  function fmtFeedTime(g) {
    try {
      var d = new Date(g);
      if (isNaN(d)) return String(g);
      return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    } catch (e) { return String(g); }
  }
  function paintLiveStamp() {
    if (!appliedFeed || !document.body) return;
    var el = document.getElementById('demo-live-stamp');
    if (!el) {
      el = document.createElement('div');
      el.id = 'demo-live-stamp';
      el.style.cssText = 'position:fixed;top:34px;left:50%;transform:translateX(-50%);z-index:99999;' +
        'font:600 9px/1.5 "DM Mono",ui-monospace,monospace;letter-spacing:.14em;' +
        'color:#9fd8a8;background:rgba(7,20,12,.82);border:1px solid rgba(110,220,150,.4);' +
        'border-radius:999px;padding:2px 10px;pointer-events:none;backdrop-filter:blur(6px);';
      document.body.appendChild(el);
    }
    el.textContent = 'LIVE FEED · ' + fmtFeedTime(appliedFeed.generatedAt).toUpperCase();
    el.title = 'Live data published ' + fmtFeedTime(appliedFeed.generatedAt) + ' — swapped in whole when a newer feed lands; between feeds this demo keeps the last complete picture.';
  }
  /* Push the merged snapshot through every open stream at once. The app
     treats a snapshot event as one atomic render, so visitors see the
     old picture until the new one is complete, then the new one — the
     Note 7 rule. Board pages pick the same feed up on their own poll
     cycle via the fetch-interceptor transforms above. */
  function pushLive() {
    paintLiveStamp();
    if (!liveSources.size) return;
    recorded('/api/snapshot').then(function (rec) {
      if (!rec) return;
      return rec.text().then(function (data) {
        var merged = applyLiveToSnapshotText(data);
        liveSources.forEach(function (es) {
          if (es.readyState !== 1) return;
          es._emit('snapshot', merged);
          es._emit('message', merged);
        });
      });
    }).catch(function () {});
  }
  var feedFetchInFlight = false;
  function fetchFeed() {
    if (feedFetchInFlight) return;
    feedFetchInFlight = true;
    realFetch(FEED_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('feed HTTP ' + r.status);
      return r.json();
    }).then(function (f) {
      feedFetchInFlight = false;
      if (!validFeed(f)) return;                       // malformed: keep current state, silently
      if (String(f.generatedAt) === appliedFeedGen) return; // unchanged: no swap, no re-render
      appliedFeed = f;
      appliedFeedGen = String(f.generatedAt);
      pushLive();
    }).catch(function () { feedFetchInFlight = false; }); // unreachable feed: snapshot stays, no error shown
  }
  setTimeout(fetchFeed, 15000);
  setInterval(fetchFeed, 30 * 60 * 1000);
  window.__crucixLiveFeed = { refresh: fetchFeed, applied: function () { return appliedFeed; } };

  /* ---------------- DEMO badge ---------------- */
  function badge() {
    if (document.getElementById('demo-badge')) return;
    var d = document.createElement('div');
    d.id = 'demo-badge';
    d.textContent = 'DEMO · SNAPSHOT · SAVES NOTHING';
    d.title = 'Public demo: reads live sources and published snapshots, but saves nothing — pins, trades and notes reset when you leave. The full system is the desktop app.';
    d.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:99999;' +
      'font:600 10px/1.5 "DM Mono",ui-monospace,monospace;letter-spacing:.14em;' +
      'color:#bfe3ef;background:rgba(7,16,24,.82);border:1px solid rgba(120,200,230,.45);' +
      'border-radius:999px;padding:3px 12px;pointer-events:none;backdrop-filter:blur(6px);';
    document.body.appendChild(d);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge);
  else badge();
})();
