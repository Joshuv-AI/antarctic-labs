/* COMMAND BAR (2026-12-29, finalize package #2 item 4) — ONE search box
   across the whole system, in the Apple/Raycast palette pattern.
   ⌘K / Ctrl-K (or the JUMP TO… button in the top chrome of BOTH systems)
   opens it; one query returns grouped results from
   GET /api/command/search — tickers, countries, places, strategies,
   backtest runs, journal entries, paper accounts, deployments, CI
   stories, and ACTIONS (the system's own destinations) — and Enter
   JUMPS: terminal views switch and land on the item, CI targets flip
   the system switch and land on the place/story. Cross-system jumps
   ride sessionStorage ('ci-cmd-jump') through the page flip and
   execute on arrival. Empty query = your recent jumps (this browser)
   over the destination list. Index honesty lives server-side
   (src/command-bar.js): caps + scanned counts ride every response.
   Deep link: ?cmdbar=open&q=<text> opens the palette pre-filled.
   Removable: delete this file + command-bar.css + the tags in
   index.html / terminal.html / board.html + src/routes-command.js. */
(function () {
  'use strict';

  var here = document.documentElement.getAttribute('data-system') ||
    (/terminal\.html/.test(location.pathname) ? 'terminal' : 'ci');
  var RECENTS_KEY = 'ci-cmd-recents';
  var JUMP_KEY = 'ci-cmd-jump';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function $(s, r) { return (r || document).querySelector(s); }

  // ------------------------------------------------------------ recents
  function recents() {
    try { return JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]'); } catch (e) { return []; }
  }
  function pushRecent(res) {
    try {
      var list = recents().filter(function (r) {
        return JSON.stringify(r.target) !== JSON.stringify(res.target);
      });
      list.unshift({ title: res.title, chip: res.chip, type: res.type, context: res.context, target: res.target });
      localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, 8)));
    } catch (e) { /* private mode — recents just don't persist */ }
  }
  function termWatchlist() {
    try { return JSON.parse(localStorage.getItem('term-watchlist-v1') || '[]'); } catch (e) { return []; }
  }

  // ------------------------------------------------------------ chrome
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'cmdbar-btn';
  btn.title = 'Command bar — search everything, jump anywhere (Ctrl/⌘ K)';
  btn.innerHTML = '<span class="cb-btn-ic">⌕</span><span class="cb-btn-tx">JUMP TO…</span><kbd>⌘K</kbd>';
  var anchor = document.getElementById('sys-switch');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  else { var hdr = document.querySelector('header'); if (hdr) hdr.appendChild(btn); }
  btn.addEventListener('click', function () { open(); });

  var overlay = document.createElement('div');
  overlay.id = 'cmdbar-overlay';
  overlay.hidden = true;
  overlay.innerHTML =
    '<div class="cb-panel" role="dialog" aria-label="Command bar">' +
      '<div class="cb-inputrow"><span class="cb-ic">⌕</span>' +
      '<input id="cmdbar-input" type="text" placeholder="Search tickers, countries, strategies, journal, stories…" autocomplete="off" spellcheck="false">' +
      '<kbd class="cb-esc">ESC</kbd></div>' +
      '<div class="cb-results" id="cmdbar-results"></div>' +
      '<div class="cb-foot"><span>↑↓ navigate</span><span>↵ jump</span><span>esc close</span><span class="cb-foot-r" id="cmdbar-meta"></span></div>' +
    '</div>';
  document.body.appendChild(overlay);
  var input = $('#cmdbar-input', overlay);
  var resultsEl = $('#cmdbar-results', overlay);
  var metaEl = $('#cmdbar-meta', overlay);
  overlay.addEventListener('mousedown', function (ev) { if (ev.target === overlay) close(); });

  // ------------------------------------------------------------ state
  var isOpen = false, flat = [], activeIdx = 0, lastData = null, fetchSeq = 0, debounce = null;

  function open(prefill) {
    isOpen = true;
    overlay.hidden = false;
    document.body.classList.add('cb-open');
    input.value = prefill || '';
    runSearch(input.value);
    setTimeout(function () { input.focus(); input.select(); }, 0);
  }
  function close() {
    isOpen = false;
    overlay.hidden = true;
    document.body.classList.remove('cb-open');
  }
  window.CI_COMMAND_BAR = { open: open, close: close };

  document.addEventListener('keydown', function (ev) {
    if ((ev.metaKey || ev.ctrlKey) && String(ev.key || '').toLowerCase() === 'k') {
      ev.preventDefault();
      if (isOpen) close(); else open();
      return;
    }
    if (!isOpen) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); move(1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); move(-1); }
    else if (ev.key === 'Enter') {
      ev.preventDefault();
      var res = flat[activeIdx];
      if (res) execute(res);
    }
  });
  input.addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(function () { runSearch(input.value); }, 130);
  });

  function move(d) {
    if (!flat.length) return;
    activeIdx = (activeIdx + d + flat.length) % flat.length;
    paintActive();
  }
  function paintActive() {
    var rows = resultsEl.querySelectorAll('.cb-row');
    Array.prototype.forEach.call(rows, function (row, i) {
      row.classList.toggle('active', i === activeIdx);
      if (i === activeIdx) row.scrollIntoView({ block: 'nearest' });
    });
  }

  // ------------------------------------------------------------ search
  function runSearch(q) {
    var seq = ++fetchSeq;
    fetch('/api/command/search?q=' + encodeURIComponent(q || ''))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (seq !== fetchSeq || !isOpen) return;
        lastData = data;
        render(data, q);
      })
      .catch(function () {
        if (seq !== fetchSeq || !isOpen) return;
        resultsEl.innerHTML = '<div class="cb-empty">SEARCH UNAVAILABLE — the data core did not answer.</div>';
        flat = [];
      });
  }

  function render(data, q) {
    flat = [];
    var html = '';
    var wl = here === 'terminal' ? termWatchlist() : [];
    function rowHtml(res) {
      var idx = flat.length;
      flat.push(res);
      var ctx = res.context || '';
      if (res.type === 'ticker' && wl.indexOf(res.target.symbol) !== -1) ctx = '★ watchlist' + (ctx ? ' · ' + ctx : '');
      if (res.watched) ctx = '★ CI watchlist' + (ctx ? ' · ' + ctx : '');
      return '<div class="cb-row' + (idx === 0 ? ' active' : '') + '" data-idx="' + idx + '" role="option">' +
        '<span class="cb-chip" data-type="' + esc(res.type) + '">' + esc(res.chip) + '</span>' +
        '<span class="cb-main"><span class="cb-title">' + esc(res.title) + '</span>' +
        (ctx ? '<span class="cb-ctx">' + esc(ctx) + '</span>' : '') + '</span></div>';
    }
    if (!q) {
      var rec = recents();
      if (rec.length) {
        html += '<div class="cb-group">Recent jumps</div>';
        rec.forEach(function (r) { html += rowHtml(r); });
      }
    }
    (data.groups || []).forEach(function (g) {
      html += '<div class="cb-group">' + esc(g.label) + '</div>';
      g.results.forEach(function (r) { html += rowHtml(r); });
    });
    if (!flat.length) html = '<div class="cb-empty">No matches for “' + esc(q) + '” — try a ticker, a country, a strategy name, or a story word.</div>';
    resultsEl.innerHTML = html;
    activeIdx = 0;
    paintActive();
    var sc = data.scanned || {};
    metaEl.textContent = data.tookMs != null
      ? 'scanned ' + (sc.tickers || 0) + ' tickers · ' + (sc.cities || 0).toLocaleString('en-US') + ' cities · ' +
        (sc.strategies || 0) + ' strategies · ' + (sc.runs || 0) + ' runs · ' + (sc.stories || 0) + ' stories · ' + data.tookMs + ' ms'
      : '';
    Array.prototype.forEach.call(resultsEl.querySelectorAll('.cb-row'), function (row) {
      row.addEventListener('click', function () {
        var res = flat[Number(row.getAttribute('data-idx'))];
        if (res) execute(res);
      });
      row.addEventListener('mousemove', function () {
        var i = Number(row.getAttribute('data-idx'));
        if (i !== activeIdx) { activeIdx = i; paintActive(); }
      });
    });
  }

  // ------------------------------------------------------------ jumps
  function waitFor(fn, timeoutMs) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        var v = null;
        try { v = fn(); } catch (e) { /* not ready */ }
        if (v) return resolve(v);
        if (Date.now() - t0 > (timeoutMs || 5000)) return resolve(null);
        setTimeout(tick, 120);
      })();
    });
  }
  function setSelect(sel, value) {
    sel.value = value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    sel.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function flash(el) {
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.add('cb-flash');
    setTimeout(function () { el.classList.remove('cb-flash'); }, 2200);
  }
  function flyTo(lat, lon) {
    if (lat == null || lon == null) return;
    try {
      if (typeof flyToLL === 'function') { flyToLL(lat, lon, 6); return; }
    } catch (e) { /* fall through */ }
    try {
      var v = (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null;
      if (v && v.camera && window.Cesium) { v.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 1200000) }); return; }
    } catch (e) { /* fall through */ }
    try {
      /* No-void jumps (2026-12-29): on the board, a ⌘K jump can land
         anywhere on Earth — route it through the jump gate so the
         landing is prefetched and underlaid, never a void. */
      if (window.CrucixJump && window.__boardMap) { window.CrucixJump.gatedFlyTo(window.__boardMap, { center: [lon, lat], zoom: 9 }); return; }
    } catch (e) { /* fall through */ }
    try {
      if (typeof map !== 'undefined' && map && map.flyTo) map.flyTo({ center: [lon, lat], zoom: 9 });
    } catch (e) { /* no map surface on this page — landing on the page is the jump */ }
  }

  function executeLocal(t) {
    if (!t) return;
    if (t.system === 'terminal') {
      var sw = window.TERM_SWITCH_VIEW;
      if (t.kind === 'view') { if (sw) sw(t.view); return; }
      if (t.kind === 'symbol') {
        if (sw) sw('markets');
        if (typeof window.TERM_LOAD_SYMBOL === 'function') { window.TERM_LOAD_SYMBOL(t.symbol); return; }
        var form = document.getElementById('term-search-form');
        var inp = document.getElementById('term-symbol-input');
        if (form && inp) { inp.value = t.symbol; if (form.requestSubmit) form.requestSubmit(); }
        return;
      }
      if (t.kind === 'strategy') {
        if (sw) sw('strategy');
        waitFor(function () {
          var sel = document.querySelector('select[data-wb="lib-sel"]');
          return (sel && sel.querySelector('option[value="' + t.id + '"]')) ? sel : null;
        }).then(function (sel) { if (sel) { setSelect(sel, t.id); flash(sel.closest('div') || sel); } });
        return;
      }
      if (t.kind === 'run') {
        if (sw) sw('strategy');
        waitFor(function () { return document.querySelector('[data-act="open-run"][data-id="' + t.id + '"]'); }, 7000)
          .then(function (row) { if (row) { row.scrollIntoView({ block: 'center' }); row.click(); } });
        return;
      }
      if (t.kind === 'deployment') {
        if (sw) sw('strategy');
        waitFor(function () { return document.querySelector('[data-id="' + t.id + '"]'); }, 7000)
          .then(function (el) { if (el) flash(el.closest('tr') || el.parentElement || el); });
        return;
      }
      if (t.kind === 'account') {
        if (sw) sw('bots');
        waitFor(function () {
          var sel = document.querySelector('.vb-acctsel');
          return (sel && sel.querySelector('option[value="' + t.id + '"]')) ? sel : null;
        }).then(function (sel) { if (sel) setSelect(sel, t.id); });
        return;
      }
      if (t.kind === 'journal') {
        if (sw) sw('journal');
        waitFor(function () { return document.querySelector('[data-f="symbol"]'); }).then(function (inp) {
          if (!inp) return;
          inp.value = t.symbol || '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          var apply = document.querySelector('[data-act="apply"]');
          if (apply) apply.click();
          waitFor(function () { return document.querySelector('.jv-trow'); }, 3000).then(function () {
            var rows = document.querySelectorAll('.jv-trow');
            var pick = null;
            Array.prototype.forEach.call(rows, function (r) {
              if (!pick && t.date && r.textContent.indexOf(t.date) !== -1) pick = r;
            });
            pick = pick || rows[0];
            if (pick) { pick.scrollIntoView({ block: 'center' }); pick.click(); pick.classList.add('cb-flash'); setTimeout(function () { pick.classList.remove('cb-flash'); }, 2200); }
          });
        });
        return;
      }
      return;
    }
    // CI targets
    if (t.kind === 'href') { location.href = t.href; return; }
    /* Country results land on the merged country page (country.html) —
       the old 'index.html?country=' target had NO consumer on the globe
       page, so the jump silently did nothing (reachability audit,
       2026-12-29). sys matches the convention terminal-app.js uses. */
    if (t.kind === 'country') { location.href = 'country.html?c=' + encodeURIComponent(t.name) + '&sys=ci'; return; }
    if (t.kind === 'place' || t.kind === 'story') { flyTo(t.lat, t.lon); return; }
    if (t.kind === 'home') {
      if (t.focus === 'search') {
        var gs = document.getElementById('global-search');
        if (gs) { gs.focus(); gs.scrollIntoView({ block: 'center' }); }
      }
      return;
    }
  }

  function execute(res) {
    pushRecent(res);
    close();
    var t = res.target || {};
    // Direct navigations work from anywhere.
    if (t.kind === 'href') { location.href = t.href; return; }
    if (t.kind === 'country') { location.href = 'country.html?c=' + encodeURIComponent(t.name) + '&sys=' + here; return; }
    if (t.system && t.system !== here) {
      try {
        sessionStorage.setItem(JUMP_KEY, JSON.stringify(t));
        localStorage.setItem('ci-active-system', t.system);
      } catch (e) { /* fall through to plain navigation */ }
      location.href = t.system === 'terminal' ? 'terminal.html' : 'index.html';
      return;
    }
    executeLocal(t);
  }

  // ------------------------------------------------------------ arrival
  try {
    var pending = sessionStorage.getItem(JUMP_KEY);
    if (pending) {
      sessionStorage.removeItem(JUMP_KEY);
      var target = JSON.parse(pending);
      setTimeout(function () { executeLocal(target); }, 450);
    }
  } catch (e) { /* no pending jump */ }

  try {
    var params = new URLSearchParams(location.search);
    if (params.get('cmdbar') === 'open') open(params.get('q') || '');
  } catch (e) { /* no deep link */ }
})();
