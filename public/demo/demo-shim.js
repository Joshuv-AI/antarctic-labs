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

  /* ---------------- helpers ---------------- */
  var realFetch = window.fetch.bind(window);
  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function textResponse(text, status) {
    return new Response(text, { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  var DEMO_WRITE_ERROR = { error: 'Public demo — read-only. The demo reads live data but saves nothing, so this change is disabled. It works in the desktop app.', demo: true };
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
  function recorded(pathAndQuery) {
    return manifest().then(function (m) {
      var e = m.canon[canonKey(pathAndQuery)];
      if (!e) return null;
      if (e.file) return fetchText(BASE + 'api/' + e.file).then(function (t) { return textResponse(t); });
      return Promise.all(e.parts.map(function (p) { return fetchText(BASE + 'api/' + p); }))
        .then(function (chunks) { return textResponse(chunks.join('')); });
    });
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
        var items = cat.cameras || [];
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
    if (path === '/api/radio') {
      return catalog('radio.json').then(function (cat) {
        var items = cat.records || [];
        if (q.get('geo')) items = items.filter(function (x) { return x.lat != null && x.lon != null; });
        var ctry = q.get('country'); if (ctry) items = items.filter(function (x) { return (x.country || '').toLowerCase() === ctry.toLowerCase() || (x.countryCode || '').toLowerCase() === ctry.toLowerCase(); });
        var s = (q.get('q') || '').toLowerCase(); if (s) items = items.filter(function (x) { return (x.name + ' ' + (x.state || '') + ' ' + (x.tags || '')).toLowerCase().includes(s); });
        items = bboxFilter(items, q);
        var p = page(items, q, 5000, 60000);
        return jsonResponse({ total: cat.total, matched: items.length, returned: p.returned, updatedAt: cat.updatedAt, counts: cat.counts, sources: cat.sources, records: p.slice });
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

    if (rel.indexOf('/api/') === 0 || rel === '/api') {
      if (method !== 'GET') return Promise.resolve(jsonResponse(DEMO_WRITE_ERROR));
      var pq = rel + (u.search || '');
      return recorded(pq).then(function (rec) {
        if (rec) return rec;
        var cr = catalogRoute(rel, u.searchParams);
        if (cr) return cr;
        return jsonResponse(DEMO_MISSING, 404);
      });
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

  /* ---------------- /api/stream: snapshot over a fake EventSource ---------------- */
  function FakeEventSource(url) {
    this.url = url; this.readyState = 0; this._listeners = {};
    var self = this;
    recorded('/api/snapshot').then(function (rec) {
      if (!rec) return;
      return rec.text().then(function (data) {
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
  FakeEventSource.prototype.close = function () { this.readyState = 2; };
  var RealES = window.EventSource;
  window.EventSource = function (url, opts) {
    try {
      var u = new URL(url, location.href);
      if (u.origin === location.origin && u.pathname.indexOf('/api/stream') >= 0) return new FakeEventSource(url);
    } catch (e) {}
    return new RealES(url, opts);
  };
  window.EventSource.CONNECTING = 0; window.EventSource.OPEN = 1; window.EventSource.CLOSED = 2;

  /* ---------------- DEMO badge ---------------- */
  function badge() {
    if (document.getElementById('demo-badge')) return;
    var d = document.createElement('div');
    d.id = 'demo-badge';
    d.textContent = 'DEMO · LIVE DATA · SAVES NOTHING';
    d.title = 'Public demo: reads live sources and published snapshots, but saves nothing — pins, trades and notes reset when you leave. The full system is the desktop app.';
    d.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:99999;' +
      'font:600 10px/1.5 "DM Mono",ui-monospace,monospace;letter-spacing:.14em;' +
      'color:#bfe3ef;background:rgba(7,16,24,.82);border:1px solid rgba(120,200,230,.45);' +
      'border-radius:999px;padding:3px 12px;pointer-events:none;backdrop-filter:blur(6px);';
    document.body.appendChild(d);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge);
  else badge();
})();
