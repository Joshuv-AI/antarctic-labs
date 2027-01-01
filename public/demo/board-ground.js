'use strict';
/* BOARD GROUND (2026-12-30) — AlphaEarth ground intelligence on the flat
 * board, per the operator's locked mock selections (alphaearth-mocks INDEX):
 *   D1-C  "Ground change" layer in the Layers panel (NEW tag) + a
 *         bottom-centre TIMELINE SCRUBBER over the year pairs.
 *   D2-C  the pack (region) panel: change score + surface movement in
 *         one panel; its surface section takes the D3-B form —
 *   D3-B  four mini donuts (water / forest / built-up / farmland).
 *   D4-B  a GROUND Δ badge on the drifted WATCHLIST row, expanding in
 *         place, with the Pro delivery gate stated in the expansion.
 *   D5-A  "Find ground like this" in the map point context menu
 *         (right-click / long-press), AlphaEarth-tagged; results as
 *         numbered pins + a ranked GROUND LIKE THIS tile.
 * Data: /api/ground/* (src/navground.js packs). No packs = this module
 * removes its tiles and stays silent — the feature is off, honestly.
 * Cadence is ANNUAL and every surface says so. Credit rides the layer
 * footnote, the panels, and the overlay sources' attribution (which
 * feeds the map's own attribution control).
 */
(function () {
  var CREDIT = 'AlphaEarth Foundations Satellite Embedding dataset — Google / Google DeepMind (CC BY 4.0)';
  var S = {
    packs: [], bySlug: {}, pairIdx: -1, pairs: [],
    on: false, map: null, mapHooked: false,
    panelSlug: null, drifts: [], watch: [], simMarkers: [],
    playTimer: null, menuEl: null, menuPoint: null,
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pairLabel(pr) { return pr.from + ' → ' + pr.to; }
  function pairShort(pr) { return String(pr.from).slice(2) + '→' + String(pr.to).slice(2); }
  function curPair() { return S.pairs[S.pairIdx] || null; }
  function areaHa(bb) {
    var midLat = (bb.s + bb.n) / 2;
    var hM = (bb.n - bb.s) * 110570, wM = (bb.e - bb.w) * 111320 * Math.cos(midLat * Math.PI / 180);
    return Math.round(hM * wM / 10000);
  }
  function fmtHa(h) { return h >= 100 ? Math.round(h).toLocaleString('en-US') : (Math.round(h * 10) / 10); }

  /* ---------------- Layers panel section (BoardPins hook pattern) -------- */
  function layerHtml() {
    if (!S.packs.length) return '';
    var pr = curPair();
    var h = '<div class="ml-group">GROUND — ANNUAL SATELLITE</div>';
    h += '<label class="ml-row' + (S.on ? '' : ' off') + '"><input type="checkbox" data-groundlayer' + (S.on ? ' checked' : '') + '>' +
      '<span class="ml-ic" style="background:#E8B33C"></span><span class="ml-name">Ground change</span>' +
      '<span class="ground-new">NEW</span><span class="ml-count">' + S.packs.length + (S.packs.length === 1 ? ' area' : ' areas') + '</span></label>';
    if (pr) {
      h += '<div class="ground-note">GROUND CHANGE ' + pr.from + ' → ' + pr.to + ' · ANNUAL SATELLITE ANALYSIS<br>Source: AlphaEarth Foundations</div>';
    }
    return h;
  }
  function wireLayer(root) {
    var input = root.querySelector('input[data-groundlayer]');
    if (input) input.onchange = function () { setOn(input.checked); };
  }

  /* ---------------- Map overlays ------------------------------------------ */
  function firstSymbolId(map) {
    try {
      var layers = map.getStyle().layers || [];
      for (var i = 0; i < layers.length; i++) if (layers[i].type === 'symbol') return layers[i].id;
    } catch (e) { /* style not ready */ }
    return undefined;
  }
  function overlayUrl(pack, pr) { return '/api/ground/packs/' + encodeURIComponent(pack.slug) + '/change/' + pr.from + '-' + pr.to + '.png'; }
  function addPackLayers(map, pack) {
    var pr = curPair(); if (!pr) return;
    var sid = 'ground-' + pack.slug;
    var bb = pack.bbox;
    var coords = [[bb.w, bb.n], [bb.e, bb.n], [bb.e, bb.s], [bb.w, bb.s]];
    try {
      if (!map.getSource(sid)) {
        map.addSource(sid, { type: 'image', url: overlayUrl(pack, pr), coordinates: coords, attribution: CREDIT });
        map.addLayer({ id: sid, type: 'raster', source: sid, paint: { 'raster-opacity': 0.88 } }, firstSymbolId(map));
      }
      var bid = sid + '-edge';
      if (!map.getSource(bid)) {
        map.addSource(bid, { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[
          [bb.w, bb.s], [bb.e, bb.s], [bb.e, bb.n], [bb.w, bb.n], [bb.w, bb.s]]] } } });
        map.addLayer({ id: bid, type: 'line', source: bid, paint: { 'line-color': '#7FD4E6', 'line-width': 1.4, 'line-dasharray': [4, 3], 'line-opacity': 0.8 } }, firstSymbolId(map));
      }
      setLayerVis(map, pack, S.on);
    } catch (e) { console.error('ground layer:', e); }
  }
  function setLayerVis(map, pack, on) {
    var vis = on ? 'visible' : 'none';
    for (const id of ['ground-' + pack.slug, 'ground-' + pack.slug + '-edge']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
    }
  }
  function applyPair() {
    var map = S.map, pr = curPair(); if (!map || !pr) return;
    for (const pack of S.packs) {
      var sid = 'ground-' + pack.slug;
      var src = map.getSource(sid);
      if (src && src.updateImage) { try { src.updateImage({ url: overlayUrl(pack, pr) }); } catch (e) { /* older engine: layer swap below */ } }
      else if (src) { // fallback: rebuild the source in place
        var wasVis = S.on;
        if (map.getLayer(sid)) map.removeLayer(sid);
        map.removeSource(sid);
        addPackLayers(map, pack); setLayerVis(map, pack, wasVis);
      }
    }
    renderScrubber(); renderPanel();
    // the layers-panel footnote follows the pair
    var note = document.querySelector('.ground-note');
    if (note) note.innerHTML = 'GROUND CHANGE ' + pr.from + ' → ' + pr.to + ' · ANNUAL SATELLITE ANALYSIS<br>Source: AlphaEarth Foundations';
  }
  function hookMap() {
    if (S.mapHooked) return;
    var map = window.__boardMap;
    if (!map) return;
    S.map = map; S.mapHooked = true;
    var start = function () {
      for (const pack of S.packs) addPackLayers(map, pack);
      map.on('moveend', function () { syncActiveFromCenter(); });
      map.on('click', function (e) {
        hideMenu();
        if (!S.on) return;
        var p = packAt(e.lngLat.lat, e.lngLat.lng);
        if (p) { S.panelSlug = p.slug; renderPanel(); renderScrubber(); showTile('tile-board-ground'); }
      });
      map.on('contextmenu', function (e) { e.preventDefault(); openMenu(e.lngLat, e.point); });
      var pressTimer = null, pressPoint = null;
      map.on('touchstart', function (e) {
        if (!e.originalEvent || e.originalEvent.touches.length !== 1) return;
        pressPoint = e.lngLat;
        var pt = e.point;
        pressTimer = setTimeout(function () { openMenu(pressPoint, pt); }, 550);
      });
      var cancel = function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
      map.on('touchend', cancel); map.on('touchmove', cancel); map.on('dragstart', hideMenu);
      syncActiveFromCenter();
    };
    if (map.loaded && map.loaded()) start(); else map.once('load', start);
  }
  function packAt(lat, lon) {
    for (const p of S.packs) { var b = p.bbox; if (lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e) return p; }
    return null;
  }
  function syncActiveFromCenter() {
    if (!S.map) return;
    var c = S.map.getCenter();
    var p = packAt(c.lat, c.lng);
    if (p && p.slug !== S.panelSlug) { S.panelSlug = p.slug; renderPanel(); renderScrubber(); }
  }

  /* ---------------- Timeline scrubber (D1-C) ------------------------------- */
  function ensureScrubber() {
    var el = document.getElementById('ground-scrub');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ground-scrub'; el.hidden = true;
    document.body.appendChild(el);
    return el;
  }
  function renderScrubber() {
    var el = ensureScrubber();
    var pr = curPair();
    el.hidden = !S.on || !pr;
    if (el.hidden) { stopPlay(); return; }
    var pack = S.bySlug[S.panelSlug] || S.packs[0];
    var score = pack && pack.scores ? pack.scores[pr.from + '-' + pr.to] : null;
    var ticks = S.pairs.map(function (p, i) {
      return '<span class="gs-tick' + (i === S.pairIdx ? ' on' : '') + '" data-pair="' + i + '">' + pairShort(p) + '</span>';
    }).join('');
    el.innerHTML =
      '<div class="gs-top"><button type="button" class="gs-play" aria-label="Play year pairs">' + (S.playTimer ? '❚❚' : '▶') + '</button>' +
      '<span class="gs-label">' + pr.from + ' → ' + pr.to + (score != null ? ' · ' + esc(pack.name.toUpperCase()) + ' CHANGE SCORE ' + score : '') + '</span></div>' +
      '<input type="range" class="gs-range" min="0" max="' + (S.pairs.length - 1) + '" step="1" value="' + S.pairIdx + '" aria-label="Year pair">' +
      '<div class="gs-ticks">' + ticks + '</div>' +
      '<div class="gs-cadence">GROUND CHANGE ' + pr.from + ' → ' + pr.to + ' · ANNUAL SATELLITE ANALYSIS</div>';
    el.querySelector('.gs-play').onclick = togglePlay;
    var range = el.querySelector('.gs-range');
    range.oninput = function () { S.pairIdx = Number(range.value); stopPlay(); applyPair(); };
    el.querySelectorAll('.gs-tick').forEach(function (tk) {
      tk.onclick = function () { S.pairIdx = Number(tk.dataset.pair); stopPlay(); applyPair(); };
    });
  }
  function togglePlay() {
    if (S.playTimer) { stopPlay(); renderScrubber(); return; }
    if (S.pairIdx >= S.pairs.length - 1) S.pairIdx = 0;
    S.playTimer = setInterval(function () {
      if (S.pairIdx >= S.pairs.length - 1) { stopPlay(); renderScrubber(); return; }
      S.pairIdx++; applyPair();
    }, 1500);
    renderScrubber();
  }
  function stopPlay() { if (S.playTimer) { clearInterval(S.playTimer); S.playTimer = null; } }

  /* ---------------- Pack panel (D2-C + D3-B donuts) ------------------------- */
  function showTile(id) { var sh = document.getElementById(id); if (sh) { sh.style.display = ''; sh.classList.remove('tile-min'); } }
  function donut(cls, share, delta) {
    var C = 2 * Math.PI * 26;
    var arc = Math.max(0, Math.min(100, share)) / 100 * C;
    var dTxt = delta == null ? '' : (delta > 0 ? '+' + delta.toFixed(1) : delta < 0 ? '−' + Math.abs(delta).toFixed(1) : '±0.0') + ' pts';
    var dCls = delta == null ? '' : delta > 0 ? ' up' : delta < 0 ? ' down' : '';
    return '<div class="gd-donut"><svg viewBox="0 0 64 64" width="64" height="64">' +
      '<circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="7"/>' +
      '<circle cx="32" cy="32" r="26" fill="none" stroke="' + cls.color + '" stroke-width="7" stroke-linecap="butt" ' +
      'stroke-dasharray="' + arc.toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 32 32)"/>' +
      '<text x="32" y="36" text-anchor="middle" class="gd-donut-num">' + Math.round(share) + '%</text></svg>' +
      '<div class="gd-donut-name">' + esc(cls.name) + '</div>' +
      '<div class="gd-donut-delta' + dCls + '">' + dTxt + '</div></div>';
  }
  var CLASS_COLORS = { water: '#3E8FBF', forest: '#4CAF7D', 'built-up': '#C9CDD4', farmland: '#B7C24A' };
  function renderPanel() {
    var body = document.getElementById('ground-body');
    if (!body) return;
    var pack = S.bySlug[S.panelSlug] || S.packs[0];
    var pr = curPair();
    if (!pack || !pr) { body.innerHTML = '<div class="cost-note">No ground packs loaded.</div>'; return; }
    var key = pr.from + '-' + pr.to;
    var score = pack.scores ? pack.scores[key] : null;
    var band = pack.scoreBands ? pack.scoreBands[key] : null;
    var h = '<div class="gd-name">' + esc(pack.name) + '</div>';
    h += '<div class="gd-sub">GROUND PACK · ' + esc(pack.country || '') + ' · ' + fmtHa(areaHa(pack.bbox)) + ' HA</div>';
    h += '<div class="gd-score-row"><span class="gd-score">' + (score != null ? score : '—') + '</span>' +
      '<span class="gd-score-lab">/ 100<br>CHANGE SCORE</span>' +
      (band ? '<span class="gd-band">' + esc(band) + '</span>' : '') + '</div>';
    // surface movement (D3-B donuts inside the D2-C panel)
    var surf = pack.surface;
    if (surf && surf.classes && surf.shares) {
      var shB = surf.shares[String(pr.to)] || {}, shA = surf.shares[String(pr.from)] || {};
      h += '<div class="gd-sec">SURFACE MIX · ' + pr.to + ' · MOVEMENT VS ' + pr.from + '</div><div class="gd-donuts">';
      var moves = [];
      for (const cls of surf.classes) {
        var share = shB[cls.id] || 0;
        var delta = (shB[cls.id] || 0) - (shA[cls.id] || 0);
        moves.push({ name: cls.name, delta: delta });
        h += donut({ name: cls.name, color: CLASS_COLORS[cls.id] || '#8FA3B8' }, share, Math.round(delta * 10) / 10);
      }
      h += '</div>';
      moves.sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta); });
      var top = moves[0], neg = moves.filter(function (m) { return m.delta < 0; }).sort(function (a, b) { return a.delta - b.delta; })[0];
      if (top && Math.abs(top.delta) >= 0.05) {
        h += '<div class="gd-verdict">' + esc(top.name) + ' moved the most (' + (top.delta > 0 ? '+' : '−') + Math.abs(top.delta).toFixed(1) + ' pts)' +
          (neg && neg !== top ? '; ' + esc(neg.name.toLowerCase()) + ' fell the most (' + neg.delta.toFixed(1) + ' pts).' : '.') + '</div>';
      }
    }
    // top changed spots for the pair (panel content, per spec — not a board tile)
    var spots = (pack.spots && pack.spots[key]) || [];
    if (spots.length) {
      h += '<div class="gd-sec">TOP CHANGED SPOTS · TAP TO FLY</div>';
      for (const sp of spots.slice(0, 4)) {
        h += '<button type="button" class="gd-spot" data-lat="' + sp.lat + '" data-lon="' + sp.lon + '">' +
          '<span class="gd-spot-rank">' + sp.rank + '</span><span class="gd-spot-main">Δ ' + sp.delta + ' · ' + fmtHa(sp.hectares) + ' ha</span>' +
          '<span class="gd-spot-peak">peak ' + sp.peak + '</span></button>';
      }
    }
    h += '<div class="gd-foot">GROUND CHANGE ' + pr.from + ' → ' + pr.to + ' · ANNUAL SATELLITE ANALYSIS<br>' + CREDIT + '</div>';
    body.innerHTML = h;
    body.querySelectorAll('.gd-spot').forEach(function (b) {
      b.onclick = function () { if (S.map) S.map.flyTo({ center: [Number(b.dataset.lon), Number(b.dataset.lat)], zoom: Math.max(S.map.getZoom(), 14) }); };
    });
  }

  /* ---------------- Watchlist tile + drift badge (D4-B) ---------------------- */
  function renderWatch() {
    var body = document.getElementById('ground-watch-body');
    if (!body) return;
    var driftByCountry = {};
    for (const d of S.drifts) if (d.country) driftByCountry[d.country] = d;
    var h = '<div class="gd-watch-head"><span>WATCHLIST</span><span class="gd-watch-count">' + S.watch.length + ' PLACES</span></div>';
    if (!S.watch.length) h += '<div class="cost-note">Watchlist is empty.</div>';
    for (const w of S.watch) {
      var d = driftByCountry[w.place];
      h += '<div class="gd-wrow"><span class="gd-wname">' + esc(w.place) + '</span>';
      if (d && d.overThreshold) {
        h += '<button type="button" class="gd-badge" data-country="' + esc(w.place) + '">GROUND Δ</button></div>';
        h += '<div class="gd-wexp" data-exp="' + esc(w.place) + '" hidden>' +
          '<strong>Ground drift, ' + d.pair.from + ' → ' + d.pair.to + ':</strong> ' +
          (d.topClassMove ? esc(d.topClassMove.name.toLowerCase()) + ' ' + (d.topClassMove.deltaPts > 0 ? '+' : '') + d.topClassMove.deltaPts + ' pts in ' + esc(d.placeName) : 'fingerprint moved Δ ' + d.delta + ' in ' + esc(d.placeName)) +
          (d.topSpot ? ' — largest change Δ ' + d.topSpot.delta + ' over ' + fmtHa(d.topSpot.hectares) + ' ha.' : '.') +
          '<div class="gd-gate">DELIVERED ALERTS · PRO · free tier sees it here on the dashboard only.</div></div>';
      } else if (d) {
        h += '<span class="gd-wstat">GROUND Δ ' + d.delta + ' · BELOW THRESHOLD</span></div>';
      } else {
        h += '<span class="gd-wstat">WATCHING</span></div>';
      }
    }
    body.innerHTML = h;
    body.querySelectorAll('.gd-badge').forEach(function (b) {
      b.onclick = function () {
        var exp = body.querySelector('[data-exp="' + b.dataset.country.replace(/"/g, '') + '"]');
        if (exp) exp.hidden = !exp.hidden;
      };
    });
  }

  /* ---------------- Context menu + similar ground (D5-A) ---------------------- */
  function hideMenu() { if (S.menuEl) { S.menuEl.remove(); S.menuEl = null; } }
  /* UI-3 M6 coordination (FLYTO-PATCH, UI-2 adoption, 2026-12-31): the
     dossier gesture (double-right-click / long-press, board.js) fires
     'ci-dossier' — the dossier wins the second click, so any ground
     context menu the first click opened closes here. */
  window.addEventListener('ci-dossier', hideMenu);
  async function openMenu(lngLat, point) {
    hideMenu();
    var pack = packAt(lngLat.lat, lngLat.lng);
    if (!pack) return; // outside packed ground: the AlphaEarth row is absent, menu with it
    var cls = null, year = pack.years[pack.years.length - 1];
    try {
      var r = await fetch('/api/ground/at?lat=' + lngLat.lat + '&lon=' + lngLat.lng);
      if (r.ok) { var j = await r.json(); cls = j.surfaceClass; }
    } catch (e) { /* class line degrades to coordinates only */ }
    var el = document.createElement('div');
    el.className = 'ground-menu';
    var latTxt = Math.abs(lngLat.lat).toFixed(4) + '° ' + (lngLat.lat >= 0 ? 'N' : 'S');
    var lonTxt = Math.abs(lngLat.lng).toFixed(4) + '° ' + (lngLat.lng >= 0 ? 'E' : 'W');
    el.innerHTML = '<div class="gm-head">' + latTxt + ' · ' + lonTxt + (cls ? ' · ' + esc(cls.toUpperCase()) : '') + '</div>' +
      (window.BoardPins ? '<button type="button" class="gm-row" data-act="pin">◎ Drop a pin</button>' : '') +
      '<button type="button" class="gm-row gm-find" data-act="find">◐ Find ground like this <span class="gm-tag">ALPHAEARTH</span></button>' +
      (pack.country ? '<button type="button" class="gm-row" data-act="watch">☆ Watch ' + esc(pack.country) + '</button>' : '');
    document.body.appendChild(el);
    var x = Math.min(point.x, window.innerWidth - 270), y = Math.min(point.y, window.innerHeight - 240);
    el.style.left = Math.max(8, x) + 'px'; el.style.top = Math.max(8, y) + 'px';
    S.menuEl = el; S.menuPoint = { lat: lngLat.lat, lon: lngLat.lng };
    el.querySelectorAll('.gm-row').forEach(function (row) {
      row.onclick = async function () {
        var act = row.dataset.act, pt = S.menuPoint;
        hideMenu();
        if (act === 'pin' && window.BoardPins) { try { BoardPins.addAt(pt.lat, pt.lon); } catch (e) { /* pins module decides */ } }
        if (act === 'watch' && pack.country) {
          try { await fetch('/api/control/watchlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ add: { place: pack.country } }) }); loadWatch(); } catch (e) { /* watchlist refresh shows the truth */ }
        }
        if (act === 'find') runSimilar(pt.lat, pt.lon);
      };
    });
    setTimeout(function () { document.addEventListener('pointerdown', function h(ev) { if (S.menuEl && !S.menuEl.contains(ev.target)) { hideMenu(); document.removeEventListener('pointerdown', h); } }); }, 0);
  }
  function clearSim() {
    for (const m of S.simMarkers) { try { m.remove(); } catch (e) { /* already gone */ } }
    S.simMarkers = [];
  }
  async function runSimilar(lat, lon) {
    var body = document.getElementById('ground-sim-body');
    if (!body) return;
    showTile('tile-board-ground-sim');
    body.innerHTML = '<div class="cost-note">Searching packed ground…</div>';
    var out;
    try {
      var r = await fetch('/api/ground/similar?lat=' + lat + '&lon=' + lon + '&limit=6');
      out = await r.json();
      if (!r.ok) throw new Error(out.reason || out.error || 'no match');
    } catch (e) {
      body.innerHTML = '<div class="cost-note">' + esc(e.message) + '</div>';
      return;
    }
    clearSim();
    var h = '<div class="gd-watch-head"><span>GROUND LIKE THIS</span><span class="gd-watch-count">' + out.matches.length + ' MATCHES</span></div>';
    h += '<div class="gd-sim-sub">From ' + esc(out.query.packName) + ' — ranked by fingerprint similarity.</div>';
    for (const m of out.matches) {
      h += '<button type="button" class="gd-simrow" data-lat="' + m.lat + '" data-lon="' + m.lon + '">' +
        '<span class="gd-simrank">' + m.rank + '</span><span class="gd-sim-main"><strong>' + esc(m.packName) + '</strong>' +
        '<span class="gd-sim-note">' + esc(m.surfaceClass || 'Unclassified surface') + ' · ' + m.lat.toFixed(4) + ', ' + m.lon.toFixed(4) + '</span></span>' +
        '<span class="gd-sim-pct">' + m.similarity + '%</span></button>';
    }
    h += '<div class="gd-foot">SIMILARITY OVER ANNUAL SATELLITE FINGERPRINTS · ' + out.year + ' · ALPHAEARTH<br>' + CREDIT + '</div>';
    body.innerHTML = h;
    if (S.map && window.maplibregl) {
      for (const m of out.matches) {
        var pin = document.createElement('div');
        pin.className = 'gd-pin'; pin.innerHTML = '<span>' + m.rank + '</span>';
        var mk = new maplibregl.Marker({ element: pin }).setLngLat([m.lon, m.lat]).addTo(S.map);
        S.simMarkers.push(mk);
      }
    }
    body.querySelectorAll('.gd-simrow').forEach(function (b) {
      b.onclick = function () { if (S.map) S.map.flyTo({ center: [Number(b.dataset.lon), Number(b.dataset.lat)], zoom: Math.max(S.map.getZoom(), 13) }); };
    });
  }

  /* ---------------- Lifecycle --------------------------------------------------- */
  function setOn(on) {
    S.on = on;
    if (S.map) for (const p of S.packs) setLayerVis(S.map, p, on);
    renderScrubber();
    if (on) { showTile('tile-board-ground'); renderPanel(); }
  }
  async function loadWatch() {
    try {
      var j = await (await fetch('/api/watchlist', { cache: 'no-store' })).json();
      S.watch = j.watchlists || [];
    } catch (e) { S.watch = []; }
    try {
      var d = await (await fetch('/api/ground/drift', { cache: 'no-store' })).json();
      S.drifts = d.drifts || [];
    } catch (e) { S.drifts = []; }
    renderWatch();
  }
  async function init() {
    var data;
    try { data = await (await fetch('/api/ground/packs', { cache: 'no-store' })).json(); }
    catch (e) { data = { packs: [] }; }
    S.packs = data.packs || [];
    if (!S.packs.length) {
      // Feature off: remove our tiles so nothing empty lingers.
      for (const id of ['tile-board-ground', 'tile-board-ground-watch', 'tile-board-ground-sim']) {
        var sh = document.getElementById(id); if (sh) sh.remove();
      }
      /* The WATCHLIST is not a ground-pack feature: it renders from
         /api/watchlist (+ /api/ground/drift, empty without packs) and
         its column (#ground-watch-col) is a static aside, not one of
         the tiles removed above. It used to be gated behind packs
         existing, so with zero packs on this install the REGIONS slot
         sat on "Reading the watchlist…" forever while the API answered
         17 places (gate-prod fix, 2026-12-31). Populate it regardless —
         its original contract is boot-time, and rehome.js moving the
         node into the REGIONS slot does not affect the id-based render. */
      loadWatch();
      return;
    }
    S.bySlug = {}; for (const p of S.packs) S.bySlug[p.slug] = p;
    S.pairs = S.packs[0].pairs || [];
    S.pairIdx = S.pairs.length - 1;
    S.panelSlug = S.packs[0].slug;
    // spots ride along only in the single-pack payload; fetch each pack fully
    await Promise.all(S.packs.map(async function (p) {
      try { var full = await (await fetch('/api/ground/packs/' + encodeURIComponent(p.slug), { cache: 'no-store' })).json(); S.bySlug[p.slug] = full; }
      catch (e) { /* summary-only pack still renders */ }
    }));
    S.packs = S.packs.map(function (p) { return S.bySlug[p.slug]; });
    renderPanel();
    loadWatch();
    var tries = 0;
    var iv = setInterval(function () { hookMap(); if (S.mapHooked || ++tries > 40) clearInterval(iv); }, 500);
    hookMap();
  }

  window.CIGround = { layerHtml: layerHtml, wireLayer: wireLayer, state: function () { return { packs: S.packs.length, on: S.on, pair: curPair(), panel: S.panelSlug }; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
