// MERGED COUNTRY PAGE — renderer (2026-12-29, finalize package #2 item 3).
// Data: GET /api/country/<query> (src/country-page.js aggregates CI +
// Terminal). Sections render ONLY when the payload carries them — the
// aggregator returns null for a section with no real data, and this file
// never draws an empty card. Absences are listed, with reasons, in the
// "NOT ON THIS PAGE" block. NO map is embedded here by design; the only
// map connection is the "View on map" flip-link into CI's board.
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var query = params.get('c') || params.get('name') || '';
  var sys = params.get('sys') === 'terminal' ? 'terminal' : 'ci';
  document.body.classList.remove('sys-ci', 'sys-terminal');
  document.body.classList.add('sys-' + sys);

  var OTHER = sys === 'ci' ? 'terminal' : 'ci';
  var SYSNAME = { ci: 'CENTRAL INTELLIGENCE', terminal: 'FINANCE TERMINAL' };
  document.getElementById('cp-sysmark').textContent = SYSNAME[sys];
  document.getElementById('cp-back-label').textContent = SYSNAME[sys];
  document.getElementById('cp-back').href = sys === 'ci' ? 'index.html' : 'terminal.html';
  var flip = document.getElementById('cp-flip');
  flip.textContent = 'OPEN IN ' + SYSNAME[OTHER] + ' ⇄';
  flip.href = 'country.html?c=' + encodeURIComponent(query) + '&sys=' + OTHER;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function fmtNum(v, dp) {
    if (v == null || !isFinite(v)) return '—';
    return Number(v).toLocaleString('en-US', { maximumFractionDigits: dp == null ? 2 : dp });
  }
  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v >= 0 ? '+' : '') + Number(v).toFixed(2) + '%';
  }
  function cls(v) { return v == null ? '' : (v >= 0 ? 'up' : 'down'); }
  function fmtTime(iso) {
    if (!iso) return '—';
    var t = Date.parse(iso);
    if (!isFinite(t)) return String(iso);
    return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function fmtDay(iso) {
    if (!iso) return '—';
    var t = Date.parse(iso);
    if (!isFinite(t)) return String(iso);
    return new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function sectionShell(title, sourceLine, inner) {
    return '<section class="cp-section"><div class="cp-sec-head"><div class="cp-sec-title">' +
      esc(title) + '</div><div class="cp-sec-src">' + esc(sourceLine || '') + '</div></div>' + inner + '</section>';
  }

  function marketsSection(m) {
    var h = '<div class="cp-grid">';
    if (m.index) {
      h += '<div><div class="cp-block-label">MAIN INDEX</div><div class="cp-big">' + esc(fmtNum(m.index.price)) +
        '</div><div class="cp-big-name">' + esc(m.index.name) + ' · <span class="cp-chg ' + cls(m.index.changePct) + '">' +
        esc(pct(m.index.changePct)) + '</span></div></div>';
    }
    if (m.currency) {
      h += '<div><div class="cp-block-label">CURRENCY — ' + esc(m.currency.label || m.currency.code) +
        '</div><div class="cp-big">' + esc(fmtNum(m.currency.price, 4)) +
        '</div><div class="cp-big-name"><span class="cp-chg ' + cls(m.currency.changePct) + '">' +
        esc(pct(m.currency.changePct)) + '</span> today</div></div>';
    }
    h += '</div>';
    if (m.indices && m.indices.length > 1) {
      h += '<table class="cp-t"><thead><tr><th>INDEX</th><th class="num">LEVEL</th><th class="num">CHANGE</th></tr></thead><tbody>' +
        m.indices.map(function (x) {
          return '<tr><td>' + esc(x.name) + '</td><td class="num">' + esc(fmtNum(x.price)) +
            '</td><td class="num"><span class="cp-chg ' + cls(x.changePct) + '">' + esc(pct(x.changePct)) + '</span></td></tr>';
        }).join('') + '</tbody></table>';
    }
    if (m.companies && m.companies.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">MAJOR LISTED COMPANIES</div>' +
        '<table class="cp-t"><thead><tr><th>COMPANY</th><th>SYMBOL</th><th class="num">PRICE</th><th class="num">CHANGE</th></tr></thead><tbody>' +
        m.companies.map(function (x) {
          return '<tr><td>' + esc(x.name) + '</td><td class="mono">' + esc(x.symbol) + '</td><td class="num">' +
            esc(fmtNum(x.price)) + (x.currency ? ' ' + esc(x.currency) : '') + '</td><td class="num"><span class="cp-chg ' +
            cls(x.changePct) + '">' + esc(pct(x.changePct)) + '</span></td></tr>';
        }).join('') + '</tbody></table>';
    }
    var src = (m.source || 'Terminal data layer') + (m.asOf ? ' · as of ' + fmtTime(m.asOf) : '') + (m.stale ? ' · STALE — LAST GOOD' : '');
    return sectionShell('MARKETS', src, h);
  }

  function decisionBlock(label, ev) {
    if (!ev) return '<div><div class="cp-block-label">' + esc(label) + '</div><div class="cp-note">None in the current feed window.</div></div>';
    var rows = '<div class="cp-kv"><b>' + esc(ev.title) + '</b><br>' + esc(fmtDay(ev.scheduledUtc || ev.scheduledDate));
    if (ev.previous) rows += '<br>Previous (as published): <b>' + esc(ev.previous) + '</b>';
    if (ev.forecast) rows += '<br>Forecast (as published): <b>' + esc(ev.forecast) + '</b>';
    if (ev.actual != null) rows += '<br>Actual: <b>' + esc(ev.actual) + '</b>' + (ev.actualSource ? ' · ' + esc(ev.actualSource) : '');
    rows += '</div>';
    return '<div><div class="cp-block-label">' + esc(label) + '</div>' + rows + '</div>';
  }
  function centralBankSection(cb) {
    var h = '<div class="cp-grid">' + decisionBlock('NEXT MEETING', cb.nextMeeting) + decisionBlock('LAST DECISION IN FEED', cb.lastDecision) + '</div>';
    if (cb.outcomeNote) h += '<div class="cp-note" style="margin-top:10px">' + esc(cb.outcomeNote) + '</div>';
    var src = cb.bank + ' · ' + (cb.source || '') + (cb.feedAsOf ? ' · feed as of ' + fmtTime(cb.feedAsOf) : '') + (cb.stale ? ' · STALE — LAST GOOD' : '');
    return sectionShell('CENTRAL BANK — ' + esc(cb.bank).toUpperCase(), src, h);
  }

  function instabilitySection(s) {
    var h = '';
    if (s.status) {
      h += '<div style="margin-bottom:10px"><span class="cp-status ' + esc(s.status) + '">' + esc(s.status.replace(/-/g, ' ')) + '</span>' +
        (s.override ? ' <span class="cp-note">agent override of computed “' + esc(s.computedStatus || '') + '”' + (s.override.reason ? ' — ' + esc(s.override.reason) : '') + '</span>' : '') +
        (s.trend ? ' <span class="cp-note">trend: ' + esc(s.trend) + (s.since ? ' · since ' + esc(fmtDay(s.since)) : '') + '</span>' : '') + '</div>';
      if (s.rule) h += '<div class="cp-note" style="margin-bottom:8px">Why: ' + esc(s.rule) + '</div>';
      if (s.points) {
        h += '<div class="cp-kv">Conflict points (7d): <b>' + esc(s.points.conflict) + '</b> · 24h: <b>' + esc(s.points.conflict24h) +
          '</b> · Internal: <b>' + esc(s.points.internal) + '</b> · Economic: <b>' + esc(s.points.economic) + '</b>' +
          (s.stress && s.stress.flag ? ' · <b>ECONOMIC STRESS: ' + esc(s.stress.level) + '</b>' : '') + '</div>';
      }
      if (s.counts) {
        h += '<div class="cp-kv">Events 7d: <b>' + esc(s.counts.events7d) + '</b> · 24h: <b>' + esc(s.counts.events24h) +
          '</b> · Force movements: <b>' + esc(s.counts.forceMovements) + '</b> · Official statements: <b>' + esc(s.counts.statements) + '</b></div>';
      }
    }
    if (s.evidence && s.evidence.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">TOP EVIDENCE</div>' + s.evidence.map(function (e) {
        return '<div class="cp-ev"><div class="cp-ev-title">' + esc(e.title) + '</div><div class="cp-ev-meta">' +
          (e.severity ? '<span class="cp-sev-' + esc(e.severity) + '">' + esc(e.severity.toUpperCase()) + '</span> · ' : '') +
          'score ' + esc(e.score != null ? e.score : '—') + (e.source ? ' · ' + esc(e.source) : '') + '</div></div>';
      }).join('');
    }
    if (s.recentEvents && s.recentEvents.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">RECENT EVENTS</div>' + s.recentEvents.map(function (e) {
        return '<div class="cp-ev"><div class="cp-ev-title">' + esc(e.title) + '</div><div class="cp-ev-meta">' +
          (e.severity ? '<span class="cp-sev-' + esc(e.severity) + '">' + esc(e.severity.toUpperCase()) + '</span> · ' : '') +
          esc(fmtTime(e.time)) + (e.domain ? ' · ' + esc(e.domain) : '') + (e.source ? ' · ' + esc(e.source) : '') + '</div></div>';
      }).join('');
    }
    if (s.stories && s.stories.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">RUNNING STORIES</div>' + s.stories.map(function (st) {
        return '<div class="cp-ev"><div class="cp-ev-title">' + esc(st.title) + '</div><div class="cp-ev-meta">' +
          (st.updates != null ? st.updates + ' updates · ' : '') + 'last seen ' + esc(fmtTime(st.lastSeen)) +
          (st.sources && st.sources.length ? ' · ' + esc(st.sources.join(', ')) : '') + '</div></div>';
      }).join('');
    }
    return sectionShell('INSTABILITY — CENTRAL INTELLIGENCE', s.source || '', h);
  }

  function upcomingSection(u) {
    var h = '';
    if (u.macro && u.macro.length) {
      h += '<div class="cp-block-label">MACRO & CENTRAL BANK</div>' + u.macro.map(function (e) {
        return '<div class="cp-ev"><div class="cp-ev-title">' + esc(e.title) + '</div><div class="cp-ev-meta">' +
          esc(fmtTime(e.scheduledUtc || e.scheduledDate)) + (e.impact ? ' · impact ' + esc(e.impact) : '') +
          (e.forecast ? ' · forecast ' + esc(e.forecast) : '') + (e.previous ? ' · previous ' + esc(e.previous) : '') + '</div></div>';
      }).join('');
    }
    if (u.ci && u.ci.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">CENTRAL INTELLIGENCE — SCHEDULED</div>' + u.ci.map(function (e) {
        return '<div class="cp-ev"><div class="cp-ev-title">' + esc(e.title) + '</div><div class="cp-ev-meta">' +
          esc(fmtTime(e.time)) + (e.source ? ' · ' + esc(e.source) : '') + '</div></div>';
      }).join('');
    }
    if (u.earnings && u.earnings.rows && u.earnings.rows.length) {
      h += '<div class="cp-block-label" style="margin-top:12px">EARNINGS — MAJOR COMPANIES</div>' +
        '<table class="cp-t"><thead><tr><th>COMPANY</th><th>DATE</th><th>SESSION</th><th class="num">EPS FORECAST</th></tr></thead><tbody>' +
        u.earnings.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + ' <span class="mono" style="color:var(--dim)">' + esc(r.symbol) + '</span></td><td>' +
            esc(r.date || '—') + '</td><td>' + esc(r.time || '—') + '</td><td class="num">' +
            esc(r.epsForecast != null ? r.epsForecast : '—') + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<div class="cp-note" style="margin-top:6px">' + esc(u.earnings.source || '') + (u.earnings.note ? ' · ' + esc(u.earnings.note) : '') + '</div>';
    }
    return sectionShell('UPCOMING', '', h);
  }

  function render(page) {
    var c = page.country;
    document.title = c.name + ' — Country Page';
    var chips = '';
    if (c.iso3) chips += '<span class="cp-chip mono">' + esc(c.iso3) + '</span>';
    if (c.iso2) chips += '<span class="cp-chip mono">' + esc(c.iso2) + '</span>';
    if (page.instability && page.instability.onWatchlist) {
      chips += '<span class="cp-chip watch">★ ON CI WATCHLIST' +
        (page.instability.watchlistAddedAt ? ' · SINCE ' + esc(fmtDay(page.instability.watchlistAddedAt)) : '') + '</span>';
    }
    var sub = [];
    if (c.capital) sub.push('Capital: ' + c.capital);
    if (c.lat != null && c.lon != null) sub.push(c.lat.toFixed(1) + '°, ' + c.lon.toFixed(1) + '°');
    sub.push('Page built ' + fmtTime(page.asOf));
    var actions = '';
    if (c.lat != null && c.lon != null) {
      actions = '<div class="cp-actions"><a class="cp-maplink" href="board.html?navto=' +
        encodeURIComponent(c.lat + ',' + c.lon) + '&name=' + encodeURIComponent(c.name) +
        '">VIEW ON MAP — IN CENTRAL INTELLIGENCE →</a></div>';
    }
    document.getElementById('cp-head').innerHTML =
      '<h1 class="cp-name">' + esc(c.name) + '</h1><span class="cp-chips">' + chips + '</span>' +
      '<div class="cp-sub">' + esc(sub.join(' · ')) + '</div>' + actions +
      '<div id="crosstile-mount"></div>';

    var h = '';
    if (page.markets) h += marketsSection(page.markets);
    if (page.centralBank) h += centralBankSection(page.centralBank);
    if (page.instability) h += instabilitySection(page.instability);
    if (page.upcoming) h += upcomingSection(page.upcoming);
    var notes = (page.availability && page.availability.notes) || [];
    if (notes.length) {
      h += '<section class="cp-section cp-absent"><div class="cp-sec-head"><div class="cp-sec-title">NOT ON THIS PAGE — AND WHY</div></div>' +
        '<ul class="cp-note" style="margin:0;padding-left:18px">' +
        notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></section>';
    }
    document.getElementById('cp-main').innerHTML = h;
    mountCrossTile(c);
  }

  // Crossover cross-tile (Lane A, package #1 item 1 — LANDED): the shared
  // component's MARKETS strip (green) for this country, fed by
  // /api/crossover/place. It is real-or-absent by its own contract: when
  // no real market connection exists it empties and hides the mount, so
  // the page is complete with or without it. The script load is guarded —
  // if the component is ever absent the page renders unchanged.
  function mountCrossTile(c) {
    var mount = document.getElementById('crosstile-mount');
    if (!mount) return;
    var s = document.createElement('script');
    s.src = 'cross-tile.js';
    s.onload = function () {
      try {
        if (window.CrossTile && typeof window.CrossTile.mountMarkets === 'function') {
          window.CrossTile.mountMarkets(mount, { name: c.name, country: c.name, lat: c.lat, lon: c.lon });
          mount.style.marginTop = '12px';
        }
      } catch (e) { /* component failed -> mount stays empty, page unaffected */ }
    };
    s.onerror = function () { /* component absent — nothing to mount */ };
    document.head.appendChild(s);
  }

  function renderError(msg) {
    document.getElementById('cp-head').innerHTML = '<div class="cp-notfound"><div class="big">' +
      esc(query || 'No country named') + '</div>' + esc(msg) + '</div>';
    document.getElementById('cp-main').innerHTML = '';
  }

  if (!query) { renderError('No country was named in the link. Open this page from a country card in Central Intelligence or a market row in the Finance Terminal.'); return; }
  fetch('/api/country/' + encodeURIComponent(query), { cache: 'no-store' })
    .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (x) {
      if (!x.ok || !x.j || !x.j.found) { renderError('Neither Central Intelligence nor the Finance Terminal knows a country by that name — nothing was invented to fill the page.'); return; }
      if (x.j.error) { renderError(x.j.error); return; }
      render(x.j);
    })
    .catch(function () { renderError('The country page service did not answer.'); });
})();
