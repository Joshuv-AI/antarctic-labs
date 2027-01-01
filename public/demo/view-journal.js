// JOURNAL VIEW — terminal evolution wave 2 (design 2026-12-28 §E):
// TradeNote's job, in-house. Month calendar P&L, trades table with
// per-trade note editor, by-symbol/setup/tag stats, CSV import with
// visible rejected rows, and pattern recall — over src/terminal/journal.js.
//
// Registration: window.TERM_VIEWS.journal = { id, label, mount, unmount }
//   mount(el, ctx) — ctx = { api, symbol } where `symbol` is a getter
//   (function returning the current symbol, or a plain string).
//   api is used defensively: api(path) / api.get(path) / api.getJSON(path)
//   for GET, api(path, {method,body}) / api.post(path, body) for POST;
//   if ctx.api is absent the view falls back to same-origin fetch().
//
// Endpoints (integrator wires in src/routes-terminal.js):
//   GET  /api/terminal/journal/trades?symbol=&origin=&setup=&tag=&from=&to=
//   GET  /api/terminal/journal/calendar?year=&month=     (month is 1-12)
//   GET  /api/terminal/journal/stats?by=symbol|setup|tag
//   GET  /api/terminal/journal/patterns?setup=
//   POST /api/terminal/journal/import   (raw CSV text body)
//   POST /api/terminal/journal/note     (JSON {tradeId, text, setup, tags, mistakes, rating})
//
// Payload shapes mirror the module: calendarMonth {days:{'YYYY-MM-DD':
// {pnl,trades,wins,losses,winRate}}, totals:{...}} (winRate is a 0-1
// fraction); stats rows {key,trades,winRate,expectancy,profitFactor,
// totalPnl} with profitFactor null when undefined (rendered "—", never
// 0); patternRecall {setup, trades:[closed], summary:{...}}.
// The trades payload is normalized from EITHER closed round trips
// ({entryPrice, exitPrice, pnl, direction, exitDate}) OR raw executions
// ({side, price, date, id}) — executions render exit/P&L as "—" (open /
// unpaired), never a fabricated number. Notes save against the
// execution id (exitTradeId, else first entryTradeId, else row id).
(function () {
  'use strict';
  window.TERM_VIEWS = window.TERM_VIEWS || {};

  var API = '/api/terminal/journal';
  var MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  var DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, d) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function fmtM(v) { return v == null || isNaN(v) ? '—' : (v > 0 ? '+' : '') + fmt(v); }
  function cls(v) { return v == null || isNaN(v) || v === 0 ? '' : (v > 0 ? 'up' : 'down'); }
  function pctFrac(v) { return v == null || isNaN(v) ? '—' : (Math.round(Number(v) * 1000) / 10).toFixed(1).replace(/\.0$/, '') + '%'; }
  function dayOf(s) {
    var str = String(s || '');
    var m = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    var t = Date.parse(str);
    return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
  }
  function pad2(n) { return String(n).padStart(2, '0'); }

  // ------------------------------------------------------------ api adapter
  function apiGet(ctx, path) {
    var a = ctx && ctx.api;
    if (a) {
      if (typeof a.get === 'function') return a.get(path);
      if (typeof a.getJSON === 'function') return a.getJSON(path);
      if (typeof a === 'function') return a(path);
    }
    return fetch(path, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); });
  }
  function apiPost(ctx, path, body, isText) {
    var a = ctx && ctx.api;
    if (a) {
      if (typeof a.post === 'function') return a.post(path, body);
      if (typeof a === 'function') return a(path, { method: 'POST', body: isText ? body : JSON.stringify(body), headers: isText ? { 'Content-Type': 'text/plain' } : { 'Content-Type': 'application/json' } });
    }
    return fetch(path, { method: 'POST', body: isText ? body : JSON.stringify(body), headers: isText ? { 'Content-Type': 'text/plain' } : { 'Content-Type': 'application/json', 'Accept': 'application/json' } })
      .then(function (r) { return r.json(); });
  }
  function unwrapList(r, keys) {
    if (Array.isArray(r)) return r;
    if (r && typeof r === 'object') {
      for (var i = 0; i < keys.length; i++) if (Array.isArray(r[keys[i]])) return r[keys[i]];
    }
    return [];
  }
  function guard(p) {
    return Promise.resolve(p).then(function (r) {
      if (r && r.error) throw new Error(typeof r.error === 'string' ? r.error : 'endpoint returned an error');
      return r;
    });
  }

  // ------------------------------------------------------------ trade rows
  function normRow(t) {
    var isClosed = t && (t.pnl != null || t.entryPrice != null || t.exitPrice != null);
    var tags = Array.isArray(t.tags) ? t.tags : [];
    return {
      raw: t,
      closed: !!isClosed,
      id: t.id || null,
      noteId: t.exitTradeId || (Array.isArray(t.entryTradeIds) && t.entryTradeIds[0]) || t.id || null,
      date: isClosed ? (t.exitDate || t.entryDate || '') : (t.date || ''),
      day: dayOf(isClosed ? (t.exitDate || t.entryDate) : t.date),
      symbol: t.symbol || '',
      side: isClosed ? String(t.direction || '').toUpperCase() : String(t.side || '').toUpperCase(),
      qty: t.qty,
      entry: isClosed ? t.entryPrice : t.price,
      exit: isClosed ? t.exitPrice : null,
      pnl: isClosed ? t.pnl : null,
      origin: String(t.origin || 'import').toUpperCase(),
      setup: t.setup || null,
      tags: tags,
      notes: Array.isArray(t.notes) ? t.notes : [],
    };
  }
  function originChip(origin) {
    var o = String(origin || 'IMPORT').toUpperCase();
    var kind = o === 'PAPER' ? 'paper' : (o === 'BOT' ? 'bot' : 'imp');
    return '<span class="chip jv-origin ' + kind + '">' + esc(o) + '</span>';
  }
  function tradeLine(r) {
    return '<div class="jv-line">' +
      '<span class="jv-line-sym">' + esc(r.symbol) + '</span>' +
      '<span class="jv-line-side ' + (r.side === 'SELL' || r.side === 'SHORT' ? 'down' : 'up') + '">' + esc(r.side || '—') + '</span>' +
      '<span class="num">' + fmt(r.qty, Number(r.qty) % 1 ? 2 : 0) + '</span>' +
      '<span class="num dim">' + fmt(r.entry) + ' → ' + fmt(r.exit) + '</span>' +
      '<span class="num ' + cls(r.pnl) + '">' + fmtM(r.pnl) + '</span>' +
      originChip(r.origin) +
      (r.setup ? '<span class="dim">' + esc(r.setup) + '</span>' : '') +
      '</div>';
  }

  // ------------------------------------------------------------ the view
  var current = null;

  function mount(el, ctx) {
    if (current) unmount();
    var now = new Date();
    var S = {
      el: el, ctx: ctx || {}, dead: false,
      tab: 'calendar',
      year: now.getFullYear(), month: now.getMonth() + 1,
      cal: null, calLoaded: false,
      trades: null, tradesLoaded: false, tradesError: null,
      selectedDay: null,
      expandedKey: null,
      stats: {}, statsLoaded: false,
      pattern: null,
    };
    current = S;

    el.innerHTML =
      '<div class="jv-root">' +
        '<div class="jv-tabs" role="tablist">' +
          ['calendar', 'trades', 'stats', 'patterns', 'import'].map(function (t) {
            return '<button type="button" data-tab="' + t + '"' + (t === S.tab ? ' class="active"' : '') + '>' + t.toUpperCase() + '</button>';
          }).join('') +
          '<span class="jv-tabs-note">TRADE JOURNAL · ONE JOURNAL OF RECORD</span>' +
        '</div>' +
        '<div class="jv-body"></div>' +
      '</div>';

    Array.prototype.forEach.call(el.querySelectorAll('.jv-tabs button'), function (b) {
      b.addEventListener('click', function () {
        S.tab = b.getAttribute('data-tab');
        Array.prototype.forEach.call(el.querySelectorAll('.jv-tabs button'), function (x) { x.classList.toggle('active', x === b); });
        renderBody(S);
      });
    });

    renderBody(S);

    // ---------------------------------------------------------- body router
    function body() { return S.el.querySelector('.jv-body'); }
    function setBody(html) { if (!S.dead) body().innerHTML = html; }
    function loading(what) { setBody('<div class="tp-empty"><div class="tp-empty-title">LOADING</div><div class="tp-empty-sub">' + esc(what) + '…</div></div>'); }
    function unreachable(what, err) {
      setBody('<div class="jv-unreach"><div class="tp-empty-title">JOURNAL UNREACHABLE</div>' +
        '<div class="err-note">' + esc(what) + ' did not answer' + (err && err.message ? ' — ' + esc(err.message) : '') + '. Nothing is shown rather than stale or invented numbers.</div>' +
        '<button type="button" class="mini-btn" data-act="retry">RETRY</button></div>');
      var b = body().querySelector('[data-act="retry"]');
      if (b) b.addEventListener('click', function () { renderBody(S); });
    }
    function emptyState(title, sub) {
      return '<div class="tp-empty"><div class="tp-empty-title">' + esc(title) + '</div><div class="tp-empty-sub">' + esc(sub) + '</div></div>';
    }
    function renderBody(st) {
      if (st.dead) return;
      if (st.tab === 'calendar') renderCalendar(st);
      else if (st.tab === 'trades') renderTrades(st);
      else if (st.tab === 'stats') renderStats(st);
      else if (st.tab === 'patterns') renderPatterns(st);
      else if (st.tab === 'import') renderImport(st);
    }
    S.renderBody = renderBody;

    // ---------------------------------------------------------- calendar
    function loadCalendar(st) {
      loading('Journal calendar');
      guard(apiGet(st.ctx, API + '/calendar?year=' + st.year + '&month=' + st.month)).then(function (r) {
        if (st.dead) return;
        st.cal = r || {}; st.calLoaded = true;
        drawCalendar(st);
      }).catch(function (e) { if (!st.dead) unreachable('GET /journal/calendar', e); });
    }
    function renderCalendar(st) {
      if (!st.calLoaded) { loadCalendar(st); return; }
      drawCalendar(st);
    }
    function drawCalendar(st) {
      var cal = st.cal || {};
      var days = cal.days || {};
      var totals = cal.totals || {};
      var y = st.year, m = st.month;
      var firstDow = new Date(y, m - 1, 1).getDay();
      var nDays = new Date(y, m, 0).getDate();
      var todayKey = dayOf(new Date().toISOString());
      var maxAbs = 0;
      Object.keys(days).forEach(function (k) { var v = Math.abs(Number(days[k].pnl) || 0); if (v > maxAbs) maxAbs = v; });

      var cells = '';
      for (var i = 0; i < firstDow; i++) cells += '<div class="jv-cal-cell blank"></div>';
      for (var d = 1; d <= nDays; d++) {
        var key = y + '-' + pad2(m) + '-' + pad2(d);
        var info = days[key];
        var style = '', pnlHtml = '<div class="jv-day-pnl dim">·</div>', metaHtml = '';
        if (info) {
          var a = maxAbs > 0 ? 0.10 + 0.35 * (Math.abs(Number(info.pnl) || 0) / maxAbs) : 0.10;
          var col = info.pnl > 0 ? '8,153,129' : (info.pnl < 0 ? '242,54,69' : '120,123,134');
          style = ' style="background:rgba(' + col + ',' + a.toFixed(3) + ')"';
          pnlHtml = '<div class="jv-day-pnl num ' + cls(info.pnl) + '">' + fmtM(info.pnl) + '</div>';
          metaHtml = '<div class="jv-day-meta">' + (info.trades || 0) + ' trade' + (info.trades === 1 ? '' : 's') + ' · ' + (info.wins || 0) + 'W/' + (info.losses || 0) + 'L</div>';
        }
        cells += '<div class="jv-cal-cell' + (info ? ' has' : '') + (key === todayKey ? ' today' : '') + (key === st.selectedDay ? ' sel' : '') + '" data-day="' + key + '"' + style + '>' +
          '<div class="jv-day-n">' + d + '</div>' + pnlHtml + metaHtml + '</div>';
      }

      var dayTrades = '';
      if (st.selectedDay) {
        var rows = (st.trades || []).filter(function (r) { return r.day === st.selectedDay; });
        dayTrades = '<div class="jv-daypanel"><div class="jv-daypanel-head">TRADES · ' + esc(st.selectedDay) +
          (days[st.selectedDay] ? ' · <span class="num ' + cls(days[st.selectedDay].pnl) + '">' + fmtM(days[st.selectedDay].pnl) + '</span>' : '') + '</div>' +
          (st.tradesLoaded
            ? (rows.length ? rows.map(tradeLine).join('') : '<div class="jv-daypanel-empty">No trades on this day.</div>')
            : (st.tradesError
              ? '<div class="jv-daypanel-empty">Trades did not answer — ' + esc(st.tradesError.message || st.tradesError) + '</div>'
              : '<div class="jv-daypanel-empty">Loading trades…</div>')) +
          '</div>';
      }

      setBody(
        '<div class="jv-cal-head">' +
          '<button type="button" class="mini-btn" data-act="prev">‹ PREV</button>' +
          '<div class="jv-cal-title">' + MONTHS[m - 1] + ' ' + y + '</div>' +
          '<button type="button" class="mini-btn" data-act="next">NEXT ›</button>' +
          '<div class="jv-cal-totals">MONTH P&L <span class="num ' + cls(totals.pnl) + '">' + fmtM(totals.pnl) + '</span>' +
          ' · WIN RATE <span class="num">' + pctFrac(totals.winRate) + '</span>' +
          ' · <span class="num">' + (totals.trades == null ? '—' : totals.trades) + '</span> CLOSED</div>' +
        '</div>' +
        '<div class="jv-cal-dow">' + DOW.map(function (x) { return '<div>' + x + '</div>'; }).join('') + '</div>' +
        '<div class="jv-cal-grid">' + cells + '</div>' +
        /* Fresh-store honesty (fix lane 1, P-9): a journal with nothing
           in it used to render as a bare empty calendar with no word of
           explanation. Say plainly that no journal has been set up or
           filled yet, and where trades come from. */
        ((totals.trades == null || Number(totals.trades) === 0) && !Object.keys(days).length
          ? '<div class="tp-empty"><div class="tp-empty-title">NO JOURNAL ENTRIES YET</div>' +
            '<div class="tp-empty-sub">This journal is not set up yet — no trades have been recorded, imported, or made on a paper account, so there is nothing to show. Trades land here from the paper lab, from bots, or from a broker CSV in the IMPORT tab.</div></div>'
          : '') +
        dayTrades
      );

      body().querySelector('[data-act="prev"]').addEventListener('click', function () { shiftMonth(st, -1); });
      body().querySelector('[data-act="next"]').addEventListener('click', function () { shiftMonth(st, 1); });
      Array.prototype.forEach.call(body().querySelectorAll('.jv-cal-cell.has'), function (c) {
        c.addEventListener('click', function () {
          st.selectedDay = st.selectedDay === c.getAttribute('data-day') ? null : c.getAttribute('data-day');
          if (st.selectedDay && !st.tradesLoaded) loadTrades(st, function () { drawCalendar(st); });
          drawCalendar(st);
        });
      });
    }
    function shiftMonth(st, delta) {
      var m = st.month + delta, y = st.year;
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      st.year = y; st.month = m; st.selectedDay = null; st.calLoaded = false;
      renderCalendar(st);
    }

    // ---------------------------------------------------------- trades
    function loadTrades(st, done) {
      guard(apiGet(st.ctx, API + '/trades')).then(function (r) {
        if (st.dead) return;
        var list = unwrapList(r, ['trades', 'closed']);
        if (r && Array.isArray(r.closed) && !Array.isArray(r.trades)) list = r.closed;
        st.trades = list.map(normRow).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
        st.tradesLoaded = true;
        st.tradesError = null;
        if (done) done(null);
      }).catch(function (e) {
        // The standard { error, stale: false } envelope lands here via
        // guard(): keep its reason and surface unreachable, rather than
        // mistaking a failed load for an empty journal.
        st.tradesError = e;
        if (done) done(e);
      });
    }
    function renderTrades(st) {
      if (!st.tradesLoaded) {
        loading('Journal trades');
        loadTrades(st, function (e) {
          if (st.dead || st.tab !== 'trades') return;
          if (e) unreachable('GET /journal/trades', e);
          else drawTrades(st);
        });
        return;
      }
      drawTrades(st);
    }
    function drawTrades(st) {
      var rows = st.trades || [];
      var head =
        '<div class="jv-filter">' +
          '<label>SYMBOL <input type="text" data-f="symbol" placeholder="ALL"></label>' +
          '<label>ORIGIN <select class="term-sel" data-f="origin"><option value="">ALL</option><option>IMPORT</option><option>PAPER</option><option>BOT</option></select></label>' +
          '<button type="button" class="mini-btn" data-act="apply">APPLY FILTER</button>' +
          '<span class="jv-filter-note">' + rows.length + ' ROWS · CLICK A ROW TO JOURNAL IT</span>' +
        '</div>';
      if (!rows.length) { setBody(head + emptyState('NO TRADES YET', 'Import a broker CSV in the IMPORT tab — imported, paper and bot trades share this one journal.')); wireFilter(st); return; }
      var html = head + '<table class="tt jv-trades"><thead><tr>' +
        '<th>DATE</th><th>SYMBOL</th><th>SIDE</th><th>QTY</th><th>ENTRY</th><th>EXIT</th><th>NET P&L</th><th>ORIGIN</th><th>SETUP</th><th>TAGS</th><th></th>' +
        '</tr></thead><tbody>';
      rows.forEach(function (r, i) {
        var key = (r.noteId || ('row' + i)) + '|' + i;
        html += '<tr class="jv-trow" data-key="' + esc(key) + '" data-idx="' + i + '">' +
          '<td class="num">' + esc(String(r.date).slice(0, 10)) + '</td>' +
          '<td class="sym">' + esc(r.symbol) + '</td>' +
          '<td class="' + (r.side === 'SELL' || r.side === 'SHORT' ? 'down' : 'up') + '">' + esc(r.side || '—') + '</td>' +
          '<td class="num">' + fmt(r.qty, Number(r.qty) % 1 ? 2 : 0) + '</td>' +
          '<td class="num">' + fmt(r.entry) + '</td>' +
          '<td class="num">' + fmt(r.exit) + '</td>' +
          '<td class="num ' + cls(r.pnl) + '">' + fmtM(r.pnl) + '</td>' +
          '<td>' + originChip(r.origin) + '</td>' +
          '<td>' + (r.setup ? esc(r.setup) : '<span class="dim">—</span>') + '</td>' +
          '<td class="jv-tags">' + (r.tags.length ? esc(r.tags.join(', ')) : '<span class="dim">—</span>') + '</td>' +
          '<td class="jv-chev">' + (st.expandedKey === key ? '▾' : '▸') + '</td></tr>';
        if (st.expandedKey === key) html += '<tr class="jv-note-row"><td colspan="11">' + noteEditor(st, r) + '</td></tr>';
      });
      html += '</tbody></table>';
      setBody(html);
      wireFilter(st);
      Array.prototype.forEach.call(body().querySelectorAll('.jv-trow'), function (tr) {
        tr.addEventListener('click', function () {
          var k = tr.getAttribute('data-key');
          st.expandedKey = st.expandedKey === k ? null : k;
          drawTrades(st);
        });
      });
      var save = body().querySelector('[data-act="save-note"]');
      if (save) save.addEventListener('click', function () { saveNote(st); });
    }
    function wireFilter(st) {
      var b = body().querySelector('[data-act="apply"]');
      if (!b) return;
      b.addEventListener('click', function () {
        var sym = body().querySelector('[data-f="symbol"]').value.trim().toUpperCase();
        var org = body().querySelector('[data-f="origin"]').value;
        var qs = [];
        if (sym) qs.push('symbol=' + encodeURIComponent(sym));
        if (org) qs.push('origin=' + encodeURIComponent(org.toLowerCase()));
        loading('Filtered trades');
        guard(apiGet(st.ctx, API + '/trades' + (qs.length ? '?' + qs.join('&') : ''))).then(function (r) {
          if (st.dead) return;
          var list = unwrapList(r, ['trades', 'closed']);
          st.trades = list.map(normRow).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
          st.tradesLoaded = true; st.expandedKey = null;
          drawTrades(st);
        }).catch(function (e) { if (!st.dead) unreachable('GET /journal/trades', e); });
      });
    }
    function noteEditor(st, r) {
      var existing = '';
      if (r.notes.length) {
        existing = '<div class="jv-notes-prev">' + r.notes.map(function (n) {
          return '<div class="jv-note-prev"><span class="dim">' + esc(String(n.at || '').slice(0, 10)) + '</span> ' + esc(n.text || '') +
            (n.rating != null ? ' <span class="chip neut">★ ' + esc(n.rating) + '</span>' : '') + '</div>';
        }).join('') + '</div>';
      }
      return '<div class="jv-editor">' + existing +
        '<div class="jv-ed-grid">' +
          '<label class="jv-ed-wide">NOTE <textarea data-n="text" rows="2" placeholder="What happened, what you saw, what you felt"></textarea></label>' +
          '<label>SETUP <input type="text" data-n="setup" value="' + esc(r.setup || '') + '" placeholder="e.g. Breakout"></label>' +
          '<label>TAGS <input type="text" data-n="tags" value="' + esc(r.tags.join(', ')) + '" placeholder="comma, separated"></label>' +
          '<label>MISTAKES <input type="text" data-n="mistakes" placeholder="comma, separated"></label>' +
          '<label>RATING <select class="term-sel" data-n="rating"><option value="">—</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>' +
        '</div>' +
        '<div class="jv-ed-actions"><button type="button" class="mini-btn" data-act="save-note">SAVE NOTE</button>' +
        '<span class="jv-ed-status dim">' + (r.noteId ? '' : 'No trade id on this row — note cannot be attached.') + '</span></div>' +
      '</div>';
    }
    function saveNote(st) {
      var ed = body().querySelector('.jv-editor');
      if (!ed) return;
      var rows = st.trades || [];
      var expanded = st.expandedKey || '';
      var row = null;
      rows.forEach(function (r, i) { if (((r.noteId || ('row' + i)) + '|' + i) === expanded) row = r; });
      var status = ed.querySelector('.jv-ed-status');
      if (!row || !row.noteId) { status.textContent = 'No trade id on this row — note cannot be attached.'; status.className = 'jv-ed-status amber'; return; }
      var split = function (v) { return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); };
      var ratingRaw = ed.querySelector('[data-n="rating"]').value;
      var payload = {
        tradeId: row.noteId,
        text: ed.querySelector('[data-n="text"]').value,
        setup: ed.querySelector('[data-n="setup"]').value.trim() || null,
        tags: split(ed.querySelector('[data-n="tags"]').value),
        mistakes: split(ed.querySelector('[data-n="mistakes"]').value),
        rating: ratingRaw === '' ? null : Number(ratingRaw),
      };
      status.textContent = 'SAVING…'; status.className = 'jv-ed-status dim';
      guard(apiPost(st.ctx, API + '/note', payload, false)).then(function () {
        if (st.dead) return;
        if (payload.setup) row.setup = payload.setup;
        if (payload.tags.length) row.tags = payload.tags;
        row.notes.push({ text: payload.text, setup: payload.setup, tags: payload.tags, mistakes: payload.mistakes, rating: payload.rating, at: new Date().toISOString() });
        st.statsLoaded = false; // setups/tags may have moved
        drawTrades(st);
        var ed2 = body().querySelector('.jv-editor .jv-ed-status');
        if (ed2) { ed2.textContent = 'SAVED ✓'; ed2.className = 'jv-ed-status up'; }
      }).catch(function (e) {
        if (st.dead) return;
        status.textContent = 'SAVE FAILED — ' + (e && e.message ? e.message : 'endpoint unreachable'); status.className = 'jv-ed-status amber';
      });
    }

    // ---------------------------------------------------------- stats
    function statsTable(title, rows) {
      if (!rows || !rows.length) return '<div class="jv-stat-block"><div class="jv-stat-title">' + esc(title) + '</div>' + emptyState('NO CLOSED TRADES', 'Stats appear once round trips close.') + '</div>';
      var html = '<div class="jv-stat-block"><div class="jv-stat-title">' + esc(title) + '</div><table class="tt"><thead><tr>' +
        '<th>' + esc(title.replace('BY ', '')) + '</th><th>TRADES</th><th>WIN RATE</th><th>EXPECTANCY</th><th>PROFIT FACTOR</th><th>TOTAL P&L</th></tr></thead><tbody>';
      rows.forEach(function (s) {
        html += '<tr><td class="sym">' + esc(s.key) + '</td>' +
          '<td class="num">' + (s.trades == null ? '—' : s.trades) + '</td>' +
          '<td class="num">' + pctFrac(s.winRate) + '</td>' +
          '<td class="num ' + cls(s.expectancy) + '">' + fmtM(s.expectancy) + '</td>' +
          '<td class="num">' + (s.profitFactor == null ? '—' : fmt(s.profitFactor)) + '</td>' +
          '<td class="num ' + cls(s.totalPnl) + '">' + fmtM(s.totalPnl) + '</td></tr>';
      });
      return html + '</tbody></table></div>';
    }
    function renderStats(st) {
      if (st.statsLoaded) { drawStats(st); return; }
      loading('Journal stats');
      Promise.all(['symbol', 'setup', 'tag'].map(function (by) {
        return guard(apiGet(st.ctx, API + '/stats?by=' + by)).then(function (r) { st.stats[by] = unwrapList(r, ['stats', 'groups', 'rows']); });
      })).then(function () {
        if (st.dead) return;
        st.statsLoaded = true; drawStats(st);
      }).catch(function (e) { if (!st.dead) unreachable('GET /journal/stats', e); });
    }
    function drawStats(st) {
      setBody('<div class="jv-stats">' +
        statsTable('BY SYMBOL', st.stats.symbol) +
        statsTable('BY SETUP', st.stats.setup) +
        statsTable('BY TAG', st.stats.tag) +
        '</div>');
    }

    // ---------------------------------------------------------- patterns
    function renderPatterns(st) {
      setBody(
        '<div class="jv-filter"><label>SETUP <input type="text" data-p="setup" placeholder="e.g. Breakout"></label>' +
        '<button type="button" class="mini-btn" data-act="recall">RECALL PATTERN</button>' +
        '<span class="jv-filter-note">PAST CLOSED TRADES WITH THIS SETUP + THEIR AGGREGATE OUTCOME</span></div>' +
        '<div class="jv-pattern-out">' + (st.pattern ? '' : emptyState('PATTERN RECALL', 'Name a setup — the journal re-finds every past trade that used it.')) + '</div>'
      );
      var input = body().querySelector('[data-p="setup"]');
      var run = function () {
        var setup = input.value.trim();
        var out = body().querySelector('.jv-pattern-out');
        if (!setup) { out.innerHTML = emptyState('NAME A SETUP', 'Pattern recall needs a setup name to search for.'); return; }
        out.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">SEARCHING</div><div class="tp-empty-sub">Recalling “' + esc(setup) + '”…</div></div>';
        guard(apiGet(st.ctx, API + '/patterns?setup=' + encodeURIComponent(setup))).then(function (r) {
          if (st.dead) return;
          var trades = unwrapList(r, ['trades']).map(normRow);
          var sum = (r && r.summary) || {};
          st.pattern = r;
          if (!trades.length) { out.innerHTML = emptyState('NO MATCHES', 'No closed trades carry the setup “' + setup + '”.'); return; }
          out.innerHTML =
            '<div class="jv-pat-summary">' +
              '<span>TRADES <b class="num">' + (sum.trades == null ? trades.length : sum.trades) + '</b></span>' +
              '<span>WIN RATE <b class="num">' + pctFrac(sum.winRate) + '</b></span>' +
              '<span>EXPECTANCY <b class="num ' + cls(sum.expectancy) + '">' + fmtM(sum.expectancy) + '</b></span>' +
              '<span>PROFIT FACTOR <b class="num">' + (sum.profitFactor == null ? '—' : fmt(sum.profitFactor)) + '</b></span>' +
              '<span>TOTAL P&L <b class="num ' + cls(sum.totalPnl) + '">' + fmtM(sum.totalPnl) + '</b></span>' +
            '</div>' +
            trades.map(tradeLine).join('');
        }).catch(function (e) {
          if (st.dead) return;
          out.innerHTML = '<div class="err-note">Pattern recall did not answer' + (e && e.message ? ' — ' + esc(e.message) : '') + '.</div>';
        });
      };
      body().querySelector('[data-act="recall"]').addEventListener('click', run);
      input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') run(); });
      if (input.focus) input.focus();
    }

    // ---------------------------------------------------------- import
    function renderImport(st) {
      setBody(
        '<div class="jv-import">' +
          '<div class="jv-drop" data-drop="1"><div class="tp-empty-title">DROP A BROKER CSV</div>' +
          '<div class="tp-empty-sub">…or click to choose a file, or paste CSV below. Header row required: date, symbol, side, qty, price (fees optional).</div>' +
          '<input type="file" accept=".csv,text/csv,text/plain" data-f="file" hidden></div>' +
          '<textarea class="jv-paste" data-f="paste" rows="7" placeholder="Date,Symbol,Side,Qty,Price,Fees&#10;2026-12-01,AAPL,Buy,50,270.10,1.00"></textarea>' +
          '<div class="jv-imp-actions"><button type="button" class="mini-btn" data-act="import">IMPORT CSV</button><span class="jv-ed-status dim" data-f="status"></span></div>' +
          '<div class="jv-imp-out"></div>' +
        '</div>'
      );
      var drop = body().querySelector('[data-drop]');
      var fileIn = body().querySelector('[data-f="file"]');
      var paste = body().querySelector('[data-f="paste"]');
      var status = body().querySelector('[data-f="status"]');
      drop.addEventListener('click', function () { fileIn.click(); });
      fileIn.addEventListener('change', function () {
        var f = fileIn.files && fileIn.files[0];
        if (!f) return;
        f.text().then(function (t) { paste.value = t; status.textContent = 'LOADED ' + f.name + ' — review, then IMPORT CSV.'; });
      });
      ['dragover', 'dragenter'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
      drop.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) f.text().then(function (t) { paste.value = t; status.textContent = 'LOADED ' + f.name + ' — review, then IMPORT CSV.'; });
      });
      body().querySelector('[data-act="import"]').addEventListener('click', function () {
        var text = paste.value;
        var out = body().querySelector('.jv-imp-out');
        if (!text.trim()) { status.textContent = 'NOTHING TO IMPORT — paste or drop a CSV first.'; status.className = 'jv-ed-status amber'; return; }
        status.textContent = 'IMPORTING…'; status.className = 'jv-ed-status dim';
        guard(apiPost(st.ctx, API + '/import', text, true)).then(function (r) {
          if (st.dead) return;
          var added = Array.isArray(r && r.added) ? r.added.length : (Array.isArray(r && r.trades) ? r.trades.length : (r && typeof r.added === 'number' ? r.added : 0));
          var rejected = (r && Array.isArray(r.rejected)) ? r.rejected : [];
          st.calLoaded = false; st.tradesLoaded = false; st.statsLoaded = false; st.trades = null; st.cal = null;
          var html = '<div class="jv-imp-summary">IMPORTED <b class="num up">' + added + '</b> TRADES · REJECTED <b class="num ' + (rejected.length ? 'amber' : '') + '">' + rejected.length + '</b> ROWS</div>';
          if (rejected.length) {
            html += '<table class="tt jv-rejected"><thead><tr><th>ROW</th><th>REASON</th><th>RAW</th></tr></thead><tbody>' +
              rejected.map(function (rj) {
                return '<tr><td class="num">' + esc(rj.row) + '</td><td class="jv-rej-reason">' + esc(rj.reason) + '</td><td class="jv-rej-raw" title="' + esc(rj.raw) + '">' + esc(String(rj.raw || '').slice(0, 90)) + '</td></tr>';
              }).join('') + '</tbody></table>';
          }
          out.innerHTML = html;
          status.textContent = 'DONE — calendar, trades and stats will reload fresh.'; status.className = 'jv-ed-status up';
        }).catch(function (e) {
          if (st.dead) return;
          status.textContent = 'IMPORT FAILED — ' + (e && e.message ? e.message : 'endpoint unreachable'); status.className = 'jv-ed-status amber';
        });
      });
    }
  }

  function unmount() {
    if (!current) return;
    current.dead = true;
    if (current.el) current.el.innerHTML = '';
    current = null;
  }

  window.TERM_VIEWS.journal = { id: 'journal', label: 'JOURNAL', mount: mount, unmount: unmount };
})();
