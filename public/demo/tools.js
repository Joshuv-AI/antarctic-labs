/* TOOLS WORKSPACE — Form A "The Big Tile" (the operator's pick, 2026-12-30;
 * mock ux-exploration-2026-12-29/tools-a.png; spec
 * research_notes/revern-tools-teardown-2026-12-29.md §5).
 *
 * One oversized tile in the shipped tile styling, centered over the
 * board. The board underneath is untouched and returns exactly as
 * left: opening registers this tile's rect as the tiles.js center
 * obstacle (tiles slide aside / are obscured), closing unregisters
 * it. Dismiss: ✕, Esc, or the TOOLS button again.
 *
 * Two-tier principle: BASE always renders fully. The ENHANCED tier
 * renders ONLY when /api/tools/capabilities reports a model the user
 * owns (BYOK / local / paired agent) — no model, no AI chrome at
 * all, and the header carries one plain line saying so. Nothing here
 * spends the operator's tokens; the server only detects models.
 *
 * Phase 1: geolocate (EXIF GPS), metadata, stripper (on-device),
 * aicheck (C2PA), car (VIN), phone, ip, whois are live. Morse code
 * (2026-12-30, Signals group) is live and fully on-device. Receiver
 * (2026-12-30, Signals group) serves its curated HF directory from
 * /api/tools/receiver. Email / people / username / domain panes
 * state their phase plainly.
 * Removable: delete this file + tools.css + tools-strip.js + the
 * TOOLS button/link/script tags in board.html + src/routes-tools.js
 * + src/tools/. */
(function () {
  'use strict';

  var DISPLAY = {
    tak: 'TAK Bridge', packs: 'Offline Packs',
    geolocate: 'Photo Geolocation', metadata: 'Image Metadata',
    stripper: 'Metadata Stripper', aicheck: 'AI Image Check',
    car: 'Car Lookup', email: 'Email Lookup', people: 'People Search',
    phone: 'Phone Lookup', username: 'Username Search',
    domain: 'Domain Recon', whois: 'WHOIS Lookup', ip: 'IP Lookup',
    morse: 'Morse Code', receiver: 'Receiver',
    hash: 'File Hash Checker', redact: 'Photo Redaction',
    sun: 'Sun & Darkness', antenna: 'Antenna Calculator',
    band: 'Band Conditions', grid: 'Grid Converter',
  };
  var ICONS = {
    geolocate: '<path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/>',
    metadata: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
    stripper: '<path d="M5 15l8.6-8.6a2.12 2.12 0 0 1 3 0l2.3 2.3a2.12 2.12 0 0 1 0 3L13.5 17H8.2L5 15z"/><path d="M10 21h11"/>',
    aicheck: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    car: '<path d="M4.5 15.5L6.2 10A2 2 0 0 1 8.1 8.6h7.8a2 2 0 0 1 1.9 1.4l1.7 5.5"/><rect x="3" y="15.5" width="18" height="3.6" rx="1"/><circle cx="7.4" cy="19.4" r="1.3"/><circle cx="16.6" cy="19.4" r="1.3"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/>',
    people: '<circle cx="9" cy="8" r="3.4"/><path d="M3.2 20c.6-3.2 2.9-5 5.8-5s5.2 1.8 5.8 5"/><path d="M15.5 4.9a3.4 3.4 0 0 1 0 6.3M18.6 15.4c1.4.8 2.3 2.3 2.6 4.6"/>',
    phone: '<path d="M5.2 4h3.6l1.7 4.3-2.2 1.6a13.5 13.5 0 0 0 5.8 5.8l1.6-2.2L20 15.2v3.6a2 2 0 0 1-2.1 2A16.5 16.5 0 0 1 3.2 6.1a2 2 0 0 1 2-2.1z"/>',
    username: '<circle cx="12" cy="12" r="3.8"/><path d="M15.8 12v1.6a2.6 2.6 0 0 0 5.2 0V12a9 9 0 1 0-3.4 6.7"/>',
    domain: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    whois: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    ip: '<path d="M9.5 4L7.5 20M16.5 4l-2 16M4.5 9h17M3.5 15h17"/>',
    morse: '<circle cx="4.5" cy="9" r="1.9"/><path d="M9.3 9h5.4"/><circle cx="19.5" cy="9" r="1.9"/><path d="M4.5 17h5.5M13.5 17h6"/>',
    receiver: '<circle cx="12" cy="12" r="1.8"/><path d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.6 18.4a9.4 9.4 0 0 1 0-12.8M18.4 5.6a9.4 9.4 0 0 1 0 12.8"/>',
    hash: '<path d="M12 11a3 3 0 0 1 3 3c0 2.5-.5 4.5-1.5 6"/><path d="M9.5 11.5A3 3 0 0 0 9 14c0 1.8-.2 3.4-.7 4.9"/><path d="M6.2 9.2A8 8 0 0 1 20 14c0 1.2-.1 2.3-.3 3.4"/><path d="M4 14a8 8 0 0 1 .6-3"/>',
    redact: '<path d="M2 12s3.6-7 10-7c2 0 3.7.6 5.2 1.5M22 12s-3.6 7-10 7c-2 0-3.7-.6-5.2-1.5"/><path d="M4 4l16 16"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>',
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19"/>',
    antenna: '<path d="M12 21v-9"/><path d="M5.6 8.4a9 9 0 0 1 12.8 0M8.2 11a5.4 5.4 0 0 1 7.6 0"/><circle cx="12" cy="14.5" r="1.6"/>',
    band: '<path d="M4 19V9M9 19V5M14 19v-8M19 19V7"/><path d="M3 19h18"/>',
    grid: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6a9 9 0 0 1 12.8 0M5.6 18.4a9 9 0 0 0 12.8 0"/>',
  };
  function icon(id, size) {
    return '<svg width="' + (size || 15) + '" height="' + (size || 15) + '" viewBox="0 0 24 24" fill="none" stroke="#7fcef0" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[id] || ICONS.whois) + '</svg>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var S = {
    open: false, caps: null, capsLoading: false, current: 'geolocate',
    tools: {},           // per-tool pane state
    cases: [],           // saved results, this session
    photos: 0,           // photos handled this session
    insetMap: null,
  };

  /* ---------- DOM skeleton ---------- */
  var ws, railEl, mainEl, chipEl, noteEl, btnEl;
  function build() {
    btnEl = document.getElementById('tools-open-btn');
    if (!btnEl) return false;
    ws = document.createElement('section');
    ws.id = 'tools-ws';
    ws.hidden = true;
    ws.setAttribute('role', 'dialog');
    ws.setAttribute('aria-label', 'Tools');
    ws.innerHTML =
      '<div class="tools-head">' +
        '<span class="tools-title"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#7fcef0" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z"/></svg>TOOLS</span>' +
        '<span class="spacer"></span>' +
        '<span class="tools-model-chip" id="tools-model-chip" hidden></span>' +
        '<span class="tools-nomodel" id="tools-nomodel" hidden></span>' +
        '<span class="tools-esc">ESC</span>' +
        '<button type="button" class="tools-x" id="tools-close" aria-label="Close tools">✕</button>' +
      '</div>' +
      '<div class="tools-body"><nav id="tools-rail" aria-label="Tools list"></nav>' +
      '<div id="tools-main"></div></div>';
    document.body.appendChild(ws);
    railEl = ws.querySelector('#tools-rail');
    mainEl = ws.querySelector('#tools-main');
    chipEl = ws.querySelector('#tools-model-chip');
    noteEl = ws.querySelector('#tools-nomodel');
    ws.querySelector('#tools-close').addEventListener('click', closeWs);
    btnEl.addEventListener('click', function () { S.open ? closeWs() : openWs(); });
    document.addEventListener('keydown', function (e) {
      if (S.open && e.key === 'Escape') { e.preventDefault(); closeWs(); }
    });
    window.addEventListener('resize', function () {
      if (S.open && window.CITiles) CITiles.relayout();
    });
    /* tiles.js center-obstacle provider (Form A push-aside). */
    window.__ciTileObstacle = function () {
      if (!S.open || !ws || ws.hidden) return null;
      var r = ws.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    return true;
  }

  function openWs() {
    S.open = true;
    ws.hidden = false;
    btnEl.classList.add('active');
    if (window.CITiles) CITiles.relayout();
    if (!S.caps && !S.capsLoading) loadCaps();
    else if (S.caps) { renderRail(); select(S.current); }
    else { mainEl.innerHTML = '<div class="tools-pane"><p class="tools-busy">Loading tool capabilities…</p></div>'; }
  }
  function closeWs() {
    S.open = false;
    ws.hidden = true;
    btnEl.classList.remove('active');
    destroyInset();
    if (window.CITiles) CITiles.relayout();
  }

  /* ---------- capabilities ---------- */
  function loadCaps() {
    S.capsLoading = true;
    fetch('/api/tools/capabilities').then(function (r) { return r.json(); }).then(function (j) {
      S.capsLoading = false;
      S.caps = j;
      renderHead();
      renderRail();
      select(S.current);
    }).catch(function () {
      S.capsLoading = false;
      mainEl.innerHTML = '<div class="tools-pane"><div class="tools-err">The tools service did not answer. The board is unaffected; the workspace will retry when reopened.</div></div>';
    });
  }
  function renderHead() {
    var en = S.caps && S.caps.enhanced;
    if (en && en.available) {
      var src = (en.sources && en.sources[0]) || {};
      chipEl.hidden = false;
      noteEl.hidden = true;
      chipEl.innerHTML = '<span class="dot"></span>ENHANCED · ' + esc(String(src.label || 'YOUR MODEL').toUpperCase()) + (src.kind === 'agent' ? '' : ' · KEY STAYS ON DEVICE');
    } else {
      chipEl.hidden = true;
      noteEl.hidden = false;
      noteEl.textContent = S.caps ? S.caps.note : '';
    }
  }
  function enhancedFor(id) {
    return !!(S.caps && S.caps.enhanced && S.caps.enhanced.perTool && S.caps.enhanced.perTool[id]);
  }
  function toolDef(id) {
    return (S.caps.tools || []).find(function (t) { return t.id === id; }) || {};
  }

  /* ---------- rail ---------- */
  function renderRail() {
    var groups = [], byGroup = {};
    (S.caps.tools || []).forEach(function (t) {
      if (!byGroup[t.group]) { byGroup[t.group] = []; groups.push(t.group); }
      byGroup[t.group].push(t);
    });
    var h = '';
    groups.forEach(function (g) {
      h += '<div class="tools-group">' + esc(g.toUpperCase()) + '</div>';
      byGroup[g].forEach(function (t) {
        var tags = '<span class="tools-tag">BASE</span>';
        if (t.phase) tags += '<span class="tools-tag later">PHASE ' + t.phase + '</span>';
        else if (t.enhancedNeeds && enhancedFor(t.id)) tags += '<span class="tools-tag ai">+ AI</span>';
        h += '<button type="button" class="tools-row' + (S.current === t.id ? ' sel' : '') + '" data-tool="' + t.id + '">' +
          '<span class="ic">' + icon(t.id) + '</span><span class="lbl">' + esc(DISPLAY[t.id] || t.label) + '</span>' + tags + '</button>';
      });
    });
    /* Picked extras (fix pass I1): T9-C TAK Bridge card + T7-A Packs manager
       live in the Tools workspace by the operator's picks — appended as their own
       group so the registry's 20 tools stay exactly as shipped. */
    h += '<div class="tools-group">FIELD SYSTEMS</div>';
    [['tak', 'TAK Bridge'], ['packs', 'Offline Packs']].forEach(function (x) {
      h += '<button type="button" class="tools-row' + (S.current === x[0] ? ' sel' : '') + '" data-tool="' + x[0] + '">' +
        '<span class="ic">' + icon(x[0]) + '</span><span class="lbl">' + x[1] + '</span><span class="tools-tag">PICK</span></button>';
    });
    h += '<div class="tools-cases"><h4>CASES · THIS SESSION</h4><div id="tools-cases-list">' + casesHtml() + '</div></div>';
    railEl.innerHTML = h;
    railEl.querySelectorAll('.tools-row').forEach(function (b) {
      b.addEventListener('click', function () { select(b.getAttribute('data-tool')); });
    });
    railEl.querySelectorAll('.tools-case').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = S.cases[Number(b.getAttribute('data-case'))];
        if (c && c.lat != null) showOnMap(c);
      });
    });
  }
  function casesHtml() {
    if (!S.cases.length) return '<div class="empty">Results you save land here for the session. Anything with coordinates pins to the board.</div>';
    return S.cases.map(function (c, i) {
      return '<button type="button" class="tools-case" data-case="' + i + '">' + esc(c.label) +
        '<span class="when">' + esc(c.when) + '</span></button>';
    }).join('');
  }
  function refreshCases() {
    var el = document.getElementById('tools-cases-list');
    if (el) { el.innerHTML = casesHtml(); renderRail(); }
  }
  function saveCase(c) {
    c.when = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    S.cases.unshift(c);
    renderRail();
  }

  /* ---------- pane scaffolding ---------- */
  function select(id) {
    S.current = id;
    destroyInset();
    railEl.querySelectorAll('.tools-row').forEach(function (b) {
      b.classList.toggle('sel', b.getAttribute('data-tool') === id);
    });
    var t = toolDef(id);
    var chips = '<span class="tools-chip">BASE · ' + (t.offline === 'full' ? 'ON DEVICE' : t.offline === 'partial' ? 'PARTLY ON DEVICE' : 'NETWORK') + '</span>';
    if (t.enhancedNeeds && enhancedFor(id)) chips += '<span class="tools-chip ai">ENHANCED AVAILABLE</span>';
    mainEl.innerHTML =
      '<div class="tools-pane-head"><h2>' + esc(DISPLAY[id] || t.label || id) + '</h2>' + chips +
      '<span class="tools-elapsed" id="tools-elapsed"></span></div>' +
      '<div class="tools-pane" id="tools-pane"></div>';
    var pane = mainEl.querySelector('#tools-pane');
    if (id === 'tak') { paneTak(pane); return; }
    if (id === 'packs') { panePacks(pane); return; }
    if (t.phase) { panePhase(pane, t); return; }
    morseStop(); // a playing signal never follows the user to another pane
    if (window.CIToolsRedact) window.CIToolsRedact.unmount(); // revoke photo/export URLs, cancel a pending verify
    ({ geolocate: paneGeolocate, metadata: paneMetadata, stripper: paneStripper,
       aicheck: paneAicheck, car: paneCar, phone: panePhone, ip: paneIp,
       whois: paneWhois, morse: paneMorse, receiver: paneReceiver,
       hash: function (pane) { window.CIHashPane(pane); },
       redact: paneRedact,
       sun: function (p, tt) { window.CISunPane ? window.CISunPane(p, tt) : panePhase(p, tt); },
       antenna: paneAntenna, band: paneBand,
       grid: function (pane) { window.CIToolsGrid.pane(pane, { showOnMap: showOnMap, saveCase: saveCase }); } }[id] || panePhase)(pane, t);
  }
  /* T9-C — TAK / Cursor-on-Target bridge as a Tools card (fix pass I1).
     Endpoint + share checkboxes, exactly the picked card. No bridge is
     connected in this build and the card says so; settings persist locally. */
  function paneTak(pane) {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('ci-tak-v1') || '{}'); } catch (e) {}
    pane.innerHTML =
      '<div class="tools-plainline"><b>TAK BRIDGE — NOT CONNECTED.</b><br>' +
      'Cursor-on-Target bridge · open standard — your tracks out, their tracks in · nothing else leaves the machine. <span class="tools-chip">PRO</span></div>' +
      '<label class="tools-lab">ENDPOINT</label>' +
      '<input class="tools-in" id="tak-endpoint" type="text" placeholder="tak.example.org:8089" value="' + esc(saved.endpoint || '') + '">' +
      '<div class="tools-checks">' +
      ['Team positions', 'Markers & markup', 'Reports', 'Camera index'].map(function (n, i) {
        var on = saved['share' + i] !== false;
        return '<label class="tm-check" style="display:flex;gap:6px;margin:4px 0"><input type="checkbox" data-tak-share="' + i + '"' + (on ? ' checked' : '') + '> SHARE — ' + n.toUpperCase() + '</label>';
      }).join('') + '</div>' +
      '<div style="margin-top:10px"><button type="button" class="tools-btn" id="tak-save">SAVE SETTINGS</button> ' +
      '<button type="button" class="tools-btn" disabled title="No bridge transport in this build">CONNECT — NO TRANSPORT IN THIS BUILD</button></div>' +
      '<div class="tools-plainline" id="tak-msg"></div>';
    pane.querySelector('#tak-save').addEventListener('click', function () {
      var out = { endpoint: pane.querySelector('#tak-endpoint').value.trim() };
      pane.querySelectorAll('[data-tak-share]').forEach(function (c) { out['share' + c.getAttribute('data-tak-share')] = c.checked; });
      try { localStorage.setItem('ci-tak-v1', JSON.stringify(out)); } catch (e) {}
      pane.querySelector('#tak-msg').textContent = 'Saved on this device. The bridge itself connects when a TAK transport is present.';
    });
  }
  /* T7-A — Offline area packs manager (fix pass I1): stored list, available
     areas with sizes, storage meter — the picked form. Downloads are not
     wired in this build; GET stays disabled and says why. */
  function panePacks(pane) {
    var AREAS = [['Provence, FR', 412], ['Bavaria, DE', 388], ['Snowdonia, GB', 204], ['Baltic Coast, PL', 356], ['Brecon Beacons, GB', 178]];
    pane.innerHTML =
      '<div class="tools-plainline"><b>OFFLINE PACKS</b> · map + feed snapshot + camera index — downloaded once, works with no connection.</div>' +
      '<div class="tools-plainline">STORAGE — 0 MB of 10 GB on this device · no packs stored.</div>' +
      '<div style="height:8px;border:1px solid rgba(127,206,240,.3);border-radius:4px;margin:6px 0 12px"><div style="height:100%;width:0%;background:#35c4dc"></div></div>' +
      AREAS.map(function (a) {
        return '<div class="tm-member"><div class="tm-member-main"><b>' + a[0] + '</b> <span class="tm-dim">' + a[1] + ' MB</span></div>' +
          '<button type="button" class="tools-btn" disabled title="Pack downloads are not wired in this build">GET — NOT WIRED IN THIS BUILD</button></div>';
      }).join('');
  }
  /* Delegating panes for the Dec 30 tool lanes (hash/redact/sun/
   * antenna/band/grid) — each pane module ships as its own file and
   * exposes a window hook; a missing module is stated honestly. */
  function paneRedact(pane) {
    if (window.CIToolsRedact) window.CIToolsRedact.mount(pane);
    else pane.innerHTML = '<div class="tools-plainline"><b>Photo Redaction did not load.</b><br>The pane module (tools-redact.js) is missing — reported honestly rather than faked.</div>';
  }
  function paneAntenna(pane) {
    if (window.CIAntennaPane) window.CIAntennaPane(pane);
    else pane.innerHTML = '<div class="tools-plainline"><b>Antenna Calculator did not load.</b></div>';
  }
  function paneBand(pane, t) {
    if (window.CIBandPane) { window.CIBandPane(pane, t); return; }
    panePhase(pane, t);
  }
  function setElapsed(t0) {
    var el = document.getElementById('tools-elapsed');
    if (el && t0) el.textContent = 'TOOK ' + Math.max(1, Math.round((Date.now() - t0) / 1000)) + ' S';
  }
  function panePhase(pane, t) {
    pane.innerHTML = '<div class="tools-plainline"><b>' + esc(DISPLAY[t.id] || t.label) + ' is a Phase ' +
      (t.phase || '—') + ' tool — not in this build yet.</b><br>' +
      esc(t.note || 'Its BASE engine lands in a later phase; nothing here is a placeholder pretending to work.') +
      (t.id === 'domain' ? '<br><br><button type="button" class="tools-btn" id="tools-goto-whois">OPEN WHOIS LOOKUP →</button>' : '') +
      '</div>';
    var b = pane.querySelector('#tools-goto-whois');
    if (b) b.addEventListener('click', function () { select('whois'); });
  }

  /* ---------- shared helpers ---------- */
  function postJson(path, payload) {
    return fetch(path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        return j;
      });
    });
  }
  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onload = function () { resolve(String(rd.result).split(',')[1] || ''); };
      rd.onerror = reject;
      rd.readAsDataURL(file);
    });
  }
  function uploadFile(file) {
    return fileToBase64(file).then(function (b64) {
      return postJson('/api/tools/upload', { filename: file.name, contentType: file.type, dataBase64: b64 });
    }).then(function (j) { return j.upload; });
  }
  function dropzone(elm, opts, onFile) {
    elm.classList.add('tools-drop');
    elm.innerHTML = '<b>Drop a photo</b>, or click to choose · JPG · PNG · HEIC' +
      '<small>' + esc(opts.hint) + '</small>';
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = opts.accept || 'image/*';
    if (opts.multiple) input.multiple = true;
    input.hidden = true;
    elm.appendChild(input);
    elm.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      if (input.files && input.files.length) onFile(opts.multiple ? input.files : input.files[0]);
      input.value = '';
    });
    ['dragover', 'dragenter'].forEach(function (ev) {
      elm.addEventListener(ev, function (e) { e.preventDefault(); elm.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      elm.addEventListener(ev, function (e) { e.preventDefault(); elm.classList.remove('over'); });
    });
    elm.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files;
      if (f && f.length) onFile(opts.multiple ? f : f[0]);
    });
  }
  function kvRows(rows) {
    return '<div class="tools-kv">' + rows.filter(function (r) { return r[1] != null && r[1] !== ''; }).map(function (r) {
      return '<div class="row"><span class="k">' + esc(r[0]) + '</span><span class="v">' + esc(r[1]) + '</span></div>';
    }).join('') + '</div>';
  }
  function fmtLatLon(lat, lon) {
    return Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S') + ' · ' +
           Math.abs(lon).toFixed(4) + '° ' + (lon >= 0 ? 'E' : 'W');
  }
  function destPt(lat, lon, distKm, brg) {
    var d = distKm / 6371, b = brg * Math.PI / 180, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    var lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [la2 * 180 / Math.PI, lo2 * 180 / Math.PI];
  }
  function circleGeoJson(lat, lon, radiusM) {
    var feats = [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} }];
    if (radiusM && radiusM > 0) {
      var pts = [];
      for (var i = 0; i <= 64; i++) {
        var p = destPt(lat, lon, radiusM / 1000, i * 360 / 64);
        pts.push([p[1], p[0]]);
      }
      feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} });
    }
    return { type: 'FeatureCollection', features: feats };
  }
  function destroyInset() {
    if (S.insetMap) { try { S.insetMap.remove(); } catch (e) {} S.insetMap = null; }
  }
  /* The street-map inset: a real MapLibre map cloning the board's own
   * basemap style, pointed at the archive that covers the result —
   * a preview; SHOW ON MAP is the payoff on the real board. */
  function mountInset(elm, lat, lon, radiusM) {
    destroyInset();
    if (!window.maplibregl || !window.__boardMap || !window.__boardMap.getStyle) {
      elm.innerHTML = '<div class="inset-fallback">Map preview unavailable — the pin and radius are on the board via SHOW ON MAP.</div>';
      return;
    }
    try {
      var style = window.__boardMap.getStyle();
      if (!style || !style.sources || !style.sources.basemap) throw new Error('no board style');
      var inFL = lat > 23.5 && lat < 32 && lon > -88.5 && lon < -79;
      var inDetail = lat >= 27.9 && lat <= 29.7 && lon >= -82.6 && lon <= -80.1;
      var inNYDetail = lat >= 40.67 && lat <= 40.90 && lon >= -74.06 && lon <= -73.88;
      var inRTDetail = lat >= 51.85 && lat <= 52.03 && lon >= 3.92 && lon <= 4.68;
      var url = inDetail ? 'pmtiles:///maps/florida.pmtiles'
        : inNYDetail ? 'pmtiles:///maps/new-york.pmtiles'
        : inRTDetail ? 'pmtiles:///maps/rotterdam.pmtiles'
        : inFL ? 'pmtiles:///maps/florida-wide.pmtiles' : 'pmtiles:///maps/world.pmtiles';
      var sources = { basemap: Object.assign({}, style.sources.basemap, { url: url }) };
      if (style.sources.worldbase) sources.worldbase = style.sources.worldbase;
      sources.toolsresult = { type: 'geojson', data: circleGeoJson(lat, lon, radiusM) };
      var layers = (style.layers || []).filter(function (l) {
        return !l.source || l.source === 'basemap' || l.source === 'worldbase';
      }).map(function (l) { return Object.assign({}, l); });
      layers.push({ id: 'tools-result-fill', type: 'fill', source: 'toolsresult', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#7fcef0', 'fill-opacity': 0.13 } });
      layers.push({ id: 'tools-result-ring', type: 'line', source: 'toolsresult', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#7fcef0', 'line-width': 1.6, 'line-dasharray': [3, 2] } });
      layers.push({ id: 'tools-result-pt', type: 'circle', source: 'toolsresult', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#7fcef0', 'circle-stroke-color': '#06283d', 'circle-stroke-width': 2 } });
      var spec = { version: 8, sources: sources, layers: layers };
      if (style.glyphs) spec.glyphs = style.glyphs;
      if (style.sprite) spec.sprite = style.sprite;
      var m = new maplibregl.Map({
        container: elm, style: spec, center: [lon, lat], zoom: 13,
        interactive: false, attributionControl: false, fadeDuration: 0,
      });
      m.on('load', function () {
        try {
          if (radiusM && radiusM > 0) {
            var ne = destPt(lat, lon, radiusM * 1.45 / 1000, 45), sw = destPt(lat, lon, radiusM * 1.45 / 1000, 225);
            m.fitBounds([[sw[1], sw[0]], [ne[1], ne[0]]], { padding: 26, animate: false });
          } else m.setZoom(14);
        } catch (e) {}
      });
      S.insetMap = m;
    } catch (e) {
      elm.innerHTML = '<div class="inset-fallback">Map preview unavailable — the pin and radius are on the board via SHOW ON MAP.</div>';
    }
  }
  /* SHOW ON MAP: save a real board pin, close the tile, fly the board
   * to it through the jump gate. The board returns exactly as left
   * when the workspace reopens. */
  function showOnMap(c) {
    var lat = c.lat, lon = c.lon, radiusM = c.radiusM || 0;
    closeWs();
    postJson('/api/pins', {
      savePin: {
        name: String(c.label || 'Tools result').slice(0, 90), lat: lat, lon: lon,
        icon: 'pin', color: '#34E0C8',
        note: 'Tools result' + (radiusM ? ' · ±' + radiusM + ' m' : ''),
      },
      reason: 'tools show-on-map',
    }).catch(function () {}).then(function () {
      var done = function () {};
      try { if (window.BoardPins && BoardPins.reload) BoardPins.reload(); } catch (e) {}
      var map = window.__boardMap;
      if (map && window.CrucixJump) {
        if (radiusM > 0) {
          var ne = destPt(lat, lon, radiusM * 1.5 / 1000, 45), sw = destPt(lat, lon, radiusM * 1.5 / 1000, 225);
          CrucixJump.gatedFitBounds(map, [[sw[1], sw[0]], [ne[1], ne[0]]], { maxZoom: 17, padding: 60 }).then(done, done);
        } else {
          CrucixJump.gatedFlyTo(map, { center: [lon, lat], zoom: Math.max(map.getZoom(), 13) }).then(done, done);
        }
      }
    });
  }
  function coordActions(container, c) {
    var show = container.querySelector('[data-act="show"]');
    var save = container.querySelector('[data-act="save"]');
    var copy = container.querySelector('[data-act="copy"]');
    if (show) show.addEventListener('click', function () { showOnMap(c); });
    if (save) save.addEventListener('click', function () {
      saveCase({ tool: c.tool || S.current, label: c.label, lat: c.lat, lon: c.lon, radiusM: c.radiusM || 0 });
      save.textContent = 'SAVED ✓';
      save.disabled = true;
    });
    if (copy) copy.addEventListener('click', function () {
      var txt = c.lat.toFixed(6) + ', ' + c.lon.toFixed(6);
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {});
      copy.textContent = 'COPIED ✓';
      setTimeout(function () { copy.textContent = 'COPY COORDS'; }, 1400);
    });
  }
  function actionsHtml() {
    return '<div class="tools-actions">' +
      '<button type="button" class="tools-btn primary" data-act="show">◎ SHOW ON MAP</button>' +
      '<button type="button" class="tools-btn" data-act="save">SAVE RESULT</button>' +
      '<button type="button" class="tools-btn" data-act="copy">COPY COORDS</button></div>';
  }

  /* ---------- Photo Geolocation (BASE: EXIF GPS) ---------- */
  function paneGeolocate(pane) {
    var st = S.tools.geolocate || (S.tools.geolocate = {});
    pane.innerHTML =
      '<div class="tools-cols"><div class="tools-col-photo">' +
        '<div class="tools-photo" id="tg-photo"><div class="ph-empty">No photo yet.<br>Drop one and the BASE tool reads what the file itself carries — starting with its embedded GPS.</div></div>' +
        '<div id="tg-drop"></div>' +
        '<div class="tools-counts"><div class="row"><span>Photos this session</span><span class="n" id="tg-nphotos">0</span></div>' +
        '<div class="row"><span>Saved results</span><span class="n" id="tg-nsaved">0</span></div></div>' +
      '</div><div class="tools-col-result" id="tg-result">' +
        '<p class="tools-note">The BASE answer comes from <b>what the image shows and what the file carries</b>: embedded GPS first. ' +
        'When a file carries no location, this pane says so plainly — it never invents one.</p>' +
      '</div></div>';
    dropzone(pane.querySelector('#tg-drop'), { hint: 'Read on this device first — the base tool never needs the photo uploaded anywhere else.' }, function (file) {
      runGeolocate(pane, file);
    });
    if (st.previewUrl) renderPhotoCard(pane, st);
    if (st.result) renderGeoResult(pane, st);
    syncCounts(pane);
  }
  function syncCounts(pane) {
    var a = pane.querySelector('#tg-nphotos'), b = pane.querySelector('#tg-nsaved');
    if (a) a.textContent = S.photos;
    if (b) b.textContent = S.cases.length;
  }
  function renderPhotoCard(pane, st) {
    var card = pane.querySelector('#tg-photo');
    if (!card) return;
    card.innerHTML =
      (st.previewUrl ? '<img alt="photo under analysis" src="' + st.previewUrl + '">' : '<div class="ph-empty">Preview unavailable for this format — the file still reads.</div>') +
      '<span class="fn">' + esc(st.filename || 'photo') + '</span>' +
      (st.dims ? '<span class="dm">' + esc(st.dims) + '</span>' : '') +
      (st.gpsState === 'has' ? '<span class="gpsflag has">GPS IN FILE</span>'
        : st.gpsState === 'none' ? '<span class="gpsflag none">NO GPS IN FILE</span>' : '');
  }
  function runGeolocate(pane, file) {
    var st = S.tools.geolocate;
    st.file = file; st.filename = file.name; st.gpsState = null; st.result = null;
    if (st.previewUrl) URL.revokeObjectURL(st.previewUrl);
    st.previewUrl = /^image\//.test(file.type) ? URL.createObjectURL(file) : null;
    var img = new Image();
    img.onload = function () { st.dims = img.naturalWidth + ' × ' + img.naturalHeight; renderPhotoCard(pane, st); };
    img.onerror = function () { st.dims = null; renderPhotoCard(pane, st); };
    if (st.previewUrl) img.src = st.previewUrl;
    renderPhotoCard(pane, st);
    var res = pane.querySelector('#tg-result');
    res.innerHTML = '<p class="tools-busy">Reading the file…</p>';
    var t0 = Date.now();
    uploadFile(file).then(function (up) {
      st.uploadId = up.id;
      return postJson('/api/tools/metadata', { uploadId: up.id });
    }).then(function (j) {
      S.photos++;
      st.result = j.result; st.fileInfo = j.file;
      if (j.result.dimensions) st.dims = j.result.dimensions.width + ' × ' + j.result.dimensions.height;
      st.gpsState = j.result.gps ? 'has' : 'none';
      renderPhotoCard(pane, st);
      renderGeoResult(pane, st);
      syncCounts(pane);
      setElapsed(t0);
    }).catch(function (e) {
      res.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>';
    });
  }
  function renderGeoResult(pane, st) {
    var res = pane.querySelector('#tg-result');
    if (!res || !st.result) return;
    var r = st.result;
    if (r.gps) {
      var radiusM = r.gps.accuracyM ? Math.round(r.gps.accuracyM) : null;
      var evi = '<div class="tools-evi">' +
        '<div class="row"><span class="ck">✓</span><span class="txt">GPS coordinates embedded in the file itself' +
          (radiusM ? ' — the camera stated its own accuracy as ±' + radiusM + ' m' : ' — the file states no accuracy figure, so no radius is claimed') +
          '</span><span class="tools-wchip strong">STRONG</span></div>' +
        (r.device && r.device.model ? '<div class="row"><span class="ck">✓</span><span class="txt">Captured on ' + esc([r.device.make, r.device.model].filter(Boolean).join(' ')) + '</span><span class="tools-wchip support">SUPPORTING</span></div>' : '') +
        (r.takenAt ? '<div class="row"><span class="ck">✓</span><span class="txt">Capture time in file: ' + esc(r.takenAt) + (r.offsetTime ? ' (offset ' + esc(r.offsetTime) + ')' : '') + '</span><span class="tools-wchip support">SUPPORTING</span></div>' : '') +
        '</div>';
      res.innerHTML =
        '<div class="tools-inset" id="tg-inset"></div>' +
        '<div class="tools-eyebrow">FROM THE FILE ITSELF · EMBEDDED GPS</div>' +
        '<div class="tools-verdict">Pinned by the photo\u2019s own GPS</div>' +
        '<div class="tools-coords">' + esc(fmtLatLon(r.gps.latitude, r.gps.longitude)) +
          (radiusM ? '<span class="tools-chip ok">±' + radiusM + ' M · FILE-STATED</span>' : '<span class="tools-chip warn">NO ACCURACY FIGURE IN FILE</span>') + '</div>' +
        evi + actionsHtml();
      mountInset(res.querySelector('#tg-inset'), r.gps.latitude, r.gps.longitude, radiusM);
      coordActions(res, { tool: 'geolocate', label: (st.filename || 'Photo') + ' — file GPS', lat: r.gps.latitude, lon: r.gps.longitude, radiusM: radiusM || 0 });
    } else {
      res.innerHTML =
        '<div class="tools-eyebrow">BASE RESULT</div>' +
        '<div class="tools-verdict">No location data in the file</div>' +
        '<p class="tools-note" style="margin-top:10px">This photo carries <b>no embedded GPS</b>' +
        (r.fieldsFound ? ' — ' + r.fieldsFound + ' other metadata field' + (r.fieldsFound === 1 ? '' : 's') + ' were read (see Image Metadata)' : '') +
        '. Messaging apps strip location from most photos, so this is the common case, not a dead end — ' +
        'but the BASE tool will not guess a place from the scene.' +
        (r.takenAt ? '<br><br>What the file does give: capture time <b>' + esc(r.takenAt) + '</b>' + (r.offsetTime ? ' with offset ' + esc(r.offsetTime) : '') + (r.device && r.device.model ? ', device <b>' + esc([r.device.make, r.device.model].filter(Boolean).join(' ')) + '</b>' : '') + '.' : '') +
        (enhancedFor('geolocate')
          ? '<br><br>A vision model is connected — scene reasoning is the ENHANCED tier and lands in Phase 3; it is not wired in this build, so no AI answer is shown rather than a fake one.'
          : '') +
        '</p>' +
        (r.note ? '<p class="tools-note">' + esc(r.note) + '</p>' : '');
    }
  }

  /* ---------- Image Metadata ---------- */
  function paneMetadata(pane) {
    var st = S.tools.metadata || (S.tools.metadata = {});
    pane.innerHTML = '<div id="tm-drop"></div><div id="tm-out">' +
      (st.result ? '' : '<p class="tools-note" style="margin-top:12px">Everything embedded in the file: GPS, capture time, device, dimensions, and whether it carries Content Credentials.</p>') + '</div>';
    dropzone(pane.querySelector('#tm-drop'), { hint: 'The file is held in memory only and never written to disk.' }, function (file) {
      st.file = file;
      var out = pane.querySelector('#tm-out');
      out.innerHTML = '<p class="tools-busy">Reading…</p>';
      var t0 = Date.now();
      uploadFile(file).then(function (up) {
        st.uploadId = up.id;
        return postJson('/api/tools/metadata', { uploadId: up.id });
      }).then(function (j) {
        S.photos++;
        st.result = j.result; st.filename = file.name;
        renderMetadata(pane, st);
        setElapsed(t0);
      }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
    });
    if (st.result) renderMetadata(pane, st);
  }
  function renderMetadata(pane, st) {
    var out = pane.querySelector('#tm-out');
    var r = st.result;
    var rows = [
      ['File', st.filename],
      ['GPS', r.gps ? fmtLatLon(r.gps.latitude, r.gps.longitude) + (r.gps.accuracyM ? ' · ±' + Math.round(r.gps.accuracyM) + ' m (file-stated)' : '') : 'none in file'],
      ['Altitude', r.gps && r.gps.altitudeM != null ? r.gps.altitudeM + ' m' : null],
      ['Captured', r.takenAt ? r.takenAt + (r.offsetTime ? ' (offset ' + r.offsetTime + ')' : '') : null],
      ['Device', [r.device.make, r.device.model].filter(Boolean).join(' ') || null],
      ['Software', r.device.software],
      ['Lens', r.device.lens],
      ['Dimensions', r.dimensions ? r.dimensions.width + ' × ' + r.dimensions.height : null],
      ['Content Credentials', r.c2pa && r.c2pa.present ? 'present — open AI Image Check for the full read' : 'none embedded'],
      ['Fields read', String(r.fieldsFound)],
    ];
    out.innerHTML = kvRows(rows) +
      (r.note ? '<p class="tools-note" style="margin-top:10px">' + esc(r.note) + '</p>' : '') +
      '<div class="tools-actions">' +
      (r.gps ? '<button type="button" class="tools-btn primary" id="tm-show">◎ SHOW ON MAP</button>' : '') +
      '<button type="button" class="tools-btn" id="tm-strip">STRIP A COPY →</button>' +
      '<button type="button" class="tools-btn" id="tm-check">CHECK AUTHENTICITY →</button></div>';
    var show = out.querySelector('#tm-show');
    if (show) show.addEventListener('click', function () {
      showOnMap({ label: (st.filename || 'Photo') + ' — file GPS', lat: r.gps.latitude, lon: r.gps.longitude, radiusM: r.gps.accuracyM ? Math.round(r.gps.accuracyM) : 0 });
    });
    out.querySelector('#tm-strip').addEventListener('click', function () {
      if (st.file) { var s2 = S.tools.stripper || (S.tools.stripper = {}); s2.pending = [st.file]; }
      select('stripper');
    });
    out.querySelector('#tm-check').addEventListener('click', function () {
      var a = S.tools.aicheck || (S.tools.aicheck = {});
      a.uploadId = st.uploadId; a.filename = st.filename; a.autoRun = true;
      select('aicheck');
    });
  }

  /* ---------- Metadata Stripper (on-device) ---------- */
  function paneStripper(pane) {
    var st = S.tools.stripper || (S.tools.stripper = {});
    pane.innerHTML =
      '<p class="tools-note">Runs <b>entirely on this device</b> — the file is rebuilt from only the parts needed to draw the picture, then re-scanned to prove the metadata is gone. The photo is never uploaded. JPEG · PNG · WebP · GIF (HEIC/AVIF are reported honestly — this build cannot safely rebuild them).</p>' +
      '<div id="ts-drop" style="margin-top:12px"></div><div class="tools-files" id="ts-out"></div>';
    dropzone(pane.querySelector('#ts-drop'), { hint: 'Up to 20 files at once. You get a cleaned copy of each — originals are untouched.', multiple: true, accept: 'image/*' }, function (files) {
      stripFiles(pane, Array.prototype.slice.call(files));
    });
    if (st.pending && st.pending.length) { var p = st.pending; st.pending = null; stripFiles(pane, p); }
  }
  function stripFiles(pane, files) {
    var out = pane.querySelector('#ts-out');
    files.slice(0, 20).forEach(function (file) {
      var row = document.createElement('div');
      row.className = 'tools-file';
      row.innerHTML = '<div class="top"><span class="nm">' + esc(file.name) + '</span><span class="tools-chip">READING…</span></div>';
      out.prepend(row);
      file.arrayBuffer().then(function (ab) {
        var u8 = new Uint8Array(ab);
        var r = window.CIToolsStrip ? CIToolsStrip.strip(u8) : { ok: false, error: 'stripper core did not load' };
        if (!r.ok) {
          row.innerHTML = '<div class="top"><span class="nm">' + esc(file.name) + '</span><span class="tools-chip warn">NOT STRIPPED</span></div>' +
            '<div class="meta">' + esc(r.error || 'unsupported') + '</div>';
          return;
        }
        var mime = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[r.kind] || 'application/octet-stream';
        var url = URL.createObjectURL(new Blob([r.out], { type: mime }));
        var cleanName = file.name.replace(/(\.[^.]+)?$/, '-clean$1');
        row.innerHTML = '<div class="top"><span class="nm">' + esc(file.name) + '</span>' +
          (r.verified ? '<span class="tools-chip ok">VERIFIED CLEAN ✓</span>' : '<span class="tools-chip warn">RE-SCAN FOUND REMAINDERS</span>') +
          '<span style="flex:1"></span><a class="tools-btn primary" style="text-decoration:none;padding:7px 12px" href="' + url + '" download="' + esc(cleanName) + '">DOWNLOAD CLEAN COPY</a></div>' +
          '<div class="meta">Removed: ' + esc(r.removed.length ? r.removed.join(' · ') : 'nothing was embedded') +
          '<br>Size ' + r.sizeBefore.toLocaleString() + ' → ' + r.sizeAfter.toLocaleString() + ' bytes · the cleaned file was re-scanned after rebuild' +
          (r.verified ? ' and carries none of the metadata classes the scanner knows.' : ': ' + esc((r.remaining || []).join(' · '))) + '</div>';
      }).catch(function (e) {
        row.innerHTML = '<div class="top"><span class="nm">' + esc(file.name) + '</span></div><div class="meta">' + esc(e.message) + '</div>';
      });
    });
  }

  /* ---------- AI & authenticity check (C2PA BASE) ---------- */
  function paneAicheck(pane) {
    var st = S.tools.aicheck || (S.tools.aicheck = {});
    pane.innerHTML = '<div id="ta-drop"></div><div id="ta-out">' +
      '<p class="tools-note" style="margin-top:12px">BASE reads <b>Content Credentials (C2PA)</b>: a signed manifest some cameras and AI generators embed. ' +
      'Signals are reported as signals — never a bare AI / REAL verdict.</p></div>';
    dropzone(pane.querySelector('#ta-drop'), { hint: 'Held in memory only, never written to disk.' }, function (file) {
      st.file = file; st.filename = file.name; st.uploadId = null;
      runAicheck(pane, st, function () { return uploadFile(file).then(function (up) { st.uploadId = up.id; return up.id; }); });
    });
    if (st.autoRun && st.uploadId) { st.autoRun = false; runAicheck(pane, st, function () { return Promise.resolve(st.uploadId); }); }
    else if (st.result) renderAicheck(pane, st);
  }
  function runAicheck(pane, st, getId) {
    var out = pane.querySelector('#ta-out');
    out.innerHTML = '<p class="tools-busy">Checking…</p>';
    var t0 = Date.now();
    getId().then(function (id) { return postJson('/api/tools/aicheck', { uploadId: id }); }).then(function (j) {
      st.result = j;
      renderAicheck(pane, st);
      setElapsed(t0);
    }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
  }
  function renderAicheck(pane, st) {
    var out = pane.querySelector('#ta-out');
    var v = st.result;
    if (!v.present) {
      out.innerHTML = '<div class="tools-plainline" style="margin-top:14px"><b>No Content Credentials in this file.</b><br>' + esc(v.note) + '</div>' +
        '<p class="tools-note" style="margin-top:10px">' + esc(v.detectors ? v.detectors.note : '') + '</p>';
      return;
    }
    var sig = v.signature || {};
    var sigLine = sig.present
      ? (sig.verifies === true ? 'Signature verifies (' + esc(sig.alg || '') + ') — the file matches its manifest.'
        : sig.verifies === false ? 'SIGNATURE DOES NOT MATCH — the file was altered after signing, or the manifest was forged.'
        : 'Signature present (' + esc(sig.alg || '') + ') but could not be checked here.')
      : 'No signature structure decoded.';
    var rows = [
      ['Claim generator', v.claimGenerator],
      ['Verdict', v.aiDeclaredByManifest ? 'The manifest itself declares AI-generated / AI-edited content' : 'Manifest present; no AI source declared in it'],
      ['Signature', sigLine],
      ['Signer', sig.signer ? [sig.signer.subject, sig.signer.issuer].filter(Boolean).join(' · ') : null],
      ['Trust list', 'NOT checked in this build — a verifying signature proves the file matches its manifest, not that the signer is who they claim to be'],
    ];
    var assertions = (v.assertions || []).map(function (a) {
      return '<div class="row"><span class="ck">✓</span><span class="txt">' +
        esc(a.type === 'action' ? ('Action: ' + (a.action || '?') + (a.softwareAgent ? ' · ' + a.softwareAgent : '') + (a.digitalSourceType ? ' · ' + a.digitalSourceType : ''))
          : ('Source type: ' + (a.digitalSourceType || '?'))) + '</span></div>';
    }).join('');
    out.innerHTML = kvRows(rows) +
      (assertions ? '<div class="tools-evi">' + assertions + '</div>' : '') +
      '<p class="tools-note" style="margin-top:10px">' + esc(v.note) + '</p>' +
      '<p class="tools-note">' + esc(v.detectors ? v.detectors.note : '') + '</p>';
  }

  /* ---------- Car lookup (VIN BASE) ---------- */
  function paneCar(pane) {
    var st = S.tools.car || (S.tools.car = {});
    pane.innerHTML =
      '<div class="tools-form"><input class="tools-input" id="tc-vin" placeholder="VIN — 17 characters" maxlength="24" value="' + esc(st.vin || '') + '">' +
      '<button type="button" class="tools-btn primary" id="tc-go">DECODE VIN</button></div>' +
      '<p class="tools-note">BASE is the VIN decoder: structural decode works offline (check digit, year, make, country); NHTSA vPIC enrichment fills model, engine and plant when the network answers — the result says which one you got.</p>' +
      '<div id="tc-out"></div>';
    var go = function () {
      var vinVal = pane.querySelector('#tc-vin').value.trim();
      st.vin = vinVal;
      var out = pane.querySelector('#tc-out');
      out.innerHTML = '<p class="tools-busy">Decoding…</p>';
      var t0 = Date.now();
      postJson('/api/tools/vin', { vin: vinVal }).then(function (j) {
        st.result = j; renderVin(pane, st); setElapsed(t0);
      }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
    };
    pane.querySelector('#tc-go').addEventListener('click', go);
    pane.querySelector('#tc-vin').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    if (st.result) renderVin(pane, st);
  }
  function renderVin(pane, st) {
    var j = st.result, s = j.structural || {}, v = j.vpic || {};
    var problems = (s.problems || []).map(function (p) {
      return '<div class="tools-err" style="margin-top:8px">' + esc(p) + '</div>';
    }).join('');
    pane.querySelector('#tc-out').innerHTML =
      '<div class="tools-eyebrow">' + (j.source === 'vpic-api' ? 'NHTSA vPIC · LIVE' : 'STRUCTURAL · OFFLINE') + '</div>' +
      '<div class="tools-verdict" style="font-size:21px">' + esc(j.summary || '—') + '</div>' + problems +
      kvRows([
        ['VIN', s.vin], ['Check digit', s.checkDigit ? (s.checkDigit.valid ? 'valid' : 'MISMATCH') : 'n/a'],
        ['Model year', s.modelYear], ['Make (WMI)', s.make ? s.make + ' — ' + s.makeNote : s.makeNote],
        ['Country', s.country],
        ['vPIC model', v.model], ['Trim', v.trim], ['Body', v.bodyClass], ['Engine', v.engine],
        ['Drive', v.driveType], ['Fuel', v.fuelType], ['Plant', v.plant], ['Manufacturer', v.manufacturer],
      ]) + '<p class="tools-note" style="margin-top:10px">' + esc(j.note) + '</p>';
  }

  /* ---------- Phone lookup ---------- */
  function panePhone(pane) {
    var st = S.tools.phone || (S.tools.phone = {});
    pane.innerHTML =
      '<div class="tools-form"><input class="tools-input" id="tp-num" placeholder="Phone number — e.g. +1 650 253 0000" value="' + esc(st.num || '') + '">' +
      '<button type="button" class="tools-btn primary" id="tp-go">LOOK UP</button></div>' +
      '<p class="tools-note">Fully offline: validity, region, line type and formats from the number itself. No reputation or spam score — that data is proprietary and is not faked here.</p>' +
      '<div id="tp-out"></div>';
    var go = function () {
      var val = pane.querySelector('#tp-num').value.trim();
      st.num = val;
      var out = pane.querySelector('#tp-out');
      out.innerHTML = '<p class="tools-busy">Looking up…</p>';
      postJson('/api/tools/phone', { number: val }).then(function (j) {
        st.result = j;
        out.innerHTML = kvRows([
          ['Valid', j.valid ? 'yes' : 'no'], ['Possible', j.possible ? 'yes' : 'no'],
          ['E.164', j.e164], ['International', j.international], ['National', j.national],
          ['Country code', j.countryCode != null ? '+' + j.countryCode : null], ['Region', j.region],
          ['Line type', j.lineType], ['Carrier', j.carrier || 'not in the bundled library build'],
        ]) + (j.notes ? '<p class="tools-note" style="margin-top:10px">' + esc(j.notes.join(' ')) + '</p>' : '');
      }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
    };
    pane.querySelector('#tp-go').addEventListener('click', go);
    pane.querySelector('#tp-num').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  /* ---------- IP lookup ---------- */
  function paneIp(pane) {
    var st = S.tools.ip || (S.tools.ip = {});
    pane.innerHTML =
      '<div class="tools-form"><input class="tools-input" id="ti-ip" placeholder="IPv4 address — e.g. 8.8.8.8" value="' + esc(st.ip || '') + '">' +
      '<button type="button" class="tools-btn primary" id="ti-go">LOOK UP</button></div>' +
      '<p class="tools-note">Geolocation from the database bundled with the app — works offline. The result states its own precision.</p>' +
      '<div id="ti-out"></div>';
    var go = function () {
      var val = pane.querySelector('#ti-ip').value.trim();
      st.ip = val;
      var out = pane.querySelector('#ti-out');
      out.innerHTML = '<p class="tools-busy">Looking up…</p>';
      postJson('/api/tools/ip', { ip: val }).then(function (j) {
        st.result = j;
        if (!j.found) { out.innerHTML = '<div class="tools-plainline">' + esc(j.note || 'Not in the bundled database.') + '</div>'; return; }
        out.innerHTML =
          (j.latitude != null ? '<div class="tools-inset" id="ti-inset"></div>' : '') +
          '<div class="tools-eyebrow">IP GEOLOCATION · ' + esc(String(j.precision || '').toUpperCase()) + ' PRECISION</div>' +
          '<div class="tools-verdict" style="font-size:21px">' + esc([j.city, j.region, j.country].filter(Boolean).join(' · ') || j.country || '—') + '</div>' +
          kvRows([
            ['Country', j.country ? j.country + (j.countryCode ? ' (' + j.countryCode + ')' : '') : null],
            ['Region', j.region], ['City', j.city],
            ['Coordinates', j.latitude != null ? fmtLatLon(j.latitude, j.longitude) : 'not in the bundled database'],
            ['Source', j.source],
          ]) + '<p class="tools-note" style="margin-top:10px">' + esc(j.note || '') + '</p>' +
          (j.latitude != null ? actionsHtml() : '');
        if (j.latitude != null) {
          mountInset(out.querySelector('#ti-inset'), j.latitude, j.longitude, 0);
          coordActions(out, { tool: 'ip', label: 'IP ' + val + ' — ' + (j.city || j.country || ''), lat: j.latitude, lon: j.longitude, radiusM: 0 });
        }
      }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
    };
    pane.querySelector('#ti-go').addEventListener('click', go);
    pane.querySelector('#ti-ip').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  /* ---------- WHOIS ---------- */
  function paneWhois(pane) {
    var st = S.tools.whois || (S.tools.whois = {});
    pane.innerHTML =
      '<div class="tools-form"><input class="tools-input" id="tw-dom" placeholder="Domain — e.g. example.com" value="' + esc(st.dom || '') + '">' +
      '<button type="button" class="tools-btn primary" id="tw-go">LOOK UP</button></div>' +
      '<p class="tools-note">Live RDAP query to the registry. Registrant data is shown only as the registry publishes it — redaction is respected, never worked around.</p>' +
      '<div id="tw-out"></div>';
    var go = function () {
      var val = pane.querySelector('#tw-dom').value.trim();
      st.dom = val;
      var out = pane.querySelector('#tw-out');
      out.innerHTML = '<p class="tools-busy">Querying the registry…</p>';
      postJson('/api/tools/whois', { query: val }).then(function (j) {
        st.result = j;
        out.innerHTML = kvRows([
          ['Domain', j.domain], ['Registrar', j.registrar],
          ['Registrant', j.registrantRedacted ? 'redacted by the registry' : j.registrant],
          ['Registered', j.registered], ['Expires', j.expires], ['Last changed', j.lastChanged],
          ['Status', (j.status || []).join(' · ')], ['Nameservers', (j.nameservers || []).join(' · ')],
          ['DNSSEC', j.dnssec ? (j.dnssec.delegationSigned ? 'signed' : 'unsigned') : null],
          ['Cached', j.cached ? 'yes — registry answer cached for an hour' : null],
        ]) + '<p class="tools-note" style="margin-top:10px">' + esc(j.note || '') + '</p>';
      }).catch(function (e) { out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>'; });
    };
    pane.querySelector('#tw-go').addEventListener('click', go);
    pane.querySelector('#tw-dom').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  /* ---------- Morse code (Signals; fully on-device) ----------
   * Pane form: Option A "The Key" + Option C's signal tape —
   * the operator's pick, 2026-12-30 (morse-options-2026-12-30.md). */
  var morsePlayback = null; // { ctx, timers:[], lamp, tape }
  function tapeReset(tape) {
    if (!tape) return;
    tape.marks.forEach(function (m) { m.classList.remove('keyed'); m.classList.remove('current'); });
    if (tape.head) tape.head.style.left = '0%';
    if (tape.pos) tape.pos.textContent = 'ELEMENT 0 OF ' + tape.count + ' · 0.0 S OF ' + (tape.totalMs / 1000).toFixed(1) + ' S';
  }
  function morseStop() {
    if (!morsePlayback) return;
    morsePlayback.timers.forEach(function (id) { clearTimeout(id); });
    if (morsePlayback.tape && morsePlayback.tape.raf) cancelAnimationFrame(morsePlayback.tape.raf);
    tapeReset(morsePlayback.tape);
    if (morsePlayback.ctx) { try { morsePlayback.ctx.close(); } catch (e) {} }
    if (morsePlayback.lamp) morsePlayback.lamp.classList.remove('on');
    morsePlayback = null;
    var b = document.getElementById('tzm-play');
    if (b) { b.disabled = false; b.textContent = '▶ PLAY · SOUND + LIGHT'; }
  }
  function paneMorse(pane) {
    var st = S.tools.morse || (S.tools.morse = { text: '', morse: '', wpm: 18, hz: 600 });
    pane.innerHTML =
      '<p class="tools-note">International Morse (ITU-R M.1677-1) — letters, digits, punctuation and prosigns. ' +
      'Type on either side and the other side follows; run a prosign together by wrapping it, e.g. <b>&lt;SOS&gt;</b>. ' +
      'Translation runs <b>entirely on this device</b> — the message is never uploaded.</p>' +
      '<div class="tzm-door"><button type="button" class="tools-btn" id="tzm-hear">HEAR LIVE CW → RECEIVER</button>' +
      '<span class="tzm-door-note">Live Morse is on the air right now — the Receiver tunes public SDRs to stations like 4XZ, the Israeli Navy\u2019s CW station.</span></div>' +
      '<div class="tools-morse-cols">' +
        '<div class="tools-morse-col"><div class="tools-morse-cap"><span>TEXT</span>' +
          '<button type="button" class="tools-btn tzm-copy" data-copy="text">COPY</button></div>' +
          '<textarea class="tools-textarea" id="tzm-text" placeholder="Type a message…" spellcheck="false">' + esc(st.text) + '</textarea>' +
          '<div class="tzm-warn" id="tzm-unsupported"></div></div>' +
        '<div class="tools-morse-col"><div class="tools-morse-cap"><span>MORSE</span>' +
          '<button type="button" class="tools-btn tzm-copy" data-copy="morse">COPY</button></div>' +
          '<textarea class="tools-textarea tools-morse-code" id="tzm-morse" placeholder="… or paste Morse here" spellcheck="false">' + esc(st.morse) + '</textarea>' +
          '<div class="tzm-warn" id="tzm-unknown"></div></div>' +
      '</div>' +
      '<div class="tzm-lamp" id="tzm-lamp">SIGNAL</div>' +
      '<div class="tzm-tape">' +
        '<div class="tzm-tape-head"><span class="tzm-tape-title" id="tzm-tape-title">SIGNAL TAPE</span>' +
        '<span class="tzm-tape-pos" id="tzm-tape-pos"></span></div>' +
        '<div class="tzm-tape-strip" id="tzm-tape-strip"></div>' +
      '</div>' +
      '<div class="tzm-controls">' +
        '<button type="button" class="tools-btn primary" id="tzm-play">▶ PLAY · SOUND + LIGHT</button>' +
        '<button type="button" class="tools-btn" id="tzm-flash">FLASH ONLY</button>' +
        '<button type="button" class="tools-btn" id="tzm-stop">STOP</button>' +
        '<label>SPEED <input type="range" id="tzm-wpm" min="5" max="40" step="1" value="' + st.wpm + '"><span id="tzm-wpm-v">' + st.wpm + ' WPM</span></label>' +
        '<label>TONE <input type="range" id="tzm-hz" min="300" max="1000" step="10" value="' + st.hz + '"><span id="tzm-hz-v">' + st.hz + ' HZ</span></label>' +
      '</div>' +
      '<div class="tzm-stats" id="tzm-timing"></div>' +
      '<div class="tzm-filecap">FILE CONVERSION</div>' +
      '<div id="tzm-drop"></div><div id="tzm-fileout"></div>';
    var textEl = pane.querySelector('#tzm-text');
    var morseEl = pane.querySelector('#tzm-morse');
    var syncing = false;
    function refreshReadout(enc, dec) {
      var core = window.CIMorse;
      if (enc) st.lastEnc = enc;
      if (dec) st.lastDec = dec;
      enc = enc || st.lastEnc; dec = dec || st.lastDec;
      var uw = pane.querySelector('#tzm-unsupported');
      var uk = pane.querySelector('#tzm-unknown');
      if (enc && enc.unsupported.length) {
        uw.textContent = 'No ITU code for: ' + enc.unsupported.map(function (u) { return '“' + u.text + '”'; }).join(', ') + ' — omitted from the Morse, named here rather than dropped silently.';
      } else uw.textContent = '';
      if (dec && dec.unknown.length) {
        uk.textContent = 'Unknown code group(s): ' + dec.unknown.join(', ') + ' — shown as # in the text.';
      } else uk.textContent = '';
      var tEl = pane.querySelector('#tzm-timing');
      if (core && st.morse.trim()) {
        var s = core.toSchedule(st.morse, st.wpm);
        var cell = function (k, v) { return '<div class="cell"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; };
        tEl.innerHTML = cell('ELEMENTS', s.dits + s.dahs) + cell('DITS', s.dits) + cell('DAHS', s.dahs) +
          cell('ON AIR', (s.totalMs / 1000).toFixed(1) + ' S') + cell('UNIT', Math.round(s.unitMs) + ' MS');
      } else tEl.innerHTML = '';
      renderTape();
    }
    /* Signal tape (Option C's section, in A's flow under the lamp):
     * the message drawn from the same PARIS schedule the players
     * consume — one mark per element, each cell's width = its real
     * units, off-segments as the gaps between marks. At rest every
     * mark is upcoming and the head sits at element 0; during
     * playback morsePlay drives the keyed/current states and the
     * head off the same clock as the sidetone and the lamp. No
     * message -> an honest empty state, never fake marks. */
    var tapeStrip = pane.querySelector('#tzm-tape-strip');
    var tapeTitle = pane.querySelector('#tzm-tape-title');
    var tapePos = pane.querySelector('#tzm-tape-pos');
    function renderTape() {
      if (morsePlayback) return; // a live playback owns its tape until it stops
      var core = window.CIMorse;
      if (!core || !st.morse.trim()) {
        tapeTitle.textContent = 'SIGNAL TAPE';
        tapePos.textContent = '';
        tapeStrip.innerHTML = '<div class="tzm-tape-empty">No message yet — type above and the tape is drawn from the real keying schedule.</div>';
        return;
      }
      var s = core.toSchedule(st.morse, st.wpm);
      var html = '';
      var idx = 0;
      var acc = 0;
      s.segments.forEach(function (seg) {
        var dur = seg.units * s.unitMs;
        if (seg.on) {
          html += '<div class="tzm-tape-cell" style="flex:' + seg.units + ' 1 0%"><div class="tzm-tape-mark" data-start="' + Math.round(acc) + '" data-end="' + Math.round(acc + dur) + '"></div></div>';
          idx++;
        } else {
          html += '<div class="tzm-tape-cell" style="flex:' + seg.units + ' 1 0%"></div>';
        }
        acc += dur;
      });
      html += '<div class="tzm-tape-cursor" id="tzm-tape-cursor" style="left:0%"></div>';
      tapeStrip.innerHTML = html;
      var label = (st.text || '').trim();
      tapeTitle.textContent = 'SIGNAL TAPE' + (label ? ' — ' + label : '');
      tapePos.textContent = 'ELEMENT 0 OF ' + idx + ' · 0.0 S OF ' + (s.totalMs / 1000).toFixed(1) + ' S';
    }
    function fromText() {
      if (syncing || !window.CIMorse) return;
      syncing = true;
      st.text = textEl.value;
      var enc = window.CIMorse.encode(st.text);
      st.morse = enc.morse;
      morseEl.value = st.morse;
      syncing = false;
      refreshReadout(enc, null);
    }
    function fromMorse() {
      if (syncing || !window.CIMorse) return;
      syncing = true;
      st.morse = morseEl.value;
      var dec = window.CIMorse.decode(st.morse);
      st.text = dec.text;
      textEl.value = st.text;
      syncing = false;
      refreshReadout(null, dec);
    }
    textEl.addEventListener('input', fromText);
    morseEl.addEventListener('input', fromMorse);
    pane.querySelector('#tzm-hear').addEventListener('click', function () { select('receiver'); });
    pane.querySelectorAll('.tzm-copy').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-copy') === 'text' ? textEl.value : morseEl.value;
        if (navigator.clipboard) navigator.clipboard.writeText(v).catch(function () {});
        b.textContent = 'COPIED ✓';
        setTimeout(function () { b.textContent = 'COPY'; }, 1400);
      });
    });
    pane.querySelector('#tzm-wpm').addEventListener('input', function (e) {
      st.wpm = Number(e.target.value);
      pane.querySelector('#tzm-wpm-v').textContent = st.wpm + ' WPM';
      refreshReadout(null, null);
    });
    pane.querySelector('#tzm-hz').addEventListener('input', function (e) {
      st.hz = Number(e.target.value);
      pane.querySelector('#tzm-hz-v').textContent = st.hz + ' HZ';
    });
    pane.querySelector('#tzm-play').addEventListener('click', function () { morsePlay(pane, st, false); });
    pane.querySelector('#tzm-flash').addEventListener('click', function () { morsePlay(pane, st, true); });
    pane.querySelector('#tzm-stop').addEventListener('click', morseStop);
    /* File conversion: local text goes up through the memory-only
     * store (never written to disk) and the converted file comes
     * back as a download; the result also loads into the fields
     * above so it can be played or flashed straight away. */
    var dz = pane.querySelector('#tzm-drop');
    dz.classList.add('tools-drop');
    dz.innerHTML = '<b>Drop a text file</b>, or click to choose · .TXT' +
      '<small>A file of plain text comes back as Morse; a file of Morse comes back as plain text — the direction is read from the content. Held in memory only, never written to disk.</small>';
    var finput = document.createElement('input');
    finput.type = 'file'; finput.accept = '.txt,.text,.md,text/plain'; finput.hidden = true;
    dz.appendChild(finput);
    dz.addEventListener('click', function () { finput.click(); });
    finput.addEventListener('change', function () {
      if (finput.files && finput.files.length) morseConvertFile(pane, st, finput.files[0]);
      finput.value = '';
    });
    ['dragover', 'dragenter'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
    });
    dz.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files;
      if (f && f.length) morseConvertFile(pane, st, f[0]);
    });
    if (st.text) fromText(); else if (st.morse) fromMorse(); else refreshReadout(null, null);
  }
  function morsePlay(pane, st, lightOnly) {
    morseStop();
    var core = window.CIMorse;
    if (!core || !st.morse.trim()) return;
    var sched = core.toSchedule(st.morse, st.wpm);
    if (!sched.segments.length) return;
    var lamp = pane.querySelector('#tzm-lamp');
    var playBtn = pane.querySelector('#tzm-play');
    var timers = [];
    /* Signal tape: driven off the same schedule and the same
     * 80 ms lead-in as the lamp timers and the audio clock, so
     * the head, the light and the tone stay in step. */
    var tape = null;
    var tapeStripEl = pane.querySelector('#tzm-tape-strip');
    var tapeMarks = tapeStripEl ? Array.prototype.slice.call(tapeStripEl.querySelectorAll('.tzm-tape-mark')) : [];
    if (tapeStripEl && tapeMarks.length) {
      tape = { marks: tapeMarks, head: pane.querySelector('#tzm-tape-cursor'), pos: pane.querySelector('#tzm-tape-pos'),
        totalMs: sched.totalMs, count: tapeMarks.length, raf: 0 };
      var startAt = performance.now() + 80;
      var step = function () {
        if (!morsePlayback || morsePlayback.tape !== tape) return;
        var el = performance.now() - startAt;
        if (el < 0) el = 0;
        if (tape.head) tape.head.style.left = (tape.totalMs > 0 ? Math.min(1, el / tape.totalMs) * 100 : 0).toFixed(2) + '%';
        var cur = 0;
        for (var i = 0; i < tape.marks.length; i++) {
          var mk = tape.marks[i];
          var s0 = Number(mk.getAttribute('data-start'));
          var e0 = Number(mk.getAttribute('data-end'));
          if (el >= e0) { mk.classList.add('keyed'); mk.classList.remove('current'); cur = i + 1; }
          else if (el >= s0) { mk.classList.add('current'); mk.classList.remove('keyed'); cur = i + 1; }
          else mk.classList.remove('keyed', 'current');
        }
        if (tape.pos) tape.pos.textContent = 'ELEMENT ' + cur + ' OF ' + tape.count + ' · ' +
          (Math.min(el, tape.totalMs) / 1000).toFixed(1) + ' S OF ' + (tape.totalMs / 1000).toFixed(1) + ' S';
        if (el <= tape.totalMs) tape.raf = requestAnimationFrame(step);
      };
      tape.raf = requestAnimationFrame(step);
    }
    var ctx = null;
    if (!lightOnly) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = st.hz;
        gain.gain.setValueAtTime(0, ctx.currentTime);
        osc.connect(gain); gain.connect(ctx.destination);
        var t = ctx.currentTime + 0.08;
        var cursor = t;
        sched.segments.forEach(function (seg) {
          var dur = seg.units * sched.unitMs / 1000;
          if (seg.on) {
            gain.gain.linearRampToValueAtTime(0.22, cursor + 0.004);
            gain.gain.setValueAtTime(0.22, cursor + Math.max(0.004, dur - 0.004));
            gain.gain.linearRampToValueAtTime(0, cursor + dur);
          }
          cursor += dur;
        });
        osc.start(t); osc.stop(cursor + 0.05);
      }
    }
    var elapsed = 80; // matches the audio lead-in
    sched.segments.forEach(function (seg) {
      var durMs = seg.units * sched.unitMs;
      if (seg.on) {
        timers.push(setTimeout(function () { if (lamp) lamp.classList.add('on'); }, elapsed));
        timers.push(setTimeout(function () { if (lamp) lamp.classList.remove('on'); }, elapsed + durMs));
      }
      elapsed += durMs;
    });
    timers.push(setTimeout(morseStop, elapsed + 120));
    morsePlayback = { ctx: ctx, timers: timers, lamp: lamp, tape: tape };
    if (playBtn) { playBtn.disabled = true; playBtn.textContent = 'KEYING…'; }
  }
  function morseConvertFile(pane, st, file) {
    var out = pane.querySelector('#tzm-fileout');
    out.innerHTML = '<p class="tools-busy">Converting ' + esc(file.name) + '…</p>';
    uploadFile(file).then(function (up) {
      return postJson('/api/tools/morse', { uploadId: up.id });
    }).then(function (j) {
      var blobUrl = URL.createObjectURL(new Blob([j.output], { type: 'text/plain' }));
      var named = (j.unsupported && j.unsupported.length)
        ? '<div class="tzm-warn">' + esc(j.note) + '</div>'
        : (j.unknown && j.unknown.length) ? '<div class="tzm-warn">' + esc(j.note) + '</div>' : '';
      out.innerHTML = '<div class="tools-file"><div class="top"><span class="nm">' + esc(file.name) + '</span>' +
        '<span class="tools-chip ok">' + (j.direction === 'text-to-morse' ? 'TEXT → MORSE' : 'MORSE → TEXT') + '</span>' +
        '<span style="flex:1"></span><a class="tools-btn primary" style="text-decoration:none;padding:7px 12px" href="' + blobUrl + '" download="' + esc(j.outputFilename || 'converted.txt') + '">DOWNLOAD ' + esc(j.outputFilename || 'CONVERTED.TXT') + '</a></div>' +
        '<div class="meta">' + j.inputChars.toLocaleString() + ' characters in · ' + j.output.length.toLocaleString() + ' characters out · converted result is loaded into the fields above, ready to play</div>' + named + '</div>';
      if (j.direction === 'text-to-morse') {
        st.morse = j.output;
        pane.querySelector('#tzm-morse').value = j.output;
        pane.querySelector('#tzm-morse').dispatchEvent(new Event('input'));
      } else {
        st.text = j.output;
        pane.querySelector('#tzm-text').value = j.output;
        pane.querySelector('#tzm-text').dispatchEvent(new Event('input'));
      }
    }).catch(function (e) {
      out.innerHTML = '<div class="tools-err">' + esc(e.message) + '</div>';
    });
  }

  /* ---------- Receiver (Signals; curated HF directory) ----------
   * Pane form: Option B "The Dial" — the operator's pick, 2026-12-30
   * (receiver-options-2026-12-30.md). Compact directory at the
   * left, the dial in the centre, receiver cards at the right.
   * The mock's spectrum block does NOT ship — it was a captioned
   * layout sketch; v1 has no spectrum of its own (the live
   * waterfall lives in the receiver's window). The band strip IS
   * real: its dots are the directory's actual frequencies at true
   * positions on 0–30 MHz. Listening always opens the receiver's
   * own window, pre-tuned — there is no in-pane player in v1.
   * Local receivers (detected on this machine, badged LOCAL) are a
   * first-class source class in the same right column. */
  function rxUrl(rx, freqKhz, mode) {
    // Mirrors src/tools/receiver-directory.js listenUrl().
    if (rx.type === 'kiwisdr') return rx.baseUrl + '?f=' + Number(freqKhz).toFixed(2) + mode;
    if (rx.type === 'websdr') return rx.baseUrl + '?tune=' + Math.round(freqKhz) + mode;
    if (rx.type === 'openwebrx') return rx.baseUrl + '#freq=' + Math.round(freqKhz * 1000) + ',mod=' + mode;
    return rx.baseUrl;
  }
  function paneReceiver(pane) {
    var st = S.tools.receiver || (S.tools.receiver = { data: null, channelId: '4xz', freq: {} });
    pane.innerHTML =
      '<p class="tools-note">A curated directory of <b>real stations</b> on the HF bands, each mapped to public receivers run by volunteers. ' +
      '<b>LISTEN</b> opens the receiver\u2019s own site already tuned — in this version the sound plays there, not in this pane.</p>' +
      '<div id="trz-body"><p class="tools-busy">Loading the directory…</p></div>';
    if (st.data) { renderReceiver(pane, st); return; }
    fetch('/api/tools/receiver').then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error('bad payload');
      st.data = j;
      renderReceiver(pane, st);
    }).catch(function () {
      var b = pane.querySelector('#trz-body');
      if (b) b.innerHTML = '<div class="tools-err">The receiver directory did not answer. It is served by this app\u2019s own server — the board is unaffected, and reopening the tool retries.</div>';
    });
  }
  function trzChannel(st) {
    return st.data.channels.find(function (c) { return c.id === st.channelId; }) || st.data.channels[0];
  }
  function trzFreq(st, ch) {
    if (ch.kind === 'pointer') return null;
    var f = st.freq[ch.id];
    return (f != null && ch.freqsKhz.indexOf(f) >= 0) ? f : ch.primaryKhz;
  }
  function renderReceiver(pane, st) {
    var body = pane.querySelector('#trz-body');
    if (!body || !st.data) return;
    var ch = trzChannel(st);
    var rows = st.data.channels.map(function (c) {
      return '<button type="button" class="trz-row' + (c.id === ch.id ? ' sel' : '') + '" data-ch="' + c.id + '">' +
        '<span class="trz-row-main"><span class="trz-row-name">' + esc(c.name) + '</span>' +
        '<span class="trz-row-sub">' + esc(c.sub) + '</span></span>' +
        (c.kind === 'pointer'
          ? '<span class="trz-row-freq">SCHEDULE</span>'
          : '<span class="trz-row-freq">' + c.primaryKhz + ' KHZ<span class="trz-row-mode">' + esc(c.mode.toUpperCase()) + '</span></span>') +
        '</button>';
    }).join('');
    body.innerHTML =
      '<div class="trz-layout">' +
        '<div class="trz-dir">' +
          '<div class="trz-cap">DIRECTORY · ' + st.data.channels.length + ' CHANNELS</div>' +
          '<div class="trz-rows">' + rows + '</div>' +
          '<div class="trz-cap" style="margin-top:18px">FREE TUNE</div>' +
          '<div class="trz-ft">' +
            '<div class="trz-ft-row"><input class="tools-input trz-ft-in" id="trz-ft-freq" inputmode="decimal" placeholder="6925" value="' + esc(st.ftFreq || '') + '">' +
            '<span class="trz-ft-unit">KHZ</span>' +
            '<select class="trz-ft-mode" id="trz-ft-mode">' +
              ['CW', 'USB', 'LSB', 'AM'].map(function (m) { return '<option value="' + m.toLowerCase() + '"' + (st.ftMode === m.toLowerCase() ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
            '</select></div>' +
            '<button type="button" class="tools-btn" id="trz-ft-find">FIND RECEIVERS →</button>' +
            '<button type="button" class="tools-btn" id="trz-ft-twente">OPEN TWENTE TUNED →</button>' +
            '<div class="tzm-warn" id="trz-ft-err"></div>' +
            '<p class="trz-small">Any HF frequency. FIND RECEIVERS opens the public directory (' + esc(st.data.freeTune.directoryLabel) + ') — pick a receiver there and tune it to your frequency. OPEN TWENTE TUNED tunes the verified University of Twente WebSDR directly.</p>' +
          '</div>' +
          '<p class="trz-small trz-dongle">Have an RTL-SDR dongle? With a long wire it hears all of this at home — a paperclip hears almost none of it. Listening rules vary by country; check yours.</p>' +
        '</div>' +
        '<div class="trz-centre" id="trz-centre"></div>' +
        '<div class="trz-rxcol" id="trz-rxcol"></div>' +
      '</div>';
    body.querySelectorAll('.trz-row').forEach(function (b) {
      b.addEventListener('click', function () {
        st.channelId = b.getAttribute('data-ch');
        renderReceiver(pane, st);
      });
    });
    var ftGo = function (twente) {
      var raw = pane.querySelector('#trz-ft-freq').value.trim();
      var mode = pane.querySelector('#trz-ft-mode').value;
      var err = pane.querySelector('#trz-ft-err');
      var f = Number(raw);
      st.ftFreq = raw; st.ftMode = mode;
      if (!raw || !isFinite(f) || f < 10 || f > 30000) {
        err.textContent = 'Enter a frequency between 10 and 30000 kHz — this directory lives on HF (below 30 MHz).';
        return;
      }
      err.textContent = '';
      if (twente) {
        var tw = null;
        st.data.channels.forEach(function (c) { (c.receivers || []).forEach(function (r) { if (r.id === 'twente') tw = r; }); });
        if (tw) window.open(rxUrl(tw, f, mode), '_blank', 'noopener');
      } else {
        window.open(st.data.freeTune.directoryUrl, '_blank', 'noopener');
      }
    };
    pane.querySelector('#trz-ft-find').addEventListener('click', function () { ftGo(false); });
    pane.querySelector('#trz-ft-twente').addEventListener('click', function () { ftGo(true); });
    renderReceiverCentre(pane, st);
    renderReceiverCol(pane, st);
  }
  function renderReceiverCentre(pane, st) {
    var el = pane.querySelector('#trz-centre');
    if (!el) return;
    var ch = trzChannel(st);
    var freq = trzFreq(st, ch);
    var chips = (ch.chips || []).map(function (c) { return '<span class="tools-chip">' + esc(c) + '</span>'; }).join('');
    var h = '<div class="trz-cap">' + (ch.kind === 'pointer' ? 'SCHEDULE POINTER' : 'ON THE DIAL · START HERE') + '</div>';
    if (ch.kind === 'pointer') {
      h += '<div class="trz-station">' + esc(ch.name) + '</div>' +
        '<div class="trz-sub">' + esc(ch.sub) + '</div>' +
        '<div class="trz-chips">' + chips + '</div>' +
        '<p class="trz-hear">' + esc(ch.hear) + '</p>' +
        '<div class="tools-actions" style="margin-top:14px"><a class="tools-btn primary" style="text-decoration:none" href="' + esc(ch.pointer.url) + '" target="_blank" rel="noopener">' + esc(ch.pointer.label) + '</a></div>';
    } else {
      var also = ch.freqsKhz.map(function (f) {
        return '<button type="button" class="trz-fchip' + (f === freq ? ' sel' : '') + '" data-freq="' + f + '">' + f + '</button>';
      }).join('');
      h += '<div class="trz-big">' + Math.floor(freq) + '<span class="dec">' + ('.' + String(Math.round((freq % 1) * 100)).padStart(2, '0')) + '</span></div>' +
        '<div class="trz-bigchips"><span class="tools-chip">KHZ</span><span class="tools-chip">' + esc(ch.mode.toUpperCase()) + '</span></div>' +
        '<div class="trz-station">' + esc(ch.name) + ' <span class="trz-sub-inline">' + esc(ch.sub) + '</span></div>' +
        '<div class="trz-chips">' + chips + '</div>' +
        (ch.marker ? '<div class="trz-marker">' + esc(ch.marker) + '</div>' : '') +
        '<div class="trz-also"><span class="trz-also-cap">TUNED TO</span>' + also + '<span class="trz-also-cap">KHZ</span></div>' +
        trzBandStrip(st, ch, freq) +
        '<div class="trz-hear-cap">WHAT YOU\u2019LL HEAR</div>' +
        '<p class="trz-hear">' + esc(ch.hear) + '</p>' +
        (ch.encrypted ? '<div class="trz-enc"><b>ENCRYPTED TRAFFIC</b> · ' + esc(ch.encrypted) + '</div>' : '') +
        (ch.marker ? '<div class="tools-actions" style="margin-top:12px"><button type="button" class="tools-btn" id="trz-to-morse">OPEN MARKER IN MORSE →</button></div>' : '');
    }
    h += trzEnhancedHtml();
    el.innerHTML = h;
    el.querySelectorAll('.trz-fchip').forEach(function (b) {
      b.addEventListener('click', function () {
        st.freq[ch.id] = Number(b.getAttribute('data-freq'));
        renderReceiverCentre(pane, st);
        renderReceiverCol(pane, st);
      });
    });
    var mb = el.querySelector('#trz-to-morse');
    if (mb) mb.addEventListener('click', function () {
      var m = S.tools.morse || (S.tools.morse = { text: '', morse: '', wpm: 18, hz: 600 });
      m.text = ch.marker; m.morse = '';
      select('morse');
    });
  }
  function trzBandStrip(st, ch, freq) {
    var dots = '';
    st.data.channels.forEach(function (c) {
      if (c.kind === 'pointer') return;
      c.freqsKhz.forEach(function (f) {
        var cls = 'trz-dot' + (c.id === ch.id ? (f === freq ? ' cur' : ' sel') : '');
        dots += '<span class="' + cls + '" style="left:' + (f / 300).toFixed(2) + '%" title="' + esc(c.name) + ' · ' + f + ' kHz"></span>';
      });
    });
    var ticks = [0, 5, 10, 15, 20, 25, 30].map(function (m) {
      return '<span class="trz-tick" style="left:' + (m / 30 * 100) + '%">' + m + '</span>';
    }).join('');
    return '<div class="trz-band-cap">THE DIRECTORY ON ONE BAND — EVERY DOT IS A LISTED CHANNEL FREQUENCY</div>' +
      '<div class="trz-band"><div class="trz-band-line"></div>' + dots + '</div>' +
      '<div class="trz-ticks">' + ticks + '<span class="trz-tick-unit">MHZ</span></div>';
  }
  function trzEnhancedHtml() {
    if (enhancedFor('receiver')) {
      return '<div class="trz-enh"><span class="tools-tag ai">ENHANCED</span><span><b>Identify what you\u2019re hearing</b> — a model is connected, but the identify feature is not wired in this build. The directory and listening are complete without it; nothing is faked in its place.</span></div>';
    }
    return '<div class="trz-enh"><span class="tools-tag">ENHANCED · OFF</span><span><b>Identify what you\u2019re hearing</b> — with a model connected, this pane names the station and explains the format in plain language. No model is connected; the directory and listening work fully without it.</span></div>';
  }
  var TRZ_ANTENNA_LINES = {
    unknown: 'A dongle alone hears almost nothing on HF — a wire or a loop is the other half of the station.',
    none: 'With no antenna the dongle hears almost nothing on HF — a wire or a loop is the other half of the station.',
    'long-wire': 'A long wire outdoors is the best dollars-to-signals setup there is — it copies 4XZ-class signals on the night path, with normal DX fading.',
    'active-loop': 'An active loop is the apartment answer — it couples to the magnetic field, rejects much indoor electrical noise, and can be rotated to null a noise source.',
    'dipole-kit': 'The dipole kit proves the dongle works; on HF it is a very short, deaf wire — a long wire or a loop hears far more.',
  };
  function renderReceiverCol(pane, st) {
    var el = pane.querySelector('#trz-rxcol');
    if (!el) return;
    var ch = trzChannel(st);
    var freq = trzFreq(st, ch);
    var local = st.data.local || { state: 'none', devices: [] };
    var h = '<div class="trz-cap">' + (ch.kind === 'pointer' ? 'RECEIVERS' : 'RECEIVERS · ' + freq + ' KHZ ' + esc(ch.mode.toUpperCase())) + '</div>';
    /* LOCAL slot — first-class, always present, honest when empty. */
    if (local.state === 'detected' && local.devices.length) {
      local.devices.forEach(function (d, di) {
        var hf = d.hf || {};
        h += '<div class="trz-rx local"><div class="trz-rx-top"><span class="nm">' + esc(d.device) + '</span>' +
          '<span class="tools-chip ok">LOCAL</span></div>' +
          '<div class="meta">' + esc(String(d.transport || '').replace('daemon:', 'via ')) + ' · driver ' + esc(d.driverState || 'unknown') + '</div>' +
          '<div class="meta">HF: ' + (hf.capable
            ? '<b>' + esc(hf.how || 'capable') + '</b>' + (hf.quality ? ' · quality ' + esc(hf.quality) : ' · quality varies by unit')
            : '<b>not HF-capable</b>') + '</div>' +
          (di === 0
            ? '<label class="trz-ant">ANTENNA <select id="trz-antenna">' +
              [['unknown', 'Not declared'], ['long-wire', 'Long wire outdoors'], ['active-loop', 'Active loop (MLA-30+ class)'], ['dipole-kit', 'Telescopic dipole kit'], ['none', 'None connected']].map(function (o) {
                return '<option value="' + o[0] + '">' + o[1] + '</option>';
              }).join('') + '</select></label>' +
              '<div class="meta" id="trz-ant-line"></div>'
            : '') +
          (d.notes && d.notes.length ? '<div class="meta">' + esc(d.notes[d.notes.length - 1]) + '</div>' : '') +
          '</div>';
      });
    } else {
      h += '<div class="trz-rx local empty"><div class="trz-rx-top"><span class="nm">Local receiver</span>' +
        '<span class="tools-chip">LOCAL</span></div>' +
        '<div class="meta">No local receiver detected on this machine. ' + esc(local.note || '') + '</div></div>';
    }
    /* Public receivers for the selected channel/frequency. */
    if (ch.kind === 'pointer') {
      h += '<div class="trz-rx"><div class="meta">Numbers stations keep no fixed address — the Priyom schedule (centre) is the way in. When a broadcast is due, its frequency can be free-tuned on any receiver in this directory.</div></div>';
    } else {
      (ch.receivers || []).forEach(function (r) {
        var url = r.urls && r.urls[String(freq)];
        h += '<div class="trz-rx"><div class="trz-rx-top"><span class="nm">' + esc(r.name) + '</span>' +
          '<span class="tools-tag">' + esc(r.typeLabel) + '</span>' +
          (url ? '<a class="tools-btn primary trz-listen" href="' + esc(url) + '" target="_blank" rel="noopener">LISTEN</a>' : '') + '</div>' +
          '<div class="meta">' + esc(r.location) + (r.note ? ' — ' + esc(r.note) : '') + '</div>' +
          '<div class="meta tuned">TUNED ' + freq + ' KHZ · ' + esc(ch.mode.toUpperCase()) + ' · OPENS IN ITS OWN WINDOW</div></div>';
      });
    }
    el.innerHTML = h;
    var sel = el.querySelector('#trz-antenna');
    if (sel) {
      var saved = 'unknown';
      try { saved = localStorage.getItem('trz.antenna') || 'unknown'; } catch (e) {}
      if (!TRZ_ANTENNA_LINES[saved]) saved = 'unknown';
      sel.value = saved;
      var line = el.querySelector('#trz-ant-line');
      if (line) line.textContent = TRZ_ANTENNA_LINES[saved];
      sel.addEventListener('change', function () {
        try { localStorage.setItem('trz.antenna', sel.value); } catch (e) {}
        if (line) line.textContent = TRZ_ANTENNA_LINES[sel.value] || '';
      });
    }
  }

  /* ---------- boot ---------- */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
