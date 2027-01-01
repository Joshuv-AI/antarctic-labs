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

/* ===== panels/detail-kit.js (D1 drill-ins, 2027-01-01) =====
   Shared plumbing for the Brief panels' click-through detail views.
   One rule everywhere: a detail view shows only what the payload
   actually carries — a field with nothing behind it gets a plain
   sentence saying so, never a dressed-up empty shell. Cross-panel
   openers live on window.CIBriefDetail (groups/predictions register
   theirs); section switching goes through the rehome tab bar when the
   panel sits inside a sectionized slot (the board's BRIEF), and is a
   graceful no-op in the TODAY stack where there are no sections. */
window.CIBriefDetail = window.CIBriefDetail || {};
window.CIPanelKit = (function () {
  'use strict';
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function fmtDateTime(iso) { return window.CIHumanTime ? window.CIHumanTime(iso) : (iso || '—'); }
  function hasBoardMap() { return !!window.__boardMap; }
  function fly(lat, lon, zoom) {
    var m = window.__boardMap;
    if (!m || typeof lat !== 'number' || typeof lon !== 'number') return false;
    if (window.CIFly) window.CIFly.to(m, { center: [lon, lat], zoom: zoom });
    else m.flyTo({ center: [lon, lat], zoom: zoom });
    return true;
  }
  function mapButton(lat, lon, zoom) {
    if (!hasBoardMap() || typeof lat !== 'number' || typeof lon !== 'number') return null;
    var b = el('button', 'pn-d-mapbtn', '◎ SHOW ON MAP');
    b.type = 'button';
    b.addEventListener('click', function () { fly(lat, lon, zoom); });
    return b;
  }
  function activateSection(root, key) {
    try {
      var sec = root && root.closest ? root.closest('.rh-sec') : null;
      var slot = sec ? sec.parentElement : null;
      if (!slot) return false;
      var tab = slot.querySelector(':scope > .rh-tabs .rh-tab[data-rh-sec="' + key + '"]');
      if (tab) { tab.click(); return true; }
    } catch (e) { /* not in a sectionized slot — cross-link stays a list */ }
    return false;
  }
  /* Clears root and lays down the detail scaffold: back bar on top.
     Returns the wrap to fill. */
  function shell(root, backLabel, onBack) {
    root.textContent = '';
    var wrap = el('div', 'pn-d');
    var bar = el('div', 'pn-d-bar');
    var back = el('button', 'pn-d-back', '← ' + backLabel);
    back.type = 'button';
    back.addEventListener('click', onBack);
    bar.appendChild(back);
    wrap.appendChild(bar);
    root.appendChild(wrap);
    return wrap;
  }
  function sec(parent, head) {
    var s = el('div', 'pn-d-sec');
    if (head) s.appendChild(el('div', 'pn-d-sec-head', head));
    parent.appendChild(s);
    return s;
  }
  function line(parent, label, value) {
    var d = el('div', 'pn-d-line');
    d.appendChild(el('span', 'pn-d-label', label));
    d.appendChild(el('span', 'pn-d-val', value));
    parent.appendChild(d);
    return d;
  }
  function note(parent, text) {
    var n = el('div', 'pn-d-note', text);
    parent.appendChild(n);
    return n;
  }
  function sevDot(sev) {
    var cls = { critical: 'sev-critical', high: 'sev-high', moderate: 'sev-medium', medium: 'sev-medium', low: 'sev-low' }[String(sev || '').toLowerCase()] || 'sev-none';
    var d = el('span', 'dot ' + cls);
    d.title = sev || '';
    return d;
  }
  /* One event/report row: severity dot, title, and a mono meta line
     (when · source · domain/score — only the parts that exist). */
  function evRow(parent, e, metaBits) {
    var row = el('div', 'pn-d-ev');
    row.appendChild(sevDot(e.severity));
    var body = el('div', 'pn-d-ev-body');
    body.appendChild(el('div', 'pn-d-ev-title', e.title || '(untitled)'));
    var bits = [];
    if (e.time) bits.push(fmtDateTime(e.time));
    if (e.source) bits.push(String(e.source));
    (metaBits || []).forEach(function (b) { if (b) bits.push(b); });
    if (bits.length) body.appendChild(el('div', 'pn-d-ev-meta', bits.join(' · ')));
    row.appendChild(body);
    parent.appendChild(row);
    return row;
  }
  return {
    el: el, fmtDate: fmtDate, fmtDateTime: fmtDateTime,
    hasBoardMap: hasBoardMap, fly: fly, mapButton: mapButton,
    activateSection: activateSection, shell: shell, sec: sec,
    line: line, note: note, evRow: evRow,
  };
})();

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
      stats.topCountry ? ('instability score ' + (stats.topCountry.score != null ? stats.topCountry.score : stats.topCountry.heat)) : 'no posture data'));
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
        var heat = el('span', 'pn-risk-risk-heat ' + bandClass(r.band), String(r.score != null ? r.score : (r.heat != null ? r.heat : '')));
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
// D1 (2027-01-01): a row click opens the country's in-panel detail — the
// score's actual drivers, the events behind the 24h count, the posture
// assessment and what set it, posture-change history, and cross-links to
// the same country in Groups / Predict. The merged country page remains
// one tap further, as a button inside the detail (not in the demo, where
// that page is not part of the snapshot).
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};
  var K = window.CIPanelKit;
  var lastRoot = null, lastPayload = null, crossCache = null;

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

  function renderList(root) {
    var p = (lastPayload && lastPayload.body) ? lastPayload.body : (lastPayload || {});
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

      // D3: thin-basis disclosure line — present only when the server
      // attached one (floor-driven or near-empty evidence base).
      if (c.basisLine) row.appendChild(el('div', 'pn-inst-basis', c.basisLine));

      // D1: the row opens this country's detail, in-panel.
      if (c.country) {
        row.classList.add('pn-clickable');
        row.title = 'Open the full record for ' + c.country;
        row.addEventListener('click', function () { renderDetail(root, c); });
      }

      list.appendChild(row);
    });
    wrap.appendChild(list);
    root.appendChild(wrap);
  }

  function crossPayloads() {
    if (crossCache) return crossCache;
    crossCache = Promise.all([
      fetch('/api/panels/groups').then(function (r) { return r.json(); }).catch(function () { return null; }),
      fetch('/api/panels/predictions').then(function (r) { return r.json(); }).catch(function () { return null; }),
    ]).then(function (rs) { return { groups: rs[0], predictions: rs[1] }; });
    return crossCache;
  }

  function renderDetail(root, c) {
    var det = c.detail || null;
    var wrap = K.shell(root, 'INSTABILITY', function () { renderList(root); });

    var titleRow = K.el('div', 'pn-d-titlerow');
    titleRow.appendChild(K.el('span', 'pn-d-title', String(c.country || '—')));
    titleRow.appendChild(K.el('span', 'pn-inst-score mono', String(c.score)));
    titleRow.appendChild(K.el('span', 'pn-inst-status',
      String(c.status || '').replace(/-/g, ' ') + ' · ' + (c.band || '')));
    wrap.appendChild(titleRow);
    var tr = TREND[c.trend] || TREND.steady;
    K.note(wrap, 'Trend ' + tr.arrow + ' ' + tr.word + ' · ' + (c.events24h || 0) + ' events in the last 24h');
    var mb = K.mapButton(c.lat, c.lon, 5);
    if (mb) wrap.appendChild(mb);

    if (!det) {
      K.note(wrap, 'The deeper record for ' + (c.country || 'this country') + ' is not carried in this panel snapshot — the score line above is all this build holds. The drivers, event list and posture reasoning appear once the panel data includes them.');
      countryPageButton(wrap, c);
      return;
    }

    // WHY THIS SCORE — the actual drivers, from the posture object's own
    // points, run through the published formula server-side.
    var sWhy = K.sec(wrap, 'WHY THIS SCORE');
    var maxContrib = 0;
    (det.drivers || []).forEach(function (d) { if (d.contribution > maxContrib) maxContrib = d.contribution; });
    (det.drivers || []).forEach(function (d) {
      var rowEl = K.el('div', 'pn-d-driver');
      var top = K.el('div', 'pn-d-driver-top');
      top.appendChild(K.el('span', 'pn-d-driver-name', d.label));
      top.appendChild(K.el('span', 'pn-d-driver-val mono',
        d.raw + ' ' + (d.unit || '') + ' · ≈' + d.contribution + ' pts'));
      rowEl.appendChild(top);
      var track = K.el('div', 'pn-d-track');
      var fill = K.el('div', 'pn-d-fill');
      fill.style.width = (maxContrib > 0 ? Math.round(100 * d.contribution / maxContrib) : 0) + '%';
      track.appendChild(fill);
      rowEl.appendChild(track);
      sWhy.appendChild(rowEl);
    });
    K.line(sWhy, 'Computed from signals', det.rawScore + ' / 100');
    if (det.floor) {
      K.line(sWhy, 'Posture floor — ' + String(det.floor.status || '').replace(/-/g, ' '),
        det.floor.value + (det.floor.applied ? ' · THE FLOOR SETS THIS SCORE' : ' · below the computed score, not binding'));
    }
    K.line(sWhy, 'Final score', String(c.score));
    K.note(sWhy, 'Driver points are leave-one-out: how far the computed score would fall without that one signal. Noisy-OR shares overlap, so they do not sum to the total.');

    // POSTURE — the assessment and what set it, in the layer's own words.
    var po = det.posture || {};
    var sPo = K.sec(wrap, 'POSTURE');
    K.line(sPo, 'Assessed', String(po.status || '').replace(/-/g, ' '));
    if (po.computedStatus && po.computedStatus !== po.status) {
      K.line(sPo, 'Computed', String(po.computedStatus).replace(/-/g, ' ') + ' — display overridden');
    }
    if (po.override) {
      K.line(sPo, 'Override', String(po.override.status || '').replace(/-/g, ' ') +
        (po.override.reason ? ' — ' + po.override.reason : ''));
    }
    if (po.rule) K.line(sPo, 'What set it', po.rule);
    if (po.since) K.line(sPo, 'In place since', K.fmtDate(po.since));
    if (po.stress) {
      K.line(sPo, 'Economic stress', po.stress.flag
        ? String(po.stress.level || 'flagged') + ' (' + po.stress.points + ' pts)'
        : 'none flagged');
    }
    if (po.counts) {
      K.line(sPo, 'Reporting volume', po.counts.events7d + ' events / 7d · ' +
        po.counts.forceMovements + ' force movements · ' + po.counts.statements +
        ' official statements · ' + po.counts.militaryPrep + ' military-prep indicators');
    }

    // EVENTS — the list behind the 24h count.
    var sEv = K.sec(wrap, 'EVENTS — LAST 24 HOURS');
    var evList = det.events24hList || [];
    if (evList.length) {
      evList.forEach(function (e) { K.evRow(sEv, e, [e.domain]); });
      if ((c.events24h || 0) > evList.length) {
        K.note(sEv, 'Showing the latest ' + evList.length + ' held in the live event window; the posture count of ' + c.events24h + ' covers the full 24 hours across all feeds.');
      }
    } else {
      K.note(sEv, 'No events for ' + (c.country || 'this country') + ' in the live event window for the last 24 hours' +
        ((c.events24h || 0) > 0 ? ' — the posture count of ' + c.events24h + ' was computed over the full feed set, which the window no longer holds in full.' : '.'));
    }

    // TOP EVIDENCE — what the posture layer itself cites.
    var ev = det.evidence || {};
    var sTop = K.sec(wrap, 'TOP EVIDENCE — 7 DAYS');
    function evLines(items, domainWord) {
      (items || []).forEach(function (e) {
        K.evRow(sTop, e, [
          typeof e.score === 'number' ? 'score ' + e.score : null,
          e.grades ? 'graded ' + e.grades : null,
          e.corroborators ? e.corroborators + ' corroborator' + (e.corroborators === 1 ? '' : 's') : null,
          domainWord || e.domain,
        ]);
      });
    }
    if ((ev.events || []).length) evLines(ev.events);
    else K.note(sTop, 'The posture layer cites no top evidence for this country in the current window.');
    if ((ev.forceMovements || []).length) {
      sTop.appendChild(K.el('div', 'pn-d-minihead', 'FORCE MOVEMENTS'));
      evLines(ev.forceMovements, 'signals');
    }
    if ((ev.statements || []).length) {
      sTop.appendChild(K.el('div', 'pn-d-minihead', 'OFFICIAL STATEMENTS'));
      evLines(ev.statements, 'signals');
    }

    // HISTORY — posture changes from the retained change log. (No score
    // series is stored anywhere in the system; the changes are the trend
    // record that exists, and the detail says exactly that.)
    var sHist = K.sec(wrap, 'RECENT POSTURE CHANGES');
    if ((det.history || []).length) {
      det.history.forEach(function (hst) {
        var rowEl = K.el('div', 'pn-d-ev');
        var body = K.el('div', 'pn-d-ev-body');
        body.appendChild(K.el('div', 'pn-d-ev-title',
          String(hst.from || '').replace(/-/g, ' ') + ' → ' + String(hst.to || '').replace(/-/g, ' ')));
        var bits = [];
        if (hst.ts) bits.push(K.fmtDateTime(hst.ts));
        if (hst.reason) bits.push(hst.reason);
        else if (hst.rule) bits.push(hst.rule);
        if (bits.length) body.appendChild(K.el('div', 'pn-d-ev-meta', bits.join(' · ')));
        rowEl.appendChild(body);
        sHist.appendChild(rowEl);
      });
      K.note(sHist, 'The trend arrow on the leaderboard is the 24h pace against the prior daily rate. No per-country score series is stored — this change log is the history the system keeps.');
    } else {
      K.note(sHist, 'No posture changes for ' + (c.country || 'this country') + ' in the retained change log, and no score series is stored — the trend arrow (24h pace vs the prior daily rate) is the only trend record.');
    }

    // STORIES naming / located in this country.
    if ((det.stories || []).length) {
      var sSt = K.sec(wrap, 'STORY THREADS');
      det.stories.forEach(function (s) {
        K.evRow(sSt, { title: s.title, time: s.lastSeen, severity: null },
          [s.updates ? s.updates + ' updates' : null]);
      });
    }

    // CROSS-LINKS — the same country in the Brief's other sections, from
    // those panels' own payloads. Sections render only when they have
    // something real to point at.
    var sX = K.sec(wrap, 'ALSO IN THIS BRIEF');
    var xNote = K.note(sX, 'Checking the Groups and Predict sections for ' + (c.country || 'this country') + '…');
    crossPayloads().then(function (xp) {
      var built = 0;
      sX.textContent = '';
      sX.appendChild(K.el('div', 'pn-d-sec-head', 'ALSO IN THIS BRIEF'));
      var gp = xp.groups && ((xp.groups.body) || xp.groups);
      var gCountry = gp && Array.isArray(gp.countries)
        ? gp.countries.find(function (x) { return x.country === c.country; }) : null;
      if (gCountry) {
        var reported = (gCountry.groups || []).filter(function (g) { return g.presence === 'reported'; });
        reported.forEach(function (g) {
          var xr = K.el('div', 'pn-d-xlink');
          xr.appendChild(K.el('span', 'pn-d-xlink-main', 'GROUPS · ' + g.name));
          xr.appendChild(K.el('span', 'pn-d-xlink-sub', g.reports30d + ' reports / 30d'));
          xr.title = 'Open ' + g.name + ' in the Groups section';
          xr.addEventListener('click', function () {
            K.activateSection(root, 'groups');
            if (window.CIBriefDetail.openGroup) window.CIBriefDetail.openGroup(c.country, g.id);
          });
          sX.appendChild(xr);
          built++;
        });
        var refOnly = (gCountry.groups || []).length - reported.length;
        if (refOnly > 0) K.note(sX, refOnly + ' further group' + (refOnly === 1 ? ' is' : 's are') + ' listed for ' + c.country + ' by reference only — see the Groups section.');
      }
      var pp = xp.predictions && ((xp.predictions.body) || xp.predictions);
      if (pp) {
        var calls = (pp.systemCalls || []).filter(function (s) { return s.place === c.country; });
        calls.forEach(function (s) {
          var xr = K.el('div', 'pn-d-xlink');
          xr.appendChild(K.el('span', 'pn-d-xlink-main', 'PREDICT · ' + (s.thread || 'System call')));
          xr.appendChild(K.el('span', 'pn-d-xlink-sub',
            (typeof s.prob === 'number' ? Math.round(s.prob * 100) + '% · ' : '') + (s.claim || '')));
          xr.title = 'Open this system call in the Predict section';
          xr.addEventListener('click', function () {
            K.activateSection(root, 'predictions');
            if (window.CIBriefDetail.openPrediction) window.CIBriefDetail.openPrediction(s.forecastId);
          });
          sX.appendChild(xr);
          built++;
        });
        var mkts = (pp.cards || []).filter(function (cd) {
          return (cd.relevance || []).indexOf(c.country) >= 0;
        });
        mkts.slice(0, 3).forEach(function (cd) {
          K.line(sX, 'Tracked market · ' + (cd.platform || ''), cd.question || '');
        });
        if (mkts.length) built++;
      }
      if (!built) {
        K.note(sX, 'Nothing else in this Brief names ' + (c.country || 'this country') + ' — no groups reported there in the last 30 days and no system calls placed on it.');
      }
    });

    countryPageButton(wrap, c);
  }

  function countryPageButton(wrap, c) {
    // The merged country page is a production surface; the demo snapshot
    // does not carry it, so the door is only drawn where it can work.
    if (!c.country) return;
    if (/\/demo\//.test(window.location.pathname)) return;
    var b = K.el('button', 'pn-d-mapbtn', 'OPEN FULL COUNTRY PAGE →');
    b.type = 'button';
    b.addEventListener('click', function () {
      location.href = '/country.html?c=' + encodeURIComponent(c.country) + '&sys=ci';
    });
    wrap.appendChild(b);
  }

  window.CIPanels['instability'] = {
    title: 'Country Instability',
    render: function (root, payload) {
      lastRoot = root; lastPayload = payload;
      renderList(root);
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

  // D1 drill-in state (2027-01-01): the live render registers its body +
  // opener here so CIBriefDetail.openGroup can drive it from another
  // panel (the Instability detail's cross-links).
  var liveBody = null, liveOpen = null;
  // Last rendered section/select, kept for parity with the instability
  // module's lastRoot/lastPayload pattern. Declared here (fix lane 1,
  // P-1): the render below assigns these, and under 'use strict' the
  // undeclared assignment threw "lastSection is not defined", killing
  // the whole Groups tab (and the instability cross-link into it).
  var lastSection = null, lastSel = null;
  if (window.CIBriefDetail) {
    window.CIBriefDetail.openGroup = function (countryName, groupId) {
      if (!liveBody || !liveOpen) return;
      var countries = Array.isArray(liveBody.countries) ? liveBody.countries : [];
      for (var i = 0; i < countries.length; i++) {
        if (countries[i].country !== countryName) continue;
        var gs = countries[i].groups || [];
        for (var j = 0; j < gs.length; j++) {
          if (gs[j].id === groupId) { liveOpen(countries[i], gs[j]); return; }
        }
      }
    };
  }

  window.CIPanels['groups'] = {
    title: 'Groups Reported by Region',

    render: function (root, payload) {
      var p = (payload && payload.body) ? payload.body : (payload || {});
      liveBody = p;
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

          // D1: a reported group opens its own record — the individual
          // reports behind the counts. Reference-only rows stay rows:
          // there is no report record behind them to open.
          if (g.presence === 'reported') {
            row.classList.add('pn-clickable');
            row.title = 'Open the reports for ' + (g.name || 'this group');
            row.addEventListener('click', function (e) {
              if (e.target.closest && e.target.closest('a,button,select')) return;
              renderGroupDetail(c, g);
            });
          }

          section.appendChild(row);
        });
      }

      // D1 group detail — everything the payload holds for one group in
      // one country: presence, the recent reports themselves, threads,
      // admin areas, and the same group on file in other countries.
      function renderGroupDetail(c, g) {
        var K = window.CIPanelKit;
        var wrap = K.shell(section, 'GROUPS — ' + String(c.country || '').toUpperCase(),
          function () { renderCountry(c); });

        var titleRow = K.el('div', 'pn-d-titlerow');
        titleRow.appendChild(K.el('span', 'pn-d-title', String(g.name || '—')));
        titleRow.appendChild(K.el('span', 'pn-grp-type', String(g.type || '')));
        (g.designations || []).forEach(function (d) {
          titleRow.appendChild(K.el('span', 'pn-grp-desig', String(d)));
        });
        wrap.appendChild(titleRow);
        if (g.description) K.note(wrap, String(g.description));

        var sPres = K.sec(wrap, 'PRESENCE — ' + String(c.country || '').toUpperCase());
        K.line(sPres, 'Reports, last 30 days', String(g.reports30d != null ? g.reports30d : '—'));
        K.line(sPres, 'Reports, last 7 days', String(g.reports7d != null ? g.reports7d : '—'));
        K.line(sPres, 'Latest report', g.lastReported ? (fmtDate(g.lastReported) || '—') : '—');
        if (g.adminAreas && g.adminAreas.length) {
          K.line(sPres, 'Admin areas named', g.adminAreas.join(', '));
        }

        var sRep = K.sec(wrap, 'RECENT REPORTS');
        var recent = Array.isArray(g.recentReports) ? g.recentReports : null;
        if (recent && recent.length) {
          recent.forEach(function (r) {
            K.evRow(sRep, { title: r.title, time: r.at, severity: null }, [r.source]);
          });
          if (typeof g.reports30d === 'number' && g.reports30d > recent.length) {
            K.note(sRep, 'Showing the ' + recent.length + ' most recent of ' + g.reports30d + ' reports in the 30-day window.');
          }
        } else if (recent) {
          K.note(sRep, 'No individual report lines are held for this group in the current window.');
        } else {
          K.note(sRep, g.reports30d + ' reports counted in the last 30 days — the individual report lines are not carried in this panel snapshot.');
        }

        if ((g.stories || []).length) {
          var sTh = K.sec(wrap, 'STORY THREADS');
          g.stories.forEach(function (s) {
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
            sTh.appendChild(srow);
          });
        }

        var others = [];
        (p.countries || []).forEach(function (oc) {
          if (oc.country === c.country) return;
          (oc.groups || []).forEach(function (og) {
            if (og.id === g.id) others.push({ country: oc.country, obj: oc, g: og });
          });
        });
        if (others.length) {
          var sOth = K.sec(wrap, 'ALSO ON FILE IN');
          others.forEach(function (o) {
            var xr = K.el('div', 'pn-d-xlink');
            xr.appendChild(K.el('span', 'pn-d-xlink-main', o.country));
            xr.appendChild(K.el('span', 'pn-d-xlink-sub',
              o.g.presence === 'reported' ? o.g.reports30d + ' reports / 30d' : 'reference only'));
            xr.title = 'Open ' + (g.name || 'this group') + ' in ' + o.country;
            xr.addEventListener('click', function () {
              sel.value = o.country;
              renderCountry(o.obj);
              if (o.g.presence === 'reported') renderGroupDetail(o.obj, o.g);
            });
            sOth.appendChild(xr);
          });
        }
      }

      liveOpen = function (countryObj, groupObj) {
        sel.value = countryObj.country;
        renderCountry(countryObj);
        renderGroupDetail(countryObj, groupObj);
      };

      renderCountry(selected);
      sel.addEventListener('change', function () {
        var c = null;
        for (var i = 0; i < countries.length; i++) {
          if (countries[i].country === sel.value) { c = countries[i]; break; }
        }
        if (c) renderCountry(c);
      });
      lastSection = section; lastSel = sel;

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
    /* Relative time (fix lane 1, T-2): story.ageMin was computed by the
       server against ITS build time, so a snapshot payload read "1m ago"
       forever. When the payload carries an as-of, ages are recomputed
       against that as-of — the snapshot's own clock — never the
       visitor's now. Live payloads (as-of ≈ now) are unaffected. */
    var payloadAsOf = payload && payload.asOf ? Date.parse(payload.asOf) : null;
    function relTime(story) {
      var ageMin = story.ageMin;
      if (payloadAsOf && story.time) {
        var t = Date.parse(story.time);
        if (isFinite(t)) ageMin = Math.max(0, Math.round((payloadAsOf - t) / 60000));
      }
      if (ageMin == null) return story.time ? new Date(story.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      if (ageMin < 60) return ageMin + 'm ago';
      if (ageMin < 1440) return Math.floor(ageMin / 60) + 'h ' + (ageMin % 60) + 'm ago';
      return Math.floor(ageMin / 1440) + 'd ago';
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
      // D2: a failed platform stays named in the header even when other
      // platforms produced items — a dead source must not hide behind a
      // healthy section. (Unconfigured platforms are named in the empty
      // state below; with items present their 0/0 stat bit suffices.)
      var bpHead = body.byPlatform || {};
      Object.keys(bpHead).forEach(function (k) {
        var p = bpHead[k];
        if (p.status === 'error') head.appendChild(el('div', 'pn-soc-down', (p.label || k).toUpperCase() + ' UNREACHABLE' + (p.note ? ' — ' + p.note : '')));
      });
      root.appendChild(head);

      var items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) {
        // Honest empty state, per source: a platform whose pull failed is
        // named with its error; a platform that answered but passed nothing
        // is a bar outcome, not an outage. Never dress either as the other.
        var bp = body.byPlatform || {};
        var down = Object.keys(bp).filter(function (k) { return bp[k].status === 'error'; });
        for (var d = 0; d < down.length; d++) {
          var dp = bp[down[d]];
          root.appendChild(el('div', 'pn-soc-down', (dp.label || down[d]).toUpperCase() + ' UNREACHABLE' + (dp.note ? ' — ' + dp.note : '')));
        }
        // D3: an unconfigured platform (empty curated list) is named as
        // such — "nothing pulled yet" falsely implied a working intake
        // with a quiet window when nothing was configured to pull at all.
        var unconf = Object.keys(bp).filter(function (k) { return bp[k].status === 'unconfigured'; });
        for (var u2 = 0; u2 < unconf.length; u2++) {
          var up = bp[unconf[u2]];
          root.appendChild(el('div', 'pn-soc-down', (up.label || unconf[u2]).toUpperCase() + ' NOT CONFIGURED' + (up.note ? ' — ' + up.note : '')));
        }
        var emptyMsg = (t.pulled || 0) > 0
          ? (t.pulled + ' pulled in the current window — none cleared the bar. The bar is deliberate: raw timelines never render here.')
          : (unconf.length && unconf.length === Object.keys(bp).length)
            ? 'No social sources are configured — the curated intake list is empty, so nothing is pulled. This is a configuration state, not a quiet news window.'
            : 'Nothing pulled in the current window yet.';
        root.appendChild(el('div', 'pn-soc-empty', emptyMsg));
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
      if (body.methodology) root.appendChild(el('div', 'pn-soc-method pn-soc-foot', body.methodology));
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
// D1 (2027-01-01): every card and row opens an in-panel detail view —
// the records behind its counts (warnings / disruptions / archive
// incidents as actual lists), the score's own arithmetic, this strait's
// own coverage statement, and a show-on-map flight. Back returns here.
(function () {
  'use strict';
  window.CIPanels = window.CIPanels || {};
  var K = window.CIPanelKit;
  var lastRoot = null, lastPayload = null;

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
    // D3: the full coverage explanation is stated ONCE in the panel header;
    // cards/rows carry the short label only (was: the full sentence repeated
    // on all 13 cards).
    return c.coverageShort || 'No live AIS coverage here';
  }
  function incidentsText(c) {
    // D3: the count is reported events from the archive, NOT vessel
    // crossings — the basis rides with the number so the two can't be
    // confused (the server also ships the long-form incidentsBasis).
    if (typeof c.incidents7d === 'number') return c.incidents7d + ' reported events in last 7d' + (c.incidentsBasisShort && /neighbor-country/.test(c.incidentsBasisShort) ? ' (neighbor-country match)' : '');
    if (typeof c.incidentsWindow === 'number') return c.incidentsWindow + ' in current window (archive unavailable)';
    return '—';
  }
  function openable(node, c) {
    node.classList.add('pn-clickable');
    node.title = 'Open the full record for ' + (c.name || c.id || 'this chokepoint');
    node.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a,button')) return; // CrossTile chips keep their own tap
      if (lastRoot) renderDetail(lastRoot, c);
    });
    return node;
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
    return openable(card, c);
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
    return openable(row, c);
  }

  function renderList(root) {
    const body = (lastPayload && lastPayload.body) || lastPayload || {};
    const list = Array.isArray(body.chokepoints) ? body.chokepoints : [];
    root.textContent = '';

    const head = document.createElement('div');
    head.className = 'pn-choke-head';
    const covered = typeof body.coveredCount === 'number' ? body.coveredCount : list.filter(c => c.crossings).length;
    const total = typeof body.total === 'number' ? body.total : list.length;
    head.textContent = covered + ' of ' + total + ' chokepoints have live AIS coverage — crossings shown only where a real vessel layer covers the water.';
    root.appendChild(head);

    if (body.asOf) {
      const asof = document.createElement('div');
      asof.className = 'pn-choke-asof mono';
      asof.textContent = 'as of ' + window.CIHumanTime(body.asOf);
      root.appendChild(asof);
    }

    list.forEach((c, idx) => { root.appendChild(idx < 5 ? expandedCard(c) : compactRow(c)); });
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'pn-choke-empty';
      empty.textContent = 'No chokepoint data in this payload.';
      root.appendChild(empty);
    }
  }

  function evList(secEl, items, emptyText, metaFn) {
    if (!items || !items.length) { K.note(secEl, emptyText); return; }
    items.forEach(function (e) { K.evRow(secEl, e, metaFn ? metaFn(e) : null); });
  }

  function renderDetail(root, c) {
    const det = c.detail || null;
    const wrap = K.shell(root, 'CHOKEPOINTS', function () { renderList(root); });

    const titleRow = K.el('div', 'pn-d-titlerow');
    titleRow.appendChild(K.el('span', 'pn-d-title', c.name || c.id || '—'));
    const wt = warTag(c); if (wt) titleRow.appendChild(wt);
    titleRow.appendChild(chip(c));
    wrap.appendChild(titleRow);
    const mb = K.mapButton(c.lat, c.lon, 7);
    if (mb) wrap.appendChild(mb);
    if (c.note) K.note(wrap, c.note);

    // The score's own arithmetic — the published definition, applied.
    const sScore = K.sec(wrap, 'DISRUPTION SCORE — HOW IT ADDS UP');
    if (det && det.scoreParts) {
      const sp = det.scoreParts;
      K.line(sScore, 'Warnings — ' + (c.warnings || 0) + ' × 12 (cap 36)', String(sp.warnings));
      K.line(sScore, 'Disruptions — ' + (c.disruptions || 0) + ' × 10 (cap 30)', String(sp.disruptions));
      const incN = typeof c.incidents7d === 'number' ? c.incidents7d : c.incidentsWindow;
      K.line(sScore, 'Incidents — ' + (incN != null ? incN : '—') + ' × 2 (cap 20)', String(sp.incidents));
      K.line(sScore, 'War zone', sp.warZone ? '+20' : '0');
      K.line(sScore, 'Total', String(c.disruptionScore != null ? c.disruptionScore : '—') + ' · ' + (c.band || 'normal'));
    } else {
      K.note(sScore, 'The score breakdown is not carried in this panel snapshot — the total above is all this build holds for ' + (c.name || 'this strait') + '.');
    }
    if (c.warZone && c.warZoneBasis) K.line(sScore, 'War basis', c.warZoneBasis);

    // Crossings — this strait's own coverage statement, never the generic one.
    const sCross = K.sec(wrap, 'CROSSINGS');
    if (c.crossings) {
      K.line(sCross, 'Vessels in view now', String(c.crossings.inViewNow));
      Object.keys(c.crossings.byClass || {}).sort().forEach(function (k) {
        K.line(sCross, '· ' + k, String(c.crossings.byClass[k]));
      });
      K.line(sCross, 'Source', c.crossings.basis || 'live AIS');
      K.note(sCross, 'No transit series is stored for any strait — the vessel layer is a live snapshot, so vessels in view now is the only crossings unit this system can honestly publish. A 24-hour transit count is not published rather than estimated.');
    } else {
      K.note(sCross, c.coverageNote || 'No live AIS coverage for this water.');
      K.note(sCross, 'Warnings, disruptions and incidents below come from event reporting around the strait — they do not depend on AIS coverage.');
    }

    const radius = c.radiusKm != null ? c.radiusKm : '—';
    const sWarn = K.sec(wrap, 'WARNINGS — HIGH SEVERITY WITHIN ' + radius + ' KM');
    if (det) evList(sWarn, det.warningsList, 'No high or critical events within ' + radius + ' km of ' + (c.name || 'the strait') + ' in the current window.', function (e) { return [e.domain, typeof e.score === 'number' ? 'score ' + e.score : null]; });
    else K.note(sWarn, (c.warnings || 0) + ' warning(s) counted — the individual records are not carried in this panel snapshot.');

    const sDisr = K.sec(wrap, 'DISRUPTIONS — SHIPPING-RELEVANT');
    if (det) evList(sDisr, det.disruptionsList, 'No shipping-relevant disruptions in radius in the current window — no force/movement reporting and nothing matching the shipping terms (blockade, seizure, piracy, port closure…) near this strait.', function (e) { return [e.domain]; });
    else K.note(sDisr, (c.disruptions || 0) + ' disruption(s) counted — the individual records are not carried in this panel snapshot.');

    const sInc = K.sec(wrap, 'INCIDENTS — LAST 7 DAYS');
    if (det && det.incidentsList) {
      if (c.incidentsBasis) K.note(sInc, 'Basis: ' + c.incidentsBasis + '.');
      if (det.incidentsList.length) {
        det.incidentsList.forEach(function (e) {
          K.evRow(sInc, { title: e.title, time: e.time, severity: null },
            [e.country, e.basis === 'geo' ? 'in radius' : 'neighbour-country match']);
        });
        const incTotal = typeof c.incidents7d === 'number' ? c.incidents7d : null;
        if (incTotal != null && incTotal > det.incidentsList.length) {
          K.note(sInc, 'Showing the ' + det.incidentsList.length + ' most recent of ' + incTotal + ' incidents in the 7-day window.');
        }
      } else {
        K.note(sInc, 'No archive incidents matched this strait in the last 7 days.');
      }
    } else if (det) {
      K.note(sInc, c.incidentsBasis || 'The event archive is unavailable, so no 7-day incident list exists for this strait.');
    } else {
      K.note(sInc, incidentsText(c) + ' — the incident list is not carried in this panel snapshot.');
    }

    const sRel = K.sec(wrap, 'ALSO IN RADIUS');
    if (det) evList(sRel, det.relatedList, 'No other reporting inside the watch circle in the current window.', function (e) { return [e.domain]; });
    else if (c.topEvent && c.topEvent.title) K.note(sRel, 'Top event: ' + c.topEvent.title + (typeof c.topEvent.score === 'number' ? ' (' + c.topEvent.score + ')' : ''));
    else K.note(sRel, 'Related reporting is not carried in this panel snapshot.');

    if (det && det.neighborsDetail && det.neighborsDetail.length) {
      const sNb = K.sec(wrap, 'NEIGHBOURS — ASSESSED POSTURE');
      det.neighborsDetail.forEach(function (nb) {
        K.line(sNb, nb.name, nb.status ? String(nb.status).replace(/-/g, ' ') : 'no posture on file');
      });
    }
  }

  window.CIPanels['chokepoints'] = {
    title: 'Supply Chain — Chokepoints',
    render: function (el, payload) {
      lastRoot = el; lastPayload = payload;
      renderList(el);
    },
  };
})();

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

  // D1 drill-in state (2027-01-01).
  var K = window.CIPanelKit;
  var lastRoot = null, lastPayload = null;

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
      if(c.ourCall.basisLine) call.appendChild(el('div', 'pn-pred-basis', c.ourCall.basisLine));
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

    // D1: a card carrying a system call opens the full call record. The
    // claim keeps its own expand toggle (guarded below).
    if (c.ourCall && c.ourCall.forecastId) {
      card.classList.add('pn-clickable');
      card.title = 'Open the full call record';
      card.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.pn-pred-claim,a,button')) return;
        renderCallDetail(lastRoot, c.ourCall, c);
      });
    }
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
    if(s.basisLine) call.appendChild(el('div', 'pn-pred-basis', s.basisLine));
    if(s.horizonText) call.appendChild(el('div', 'pn-pred-horizon', 'Horizon: ' + s.horizonText));
    card.appendChild(call);
    // D1: the standalone call opens its full record too.
    if (s.forecastId) {
      card.classList.add('pn-clickable');
      card.title = 'Open the full call record';
      card.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.pn-pred-claim,a,button')) return;
        renderCallDetail(lastRoot, s, null);
      });
    }
    return card;
  }

  function renderList(elm) {
    const body = (lastPayload && lastPayload.body) || lastPayload || {};
    const sysCalls = body.systemCalls || [];
    elm.textContent = '';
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
  }

  // D1: the full call record — everything the forecast engine stored for
  // this call. Fields an older snapshot doesn't carry fall back to the
  // card-level fields; a section with nothing behind it says so plainly.
  function renderCallDetail(root, call, marketCard) {
    if (!root || !call) return;
    const wrap = K.shell(root, 'PREDICT', function () { renderList(root); });

    const titleRow = K.el('div', 'pn-d-titlerow');
    titleRow.appendChild(K.el('span', 'pn-d-title', 'SYSTEM CALL'));
    if (typeof call.prob === 'number') {
      titleRow.appendChild(K.el('span', 'pn-pred-call-prob', Math.round(call.prob * 100) + '%'));
    }
    if (call.side) titleRow.appendChild(K.el('span', 'pn-pred-side pn-pred-side-' + String(call.side).toLowerCase(), call.side));
    wrap.appendChild(titleRow);
    if (call.thread) K.line(wrap, 'Thread', call.thread);
    if (call.place) K.line(wrap, 'Place', call.place);
    if (call.tracker) K.line(wrap, 'Tracker', call.tracker);

    const sClaim = K.sec(wrap, 'THE CALL');
    K.note(sClaim, call.claimFull || call.claim || '—');
    if (call.confidencePhrase) K.line(sClaim, 'Confidence', call.confidencePhrase);
    if (call.rationale) K.line(sClaim, 'Why', call.rationale);
    if (call.probabilityBasis) K.line(sClaim, 'Probability basis', call.probabilityBasis);

    const sWin = K.sec(wrap, 'WINDOW');
    if (call.horizonText || call.horizon) K.line(sWin, 'Horizon', call.horizonText || call.horizon);
    if (call.dueAt) K.line(sWin, 'Due', K.fmtDate(call.dueAt));
    if (call.issuedIso) K.line(sWin, 'Issued', K.fmtDateTime(call.issuedIso));
    if (call.status) K.line(sWin, 'Status', call.status);
    if (call.grade) {
      K.line(sWin, 'Grade', call.grade.outcome + (call.grade.gradedIso ? ' · graded ' + K.fmtDate(call.grade.gradedIso) : ''));
    } else if (call.status) {
      K.note(sWin, 'Not graded yet — grading happens against the falsifier once the horizon closes.');
    }

    const sFal = K.sec(wrap, 'WHAT WOULD PROVE IT WRONG');
    if (call.falsifier) K.note(sFal, call.falsifier);
    else K.note(sFal, 'No falsifier is recorded for this call in this snapshot.');

    const sEv = K.sec(wrap, 'EVIDENCE BEHIND THE CALL');
    if ((call.evidence || []).length) {
      call.evidence.forEach(function (e) { K.note(sEv, '— ' + e); });
    } else {
      K.note(sEv, 'The evidence list behind this call is not carried in this panel snapshot.');
    }
    if ((call.frameworks || []).length) {
      K.line(sEv, 'Frameworks applied', call.frameworks.join(' · '));
    }

    if (marketCard) {
      const sMkt = K.sec(wrap, 'MARKET REFERENCE — ' + String(marketCard.platform || '').toUpperCase());
      K.note(sMkt, marketCard.question || '');
      K.line(sMkt, 'Volume', fmtVol(marketCard.volume) + ' · closes ' + fmtDate(marketCard.closes));
      if (marketCard.lean) K.line(sMkt, 'Lean', marketCard.lean);
      if (marketCard.relevance && marketCard.relevance.length) {
        K.line(sMkt, 'Relevant to', marketCard.relevance.join(' · '));
      }
    }
  }

  if (window.CIBriefDetail) {
    window.CIBriefDetail.openPrediction = function (forecastId) {
      if (!lastRoot || !lastPayload) return;
      const body = (lastPayload && lastPayload.body) || lastPayload || {};
      const calls = Array.isArray(body.systemCalls) ? body.systemCalls : [];
      for (var i = 0; i < calls.length; i++) {
        if (calls[i].forecastId === forecastId) { renderCallDetail(lastRoot, calls[i], null); return; }
      }
      const cards = Array.isArray(body.cards) ? body.cards : [];
      for (var j = 0; j < cards.length; j++) {
        if (cards[j].ourCall && cards[j].ourCall.forecastId === forecastId) {
          renderCallDetail(lastRoot, cards[j].ourCall, cards[j]);
          return;
        }
      }
    };
  }

  window.CIPanels = window.CIPanels || {};
  window.CIPanels['predictions'] = {
    title: 'Predictions',
    render(elm, payload){
      lastRoot = elm; lastPayload = payload;
      renderList(elm);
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

    /* Probe-age honesty (fix lane 1, T-3): a "live" confirmation is only
       as current as its probe. When the newest probe behind this payload
       is hours old (a snapshot, or a stalled prober), the surface says
       WHEN it was confirmed and that it has not been re-checked since —
       it never presents a dated confirmation as happening now. Age is
       measured against the payload's own as-of when it carries one. */
    const probeClock = body.asOf ? Date.parse(body.asOf) : Date.now();
    function probeAgeH(c) {
      if (!c || !c.probedAt) return null;
      const t = Date.parse(c.probedAt);
      if (!isFinite(t) || !isFinite(probeClock)) return null;
      return Math.max(0, (probeClock - t) / 3600e3);
    }
    function probeStale(c) { const h = probeAgeH(c); return h != null && h > 6; }

    const head = document.createElement('div');
    head.className = 'pn-live-head';
    const liveCount = channels.filter(c => c.liveNow === true && !c.embedBlocked).length;
    const freshLive = channels.filter(c => c.liveNow === true && !c.embedBlocked && !probeStale(c)).length;
    head.textContent = freshLive > 0
      ? freshLive + ' of ' + channels.length + ' channels confirmed live at last probe.'
      : liveCount > 0
        ? liveCount + ' of ' + channels.length + ' channels were live at the last probe — that probe is dated (see the channel note); nothing here has been re-checked since.'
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
      note.textContent = c.liveNow === true && probeStale(c)
        ? 'Was live when probed ' + window.CIHumanTime(c.probedAt) + ' — not re-checked since, so it is not confirmed live now. Press play in the player to watch.'
        : c.liveNow === true
          ? 'Live confirmed ' + (c.probedAt ? window.CIHumanTime(c.probedAt) : 'at last probe') + '. Press play in the player to watch.'
          : 'STANDBY — no live stream confirmed' + (c.probedAt ? ' (last probe ' + window.CIHumanTime(c.probedAt) + ')' : '') + '. The player shows the channel\u2019s current stream if one is running.';
      status.appendChild(note);
    }

    function badge(c) {
      const b = document.createElement('span');
      if (c.embedBlocked) {
        b.className = 'pn-live-badge blocked';
        b.textContent = 'EMBED BLOCKED';
      } else if (c.liveNow === true && probeStale(c)) {
        b.className = 'pn-live-badge standby';
        b.textContent = 'LIVE AT LAST PROBE';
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
fetch('/api/tv?news=1&limit=160').then(r => (r.ok ? r.json() : null)).then(d => {
        /* This row is the WORLDWIDE news catalog (news-first, then name) —
           it is not scoped to the board's country, and it used to sit
           unlabeled under the country-scoped WATCH HERE block so its
           global chips contradicted that block's claim (walkthrough
           finding 9). It is now labeled as what it is, and duplicate
           catalog entries (e.g. "24 Horas" x3) are collapsed by name. */
        const seenNames = new Set();
        const chans = ((d && d.records) || []).filter(ch => {
          if (ch.play === 'dead') return false; // M2: a chip is a play control — health-dead channels never become chips
          const k = String(ch.name || ch.id || '').trim().toLowerCase();
          if (!k || seenNames.has(k)) return false;
          seenNames.add(k);
          return true;
        }).slice(0, 16);
        if (!chans.length) return;
        const row = document.createElement('div');
        row.className = 'ln-watch-row';
        const lab = document.createElement('span');
        lab.className = 'pn-live-status-note';
        lab.textContent = 'WATCH LIVE \u2014 WORLDWIDE NEWS (TV CATALOG):';
        row.appendChild(lab);
        chans.forEach(ch => {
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
      const st = document.createElement('span'); st.className = 'pn-nrg-sec-state ' + (sec.state === 'live' ? 'is-live' : sec.state === 'stale' ? 'is-stale' : 'is-gated');
      st.textContent = sec.state === 'live' ? 'LIVE' : sec.state === 'stale' ? 'STALE' : sec.state === 'error' ? 'UNAVAILABLE' : 'GATED';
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

  /* Photo URL repair (fix lane 1, P-2): some harvested records carry a
     mangled photoUrl — schemeless ("www.fbi.gov/…"), host-truncated
     (".fbi.gov/…", "/www.fbi.gov/…") or host-relative ("wanted/…") —
     which a browser resolves against this origin and kills, so every
     photo fell back to initials. Normalize anything recognisable to an
     absolute https URL before it reaches <img src>; a well-formed
     absolute URL passes through untouched. */
  function photoUrl(u) {
    if (typeof u !== 'string') return u;
    var s = u.trim();
    if (!s) return u;
    if (/^https?:\/\//i.test(s)) return s;
    if (s.indexOf('//') === 0) return 'https:' + s;
    s = s.replace(/^\/+/, '');
    if (/^www\./i.test(s)) return 'https://' + s;
    if (/^\.?fbi\.gov\//i.test(s)) return 'https://www.' + s.replace(/^\./, '');
    if (/^wanted\//i.test(s)) return 'https://www.fbi.gov/' + s;
    return u;
  }

  function recordRow(r) {
    var row = el('div', 'pn-wd-row');
    var photo = el('div', 'pn-wd-photo');
    if (r.photoUrl) {
      var img = document.createElement('img');
      img.src = photoUrl(r.photoUrl); img.alt = ''; img.loading = 'lazy';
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
