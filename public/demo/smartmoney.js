/* SMART MONEY panel (Lane B, 2026-12-29 — finalize package 1 item 2).
   Insider buying (EDGAR Form 4) · congressional trade disclosures ·
   13F institutional holdings, in one desk-row panel that follows the
   terminal's selected symbol. Mounts ITSELF into #term-desk so no
   other lane's files change; styles live in smartmoney.css.

   Data: /api/terminal/smartmoney/* (src/terminal/smart-money.js).
   HONESTY RULES, enforced here as well as server-side:
   - every section names its source and its lag, in text, always;
   - congressional amounts render as the statutory RANGE, never a
     synthesized point value;
   - 13F rows always carry period + filed date + lag days;
   - an unreachable feed renders an explicit unavailable note in its
     own column — never borrowed or invented rows;
   - a stale (last-good) payload is labeled STALE with its age.
   Every table exports CSV + JSON from the rows actually on screen. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function commas(n) {
    if (n == null || !isFinite(n)) return '—';
    return Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    var v = Number(n);
    if (Math.abs(v) >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (Math.abs(v) >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (Math.abs(v) >= 1e3) return '$' + commas(v);
    return '$' + v.toFixed(2);
  }
  function api(path) {
    if (window.TERM_CTX && typeof window.TERM_CTX.api === 'function') return window.TERM_CTX.api(path);
    return fetch(path, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); });
  }
  function currentSymbol() {
    if (window.TERM_CTX && typeof window.TERM_CTX.symbol === 'function') {
      try { return window.TERM_CTX.symbol(); } catch (e) { /* fall through */ }
    }
    var el = $('chart-sym');
    var t = el ? String(el.textContent || '') : '';
    var sym = t.split('—')[0].trim().split(/\s+/)[0];
    return sym && sym !== 'NO' ? sym.toUpperCase() : 'AAPL';
  }

  // ------------------------------------------------------------ export
  function csvCell(v) {
    v = v == null ? '' : String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCsv(cols, rows) {
    var lines = [cols.map(function (c) { return csvCell(c.label); }).join(',')];
    rows.forEach(function (r) {
      lines.push(cols.map(function (c) { return csvCell(r[c.k]); }).join(','));
    });
    return lines.join('\n');
  }
  function download(name, text, mime) {
    var b = new Blob([text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportBtns(kind) {
    return '<span class="sm-export">EXPORT ' +
      '<button type="button" class="mini-btn" data-exp="' + kind + ':csv">CSV</button>' +
      '<button type="button" class="mini-btn" data-exp="' + kind + ':json">JSON</button></span>';
  }

  // ------------------------------------------------------------ state
  var state = {
    symbol: null,
    insiders: null, congress: null, congressRecent: null,
    heldby: null, filers: null, filerDetail: null, filerKey: null,
  };

  var INS_COLS = [
    { k: 'date', label: 'Date' }, { k: 'filer', label: 'Insider' }, { k: 'role', label: 'Role' },
    { k: 'type', label: 'Type' }, { k: 'shares', label: 'Shares' }, { k: 'price', label: 'Price' },
    { k: 'value', label: 'Value' }, { k: 'accession', label: 'Accession' }, { k: 'url', label: 'Filing URL' },
  ];
  var CONG_COLS = [
    { k: 'member', label: 'Member' }, { k: 'chamber', label: 'Chamber' }, { k: 'party', label: 'Party' },
    { k: 'state', label: 'State' }, { k: 'transactionDate', label: 'Transacted' },
    { k: 'filedDate', label: 'Disclosed' }, { k: 'lagDays', label: 'Lag (days)' }, { k: 'late', label: 'Late' },
    { k: 'ticker', label: 'Ticker' }, { k: 'type', label: 'Type' }, { k: 'typeRaw', label: 'Type (as filed)' },
    { k: 'amountRange', label: 'Amount range (statutory)' }, { k: 'amountMin', label: 'Range min USD' },
    { k: 'amountMax', label: 'Range max USD' }, { k: 'filingUrl', label: 'Official filing URL' },
  ];
  var HELD_COLS = [
    { k: 'filer', label: 'Filer' }, { k: 'period', label: 'Period end' }, { k: 'filedAt', label: 'Filed' },
    { k: 'lagDays', label: 'Lag (days)' }, { k: 'cusip', label: 'CUSIP' }, { k: 'issuer', label: 'Issuer (as filed)' },
    { k: 'shares', label: 'Shares' }, { k: 'value', label: 'Value USD' }, { k: 'pctOfPortfolio', label: '% of filer book' },
  ];
  var POS_COLS = [
    { k: 'issuer', label: 'Issuer' }, { k: 'titleOfClass', label: 'Class' }, { k: 'cusip', label: 'CUSIP' },
    { k: 'shares', label: 'Shares' }, { k: 'value', label: 'Value USD' }, { k: 'pctOfPortfolio', label: '% of book' },
  ];

  function staleNote(r) {
    if (!r || !r.stale) return '';
    var age = r.staleAgeMs != null ? Math.max(1, Math.round(r.staleAgeMs / 60000)) + ' MIN OLD' : 'AGE UNKNOWN';
    return '<div class="sm-stale">STALE — LAST GOOD COPY (' + age + '); UPSTREAM UNREACHABLE RIGHT NOW</div>';
  }
  function errNote(what, r) {
    var msg = (r && r.error) ? String(r.error) : 'upstream unreachable';
    return '<div class="err-note">' + esc(what) + ' unavailable: ' + esc(msg) +
      '.<br><span class="dim">This feed is shown only when it answers — rows are never invented.</span></div>';
  }
  function loading(what) { return '<div class="err-note" style="color:var(--tdim)">Loading ' + esc(what) + '…</div>'; }

  // ---------------------------------------------------------- insiders
  function renderInsiders() {
    var box = $('sm-insiders-body');
    if (!box) return;
    var r = state.insiders;
    if (!r) { box.innerHTML = loading('insider filings'); return; }
    if (r.error) { box.innerHTML = errNote('EDGAR Form 4', r); return; }
    var s = r.summary || {};
    var h = staleNote(r);
    h += '<div class="sm-summary">' +
      '<span class="up">' + (s.buys || 0) + ' BUYS · ' + commas(s.buyShares) + ' SH</span>' +
      '<span class="down">' + (s.sells || 0) + ' SELLS · ' + commas(s.sellShares) + ' SH</span>' +
      '<span>NET ' + commas(s.netShares) + ' SH' + (s.netValue != null ? ' · ' + money(s.netValue) : '') + '</span>' +
      '<span class="dim">' + (s.distinctBuyers || 0) + ' BUYERS / ' + (s.distinctSellers || 0) + ' SELLERS · ' + esc(r.days) + 'D WINDOW</span></div>';
    (r.clusters || []).forEach(function (c) {
      h += '<div class="sm-cluster ' + (c.direction === 'buy' ? 'up' : 'down') + '">' +
        (c.direction === 'buy' ? 'UNUSUAL INSIDER BUYING CLUSTER' : 'INSIDER SELLING CLUSTER') +
        ' — ' + c.insiderCount + ' insiders ' + (c.direction === 'buy' ? 'bought' : 'sold') +
        ' within ' + esc(c.from) + ' → ' + esc(c.to) +
        ' (' + c.transactionCount + ' filings, ' + commas(c.totalShares) + ' sh' +
        (c.totalValue != null ? ', ' + money(c.totalValue) : '') + '): ' +
        esc(c.insiders.join(', ')) + '</div>';
    });
    var rows = r.transactions || [];
    if (!rows.length) {
      h += '<div class="err-note">No Form 4 transactions for ' + esc(r.symbol) + ' in the last ' + esc(r.days) + ' days.</div>';
    } else {
      h += '<table class="tt"><thead><tr><th style="text-align:left">DATE</th><th style="text-align:left">INSIDER</th><th style="text-align:left">TYPE</th><th>SHARES</th><th>PRICE</th><th>VALUE</th></tr></thead><tbody>';
      rows.slice(0, 25).forEach(function (t) {
        h += '<tr><td style="text-align:left">' + esc(t.date) + '</td><td style="text-align:left">' +
          esc(t.filer || '—') + (t.role ? '<div class="dim" style="font-size:9px">' + esc(t.role) + '</div>' : '') +
          '</td><td style="text-align:left" class="' + (t.type === 'buy' ? 'up' : t.type === 'sell' ? 'down' : 'dim') + '">' +
          esc(String(t.type || '').toUpperCase()) + '</td><td>' + commas(t.shares) + '</td><td>' +
          (t.price != null ? money(t.price) : '—') + '</td><td>' + (t.value != null ? money(t.value) : '—') + '</td></tr>';
      });
      h += '</tbody></table>';
      if (rows.length > 25) h += '<div class="dim" style="font-size:10px">SHOWING 25 OF ' + rows.length + ' — EXPORT CARRIES ALL ROWS</div>';
    }
    h += '<div class="sm-src">SOURCE: ' + esc(r.source.name) + ' · ' + esc(r.source.lagNote) + '</div>';
    box.innerHTML = h;
  }

  // ---------------------------------------------------------- congress
  function congTable(rows, cap) {
    var h = '<table class="tt"><thead><tr><th style="text-align:left">MEMBER</th><th style="text-align:left">TRADED</th><th style="text-align:left">DISCLOSED</th><th style="text-align:left">TYPE</th><th style="text-align:left">AMOUNT (RANGE)</th></tr></thead><tbody>';
    rows.slice(0, cap).forEach(function (t) {
      h += '<tr><td style="text-align:left">' + esc(t.member) +
        '<div class="dim" style="font-size:9px">' + esc((t.chamber || '').toUpperCase()) +
        (t.party ? ' · ' + esc(t.party) : '') + (t.state ? '-' + esc(t.state) : '') + '</div></td>' +
        '<td style="text-align:left">' + esc(t.transactionDate) + '</td>' +
        '<td style="text-align:left">' + esc(t.filedDate) +
        '<div class="dim" style="font-size:9px">' + esc(t.lagDays) + 'D LAG' + (t.late ? ' · <span class="sm-late">LATE</span>' : '') + '</div></td>' +
        '<td style="text-align:left" class="' + (t.type === 'buy' ? 'up' : t.type === 'sell' ? 'down' : 'dim') + '">' +
        esc(String(t.typeRaw || t.type || '').toUpperCase()) + '</td>' +
        '<td style="text-align:left">' + esc(t.amountRange || '—') + '</td></tr>';
    });
    return h + '</tbody></table>';
  }
  function renderCongress() {
    var box = $('sm-congress-body');
    if (!box) return;
    var r = state.congress;
    if (!r) { box.innerHTML = loading('congressional disclosures'); return; }
    if (r.error) { box.innerHTML = errNote('Congressional disclosures', r); return; }
    var h = staleNote(r);
    var rows = r.trades || [];
    if (rows.length) {
      h += congTable(rows, 15);
      if (rows.length > 15) h += '<div class="dim" style="font-size:10px">SHOWING 15 OF ' + rows.length + ' — EXPORT CARRIES ALL ROWS</div>';
    } else {
      h += '<div class="err-note">No disclosed congressional trades in ' + esc(state.symbol) +
        ' in the current dataset (filings ' + esc(r.coverage.filingFrom) + ' → ' + esc(r.coverage.filingTo) + ').</div>';
      var rec = state.congressRecent;
      if (rec && !rec.error && (rec.trades || []).length) {
        h += '<div class="sm-sub">LATEST ACROSS CONGRESS</div>' + congTable(rec.trades, 6);
      } else if (!rec) {
        h += '<div class="dim" style="font-size:10px">Loading the latest across Congress…</div>';
      }
    }
    h += '<div class="sm-src">SOURCE: ' + esc(r.source.name) + ' · ' + esc(r.source.provenance) + ' ' + esc(r.source.lagNote) +
      ' DATASET: ' + commas(r.coverage.rows) + ' ROWS, FILINGS TO ' + esc(r.coverage.filingTo) + '.</div>';
    box.innerHTML = h;
  }

  // --------------------------------------------------------------- 13F
  function render13f() {
    var box = $('sm-13f-body');
    if (!box) return;
    var hb = state.heldby;
    var h = '';
    if (!hb) h += loading('13F holdings');
    else if (hb.error) h += errNote('EDGAR 13F', hb);
    else {
      h += staleNote(hb);
      var rows = hb.heldBy || [];
      if (rows.length) {
        h += '<table class="tt"><thead><tr><th style="text-align:left">HELD BY</th><th style="text-align:left">PERIOD</th><th>SHARES</th><th>VALUE</th><th>% BOOK</th></tr></thead><tbody>';
        rows.forEach(function (p) {
          h += '<tr><td style="text-align:left">' + esc(p.filer) +
            '<div class="dim" style="font-size:9px">CUSIP ' + esc(p.cusip) + ' · FILED ' + esc(p.filedAt) + ' (' + esc(p.lagDays) + 'D LAG)</div></td>' +
            '<td style="text-align:left">' + esc(p.periodLabel || p.period) + '</td><td>' + commas(p.shares) + '</td><td>' +
            money(p.value) + '</td><td>' + (p.pctOfPortfolio != null ? p.pctOfPortfolio + '%' : '—') + '</td></tr>';
        });
        h += '</tbody></table>';
      } else {
        h += '<div class="err-note">No loaded tracked filer holds ' + esc(state.symbol) + ' under its EDGAR issuer name (' + esc(hb.matchedName || '—') + ').</div>';
      }
      if (hb.note) h += '<div class="dim" style="font-size:10px;line-height:1.5">' + esc(hb.note) + '</div>';
    }
    // roster
    var fr = state.filers;
    h += '<div class="sm-sub">TRACKED FILERS — LATEST 13F</div>';
    if (!fr) h += loading('filer roster');
    else if (fr.error) h += errNote('Filer roster', fr);
    else {
      h += '<table class="tt"><thead><tr><th style="text-align:left">FILER</th><th style="text-align:left">PERIOD</th><th style="text-align:left">FILED</th><th>POS</th><th>BOOK</th><th></th></tr></thead><tbody>';
      (fr.filers || []).forEach(function (f) {
        h += '<tr><td style="text-align:left">' + esc(f.name) + '</td>' +
          (f.loaded
            ? '<td style="text-align:left">' + esc(f.periodLabel || f.period) + '</td><td style="text-align:left">' + esc(f.filedAt) + ' (' + esc(f.lagDays) + 'D)</td><td>' + commas(f.positions) + '</td><td>' + money(f.totalValue) + '</td>'
            : '<td style="text-align:left" colspan="4" class="dim">NOT LOADED — OPEN TO FETCH</td>') +
          '<td><button type="button" class="mini-btn" data-filer="' + esc(f.key) + '">BOOK</button></td></tr>';
      });
      h += '</tbody></table>';
      if (fr.note) h += '<div class="dim" style="font-size:10px;line-height:1.5">' + esc(fr.note) + '</div>';
    }
    // filer detail (top holdings of one opened book)
    var fd = state.filerDetail;
    if (state.filerKey) {
      h += '<div class="sm-sub">BOOK — ' + esc(state.filerKey.toUpperCase()) + '</div>';
      if (!fd) h += loading('filer book');
      else if (fd.error) h += errNote('13F book', fd);
      else {
        h += staleNote(fd);
        h += '<div class="sm-summary"><span>' + esc(fd.periodLabel) + '</span><span class="dim">FILED ' + esc(fd.filedAt) +
          ' · ' + esc(fd.lagDays) + 'D AFTER PERIOD END</span><span>BOOK ' + money(fd.totalValue) + '</span>' +
          '<span class="dim">' + commas(fd.positionCount) + ' POSITIONS · TOP 12 BELOW</span>' + exportBtns('positions') + '</div>';
        h += '<table class="tt"><thead><tr><th style="text-align:left">ISSUER</th><th style="text-align:left">CUSIP</th><th>SHARES</th><th>VALUE</th><th>% BOOK</th></tr></thead><tbody>';
        (fd.positions || []).slice(0, 12).forEach(function (p) {
          h += '<tr><td style="text-align:left">' + esc(p.issuer) + '</td><td style="text-align:left">' + esc(p.cusip) +
            '</td><td>' + commas(p.shares) + '</td><td>' + money(p.value) + '</td><td>' +
            (p.pctOfPortfolio != null ? p.pctOfPortfolio + '%' : '—') + '</td></tr>';
        });
        h += '</tbody></table>';
        h += '<div class="sm-src">SOURCE: ' + esc(fd.source.name) + ' · ' + esc(fd.source.lagNote) + '</div>';
      }
    }
    box.innerHTML = h;
    wireFilerButtons(box);
  }
  function wireFilerButtons(box) {
    box.querySelectorAll('[data-filer]').forEach(function (b) {
      b.addEventListener('click', function () { openFiler(b.getAttribute('data-filer')); });
    });
  }
  function openFiler(key) {
    state.filerKey = key;
    state.filerDetail = null;
    render13f();
    api('/api/terminal/smartmoney/filer?filer=' + encodeURIComponent(key)).then(function (r) {
      if (state.filerKey !== key) return;
      state.filerDetail = r;
      render13f();
      loadFilers();
    }).catch(function () {
      if (state.filerKey !== key) return;
      state.filerDetail = { error: 'request failed' };
      render13f();
    });
  }

  // ------------------------------------------------------------- loads
  function loadInsiders() {
    var sym = state.symbol;
    api('/api/terminal/smartmoney/insiders?symbol=' + encodeURIComponent(sym) + '&days=90').then(function (r) {
      if (state.symbol !== sym) return;
      state.insiders = r; renderInsiders();
    }).catch(function () { if (state.symbol === sym) { state.insiders = { error: 'request failed' }; renderInsiders(); } });
  }
  function loadCongress() {
    var sym = state.symbol;
    api('/api/terminal/smartmoney/congress?symbol=' + encodeURIComponent(sym) + '&limit=50').then(function (r) {
      if (state.symbol !== sym) return;
      state.congress = r; renderCongress();
      if (!r.error && !(r.trades || []).length && !state.congressRecent) {
        api('/api/terminal/smartmoney/congress?limit=8').then(function (rec) {
          if (state.symbol !== sym) return;
          state.congressRecent = rec; renderCongress();
        }).catch(function () { /* the fallback list is a nicety */ });
      }
    }).catch(function () { if (state.symbol === sym) { state.congress = { error: 'request failed' }; renderCongress(); } });
  }
  function loadHeldBy() {
    var sym = state.symbol;
    api('/api/terminal/smartmoney/heldby?symbol=' + encodeURIComponent(sym)).then(function (r) {
      if (state.symbol !== sym) return;
      state.heldby = r; render13f();
    }).catch(function () { if (state.symbol === sym) { state.heldby = { error: 'request failed' }; render13f(); } });
  }
  function loadFilers() {
    api('/api/terminal/smartmoney/filers').then(function (r) {
      state.filers = r; render13f();
    }).catch(function () { /* roster retries on next refresh */ });
  }
  function loadAll() {
    state.insiders = null; state.congress = null; state.congressRecent = null; state.heldby = null;
    var lbl = $('sm-sym-label');
    if (lbl) lbl.textContent = '— ' + state.symbol;
    renderInsiders(); renderCongress(); render13f();
    loadInsiders(); loadCongress(); loadHeldBy(); loadFilers();
  }

  // ------------------------------------------------------------ export
  function doExport(kind, fmt) {
    var stamp = new Date().toISOString().slice(0, 10);
    var sym = state.symbol || 'ALL';
    var cols = null, rows = null, base = null;
    if (kind === 'insiders' && state.insiders && !state.insiders.error) {
      cols = INS_COLS; rows = state.insiders.transactions || []; base = 'smartmoney-insiders-' + sym;
    } else if (kind === 'congress' && state.congress && !state.congress.error) {
      cols = CONG_COLS; rows = state.congress.trades || []; base = 'smartmoney-congress-' + sym;
    } else if (kind === 'heldby' && state.heldby && !state.heldby.error) {
      cols = HELD_COLS; rows = state.heldby.heldBy || []; base = 'smartmoney-heldby-' + sym;
    } else if (kind === 'positions' && state.filerDetail && !state.filerDetail.error) {
      cols = POS_COLS; rows = state.filerDetail.positions || []; base = 'smartmoney-13f-' + state.filerKey;
    }
    if (!rows) return;
    if (fmt === 'csv') download(base + '-' + stamp + '.csv', toCsv(cols, rows), 'text/csv');
    else download(base + '-' + stamp + '.json', JSON.stringify(rows, null, 1), 'application/json');
  }

  // -------------------------------------------------------------- mount
  function mount() {
    var desk = $('term-desk');
    if (!desk || $('panel-smartmoney')) return;
    var panel = document.createElement('section');
    panel.className = 'tpanel';
    panel.id = 'panel-smartmoney';
    panel.innerHTML =
      '<div class="tp-head"><span>SMART MONEY — INSIDERS · CONGRESS · 13F <span id="sm-sym-label"></span></span>' +
      '<span class="tp-head-note">EVERY FEED IS LAGGED BY LAW — EACH SECTION SAYS BY HOW MUCH</span>' +
      '<button type="button" class="mini-btn" id="sm-refresh">REFRESH</button></div>' +
      '<div class="sm-cols">' +
      '<div class="sm-col"><div class="sm-colhead"><span>INSIDER BUYING — FORM 4</span>' + exportBtns('insiders') + '</div><div id="sm-insiders-body"></div></div>' +
      '<div class="sm-col"><div class="sm-colhead"><span>CONGRESS — STOCK ACT DISCLOSURES</span>' + exportBtns('congress') + '</div><div id="sm-congress-body"></div></div>' +
      '<div class="sm-col"><div class="sm-colhead"><span>INSTITUTIONS — 13F</span>' + exportBtns('heldby') + '</div><div id="sm-13f-body"></div></div>' +
      '</div>';
    desk.appendChild(panel);
    $('sm-refresh').addEventListener('click', loadAll);
    panel.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-exp]') : null;
      if (!b) return;
      var parts = b.getAttribute('data-exp').split(':');
      doExport(parts[0], parts[1]);
    });
    state.symbol = currentSymbol();
    loadAll();
    setInterval(function () {
      var s = currentSymbol();
      if (s !== state.symbol) { state.symbol = s; loadAll(); }
    }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
