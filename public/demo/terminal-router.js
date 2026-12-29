/* TERMINAL ROUTER + sanctioned home additions (Wave 3 integrator,
   2026-12-28). Owns ONLY: the view tab strip (MARKETS · CALENDAR ·
   STRATEGY · BOTS · JOURNAL, keys 1-5), the macro
   next-event strip under the ticker tape, and the Paper Lab status
   pill. The view modules themselves live in view-*.js and register on
   window.TERM_VIEWS; MARKETS (terminal-app.js + #term-grid) is never
   unmounted — it is hidden, so chart / watchlist / WS state survive a
   round trip to any other view and back.

   ctx passed to every view mount: { api, symbol } where api is the
   (path, opts?) -> Promise<json> function below (GET by default; POST
   with an object body sends JSON, with a string body sends it raw —
   the journal CSV import depends on that) and symbol is a getter for
   the terminal's current symbol (read from the chart header, which
   terminal-app.js owns). */
(function () {
  'use strict';

  var VIEWS = ['markets', 'calendar', 'strategy', 'bots', 'journal'];
  var current = 'markets';
  var mounted = null; // non-markets view id currently mounted, if any

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // ------------------------------------------------------------ ctx
  function api(path, opts) {
    opts = opts || {};
    var init = { headers: { 'Accept': 'application/json' } };
    if (opts.method && String(opts.method).toUpperCase() !== 'GET') {
      init.method = String(opts.method).toUpperCase();
      if (typeof opts.body === 'string') {
        init.body = opts.body;
        init.headers['Content-Type'] = (opts.headers && opts.headers['Content-Type']) || 'text/plain';
      } else if (opts.body != null) {
        init.body = JSON.stringify(opts.body);
        init.headers['Content-Type'] = 'application/json';
      }
      if (opts.headers) for (var k in opts.headers) init.headers[k] = opts.headers[k];
    }
    return fetch(path, init).then(function (r) { return r.json(); });
  }
  function currentSymbol() {
    var el = $('chart-sym');
    var t = el ? String(el.textContent || '') : '';
    var sym = t.split('—')[0].trim().split(/\s+/)[0];
    return sym && sym !== 'NO' ? sym.toUpperCase() : 'AAPL';
  }
  var ctx = { api: api, symbol: currentSymbol };
  window.TERM_CTX = ctx;

  // ------------------------------------------------------------ router
  function switchView(id) {
    if (VIEWS.indexOf(id) === -1 || id === current) return;
    if (mounted && window.TERM_VIEWS && window.TERM_VIEWS[mounted] &&
        typeof window.TERM_VIEWS[mounted].unmount === 'function') {
      try { window.TERM_VIEWS[mounted].unmount(); } catch (e) { /* a view that fails to unmount must not trap the router */ }
    }
    mounted = null;
    current = id;
    var tabs = document.querySelectorAll('#term-views .tv-tab');
    Array.prototype.forEach.call(tabs, function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === id);
    });
    var grid = $('term-grid'), host = $('term-view-host');
    if (id === 'markets') {
      host.hidden = true;
      VIEWS.forEach(function (v) { var s = $('view-' + v); if (s) s.hidden = true; });
      grid.style.display = '';
      return;
    }
    grid.style.display = 'none';
    host.hidden = false;
    VIEWS.forEach(function (v) { var s = $('view-' + v); if (s) s.hidden = (v !== id); });
    var section = $('view-' + id);
    var view = window.TERM_VIEWS && window.TERM_VIEWS[id];
    if (view && section && typeof view.mount === 'function') {
      try {
        view.mount(section, ctx);
        mounted = id;
      } catch (e) {
        section.innerHTML = '<div class="tv-view-error">VIEW FAILED TO MOUNT — ' + esc(e && e.message || e) + '</div>';
      }
    } else if (section) {
      section.innerHTML = '<div class="tv-view-error">VIEW NOT LOADED — ' + esc(id.toUpperCase()) + '</div>';
    }
  }
  window.TERM_SWITCH_VIEW = switchView;

  Array.prototype.forEach.call(document.querySelectorAll('#term-views .tv-tab'), function (b) {
    b.addEventListener('click', function () { switchView(b.getAttribute('data-view')); });
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    var n = parseInt(ev.key, 10);
    if (n >= 1 && n <= VIEWS.length) switchView(VIEWS[n - 1]);
  });

  // -------------------------------------------- macro next-event strip
  // Sanctioned home addition #1: one line under the ticker tape. When
  // /api/terminal/macro/next has no timed event (or cannot answer), the
  // strip renders NOTHING — hidden, no empty bar.
  var macroEv = null;
  function fmtCountdown(ms) {
    if (ms <= 0) return 'DUE NOW';
    var m = Math.floor(ms / 60000);
    if (m < 60) return 'IN ' + m + 'M';
    var h = Math.floor(m / 60);
    if (h < 48) return 'IN ' + h + 'H ' + (m % 60) + 'M';
    return 'IN ' + Math.floor(h / 24) + 'D ' + (h % 24) + 'H';
  }
  function renderMacro() {
    var strip = $('macro-strip');
    if (!strip) return;
    if (!macroEv || !macroEv.scheduledUtc) { strip.hidden = true; strip.innerHTML = ''; return; }
    var when = new Date(macroEv.scheduledUtc);
    if (isNaN(when.getTime())) { strip.hidden = true; strip.innerHTML = ''; return; }
    var left = when.getTime() - Date.now();
    var tz = macroEv.timezoneConfidence && macroEv.timezoneConfidence !== 'verified'
      ? ' · TZ ' + String(macroEv.timezoneConfidence).toUpperCase() : '';
    strip.innerHTML =
      '<span class="ms-label">NEXT MACRO</span>' +
      '<span class="ms-when">' + esc(when.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) +
        ' ' + when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) + '</span>' +
      '<span class="ms-title">' + esc((macroEv.currency ? macroEv.currency + ' · ' : '') + (macroEv.title || '')) + '</span>' +
      (macroEv.impact ? '<span class="ms-impact ms-' + esc(macroEv.impact) + '">FF IMPACT ' + esc(String(macroEv.impact).toUpperCase()) + '</span>' : '') +
      (macroEv.forecast ? '<span class="ms-fcst">FCST ' + esc(macroEv.forecast) + '</span>' : '') +
      (macroEv.previous ? '<span class="ms-fcst">PREV ' + esc(macroEv.previous) + '</span>' : '') +
      '<span class="ms-count">' + esc(fmtCountdown(left)) + '</span>' +
      '<span class="ms-src">FOREX FACTORY' + esc(tz) + '</span>';
    strip.hidden = false;
  }
  function loadMacro() {
    api('/api/terminal/macro/next').then(function (r) {
      macroEv = (r && !r.error && r.event) ? r.event : null;
      renderMacro();
    }).catch(function () { macroEv = null; renderMacro(); });
  }
  var stripEl = $('macro-strip');
  if (stripEl) stripEl.addEventListener('click', function () { switchView('calendar'); });
  loadMacro();
  setInterval(loadMacro, 600000);   // the feed itself is hourly-cached server-side
  setInterval(renderMacro, 30000);  // countdown freshness only

  // -------------------------------------------- Paper Lab status pill
  // Sanctioned home addition #2: equity of the default (first) paper
  // account in the status bar. Absent — hidden — when no account exists
  // or the endpoint cannot answer. Equity null (no fresh quotes) shows
  // as an em dash, never an invented number.
  function loadPaperPill() {
    var pill = $('tsb-paper');
    if (!pill) return;
    api('/api/terminal/paper/accounts').then(function (r) {
      var ids = Array.isArray(r) ? r : ((r && r.accounts) || []);
      if (!ids.length) { pill.hidden = true; return null; }
      return api('/api/terminal/paper/account?id=' + encodeURIComponent(ids[0])).then(function (a) {
        if (!a || a.error) { pill.hidden = true; return; }
        pill.textContent = 'PAPER · ' + a.id + ' · EQUITY ' +
          (a.equity == null ? '—' : '$' + Number(a.equity).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        pill.hidden = false;
      });
    }).catch(function () { pill.hidden = true; });
  }
  var pillEl = $('tsb-paper');
  if (pillEl) pillEl.addEventListener('click', function () { switchView('bots'); });
  loadPaperPill();
  setInterval(loadPaperPill, 120000);
})();
