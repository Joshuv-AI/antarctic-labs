// SELF-EXPLAINING ALERTS — Terminal panel (Lane E, 2026-12-29).
// Mounts an ALERTS panel at the top of the Terminal's right rail —
// first-class chrome, not a buried view. Data: /api/terminal/alerts*
// (engine: src/terminal/alerts.js). Every alert renders its plain-
// language headline + evidence line + source; a cause link the engine
// could not confirm is labeled HYPOTHESIS, and an unexplained move
// says so. No bare price-cross alerts exist in this system.
//
// Watched set: the terminal watchlist as it exists today (localStorage
// 'term-watchlist-v1', same key + starter list terminal-app.js uses;
// Lane D's unified server watchlist supersedes this when it lands —
// the scan contract { symbols } does not change).
(function () {
  var API = '/api/terminal';
  var WL_KEY = 'term-watchlist-v1';
  var DEFAULT_WL = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'BTC-USD', 'ETH-USD', 'GLD', 'TLT'];
  var KIND_LABEL = {
    'insider-cluster': 'INSIDER CLUSTER',
    'congress-trade': 'CONGRESS TRADE',
    'move': 'BIG MOVE',
    'earnings-surprise': 'EARNINGS SURPRISE',
    'macro-hit': 'MACRO',
  };
  var state = { filter: 'watched', scanning: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function watchlist() {
    var wl = [];
    try { wl = JSON.parse(localStorage.getItem(WL_KEY) || 'null') || []; } catch (e) { wl = []; }
    return wl.length ? wl : DEFAULT_WL.slice();
  }
  function ago(ts) {
    var sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 90) return 'just now';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ago';
    if (sec < 86400) return Math.floor(sec / 3600) + 'h ago';
    return Math.floor(sec / 86400) + 'd ago';
  }
  function getJSON(url) {
    return fetch(url).then(function (r) { return r.json(); });
  }
  function postJSON(url, obj) {
    return fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(obj || {}),
    }).then(function (r) { return r.json(); });
  }

  function mount() {
    var rail = $('term-right');
    if (!rail || $('panel-alerts')) return;
    var panel = document.createElement('div');
    panel.className = 'tpanel';
    panel.id = 'panel-alerts';
    panel.innerHTML =
      '<div class="tp-head"><span>ALERTS <span class="al-unread" id="al-unread" hidden></span></span>' +
      '<span class="tp-head-note">SELF-EXPLAINING · EVENT-DRIVEN</span></div>' +
      '<div class="al-bar">' +
      '<span class="al-toggle"><button type="button" id="al-f-watched" class="active">WATCHED</button>' +
      '<button type="button" id="al-f-all">ALL</button></span>' +
      '<button type="button" class="al-btn" id="al-scan">SCAN NOW</button>' +
      '<button type="button" class="al-btn" id="al-read">MARK READ</button>' +
      '</div>' +
      '<div class="tp-body" id="al-body"><div class="tp-empty"><div class="tp-empty-title">SCANNING…</div>' +
      '<div class="tp-empty-sub">Checking your watchlist for insider clusters, congress trades, big moves, earnings surprises and macro hits.</div></div></div>';
    rail.insertBefore(panel, rail.firstChild);
    $('al-f-watched').addEventListener('click', function () { setFilter('watched'); });
    $('al-f-all').addEventListener('click', function () { setFilter('all'); });
    $('al-scan').addEventListener('click', function () { scan(); });
    $('al-read').addEventListener('click', function () {
      postJSON(API + '/alerts/read', {}).then(refresh).catch(refresh);
    });
  }

  function setFilter(f) {
    state.filter = f;
    $('al-f-watched').classList.toggle('active', f === 'watched');
    $('al-f-all').classList.toggle('active', f === 'all');
    refresh();
  }

  function render(data) {
    var body = $('al-body');
    if (!body) return;
    var badge = $('al-unread');
    if (data.unread > 0) { badge.hidden = false; badge.textContent = data.unread + ' NEW'; }
    else badge.hidden = true;
    var html = '';
    if (data.heldCount > 0) {
      html += '<div class="al-held-row">' + data.heldCount + ' alert' + (data.heldCount > 1 ? 's' : '') +
        ' held for quiet hours' + (data.heldUntil ? ' until ' + new Date(data.heldUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '') + '</div>';
    }
    if (!data.alerts || !data.alerts.length) {
      html += '<div class="tp-empty"><div class="tp-empty-title">NO ALERTS</div>' +
        '<div class="tp-empty-sub">Nothing on your watchlist has tripped a threshold. The engine watches for insider buying clusters, congressional trades, big moves — with a cause when our data has one, and labeled unexplained when it does not — earnings surprises, and high-impact macro events.</div></div>';
      body.innerHTML = html;
      return;
    }
    html += data.alerts.map(function (a) {
      var meta = [esc(a.sourceLabel || '')];
      if (a.groupCount > 1) meta.push('updated ×' + a.groupCount);
      if (a.hypothesis) meta.push('CAUSE = HYPOTHESIS');
      return '<article class="al-item' + (a.read ? '' : ' unread') + (a.held ? ' held' : '') + '" data-id="' + esc(a.id) + '">' +
        '<div class="al-top"><span class="al-kind k-' + esc(a.kind) + '">' + esc(KIND_LABEL[a.kind] || a.kind) + '</span>' +
        (a.symbol ? '<button type="button" class="al-sym" data-sym="' + esc(a.symbol) + '">' + esc(a.symbol) + '</button>' : '') +
        '<span class="al-time">' + esc(ago(a.ts)) + '</span></div>' +
        '<div class="al-head">' + esc(a.headline) + '</div>' +
        '<div class="al-ev">' + esc(a.evidence) + '</div>' +
        '<div class="al-meta">' + meta.filter(Boolean).join(' · ') + '</div>' +
        '</article>';
    }).join('');
    body.innerHTML = html;
    Array.prototype.forEach.call(body.querySelectorAll('.al-item'), function (el) {
      el.addEventListener('click', function () {
        if (el.classList.contains('unread')) {
          el.classList.remove('unread');
          postJSON(API + '/alerts/read', { ids: [el.getAttribute('data-id')] }).then(refresh).catch(function () {});
        }
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('.al-sym'), function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var input = $('term-symbol-input');
        var form = $('term-search-form');
        if (input && form) {
          input.value = btn.getAttribute('data-sym');
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      });
    });
  }

  function renderError() {
    var body = $('al-body');
    if (body) {
      body.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">ALERTS UNAVAILABLE</div>' +
        '<div class="tp-empty-sub">The terminal API did not answer. Alerts are event-driven and explain themselves — none are shown rather than stale ones dressed as fresh.</div></div>';
    }
  }

  function refresh() {
    return getJSON(API + '/alerts?filter=' + state.filter + '&limit=50').then(render).catch(renderError);
  }

  function scan() {
    if (state.scanning) return Promise.resolve();
    state.scanning = true;
    var btn = $('al-scan');
    if (btn) { btn.disabled = true; btn.textContent = 'SCANNING…'; }
    return postJSON(API + '/alerts/scan', { symbols: watchlist() })
      .then(function () { return refresh(); })
      .catch(renderError)
      .then(function () {
        state.scanning = false;
        if (btn) { btn.disabled = false; btn.textContent = 'SCAN NOW'; }
      });
  }

  function boot() {
    mount();
    scan();
    setInterval(refresh, 5 * 60 * 1000);   // list refresh — cheap read
    setInterval(scan, 30 * 60 * 1000);     // detector re-scan
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
