/* MARKET CLOCK STRIP (2026-12-29, finalize package #2 item 2) — one slim
   strip, mounted in BOTH systems (Terminal top chrome under the tape;
   CI home under the top bar — a strip, not a map; the Terminal gains no
   map surface). Data: GET /api/exchanges (src/exchanges.js — regular
   session hours in IANA timezones, computed server-side, DST-correct).
   Open exchanges first, then lunch breaks, then closed (by next open);
   every entry shows the exchange's own local time, ticked locally.
 *
 * HONESTY: the strip never hides its basis — the tail note states that
 * hours are per regular schedule and the holiday lists are partial
 * (full coverage text in the title attribute and in the API payload).
 * A closed market reads CLOSED, never blank or dead.
 *
 * window.MarketClock is the label hook for the rest of the Terminal:
 *   MarketClock.status(id)            -> status object | null
 *   MarketClock.statusForCountry(cc)  -> status for a terminal index
 *                                        country code ('US','UK',...)
 *   MarketClock.statusForIndex(row)   -> same, from an indices row
 *   MarketClock.decorateIndices()     -> stamps MKT CLOSED / LUNCH chips
 *                                        onto the rendered #idx-body
 *                                        table (idempotent)
 * terminal-app.js calls decorateIndices() after each indices render;
 * this module also re-runs it on every refresh.
 */
(function () {
  'use strict';
  var REFRESH_MS = 60 * 1000, TICK_MS = 20 * 1000;
  var state = { ready: false, asOf: null, holidays: null, indexCountry: {}, byId: {}, byCountry: {}, list: [] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var timeFmt = {};
  function localTime(tz) {
    try {
      var f = timeFmt[tz] || (timeFmt[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
      return f.format(new Date());
    } catch (e) { return '—'; }
  }
  function stateWord(x) { return x.state === 'open' ? 'OPEN' : x.state === 'lunch' ? 'LUNCH' : 'CLOSED'; }

  function render() {
    var host = document.getElementById('market-clock');
    if (!host) return;
    if (!state.ready) {
      host.innerHTML = '<div class="mc-strip mc-loading"><span class="mc-title">MARKETS</span><span class="mc-note">exchange clock unavailable — retrying</span></div>';
      return;
    }
    var items = state.list.map(function (x) {
      var nc = x.nextChange ? (x.nextChange.kind === 'closes' ? 'closes ' : x.nextChange.kind === 'resumes' ? 'resumes ' : 'opens ') + String(x.nextChange.at).slice(11, 16) + ' UTC' : '';
      var title = x.name + ' — ' + x.city + ', ' + x.countryName + ' · ' + x.tz + (x.holiday ? ' · holiday: ' + x.holiday : '') + (nc ? ' · ' + nc : '');
      return '<span class="mc-item mc-' + x.state + '" title="' + esc(title) + '">' +
        '<b>' + esc(x.short) + '</b>' +
        '<span class="mc-time" data-tz="' + esc(x.tz) + '">' + esc(x.localTime) + '</span>' +
        '<span class="mc-st">' + stateWord(x) + '</span></span>';
    }).join('');
    var cov = state.holidays ? state.holidays.coverage : '';
    host.innerHTML = '<div class="mc-strip"><span class="mc-title">MARKETS</span><div class="mc-items">' + items + '</div>' +
      '<span class="mc-note" title="' + esc(cov) + '">regular hours · holidays partial</span></div>';
    tickTimes();
  }
  function tickTimes() {
    var els = document.querySelectorAll('#market-clock .mc-time');
    for (var i = 0; i < els.length; i++) els[i].textContent = localTime(els[i].getAttribute('data-tz'));
  }

  function refresh() {
    fetch('/api/exchanges').then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !Array.isArray(j.exchanges)) throw new Error('bad payload');
      state.ready = true; state.asOf = j.asOf; state.holidays = j.holidays; state.indexCountry = j.indexCountry || {};
      state.list = j.exchanges; state.byId = {}; state.byCountry = {};
      j.exchanges.forEach(function (x) { state.byId[x.id] = x; if (!state.byCountry[x.country]) state.byCountry[x.country] = x; });
      render();
      decorateIndices();
      try { window.dispatchEvent(new CustomEvent('marketclock', { detail: { asOf: state.asOf } })); } catch (e) {}
    }).catch(function () { /* last-good stays; the loading note only shows pre-first-success */ if (!state.ready) render(); });
  }

  function statusForCountry(cc) {
    if (!cc) return null;
    var id = state.indexCountry[cc] || (state.byCountry[cc] && state.byCountry[cc].id);
    return id ? (state.byId[id] || null) : null;
  }
  function statusForIndex(row) { return row ? statusForCountry(row.country) : null; }

  /* Stamp closed/lunch chips onto the Terminal world-indices table.
     Rows are matched by DOM order against the last indices payload,
     which terminal-app.js stashes on window.__termIndices. */
  function decorateIndices() {
    var data = window.__termIndices;
    var body = document.getElementById('idx-body');
    if (!data || !Array.isArray(data.indices) || !body || !state.ready) return;
    var rows = body.querySelectorAll('table tbody tr');
    data.indices.forEach(function (row, i) {
      var tr = rows[i]; if (!tr) return;
      var old = tr.querySelectorAll('.mc-state');
      for (var k = 0; k < old.length; k++) old[k].remove();
      var st = statusForIndex(row);
      if (!st || st.state === 'open') return;
      var td = tr.querySelector('td'); if (!td) return;
      var chip = document.createElement('span');
      chip.className = 'mc-state mc-' + st.state;
      chip.textContent = st.state === 'lunch' ? 'LUNCH BREAK' : 'MKT CLOSED';
      chip.title = st.name + ' — ' + st.city + ' local ' + st.localTime + (st.holiday ? ' · ' + st.holiday : '') + (st.nextChange ? ' · opens ' + String(st.nextChange.at).slice(0, 16).replace('T', ' ') + ' UTC' : '');
      td.appendChild(chip);
    });
  }

  window.MarketClock = {
    get ready() { return state.ready; },
    snapshot: function () { return state.list; },
    status: function (id) { return state.byId[id] || null; },
    statusForCountry: statusForCountry,
    statusForIndex: statusForIndex,
    decorateIndices: decorateIndices,
    refresh: refresh,
    _state: state,
  };

  function boot() {
    if (document.getElementById('market-clock')) render();
    refresh();
    setInterval(refresh, REFRESH_MS);
    setInterval(tickTimes, TICK_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
