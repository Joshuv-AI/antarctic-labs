/* TODAY stack + panel-tile plumbing (coordinator integration, 2026-12-28).
   Panels are self-contained modules (public/panels/<id>.js) registering
   window.CIPanels[<id>].render(el, payload); payloads come from
   GET /api/panels/<id> and carry computed freshness. This loader owns:
   the TODAY side stack (toggle in the layer-switches row), per-panel
   refresh while the stack is open, and CIPanelTile() — the renderer
   app.js's buildTile uses when the agent stages a panel tile. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtAge(sec) {
    if (sec == null) return '—';
    if (sec < 90) return sec + 's';
    if (sec < 5400) return Math.round(sec / 60) + 'm';
    return (sec / 3600).toFixed(1) + 'h';
  }
  function badge(f) {
    if (!f || f.state === 'na') return '<span class="today-badge">PANEL</span>';
    /* Age honesty (fix lane 1, T-4): "FRESH 13.4H" is a contradiction —
       an ok-state payload hours old is not fresh, whatever its source
       status string says. Past an hour, the badge states the age
       plainly instead of the word FRESH. */
    var label = (f.state === 'ok' && f.ageSec != null && f.ageSec > 3600)
      ? fmtAge(f.ageSec).toUpperCase() + ' OLD'
      : 'FRESH ' + fmtAge(f.ageSec).toUpperCase();
    if (f.state === 'pending') label = 'WARMING UP';
    else if (f.state === 'disabled') label = 'SOURCE OFF';
    else if (f.state === 'error') label = 'SOURCE ERROR';
    else if (f.state === 'stale') label = 'STALE ' + fmtAge(f.ageSec).toUpperCase();
    else if (f.state === 'gated') label = 'GATED SOURCE';
    return '<span class="today-badge tb-' + esc(f.state) + '">' + esc(label) + '</span>';
  }

  /* Item 14 (the operator Dec 28): the range chips re-filter panels too. The
     loader carries the current window and passes it as ?win= (additive
     server param; absent = all ranges). Panels whose payload answers
     win.applied:false are timeless — they get an honest ALL RANGES note
     instead of pretending to filter. */
  var panelWin = 'all';
  window.CISetPanelWindow = function (w) {
    var v = String(w || 'all').toLowerCase();
    if (['1h', '6h', '24h', '48h', '7d'].indexOf(v) < 0) v = 'all';
    if (v === panelWin) return;
    panelWin = v;
    if (open) buildStack();
  };

  async function fetchPanel(id) {
    var url = '/api/panels/' + encodeURIComponent(id) + (panelWin !== 'all' ? '?win=' + panelWin : '');
    var r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  function renderInto(bodyEl, payload) {
    bodyEl.innerHTML = '';
    var mod = window.CIPanels && window.CIPanels[payload.id];
    if (payload.error) {
      bodyEl.innerHTML = '<div class="today-absent">Panel failed to build: ' + esc(payload.error) + '</div>';
      return;
    }
    if (!mod || typeof mod.render !== 'function') {
      bodyEl.innerHTML = '<div class="today-absent">Panel renderer not loaded.</div>';
      return;
    }
    try { mod.render(bodyEl, payload); }
    catch (e) { bodyEl.innerHTML = '<div class="today-absent">Panel render error: ' + esc(e.message) + '</div>'; }
  }

  /* ---- staged panel tile (used by app.js buildTile for kind 'panel') ---- */
  /* ---- data-as-of stamp (2026-12-31, S1 / RC-3) ----
     Board tiles rendered by CIPanelTile carried NO freshness marker at
     all (only the TODAY stack had badges), so a 2-day-old payload and a
     2-minute-old one looked identical — the walkthrough's "I can't even
     tell" defect. Every tile now opens with a visible stamp built from
     the payload's OWN asOf + freshness state. The stamp never claims
     fresher than the payload: no asOf in the payload, no stamp. */
  function humanTime(v) {
    if (v == null || v === '') return '';
    var d = (typeof v === 'number') ? new Date(v) : new Date(String(v));
    if (isNaN(d.getTime())) return String(v);
    return d.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function asOfStamp(p) {
    var asOf = p && (p.asOf || (p.body && p.body.asOf));
    if (!asOf) return null;
    var f = (p && p.freshness) || {};
    var state = f.state && f.state !== 'ok' && f.state !== 'na' ? ' · ' + String(f.state).toUpperCase() : '';
    /* T-4 (fix lane 1): an ok-state stamp on hours-old data still names
       its age — silence read as "current" on the Most Wanted tile. */
    if (!state && f.state === 'ok' && f.ageSec != null && f.ageSec > 3600) state = ' · ' + fmtAge(f.ageSec).toUpperCase() + ' OLD';
    var div = document.createElement('div');
    div.className = 'ci-asof-stamp';
    div.setAttribute('style', 'font:600 10px/1.5 ui-monospace,Menlo,monospace;letter-spacing:.08em;opacity:.75;padding:2px 0 6px;');
    div.textContent = 'DATA AS OF ' + humanTime(asOf).toUpperCase() + state;
    return div;
  }

  window.CIPanelTile = function (hostEl, panelId) {
    hostEl.innerHTML = '<div class="today-absent">Loading panel…</div>';
    fetchPanel(panelId).then(function (p) {
      renderInto(hostEl, p);
      var stamp = asOfStamp(p);
      if (stamp && hostEl.firstChild) hostEl.insertBefore(stamp, hostEl.firstChild);
    })
      .catch(function (e) { hostEl.innerHTML = '<div class="today-absent">Panel unavailable: ' + esc(e.message) + '</div>'; });
  };

  /* ---- TODAY stack ---- */
  var ORDER = ['risk-overview', 'instability', 'groups', 'regions', 'social', 'chokepoints', 'predictions', 'livenews', 'energy', 'wanted'];
  /* SHAREABLE LAYOUTS (2026-12-29): public/layouts.js may set
     window.CIPanelOrder (a named layout's TODAY order); buildStack reads
     it fresh on every open, so an applied layout takes effect the next
     time TODAY opens. The shipped default stays ORDER. */
  window.CIPanelDefaultOrder = ORDER.slice();
  function orderRank(id) {
    var ord = (window.CIPanelOrder && window.CIPanelOrder.length) ? window.CIPanelOrder : ORDER;
    var i = ord.indexOf(id);
    if (i >= 0) return i;
    var d = ORDER.indexOf(id);
    return 100 + (d >= 0 ? d : 99);
  }
  var open = false, timers = [];

  function clearTimers() { timers.forEach(clearInterval); timers = []; }

  async function buildStack() {
    clearTimers();
    var body = document.getElementById('today-body');
    if (!body) return;
    body.innerHTML = '';
    var list = [];
    try {
      var r = await fetch('/api/panels');
      var j = await r.json();
      list = j.panels || [];
    } catch (e) {
      body.innerHTML = '<div class="today-absent">Panels unavailable: ' + esc(e.message) + '</div>';
      return;
    }
    list.sort(function (a, b) { return orderRank(a.id) - orderRank(b.id); });
    for (var i = 0; i < list.length; i++) {
      (function (meta) {
        var sec = document.createElement('section');
        sec.className = 'today-sec';
        sec.innerHTML = '<div class="today-sec-head"><span class="today-sec-title">' + esc(meta.title) + '</span><span class="today-sec-badge"></span></div><div class="today-sec-body"><div class="today-absent">Loading…</div></div>';
        body.appendChild(sec);
        var badgeEl = sec.querySelector('.today-sec-badge');
        var bodyEl = sec.querySelector('.today-sec-body');
        var load = function () {
          fetchPanel(meta.id).then(function (p) {
            badgeEl.innerHTML = badge(p.freshness) + (p.win && p.win.applied ? ' <span class="today-badge">WINDOW ' + esc(p.win.label || '') + '</span>' : '');
            renderInto(bodyEl, p);
            if (p.win && p.win.applied === false) {
              bodyEl.insertAdjacentHTML('beforeend', '<div class="today-absent">ALL RANGES — this panel has no time dimension; the range chips do not change it.</div>');
            }
          }).catch(function (e) {
            badgeEl.innerHTML = '<span class="today-badge tb-error">UNREACHABLE</span>';
            bodyEl.innerHTML = '<div class="today-absent">' + esc(e.message) + '</div>';
          });
        };
        load();
        timers.push(setInterval(load, Math.max(meta.refreshMs || 60000, 30000)));
      })(list[i]);
    }
  }

  function setOpen(v) {
    open = v;
    var panel = document.getElementById('today-panel');
    var btn = document.getElementById('today-btn');
    if (panel) panel.hidden = !v;
    if (btn) { btn.setAttribute('aria-pressed', v ? 'true' : 'false'); btn.classList.toggle('active', v); }
    /* UI elevation pass: one right-side sheet at a time — opening TODAY
       closes the detail/layers sheets and slides the data rail out. */
    document.body.classList.toggle('today-open', v);
    if (v) {
      if (window.CICloseDetail) window.CICloseDetail();
      if (window.CICloseLayers) window.CICloseLayers();
      buildStack();
    } else clearTimers();
  }
  window.CICloseToday = function () { if (open) setOpen(false); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) setOpen(false); });

  function bindOnce() {
    var btn = document.getElementById('today-btn');
    if (btn && !btn.dataset.ciBound) {
      btn.dataset.ciBound = '1';
      btn.addEventListener('click', function () { setOpen(!open); });
    }
    var close = document.getElementById('today-close');
    if (close && !close.dataset.ciBound) {
      close.dataset.ciBound = '1';
      close.addEventListener('click', function () { setOpen(false); });
    }
  }
  document.addEventListener('DOMContentLoaded', bindOnce);
  setTimeout(bindOnce, 0);
  setTimeout(bindOnce, 1500);
})();
