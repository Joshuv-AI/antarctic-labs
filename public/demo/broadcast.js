/* BROADCAST — LISTEN / WATCH (2026-12-28)
   Live radio + TV for Central Intelligence, after the Radio Garden
   interaction model (spin the globe, pick a place, hear it) built on open
   data: Radio Browser (radio) + iptv-org (TV) catalogs served by
   /api/radio and /api/tv.

   Honesty rules, enforced in code:
   - ONE shared <audio> element for all radio; ONE video card for all TV.
     Starting either pauses the other — two streams never play at once.
   - The player only says LIVE when the media element actually fires
     'playing'. A stream error is a NAMED state (unreachable / blocked /
     insecure) and auto-offers the next station — never a fake spinner,
     never a staged "playing".
   - Stations render from the catalog as served; a station whose stream
     fails is marked in the list, not hidden.

   API: window.CIBroadcast = { playRadio(station, list?), playTv(channel),
     openRadioList({title, stations, note, footer}), openListen(), openWatch(category?),
     stopAll(), el } — used by the top bar (revamp-safe), globe-radio.js,
     board.js and the Live News panel. */
'use strict';
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  /* ---------- shared media elements ---------- */
  const audio = new Audio();
  audio.preload = 'none';
  let queue = [];            // current radio station list (play order)
  let qIdx = -1;             // index of the loaded station in queue
  let current = null;        // loaded station record
  let failedIds = new Set(); // stations that errored this session
  let autoSkips = 0;         // consecutive error-driven advances
  let hls = null;            // active hls.js instance
  let tvCurrent = null;

  /* ---------- DOM (built once) ---------- */
  const player = document.createElement('div');
  player.id = 'bc-player'; player.hidden = true;
  player.innerHTML =
    '<img id="bc-fav" alt="">' +
    '<div class="bc-meta"><div id="bc-name">—</div><button id="bc-place" type="button" title="Fly the globe back to this place"></button></div>' +
    '<div id="bc-status">—</div>' +
    '<button class="bc-btn" id="bc-prev" type="button" title="Previous station">⏮</button>' +
    '<button class="bc-btn" id="bc-play" type="button" title="Play / pause">▶</button>' +
    '<button class="bc-btn" id="bc-next" type="button" title="Next station">⏭</button>' +
    '<input id="bc-vol" type="range" min="0" max="1" step="0.05" value="0.9" title="Volume">' +
    '<button class="bc-btn" id="bc-close" type="button" title="Stop and close">✕</button>';
  document.body.appendChild(player);

  const tvCard = document.createElement('div');
  tvCard.id = 'bc-tv'; tvCard.hidden = true;
  tvCard.innerHTML =
    '<div class="bc-tv-head"><img id="bc-tv-logo" alt=""><div style="min-width:0"><div class="bc-tv-name" id="bc-tv-name">—</div>' +
    '<div class="bc-tv-sub" id="bc-tv-sub"></div></div><div class="sp"></div>' +
    '<button class="bc-btn" id="bc-tv-min" type="button" title="Minimize">—</button>' +
    '<button class="bc-btn" id="bc-tv-close" type="button" title="Close">✕</button></div>' +
    '<video id="bc-tv-video" controls playsinline></video>' +
    '<div id="bc-tv-status">—</div>';
  document.body.appendChild(tvCard);

  const listPanel = document.createElement('div');
  listPanel.id = 'bc-list'; listPanel.hidden = true;
  listPanel.innerHTML =
    '<div class="bc-list-head"><span class="bc-list-title" id="bc-list-title">LISTEN</span><div style="flex:1"></div>' +
    '<button class="bc-btn" id="bc-list-close" type="button" title="Close">✕</button></div>' +
    '<div class="bc-list-note" id="bc-list-note" hidden></div>' +
    '<div class="bc-list-search" id="bc-list-search" hidden><input id="bc-list-q" type="search" placeholder="Search stations, places, tags…" autocomplete="off"></div>' +
    '<div class="bc-list-body" id="bc-list-body"></div>' +
    '<div class="bc-list-foot" id="bc-list-foot" hidden></div>';
  document.body.appendChild(listPanel);

  const video = () => $('bc-tv-video');

  function setStatus(txt, cls) { const el = $('bc-status'); el.textContent = txt; el.className = cls || ''; }
  function setTvStatus(txt, cls) { const el = $('bc-tv-status'); el.textContent = txt; el.className = cls || ''; }

  function placeLabel(r) {
    return [r.state, r.country].filter(Boolean).join(', ') || r.country || '';
  }
  function mixedContent(url) {
    return location.protocol === 'https:' && /^http:\/\//i.test(url || '');
  }
  function httpsPage() { return location.protocol === 'https:'; }

  /* ---------- stream routes (lane M2, 2027-01-01) ----------
     A play control is a promise: the stream behind it must actually
     play HERE. Routes a station/channel can take, in order:
       direct — the stream itself, when this page can load it;
       secure — the broadcaster's HTTPS twin of an HTTP stream (the
                server-verified twin rides on the record as playUrl /
                streamSecure);
       proxy  — the project's own stream relay (/api/stream/*), which
                re-serves catalogued HTTP streams over this origin so
                mixed content and CORS stop being dead ends.
     CI_STREAM_PROXY_BASE lets a static bundle (the public demo) point
     the relay at a hosted endpoint; same-origin is the default. */
  function proxyBase() { return (window.CI_STREAM_PROXY_BASE || '').replace(/\/$/, ''); }
  function proxyRadioUrl(u) { return proxyBase() + '/api/stream/radio?u=' + encodeURIComponent(u); }
  function proxyTvUrl(u) { return proxyBase() + '/api/stream/tv?p=' + encodeURIComponent(u); }

  /* Player outcomes are the ground truth for the health store: real
     browsers on real networks correct it between probe cycles. A
     success is reported at once; a failure only when every route for
     the record has failed (the callers enforce that). Fire-and-forget. */
  function reportStream(url, ok) {
    if (!url) return;
    try {
      fetch(proxyBase() + '/api/stream/report', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url, ok: !!ok }),
      }).catch(() => {});
    } catch { /* reporting never breaks playback */ }
  }

  function attemptList(rec, proxyFn, proxyForHttps) {
    const out = []; const seen = new Set();
    const push = (url, via) => { if (!url) return; const k = via + '|' + url; if (seen.has(k)) return; seen.add(k); out.push({ url: url, via: via }); };
    const urls = [rec.playUrl, rec.streamSecure, rec.stream].concat(rec.streams || []).filter(Boolean);
    for (const u of urls) {
      if (/^https:/i.test(u)) { push(u, 'direct'); if (proxyForHttps) push(proxyFn(u), 'proxy'); }
      else if (/^http:/i.test(u)) { if (!httpsPage()) push(u, 'direct'); push(proxyFn(u), 'proxy'); }
    }
    return out;
  }

  /* ---------- radio ---------- */
  let attempts = [];         // routes for the loaded station (M2)
  let attIdx = 0;
  let okReportedFor = null;  // station id whose success was reported

  function markListRow() {
    document.querySelectorAll('#bc-list-body .bc-row').forEach(row => {
      const id = row.getAttribute('data-id');
      row.classList.toggle('playing', !!current && id === current.id);
      row.classList.toggle('failed', failedIds.has(id));
    });
  }

  function tryAttempt() {
    const att = attempts[attIdx];
    if (!att) { onStationExhausted(); return; }
    setStatus(att.via === 'proxy' ? 'CONNECTING VIA RELAY…' : 'CONNECTING…');
    try { audio.pause(); } catch { /* not started */ }
    audio.src = att.url;
    const p = audio.play();
    if (p && p.catch) p.catch(err => {
      // NotAllowedError = autoplay policy (needs a user gesture): the click
      // that got us here usually IS the gesture; if it still fires, say so.
      if (err && err.name === 'NotAllowedError') { setStatus('TAP ▶ TO PLAY', 'err'); $('bc-play').textContent = '▶'; }
    });
  }

  function loadStation(st) {
    current = st;
    player.hidden = false;
    $('bc-name').textContent = st.name || '—';
    const pl = $('bc-place');
    pl.textContent = placeLabel(st) + (st.language ? ' · ' + st.language : '');
    const fav = $('bc-fav');
    if (st.favicon) { fav.src = st.favicon; fav.style.display = ''; fav.onerror = () => { fav.style.display = 'none'; }; }
    else fav.style.display = 'none';
    $('bc-play').textContent = '⏸';
    attempts = st.play === 'dead' ? [] : attemptList(st, proxyRadioUrl, false);
    attIdx = 0;
    if (!attempts.length) {
      // No route exists (health-dead, or an HTTP stream with no relay
      // configured): say so plainly instead of spinning.
      setStatus(mixedContent(st.stream) ? 'BLOCKED — INSECURE STREAM' : 'STREAM OFFLINE — NO WORKING ROUTE', 'err');
      $('bc-play').textContent = '▶';
      markListRow();
      return;
    }
    tryAttempt();
    markListRow();
  }

  function onStationExhausted() {
    if (!current) return;
    reportStream(current.stream, false);
    failedIds.add(current.id); markListRow();
    if (queue.length > 1 && autoSkips < queue.length) {
      autoSkips++;
      setStatus('UNREACHABLE — TRYING NEXT…', 'err');
      qIdx = (qIdx + 1) % queue.length;
      const nxt = queue[qIdx];
      setTimeout(() => { if (current && failedIds.has(current.id)) loadStation(nxt); }, 350);
    } else {
      setStatus(queue.length > 1 ? 'ALL STATIONS HERE UNREACHABLE' : 'STREAM UNREACHABLE', 'err');
      $('bc-play').textContent = '▶';
    }
  }

  function step(dir) {
    if (!queue.length) return;
    autoSkips = 0;
    qIdx = ((qIdx + dir) % queue.length + queue.length) % queue.length;
    loadStation(queue[qIdx]);
  }

  audio.addEventListener('playing', () => {
    autoSkips = 0; setStatus('● LIVE', 'live'); $('bc-play').textContent = '⏸';
    if (current && okReportedFor !== current.id) { okReportedFor = current.id; reportStream(current.stream, true); }
  });
  audio.addEventListener('pause', () => { if (current && !audio.ended) { setStatus('PAUSED'); $('bc-play').textContent = '▶'; } });
  audio.addEventListener('waiting', () => { if (current) setStatus('BUFFERING…'); });
  audio.addEventListener('error', () => {
    if (!current) return;
    // Walk this station's remaining routes before giving up on it —
    // an HTTP stream that cannot load directly may still play via relay.
    if (attIdx + 1 < attempts.length) { attIdx++; tryAttempt(); return; }
    onStationExhausted();
  });

  function stopRadio() {
    try { audio.pause(); } catch { /* noop */ }
    audio.removeAttribute('src'); try { audio.load(); } catch { /* noop */ }
    current = null; player.hidden = true; markListRow();
  }

  function playRadio(station, list) {
    stopTv();
    queue = (Array.isArray(list) && list.length) ? list.slice() : [station];
    qIdx = Math.max(0, queue.findIndex(s => s.id === station.id));
    if (queue[qIdx] !== station && queue[qIdx] && queue[qIdx].id !== station.id) { queue.unshift(station); qIdx = 0; }
    autoSkips = 0;
    loadStation(queue[qIdx]);
  }

  $('bc-play').addEventListener('click', () => {
    if (!current) return;
    if (audio.paused) { const p = audio.play(); if (p && p.catch) p.catch(() => setStatus('TAP AGAIN TO PLAY', 'err')); }
    else audio.pause();
  });
  $('bc-prev').addEventListener('click', () => step(-1));
  $('bc-next').addEventListener('click', () => step(1));
  $('bc-vol').addEventListener('input', e => { audio.volume = Number(e.target.value); });
  $('bc-close').addEventListener('click', stopRadio);
  $('bc-place').addEventListener('click', () => {
    if (!current || current.lat == null) return;
    if (typeof window.__crucixGlobeCam === 'function') window.__crucixGlobeCam(current.lon, current.lat, 1200000);
    else if (typeof window.flyToLL === 'function') window.flyToLL(current.lat, current.lon, 6);
  });

  /* ---------- TV ---------- */
  let tvAttempts = [];       // routes for the loaded channel (M2)
  let tvAttIdx = 0;
  let tvToken = 0;           // invalidates stale attempt callbacks
  let tvOkReportedFor = null;

  function stopTv() {
    tvToken++;
    if (hls) { try { hls.destroy(); } catch { /* noop */ } hls = null; }
    const v = video();
    if (v) { try { v.pause(); } catch { /* noop */ } v.removeAttribute('src'); try { v.load(); } catch { /* noop */ } }
    tvCurrent = null; tvCard.hidden = true;
  }

  function playTv(ch) {
    stopRadio();
    tvCurrent = ch;
    tvCard.hidden = false; tvCard.classList.remove('min');
    $('bc-tv-name').textContent = ch.name || '—';
    $('bc-tv-sub').textContent = [ch.country, (ch.categories || []).slice(0, 3).join(' · ')].filter(Boolean).join(' — ');
    const logo = $('bc-tv-logo');
    if (ch.logo) { logo.src = ch.logo; logo.style.display = ''; logo.onerror = () => { logo.style.display = 'none'; }; }
    else logo.style.display = 'none';
    // Route chain (M2): the catalogued stream, its verified HTTPS twin,
    // its alternates — each direct first (when this page may load it),
    // then via the relay, which also cures CORS-less HLS. A channel is
    // only declared unreachable when the whole chain has failed.
    tvAttempts = ch.play === 'dead' ? [] : attemptList(ch, proxyTvUrl, true);
    tvAttIdx = 0;
    if (!tvAttempts.length) {
      setTvStatus(mixedContent(ch.stream) ? 'BLOCKED — INSECURE STREAM (HTTP ON AN HTTPS PAGE)' : 'STREAM OFFLINE — NO WORKING ROUTE', 'err');
      return;
    }
    tryTvAttempt();
  }

  function tryTvAttempt() {
    const att = tvAttempts[tvAttIdx];
    const token = ++tvToken;
    if (hls) { try { hls.destroy(); } catch { /* noop */ } hls = null; }
    const v = video();
    try { v.pause(); } catch { /* noop */ }
    v.removeAttribute('src'); try { v.load(); } catch { /* noop */ }
    if (!att) {
      setTvStatus('STREAM UNREACHABLE FROM HERE', 'err');
      if (tvCurrent) reportStream(tvCurrent.stream, false);
      return;
    }
    att.native = false; att.recovered = false;
    setTvStatus(att.via === 'proxy' ? 'LOADING STREAM VIA RELAY…' : 'LOADING STREAM…');
    const url = att.url;
    /* Play-start (fix lane 1, P-3): the channel click IS a user gesture,
       but the manifest fetch outlives the browser's transient activation,
       so play() can reject with NotAllowedError and strand the card on
       "PRESS PLAY ON THE VIDEO TO START" — and the video element itself
       had no click wiring, so pressing it did nothing either. The status
       line stays honest, and the video (plus the whole card) is now a
       working play surface: any click on it retries play/pause. */
    const start = () => {
      const p = v.play();
      if (p && p.catch) p.catch(err => {
        /* A rejected play() is only news if this attempt is still the
           live one and the video is actually stuck paused: an
           AbortError means a newer load superseded this call, and a
           late rejection can land after 'playing' already fired — in
           both cases the status line must not contradict the picture. */
        if (token !== tvToken || !v.paused) return;
        if (err && err.name === 'AbortError') return;
        if (err && err.name === 'NotAllowedError') setTvStatus('PRESS PLAY ON THE VIDEO TO START', '');
        else setTvStatus('PLAYBACK BLOCKED BY THE BROWSER — PRESS PLAY ON THE VIDEO TO RETRY', 'err');
      });
    };
    v.onclick = () => {
      if (!tvCurrent) return;
      if (v.paused || v.readyState === 0) start();
      else v.pause();
    };
    const advance = () => { if (token !== tvToken) return; tvAttIdx++; tryTvAttempt(); };
    if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ maxBufferLength: 24 });
      hls.loadSource(url); hls.attachMedia(v);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => { if (token === tvToken) start(); });
      hls.on(window.Hls.Events.ERROR, (ev, data) => {
        if (token !== tvToken || !data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !att.recovered) {
          att.recovered = true; setTvStatus('MEDIA ERROR — RECOVERING…', 'err');
          try { hls.recoverMediaError(); return; } catch { /* fall through to advance */ }
        }
        advance();
      });
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      att.native = true;
      v.src = url; v.addEventListener('loadedmetadata', start, { once: true });
    } else {
      setTvStatus('HLS PLAYBACK NOT SUPPORTED IN THIS BROWSER', 'err');
    }
    v.onplaying = () => {
      setTvStatus('● LIVE', 'live');
      if (tvCurrent && tvOkReportedFor !== tvCurrent.id) { tvOkReportedFor = tvCurrent.id; reportStream(tvCurrent.stream, true); }
    };
    v.onerror = () => {
      // Only the native-src route reports through the element; hls.js
      // drives its own error channel above.
      if (tvCurrent && tvAttempts[tvAttIdx] && tvAttempts[tvAttIdx].native) advance();
    };
  }
  $('bc-tv-close').addEventListener('click', stopTv);
  $('bc-tv-min').addEventListener('click', () => tvCard.classList.toggle('min'));

  /* ---------- shared list panel ---------- */
  let listMode = 'radio';
  function closeList() { listPanel.hidden = true; }
  $('bc-list-close').addEventListener('click', closeList);

  function stationRow(st, list) {
    const meta = [placeLabel(st), st.language, (st.tags || []).slice(0, 3).join(', ')].filter(Boolean).join(' · ');
    const side = [st.bitrate ? st.bitrate + ' kbps' : '', st.codec || ''].filter(Boolean).join(' ') + (st.votes ? '<br>★ ' + st.votes : '');
    const inner = (st.favicon ? '<img src="' + esc(st.favicon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
      '<span class="bc-row-main"><span class="bc-row-name">' + esc(st.name) + '</span><br><span class="bc-row-meta">' + esc(meta) + '</span></span>' +
      '<span class="bc-row-side">' + side + '</span>';
    if (st.play === 'dead') {
      // Health-dead (M2): listed for the record, offered with NO play
      // control — a dead play button is the one thing this UI never does.
      const d = document.createElement('div');
      d.className = 'bc-row bc-row-dead'; d.setAttribute('data-id', st.id);
      d.innerHTML = inner + '<span class="bc-row-side">STREAM<br>OFFLINE</span>';
      return d;
    }
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bc-row'; b.setAttribute('data-id', st.id);
    b.innerHTML = inner;
    if (current && current.id === st.id) b.classList.add('playing');
    if (failedIds.has(st.id)) b.classList.add('failed');
    b.addEventListener('click', () => playRadio(st, list));
    return b;
  }
  function channelRow(ch) {
    const meta = [ch.country, (ch.categories || []).slice(0, 3).join(' · '), (ch.languages || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ');
    const inner = (ch.logo ? '<img src="' + esc(ch.logo) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
      '<span class="bc-row-main"><span class="bc-row-name">' + esc(ch.name) + '</span><br><span class="bc-row-meta">' + esc(meta) + '</span></span>' +
      '<span class="bc-row-side">' + (ch.news ? 'NEWS' : '') + (ch.quality ? '<br>' + esc(ch.quality) : '') + '</span>';
    if (ch.play === 'dead') {
      const d = document.createElement('div');
      d.className = 'bc-row bc-row-dead'; d.setAttribute('data-id', ch.id);
      d.innerHTML = inner + '<span class="bc-row-side">STREAM<br>OFFLINE</span>';
      return d;
    }
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'bc-row'; b.setAttribute('data-id', ch.id);
    b.innerHTML = inner;
    b.addEventListener('click', () => playTv(ch));
    return b;
  }

  function renderListBody(rows, emptyText) {
    const body = $('bc-list-body'); body.innerHTML = '';
    if (!rows.length) { body.innerHTML = '<div class="bc-empty">' + esc(emptyText || 'Nothing here yet.') + '</div>'; return; }
    for (const r of rows) body.appendChild(r);
  }

  function openRadioList(opts) {
    listMode = 'radio';
    listPanel.hidden = false;
    $('bc-list-title').textContent = opts.title || 'LISTEN';
    const note = $('bc-list-note');
    if (opts.note) { note.hidden = false; note.textContent = opts.note; } else note.hidden = true;
    $('bc-list-search').hidden = true;
    const foot = $('bc-list-foot');
    if (opts.footer) { foot.hidden = false; foot.textContent = opts.footer; } else foot.hidden = true;
    const stations = opts.stations || [];
    renderListBody(stations.map(st => stationRow(st, stations)), opts.emptyText || 'No stations in the catalog for this place yet.');
  }

  async function fetchJson(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }

  async function openListen() {
    listMode = 'radio';
    listPanel.hidden = false;
    $('bc-list-title').textContent = 'LISTEN — LIVE RADIO WORLDWIDE';
    const note = $('bc-list-note'); note.hidden = false;
    note.textContent = 'Loading the catalog…';
    $('bc-list-search').hidden = false;
    const foot = $('bc-list-foot'); foot.hidden = true;
    renderListBody([], 'Loading…');
    try {
      const [top, sum] = await Promise.all([
        fetchJson('/api/radio?limit=240'),
        fetchJson('/api/radio/summary').catch(() => null),
      ]);
      const stations = top.records || [];
      note.textContent = sum
        ? sum.total.toLocaleString() + ' working stations · ' + (sum.geoTotal || 0).toLocaleString() + ' geo-located for the globe layer. Top-voted worldwide below — search any place, language or tag.'
        : 'Top-voted working stations worldwide — search any place, language or tag.';
      renderListBody(stations.map(st => stationRow(st, stations)), 'The radio catalog is empty — its harvest has not landed yet.');
      const foot = $('bc-list-foot'); foot.hidden = false;
      foot.textContent = 'Showing ' + stations.length.toLocaleString() + ' of ' + (top.total || stations.length).toLocaleString() + ' catalogued stations — the list scrolls; search reaches the rest.';
    } catch (e) {
      note.textContent = 'Catalog request failed (' + e.message + ').';
      renderListBody([], 'Could not load the radio catalog.');
    }
  }

  let searchTimer = null;
  document.addEventListener('input', e => {
    if (e.target.id !== 'bc-list-q' || listMode !== 'radio') return;
    clearTimeout(searchTimer);
    const q = e.target.value.trim();
    searchTimer = setTimeout(async () => {
      try {
        const d = await fetchJson('/api/radio?limit=240' + (q ? '&q=' + encodeURIComponent(q) : ''));
        const stations = d.records || [];
        renderListBody(stations.map(st => stationRow(st, stations)), q ? 'No working stations match “' + q + '”.' : 'The radio catalog is empty.');
        const foot = $('bc-list-foot'); foot.hidden = false;
        foot.textContent = 'Showing ' + stations.length.toLocaleString() + ' of ' + (d.matched != null ? d.matched : stations.length).toLocaleString() + ' matching stations.';
      } catch { renderListBody([], 'Search failed — catalog unreachable.'); }
    }, 280);
  });

  async function openWatch(category) {
    listMode = 'tv';
    listPanel.hidden = false;
    $('bc-list-title').textContent = category ? 'WATCH — ' + category.toUpperCase() : 'WATCH — LIVE TV · NEWS FIRST';
    const note = $('bc-list-note'); note.hidden = false;
    note.textContent = 'Loading channels…';
    $('bc-list-search').hidden = true;
    const foot = $('bc-list-foot'); foot.hidden = true;
    renderListBody([], 'Loading…');
    try {
      const url = category ? '/api/tv?limit=1200&category=' + encodeURIComponent(category) : '/api/tv?limit=1200';
      const d = await fetchJson(url);
      const chans = d.records || [];
      note.textContent = d.total.toLocaleString() + ' channels with streams · ' + (d.newsTotal || 0).toLocaleString() + ' news. Click a channel to watch — one stream at a time.';
      renderListBody(chans.map(channelRow), 'No channels in the catalog for this view yet.');
      const foot = $('bc-list-foot'); foot.hidden = false;
      foot.textContent = 'Showing ' + chans.length.toLocaleString() + ' of ' + (d.matched != null ? d.matched : chans.length).toLocaleString() + ' channels in this view — the list scrolls to the end.';
      /* Picked MEDIA form (fix pass I1): option-3 side-panel list + the
         option-2 SIX-GRID, collapsible, merged — the grid leads, the list
         follows; the toggle folds the grid away. */
      var body = $('bc-list-body');
      if (body && chans.length) {
        var grid = document.createElement('div'); grid.className = 'bc-grid';
        chans.filter(function (ch) { return ch.play !== 'dead'; }).slice(0, 6).forEach(function (ch) {
          var t = document.createElement('button'); t.type = 'button'; t.className = 'bc-grid-tile';
          t.innerHTML = (ch.logo ? '<img src="' + esc(ch.logo) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') + esc(ch.name);
          t.addEventListener('click', () => playTv(ch));
          grid.appendChild(t);
        });
        var tog = document.createElement('button'); tog.type = 'button'; tog.className = 'bc-grid-toggle';
        tog.textContent = 'SIX-GRID ▾'; tog.setAttribute('aria-expanded', 'true');
        tog.addEventListener('click', function () {
          var openNow = grid.style.display !== 'none';
          grid.style.display = openNow ? 'none' : '';
          tog.textContent = openNow ? 'SIX-GRID ▸' : 'SIX-GRID ▾';
          tog.setAttribute('aria-expanded', String(!openNow));
        });
        body.insertBefore(grid, body.firstChild);
        body.insertBefore(tog, grid);
      }
    } catch (e) {
      note.textContent = 'Catalog request failed (' + e.message + ').';
      renderListBody([], 'Could not load the TV catalog.');
    }
  }

  /* ---------- MEDIA panel six-grid (fidelity restoration R-B, ledger #10) ----------
     The picked MEDIA form is the merged container: the option-3 side
     panel with the option-2 SIX-GRID, collapsible, as its LEAD element.
     The grid first shipped one door down, inside openWatch's broadcast
     side panel (TV only). This is the same .bc-grid machinery, mounted
     in the MEDIA panel itself (#media-grid-mount in #media-col) and fed
     BOTH in-view lists — playable TV/news channels and radio stations —
     by board.js as it renders them. Tiles play through the same shared
     players as every other surface: one stream at a time. */
  function sixGridTile(kind, rec, radioList) {
    var t = document.createElement('button'); t.type = 'button'; t.className = 'bc-grid-tile';
    var img = kind === 'tv' ? rec.logo : rec.favicon;
    t.innerHTML = (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '') + esc(rec.name);
    t.addEventListener('click', () => { if (kind === 'tv') playTv(rec); else playRadio(rec, radioList); });
    return t;
  }
  function buildSixGrid(items, radioList) {
    var wrap = document.createElement('div'); wrap.className = 'bc-media-grid-wrap';
    var grid = document.createElement('div'); grid.className = 'bc-grid';
    items.forEach(function (it) { grid.appendChild(sixGridTile(it.kind, it.rec, radioList)); });
    var tog = document.createElement('button'); tog.type = 'button'; tog.className = 'bc-grid-toggle';
    tog.textContent = 'SIX-GRID ▾'; tog.setAttribute('aria-expanded', 'true');
    tog.addEventListener('click', function () {
      var openNow = grid.style.display !== 'none';
      grid.style.display = openNow ? 'none' : '';
      tog.textContent = openNow ? 'SIX-GRID ▸' : 'SIX-GRID ▾';
      tog.setAttribute('aria-expanded', String(!openNow));
    });
    wrap.appendChild(tog); wrap.appendChild(grid);
    return wrap;
  }
  /* Pick six playable tiles for the panel: TV/news first (news-flagged
     channels lead), radio alongside — up to three of each, then filled
     from whichever list still has playable entries. Health-dead
     records (play === 'dead') never become tiles: no dead play buttons. */
  function renderMediaGrid(mount, lists) {
    if (!mount) return;
    var tv = ((lists && lists.tv) || []).filter(function (ch) { return ch.play !== 'dead'; })
      .slice().sort(function (a, b) { return ((b.news ? 1 : 0) - (a.news ? 1 : 0)) || String(a.name).localeCompare(String(b.name)); });
    var radio = ((lists && lists.radio) || []).filter(function (st) { return st.play !== 'dead'; });
    var picks = [];
    tv.slice(0, 3).forEach(function (ch) { picks.push({ kind: 'tv', rec: ch }); });
    radio.slice(0, 3).forEach(function (st) { picks.push({ kind: 'radio', rec: st }); });
    if (picks.length < 6) tv.slice(3).forEach(function (ch) { if (picks.length < 6) picks.push({ kind: 'tv', rec: ch }); });
    if (picks.length < 6) radio.slice(3).forEach(function (st) { if (picks.length < 6) picks.push({ kind: 'radio', rec: st }); });
    mount.innerHTML = '';
    if (!picks.length) return;
    mount.appendChild(buildSixGrid(picks, (lists && lists.radio) || []));
  }

  /* Top-bar LISTEN / WATCH buttons (index.html #layer-switches). Wired
     here so the feature stays removable as one unit; the buttons are
     compact text pills in the existing layer-btn system. */
  const listenBtn = $('listen-btn'), watchBtn = $('watch-btn');
  if (listenBtn) listenBtn.addEventListener('click', () => { listPanel.hidden ? openListen() : closeList(); });
  if (watchBtn) watchBtn.addEventListener('click', () => { listPanel.hidden ? openWatch() : closeList(); });

  function stopAll() { stopRadio(); stopTv(); closeList(); }

  window.CIBroadcast = { playRadio, playTv, openRadioList, openListen, openWatch, stopAll, renderMediaGrid, audio };
})();
