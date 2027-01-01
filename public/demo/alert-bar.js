/* FOOTER ALERT BAR — fidelity item A10 (the operator's pick, 2026-12-29).
   The tucked bottom footer alert bar from the selected composite:
   the board's top alert on the left, the system-state line on the
   right, the alert queue counted honestly at the far right.

   DATA — real, from the build's own stores, nothing invented:
   - Alert queue: board.js's boardFeedBase (the local feed's base set,
     standing-catalog classes already filtered out by board.js itself),
     restricted to severity critical + high, criticals first, newest
     first within a severity — the same items, in the feed's own order.
   - System line: GET /api/health — sources whose status is stale or
     error are "delayed" and the two longest-delayed are named with
     their ages (the States-B escalation line). Gated sources are by
     design and never counted as delayed. When nothing is delayed the
     line says so, with the sweep time. When health does not answer,
     the line says the state is unavailable — never a fabricated calm.
   - Empty queue: the bar says there are no critical or high alerts,
     with the snapshot's as-of time. A quiet board reads as quiet.

   BEHAVIOR (per the mocks + build-reference C3/C4): the bar is tucked
   chrome — always its 30px, never a popup. The queue steps from the
   count (1 OF 3), the headline flies the map to the alert (the feed
   rows' own click-to-fly, through the no-void jump gate), and VIEW
   opens the queue as a compact list above the bar; a row flies and
   closes it. The ONLY pulse in the product fires here, once, when a
   new critical alert lands while the board is open.

   This module reads board.js's top-level state (boardFeedBase,
   current, map) the way view-toggle.js does — guarded, read-only,
   and it degrades to the system line alone if the board never loads.
   Removable: delete this file + alert-bar.css + their two tags in
   board.html. */
(function () {
  'use strict';

  var SEV_RANK = { critical: 0, high: 1 };
  var state = {
    queue: [],        // [{key, sev, title, source, time, lat, lon, distanceKm}]
    idx: 0,
    sig: '',
    booted: false,    // first successful render done (pulse suppressed until then)
    lastTopKey: null,
    viewedKey: null,  // the alert currently shown; followed across refreshes
    listOpen: false,
    health: null,     // last /api/health payload
    healthOk: false,
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function boardBase() {
    try { return (typeof boardFeedBase !== 'undefined' && Array.isArray(boardFeedBase)) ? boardFeedBase : null; }
    catch (e) { return null; }
  }
  function boardCurrent() {
    try { return (typeof current !== 'undefined') ? current : null; } catch (e) { return null; }
  }
  function boardMap() {
    try { return (typeof map !== 'undefined') ? map : null; } catch (e) { return null; }
  }
  function agoText(iso) {
    var t = Date.parse(iso); if (!Number.isFinite(t)) return '';
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return 'JUST NOW';
    var m = Math.floor(s / 60); if (m < 60) return m + ' MIN AGO';
    var h = Math.floor(m / 60); if (h < 48) return h + ' H AGO';
    return Math.floor(h / 24) + ' D AGO';
  }
  function delayText(ms) {
    if (!Number.isFinite(ms) || ms == null) return 'NO DATA YET';
    var m = Math.max(1, Math.round(ms / 60000));
    if (m < 60) return m + ' MIN';
    var h = Math.floor(m / 60), r = m % 60;
    if (h < 48) return r ? h + ' H ' + r + ' MIN' : h + ' H';
    return Math.floor(h / 24) + ' D';
  }
  function clockText(ts) {
    var d = new Date(ts); if (isNaN(d)) return '';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function itemKey(it) {
    return it.id != null ? 'id:' + it.id : 't:' + (it.cls || '') + '|' + (it.title || '') + '|' + (it.time || '');
  }

  /* ---------------- queue ---------------- */
  function computeQueue() {
    var base = boardBase(); if (!base) return null;
    var picked = [];
    for (var i = 0; i < base.length; i++) {
      var it = base[i];
      if (it && (it.severity === 'critical' || it.severity === 'high')) {
        picked.push({
          key: itemKey(it), sev: it.severity, title: it.title || '(untitled event)',
          source: it.source || it.cls || '', time: it.time || null,
          lat: it.lat, lon: it.lon, distanceKm: it.distanceKm,
        });
      }
    }
    /* stable partition: criticals first, feed order (newest first) kept
       within each severity */
    return picked.filter(function (q) { return q.sev === 'critical'; })
      .concat(picked.filter(function (q) { return q.sev === 'high'; }));
  }

  /* ---------------- system line ---------------- */
  function sysLine() {
    if (!state.healthOk || !state.health) return { text: 'SOURCE STATE UNAVAILABLE', delayed: false };
    var h = state.health, now = Date.now();
  /* Date + time for the system line's AS OF (2026-12-31, S1): the bar
     used to stamp clock-only, so a day-old sweep read as current. */
  function stampText(ts) {
    var d = new Date(ts); if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + clockText(ts);
  }

    var delayed = (h.sources || []).filter(function (s) { return s.status === 'stale' || s.status === 'error'; });
    if (!delayed.length) {
      return { text: 'ALL ' + h.sourcesTotal + ' SOURCES CURRENT · AS OF ' + stampText(h.lastSweep).toUpperCase(), delayed: false };
    }
    delayed.sort(function (a, b) { return (a.lastOk || 0) - (b.lastOk || 0); });
    var named = delayed.slice(0, 2).map(function (s) {
      return String(s.name || s.id || 'source').toUpperCase() + ' (' + (s.lastOk ? delayText(now - s.lastOk) : 'NO DATA YET') + ')';
    });
    return { text: delayed.length + ' OF ' + h.sourcesTotal + ' SOURCES DELAYED — ' + named.join(' · '), delayed: true };
  }
  function pollHealth() {
    fetch('/api/health').then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && Array.isArray(j.sources)) { state.health = j; state.healthOk = true; render(); } })
      .catch(function () { state.healthOk = false; render(); });
  }

  /* ---------------- DOM ---------------- */
  var bar = document.createElement('div');
  bar.id = 'alert-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Top alert and system state');
  bar.innerHTML =
    '<div class="ab-main">' +
      '<span class="ab-chip sev-clear" id="ab-chip">CLEAR</span>' +
      '<button type="button" class="ab-headline no-fly" id="ab-headline">Loading board…</button>' +
      '<span class="ab-meta" id="ab-meta"></span>' +
    '</div>' +
    '<div class="ab-right">' +
      '<span class="ab-sys" id="ab-sys"></span>' +
      '<button type="button" class="ab-count" id="ab-count" hidden></button>' +
      '<button type="button" class="ab-view" id="ab-view" hidden>VIEW →</button>' +
    '</div>';
  var list = document.createElement('div');
  list.id = 'alert-bar-list';
  list.hidden = true;
  document.body.appendChild(bar);
  document.body.appendChild(list);

  var el = {
    chip: document.getElementById('ab-chip'),
    headline: document.getElementById('ab-headline'),
    meta: document.getElementById('ab-meta'),
    sys: document.getElementById('ab-sys'),
    count: document.getElementById('ab-count'),
    view: document.getElementById('ab-view'),
  };

  function flyTo(it) {
    var m = boardMap(); if (!m || !it || it.lat == null || it.lon == null) return;
    try {
      var o = { center: [it.lon, it.lat], zoom: Math.max(m.getZoom(), 9), duration: 700 };
      if (window.CrucixJump && window.CrucixJump.gatedFlyTo) window.CrucixJump.gatedFlyTo(m, o);
      else m.flyTo(o);
    } catch (e) { /* the flight is a courtesy — never break the bar */ }
  }
  function closeList() { state.listOpen = false; list.hidden = true; }
  function openList() {
    if (!state.queue.length) return;
    var rows = state.queue.slice(0, 8).map(function (q, i) {
      var meta = [q.source, agoText(q.time), q.distanceKm != null ? q.distanceKm + ' KM' : '']
        .filter(Boolean).join(' · ');
      return '<button type="button" class="ab-row" data-i="' + i + '">' +
        '<span class="ab-chip sev-' + esc(q.sev) + '">' + (q.sev === 'critical' ? 'ALERT' : 'HIGH') + '</span>' +
        '<span class="ab-row-title">' + esc(q.title) + '</span>' +
        '<span class="ab-row-meta">' + esc(meta.toUpperCase()) + '</span></button>';
    });
    if (state.queue.length > 8) {
      rows.push('<div class="ab-more">+ ' + (state.queue.length - 8) + ' MORE IN THE LOCAL FEED</div>');
    }
    list.innerHTML = rows.join('');
    state.listOpen = true; list.hidden = false;
  }

  el.headline.addEventListener('click', function () {
    var it = state.queue[state.idx]; if (it) flyTo(it);
  });
  el.count.addEventListener('click', function () {
    if (state.queue.length > 1) { state.idx = (state.idx + 1) % state.queue.length; render(); }
  });
  el.view.addEventListener('click', function () { state.listOpen ? closeList() : openList(); });
  list.addEventListener('click', function (ev) {
    var row = ev.target.closest('.ab-row'); if (!row) return;
    state.idx = Number(row.dataset.i) || 0;
    var it = state.queue[state.idx];
    closeList(); render(); if (it) flyTo(it);
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && state.listOpen) closeList(); });
  document.addEventListener('pointerdown', function (ev) {
    if (state.listOpen && !bar.contains(ev.target) && !list.contains(ev.target)) closeList();
  });

  /* ---------------- render ---------------- */
  function render() {
    var q = computeQueue();
    var cur = boardCurrent();
    var sys = sysLine();
    var minute = Math.floor(Date.now() / 60000);
    var sig = (q ? q.map(function (x) { return x.key; }).join('~') : 'nobase') + '|' + state.idx + '|' +
      (cur ? cur.asOf : '') + '|' + sys.text + '|' + minute;
    if (sig === state.sig) return;
    state.sig = sig;
    el.sys.textContent = sys.text;
    el.sys.classList.toggle('delayed', sys.delayed);
    if (!q) return; /* board.js itself absent — system line alone is honest */
    if (!cur) {
      /* The board has never completed a load (still loading, or its
         load failed — the board shows which). boardFeedBase reads as
         an empty array in this state, and an empty array is NOT a
         quiet board: never let the bar claim calm it cannot know. */
      state.viewedKey = null;
      el.chip.className = 'ab-chip sev-clear'; el.chip.textContent = 'BOARD';
      el.headline.textContent = 'Board data not loaded yet';
      el.headline.classList.add('no-fly');
      el.meta.textContent = '';
      el.count.hidden = true; el.view.hidden = true;
      closeList();
      return;
    }
    state.queue = q;

    /* keep the reader on the same alert across refreshes while it lasts */
    if (state.viewedKey) {
      var at = -1;
      for (var i = 0; i < q.length; i++) if (q[i].key === state.viewedKey) { at = i; break; }
      state.idx = at >= 0 ? at : 0;
    }
    if (state.idx >= q.length) state.idx = 0;

    var top = q[0];
    /* the one allowed pulse: a NEW critical becomes the top alert
       while the board is open (never on first load) */
    if (state.booted && top && top.sev === 'critical' && state.lastTopKey !== top.key) {
      bar.classList.remove('ab-pulse'); void bar.offsetWidth; bar.classList.add('ab-pulse');
    }
    if (top) state.lastTopKey = top.key;
    state.booted = true;

    if (!q.length) {
      state.viewedKey = null;
      el.chip.className = 'ab-chip sev-clear'; el.chip.textContent = 'CLEAR';
      var base = boardBase();
      el.headline.textContent = base && base.length
        ? 'No critical or high alerts on this board'
        /* R1 (2027-01-01): scoped wording — this line reports the board's
           ALERT FEED only. The unscoped "Nothing happening on this board"
           read as a contradiction next to the top strip's source-health
           report (sources down/delayed) in the operator's 2026-12-31 screenshot:
           two lines, two different scopes, one screen. */
        : 'No alerts or events in this board\u2019s feed right now.';
      el.headline.classList.add('no-fly');
      el.meta.textContent = cur && cur.asOf ? 'AS OF ' + clockText(Date.parse(cur.asOf)).toUpperCase() : '';
      el.count.hidden = true; el.view.hidden = true;
      closeList();
      return;
    }
    var it = q[state.idx];
    state.viewedKey = it.key;
    el.chip.className = 'ab-chip sev-' + it.sev;
    el.chip.textContent = it.sev === 'critical' ? 'ALERT' : 'HIGH';
    el.headline.textContent = it.title;
    el.headline.classList.toggle('no-fly', it.lat == null);
    el.meta.textContent = [it.source, agoText(it.time), it.distanceKm != null ? it.distanceKm + ' KM' : '']
      .filter(Boolean).join(' · ').toUpperCase();
    el.count.hidden = q.length < 2;
    el.count.textContent = (state.idx + 1) + ' OF ' + q.length;
    el.view.hidden = false;
    if (state.listOpen) openList();
  }

  render();
  pollHealth();
  setInterval(render, 4000);
  setInterval(pollHealth, 90000);
})();
