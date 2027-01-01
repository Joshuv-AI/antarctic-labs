// ZERO LOCK-IN EXPORT — client component (Finance Terminal finalize
// package 1, item 5, LOCKED by the operator 2026-12-29).
//
// ONE export affordance everywhere: a small "EXPORT ▾" menu offering
// CSV / JSON (ICS where the surface is calendar events), with the
// <surface>-<YYYYMMDD-HHmm>.<ext> filename convention shared with the
// server endpoints (src/routes-export.js).
//
// Two kinds of surfaces:
//   - serverMenu: user data lives server-side -> the menu downloads
//     from /api/terminal/export/* (full fidelity).
//   - rowsMenu / tableMenu: the data on screen IS the data (live
//     quotes, compare table, macro/earnings tables) -> serialized
//     client-side from what the user is looking at.
// Auto-mount below attaches menus to the existing views' headers —
// this file is the ONLY client wiring for the feature; the views
// themselves are untouched. A header that re-renders gets its menu
// re-attached by the poll. Plus: EXPORT ALL in the top bar -> the bulk
// bundle endpoint.
(function () {
  'use strict';
  if (window.TermExport) return;

  var CSS = [
    '.tx-wrap{position:relative;display:inline-block;margin-left:10px;vertical-align:middle}',
    '.tx-btn{background:#1c2230;color:#d1d4dc;border:1px solid #2a2e39;font:600 10.5px/1 "Space Grotesk",system-ui,sans-serif;letter-spacing:.08em;padding:5px 8px;cursor:pointer;border-radius:3px}',
    '.tx-btn:hover{border-color:#26a69a;color:#26a69a}',
    '.tx-menu{position:absolute;right:0;top:calc(100% + 4px);z-index:400;background:#1c2230;border:1px solid #2a2e39;border-radius:3px;min-width:150px;box-shadow:0 8px 24px rgba(0,0,0,.5);padding:4px 0}',
    '.tx-menu[hidden]{display:none}',
    '.tx-item{display:block;width:100%;text-align:left;background:none;border:0;color:#d1d4dc;font:500 11px/1.5 "Space Grotesk",system-ui,sans-serif;padding:5px 12px;cursor:pointer}',
    '.tx-item:hover{background:#262c3d;color:#fff}',
    '.tx-item .tx-ext{color:#26a69a;font-weight:700}',
    '.tx-all{margin-right:10px}',
    '.tx-err{color:#ef5350;font:500 10.5px/1.4 "Space Grotesk",system-ui,sans-serif;padding:5px 12px;max-width:220px}'
  ].join('\n');
  var style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d) {
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }
  function filenameFor(surface, ext) { return surface + '-' + stamp(new Date()) + '.' + ext; }

  function saveBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function csvCell(v) {
    if (v == null) return '';
    var s;
    if (typeof v === 'number' || typeof v === 'boolean') s = String(v);
    else if (Array.isArray(v)) s = v.every(function (x) { return x == null || typeof x !== 'object'; }) ? v.join(';') : JSON.stringify(v);
    else if (typeof v === 'object') s = JSON.stringify(v);
    else s = String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows, columns) {
    var cols = columns && columns.length ? columns : [];
    if (!cols.length) {
      var seen = {};
      rows.forEach(function (r) { Object.keys(r || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; cols.push(k); } }); });
    }
    var lines = [cols.map(csvCell).join(',')];
    rows.forEach(function (r) { lines.push(cols.map(function (c) { return csvCell(r ? r[c] : null); }).join(',')); });
    return lines.join('\r\n') + '\r\n';
  }

  function serverDownload(url, fallbackSurface, fallbackExt) {
    return fetch(url, { headers: { Accept: '*/*' } }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || ('HTTP ' + r.status)); });
      var cd = r.headers.get('Content-Disposition') || '';
      var m = cd.match(/filename="([^"]+)"/);
      return r.blob().then(function (b) { saveBlob(b, m ? m[1] : filenameFor(fallbackSurface, fallbackExt)); });
    });
  }

  // spec: { label?, formats: ['csv','json',...], onPick(format, fail) }
  function makeMenu(spec) {
    var wrap = document.createElement('span');
    wrap.className = 'tx-wrap';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tx-btn';
    btn.textContent = (spec.label || 'EXPORT') + ' ▾';
    var menu = document.createElement('div');
    menu.className = 'tx-menu';
    menu.hidden = true;
    (spec.formats || ['csv', 'json']).forEach(function (f) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'tx-item';
      item.innerHTML = 'Download <span class="tx-ext">' + f.toUpperCase() + '</span>';
      item.addEventListener('click', function () {
        menu.hidden = true;
        Promise.resolve()
          .then(function () { return spec.onPick(f); })
          .catch(function (e) {
            var err = document.createElement('div');
            err.className = 'tx-err';
            err.textContent = 'Export failed: ' + (e && e.message ? e.message : e);
            menu.appendChild(err);
            menu.hidden = false;
            setTimeout(function () { err.remove(); }, 5000);
          });
      });
      menu.appendChild(item);
    });
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      document.querySelectorAll('.tx-menu').forEach(function (m) { if (m !== menu) m.hidden = true; });
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('click', function () { menu.hidden = true; });
    wrap.appendChild(btn);
    wrap.appendChild(menu);
    return wrap;
  }

  function serverMenu(opts) {
    return makeMenu({
      label: opts.label,
      formats: opts.formats || ['csv', 'json'],
      onPick: function (f) {
        var url = opts.url + (opts.url.indexOf('?') >= 0 ? '&' : '?') + 'format=' + f;
        return serverDownload(url, opts.surface, f);
      },
    });
  }

  // provider() -> { rows, columns? } or { json } (custom JSON payload)
  function rowsMenu(opts) {
    return makeMenu({
      label: opts.label,
      formats: opts.formats || ['csv', 'json'],
      onPick: function (f) {
        var data = opts.provider();
        if (!data || (!data.rows && !data.json)) throw new Error('nothing to export yet');
        if (f === 'json') {
          var payload = data.json != null ? data.json : { surface: opts.surface, count: data.rows.length, rows: data.rows };
          saveBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), filenameFor(opts.surface, 'json'));
        } else if (f === 'csv') {
          saveBlob(new Blob([toCsv(data.rows || [], data.columns)], { type: 'text/csv' }), filenameFor(opts.surface, 'csv'));
        } else {
          throw new Error('unsupported format ' + f);
        }
      },
    });
  }

  function scrapeTable(table) {
    var columns = [];
    table.querySelectorAll('thead th').forEach(function (th) { columns.push(th.textContent.trim()); });
    var rows = [];
    table.querySelectorAll('tbody tr').forEach(function (tr) {
      var row = {};
      var cells = tr.querySelectorAll('td');
      cells.forEach(function (td, i) { row[columns[i] || 'col' + (i + 1)] = td.textContent.trim(); });
      if (cells.length) rows.push(row);
    });
    return { rows: rows, columns: columns };
  }

  function tableMenu(opts) {
    return rowsMenu({
      label: opts.label,
      surface: opts.surface,
      formats: opts.formats,
      provider: function () {
        var t = typeof opts.table === 'function' ? opts.table() : opts.table;
        if (!t) throw new Error('table not rendered yet');
        return scrapeTable(t);
      },
    });
  }

  window.TermExport = { makeMenu: makeMenu, serverMenu: serverMenu, rowsMenu: rowsMenu, tableMenu: tableMenu, filenameFor: filenameFor };

  // ------------------------------------------------------------ auto-mount
  function headByText(text) {
    var found = null;
    document.querySelectorAll('.tp-head, .cal-corp-head, .cal-head').forEach(function (h) {
      if (found) return;
      var first = h.querySelector('span');
      if (first && first.textContent.trim() === text) found = h;
    });
    return found;
  }
  function attach(head, menuEl, key) {
    if (!head || head.querySelector('.tx-wrap')) return;
    head.appendChild(menuEl);
    if (key) head.dataset.txMounted = key;
  }
  function panelTable(head) {
    // The table belonging to the panel this header titles: search the
    // header's panel container, then one level up.
    var scope = head.parentElement;
    var t = scope && scope.querySelector('table');
    if (!t && scope && scope.parentElement) t = scope.parentElement.querySelector('table');
    return t;
  }

  function mountAll() {
    // EXPORT ALL — top bar, next to the feed state.
    var topRight = document.querySelector('.term-top-right');
    if (topRight && !topRight.querySelector('.tx-all-btn')) {
      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'tx-btn tx-all tx-all-btn';
      all.textContent = 'EXPORT ALL ⭳';
      all.title = 'Download every user-data store the terminal owns — one JSON bundle';
      all.addEventListener('click', function () {
        serverDownload('/api/terminal/export/all', 'terminal-everything', 'json').catch(function () {});
      });
      topRight.insertBefore(all, topRight.firstChild);
    }

    // MARKETS — watchlist (client-side: symbols + the quotes on screen).
    var wlHead = document.querySelector('#watchlist .tp-head');
    if (wlHead && !wlHead.querySelector('.tx-wrap')) {
      attach(wlHead, rowsMenu({
        surface: 'watchlist',
        provider: function () {
          var rows = [];
          document.querySelectorAll('#wl-body .wl-row').forEach(function (r) {
            var cells = [];
            r.querySelectorAll('span').forEach(function (s) { cells.push(s.textContent.trim()); });
            rows.push({ symbol: r.getAttribute('data-sym') || cells[0] || '', last: cells[1] || '', chgPct: cells[2] || '' });
          });
          return { rows: rows, columns: ['symbol', 'last', 'chgPct'] };
        },
      }));
    }
    // MARKETS — portfolio table (rendered <table> in #port-body).
    var portBody = document.getElementById('port-body');
    if (portBody) {
      var portPanel = portBody.closest('.tpanel');
      var portHead = portPanel && portPanel.querySelector('.tp-head');
      if (portHead && !portHead.querySelector('.tx-wrap')) {
        attach(portHead, tableMenu({ surface: 'portfolio', table: function () { return portBody.querySelector('table'); } }));
      }
    }

    // STRATEGY — library + run history (server) + compare (on-screen table).
    attach(headByText('STRATEGY LIBRARY'), serverMenu({ surface: 'strategies', url: '/api/terminal/export/strategies' }));
    attach(headByText('RUN HISTORY'), serverMenu({ surface: 'backtest-runs', url: '/api/terminal/export/runs' }));
    var cmpHead = headByText('COMPARE');
    if (cmpHead && !cmpHead.querySelector('.tx-wrap')) {
      attach(cmpHead, tableMenu({ surface: 'runs-compare', table: function () { return panelTable(cmpHead); } }));
    }
    var depHead = headByText('DEPLOYMENTS — PAPER LAB');
    if (depHead && !depHead.querySelector('.tx-wrap')) {
      attach(depHead, serverMenu({ surface: 'deployments', url: '/api/terminal/export/deployments' }));
    }

    // BOTS — accounts (server: every paper account) + on-screen tables.
    var accHead = headByText('PAPER LAB — ACCOUNTS');
    if (accHead && !accHead.querySelector('.tx-wrap')) {
      attach(accHead, serverMenu({ surface: 'paper-accounts', url: '/api/terminal/export/paper' }));
    }
    ['POSITIONS', 'ORDERS — OPEN + PENDING', 'ANALYTICS'].forEach(function (title) {
      var hd = headByText(title);
      if (hd && !hd.querySelector('.tx-wrap')) {
        attach(hd, tableMenu({
          surface: 'paper-' + title.toLowerCase().replace(/[^a-z]+/g, '-'),
          table: function () { return panelTable(hd); },
        }));
      }
    });

    // JOURNAL — the one journal of record (server).
    var jNote = document.querySelector('.jv-tabs-note');
    if (jNote && jNote.parentElement && !jNote.parentElement.querySelector('.tx-wrap')) {
      attach(jNote.parentElement, serverMenu({ surface: 'journal', url: '/api/terminal/export/journal' }));
    }

    // CALENDAR — macro table (on screen) + user events (server, ICS too)
    // + earnings table (on screen).
    var calHead = document.querySelector('.cal-head');
    if (calHead && !calHead.querySelector('.tx-wrap')) {
      attach(calHead, tableMenu({
        surface: 'macro-calendar',
        table: function () {
          var root = calHead.closest('[id]') || document;
          return root.querySelector('table');
        },
      }));
    }
    var impHead = headByText('IMPORT YOUR EVENTS');
    if (impHead && !impHead.querySelector('.tx-wrap')) {
      attach(impHead, serverMenu({
        surface: 'calendar-events',
        url: '/api/terminal/export/calendar-events',
        formats: ['csv', 'json', 'ics'],
        label: 'EXPORT YOUR EVENTS',
      }));
    }
    // SMART MONEY (Lane B panel, landed in parallel) — reference tables
    // rendered client-side; export merges every table in the panel.
    document.querySelectorAll('.tp-head').forEach(function (h) {
      var first = h.querySelector('span');
      if (first && first.textContent.trim().indexOf('SMART MONEY') === 0 && !h.querySelector('.tx-wrap')) {
        attach(h, rowsMenu({
          surface: 'smart-money',
          provider: function () {
            var scope = h.parentElement;
            var tables = scope ? scope.querySelectorAll('table') : [];
            var rows = [];
            tables.forEach(function (t, ti) {
              var part = scrapeTable(t);
              part.rows.forEach(function (r) { r._table = ti + 1; rows.push(r); });
            });
            if (!rows.length) throw new Error('no smart money rows loaded yet');
            return { rows: rows };
          },
        }));
      }
      if (first && first.textContent.trim().indexOf('ALERTS') === 0 && !h.querySelector('.tx-wrap')) {
        // ALERTS panel (Lane E) — history is server-side; server export.
        attach(h, serverMenu({ surface: 'alerts', url: '/api/terminal/export/alerts' }));
      }
    });

    document.querySelectorAll('.cal-corp-head').forEach(function (h) {
      var first = h.querySelector('span');
      if (first && first.textContent.trim() === 'EARNINGS' && !h.querySelector('.tx-wrap')) {
        attach(h, tableMenu({ surface: 'earnings', table: function () { return panelTable(h); } }));
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();
  setInterval(mountAll, 1000);
})();
