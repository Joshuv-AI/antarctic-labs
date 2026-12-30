/* UI REVAMP (2026-12-28) — the organization layer's behavior. Loads last and
   works entirely through app.js's existing globals (state, acceptSnapshot,
   domainRowsData, renderLayersPanel, renderGlobeEntities, renderMapLayers,
   findEvent, openEventDetail, flyToLL, HOME, cesiumViewer) — no app.js
   internals were edited. Owns: UTC clock, status pills + coverage line,
   domain focus tabs, the time-range window (applied at the acceptSnapshot
   boundary so poll + SSE snapshots alike are filtered), boards jump,
   region fly-to, global search (gazetteer places + live stories), Cesium
   map-edge controls, legend toggle, the rail BRIEF card, keeping the TODAY
   rail open as a permanent floating card, and the layers panel's search
   filter + per-layer info popovers. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var escR = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  /* Reset framing (item 23): fly to the user's home when one is set,
     else to a neutral world framing — never to a shipped-in home town. */
  function flyHomeOrWorld() {
    var h = (window.CIHome && CIHome.get()) || null;
    try { window.__crucixGlobeCam(h ? h.lon : 0, h ? h.lat : 20, 9200000); } catch (e) {}
  }
  function fmtClock(ms) {
    if (!ms) return '—';
    var d = new Date(ms);
    return isNaN(d) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  }

  /* ---------------- UTC clock (the local clock beside it is app.js's) ------- */
  var utcEl = $('#clock-utc');
  if (utcEl) {
    var tickUtc = function () { utcEl.textContent = 'UTC ' + new Date().toISOString().slice(11, 19); };
    tickUtc(); setInterval(tickUtc, 1000);
  }

  /* ---------------- time window (declared early; chrome reads it) ---------- */
  var WIN_MS = { '1h': 36e5, '6h': 216e5, '24h': 864e5, '48h': 1728e5, '7d': 6048e5 };
  var timeWinMs = 0, timeLabel = 'ALL';
  function itemMs(x) {
    if (!x) return null;
    if (typeof x.timeMs === 'number') return x.timeMs;
    if (x.time) { var t = Date.parse(x.time); return isNaN(t) ? null : t; }
    return null;
  }
  function applyWindow(snap) {
    if (!timeWinMs || !snap || window.__crucixReplayActive) return snap;
    var cutoff = Date.now() - timeWinMs;
    var keep = function (x) { var ms = itemMs(x); return ms == null || ms >= cutoff; };
    var events = (snap.events || []).filter(keep);
    var keptIds = {};
    events.forEach(function (e) { keptIds[e.id] = 1; });
    var clusters = (snap.clusters || []).filter(function (c) {
      var ms = itemMs(c);
      if (ms != null) return ms >= cutoff;
      return (c.eventIds || []).some(function (id) { return keptIds[id]; });
    });
    var feed = (snap.feed || []).filter(keep);
    var alerts = (snap.alerts || []).filter(function (a) {
      var ms = itemMs(a);
      if (ms != null) return ms >= cutoff;
      return a.id ? !!keptIds[a.id] : true;
    });
    var out = {};
    for (var k in snap) out[k] = snap[k];
    out.events = events; out.clusters = clusters; out.feed = feed; out.alerts = alerts;
    if (snap.meta) {
      var byDomain = {}, bySeverity = {};
      events.forEach(function (e) {
        byDomain[e.domain] = (byDomain[e.domain] || 0) + 1;
        bySeverity[e.severity] = (bySeverity[e.severity] || 0) + 1;
      });
      var meta = {};
      for (var mk in snap.meta) meta[mk] = snap.meta[mk];
      meta.eventsTotal = events.length;
      meta.eventsMapped = events.filter(function (e) { return e.lat != null; }).length;
      meta.byDomain = byDomain; meta.bySeverity = bySeverity;
      out.meta = meta;
    }
    return out;
  }
  /* Every snapshot — poll or SSE push — enters the UI through acceptSnapshot;
     rebinding it here is what makes the window real everywhere (globe, feed,
     stats) at once. Replay calls the original via __crucixAcceptSnapshot and
     is additionally passed through untouched while it is active. */
  try {
    var origAccept = acceptSnapshot;
    acceptSnapshot = function (snap) { origAccept(applyWindow(snap)); };
  } catch (e) { /* app.js surface changed — chips still set state, noted in the design record */ }

  var chips = $('#time-chips');
  if (chips) chips.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-win]');
    if (!b) return;
    $$('#time-chips button').forEach(function (x) { x.classList.toggle('active', x === b); });
    timeWinMs = WIN_MS[b.dataset.win] || 0;
    timeLabel = b.dataset.win.toUpperCase();
    refreshChrome();
    try { if (window.__crucixFetchSnapshot) window.__crucixFetchSnapshot(); } catch (err) {}
    /* Item 14: BRIEF + rail/TODAY panels re-filter with the same window.
       Brief takes the server's existing ?since= (ms duration); panels take
       ?win= via the loader. */
    try { loadBrief(); } catch (err) {}
    try { if (window.CISetPanelWindow) window.CISetPanelWindow(timeWinMs ? b.dataset.win : 'all'); } catch (err) {}
  });

  /* ---------------- status pills + coverage line --------------------------- */
  function refreshChrome() {
    try {
      var snap = (typeof state !== 'undefined') ? state.snap : null;
      var ap = $('#alerts-pill');
      if (ap) ap.textContent = snap ? String((snap.alerts || []).length) : '—';
      var sp = $('#signal-pill');
      if (sp && snap) {
        /* the SIGNAL pill used to copy the bottom SIGNAL INDEX tile; the
           tiles are removed (Joshua, Dec 28 12:57 PM), so compute the
           same value here: mean of the top-10 event scores. */
        var sc = (snap.events || []).map(function (e) { return Number(e.score); })
          .filter(function (v) { return isFinite(v); }).sort(function (a, b) { return b - a; }).slice(0, 10);
        sp.textContent = sc.length ? (sc.reduce(function (a, b) { return a + b; }, 0) / sc.length).toFixed(1) : '—';
      }
      /* EVENTS TRACKED pill (Joshua, Dec 28 1:32 PM): the bottom-left stat
         block is deleted entirely; events tracked was the one number not
         already in the top bar, so it lives here now as a pill. The old
         #coverage-line strip is gone from the DOM with the block. */
      var ep = $('#events-pill');
      if (ep && snap) {
        var meta = snap.meta || {};
        ep.textContent = String((meta.eventsTotal != null) ? meta.eventsTotal : (snap.events || []).length);
      }
    } catch (e) {}
  }
  setInterval(refreshChrome, 2000);

  /* ---------------- domain focus tabs -------------------------------------- */
  var activeDomain = 'ALL', lastTabKey = '';
  function buildTabs() {
    var nav = $('#domain-tabs');
    if (!nav) return;
    var rows = [];
    try { rows = domainRowsData(); } catch (e) {}
    var names = ['ALL'].concat(rows.map(function (r) { return r.name; }));
    if (activeDomain !== 'ALL' && names.indexOf(activeDomain) < 0) activeDomain = 'ALL';
    nav.innerHTML = names.map(function (n) {
      return '<button type="button" class="dtab' + (n === activeDomain ? ' active' : '') +
        '" data-domain="' + escR(n) + '">' + escR(String(n).toUpperCase()) + '</button>';
    }).join('');
  }
  var tabsEl = $('#domain-tabs');
  if (tabsEl) tabsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.dtab');
    if (!b) return;
    activeDomain = b.dataset.domain;
    try {
      if (activeDomain === 'ALL') state.userHiddenDomains.clear();
      else {
        var all = domainRowsData().map(function (r) { return r.name; });
        state.userHiddenDomains.clear();
        all.forEach(function (n) { if (n !== activeDomain) state.userHiddenDomains.add(n); });
      }
    } catch (err) {}
    buildTabs();
    try { renderLayersPanel(); renderMapLayers(); renderGlobeEntities(); } catch (err) {}
  });
  setInterval(function () {
    try {
      var key = domainRowsData().map(function (r) { return r.name; }).join('|');
      if (key !== lastTabKey) { lastTabKey = key; buildTabs(); }
    } catch (e) {}
  }, 2500);
  buildTabs();

  /* ---------------- boards jump + region fly-to ---------------------------- */
  fetch('/api/boards').then(function (r) { return r.json(); }).then(function (j) {
    var sel = $('#board-jump');
    if (!sel) return;
    (j.boards || []).forEach(function (b) {
      var o = document.createElement('option');
      o.value = b.id;
      o.textContent = String(b.name || b.id).toUpperCase();
      sel.appendChild(o);
    });
  }).catch(function () {});
  var bj = $('#board-jump');
  if (bj) bj.addEventListener('change', function () {
    if (bj.value) location.href = '/board.html?id=' + encodeURIComponent(bj.value);
  });

  var placesCache = null;
  function loadPlaces() {
    if (placesCache) return Promise.resolve(placesCache);
    return fetch('/api/places').then(function (r) { return r.json(); }).then(function (j) {
      placesCache = j.places || [];
      return placesCache;
    }).catch(function () { return []; });
  }
  loadPlaces().then(function (ps) {
    var sel = $('#region-select');
    if (!sel) return;
    ps.filter(function (p) { return p.kind === 'region'; })
      .concat(ps.filter(function (p) { return p.kind === 'country'; }))
      .forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.name;
        o.textContent = p.name.toUpperCase();
        sel.appendChild(o);
      });
  });
  function flyToPlace(p) {
    var label = $('#top-region');
    if (label) label.textContent = p.name.toUpperCase();
    /* cesiumViewer/flyToLL are app.js closure locals — NOT visible from
       this script (the direct-access path silently never fired). The
       working route is app.js's exported __crucixGlobeCam (proven by
       every QA capture). */
    try {
      var alt = Math.min(9200000, Math.max(1200000, (p.radiusKm || 600) * 4200));
      if (window.__crucixGlobeCam) window.__crucixGlobeCam(p.lon, p.lat, alt);
      else if (typeof flyToLL === 'function') flyToLL(p.lat, p.lon, 5);
    } catch (e) {}
  }
  var rs = $('#region-select');
  if (rs) rs.addEventListener('change', function () {
    if (!rs.value) {
      var label = $('#top-region');
      if (label) label.textContent = 'GLOBAL';
      flyHomeOrWorld();
      return;
    }
    loadPlaces().then(function (ps) {
      var p = ps.filter(function (x) { return x.name === rs.value; })[0];
      if (p) flyToPlace(p);
    });
  });

  /* ---------------- ADVANCED SEARCH (Joshua item 13, Dec 28) ---------------
     Server-backed: GET /api/search indexes places, stories (snapshot +
     archive), boards, layers, cameras and every catalog in memory on the
     server. Grouped type-ahead tiles; selecting a result flies to it,
     opens it, enables it, or plays it, per type. Natural patterns like
     "cameras in Sanford" / "earthquakes today" resolve server-side.
     Recent searches (localStorage) show when the field is focused empty. */
  var sInput = $('#global-search'), sBox = $('#search-results'), sTimer = null;
  var srCache = {};
  var srSeq = 0;
  function closeSearch() { if (sBox) sBox.hidden = true; }
  function recentSearches() {
    try { return JSON.parse(localStorage.getItem('ci.recentSearches') || '[]'); } catch (e) { return []; }
  }
  function pushRecent(q) {
    if (!q) return;
    try {
      var r = recentSearches().filter(function (x) { return x !== q; });
      r.unshift(q);
      localStorage.setItem('ci.recentSearches', JSON.stringify(r.slice(0, 8)));
    } catch (e) {}
  }
  function showRecents() {
    var r = recentSearches();
    if (!r.length || !sBox) return;
    sBox.innerHTML = '<div class="sr-head">RECENT</div>' + r.map(function (q) {
      return '<button type="button" class="sr-row" data-kind="recent" data-q="' + escR(q) +
        '"><span class="sr-name">' + escR(q) + '</span><span class="sr-kind">recent</span></button>';
    }).join('');
    sBox.hidden = false;
  }
  function renderGroups(j) {
    srCache = {};
    var groups = (j && j.groups) || [];
    if (j && j.intent && j.intent.kind === 'near' && !groups.length) {
      sBox.innerHTML = '<div class="sr-empty">Nothing of that type within ' + (j.intent.radiusKm || 100) +
        ' km of ' + escR(j.intent.place.name) + '.</div>';
      sBox.hidden = false;
      return;
    }
    if (!groups.length) {
      sBox.innerHTML = '<div class="sr-empty">No matches in places, stories, boards, layers or catalogs.</div>';
      sBox.hidden = false;
      return;
    }
    sBox.innerHTML = groups.map(function (g) {
      return '<div class="sr-head">' + escR(g.label) + '</div>' + g.items.map(function (it) {
        srCache[it.id] = { group: g.type, item: it };
        return '<button type="button" class="sr-row" data-kind="' + escR(g.type) + '" data-sid="' + escR(it.id) +
          '"><span class="sr-name">' + escR(it.name) + '</span>' +
          (it.sub ? '<span class="sr-kind">' + escR(it.sub) + '</span>' : '') + '</button>';
      }).join('');
    }).join('');
    sBox.hidden = false;
  }
  function runSearch(qRaw) {
    var q = (qRaw || '').trim();
    if (!q) { closeSearch(); return; }
    /* GAP-5 (flow audit): show a Searching… state immediately — under a
       server stall the dropdown used to stay silently hidden and the
       search looked broken. Replaced when results/error arrive. */
    if (sBox) { sBox.innerHTML = '<div class="sr-empty">Searching…</div>'; sBox.hidden = false; }
    var seq = ++srSeq;
    fetch('/api/search?q=' + encodeURIComponent(q) + '&limit=6')
      .then(function (r) { return r.json(); })
      .then(function (j) { if (seq === srSeq) renderGroups(j); })
      .catch(function () {
        if (seq === srSeq) {
          sBox.innerHTML = '<div class="sr-empty">Search unavailable.</div>';
          sBox.hidden = false;
        }
      });
  }
  function flyToItem(it, altM) {
    if (!it || it.lat == null || it.lon == null) return;
    var label = $('#top-region');
    if (label && it.name) label.textContent = String(it.name).toUpperCase().slice(0, 42);
    try {
      if (window.__crucixGlobeCam) window.__crucixGlobeCam(it.lon, it.lat, altM || 420000);
      else if (typeof flyToLL === 'function') flyToLL(it.lat, it.lon, 7);
    } catch (e) {}
  }
  function enableLayerByName(match) {
    var lb = $('#layers-btn'), lp = $('#layers-panel');
    if (lb && lp && lp.hidden) lb.click();
    setTimeout(function () {
      var rows = $$('#layers-body .lp-row');
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].textContent.indexOf(match) >= 0) {
          var cb = rows[i].querySelector('input[type=checkbox]');
          if (cb && !cb.checked) cb.click();
          rows[i].scrollIntoView({ block: 'center' });
          rows[i].style.outline = '1px solid #f5a623';
          (function (r) { setTimeout(function () { r.style.outline = ''; }, 2600); })(rows[i]);
          return;
        }
      }
    }, 450);
  }
  function activateResult(entry) {
    var it = entry.item, ref = it.ref || {};
    pushRecent(sInput ? sInput.value.trim() : '');
    switch (entry.group) {
      case 'place':
        flyToPlace({ name: it.name, lat: it.lat, lon: it.lon, radiusKm: ref.radiusKm || 600 });
        break;
      case 'story': {
        /* findEvent/openEventDetail are app.js closure locals. The real
           path: click the story's own feed row — app.js's handler opens
           the detail. Fall back to flying to the story's location. */
        var rowEl = null;
        try { rowEl = ref.eventId ? document.querySelector('.feed-row[data-evid="' + ref.eventId + '"]') : null; } catch (e) {}
        if (rowEl) rowEl.click();
        else flyToItem(it, 900000);
        break;
      }
      case 'board':
      case 'route':
        if (ref.boardId) location.href = '/board.html?id=' + encodeURIComponent(ref.boardId);
        break;
      case 'layer':
        enableLayerByName(ref.match || it.name);
        break;
      case 'radio':
        if (window.CIBroadcast && ref.stream) {
          window.CIBroadcast.playRadio({ name: it.name, url_resolved: ref.stream, url: ref.stream, stream: ref.stream, homepage: ref.homepage, country: ref.country, tags: ref.tags });
        } else flyToItem(it, 420000);
        break;
      case 'tv':
        if (window.CIBroadcast && ref.stream) {
          window.CIBroadcast.playTv({ name: it.name, stream: ref.stream, logo: ref.logo, country: ref.country, news: ref.news });
        } else flyToItem(it, 420000);
        break;
      default:
        flyToItem(it, entry.group === 'camera' ? 260000 : 420000);
    }
    closeSearch();
    if (sInput) sInput.blur();
  }
  if (sInput) {
    sInput.addEventListener('input', function () {
      clearTimeout(sTimer);
      sTimer = setTimeout(function () { runSearch(sInput.value); }, 130);
    });
    sInput.addEventListener('focus', function () {
      if (!sInput.value.trim()) showRecents();
    });
    sInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSearch();
      if (e.key === 'Enter') {
        var first = sBox && sBox.querySelector('.sr-row');
        if (first) first.click();
      }
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#search-wrap')) closeSearch();
    });
  }
  if (sBox) sBox.addEventListener('click', function (e) {
    var row = e.target.closest('.sr-row');
    if (!row) return;
    if (row.dataset.kind === 'recent') {
      sInput.value = row.dataset.q;
      runSearch(row.dataset.q);
      return;
    }
    var entry = srCache[row.dataset.sid];
    if (entry) activateResult(entry);
  });

  /* ---------------- map-edge controls (Cesium) ------------------------------ */
  function viewer() {
    try { return (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null; } catch (e) { return null; }
  }
  function bindMc(id, fn) { var b = $(id); if (b) b.addEventListener('click', fn); }
  bindMc('#mc-zoom-in', function () {
    var v = viewer();
    if (v && window.Cesium) v.camera.zoomIn(v.camera.positionCartographic.height * 0.45);
  });
  bindMc('#mc-zoom-out', function () {
    var v = viewer();
    if (v && window.Cesium) v.camera.zoomOut(v.camera.positionCartographic.height * 0.45);
  });
  bindMc('#mc-reset', function () {
    flyHomeOrWorld();
    var label = $('#top-region');
    if (label) label.textContent = 'GLOBAL';
    var sel = $('#region-select');
    if (sel) sel.value = '';
  });
  bindMc('#mc-full', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  });

  /* ---------------- legend toggle ------------------------------------------ */
  var lgHead = $('#legend-head');
  if (lgHead) lgHead.addEventListener('click', function () {
    var lg = $('#legend');
    lg.classList.toggle('closed');
    $('#legend-chev').textContent = lg.classList.contains('closed') ? '▸' : '▾';
  });

  /* ---------------- LIVE LEGEND (Dec 28, Joshua 1:14 PM) --------------------
     The legend shows ONLY layers currently active. It is DERIVED from the
     same state the layers panel toggles use: every panel checkbox is
     rendered from that state (app.js layersOn for the core keys, each
     globe module's own `on` for its keys), so reading the checked boxes
     reads the state itself — no second list to drift. A toggle re-renders
     its panel section (mutation) and fires change; both rebuild the legend.
     Severity/cluster grammar rides the core events/clusters keys. */
  var LG_DOT = function (color) { return '<span class="lg-dot" style="background:' + color + '"></span>'; };
  var LG_GRAMMAR = [
    { t: function (a) { return a.has('core:events'); }, h: '<span class="lg-item">' + LG_DOT('#FF2E2E') + 'Critical</span><span class="lg-item">' + LG_DOT('#FF7A29') + 'High</span><span class="lg-item">' + LG_DOT('#E8B33C') + 'Medium</span><span class="lg-item">' + LG_DOT('rgba(127,206,240,.45)') + 'Low</span><span class="lg-item"><span class="lg-ring"></span>Alert ≥ 70</span>' },
    { t: function (a) { return a.has('core:clusters'); }, h: '<span class="lg-item"><span class="lg-badge">12</span>Cluster · n events</span>' },
    { t: function (a) { return a.has('core:aircraft'); }, h: '<span class="lg-item"><span class="lg-plane mil">✈</span>Military air</span>' },
    { t: function (a) { return a.has('core:civilAircraft'); }, h: '<span class="lg-item"><span class="lg-plane civ">✈</span>Civil air</span>' },
    { t: function (a) { return a.has('gc:routes'); }, h: '<span class="lg-item"><span class="lg-line"></span>Cable</span>' },
    { t: function (a) { return a.has('gc:landings'); }, h: '<span class="lg-item">' + LG_DOT('#7FCEF0') + 'Cable landings</span>' },
    { t: function (a) { return a.has('ga:prohibited') || a.has('ga:advisory') || a.has('ga:temporary'); }, h: '<span class="lg-item"><span class="lg-sw prohib"></span>Airspace closed / advisory</span>' },
    { t: function (a) { return a.has('gw:warnings'); }, h: '<span class="lg-item">' + LG_DOT('#FFB35C') + 'Weather warnings</span>' },
    { t: function (a) { return a.has('gw:outlooks'); }, h: '<span class="lg-item">' + LG_DOT('#F2C230') + 'Convective outlooks</span>' },
    { t: function (a) { return a.has('gw:lightning'); }, h: '<span class="lg-item">' + LG_DOT('#FFE066') + 'Lightning</span>' },
    { t: function (a) { return anyKey(a, 'sites:'); }, h: '<span class="lg-item">' + LG_DOT('#B8C4D4') + 'Sites &amp; catalogs</span>' },
    { t: function (a) { return anyKey(a, 'gs:'); }, h: '<span class="lg-item">' + LG_DOT('#E8B33C') + 'Space</span>' },
    { t: function (a) { return anyKey(a, 'lm:'); }, h: '<span class="lg-item">' + LG_DOT('#D97B29') + 'Landmarks</span>' },
    { t: function (a) { return a.has('uni:ranked'); }, h: '<span class="lg-item">' + LG_DOT('#F0C060') + 'Universities</span>' },
    { t: function (a) { return a.has('hum:camps'); }, h: '<span class="lg-item">' + LG_DOT('#34E0C8') + 'Camps &amp; sites</span>' },
    { t: function (a) { return a.has('wanted:markers'); }, h: '<span class="lg-item">' + LG_DOT('#FF7A29') + 'Most-wanted markers</span>' },
    { t: function (a) { return a.has('gi:health'); }, h: '<span class="lg-item">' + LG_DOT('#7FCEF0') + 'Internet health</span>' },
    { t: function (a) { return anyKey(a, 'rail:'); }, h: '<span class="lg-item">' + LG_DOT('#B79CED') + 'Rail / metro stations</span>' },
    { t: function (a) { return anyKey(a, 'energy:'); }, h: '<span class="lg-item">' + LG_DOT('#E8862E') + 'Energy</span>' },
    { t: function (a) { return a.has('gradar:radar'); }, h: '<span class="lg-item">' + LG_DOT('#4FA8D8') + 'Radar</span>' },
    { t: function (a) { return a.has('gradar:satellite'); }, h: '<span class="lg-item">' + LG_DOT('#B8C4CE') + 'Satellite IR</span>' },
    { t: function (a) { return a.has('gt:night'); }, h: '<span class="lg-item"><span class="lg-sw night"></span>Night shade</span>' },
    { t: function (a) { return a.has('pins:master'); }, h: '<span class="lg-item">' + LG_DOT('#FF7A29') + 'Your pins</span>' }
  ];
  function anyKey(a, pfx) { var found = false; a.forEach(function (k) { if (k.indexOf(pfx) === 0) found = true; }); return found; }
  function lgActiveSet() {
    var a = new Set(), body = $('#layers-body');
    if (!body) return a;
    body.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
      if (!cb.checked) return;
      var d = cb.dataset || {};
      if (d.kind === 'layer') a.add('core:' + d.key);
      else if (d.gcKey) a.add('gc:' + d.gcKey);
      else if (d.gaKey) a.add('ga:' + d.gaKey);
      else if (d.gsKey) a.add('gs:' + d.gsKey);
      else if (d.sitesKey) a.add('sites:' + d.sitesKey);
      else if (d.lmKey) a.add('lm:' + d.lmKey);
      else if (d.uniKey) a.add('uni:' + d.uniKey);
      else if (d.wantedKey) a.add('wanted:' + d.wantedKey);
      else if (d.humKey) a.add('hum:' + d.humKey);
      else if (d.giKey) a.add('gi:' + d.giKey);
      else if (d.gtKey) a.add('gt:' + d.gtKey);
      else if (d.gwKey) a.add('gw:' + d.gwKey);
      else if (d.gradarKey) a.add('gradar:' + d.gradarKey);
      else if (d.pinsKey) a.add('pins:' + d.pinsKey);
      else if (d.railToggle) a.add('rail:' + d.railToggle);
      else if (cb.classList.contains('lpe-fuel')) a.add('energy:fuel');
      else if (cb.id === 'lpe-links' || cb.id === 'lpe-pipes' || cb.id === 'lpe-labels') a.add('energy:' + cb.id);
    });
    return a;
  }
  var lgLastHtml = null;
  function rebuildLegend() {
    var body = $('#legend-body'); if (!body) return;
    var a = lgActiveSet();
    if (!a.size) return; /* panel not populated yet — keep the static fallback */
    var h = LG_GRAMMAR.filter(function (g) { return g.t(a); }).map(function (g) { return g.h; }).join('')
      || '<span class="lg-item">No layers active</span>';
    if (h !== lgLastHtml) { lgLastHtml = h; body.innerHTML = h; }
    window.__ciLegend = [...a]; /* QA readback hook */
  }
  window.CIRebuildLegend = rebuildLegend;
  (function wireLegend() {
    var body = $('#layers-body');
    if (body) new MutationObserver(function () { setTimeout(rebuildLegend, 30); }).observe(body, { childList: true, subtree: true });
    document.addEventListener('change', function (e) {
      if (e.target && e.target.closest && e.target.closest('#layers-body, #layer-switches')) setTimeout(rebuildLegend, 60);
    }, true);
    [1200, 3500, 8000, 15000].forEach(function (ms) { setTimeout(rebuildLegend, ms); });
  })();

  /* ---------------- rail BRIEF card ----------------------------------------- */
  function renderBrief(j) {
    var el = $('#rail-brief');
    if (!el) return;
    if (!j) {
      el.innerHTML = '<div class="rb-head">BRIEF</div><div class="rb-line dim">Brief unavailable right now.</div>';
      return;
    }
    var ch = ((j.boardUpdate && j.boardUpdate.changes) || []).slice(0, 3);
    var ih = typeof j.internetHealth === 'string' ? j.internetHealth
      : (j.internetHealth && j.internetHealth.line) || '';
    el.innerHTML =
      '<div class="rb-head"><span>BRIEF — AGENT SYNTHESIS</span><span class="rb-when mono">' + escR(fmtClock(j.generatedAt)) + '</span></div>' +
      (j.headline ? '<div class="rb-line">' + escR(j.headline) + '</div>' : '') +
      '<div class="rb-line"><span class="rb-k">DIRECTION</span> ' + escR(j.direction || '—') +
        (j.directionNote ? ' — ' + escR(j.directionNote) : '') + '</div>' +
      ch.map(function (c) {
        return '<div class="rb-line"><span class="rb-k">' + escR(String(c.country || '').toUpperCase()) + '</span> ' +
          escR(c.from || '') + ' → ' + escR(c.to || '') +
          (c.reason ? ' — ' + escR(String(c.reason).slice(0, 140)) : '') + '</div>';
      }).join('') +
      (ih ? '<div class="rb-line"><span class="rb-k">INTERNET</span> ' + escR(ih.replace(/^Internet:\s*/, '')) + '</div>' : '');
  }
  function loadBrief() {
    /* Item 14: /api/brief has always accepted ?since=<ms duration>; pass
       the active range so the synthesis covers the same window as the
       feed and globe. No param = the server's own default window. */
    var url = '/api/brief' + (timeWinMs ? '?since=' + timeWinMs : '');
    fetch(url).then(function (r) { return r.json(); }).then(renderBrief)
      .catch(function () { renderBrief(null); });
  }
  loadBrief();
  setInterval(loadBrief, 60000);

  /* The rail is a permanent floating card: open it on load, and stop the
     sheet-coordination from closing it when the detail/layers sheets open —
     those sheets float OVER the rail (higher z), the rail stays. The TODAY
     button itself still toggles the rail via panels-loader's own logic. */
  function openRail() {
    var p = $('#today-panel'), b = $('#today-btn');
    if (p && p.hidden && b) b.click();
  }
  setTimeout(openRail, 900);
  setTimeout(openRail, 2200);
  setTimeout(openRail, 4000);
  try { window.CICloseToday = function () {}; } catch (e) {}

  /* ---------------- layers panel: search filter + info popovers ------------- */
  var MODULE_INFO = {
    'ga-lp-sec': ['Airspace', 'Published airspace restrictions — prohibited and advisory areas from EASA CZIB and FAA notices, drawn at country granularity and labeled as such. Temporary restrictions appear only while in force.', 'Catalog · airspace harvest'],
    'gc-lp-sec': ['Submarine cables', 'TeleGeography’s published cable routes — schematic paths, not exact seabed routes — plus landing points. Lines fade to a hairline at globe distance by design.', 'Catalog · 735 cables'],
    'gi-lp-sec': ['Internet outages', 'IODA country outage states from BGP, active probing and telescope signals. A state means those signals dropped — it is not a census of users.', 'Live · per sweep'],
    'gm-lp-sec': ['Measure', 'Distance and range-ring tool for the globe. Points you place are operator data — they survive view changes and surface switches.', 'Tool'],
    'gmk-lp-sec': ['Markup', 'Pen, highlighter, arrows and text notes drawn on the map. Stroke width is stored in ground meters, so ink stays true at any zoom. Markup pauses the field planner while active.', 'Tool · saved server-side'],
    'gradar-lp-sec': ['Weather radar', 'Animated precipitation radar: RainViewer first, Iowa State NEXRAD WMS as the keyless fallback. The chip on the map says which source is live.', 'Live · minutes'],
    'gs-lp-sec': ['Space', 'Tracked satellites, SatNOGS ground stations and spaceports. Classes with no data from this network show empty — never faked.', 'Catalog · TLE epoch in panel'],
    'gt-lp-sec': ['Day / night', 'The solar terminator, computed from NOAA solar math. The night shade is an imagery layer — it can never dim a marker.', 'Computed · live'],
    'gw-lp-sec': ['Severe weather', 'NWS, SPC and NHC severe-weather polygons with expiry enforced. Lightning has no lawful keyless source and is honestly absent.', 'Live · per sweep'],
    'hum-lp-sec': ['Humanitarian', 'UNHCR displacement figures — each stored with its own date — and published camp locations discovered via HDX.', 'Catalog · harvest'],
    'lm-lp-sec': ['Landmarks', 'Embassies and consulates at scale, plus a famous-places tier: wonders, volcanoes, caves, crossings, curiosities.', 'Catalog · OSM + Wikidata + seeds'],
    'pins-lp-sec': ['Your pins', 'Places you pinned, in your lists. Pins are your data — never events, never scored — and round-trip to the same store the boards use.', 'Your data · saved'],
    'sites-lp-sec': ['Sites', 'Four catalogs in one section: ancient and megalithic sites, military installations, major science facilities, and bunkers / missile sites — each with its own toggles inside.', 'Catalog · harvest'],
    'uni-lp-sec': ['Universities', 'Institutions worldwide. The globe shows the ranked top-200 tier in gold; the full catalog lives on the boards.', 'Catalog · weekly'],
    'radio-lp-sec': ['Listen — live radio', 'Live radio stations from the Radio Browser community database (working stations only). The globe dots the geo-located subset as place clusters — click one to list and play its stations. Stations without published coordinates are never placed; they live in the LISTEN search. WATCH opens the iptv-org TV catalog: channels are watched in a panel, never dotted at invented locations.', 'Catalog · weekly'],
    'wanted-lp-sec': ['Most wanted', 'FBI, Interpol and partner most-wanted lists. A location is shown only where the source states one, at the source’s own granularity.', 'Catalog · harvest'],
    'lp-energy': ['Energy', 'Power plants by fuel with capacity, named interconnectors and pipelines. Board fills — turbines, solar farms, grid lines — come from OpenStreetMap.', 'Catalog · WRI GPPD + OSM']
  };
  var ROW_INFO = {
    events: ['Events', 'The fused event pool: every live source’s reports, scored 0–100 and threaded into stories. A dot’s fill color is its severity.', 'Live · per sweep'],
    clusters: ['Clusters', 'Nearby events grouped into one count badge at globe distance. The badge number is the server-computed cluster size.', 'Live · per sweep'],
    routes: ['Connections', 'Arcs linking related events across places — shared story threads in the fusion pool.', 'Live · per sweep'],
    aircraft: ['Military aircraft', 'Military flights merged from airplanes.live and adsb.lol, orange glyph sized by aircraft class. Older than 15 minutes renders faded; older than 45 is dropped.', 'Live · minutes'],
    civilAircraft: ['Civil aircraft', 'Civil traffic merged from OpenSky and airplanes.live, deduplicated by ICAO hex.', 'Live · minutes'],
    posture: ['Country posture', 'Per-country posture — AT WAR through STABLE — computed from the event pool with hysteresis. Transitions are logged.', 'Computed · per sweep'],
    graticule: ['Graticule', 'Latitude and longitude grid lines on the globe.', 'Display']
  };
  function infoForRow(row) {
    var wrap = row.closest('div[id]');
    if (wrap && MODULE_INFO[wrap.id]) return MODULE_INFO[wrap.id];
    var cb = row.querySelector('input[type="checkbox"]');
    if (cb) {
      var kind = cb.dataset.kind, key = cb.dataset.key;
      if (kind === 'layer' && ROW_INFO[key]) return ROW_INFO[key];
      if (kind === 'domain') return ['Domain filter', 'Show or hide every event in this domain. The agent can also hide domains from the stage — those rows carry an AGENT-HIDDEN tag, and the two choices never overwrite each other.', 'Live · per sweep'];
      if (kind === 'sev') return ['Severity filter', 'Show or hide events in this severity band. Bands derive from the fusion score: critical 80+, high 70+, medium 40+, low below that.', 'Live · per sweep'];
      if (kind === 'source' || kind === 'packgroup') return ['Source', 'One ingestion source or feed pack. The dot is live status: green ok · amber stale · red error · gray gated. The count is items in the current snapshot.', 'Live · per sweep'];
    }
    return ['Layer', 'One of the map’s data layers. Everything that was toggleable before this revamp is still toggleable here — this panel is the single home for layer switches.', ''];
  }
  function showLayerInfo(row) {
    var pop = $('#layer-info-pop');
    if (!pop) return;
    var info = infoForRow(row);
    var nameEl = row.querySelector('span:not(.cnt):not(.dot)');
    var label = nameEl ? nameEl.textContent.trim() : info[0];
    var cnt = row.querySelector('.cnt');
    pop.innerHTML =
      '<div class="lip-head"><span>' + escR(label) + '</span><button type="button" id="lip-close" aria-label="Close layer info">×</button></div>' +
      '<div class="lip-what">' + escR(info[1]) + '</div>' +
      '<div class="lip-meta mono">' + escR(info[2]) + (cnt ? ' · NOW: ' + escR(cnt.textContent.trim()) : '') + '</div>';
    pop.hidden = false;
    var c = $('#lip-close');
    if (c) c.addEventListener('click', function () { pop.hidden = true; });
  }
  function decorateLayers() {
    var body = $('#layers-body');
    if (!body) return;
    $$('#layers-body .lp-row').forEach(function (row) {
      if (row.querySelector('.lp-info-btn')) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lp-info-btn';
      btn.textContent = 'i';
      btn.setAttribute('aria-label', 'About this layer');
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        showLayerInfo(row);
      });
      row.appendChild(btn);
    });
  }
  var layersBody = $('#layers-body');
  if (layersBody) {
    new MutationObserver(decorateLayers).observe(layersBody, { childList: true });
    decorateLayers();
  }
  var lsInput = $('#layers-search');
  if (lsInput) lsInput.addEventListener('input', function () {
    var body = $('#layers-body');
    if (!body) return;
    var q = lsInput.value.trim().toLowerCase();
    $$('#layers-body .lp-row').forEach(function (r) {
      r.style.display = (!q || r.textContent.toLowerCase().indexOf(q) >= 0) ? '' : 'none';
    });
    /* app.js's own section headers are siblings of their rows: a header stays
       only while a visible row follows it before the next header. */
    var kids = Array.prototype.slice.call(body.children);
    kids.forEach(function (el, i) {
      if (!el.classList || !el.classList.contains('lp-sec')) return;
      var vis = false;
      for (var j = i + 1; j < kids.length; j++) {
        var n = kids[j];
        if (n.classList && n.classList.contains('lp-sec')) break;
        if (n.classList && n.classList.contains('lp-row') && n.style.display !== 'none') { vis = true; break; }
        if (n.querySelector && Array.prototype.slice.call(n.querySelectorAll('.lp-row')).some(function (r) { return r.style.display !== 'none'; })) { vis = true; break; }
      }
      el.style.display = (vis || !q) ? '' : 'none';
    });
    /* module sections are wrapper divs: hide the wrapper when all rows hide */
    $$('#layers-body > div[id]').forEach(function (w) {
      var rows = w.querySelectorAll('.lp-row');
      if (rows.length) {
        w.style.display = (Array.prototype.slice.call(rows).some(function (r) { return r.style.display !== 'none'; }) || !q) ? '' : 'none';
      }
    });
  });
})();
