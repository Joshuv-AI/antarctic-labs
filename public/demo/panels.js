/* PANELS — all 10 TODAY panel clients merged into ONE file (refactor
   2026-12-28, census §6 item 12). Constituent order = the panels-loader.js
   ORDER table (risk-overview, instability, groups, regions, social,
   chokepoints, predictions, livenews, energy, wanted) — NOT the old
   index.html tag order. Safe because every module's only load-time act is
   registering window.CIPanels[<id>] (verified: no top-level lexical
   declarations, no cross-module references at load); panels-loader.js
   never fetched these by filename — it reads window.CIPanels and sorts
   the TODAY stack by this same ORDER table, so loader semantics are
   unchanged and panels-loader.js is untouched. Each module's source is
   reproduced verbatim under its banner. */

/* Human-readable timestamp for panel as-of stamps (2026-12-31, S1):
   panels used to print raw ISO machine strings ("as of
   2026-12-31T18:58:57.069Z") straight to the reader. CIHumanTime renders
   the same instant readably; the underlying value is never altered. */
window.CIHumanTime = function (v) {
  if (v == null || v === '') return '';
  var d = (typeof v === 'number') ? new Date(v) : new Date(String(v));
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/* ===== panels/risk-overview.js ===== */
// Strategic Risk Overview panel — frontend. Vanilla DOM, textContent for
// every data value, classes prefixed pn-risk-, palette from public/style.css
// (Polar Night / Glacier / Aurora-healthy / Gold-Amber-Ember severity).
(function () {
  'use strict';
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function ageText(ageMs) {
    if (ageMs == null) return 'never';
    var s = Math.round(ageMs / 1000);
    if (s < 60) return s + 's ago';
    var m = Math.round(s / 60);
    if (m < 60) return m + 'm ago';
    var hrs = Math.round(m / 60);
    if (hrs < 48) return hrs + 'h ago';
    return Math.round(hrs / 24) + 'd ago';
  }
  function bandClass(band) {
    if (band === 'CRITICAL' || band === 'HIGH') return 'pn-risk-sev-high';
    if (band === 'ELEVATED') return 'pn-risk-sev-elevated';
    if (band === 'MODERATE') return 'pn-risk-sev-moderate';
    return 'pn-risk-sev-low';
  }
  function render(root, payload) {
    root.textContent = '';
    var body = (payload && payload.body) || payload || {};
    root.classList.add('pn-risk-root');

    // ---- gauge ----
    var gaugeBox = el('div', 'pn-risk-gauge');
    var g = body.gauge || {};
    if (g.score == null) {
      gaugeBox.appendChild(el('div', 'pn-risk-gauge-score pn-risk-absent', '—'));
      gaugeBox.appendChild(el('div', 'pn-risk-gauge-band', 'NO DATA'));
      gaugeBox.appendChild(el('div', 'pn-risk-note', 'No postures, alerts or connections in state — a score is not claimed.'));
    } else {
      var scoreWrap = el('div', 'pn-risk-gauge-main');
      scoreWrap.appendChild(el('div', 'pn-risk-gauge-score ' + bandClass(g.band), String(g.score)));
      var meta = el('div', 'pn-risk-gauge-meta');
      meta.appendChild(el('div', 'pn-risk-gauge-band ' + bandClass(g.band), g.band || ''));
      meta.appendChild(el('div', 'pn-risk-gauge-trend', g.trend ? ('TREND ' + String(g.trend).toUpperCase()) : ''));
      if (g.direction) meta.appendChild(el('div', 'pn-risk-gauge-dir', String(g.direction)));
      scoreWrap.appendChild(meta);
      gaugeBox.appendChild(scoreWrap);
      var track = el('div', 'pn-risk-gauge-track');
      var fill = el('div', 'pn-risk-gauge-fill ' + bandClass(g.band));
      fill.style.width = Math.max(0, Math.min(100, g.score)) + '%';
      track.appendChild(fill);
      gaugeBox.appendChild(track);
      if (g.components) {
        gaugeBox.appendChild(el('div', 'pn-risk-note',
          'Instability ' + g.components.instability + ' · Alerts ' + g.components.alertMass +
          ' · Convergence ' + g.components.convergence + ' · Direction ' +
          (g.components.directionModifier > 0 ? '+' : '') + g.components.directionModifier));
      }
      if (g.directionNote) gaugeBox.appendChild(el('div', 'pn-risk-note', String(g.directionNote)));
    }
    root.appendChild(gaugeBox);

    // ---- stat cells ----
    var stats = body.stats || {};
    var grid = el('div', 'pn-risk-stats');
    function cell(label, value, sub) {
      var c = el('div', 'pn-risk-cell');
      c.appendChild(el('div', 'pn-risk-cell-label', label));
      c.appendChild(el('div', 'pn-risk-cell-value', value));
      if (sub) c.appendChild(el('div', 'pn-risk-cell-sub', sub));
      return c;
    }
    grid.appendChild(cell('Convergence', stats.convergence != null ? String(stats.convergence) : '—', 'connections'));
    grid.appendChild(cell('Top Country Instability',
      stats.topCountry ? stats.topCountry.country : '—',
      stats.topCountry ? ('heat ' + stats.topCountry.heat) : 'no posture data'));
    grid.appendChild(cell('Infra Events', stats.infraEvents != null ? String(stats.infraEvents) : '—',
      stats.infraBreakdown ? ('cyber ' + stats.infraBreakdown.cyber + ' · signals ' + stats.infraBreakdown.signals) : ''));
    grid.appendChild(cell('High Alerts', stats.highAlerts != null ? String(stats.highAlerts) : '—', 'above threshold'));
    root.appendChild(grid);

    // ---- data freshness grid ----
    root.appendChild(el('div', 'pn-risk-head', 'DATA FRESHNESS'));
    var fresh = Array.isArray(body.freshness) ? body.freshness : [];
    if (!fresh.length) {
      root.appendChild(el('div', 'pn-risk-note', 'No source state available.'));
    } else {
      var fgrid = el('div', 'pn-risk-fresh-grid');
      fresh.forEach(function (cat) {
        var row = el('div', 'pn-risk-fresh-row');
        var dot = el('span', 'pn-risk-dot pn-risk-dot-' + (cat.state || 'pending'));
        row.appendChild(dot);
        row.appendChild(el('span', 'pn-risk-fresh-label', cat.label || cat.id || ''));
        row.appendChild(el('span', 'pn-risk-fresh-state', String(cat.state || '').toUpperCase()));
        row.appendChild(el('span', 'pn-risk-fresh-age', cat.state === 'gated' ? 'GATED' : ageText(cat.ageMs)));
        fgrid.appendChild(row);
      });
      root.appendChild(fgrid);
    }

    // ---- top risks ----
    root.appendChild(el('div', 'pn-risk-head', 'TOP RISKS'));
    var risks = Array.isArray(body.topRisks) ? body.topRisks : [];
    if (!risks.length) {
      root.appendChild(el('div', 'pn-risk-note', 'No country postures in state.'));
    } else {
      var list = el('div', 'pn-risk-risks');
      risks.forEach(function (r) {
        var row = el('div', 'pn-risk-risk-row');
        row.appendChild(el('span', 'pn-risk-risk-country', r.country || ''));
        row.appendChild(el('span', 'pn-risk-risk-status', r.status || ''));
        var heat = el('span', 'pn-risk-risk-heat ' + bandClass(r.band), String(r.heat != null ? r.heat : ''));
        row.appendChild(heat);
        list.appendChild(row);
      });
      root.appendChild(list);
    }

    // ---- recent alerts ----
    root.appendChild(el('div', 'pn-risk-head', 'RECENT ALERTS'));
    var alerts = Array.isArray(body.recentAlerts) ? body.recentAlerts : [];
    if (!alerts.length) {
      root.appendChild(el('div', 'pn-risk-note', 'No alerts above threshold.'));
    } else {
      var alist = el('div', 'pn-risk-alerts');
      alerts.forEach(function (a) {
        var row = el('div', 'pn-risk-alert-row');
        if (a.score != null) row.appendChild(el('span', 'pn-risk-alert-score', String(a.score)));
        var main = el('div', 'pn-risk-alert-main');
        main.appendChild(el('div', 'pn-risk-alert-title', a.title || ''));
        if (a.alertWhy) main.appendChild(el('div', 'pn-risk-alert-why', String(a.alertWhy)));
        if (a.time) main.appendChild(el('div', 'pn-risk-alert-time', String(a.time)));
        row.appendChild(main);
        alist.appendChild(row);
      });
      root.appendChild(alist);
    }

    // ---- sanctions (absent in payload => absent on screen) ----
    if (body.sanctions && body.sanctions.line) {
      var sbox = el('div', 'pn-risk-sanctions');
      sbox.appendChild(el('div', 'pn-risk-head', 'SANCTIONS — OFAC'));
      sbox.appendChild(el('div', 'pn-risk-sanctions-line', String(body.sanctions.line)));
      if (body.sanctions.total != null) {
        sbox.appendChild(el('div', 'pn-risk-note', body.sanctions.total + ' total designations · ' + (body.sanctions.source || 'OFAC (US Treasury)')));
      }
      root.appendChild(sbox);
    }
    if (body.asOf) root.appendChild(el('div', 'pn-risk-note pn-risk-asof', 'Picture as of ' + window.CIHumanTime(body.asOf)));
  }
  window.CIPanels = window.CIPanels || {};
  window.CIPanels['risk-overview'] = { title: 'Strategic Risk Overview', render: render };
})();

/* ===== panels/instability.js ===== */
// Country Instability panel — frontend. Ranked leaderboard from the posture
// layer's published composite (see src/panels/instability.js for the formula).
// Vanilla DOM; every data string goes through textContent.
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};

  var TREND = {
    rising: { arrow: '▲', word: 'rising' },
    falling: { arrow: '▼', word: 'falling' },
    steady: { arrow: '▬', word: 'steady' },
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtTime(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    var d = new Date(t);
    var hh = d.getHours(), mm = d.getMinutes();
    var ap = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12 || 12;
    return 'as of ' + hh + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap;
  }

  window.CIPanels['instability'] = {
    title: 'Country Instability',

    render: function (root, payload) {
      var p = (payload && payload.body) ? payload.body : (payload || {});
      root.textContent = '';

      var wrap = el('div', 'pn-inst');

      // Header: methodology (also the tooltip) + freshness.
      var head = el('div', 'pn-inst-head');
      var meth = el('div', 'pn-inst-method', p.methodology || '');
      if (p.methodology) meth.title = p.methodology;
      head.appendChild(meth);
      var when = fmtTime(p.asOf);
      if (when) head.appendChild(el('div', 'pn-inst-asof mono', when));
      wrap.appendChild(head);

      var countries = Array.isArray(p.countries) ? p.countries : [];
      var total = typeof p.totalCountries === 'number' ? p.totalCountries : 0;
      var reporting = typeof p.reporting === 'number' ? p.reporting : 0;

      if (!countries.length) {
        // Honest empty states — never a blank tile, never an invented row.
        var empty = el('div', 'pn-inst-empty');
        if (total > 0) {
          empty.appendChild(el('div', 'pn-inst-empty-main',
            total + ' countries tracked, none above threshold'));
          empty.appendChild(el('div', 'pn-inst-empty-sub',
            reporting > 0
              ? reporting + (reporting === 1 ? ' country has' : ' countries have') +
                ' reporting in the current window, all below the instability threshold.'
              : 'No instability reporting in the current window.'));
        } else {
          empty.appendChild(el('div', 'pn-inst-empty-main', 'No posture data yet'));
          empty.appendChild(el('div', 'pn-inst-empty-sub',
            'Country postures have not been computed. Scores appear once the first sweep lands.'));
        }
        wrap.appendChild(empty);
        root.appendChild(wrap);
        return;
      }

      var meta = el('div', 'pn-inst-meta',
        'Showing top ' + countries.length + ' of ' + reporting +
        ' reporting · ' + total + ' tracked');
      wrap.appendChild(meta);

      var list = el('div', 'pn-inst-list');
      countries.forEach(function (c, i) {
        var row = el('div', 'pn-inst-row pn-inst-band-' + (c.band || 'low'));

        var top = el('div', 'pn-inst-row-top');
        top.appendChild(el('span', 'pn-inst-rank mono', String(i + 1)));
        top.appendChild(el('span', 'pn-inst-country', String(c.country || '')));
        if (c.stressFlag) {
          var flag = el('span', 'pn-inst-stress', 'ECON STRESS');
          flag.title = 'Economic stress flag (posture layer)';
          top.appendChild(flag);
        }
        top.appendChild(el('span', 'pn-inst-score mono', String(c.score)));
        row.appendChild(top);

        var barTrack = el('div', 'pn-inst-bar-track');
        var bar = el('div', 'pn-inst-bar');
        bar.style.width = Math.max(0, Math.min(100, Number(c.score) || 0)) + '%';
        barTrack.appendChild(bar);
        row.appendChild(barTrack);

        var sub = el('div', 'pn-inst-row-sub');
        var tr = TREND[c.trend] || TREND.steady;
        var trend = el('span', 'pn-inst-trend pn-inst-trend-' + (c.trend || 'steady'),
          tr.arrow + ' ' + tr.word);
        sub.appendChild(trend);
        sub.appendChild(el('span', 'pn-inst-status',
          String(c.status || '').replace(/-/g, ' ')));
        var comp = (c.components || {});
        sub.appendChild(el('span', 'pn-inst-comp mono',
          'U:' + (comp.U || 0) + ' C:' + (comp.C || 0) +
          ' S:' + (comp.S || 0) + ' I:' + (comp.I || 0)));
        sub.appendChild(el('span', 'pn-inst-ev24 mono',
          (c.events24h || 0) + ' ev/24h'));
        // Internet-health line (IODA, feeds/internet.js): shown only when
        // the state is not NORMAL — a calm panel stays quiet about healthy
        // countries; UNKNOWN means the IODA catalog is past its freshness
        // window, stated rather than hidden.
        if (c.internet && c.internet.state && c.internet.state !== 'normal') {
          var inet = el('span', 'pn-inst-inet pn-inst-inet-' + c.internet.state,
            'INTERNET: ' + String(c.internet.state).replace(/-/g, ' ').toUpperCase());
          inet.title = 'Internet health from IODA signals (BGP / active probing / telescope)' +
            (c.internet.asOf ? ' · as of ' + c.internet.asOf : '');
          sub.appendChild(inet);
        }
        row.appendChild(sub);

        // MERGED COUNTRY PAGE (finalize pkg #2 item 3): every leaderboard
        // row opens the one merged CI+Terminal page for that country.
        if (c.country) {
          row.style.cursor = 'pointer';
          row.title = 'Open the merged country page for ' + c.country;
          row.addEventListener('click', function () {
            location.href = '/country.html?c=' + encodeURIComponent(c.country) + '&sys=ci';
          });
        }

        list.appendChild(row);
      });
      wrap.appendChild(list);
      root.appendChild(wrap);
    },
  };
})();

/* ===== panels/groups.js ===== */
// Groups Reported by Region panel — frontend. For the selected country:
// which registry groups our own reporting has mentioned there in the
// last 30 days (REPORTED ACTIVE), and which are listed there by
// reference only. No zones, no control language — presence is a count
// of published reports, nothing more. Vanilla DOM; every data string
// goes through textContent.
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtDate(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var d = new Date(t);
    return M[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function fmtTime(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    var d = new Date(t);
    var hh = d.getHours(), mm = d.getMinutes(), ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
    return hh + ':' + (mm < 10 ? '0' : '') + mm + ' ' + ap;
  }

  function requestedCountry() {
    try {
      var q = new URLSearchParams(window.location.search);
      return q.get('groupsCountry') || q.get('country') || null;
    } catch (e) { return null; }
  }

  window.CIPanels['groups'] = {
    title: 'Groups Reported by Region',

    render: function (root, payload) {
      var p = (payload && payload.body) ? payload.body : (payload || {});
      root.textContent = '';

      var wrap = el('div', 'pn-grp');
      var countries = Array.isArray(p.countries) ? p.countries : [];
      var reg = p.registry || {};

      // Registry summary — the denominator is always visible, so a
      // quiet window reads as a quiet window, not as missing data.
      var stats = el('div', 'pn-grp-stats');
      var bits = [];
      if (reg.total) bits.push(reg.total + ' groups tracked');
      if (typeof reg.withActivity === 'number') {
        bits.push(reg.withActivity + ' with reports in the last 30 days');
      }
      if (p.recordsBegin) bits.push('records begin ' + (fmtDate(p.recordsBegin) || ''));
      stats.textContent = bits.join(' · ');
      wrap.appendChild(stats);

      if (!countries.length) {
        var empty = el('div', 'pn-grp-empty');
        empty.appendChild(el('div', 'pn-grp-empty-main', 'No group registry data yet'));
        empty.appendChild(el('div', 'pn-grp-empty-sub',
          'The registry has not loaded. Rows appear once the panel builds against the report store.'));
        wrap.appendChild(empty);
        root.appendChild(wrap);
        return;
      }

      // Country picker — the panel is a country view; the TODAY stack
      // shows one country at a time, defaulting to the most reported.
      var wanted = requestedCountry();
      var selected = null;
      for (var i = 0; i < countries.length; i++) {
        if (wanted && countries[i].country === wanted) { selected = countries[i]; break; }
      }
      if (!selected) {
        for (var j = 0; j < countries.length; j++) {
          if (countries[j].country === p.defaultCountry) { selected = countries[j]; break; }
        }
      }
      if (!selected) selected = countries[0];

      var pickerRow = el('div', 'pn-grp-pickerrow');
      pickerRow.appendChild(el('label', 'pn-grp-pickerlabel', 'REGION'));
      var sel = document.createElement('select');
      sel.className = 'pn-grp-country';
      sel.setAttribute('aria-label', 'Country or region');
      countries.forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.country;
        opt.textContent = c.country + (c.reports30d > 0 ? ' — ' + c.reports30d + ' reports / 30d' : '');
        if (selected && c.country === selected.country) opt.selected = true;
        sel.appendChild(opt);
      });
      pickerRow.appendChild(sel);
      wrap.appendChild(pickerRow);

      var section = el('div', 'pn-grp-section');
      wrap.appendChild(section);

      function renderCountry(c) {
        section.textContent = '';
        var head = el('div', 'pn-grp-head');
        head.appendChild(el('div', 'pn-grp-title', 'GROUPS REPORTED IN THIS REGION'));
        var crow = el('div', 'pn-grp-crow');
        crow.appendChild(el('span', 'pn-grp-cname', String(c.country || '')));
        if (c.posture) {
          var chip = el('span', 'pn-grp-posture', 'posture: ' + String(c.posture).replace(/-/g, ' '));
          crow.appendChild(chip);
        }
        head.appendChild(crow);
        var nRep = c.groups.filter(function (g) { return g.presence === 'reported'; }).length;
        head.appendChild(el('div', 'pn-grp-sub',
          nRep > 0
            ? nRep + (nRep === 1 ? ' group' : ' groups') + ' reported active in the last 30 days · ' +
              (c.groups.length - nRep) + ' reference only'
            : 'No groups reported in the current window — reference listings only'));
        section.appendChild(head);

        // Displacement line (Humanitarian layer, UNHCR end-year stocks):
        // IDPs / refugees hosted / refugees originated, year always shown.
        if (c.displacement) {
          var d = c.displacement;
          var fmtN = function (v) { return v == null ? '—' : Number(v).toLocaleString('en-US'); };
          var drow = el('div', 'pn-grp-displacement');
          drow.appendChild(el('span', 'pn-grp-disp-tag', 'DISPLACEMENT · UNHCR ' + d.year));
          drow.appendChild(el('span', 'pn-grp-disp-item', 'IDPs ' + fmtN(d.idps)));
          drow.appendChild(el('span', 'pn-grp-disp-item', 'Hosts ' + fmtN(d.refugeesHosted) + ' refugees'));
          drow.appendChild(el('span', 'pn-grp-disp-item', fmtN(d.refugeesOriginated) + ' refugees originated here'));
          if (d.campsInCatalog) drow.appendChild(el('span', 'pn-grp-disp-item', d.campsInCatalog + (d.campsInCatalog === 1 ? ' camp' : ' camps') + ' in catalog'));
          section.appendChild(drow);
        }

        // Internet line (IODA internet-health catalog): one line — the
        // country's state first, evidence attached. UNKNOWN when the
        // catalog is past its freshness window; absent entirely when no
        // IODA state has ever landed (honest absence, never invented).
        if (c.internet) {
          var it = c.internet;
          var irow = el('div', 'pn-grp-internet pn-grp-inet-' + String(it.state || 'unknown'));
          irow.appendChild(el('span', 'pn-grp-inet-tag', 'INTERNET · IODA'));
          var itext;
          if (it.state === 'unknown') {
            itext = 'UNKNOWN — last IODA state as of ' + (fmtTime(it.updatedAt) || '—') + ' is past its freshness window';
          } else if (it.state === 'normal') {
            itext = 'NORMAL — no outage signals in IODA\u2019s 24h window · as of ' + (fmtTime(it.updatedAt) || '—');
          } else {
            var lbl = { degraded: 'DEGRADED', major: 'MAJOR OUTAGE', dark: 'DARK' }[it.state] || String(it.state).toUpperCase();
            itext = lbl + ' — overall ' + (it.overall != null ? Number(it.overall).toLocaleString('en-US') : 'n/a') +
              ' · ' + (it.eventCnt || 0) + ' outage events / 24h · as of ' + (fmtTime(it.updatedAt) || '—');
          }
          irow.appendChild(el('span', 'pn-grp-inet-item', itext));
          section.appendChild(irow);
        }

        c.groups.forEach(function (g) {
          var row = el('div', 'pn-grp-row pn-grp-' + (g.presence === 'reported' ? 'reported' : 'reference'));
          var top = el('div', 'pn-grp-row-top');
          top.appendChild(el('span', 'pn-grp-name', String(g.name || '')));
          top.appendChild(el('span', 'pn-grp-type', String(g.type || '')));
          (g.designations || []).forEach(function (d) {
            top.appendChild(el('span', 'pn-grp-desig', String(d)));
          });
          row.appendChild(top);

          if (g.description) row.appendChild(el('div', 'pn-grp-desc', String(g.description)));

          var act = el('div', 'pn-grp-activity');
          if (g.presence === 'reported') {
            act.appendChild(el('span', 'pn-grp-active',
              'REPORTED ACTIVE — ' + g.reports30d + (g.reports30d === 1 ? ' report' : ' reports') +
              ' in last 30d, latest ' + (fmtDate(g.lastReported) || '—')));
            act.appendChild(el('span', 'pn-grp-act-sub mono', g.reports7d + ' in last 7d'));
          } else {
            act.appendChild(el('span', 'pn-grp-refonly',
              'REFERENCE ONLY — no reports in our current window'));
          }
          row.appendChild(act);

          if (g.adminAreas && g.adminAreas.length) {
            row.appendChild(el('div', 'pn-grp-admin',
              'Admin areas named in live reports: ' + g.adminAreas.join(', ')));
          }

          (g.stories || []).forEach(function (s) {
            var srow = el('div', 'pn-grp-story');
            srow.appendChild(el('span', 'pn-grp-story-tag', 'THREAD'));
            var a = document.createElement('a');
            a.className = 'pn-grp-story-link';
            a.href = '/api/stories/' + encodeURIComponent(s.id);
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = String(s.title || s.id);
            srow.appendChild(a);
            if (s.updates) srow.appendChild(el('span', 'pn-grp-story-meta mono', s.updates + ' upd'));
            row.appendChild(srow);
          });

          section.appendChild(row);
        });
      }

      renderCountry(selected);
      sel.addEventListener('change', function () {
        var c = null;
        for (var i = 0; i < countries.length; i++) {
          if (countries[i].country === sel.value) { c = countries[i]; break; }
        }
        if (c) renderCountry(c);
      });

      // Honesty footnotes: methodology + the named thin spots.
      if (p.methodology) {
        var meth = el('div', 'pn-grp-method', p.methodology);
        meth.title = p.methodology;
        wrap.appendChild(meth);
      }
      var thin = Array.isArray(p.thinSpots) ? p.thinSpots : [];
      if (thin.length) {
        var notes = el('div', 'pn-grp-notes');
        notes.appendChild(el('div', 'pn-grp-notes-head', 'COVERAGE NOTES'));
        thin.forEach(function (t) { notes.appendChild(el('div', 'pn-grp-note', '— ' + t)); });
        wrap.appendChild(notes);
      }

      root.appendChild(wrap);
    },
  };
})();

/* ===== panels/regions.js ===== */
// Regional News panel — frontend. Vanilla DOM, textContent for every data
// string, pn-reg- prefixed classes, palette from public/style.css.
window.CIPanels = window.CIPanels || {};
window.CIPanels['regions'] = {
  title: 'Regional News',
  render(el, payload) {
    const body = (payload && payload.body) ? payload.body : (payload || {});
    const regions = Array.isArray(body.regions) ? body.regions : [];
    el.textContent = '';
    const root = document.createElement('div'); root.className = 'pn-reg-root';

    if (!regions.length) {
      const empty = document.createElement('div'); empty.className = 'pn-reg-empty';
      empty.textContent = 'No regional stories in the current store.';
      root.appendChild(empty); el.appendChild(root); return;
    }
    /* T6-C (fix pass I1): conflict lives as a SECTION on region surfaces
       only — no board layer. Counts ride the same payload when the source
       carries them; otherwise the section states its basis honestly. */
    const conflictSec = document.createElement('section'); conflictSec.className = 'pn-reg-section pn-conflict';
    const ch = document.createElement('div'); ch.className = 'pn-reg-head';
    const cn = document.createElement('span'); cn.className = 'pn-reg-name'; cn.textContent = 'CONFLICT'; ch.appendChild(cn);
    const cc = (body && body.conflict) || null;
    const ccount = document.createElement('span'); ccount.className = 'pn-reg-count';
    ccount.textContent = cc && cc.events24h != null ? String(cc.events24h) + ' events / 24 h' : 'region pages only';
    ch.appendChild(ccount); conflictSec.appendChild(ch);
    const cbody = document.createElement('div'); cbody.className = 'pn-conflict-body';
    cbody.textContent = cc ? ('Air alerts: ' + (cc.airAlerts != null ? cc.airAlerts : '—') + ' · reports are unverified until a second source carries them. Source: GDELT + public feeds, updated hourly.')
                           : 'Conflict events fold the GDELT, air-alert and infrastructure feeds this system already carries — no separate board layer. Counts appear here when the region payload carries them.';
    conflictSec.appendChild(cbody); root.appendChild(conflictSec);

    function chip(text, cls, title) {
      const c = document.createElement('span'); c.className = 'pn-reg-chip ' + (cls || '');
      c.textContent = text; if (title) c.title = title; return c;
    }
    function relTime(story) {
      if (story.ageMin == null) return story.time ? new Date(story.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      if (story.ageMin < 60) return story.ageMin + 'm ago';
      if (story.ageMin < 1440) return Math.floor(story.ageMin / 60) + 'h ' + (story.ageMin % 60) + 'm ago';
      return Math.floor(story.ageMin / 1440) + 'd ago';
    }
    function gradeCls(cred) {
      if (cred == null) return 'pn-reg-grade-none';
      if (cred >= 75) return 'pn-reg-grade-high';
      if (cred >= 50) return 'pn-reg-grade-mid';
      if (cred >= 30) return 'pn-reg-grade-low';
      return 'pn-reg-grade-poor';
    }

    for (const region of regions) {
      const sec = document.createElement('section'); sec.className = 'pn-reg-section';
      const head = document.createElement('div'); head.className = 'pn-reg-head';
      if (region.hasAlert) { const dot = document.createElement('span'); dot.className = 'pn-reg-live-dot'; dot.title = 'Alert story in this region'; head.appendChild(dot); }
      const name = document.createElement('span'); name.className = 'pn-reg-name'; name.textContent = region.name; head.appendChild(name);
      const count = document.createElement('span'); count.className = 'pn-reg-count';
      count.textContent = region.storyCount > region.stories.length ? region.stories.length + ' of ' + region.storyCount : String(region.stories.length);
      head.appendChild(count);
      sec.appendChild(head);

      for (const story of (region.stories || [])) {
        const row = document.createElement('article'); row.className = 'pn-reg-story' + (story.hasAlert ? ' pn-reg-is-alert' : '');

        const chips = document.createElement('div'); chips.className = 'pn-reg-chips';
        if (story.grade) {
          chips.appendChild(chip(story.grade.label + ' · ' + story.grade.credibility, gradeCls(story.grade.credibility),
            (story.grade.confidence || 'Admiralty grade') + ' — source reliability ' + (story.grade.sourceReliability || '?')));
        }
        if (story.caution) chips.appendChild(chip('CAUTION', 'pn-reg-flag-caution', 'Single publisher, or credibility digit 4 or worse'));
        if (story.unreviewed) chips.appendChild(chip('UNREVIEWED', 'pn-reg-flag-unreviewed', 'Under 3h old, one publisher, no corroboration'));
        if (story.singlePublisher) chips.appendChild(chip('SINGLE PUBLISHER', 'pn-reg-flag-single'));
        else if (story.publisherCount > 1) chips.appendChild(chip(story.publisherCount + ' SOURCES', 'pn-reg-flag-multi'));
        if (story.score != null) chips.appendChild(chip(String(story.score), 'pn-reg-score pn-reg-sev-' + (story.severity || 'none'), story.severity ? 'Peak score · severity ' + story.severity : 'Peak score'));
        for (const p of (story.publishers || [])) {
          if (p.affiliation) chips.appendChild(chip('STATE: ' + p.affiliation.replace(/^state:/, '').toUpperCase(), 'pn-reg-flag-affil', (p.note || '') + (p.source ? ' (' + p.source + ')' : '')));
          if (p.stance) chips.appendChild(chip(p.stance, 'pn-reg-flag-stance', (p.note || '') + (p.source ? ' (' + p.source + ')' : '')));
        }
        for (const t of (story.categoryTags || [])) chips.appendChild(chip(t, t === 'ALERT' ? 'pn-reg-tag-alert' : 'pn-reg-tag'));
        row.appendChild(chips);

        const title = document.createElement('div'); title.className = 'pn-reg-title'; title.textContent = story.title || ''; row.appendChild(title);

        const meta = document.createElement('div'); meta.className = 'pn-reg-meta';
        const parts = [];
        if (story.corroborationLine) parts.push(story.corroborationLine);
        const pubNames = (story.publishers || []).map(p => p.source + (p.tier ? ' (' + p.tier + (p.cls ? '/' + p.cls : '') + ')' : '')).join(', ');
        if (pubNames) parts.push(pubNames);
        meta.textContent = parts.join(' — ');
        row.appendChild(meta);

        const time = document.createElement('div'); time.className = 'pn-reg-time'; time.textContent = relTime(story); row.appendChild(time);
        sec.appendChild(row);
      }
      root.appendChild(sec);
    }

    if (body.credibilityMethod) {
      const foot = document.createElement('div'); foot.className = 'pn-reg-foot'; foot.textContent = body.credibilityMethod; root.appendChild(foot);
    }
    el.appendChild(root);
  },
};

/* ===== panels/social.js ===== */
// Social Signals panel — frontend. Renders ONLY what cleared the social
// bar (payload from src/panels/social.js): curated public accounts on
// Bluesky / Telegram / YouTube (+ X when a credential is configured — an
// unconfigured X simply does not exist in this payload). Every item shows
// its platform provenance and the bar evidence that admitted it; items
// corroborated by a fused wire story are flagged as social references on
// that story. A "filtered out" sample at the bottom shows what the bar
// rejected and why — the bar is the product, so it stays visible.
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmtNum(n) {
    if (n == null || !isFinite(n)) return null;
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(n));
  }
  function fmtAge(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    var mins = Math.max(1, Math.round((Date.now() - t) / 60000));
    if (mins < 90) return mins + 'm ago';
    if (mins < 5400) return Math.round(mins / 60) + 'h ago';
    return Math.round(mins / 1440) + 'd ago';
  }
  function engLine(e) {
    if (!e) return '';
    var parts = [];
    if (e.views) parts.push(fmtNum(e.views) + ' views');
    if (e.likes) parts.push(fmtNum(e.likes) + ' likes');
    if (e.reposts) parts.push(fmtNum(e.reposts) + ' reposts');
    if (e.replies) parts.push(fmtNum(e.replies) + ' replies');
    if (e.quotes) parts.push(fmtNum(e.quotes) + ' quotes');
    return parts.join(' · ');
  }

  function itemRow(it) {
    var row = el('div', 'pn-soc-row');
    var top = el('div', 'pn-soc-top');
    top.appendChild(el('span', 'pn-soc-plat pn-soc-plat-' + it.platform, (it.platformLabel || it.platform || '').toUpperCase()));
    top.appendChild(el('span', 'pn-soc-author', it.authorName || it.author || ''));
    if (it.author && it.author !== it.authorName) top.appendChild(el('span', 'pn-soc-handle mono', it.author));
    if (it.url) {
      var a = el('a', 'pn-soc-src', 'OPEN ↗');
      a.href = it.url; a.target = '_blank'; a.rel = 'noopener';
      top.appendChild(a);
    }
    row.appendChild(top);
    var txt = el('div', 'pn-soc-text', it.text || '');
    row.appendChild(txt);
    var meta = el('div', 'pn-soc-meta');
    var eng = engLine(it.engagement);
    if (eng) meta.appendChild(el('span', 'pn-soc-eng mono', eng));
    if (it.velocity != null) meta.appendChild(el('span', 'pn-soc-vel mono', it.velocity + '/hr'));
    var age = fmtAge(it.time);
    if (age) meta.appendChild(el('span', 'pn-soc-age mono', age));
    if (it.watchPlace) meta.appendChild(el('span', 'pn-soc-place', '◈ ' + it.watchPlace.toUpperCase()));
    row.appendChild(meta);
    if (it.corroborated && it.attachedTo) {
      var ref = el('div', 'pn-soc-ref', 'SOCIAL REFERENCE — tracked with story: ' + (it.attachedTo.storyTitle || ''));
      ref.title = 'This post matches an already-fused ' + (it.attachedTo.storyDomain || '') + ' story (match ' + it.attachedTo.match + '). It is shown as a reference on that story, not as separate reporting.';
      row.appendChild(ref);
    } else if (it.barReasons && it.barReasons.length) {
      var bar = el('div', 'pn-soc-bar', 'BAR: ' + it.barReasons[0]);
      if (it.barReasons.length > 1) bar.title = it.barReasons.join(' · ');
      row.appendChild(bar);
    }
    return row;
  }

  window.CIPanels['social'] = {
    title: 'Social Signals',
    render(elHost, payload) {
      var body = (payload && payload.body) || {};
      elHost.textContent = '';
      var root = el('div', 'pn-soc');

      var head = el('div', 'pn-soc-head');
      head.appendChild(el('div', 'pn-soc-method', body.methodology || ''));
      var t = body.totals || {};
      var platBits = Object.keys(body.byPlatform || {}).map(function (k) {
        var p = body.byPlatform[k];
        return (p.label || k) + ' ' + (p.passed || 0) + '/' + (p.pulled || 0);
      });
      head.appendChild(el('div', 'pn-soc-stats mono',
        'PULLED ' + (t.pulled || 0) + ' · PASSED THE BAR ' + (t.passed || 0) + ' · FILTERED OUT ' + (t.rejected || 0) +
        (platBits.length ? '  —  ' + platBits.join(' · ') : '')));
      if (body.corroboratedCount) {
        head.appendChild(el('div', 'pn-soc-removed mono', body.corroboratedCount + ' ITEM(S) CORROBORATED BY WIRE COVERAGE'));
      }
      root.appendChild(head);

      var items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) {
        var empty = el('div', 'pn-soc-empty',
          'Nothing on the curated social intake has cleared the bar yet. The bar is deliberate: raw timelines never render here. ' +
          'If the sources themselves are unreachable, the freshness badge above says so — an empty tile is an honest state, not a silent failure.');
        root.appendChild(empty);
      } else {
        for (var i = 0; i < items.length; i++) root.appendChild(itemRow(items[i]));
      }

      var rej = Array.isArray(body.rejectedSample) ? body.rejectedSample : [];
      if (rej.length) {
        var sec = el('div', 'pn-soc-rej');
        sec.appendChild(el('div', 'pn-soc-note', 'FILTERED OUT — SAMPLE OF WHAT THE BAR REJECTED'));
        for (var j = 0; j < rej.length; j++) {
          var r = rej[j];
          var rr = el('div', 'pn-soc-rejrow');
          rr.appendChild(el('div', 'pn-soc-rejtext', (r.author || '') + ' — ' + (r.text || '')));
          rr.appendChild(el('div', 'pn-soc-rejwhy', r.reason || ''));
          sec.appendChild(rr);
        }
        root.appendChild(sec);
      }
      elHost.appendChild(root);
    },
  };
})();

/* ===== panels/chokepoints.js ===== */
// Supply Chain — Chokepoints panel (frontend).
// WM's Hormuz card generalized: one card per chokepoint, top 5 expanded,
// the rest compact rows. REAL-OR-ABSENT: a crossings number renders only
// when the payload carries a real crossings object; everywhere else the
// coverage note is shown instead. All data text goes through textContent.
window.CIPanels = window.CIPanels || {};
window.CIPanels['chokepoints'] = {
  title: 'Supply Chain — Chokepoints',
  render(el, payload) {
    const body = (payload && payload.body) || payload || {};
    const list = Array.isArray(body.chokepoints) ? body.chokepoints : [];
    el.textContent = '';

    const head = document.createElement('div');
    head.className = 'pn-choke-head';
    const covered = typeof body.coveredCount === 'number' ? body.coveredCount : list.filter(c => c.crossings).length;
    const total = typeof body.total === 'number' ? body.total : list.length;
    head.textContent = covered + ' of ' + total + ' chokepoints have live AIS coverage — crossings shown only where a real vessel layer covers the water.';
    el.appendChild(head);

    if (body.asOf) {
      const asof = document.createElement('div');
      asof.className = 'pn-choke-asof mono';
      asof.textContent = 'as of ' + window.CIHumanTime(body.asOf);
      el.appendChild(asof);
    }

    list.forEach((c, idx) => { el.appendChild(idx < 5 ? expandedCard(c) : compactRow(c)); });
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'pn-choke-empty';
      empty.textContent = 'No chokepoint data in this payload.';
      el.appendChild(empty);
    }

    function chip(c) {
      const s = document.createElement('span');
      s.className = 'pn-choke-chip band-' + (c.band || 'normal');
      s.textContent = String(c.disruptionScore != null ? c.disruptionScore : '—') + ' · ' + (c.band || 'normal');
      return s;
    }
    function warTag(c) {
      if (!c.warZone) return null;
      const t = document.createElement('span');
      t.className = 'pn-choke-war';
      t.textContent = 'WAR ZONE';
      if (c.warZoneBasis) t.title = c.warZoneBasis;
      return t;
    }
    function line(label, value) {
      const d = document.createElement('div');
      d.className = 'pn-choke-line';
      const l = document.createElement('span');
      l.className = 'pn-choke-label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'pn-choke-val';
      v.textContent = value;
      d.appendChild(l); d.appendChild(v);
      return d;
    }
    function crossingsText(c) {
      if (c.crossings) {
        const parts = Object.keys(c.crossings.byClass || {}).sort().map(k => k + ' ' + c.crossings.byClass[k]).join(' · ');
        return c.crossings.inViewNow + ' vessels in view now' + (parts ? ' (' + parts + ')' : '') + ' — ' + (c.crossings.basis || 'live AIS');
      }
      return c.coverageNote || 'No live AIS coverage';
    }
    function incidentsText(c) {
      if (typeof c.incidents7d === 'number') return c.incidents7d + ' in last 7d';
      if (typeof c.incidentsWindow === 'number') return c.incidentsWindow + ' in current window (archive unavailable)';
      return '—';
    }
    function expandedCard(c) {
      const card = document.createElement('div');
      card.className = 'pn-choke-card band-' + (c.band || 'normal');
      const top = document.createElement('div');
      top.className = 'pn-choke-top';
      const name = document.createElement('span');
      name.className = 'pn-choke-name';
      name.textContent = c.name || c.id || '—';
      top.appendChild(name);
      const wt = warTag(c); if (wt) top.appendChild(wt);
      top.appendChild(chip(c));
      card.appendChild(top);
      card.appendChild(line('Warnings / disruptions', (c.warnings || 0) + ' warnings · ' + (c.disruptions || 0) + ' disruptions'));
      card.appendChild(line('Incidents', incidentsText(c)));
      card.appendChild(line('Crossings', crossingsText(c)));
      if (c.warZone && c.warZoneBasis) card.appendChild(line('War basis', c.warZoneBasis));
      if (c.topEvent && c.topEvent.title) {
        const te = document.createElement('div');
        te.className = 'pn-choke-top-event';
        te.textContent = 'Top event: ' + c.topEvent.title + (typeof c.topEvent.score === 'number' ? ' (' + c.topEvent.score + ')' : '');
        card.appendChild(te);
      }
      if (c.note) {
        const n = document.createElement('div');
        n.className = 'pn-choke-note';
        n.textContent = c.note;
        card.appendChild(n);
      }
      const xt = document.createElement('div');
      card.appendChild(xt);
      if (window.CrossTile) CrossTile.mountMarkets(xt, { name: c.name, lat: c.lat, lon: c.lon });
      return card;
    }
    function compactRow(c) {
      const row = document.createElement('div');
      row.className = 'pn-choke-row band-' + (c.band || 'normal');
      const name = document.createElement('span');
      name.className = 'pn-choke-name';
      name.textContent = c.name || c.id || '—';
      row.appendChild(name);
      const wt = warTag(c); if (wt) row.appendChild(wt);
      const meta = document.createElement('span');
      meta.className = 'pn-choke-rowmeta';
      meta.textContent = (c.warnings || 0) + ' warn · ' + (c.disruptions || 0) + ' disr · ' + incidentsText(c) + ' · ' + crossingsText(c);
      row.appendChild(meta);
      row.appendChild(chip(c));
      if (c.topEvent && c.topEvent.title) {
        const te = document.createElement('div');
        te.className = 'pn-choke-top-event';
        te.textContent = c.topEvent.title;
        row.appendChild(te);
      }
      const xt = document.createElement('div');
      row.appendChild(xt);
      if (window.CrossTile) CrossTile.mountMarkets(xt, { name: c.name, lat: c.lat, lon: c.lon });
      return row;
    }
  },
};

/* ===== panels/predictions.js ===== */
// Predictions panel — frontend. WM-style compact cards.
// OUR visual language, palette from public/style.css (Glacial Calm).
// SYSTEM CALL is the primary element (above, accent treatment); the platform
// Yes/No split bar is a labeled REFERENCE below it. Never blended.
(function(){
  function el(tag, cls, text){ const n = document.createElement(tag); if(cls) n.className = cls; if(text != null) n.textContent = text; return n; }
  function fmtVol(v){
    if(v == null) return '—';
    if(v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if(v >= 1e3) return '$' + (v / 1e3).toFixed(0) + 'k';
    return '$' + Math.round(v);
  }
  function fmtDate(iso){
    if(!iso) return '—';
    const d = new Date(iso); if(isNaN(d)) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function renderCard(c){
    const card = el('div', 'pn-pred-card');

    const head = el('div', 'pn-pred-head');
    head.appendChild(el('span', 'pn-pred-platform pn-pred-' + c.platform.toLowerCase(), c.platform.toUpperCase()));
    if(c.lean) head.appendChild(el('span', 'pn-pred-lean' + (c.lean.includes('≠') ? ' pn-pred-diverge' : ''), c.lean));
    card.appendChild(head);

    card.appendChild(el('div', 'pn-pred-q', c.question));
    card.appendChild(el('div', 'pn-pred-meta', 'Vol ' + fmtVol(c.volume) + ' · Closes ' + fmtDate(c.closes)));

    // SYSTEM CALL — primary, above the platform bar.
    if(c.ourCall){
      const call = el('div', 'pn-pred-call');
      const lab = el('div', 'pn-pred-call-lab');
      lab.appendChild(el('span', 'pn-pred-call-tag', 'SYSTEM CALL'));
      if(c.ourCall.side) lab.appendChild(el('span', 'pn-pred-side pn-pred-side-' + c.ourCall.side.toLowerCase(), c.ourCall.side));
      call.appendChild(lab);
      if(c.ourCall.confidencePhrase) call.appendChild(el('div', 'pn-pred-conf', c.ourCall.confidencePhrase));
      if(typeof c.ourCall.prob === 'number'){
        // Only reachable when a forecast record carries a numeric probability.
        const row = el('div', 'pn-pred-sysbar-row');
        row.appendChild(el('span', 'pn-pred-bar-lab', 'SYSTEM ' + Math.round(c.ourCall.prob * 100) + '%'));
        const track = el('div', 'pn-pred-track');
        const fill = el('div', 'pn-pred-fill pn-pred-fill-sys');
        fill.style.width = (c.ourCall.prob * 100).toFixed(1) + '%';
        track.appendChild(fill); row.appendChild(track);
        call.appendChild(row);
      }
      if(c.ourCall.claim){
        const claim = el('div', 'pn-pred-claim', c.ourCall.claim);
        claim.title = 'Expand system claim';
        claim.addEventListener('click', () => claim.classList.toggle('pn-pred-open'));
        call.appendChild(claim);
      }
      if(c.ourCall.probabilityBasis) call.appendChild(el('div', 'pn-pred-basis', c.ourCall.probabilityBasis));
      if(c.ourCall.horizonText) call.appendChild(el('div', 'pn-pred-horizon', 'Horizon: ' + c.ourCall.horizonText));
      card.appendChild(call);
    } else {
      card.appendChild(el('div', 'pn-pred-nocall', 'NO SYSTEM CALL — platform reference only'));
    }

    // PLATFORM — reference split bar.
    const ref = el('div', 'pn-pred-ref');
    const rl = el('div', 'pn-pred-ref-lab');
    rl.appendChild(el('span', 'pn-pred-bar-lab', 'PLATFORM'));
    const yesPct = Math.round((c.platformYes || 0) * 100);
    rl.appendChild(el('span', 'pn-pred-split mono', 'YES ' + yesPct + '% · NO ' + (100 - yesPct) + '%'));
    ref.appendChild(rl);
    const track = el('div', 'pn-pred-track');
    const fill = el('div', 'pn-pred-fill pn-pred-fill-plat');
    fill.style.width = yesPct + '%';
    track.appendChild(fill);
    ref.appendChild(track);
    card.appendChild(ref);

    if(c.relevance && c.relevance.length) card.appendChild(el('div', 'pn-pred-rel', c.relevance.join(' · ')));
    return card;
  }

  // Standalone SYSTEM CALL — one per system forecast on file, rendered from
  // OUR probability whether or not a platform market matches it. No platform
  // element appears here; platform odds live only on the market cards below,
  // labeled PLATFORM.
  function renderSystemCall(s){
    const card = el('div', 'pn-pred-card');
    const call = el('div', 'pn-pred-call');
    const lab = el('div', 'pn-pred-call-lab');
    lab.appendChild(el('span', 'pn-pred-call-tag', 'SYSTEM CALL'));
    if(s.side) lab.appendChild(el('span', 'pn-pred-side pn-pred-side-' + s.side.toLowerCase(), s.side));
    if(s.thread) lab.appendChild(el('span', 'pn-pred-thread', s.thread));
    call.appendChild(lab);
    if(s.confidencePhrase) call.appendChild(el('div', 'pn-pred-conf', s.confidencePhrase));
    if(typeof s.prob === 'number'){
      const row = el('div', 'pn-pred-sysbar-row');
      row.appendChild(el('span', 'pn-pred-bar-lab', 'SYSTEM ' + Math.round(s.prob * 100) + '%'));
      const track = el('div', 'pn-pred-track');
      const fill = el('div', 'pn-pred-fill pn-pred-fill-sys');
      fill.style.width = (s.prob * 100).toFixed(1) + '%';
      track.appendChild(fill); row.appendChild(track);
      call.appendChild(row);
    }
    if(s.claim){
      const claim = el('div', 'pn-pred-claim', s.claim);
      claim.title = 'Expand system claim';
      claim.addEventListener('click', () => claim.classList.toggle('pn-pred-open'));
      call.appendChild(claim);
    }
    if(s.probabilityBasis) call.appendChild(el('div', 'pn-pred-basis', s.probabilityBasis));
    if(s.horizonText) call.appendChild(el('div', 'pn-pred-horizon', 'Horizon: ' + s.horizonText));
    card.appendChild(call);
    return card;
  }

  window.CIPanels = window.CIPanels || {};
  window.CIPanels['predictions'] = {
    title: 'Predictions',
    render(elm, payload){
      elm.textContent = '';
      const body = (payload && payload.body) || payload || {};
      const sysCalls = body.systemCalls || [];
      const head = el('div', 'pn-pred-summary');
      head.appendChild(el('span', 'pn-pred-sum-main', sysCalls.length + ' system calls'));
      head.appendChild(el('span', 'pn-pred-sum-sub', ' · ' + (body.matched != null ? body.matched : 0) + ' matched to markets / ' + (body.tracked != null ? body.tracked : 0) + ' tracked markets · ' +
        (body.polyCount || 0) + ' Polymarket · ' + (body.kalshiCount || 0) + ' Kalshi'));
      elm.appendChild(head);
      for(const n of body.notes || []) elm.appendChild(el('div', 'pn-pred-note', n));
      if(sysCalls.length){
        elm.appendChild(el('div', 'pn-pred-sect', 'SYSTEM CALLS — our probabilities'));
        const sysList = el('div', 'pn-pred-list');
        for(const s of sysCalls) sysList.appendChild(renderSystemCall(s));
        elm.appendChild(sysList);
      }
      if((body.cards || []).length) elm.appendChild(el('div', 'pn-pred-sect', 'TRACKED MARKETS — platform odds are a labeled reference'));
      const list = el('div', 'pn-pred-list');
      for(const c of body.cards || []) list.appendChild(renderCard(c));
      if(!(body.cards || []).length) list.appendChild(el('div', 'pn-pred-note', 'No relevant open markets returned by either platform — platform odds unavailable from this host.'));
      elm.appendChild(list);
    },
  };
})();

/* ===== panels/livenews.js ===== */
// Live News panel (frontend).
// WM-style channel tabs across the top, ONE 16:9 player area below.
// The iframe is lazy: no src is set until the panel renders and a tab
// is selected, and autoplay stays OFF (autoplay=0) — pressing play is
// the viewer's call. Switching tabs swaps the single iframe's src.
// LIVE badge appears ONLY when the payload's probe (within the panel's
// refresh window) confirmed a live stream; liveNow:false renders
// STANDBY, liveNow:null renders STANDBY — no live stream confirmed.
// No viewer counts: YouTube's public pages don't expose them without
// the Data API. All data text goes through textContent.
window.CIPanels = window.CIPanels || {};
window.CIPanels['livenews'] = {
  title: 'Live News',
  render(el, payload) {
    const body = (payload && payload.body) || payload || {};
    const all = Array.isArray(body.channels) ? body.channels : [];
    const channels = all.filter(c => c && c.channelId && c.embedUrl);
    el.textContent = '';

    const head = document.createElement('div');
    head.className = 'pn-live-head';
    const liveCount = channels.filter(c => c.liveNow === true && !c.embedBlocked).length;
    head.textContent = liveCount > 0
      ? liveCount + ' of ' + channels.length + ' channels confirmed live at last probe.'
      : 'No channel confirmed live at last probe — tabs show standby states; a stream may still be running unconfirmed.';
    el.appendChild(head);

    if (body.asOf) {
      const asof = document.createElement('div');
      asof.className = 'pn-live-asof mono';
      asof.textContent = 'as of ' + window.CIHumanTime(body.asOf);
      el.appendChild(asof);
    }

    if (!channels.length) {
      const empty = document.createElement('div');
      empty.className = 'pn-live-empty';
      empty.textContent = 'No verified channels in this payload.';
      el.appendChild(empty);
      return;
    }

    const tabs = document.createElement('div');
    tabs.className = 'pn-live-tabs';
    tabs.setAttribute('role', 'tablist');
    el.appendChild(tabs);

    const stage = document.createElement('div');
    stage.className = 'pn-live-stage';
    const frame = document.createElement('iframe');
    frame.className = 'pn-live-frame';
    frame.title = 'Live news stream';
    frame.setAttribute('allow', 'accelerometer; encrypted-media; picture-in-picture');
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    // lazy: src intentionally unset until a channel is selected below
    stage.appendChild(frame);
    el.appendChild(stage);

    const status = document.createElement('div');
    status.className = 'pn-live-status';
    el.appendChild(status);

    const foot = document.createElement('div');
    foot.className = 'pn-live-foot';
    foot.textContent = "Streams are the broadcasters' own public YouTube live feeds.";
    el.appendChild(foot);

    let activeBtn = null;
    function select(c, btn) {
      if (activeBtn) activeBtn.classList.remove('active');
      activeBtn = btn;
      if (btn) btn.classList.add('active');
      frame.src = c.embedUrl + (c.embedUrl.includes('?') ? '&' : '?') + 'autoplay=0&rel=0';
      frame.title = (c.name || 'Live news') + ' — live stream';
      status.textContent = '';
      const nm = document.createElement('span');
      nm.className = 'pn-live-status-name';
      nm.textContent = c.name || c.channelId;
      status.appendChild(nm);
      status.appendChild(badge(c));
      const note = document.createElement('span');
      note.className = 'pn-live-status-note';
      note.textContent = c.liveNow === true
        ? 'Live confirmed ' + (c.probedAt ? window.CIHumanTime(c.probedAt) : 'at last probe') + '. Press play in the player to watch.'
        : 'STANDBY — no live stream confirmed' + (c.probedAt ? ' (last probe ' + window.CIHumanTime(c.probedAt) + ')' : '') + '. The player shows the channel\u2019s current stream if one is running.';
      status.appendChild(note);
    }

    function badge(c) {
      const b = document.createElement('span');
      if (c.embedBlocked) {
        b.className = 'pn-live-badge blocked';
        b.textContent = 'EMBED BLOCKED';
      } else if (c.liveNow === true) {
        b.className = 'pn-live-badge live';
        b.textContent = '\u25CF LIVE';
      } else {
        b.className = 'pn-live-badge standby';
        b.textContent = 'STANDBY';
      }
      return b;
    }

    channels.forEach((c, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pn-live-tab' + (c.embedBlocked ? ' blocked' : '');
      btn.setAttribute('role', 'tab');
      const label = document.createElement('span');
      label.className = 'pn-live-tab-name';
      label.textContent = c.tab || c.name || c.channelId;
      btn.appendChild(label);
      btn.appendChild(badge(c));
      if (c.embedBlocked) btn.disabled = true;
      btn.addEventListener('click', () => select(c, btn));
      tabs.appendChild(btn);
      if (i === 0) select(c, btn); // first (live-first sorted) channel loads by default
    });

    // WATCH LIVE (2026-12-28, broadcast merge): news channels from the
    // iptv-org TV catalog (/api/tv) beside the curated YouTube registry
    // above. Clicking a chip opens the shared broadcast TV card
    // (broadcast.js) — one stream at a time across the whole app. The row
    // appears only if the catalog answers with channels; a failed fetch
    // leaves the panel exactly as it was (no fake row).
    if (window.CIBroadcast && typeof fetch === 'function') {
fetch('/api/tv?news=1&limit=40').then(r => (r.ok ? r.json() : null)).then(d => {
        /* This row is the WORLDWIDE news catalog (news-first, then name) —
           it is not scoped to the board's country, and it used to sit
           unlabeled under the country-scoped WATCH HERE block so its
           global chips contradicted that block's claim (walkthrough
           finding 9). It is now labeled as what it is, and duplicate
           catalog entries (e.g. "24 Horas" x3) are collapsed by name. */
        const seenNames = new Set();
        const chans = ((d && d.records) || []).filter(ch => {
          const k = String(ch.name || ch.id || '').trim().toLowerCase();
          if (!k || seenNames.has(k)) return false;
          seenNames.add(k);
          return true;
        }).slice(0, 10);
        if (!chans.length) return;
        const row = document.createElement('div');
        row.className = 'ln-watch-row';
        const lab = document.createElement('span');
        lab.className = 'pn-live-status-note';
        lab.textContent = 'WATCH LIVE \u2014 WORLDWIDE NEWS (TV CATALOG):';
        row.appendChild(lab);
        chans.slice(0, 8).forEach(ch => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'ln-watch-chip';
          chip.title = (ch.name || '') + (ch.country ? ' — ' + ch.country : '');
          if (ch.logo) {
            const img = document.createElement('img');
            img.src = ch.logo; img.alt = '';
            img.onerror = () => { img.style.display = 'none'; };
            chip.appendChild(img);
          }
          const nm = document.createElement('span');
          nm.textContent = ch.name || ch.id;
          chip.appendChild(nm);
          chip.addEventListener('click', () => window.CIBroadcast.playTv(ch));
          row.appendChild(chip);
        });
        el.appendChild(row);
      }).catch(() => { /* catalog unreachable — panel stands on its own */ });
    }
  },
};

/* ===== panels/energy.js ===== */
// Energy Complex panel — frontend. Physical quantities only; gated sections
// render as compact labeled rows, never as fake data.
window.CIPanels = window.CIPanels || {};
window.CIPanels['energy'] = {
  title: 'Energy Complex',
  render(el, payload) {
    el.textContent = '';
    const body = (payload && payload.body) || payload || {};
    const wrap = document.createElement('div'); wrap.className = 'pn-nrg-wrap';
    if (body.asOf) {
      const asof = document.createElement('div'); asof.className = 'pn-nrg-asof';
      asof.textContent = 'AS OF ' + window.CIHumanTime(body.asOf).toUpperCase();
      wrap.appendChild(asof);
    }
    for (const sec of (body.sections || [])) {
      const s = document.createElement('div'); s.className = 'pn-nrg-sec';
      const head = document.createElement('div'); head.className = 'pn-nrg-sec-head';
      const t = document.createElement('span'); t.className = 'pn-nrg-sec-title'; t.textContent = sec.title;
      const st = document.createElement('span'); st.className = 'pn-nrg-sec-state ' + (sec.state === 'live' ? 'is-live' : 'is-gated');
      st.textContent = sec.state === 'live' ? 'LIVE' : 'GATED';
      head.appendChild(t); head.appendChild(st); s.appendChild(head);
      if (sec.state === 'gated') {
        const g = document.createElement('div'); g.className = 'pn-nrg-gated';
        g.textContent = sec.note || 'Unavailable — unlock pending.';
        s.appendChild(g);
      } else {
        for (const r of (sec.rows || [])) {
          const row = document.createElement('div'); row.className = 'pn-nrg-row';
          const lab = document.createElement('div'); lab.className = 'pn-nrg-label'; lab.textContent = r.label;
          const val = document.createElement('div'); val.className = 'pn-nrg-value';
          const big = document.createElement('span'); big.className = 'pn-nrg-big'; big.textContent = r.value;
          const unit = document.createElement('span'); unit.className = 'pn-nrg-unit'; unit.textContent = r.unit || '';
          val.appendChild(big); val.appendChild(unit);
          if (r.delta != null) {
            const d = document.createElement('span');
            d.className = 'pn-nrg-delta ' + (String(r.delta).trim().charAt(0) === '-' ? 'down' : 'up');
            d.textContent = r.delta + (r.deltaLabel ? ' ' + r.deltaLabel : '');
            val.appendChild(d);
          }
          const meta = document.createElement('div'); meta.className = 'pn-nrg-meta';
          meta.textContent = [r.period, r.source].filter(Boolean).join(' · ');
          row.appendChild(lab); row.appendChild(val); row.appendChild(meta);
          s.appendChild(row);
        }
        if (sec.note) { const n = document.createElement('div'); n.className = 'pn-nrg-note'; n.textContent = sec.note; s.appendChild(n); }
      }
      wrap.appendChild(s);
    }
    el.appendChild(wrap);
  }
};

/* ===== panels/wanted.js ===== */
// Most Wanted panel — frontend. Searchable, filterable view over the
// public law-enforcement most-wanted catalog (/api/wanted). The initial
// payload carries the top records (source-stated locations first); the
// search box and the agency / country filters query the full store via
// the API, so nothing in the catalog is unreachable from the panel.
// Location chips show ONLY what a source states, at country level.
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmtDate(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    return new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function recordRow(r) {
    var row = el('div', 'pn-wd-row');
    var photo = el('div', 'pn-wd-photo');
    if (r.photoUrl) {
      var img = document.createElement('img');
      img.src = r.photoUrl; img.alt = ''; img.loading = 'lazy';
      img.onerror = function () { photo.classList.add('pn-wd-photo-none'); photo.textContent = initials(r.name); };
      photo.appendChild(img);
    } else {
      photo.classList.add('pn-wd-photo-none');
      photo.textContent = initials(r.name);
    }
    row.appendChild(photo);
    var main = el('div', 'pn-wd-main');
    var top = el('div', 'pn-wd-top');
    top.appendChild(el('span', 'pn-wd-name', r.name || ''));
    if (r.sourceUrl) {
      var a = el('a', 'pn-wd-src', 'SOURCE ↗');
      a.href = r.sourceUrl; a.target = '_blank'; a.rel = 'noopener';
      top.appendChild(a);
    }
    main.appendChild(top);
    main.appendChild(el('div', 'pn-wd-list', (r.list || '') + (r.category ? ' · ' + r.category : '')));
    if (r.charges) {
      var ch = el('div', 'pn-wd-charges', r.charges);
      ch.title = r.charges;
      main.appendChild(ch);
    }
    var meta = el('div', 'pn-wd-meta');
    if (r.lastKnown && r.lastKnown.country) {
      var chip = el('span', 'pn-wd-loc', 'LAST KNOWN · ' + r.lastKnown.country.toUpperCase() + (r.lastKnown.region ? ' / ' + r.lastKnown.region.toUpperCase() : ''));
      chip.title = r.lastKnown.basis || 'As stated by the source list';
      meta.appendChild(chip);
    } else {
      var none = el('span', 'pn-wd-loc-none', 'NO LOCATION STATED BY SOURCE');
      none.title = 'The source list states no last-known location for this record — it is not shown on the globe.';
      meta.appendChild(none);
    }
    var d = fmtDate(r.listedAt);
    if (d) meta.appendChild(el('span', 'pn-wd-date mono', 'listed ' + d));
    main.appendChild(meta);
    row.appendChild(main);
    return row;
  }
  function initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }

  window.CIPanels['wanted'] = {
    title: 'Most Wanted',

    render: function (root, payload) {
      var p = (payload && payload.body) ? payload.body : (payload || {});
      root.textContent = '';
      var wrap = el('div', 'pn-wd');

      var head = el('div', 'pn-wd-head');
      head.appendChild(el('div', 'pn-wd-method', p.methodology || ''));
      var stats = el('div', 'pn-wd-stats mono');
      stats.textContent = (p.total || 0).toLocaleString() + ' records · ' +
        (p.withLocation || 0).toLocaleString() + ' with source-stated country · ' +
        (p.withoutLocation || 0).toLocaleString() + ' panel-only';
      head.appendChild(stats);
      if (p.removedLastRun) head.appendChild(el('div', 'pn-wd-removed mono', p.removedLastRun + ' removed by sources on last refresh'));
      wrap.appendChild(head);

      // Controls: full-store search + agency / country filters.
      var ctl = el('div', 'pn-wd-ctl');
      var search = document.createElement('input');
      search.type = 'search'; search.className = 'pn-wd-search'; search.placeholder = 'Search name, charge, list…';
      ctl.appendChild(search);
      var agSel = document.createElement('select');
      agSel.className = 'pn-wd-sel';
      agSel.appendChild(new Option('All agencies', ''));
      Object.keys(p.byAgency || {}).sort().forEach(function (a) { agSel.appendChild(new Option(a + ' (' + p.byAgency[a] + ')', a)); });
      ctl.appendChild(agSel);
      var cSel = document.createElement('select');
      cSel.className = 'pn-wd-sel';
      cSel.appendChild(new Option('All last-known countries', ''));
      (p.topCountries || []).forEach(function (c) { cSel.appendChild(new Option(c.country + ' (' + c.count + ')', c.country)); });
      ctl.appendChild(cSel);
      wrap.appendChild(ctl);

      var note = el('div', 'pn-wd-note', '');
      wrap.appendChild(note);
      var list = el('div', 'pn-wd-list-wrap');
      wrap.appendChild(list);

      var initial = Array.isArray(p.records) ? p.records : [];
      function draw(recs, msg) {
        list.textContent = '';
        note.textContent = msg || '';
        if (!recs.length) {
          list.appendChild(el('div', 'pn-wd-empty', p.total ? 'No records match.' : 'No wanted records harvested yet — the catalog refresh runs daily and on demand.'));
          return;
        }
        recs.forEach(function (r) { list.appendChild(recordRow(r)); });
      }
      draw(initial, initial.length ? 'Showing ' + initial.length + ' of ' + (p.total || 0).toLocaleString() + ' — search reaches the full store.' : '');

      var timer = null;
      function query() {
        var qs = new URLSearchParams({ limit: '80' });
        if (search.value.trim()) qs.set('q', search.value.trim());
        if (agSel.value) qs.set('agency', agSel.value);
        if (cSel.value) qs.set('country', cSel.value);
        fetch('/api/wanted?' + qs.toString()).then(function (r) { return r.json(); }).then(function (j) {
          draw(j.records || [], (j.matched || 0).toLocaleString() + ' match' + (j.matched === 1 ? '' : 'es') + ' in the full store' + (j.matched > (j.records || []).length ? ' — showing first ' + (j.records || []).length : '') + '.');
        }).catch(function (e) { note.textContent = 'Search failed: ' + e.message; });
      }
      function debounced() { clearTimeout(timer); timer = setTimeout(query, 350); }
      search.addEventListener('input', debounced);
      agSel.addEventListener('change', query);
      cSel.addEventListener('change', query);

      // Source verdicts — a list that failed says so here, never silently.
      var bad = Object.entries(p.sources || {}).filter(function ([, s]) { return s.status && s.status !== 'ok'; });
      if (bad.length) {
        var sv = el('div', 'pn-wd-sources');
        sv.appendChild(el('div', 'pn-wd-sources-h', 'SOURCE STATUS'));
        bad.forEach(function ([k, s]) {
          sv.appendChild(el('div', 'pn-wd-sources-r', k + ' — ' + s.status + (s.error ? ': ' + s.error : '') + (s.note ? ' (' + s.note + ')' : '')));
        });
        wrap.appendChild(sv);
      }
      root.appendChild(wrap);
    },
  };
})();
