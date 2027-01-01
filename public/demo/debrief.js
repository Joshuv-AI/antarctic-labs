/* LOCATION DEBRIEF — panel (the operator, 2026-12-28). One assembly, one view:
   this module only fetches GET /api/debrief (src/debrief.js) and renders it.
   The ranking, the weather guards, and the coverage honesty all live server-
   side; nothing here re-sorts or re-words a line. Used by the parent
   (index.html, the user's HOME when one is set — item 23) and the
   daughter boards (board.html, the board you are on is the default
   location). */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  var panel = null, locSel = null, bodyEl = null, current = null, homePlace = null;

  function build() {
    panel = document.createElement('aside');
    panel.id = 'debrief-panel'; panel.hidden = true;
    panel.innerHTML =
      '<button type="button" id="debrief-close" aria-label="Close debrief">×</button>' +
      '<div class="db-head-row"><span class="db-kicker">LOCATION DEBRIEF</span>' +
      '<select id="debrief-loc" aria-label="Debrief location"></select></div>' +
      '<div id="debrief-body"><div class="db-absent">Loading brief…</div></div>';
    document.body.appendChild(panel);
    locSel = panel.querySelector('#debrief-loc');
    bodyEl = panel.querySelector('#debrief-body');
    panel.querySelector('#debrief-close').addEventListener('click', close);
    locSel.addEventListener('change', function () {
      var v = locSel.value;
      if (v === 'home') load({});
      else if (v.indexOf('board:') === 0) load({ board: v.slice(6) });
      else if (v.indexOf('place:') === 0) load({ place: v.slice(6) });
    });
    populateLocations();
  }
  async function populateLocations() {
    /* HOME option (item 23): only when a home is actually set — the
       per-user CIHome setting (operator edition seeds one). No home set:
       no HOME option at all, and the brief defaults to a board instead. */
    try { homePlace = window.CIHome ? await CIHome.ready : null; } catch (e) { homePlace = null; }
    var opts = [];
    if (homePlace) opts.push('<option value="home">HOME — ' + esc(String(homePlace.name || 'HOME').toUpperCase()) + '</option>');
    try {
      var bj = await (await fetch('/api/boards')).json();
      var boards = (bj.boards || []).filter(b => b.enabled !== false);
      if (boards.length) {
        opts.push('<optgroup label="BOARDS">');
        for (var b of boards) opts.push('<option value="board:' + esc(b.id) + '">' + esc((b.center && b.center.label) || b.name || b.id) + '</option>');
        opts.push('</optgroup>');
      }
    } catch (e) { /* boards list unavailable — home + places still work */ }
    try {
      var pj = await (await fetch('/api/places')).json();
      var places = (pj.places || []).filter(p => p.kind === 'country');
      if (places.length) {
        opts.push('<optgroup label="COUNTRIES">');
        for (var p of places.slice(0, 80)) opts.push('<option value="place:' + esc(p.name) + '">' + esc(p.name) + '</option>');
        opts.push('</optgroup>');
      }
    } catch (e) { /* gazetteer unavailable */ }
    locSel.innerHTML = opts.join('');
    // On a board page, the board you are on is the brief's home.
    var bid = new URLSearchParams(location.search).get('id');
    if (bid && locSel.querySelector('option[value="board:' + bid + '"]')) locSel.value = 'board:' + bid;
    else if (!homePlace) { var fb = locSel.querySelector('option[value^="board:"]'); if (fb) locSel.value = fb.value; }
  }
  function queryOf(o) {
    if (o.board) return '?board=' + encodeURIComponent(o.board);
    if (o.place) return '?place=' + encodeURIComponent(o.place);
    if (o.lat != null && o.lon != null) return '?lat=' + o.lat + '&lon=' + o.lon + '&label=' + encodeURIComponent(o.label || 'CUSTOM POINT');
    return '';
  }
  async function load(o) {
    bodyEl.innerHTML = '<div class="db-absent">Assembling brief…</div>';
    try {
      var r = await fetch('/api/debrief' + queryOf(o));
      var j = await r.json();
      if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
      current = j; render(j);
    } catch (e) {
      bodyEl.innerHTML = '<div class="db-absent">Brief unavailable: ' + esc(e.message) + '</div>';
    }
  }
  function lineHtml(l) {
    var chips = '';
    if (l.delta === 'new') chips += '<span class="db-chip db-new">NEW</span>';
    else if (l.delta === 'updated') chips += '<span class="db-chip db-upd">UPDATED</span>';
    if (l.scope) chips += '<span class="db-chip db-scopechip">' + esc(String(l.scope).toUpperCase()) + '</span>';
    var meta = [l.source ? String(l.source).toUpperCase() : null, fmtTime(l.time)].filter(Boolean).join(' · ');
    return '<div class="db-line" data-evid="' + esc(l.eventId || '') + '" data-url="' + esc(l.url || '') + '">' +
      '<div class="db-line-top">' + chips + '<span class="db-line-text">' + esc(l.text) + '</span></div>' +
      (l.detail ? '<div class="db-line-detail">' + esc(l.detail) + '</div>' : '') +
      (meta ? '<div class="db-line-meta">' + esc(meta) + '</div>' : '') + '</div>';
  }
  function render(j) {
    var h = '';
    h += '<div class="db-scope">' + esc(j.scope.line) + '</div>';
    h += '<div class="db-meta">AS OF ' + esc(fmtTime(j.asOf)).toUpperCase() +
      ' · LAST 24 H: ' + j.delta.new + ' NEW · ' + j.delta.updated + ' UPDATED · ' + j.delta.goneQuiet + ' GONE QUIET</div>';
    if (j.archiveNote) h += '<div class="db-note">' + esc(j.archiveNote) + '</div>';
    if (!j.sections.length) h += '<div class="db-absent">Nothing in scope clears the bar for this brief right now.</div>';
    for (var s of j.sections) {
      h += '<div class="db-sec"><div class="db-sec-head' + (s.key === 'weather' ? ' db-sec-wx' : '') + '">' + esc(s.title) + '</div>';
      for (var l of s.lines) h += lineHtml(l);
      h += '</div>';
    }
    if (j.coverage) h += '<div class="db-coverage' + (j.coverage.thin ? ' db-thin' : '') + '">' + esc(j.coverage.note) + '</div>';
    bodyEl.innerHTML = h;
    bodyEl.querySelectorAll('.db-line').forEach(function (el) {
      el.addEventListener('click', function () { onLine(el.dataset.evid, el.dataset.url); });
    });
  }
  async function onLine(eventId, url) {
    // Parent surface: open the system's own evidence panel for the event.
    if (eventId && typeof window.openEventDetail === 'function') {
      try {
        var snap = await (await fetch('/api/snapshot')).json();
        var ev = (snap.events || []).find(e => e.id === eventId) || (snap.alerts || []).find(e => e.id === eventId);
        if (ev) { close(); window.openEventDetail(ev); return; }
      } catch (e) { /* fall through to the source link */ }
    }
    if (url) window.open(url, '_blank', 'noopener');
  }
  function open(o) {
    if (!panel) build();
    panel.hidden = false;
    var tp = document.getElementById('today-panel'); if (tp) tp.hidden = true; // one right-side sheet at a time
    var bid = new URLSearchParams(location.search).get('id');
    if (!o) o = bid ? { board: bid } : {};
    /* No explicit target and no home set (item 23): brief the first board
       rather than asking the server for a home that does not exist. With
       neither boards nor home, load({}) surfaces the server's plain
       NO_HOME state in the panel. */
    if (!o.board && !o.place && o.lat == null && !bid && !homePlace && locSel) {
      var fb2 = locSel.querySelector('option[value^="board:"]');
      if (fb2) o = { board: fb2.value.slice(6) };
    }
    if (o.board) locSel.value = 'board:' + o.board;
    else if (o.place) locSel.value = 'place:' + o.place;
    load(o);
    var b = document.getElementById('debrief-btn'); if (b) { b.classList.add('active'); b.setAttribute('aria-pressed', 'true'); }
    var bb = document.getElementById('board-debrief-btn'); if (bb) bb.classList.add('active');
  }
  function close() {
    if (panel) panel.hidden = true;
    var b = document.getElementById('debrief-btn'); if (b) { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); }
    var bb = document.getElementById('board-debrief-btn'); if (bb) bb.classList.remove('active');
  }
  function toggle() { if (panel && !panel.hidden) close(); else open(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel && !panel.hidden) close(); });
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('debrief-btn'); if (b) b.addEventListener('click', toggle);
    var bb = document.getElementById('board-debrief-btn'); if (bb) bb.addEventListener('click', toggle);
    // Deep link: ?debrief=1[&dboard=<id>|&dplace=<name>|&dlat&dlon&dlabel] opens
    // the brief directly — shareable views and QA captures use the same path.
    var q = new URLSearchParams(location.search);
    if (q.get('debrief')) {
      var o = {};
      if (q.get('dboard')) o = { board: q.get('dboard') };
      else if (q.get('dplace')) o = { place: q.get('dplace') };
      else if (q.get('dlat') && q.get('dlon')) o = { lat: Number(q.get('dlat')), lon: Number(q.get('dlon')), label: q.get('dlabel') || 'CUSTOM POINT' };
      setTimeout(function () { open(o); }, 600);
    }
  });
  window.CIDebrief = { open: open, close: close, toggle: toggle };
})();
