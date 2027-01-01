/* STRATEGY VIEW — the workshop (terminal evolution, Wave B rebuild,
   2026-12-29). Registers window.TERM_VIEWS.strategy. Everything the operator
   ordered for this tab lives here: build a strategy from the indicator
   catalog, save it to the library, backtest it (single / batch sweep /
   walk-forward), keep every run in History, compare runs, condense a
   strategy's history, import other tools' results, and deploy a saved
   strategy to a paper account.

   UI LAW (the operator): simple surface — symbol / timeframe / RUN stay on
   top; everything deep (risk, sizing, fees, batch, walk-forward) sits
   behind ADVANCED collapsibles.

   DATA CONTRACTS (Wave A routes, src/routes-terminal.js):
   - GET  /api/terminal/strategies · /strategy?id=|name=
     POST /api/terminal/strategies/save|update|delete
   - GET  /api/terminal/catalog (57 indicators; params carry
     default/min/max/step; outputs are the line names)
   - POST /api/terminal/backtest/run|batch · /backtest/walk-forward
   - GET  /api/terminal/runs · /runs/get?id=
     POST /api/terminal/runs/compare|condense|delete · /runs/monte-carlo
   - POST /api/terminal/import/preview|commit  {filename, dataBase64}
   - GET  /api/terminal/paper/accounts · /paper/deployments (+ writes)
   Strategy JSON is the canonical v2 of src/terminal/strategy-schema.js:
   { version:2, name, direction, entry/exit RuleSets of
   { logic, conditions:[{left,op,right}], groups:[RuleSet] }, risk,
   sizing, fees }. The server canonicalizes and validates; this view
   builds the same shape and surfaces typed errors verbatim.

   HARD RULE: the Ichimoku 'chikou' line is a displaced LOOKAHEAD line
   (the catalog says so) — it is excluded from every line dropdown in
   this view and can never become a condition operand here.

   No fake data: every number comes from an endpoint payload or is an
   honest empty/error state. Equity charts use the vendored Lightweight
   Charts (attribution logo stays ON). */
(function () {
  'use strict';

  window.TERM_VIEWS = window.TERM_VIEWS || {};

  // ------------------------------------------------------------ constants
  var OPERATORS = [
    ['gt', '>'], ['lt', '<'], ['gte', '≥'], ['lte', '≤'], ['eq', '='], ['neq', '≠'],
    ['crossesAbove', 'CROSSES ABOVE'], ['crossesBelow', 'CROSSES BELOW']
  ];
  var DIRECTIONS = ['long', 'short', 'both'];
  var PRICE_FIELDS = ['open', 'high', 'low', 'close'];
  var STOP_MODES = ['pct', 'atr', 'points'];
  var TARGET_MODES = ['pct', 'atr', 'points', 'rr'];
  var SIZING_MODES = [
    ['all-in', 'ALL-IN'], ['fixed-qty', 'FIXED QTY'], ['pct-equity', '% OF EQUITY'],
    ['fixed-cash', 'FIXED CASH'], ['risk-pct', 'RISK % (NEEDS STOP)']
  ];
  var RANK_BY = ['totalReturn', 'sharpe', 'cagr', 'winRate', 'maxDrawdown'];
  var WF_TEMPLATES = {
    'ma-cross': { label: 'MA CROSS', params: [
      { key: 'fast', label: 'FAST SMA', def: 50 }, { key: 'slow', label: 'SLOW SMA', def: 200 }],
      grids: [{ key: 'fast', def: '10, 20, 50' }, { key: 'slow', def: '100, 200, 300' }] },
    'price-ma': { label: 'PRICE vs MA', params: [
      { key: 'period', label: 'MA PERIOD', def: 200 }, { key: 'side', label: 'SIDE', def: 'above', options: ['above', 'below'] }],
      grids: [{ key: 'period', def: '50, 100, 200' }] },
    'rsi': { label: 'RSI HYSTERESIS', params: [
      { key: 'period', label: 'RSI PERIOD', def: 14 }, { key: 'oversold', label: 'OVERSOLD ≤', def: 30 }, { key: 'overbought', label: 'OVERBOUGHT ≥', def: 70 }],
      grids: [{ key: 'period', def: '7, 14, 21' }, { key: 'oversold', def: '20, 30' }, { key: 'overbought', def: '70, 80' }] }
  };
  var PALETTE = ['#2962ff', '#ff9a3c', '#089981', '#b26ae0', '#f23645', '#e6c229', '#4fc3f7', '#a1887f'];

  // INFO_PANEL — verbatim copy of src/terminal/import-core.js
  // INFO_PANEL (the module is the source of truth; copied exactly so
  // the panel can render without a file in hand).
  var IMPORT_INFO = {
    title: 'Importing backtest results',
    intro: 'Drag a results file here (or click to browse). Your file stays on this machine — it is parsed locally and saved into the terminal\'s run history.',
    formats: [
      { name: 'TradingView', detail: 'Strategy Tester → List of trades → Download (.csv). The file must contain both the entry and exit rows of each trade. The symbol is read from the file name, and you confirm it before saving. (The full-report .xlsx is not supported — use the List of trades .csv. TradingView only offers CSV export on its paid plans.)' },
      { name: 'Freqtrade', detail: 'The backtest-result-….zip from user_data/backtest_results (or the bare .json from older versions). Multi-pair results import as one run per pair.' },
      { name: 'MetaTrader 5', detail: 'Strategy Tester report saved as HTML (.html). Deals are paired into trades automatically; anything that can\'t be paired is listed for you before you save — never guessed.' },
      { name: 'MetaTrader 4', detail: 'Account History → Save as Report / Detailed Report (.htm). Net P&L is calculated as Profit + Commission + Taxes + Swap, because MetaTrader\'s Profit column excludes your costs.' },
      { name: 'QuantConnect', detail: 'The backtest results .json, or the exported trades .csv.' },
      { name: 'vectorbt', detail: 'A .csv saved from trades.records_readable.' },
      { name: 'Any other tool', detail: 'A .csv trade list: one row per closed trade with entry/exit times and prices (or one row per fill with a trade number and an entry/exit type). If we can\'t tell which column is which, you\'ll be asked to match them — we never guess.' }
    ],
    limits: 'Limits: 25 MB per file, up to 200,000 trades.',
    afterImport: 'After import: you get a preview first — format detected, trade count, date range, and anything that will be left out (open trades, deposits) with the reason. Nothing is saved until you confirm. Imported runs are labeled with their source everywhere they appear, and any statistic we had to derive (like the equity curve, which is rebuilt from trade exits) is labeled as derived.'
  };
  // Condense confirm copy — what the module keeps vs wipes
  // (src/terminal/backtest-runs.js condense contract, stated plainly).
  var CONDENSE_COPY = {
    kept: 'KEPT: the strategy\'s identity and hash, the total run count, the time span, per-symbol / asset-class / origin breakdowns, and aggregate statistics (mean, median, best and worst for every headline metric) — recomputed exactly from a per-run headline skeleton.',
    wiped: 'WIPED, PERMANENTLY: every folded run\'s individual trades, equity series, parameters and logs. A condensed record can no longer be opened as a run or compared. There is no undo.'
  };

  // ------------------------------------------------------------ helpers
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, dp) {
    if (!isNum(v)) return '—';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function money(v) {
    if (!isNum(v)) return '—';
    return (v < 0 ? '-$' : '$') + Number(Math.abs(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function moneyS(v) { return isNum(v) ? (v > 0 ? '+' : '') + money(v) : '—'; }
  function pctN(v, dp) { // value already in percent units (computeStats language)
    if (!isNum(v)) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(dp == null ? 2 : dp) + '%';
  }
  function fracPct(v, dp) { // fraction 0..1 -> percent text
    if (!isNum(v)) return '—';
    return (v * 100).toFixed(dp == null ? 1 : dp) + '%';
  }
  function cls(v) { return !isNum(v) ? '' : (v > 0 ? 'up' : v < 0 ? 'down' : ''); }
  function toDay(t) {
    if (t == null) return null;
    if (typeof t === 'number') {
      var ms = t > 1e11 ? t : t * 1000;
      var d = new Date(ms);
      return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
    var s = String(t);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var p = new Date(s);
    return isNaN(p.getTime()) ? null : p.toISOString().slice(0, 10);
  }
  function fmtWhen(t) {
    if (t == null) return '—';
    var d = new Date(typeof t === 'number' ? (t > 1e11 ? t : t * 1000) : t);
    return isNaN(d.getTime()) ? String(t) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function getPath(obj, path) {
    var parts = path.split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return null;
      cur = cur[Array.isArray(cur) ? parseInt(parts[i], 10) : parts[i]];
    }
    return cur;
  }
  function parentOf(obj, path) {
    var parts = path.split('.');
    var last = parts.pop();
    var cur = obj;
    for (var i = 0; i < parts.length; i++) cur = cur[Array.isArray(cur) ? parseInt(parts[i], 10) : parts[i]];
    return { parent: cur, key: Array.isArray(cur) ? parseInt(last, 10) : last };
  }
  function errText(r) {
    if (!r) return 'no response';
    if (typeof r.error === 'string') return r.error + (r.code ? ' [' + r.code + ']' : '');
    if (r.error && typeof r.error === 'object') return (r.error.message || 'error') + (r.error.code ? ' [' + r.error.code + ']' : '');
    return 'unexpected response';
  }
  function fileToBase64(file) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      var bin = '';
      var CH = 0x8000;
      for (var i = 0; i < bytes.length; i += CH) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
      }
      return btoa(bin);
    });
  }

  // ------------------------------------------------------------ the view
  var current = null;

  function mount(el, ctx) {
    if (current) current.destroy();
    ctx = ctx || {};
    var destroyed = false;

    var S = {
      catalog: [], catalogById: {},
      strategies: [], currentId: null, strategy: null,
      runs: [], runFilter: '',
      compareSel: {}, detailId: null, detailRun: null,
      deployments: [], accounts: [],
      batchRows: [], imp: null, wfType: 'ma-cross',
      charts: [], ros: []
    };

    function api(method, path, body) {
      if (typeof ctx.api === 'function') {
        return ctx.api('/api/terminal' + path, method === 'GET' ? undefined : { method: method, body: body });
      }
      return fetch('/api/terminal' + path, {
        method: method, headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: body != null ? JSON.stringify(body) : undefined
      }).then(function (r) { return r.json(); });
    }
    function symbol() {
      var s = null;
      if (typeof ctx.symbol === 'function') s = ctx.symbol();
      else if (typeof ctx.symbol === 'string') s = ctx.symbol;
      return (s || 'AAPL').toString().toUpperCase();
    }
    function q(sel) { return el.querySelector('[data-wb="' + sel + '"]'); }
    function qa(sel) { return Array.prototype.slice.call(el.querySelectorAll('[data-wb="' + sel + '"]')); }

    // ---------------------------------------------------------- skeleton
    el.innerHTML =
      '<div class="wb-wrap">' +
        '<section class="tpanel wb-panel">' +
          '<div class="tp-head"><span>STRATEGY LIBRARY</span><span class="tp-head-note" data-wb="lib-note">SAVED STRATEGIES · CANONICAL V2 · HASHED</span></div>' +
          '<div class="wb-libbar">' +
            '<select class="term-sel wb-libsel" data-wb="lib-sel"><option value="">LOADING…</option></select>' +
            '<input class="wb-in wb-libname" data-wb="lib-name" type="text" placeholder="STRATEGY NAME" autocomplete="off" spellcheck="false">' +
            '<button type="button" class="mini-btn" data-act="lib-new">NEW</button>' +
            '<button type="button" class="mini-btn" data-act="lib-save">SAVE</button>' +
            '<button type="button" class="mini-btn" data-act="lib-saveas">SAVE AS</button>' +
            '<button type="button" class="mini-btn" data-act="lib-rename">RENAME</button>' +
            '<button type="button" class="mini-btn wb-danger" data-act="lib-delete">DELETE</button>' +
          '</div>' +
          '<div class="wb-note" data-wb="lib-msg"></div>' +
        '</section>' +
        '<div class="wb-cols">' +
          '<div class="wb-col">' +
            '<section class="tpanel wb-panel">' +
              '<div class="tp-head"><span>BUILDER</span><span class="tp-head-note">CONDITIONS FROM THE 57-INDICATOR CATALOG</span></div>' +
              '<div class="wb-body">' +
                '<div class="wb-field"><label class="wb-lab">DIRECTION</label>' +
                  '<select class="term-sel wb-sel" data-wb="direction">' +
                    DIRECTIONS.map(function (d) { return '<option value="' + d + '">' + d.toUpperCase() + '</option>'; }).join('') +
                  '</select></div>' +
                '<div data-wb="builder"></div>' +
              '</div>' +
            '</section>' +
            '<section class="tpanel wb-panel">' +
              '<div class="tp-head"><span>ADVANCED — RISK · SIZING · FEES</span><span class="tp-head-note">OPTIONAL · DEFAULTS ARE SAFE</span></div>' +
              '<div class="wb-body" data-wb="advanced"></div>' +
            '</section>' +
          '</div>' +
          '<div class="wb-col">' +
            '<section class="tpanel wb-panel">' +
              '<div class="tp-head"><span>RUN</span><span class="tp-head-note">EVERY RUN IS SAVED TO HISTORY</span></div>' +
              '<div class="wb-body">' +
                '<div class="wb-runrow">' +
                  '<div class="wb-field"><label class="wb-lab">SYMBOL</label><input class="wb-in wb-sym" data-wb="run-symbol" type="text" autocomplete="off" spellcheck="false"></div>' +
                  '<div class="wb-field"><label class="wb-lab">TIMEFRAME</label><select class="term-sel wb-sel" data-wb="run-tf">' +
                    ['1d', '60m', '15m', '5m'].map(function (tf) { return '<option value="' + tf + '">' + tf.toUpperCase() + '</option>'; }).join('') + '</select></div>' +
                  '<div class="wb-field"><label class="wb-lab">CAPITAL $</label><input class="wb-in" data-wb="run-capital" type="number" value="10000" min="1" step="any"></div>' +
                  '<button type="button" class="mini-btn wb-runbtn" data-act="run-backtest">RUN BACKTEST</button>' +
                '</div>' +
                '<div class="wb-note" data-wb="run-msg"></div>' +
                '<details class="wb-adv"><summary>ADVANCED — BATCH SWEEP (PARAMETER SETS)</summary><div data-wb="batch"></div></details>' +
                '<details class="wb-adv"><summary>ADVANCED — WALK-FORWARD (TRAIN → TEST)</summary><div data-wb="walkforward"></div></details>' +
              '</div>' +
            '</section>' +
            '<section class="tpanel wb-panel">' +
              '<div class="tp-head"><span>RUN HISTORY</span><span class="tp-head-note" data-wb="hist-note"></span></div>' +
              '<div class="wb-body">' +
                '<div class="wb-histbar">' +
                  '<select class="term-sel wb-sel" data-wb="hist-filter"><option value="">ALL STRATEGIES</option></select>' +
                  '<button type="button" class="mini-btn" data-act="compare" data-wb="compare-btn" disabled>COMPARE (0)</button>' +
                  '<button type="button" class="mini-btn" data-act="hist-refresh">REFRESH</button>' +
                '</div>' +
                '<div data-wb="history"></div>' +
                '<div class="wb-condense" data-wb="condense"></div>' +
              '</div>' +
            '</section>' +
          '</div>' +
        '</div>' +
        '<section class="tpanel wb-panel" data-wb="compare-panel" hidden>' +
          '<div class="tp-head"><span>COMPARE</span><span class="tp-head-note">BEST PER METRIC HIGHLIGHTED · EQUITY OVERLAY</span></div>' +
          '<div class="wb-body" data-wb="compare"></div>' +
        '</section>' +
        '<section class="tpanel wb-panel" data-wb="detail-panel" hidden>' +
          '<div class="tp-head"><span>RUN DETAIL</span><span class="tp-head-note" data-wb="detail-note"></span></div>' +
          '<div class="wb-body" data-wb="detail"></div>' +
        '</section>' +
        '<div class="wb-cols">' +
          '<section class="tpanel wb-panel">' +
            '<div class="tp-head"><span>DEPLOYMENTS — PAPER LAB</span><span class="tp-head-note">IMMUTABLE SNAPSHOTS · PAPER ONLY</span></div>' +
            '<div class="wb-body" data-wb="deployments"></div>' +
          '</section>' +
          '<section class="tpanel wb-panel">' +
            '<div class="tp-head"><span>IMPORT RESULTS</span><span class="tp-head-note">TRADINGVIEW · FREQTRADE · METATRADER · QUANT CONNECT · CSV</span></div>' +
            '<div class="wb-body" data-wb="import"></div>' +
          '</section>' +
        '</div>' +
      '</div>';

    // ---------------------------------------------------------- charts
    function killCharts() {
      S.ros.forEach(function (ro) { try { ro.disconnect(); } catch (e) {} });
      S.ros = [];
      S.charts.forEach(function (c) { try { c.remove(); } catch (e) {} });
      S.charts = [];
    }
    function makeChart(host, seriesList) {
      // seriesList: [{data:[{time,value}], color, width, area?}]
      var LC = window.LightweightCharts;
      if (!LC || typeof LC.createChart !== 'function' || !host) return false;
      host.innerHTML = '';
      var chart = LC.createChart(host, {
        layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#d1d4dc',
          fontFamily: "'JetBrains Mono', monospace", fontSize: 11, attributionLogo: true },
        grid: { vertLines: { color: 'rgba(42,46,57,.55)' }, horzLines: { color: 'rgba(42,46,57,.55)' } },
        rightPriceScale: { borderColor: '#2a2e39' },
        timeScale: { borderColor: '#2a2e39', timeVisible: false },
        crosshair: { mode: 0 }
      });
      seriesList.forEach(function (s) {
        if (!s.data || !s.data.length) return;
        var ser = chart.addSeries(s.area ? LC.AreaSeries : LC.LineSeries, {
          color: s.color, lineWidth: s.width || 2, priceLineVisible: false, lastValueVisible: true,
          topColor: s.color + '55', bottomColor: s.color + '08'
        });
        ser.setData(s.data);
      });
      chart.timeScale().fitContent();
      S.charts.push(chart);
      var ro = new ResizeObserver(function () {
        if (destroyed) return;
        var r = host.getBoundingClientRect();
        if (r.width > 10 && r.height > 10) chart.applyOptions({ width: Math.floor(r.width), height: Math.floor(r.height) });
      });
      ro.observe(host);
      S.ros.push(ro);
      return true;
    }
    function seriesOf(points, key) {
      var byDay = {};
      (points || []).forEach(function (p) {
        if (!p) return;
        var day = toDay(p.t != null ? p.t : p.time);
        var v = key ? p[key] : p.equity;
        if (day && isNum(v)) byDay[day] = v;
      });
      return Object.keys(byDay).sort().map(function (d) { return { time: d, value: byDay[d] }; });
    }

    // ---------------------------------------------------------- builder model
    function specOf(id) { return S.catalogById[id] || null; }
    function defaultOperand(kind) {
      if (kind === 'price') return { kind: 'price', field: 'close' };
      if (kind === 'volume') return { kind: 'volume' };
      if (kind === 'value') return { kind: 'value', value: 0 };
      var spec = specOf('sma') || S.catalog[0];
      if (!spec) return { kind: 'value', value: 0 };
      var params = {};
      (spec.params || []).forEach(function (p) { params[p.key] = p.default; });
      var line = (spec.outputs || ['value']).filter(function (l) { return l !== 'chikou'; })[0];
      return { kind: 'indicator', name: spec.id, params: params, line: line };
    }
    function indOperand(id, periodOverride) {
      var spec = specOf(id);
      var op = defaultOperand('indicator');
      if (!spec) return op;
      op.name = spec.id;
      op.params = {};
      (spec.params || []).forEach(function (p) { op.params[p.key] = p.default; });
      if (periodOverride != null && op.params.period != null) op.params.period = periodOverride;
      op.line = (spec.outputs || ['value']).filter(function (l) { return l !== 'chikou'; })[0];
      return op;
    }
    function blankStrategy() {
      var fast = indOperand('sma', 50), slow = indOperand('sma', 200);
      var fast2 = indOperand('sma', 50), slow2 = indOperand('sma', 200);
      return {
        version: 2, name: 'Untitled strategy', direction: 'long',
        entry: { logic: 'all', conditions: [{ left: fast, op: 'crossesAbove', right: slow }], groups: [] },
        exit: { logic: 'all', conditions: [{ left: fast2, op: 'crossesBelow', right: slow2 }], groups: [] },
        risk: { stopLoss: null, takeProfit: null, trailing: null },
        sizing: { mode: 'all-in' },
        fees: { feePct: 0.0005, slippagePct: 0.0005 }
      };
    }
    S.strategy = blankStrategy();

    function operandHTML(op, path) {
      var kindSel = '<select class="term-sel wb-osel" data-opkind="' + path + '">' +
        ['indicator', 'price', 'volume', 'value'].map(function (k) {
          return '<option value="' + k + '"' + (op.kind === k ? ' selected' : '') + '>' + k.toUpperCase() + '</option>';
        }).join('') + '</select>';
      var inner = '';
      if (op.kind === 'indicator') {
        var spec = specOf(op.name);
        var indSel = '<select class="term-sel wb-osel" data-opind="' + path + '">' +
          S.catalog.map(function (c) {
            return '<option value="' + esc(c.id) + '"' + (op.name === c.id ? ' selected' : '') + '>' + esc(c.name || c.id) + '</option>';
          }).join('') + '</select>';
        var lines = spec ? (spec.outputs || []).filter(function (l) { return l !== 'chikou'; }) : [];
        var lineSel = lines.length > 1
          ? '<select class="term-sel wb-osel" data-opline="' + path + '">' + lines.map(function (l) {
              return '<option value="' + esc(l) + '"' + (op.line === l ? ' selected' : '') + '>' + esc(l.toUpperCase()) + '</option>';
            }).join('') + '</select>'
          : (lines.length ? '<span class="wb-oline">' + esc(lines[0].toUpperCase()) + '</span>' : '');
        var params = spec ? (spec.params || []).map(function (p) {
          var v = op.params && op.params[p.key] != null ? op.params[p.key] : p.default;
          return '<label class="wb-pfield">' + esc(p.label || p.key) +
            '<input class="wb-in wb-pin" type="number" data-opparam="' + path + '|' + esc(p.key) + '" value="' + v + '"' +
            (p.min != null ? ' min="' + p.min + '"' : '') + (p.max != null ? ' max="' + p.max + '"' : '') +
            ' step="' + (p.step != null ? p.step : 'any') + '"></label>';
        }).join('') : '';
        inner = indSel + lineSel + '<span class="wb-params">' + params + '</span>';
      } else if (op.kind === 'price') {
        inner = '<select class="term-sel wb-osel" data-opfield="' + path + '">' +
          PRICE_FIELDS.map(function (f) {
            return '<option value="' + f + '"' + (op.field === f ? ' selected' : '') + '>' + f.toUpperCase() + '</option>';
          }).join('') + '</select>';
      } else if (op.kind === 'value') {
        inner = '<input class="wb-in wb-pin" type="number" step="any" data-opvalue="' + path + '" value="' + (isNum(op.value) ? op.value : 0) + '">';
      } else {
        inner = '<span class="wb-oline">VOLUME</span>';
      }
      return '<span class="wb-operand">' + kindSel + inner + '</span>';
    }
    function condHTML(c, path) {
      return '<div class="wb-cond">' +
        operandHTML(c.left, path + '.left') +
        '<select class="term-sel wb-opsel" data-condop="' + path + '">' +
          OPERATORS.map(function (o) {
            return '<option value="' + o[0] + '"' + (c.op === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select>' +
        operandHTML(c.right, path + '.right') +
        '<button type="button" class="wb-x" data-act="del-cond" data-path="' + path + '" title="Remove condition">×</button>' +
      '</div>';
    }
    function rsHTML(rs, path, title, depth) {
      var conds = (rs.conditions || []).map(function (c, i) { return condHTML(c, path + '.conditions.' + i); }).join('');
      var groups = (rs.groups || []).map(function (g, i) { return rsHTML(g, path + '.groups.' + i, 'GROUP', depth + 1); }).join('');
      return '<div class="wb-rs">' +
        '<div class="wb-rs-head"><span class="wb-rs-title">' + title + '</span>' +
          '<label class="wb-lab">LOGIC <select class="term-sel wb-osel" data-rslogic="' + path + '">' +
            ['all', 'any'].map(function (l) {
              return '<option value="' + l + '"' + (rs.logic === l ? ' selected' : '') + '>' + (l === 'all' ? 'ALL (AND)' : 'ANY (OR)') + '</option>';
            }).join('') + '</select></label>' +
          (depth > 0 ? '<button type="button" class="wb-x" data-act="del-group" data-path="' + path + '" title="Remove group">×</button>' : '') +
        '</div>' +
        conds + groups +
        '<div class="wb-rs-add">' +
          '<button type="button" class="wb-add" data-act="add-cond" data-path="' + path + '">+ CONDITION</button>' +
          (depth < 7 ? '<button type="button" class="wb-add" data-act="add-group" data-path="' + path + '">+ GROUP</button>' : '') +
        '</div>' +
      '</div>';
    }
    function renderBuilder() {
      var st = S.strategy;
      q('direction').value = st.direction || 'long';
      q('lib-name').value = st.name || '';
      q('builder').innerHTML =
        rsHTML(st.entry, 'entry', 'ENTRY', 0) + rsHTML(st.exit, 'exit', 'EXIT', 0);
      renderAdvanced();
      renderBatch();
    }
    function legHTML(legKey, label, modes) {
      var leg = S.strategy.risk[legKey];
      var mode = leg ? leg.mode : '';
      var html = '<div class="wb-leg"><span class="wb-legname">' + label + '</span>' +
        '<select class="term-sel wb-osel" data-legmode="' + legKey + '">' +
          '<option value="">OFF</option>' +
          modes.map(function (m) { return '<option value="' + m + '"' + (mode === m ? ' selected' : '') + '>' + m.toUpperCase() + '</option>'; }).join('') +
        '</select>';
      if (leg) {
        html += '<label class="wb-pfield">VALUE<input class="wb-in wb-pin" type="number" step="any" min="0" data-legfield="' + legKey + '|value" value="' + (leg.value != null ? leg.value : '') + '"></label>';
        if (leg.mode === 'atr') {
          html += '<label class="wb-pfield">ATR PERIOD<input class="wb-in wb-pin" type="number" step="1" min="1" data-legfield="' + legKey + '|atrPeriod" value="' + (leg.atrPeriod != null ? leg.atrPeriod : 14) + '"></label>' +
            '<label class="wb-pfield">ATR MULT<input class="wb-in wb-pin" type="number" step="any" min="0" data-legfield="' + legKey + '|atrMult" value="' + (leg.atrMult != null ? leg.atrMult : '') + '" placeholder="= VALUE"></label>';
        }
        if (legKey === 'trailing') {
          html += '<label class="wb-pfield">ACTIVATION %<input class="wb-in wb-pin" type="number" step="any" min="0" data-legfield="trailing|activationPct" value="' + (leg.activationPct != null ? leg.activationPct : '') + '" placeholder="OPTIONAL"></label>';
        }
      }
      return html + '</div>';
    }
    function renderAdvanced() {
      var st = S.strategy;
      var sz = st.sizing || { mode: 'all-in' };
      var szField = '';
      if (sz.mode === 'fixed-qty') szField = '<label class="wb-pfield">QTY<input class="wb-in wb-pin" type="number" step="any" min="0" data-szfield="qty" value="' + (sz.qty != null ? sz.qty : '') + '"></label>';
      if (sz.mode === 'pct-equity') szField = '<label class="wb-pfield">% (0–100)<input class="wb-in wb-pin" type="number" step="any" min="0" max="100" data-szfield="pct" value="' + (sz.pct != null ? sz.pct : '') + '"></label>';
      if (sz.mode === 'fixed-cash') szField = '<label class="wb-pfield">CASH $<input class="wb-in wb-pin" type="number" step="any" min="0" data-szfield="cash" value="' + (sz.cash != null ? sz.cash : '') + '"></label>';
      if (sz.mode === 'risk-pct') szField = '<label class="wb-pfield">RISK % (0–100)<input class="wb-in wb-pin" type="number" step="any" min="0" max="100" data-szfield="riskPct" value="' + (sz.riskPct != null ? sz.riskPct : '') + '"></label>';
      q('advanced').innerHTML =
        '<details class="wb-adv" open><summary>RISK LEGS</summary>' +
          legHTML('stopLoss', 'STOP LOSS', STOP_MODES) +
          legHTML('takeProfit', 'TAKE PROFIT', TARGET_MODES) +
          legHTML('trailing', 'TRAILING STOP', STOP_MODES) +
          '<div class="wb-hint">Modes: % of entry · ATR multiple · raw points · take-profit also takes RR (R multiple). Risk-% sizing requires a stop loss.</div>' +
        '</details>' +
        '<details class="wb-adv"><summary>SIZING</summary><div class="wb-leg">' +
          '<select class="term-sel wb-osel" data-wb="sz-mode">' +
            SIZING_MODES.map(function (m) { return '<option value="' + m[0] + '"' + (sz.mode === m[0] ? ' selected' : '') + '>' + m[1] + '</option>'; }).join('') +
          '</select>' + szField +
        '</div></details>' +
        '<details class="wb-adv"><summary>FEES</summary><div class="wb-leg">' +
          '<label class="wb-pfield">FEE % / SIDE<input class="wb-in wb-pin" type="number" step="any" min="0" data-wb="fee-pct" value="' + ((st.fees ? st.fees.feePct : 0.0005) * 100) + '"></label>' +
          '<label class="wb-pfield">SLIPPAGE %<input class="wb-in wb-pin" type="number" step="any" min="0" data-wb="slip-pct" value="' + ((st.fees ? st.fees.slippagePct : 0.0005) * 100) + '"></label>' +
        '</div></details>' +
        '<details class="wb-adv"><summary>STRATEGY JSON (READ-ONLY)</summary><pre class="wb-json">' + esc(JSON.stringify(st, null, 1)) + '</pre></details>';
      var szSel = q('advanced').querySelector('[data-wb="sz-mode"]');
      if (szSel) szSel.addEventListener('change', function () {
        S.strategy.sizing = { mode: szSel.value };
        renderAdvanced();
      });
    }

    // ---------------------------------------------------------- library
    function libMsg(html) { q('lib-msg').innerHTML = html || ''; }
    function loadStrategies(selectId) {
      return api('GET', '/strategies').then(function (r) {
        if (destroyed) return;
        if (!Array.isArray(r)) { libMsg('<span class="err-note">LIBRARY UNREACHABLE — ' + esc(errText(r)) + '</span>'); return; }
        S.strategies = r;
        var sel = q('lib-sel');
        sel.innerHTML = '<option value="">— SELECT A SAVED STRATEGY —</option>' + r.map(function (s) {
          return '<option value="' + esc(s.id) + '"' + (S.currentId === s.id ? ' selected' : '') + '>' +
            esc(s.name) + ' · ' + esc(s.direction || '') + ' · ' + (s.conditionCount || 0) + ' cond</option>';
        }).join('');
        if (selectId) { sel.value = selectId; }
        renderDeployForm();
      });
    }
    function loadStrategy(id) {
      if (!id) return;
      api('GET', '/strategy?id=' + encodeURIComponent(id)).then(function (r) {
        if (destroyed) return;
        if (!r || r.error || !r.strategy) { libMsg('<span class="err-note">LOAD FAILED — ' + esc(errText(r)) + '</span>'); return; }
        S.currentId = r.id;
        S.strategy = clone(r.strategy);
        if (r.name) S.strategy.name = r.name;
        libMsg('LOADED <b>' + esc(r.name || '') + '</b> · hash ' + esc(String(r.strategyHash || '').slice(0, 12)) + '…');
        renderBuilder();
      });
    }
    function saveStrategy(asNew) {
      var st = clone(S.strategy);
      st.name = (q('lib-name').value || st.name || 'Untitled strategy').trim();
      S.strategy.name = st.name;
      var body, path;
      if (asNew || !S.currentId) { path = '/strategies/save'; body = { name: st.name, strategy: st, origin: 'ui' }; }
      else { path = '/strategies/update'; body = { id: S.currentId, name: st.name, strategy: st }; }
      libMsg('SAVING…');
      api('POST', path, body).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { libMsg('<span class="err-note">SAVE FAILED — ' + esc(errText(r)) + '</span>'); return; }
        var rec = r.record || r.strategy || r;
        if (rec && rec.id) S.currentId = rec.id;
        libMsg('SAVED <b>' + esc(st.name) + '</b>' + (asNew ? ' AS A NEW STRATEGY' : '') + ' · hash ' + esc(String((rec && rec.strategyHash) || '').slice(0, 12)) + '…');
        loadStrategies(S.currentId);
      });
    }
    var deleteArmed = false;
    function deleteStrategy(btn) {
      if (!S.currentId) { libMsg('<span class="err-note">NOTHING LOADED — select a saved strategy first.</span>'); return; }
      if (!deleteArmed) {
        deleteArmed = true;
        btn.textContent = 'CONFIRM DELETE?';
        setTimeout(function () { deleteArmed = false; btn.textContent = 'DELETE'; }, 3000);
        return;
      }
      deleteArmed = false;
      btn.textContent = 'DELETE';
      api('POST', '/strategies/delete', { id: S.currentId }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { libMsg('<span class="err-note">DELETE FAILED — ' + esc(errText(r)) + '</span>'); return; }
        libMsg('DELETED. The builder keeps its working copy — SAVE to store it again.');
        S.currentId = null;
        loadStrategies();
      });
    }

    // ---------------------------------------------------------- run panel
    function runBodyBase() {
      var sym = (q('run-symbol').value || symbol()).trim().toUpperCase();
      var cap = parseFloat(q('run-capital').value);
      return { symbol: sym, timeframe: q('run-tf').value, initialCapital: isNum(cap) && cap > 0 ? cap : undefined };
    }
    function runMsg(html) { q('run-msg').innerHTML = html || ''; }
    function doRun() {
      var b = runBodyBase();
      b.strategy = clone(S.strategy);
      b.strategy.name = (q('lib-name').value || b.strategy.name || 'Untitled strategy').trim();
      runMsg('RUNNING ' + esc(b.symbol) + '… (bars come from the data lane; an outage answers honestly, never with invented prices)');
      api('POST', '/backtest/run', b).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { runMsg('<span class="err-note">BACKTEST FAILED — ' + esc(errText(r)) + (r && r.stale === false ? ' · NO STALE SUBSTITUTE SERVED' : '') + '</span>'); return; }
        runMsg('DONE — run <b>' + esc(r.runId) + '</b> · ' + esc(r.strategyName || '') + ' on ' + esc(r.symbol) +
          ' · net ' + moneyS(r.stats && r.stats.netPnl) + ' · ' + (r.stats ? r.stats.tradeCount : 0) + ' trades. Saved to History.');
        loadRuns();
        openDetail(r.runId);
      });
    }
    // batch sweep
    function numericPaths(obj, prefix, out) {
      if (obj == null || typeof obj !== 'object') return out;
      Object.keys(obj).forEach(function (k) {
        if (prefix === '' && k === 'version') return;
        var p = prefix ? prefix + '.' + k : k;
        var v = obj[k];
        if (typeof v === 'number' && isFinite(v)) out.push(p);
        else if (v && typeof v === 'object') numericPaths(v, p, out);
      });
      return out;
    }
    function batchSets() {
      var sets = [{}];
      var bad = null;
      S.batchRows.forEach(function (row) {
        if (!row.path) return;
        var from = parseFloat(row.from), to = parseFloat(row.to), step = parseFloat(row.step);
        if (!isNum(from) || !isNum(to) || !isNum(step) || step <= 0 || to < from) { bad = row.path; return; }
        var vals = [];
        for (var v = from; v <= to + 1e-9 && vals.length <= 100; v += step) vals.push(Math.round(v * 1e6) / 1e6);
        var next = [];
        sets.forEach(function (s) { vals.forEach(function (val) { var c = clone(s); c[row.path] = val; next.push(c); }); });
        sets = next;
      });
      return { sets: sets, bad: bad };
    }
    function renderBatch() {
      var paths = numericPaths(S.strategy, '', []);
      if (!S.batchRows.length && paths.length) {
        var p0 = paths.filter(function (p) { return /params\.period$/.test(p); })[0] || paths[0];
        S.batchRows = [{ path: p0, from: '', to: '', step: '' }];
      }
      var bs = batchSets();
      var count = bs.bad ? null : bs.sets.length;
      q('batch').innerHTML =
        S.batchRows.map(function (row, i) {
          return '<div class="wb-batchrow">' +
            '<select class="term-sel wb-osel" data-batch="path|' + i + '">' +
              '<option value="">— PARAM —</option>' + paths.map(function (p) {
                return '<option value="' + esc(p) + '"' + (row.path === p ? ' selected' : '') + '>' + esc(p) + '</option>';
              }).join('') + '</select>' +
            '<input class="wb-in wb-pin" type="number" step="any" placeholder="FROM" data-batch="from|' + i + '" value="' + esc(row.from) + '">' +
            '<input class="wb-in wb-pin" type="number" step="any" placeholder="TO" data-batch="to|' + i + '" value="' + esc(row.to) + '">' +
            '<input class="wb-in wb-pin" type="number" step="any" placeholder="STEP" data-batch="step|' + i + '" value="' + esc(row.step) + '">' +
            '<button type="button" class="wb-x" data-act="batch-del" data-i="' + i + '">×</button>' +
          '</div>';
        }).join('') +
        '<div class="wb-rs-add">' +
          (S.batchRows.length < 3 ? '<button type="button" class="wb-add" data-act="batch-add">+ PARAM (MAX 3)</button>' : '') +
          '<button type="button" class="mini-btn" data-act="batch-run" ' + (count == null || count > 100 ? 'disabled' : '') + '>RUN SWEEP</button>' +
          '<span class="wb-hint">' + (bs.bad ? 'FIX THE RANGE FOR ' + esc(bs.bad) : count + ' PARAMETER SET' + (count === 1 ? '' : 'S') + (count > 100 ? ' — OVER THE 100 CAP' : '') + ' · EACH SET IS SAVED AS ITS OWN RUN') + '</span>' +
        '</div>' +
        '<div class="wb-note" data-wb="batch-msg"></div>';
      renderWalkForward();
    }
    function doBatch() {
      var bs = batchSets();
      if (bs.bad || bs.sets.length > 100) return;
      var b = runBodyBase();
      b.strategy = clone(S.strategy);
      b.strategy.name = (q('lib-name').value || b.strategy.name || 'Untitled strategy').trim();
      b.parameterSets = bs.sets;
      var msgEl = q('batch-msg');
      if (msgEl) msgEl.textContent = 'SWEEPING ' + bs.sets.length + ' SETS ON ' + b.symbol + '…';
      api('POST', '/backtest/batch', b).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { if (msgEl) msgEl.innerHTML = '<span class="err-note">SWEEP FAILED — ' + esc(errText(r)) + '</span>'; return; }
        if (msgEl) msgEl.innerHTML = 'SWEEP DONE — ' + r.completed + ' of ' + r.total + ' sets saved' +
          (r.failed ? ' · ' + r.failed + ' failed' : '') + (r.partial ? ' · STOPPED AT THE TIME BUDGET (partial — completed sets are in History)' : '') + '.';
        loadRuns();
      });
    }
    // walk-forward
    function renderWalkForward() {
      var def = WF_TEMPLATES[S.wfType];
      q('walkforward').innerHTML =
        '<div class="wb-batchrow">' +
          '<select class="term-sel wb-osel" data-wb="wf-type">' +
            Object.keys(WF_TEMPLATES).map(function (t) {
              return '<option value="' + t + '"' + (S.wfType === t ? ' selected' : '') + '>' + WF_TEMPLATES[t].label + '</option>';
            }).join('') + '</select>' +
          def.params.map(function (p) {
            if (p.options) {
              return '<label class="wb-pfield">' + p.label + '<select class="term-sel wb-osel" data-wfp="' + p.key + '">' +
                p.options.map(function (o) { return '<option value="' + o + '"' + (p.def === o ? ' selected' : '') + '>' + o.toUpperCase() + '</option>'; }).join('') + '</select></label>';
            }
            return '<label class="wb-pfield">' + p.label + '<input class="wb-in wb-pin" type="number" step="any" data-wfp="' + p.key + '" value="' + p.def + '"></label>';
          }).join('') +
        '</div>' +
        def.grids.map(function (g) {
          return '<div class="wb-batchrow"><label class="wb-pfield wb-gridlab">' + g.key.toUpperCase() + ' GRID<input class="wb-in wb-gridin" type="text" data-wfg="' + g.key + '" value="' + esc(g.def) + '"></label></div>';
        }).join('') +
        '<div class="wb-batchrow">' +
          '<label class="wb-pfield">TRAIN BARS<input class="wb-in wb-pin" type="number" step="1" min="2" data-wb="wf-train" value="252"></label>' +
          '<label class="wb-pfield">TEST BARS<input class="wb-in wb-pin" type="number" step="1" min="1" data-wb="wf-test" value="63"></label>' +
          '<label class="wb-pfield">STEP BARS<input class="wb-in wb-pin" type="number" step="1" min="1" data-wb="wf-step" value="63"></label>' +
          '<label class="wb-pfield">RANK BY<select class="term-sel wb-osel" data-wb="wf-rank">' +
            RANK_BY.map(function (o) { return '<option value="' + o + '">' + o.toUpperCase() + '</option>'; }).join('') + '</select></label>' +
          '<button type="button" class="mini-btn" data-act="wf-run">RUN WALK-FORWARD</button>' +
        '</div>' +
        '<div class="wb-hint">Walk-forward sweeps a legacy rule template (the optimizer\'s shape) — it does not sweep the v2 builder strategy. Each fold optimizes on its train window only, then the winner is proven on the next window. No leakage: test starts exactly where train ends.</div>' +
        '<div class="wb-note" data-wb="wf-msg"></div><div data-wb="wf-results"></div>';
      var t = q('walkforward').querySelector('[data-wb="wf-type"]');
      if (t) t.addEventListener('change', function () { S.wfType = t.value; renderWalkForward(); });
    }
    function doWalkForward() {
      var def = WF_TEMPLATES[S.wfType];
      var tpl = { type: S.wfType };
      var ok = true;
      def.params.forEach(function (p) {
        var inp = el.querySelector('[data-wfp="' + p.key + '"]');
        if (!inp) return;
        if (p.options) tpl[p.key] = inp.value;
        else { var v = parseFloat(inp.value); if (!isNum(v)) ok = false; tpl[p.key] = v; }
      });
      var grid = {};
      def.grids.forEach(function (g) {
        var inp = el.querySelector('[data-wfg="' + g.key + '"]');
        var vals = (inp ? inp.value : '').split(',').map(function (x) { return parseFloat(x); }).filter(isNum);
        if (!vals.length) ok = false;
        grid[g.key] = vals;
      });
      var msgEl = q('wf-msg');
      if (!ok) { if (msgEl) msgEl.innerHTML = '<span class="err-note">TEMPLATE OR GRID HAS AN EMPTY / NON-NUMERIC FIELD.</span>'; return; }
      var b = runBodyBase();
      var body = { ruleTemplate: tpl, grid: grid, symbol: b.symbol, initialCapital: b.initialCapital,
        rankBy: q('wf-rank').value,
        windows: { trainBars: parseInt(q('wf-train').value, 10), testBars: parseInt(q('wf-test').value, 10), stepBars: parseInt(q('wf-step').value, 10) } };
      if (msgEl) msgEl.textContent = 'WALKING FORWARD ON ' + body.symbol + '…';
      api('POST', '/backtest/walk-forward', body).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { if (msgEl) msgEl.innerHTML = '<span class="err-note">WALK-FORWARD FAILED — ' + esc(errText(r)) + '</span>'; return; }
        if (msgEl) msgEl.textContent = 'DONE — ' + r.foldCount + ' FOLDS · RANKED BY ' + String(r.rankBy || '').toUpperCase() + (r.errors && r.errors.length ? ' · ' + r.errors.length + ' FOLD ERROR(S)' : '');
        var a = r.aggregate || {};
        var rows = (r.folds || []).map(function (f) {
          var tp = Object.keys(f.trainParams || {}).map(function (k) { return k + ' ' + f.trainParams[k]; }).join(' · ');
          return '<tr><td class="num">' + (f.fold + 1) + '</td>' +
            '<td class="num">' + esc(toDay(f.trainWindow && f.trainWindow.startT) || '') + ' → ' + esc(toDay(f.trainWindow && f.trainWindow.endT) || '') + '</td>' +
            '<td class="num">' + esc(toDay(f.testWindow && f.testWindow.startT) || '') + ' → ' + esc(toDay(f.testWindow && f.testWindow.endT) || '') + '</td>' +
            '<td class="num">' + esc(tp) + '</td>' +
            '<td class="num ' + cls(f.trainStats && f.trainStats.returnPct) + '">' + pctN(f.trainStats && f.trainStats.returnPct) + '</td>' +
            '<td class="num ' + cls(f.testStats && f.testStats.returnPct) + '">' + pctN(f.testStats && f.testStats.returnPct) + '</td>' +
            '<td class="num">' + (isNum(f.wfe) ? f.wfe.toFixed(2) : '—') + '</td></tr>';
        }).join('');
        q('wf-results').innerHTML =
          '<table class="tt wb-t"><thead><tr><th>FOLD</th><th>TRAIN WINDOW</th><th>TEST WINDOW</th><th>WINNER</th><th>TRAIN RET</th><th>TEST RET</th><th>WFE</th></tr></thead><tbody>' + rows + '</tbody></table>' +
          '<div class="wb-hint">AGGREGATE (TEST WINDOWS ONLY) — total net ' + moneyS(a.totalTestNetPnl) + ' · ' + (a.totalTestTrades || 0) + ' trades · mean test return ' + pctN(a.meanTestReturnPct) +
          ' · median ' + pctN(a.medianTestReturnPct) + ' · positive folds ' + (a.positiveFolds || 0) + '/' + (a.folds || 0) +
          ' · MEAN WFE ' + (isNum(a.meanWfe) ? a.meanWfe.toFixed(2) : '—') + ' (over ' + (a.wfeFolds || 0) + ' fold' + (a.wfeFolds === 1 ? '' : 's') + ' — a mean over few folds is not a mean over many)' +
          (r.errors && r.errors.length ? ' · FOLD ERRORS: ' + esc(r.errors.map(function (e) { return '#' + (e.fold + 1) + ' ' + e.error; }).join('; ')) : '') + '</div>';
      });
    }

    // ---------------------------------------------------------- history
    function loadRuns() {
      api('GET', '/runs').then(function (r) {
        if (destroyed) return;
        if (!Array.isArray(r)) { q('history').innerHTML = '<div class="wb-empty">HISTORY UNREACHABLE — ' + esc(errText(r)) + '</div>'; return; }
        S.runs = r;
        renderHistory();
      });
    }
    function runRowLabel(s) {
      return s.id + ' · ' + (s.strategyName || '?') + ' · ' + (s.symbol || '');
    }
    function renderHistory() {
      var names = [];
      S.runs.forEach(function (s) { if (s.strategyName && names.indexOf(s.strategyName) === -1) names.push(s.strategyName); });
      var fsel = q('hist-filter');
      var cur = fsel.value;
      fsel.innerHTML = '<option value="">ALL STRATEGIES</option>' + names.map(function (n) {
        return '<option value="' + esc(n) + '"' + (cur === n ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
      var rows = S.runs.filter(function (s) { return !S.runFilter || s.strategyName === S.runFilter; });
      q('hist-note').textContent = S.runs.length + ' RECORD' + (S.runs.length === 1 ? '' : 'S');
      if (!rows.length) {
        q('history').innerHTML = '<div class="wb-empty">NO RUNS YET — run a backtest or import a results file and it lands here, saved.</div>';
        renderCondense(names);
        return;
      }
      q('history').innerHTML = '<div class="wb-histscroll"><table class="tt wb-t"><thead><tr>' +
        '<th></th><th>RUN</th><th>STRATEGY</th><th>SYM</th><th>NET P&amp;L</th><th>RETURN</th><th>WIN RATE</th><th>TRADES</th><th>WHEN</th><th>ORIGIN</th></tr></thead><tbody>' +
        rows.map(function (s) {
          if (s.kind === 'condensed') {
            var best = s.aggregateStats && s.aggregateStats.returnPct ? s.aggregateStats.returnPct.best : null;
            return '<tr class="wb-row wb-condensed" data-act="open-run" data-id="' + esc(s.id) + '">' +
              '<td></td><td class="num">' + esc(s.id) + '</td>' +
              '<td>' + esc(s.strategyName || '') + ' <span class="wb-chip">CONDENSED ×' + (s.runCount || 0) + '</span></td>' +
              '<td>' + esc((s.symbols || []).map(function (x) { return x.symbol; }).join(', ') || '—') + '</td>' +
              '<td class="num">—</td><td class="num">best ' + pctN(best) + '</td><td class="num">—</td>' +
              '<td class="num">' + (s.totalTrades != null ? s.totalTrades : '—') + '</td>' +
              '<td class="num">' + esc(fmtWhen(s.span && s.span.lastRunAt)) + '</td>' +
              '<td>CONDENSED</td></tr>';
          }
          var st = s.stats || {};
          var checked = S.compareSel[s.id] ? ' checked' : '';
          var origin = s.origin === 'imported'
            ? 'IMPORTED' + (s.importMeta && s.importMeta.format ? ' · ' + esc(String(s.importMeta.format).toUpperCase()) : '')
            : 'BUILT-IN';
          return '<tr class="wb-row" data-act="open-run" data-id="' + esc(s.id) + '">' +
            '<td><input type="checkbox" data-cmp="' + esc(s.id) + '"' + checked + ' title="Select for compare (2–8)"></td>' +
            '<td class="num">' + esc(s.id) + '</td><td>' + esc(s.strategyName || '') + '</td>' +
            '<td>' + esc(s.symbol || '') + '</td>' +
            '<td class="num ' + cls(st.netPnl) + '">' + moneyS(st.netPnl) + '</td>' +
            '<td class="num ' + cls(st.returnPct) + '">' + pctN(st.returnPct) + '</td>' +
            '<td class="num">' + fracPct(st.winRate, 0) + '</td>' +
            '<td class="num">' + (st.tradeCount != null ? st.tradeCount : '—') + '</td>' +
            '<td class="num">' + esc(fmtWhen(s.createdAt)) + '</td>' +
            '<td>' + origin + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      updateCompareBtn();
      renderCondense(names);
    }
    function updateCompareBtn() {
      var n = Object.keys(S.compareSel).filter(function (k) { return S.compareSel[k]; }).length;
      var btn = q('compare-btn');
      btn.textContent = 'COMPARE (' + n + ')';
      btn.disabled = !(n >= 2 && n <= 8);
    }
    function renderCondense(names) {
      var full = {};
      S.runs.forEach(function (s) { if (s.kind !== 'condensed' && s.strategyName) full[s.strategyName] = (full[s.strategyName] || 0) + 1; });
      var list = Object.keys(full);
      if (!list.length) { q('condense').innerHTML = ''; return; }
      q('condense').innerHTML =
        '<div class="wb-condensebar"><span class="wb-lab">CONDENSE A STRATEGY\'S HISTORY</span>' +
        '<select class="term-sel wb-sel" data-wb="condense-sel">' +
          list.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + ' (' + full[n] + ' full run' + (full[n] === 1 ? '' : 's') + ')</option>'; }).join('') +
        '</select>' +
        '<button type="button" class="mini-btn wb-danger" data-act="condense-ask">CONDENSE…</button></div>' +
        '<div data-wb="condense-confirm"></div>';
    }
    var condenseArmedFor = null;
    function condenseAsk() {
      var name = q('condense-sel') ? q('condense-sel').value : '';
      if (!name) return;
      var count = S.runs.filter(function (s) { return s.kind !== 'condensed' && s.strategyName === name; }).length;
      condenseArmedFor = name;
      q('condense-confirm').innerHTML =
        '<div class="wb-confirm"><div><b>CONDENSE ' + esc(name) + '</b> — folds ' + count + ' full run' + (count === 1 ? '' : 's') + ' into one condensed record.</div>' +
        '<div>' + esc(CONDENSE_COPY.kept) + '</div><div>' + esc(CONDENSE_COPY.wiped) + '</div>' +
        '<div class="wb-rs-add"><button type="button" class="mini-btn wb-danger" data-act="condense-do">CONDENSE ' + count + ' RUN' + (count === 1 ? '' : 'S') + '</button>' +
        '<button type="button" class="wb-add" data-act="condense-cancel">CANCEL</button></div></div>';
    }
    function condenseDo() {
      if (!condenseArmedFor) return;
      var name = condenseArmedFor;
      condenseArmedFor = null;
      api('POST', '/runs/condense', { strategyName: name }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { q('condense-confirm').innerHTML = '<span class="err-note">CONDENSE FAILED — ' + esc(errText(r)) + '</span>'; return; }
        q('condense-confirm').innerHTML = 'CONDENSED — <b>' + esc(name) + '</b> now holds ' + (r.runCount || 0) + ' runs in one record (' + esc(r.id || '') + ').';
        loadRuns();
      });
    }
    function doCompare() {
      var ids = Object.keys(S.compareSel).filter(function (k) { return S.compareSel[k]; });
      if (ids.length < 2 || ids.length > 8) return;
      var panel = q('compare-panel');
      panel.hidden = false;
      q('compare').innerHTML = '<div class="wb-empty">COMPARING…</div>';
      api('POST', '/runs/compare', { ids: ids }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { q('compare').innerHTML = '<span class="err-note">COMPARE FAILED — ' + esc(errText(r)) + '</span>'; return; }
        var runs = r.runs || [];
        var head = '<tr><th>METRIC</th>' + runs.map(function (s) {
          return '<th>' + esc(s.id) + '<br><span class="dim">' + esc(s.strategyName || '') + ' · ' + esc(s.symbol || '') + '</span></th>';
        }).join('') + '</tr>';
        var body = (r.table || []).map(function (row) {
          return '<tr><td>' + esc(row.metric) + (row.direction === 'info' ? ' <span class="dim">(info)</span>' : '') + '</td>' +
            runs.map(function (s) {
              var v = row.values ? row.values[s.id] : null;
              var best = row.bestRunId === s.id;
              var txt = row.metric === 'winRate' ? fracPct(v, 1)
                : /Pct/.test(row.metric) ? pctN(v)
                : row.metric === 'netPnl' || row.metric === 'maxDrawdownAbs' ? money(v)
                : num(v, row.metric === 'tradeCount' ? 0 : 2);
              return '<td class="num' + (best ? ' wb-best' : '') + '">' + txt + (best ? ' ★' : '') + '</td>';
            }).join('') + '</tr>';
        }).join('');
        q('compare').innerHTML =
          '<table class="tt wb-t"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' +
          '<div class="wb-chartbox"><div class="wb-chart" data-wb="compare-chart"></div></div>' +
          '<div class="chart-legend wb-legend">' + runs.map(function (s, i) {
            return '<span><span class="lg" style="background:' + PALETTE[i % PALETTE.length] + '"></span>' + esc(s.id) + ' ' + esc(s.strategyName || '') + '</span>';
          }).join('') + '</div>';
        // equity overlay — full records carry the series
        Promise.all(runs.map(function (s) { return api('GET', '/runs/get?id=' + encodeURIComponent(s.id)); })).then(function (fulls) {
          if (destroyed) return;
          var host = q('compare-chart');
          var list = fulls.map(function (f, i) {
            return { data: seriesOf(f && f.equitySeries), color: PALETTE[i % PALETTE.length], width: 2 };
          }).filter(function (s) { return s.data.length; });
          if (host && list.length) {
            if (!makeChart(host, list)) host.innerHTML = '<div class="wb-empty">CHART LIBRARY UNAVAILABLE — the metric table above is the comparison.</div>';
          } else if (host) {
            host.innerHTML = '<div class="wb-empty">NO EQUITY SERIES ON THESE RUNS TO OVERLAY.</div>';
          }
        });
        panel.scrollIntoView({ block: 'nearest' });
      });
    }

    // ---------------------------------------------------------- run detail
    var STAT_ROWS = [
      ['netPnl', 'NET P&L', function (v) { return moneyS(v); }],
      ['returnPct', 'RETURN', function (v) { return pctN(v); }],
      ['tradeCount', 'TRADES', function (v) { return num(v, 0); }],
      ['winRate', 'WIN RATE', function (v) { return fracPct(v, 1); }],
      ['profitFactor', 'PROFIT FACTOR', function (v) { return num(v, 2); }],
      ['expectancy', 'EXPECTANCY / TRADE', function (v) { return money(v); }],
      ['avgWin', 'AVG WIN', function (v) { return money(v); }],
      ['avgLoss', 'AVG LOSS', function (v) { return money(v); }],
      ['grossWin', 'GROSS WIN', function (v) { return money(v); }],
      ['grossLoss', 'GROSS LOSS', function (v) { return money(v); }],
      ['maxDrawdownPct', 'MAX DRAWDOWN %', function (v) { return pctN(v == null ? null : -Math.abs(v)); }],
      ['maxDrawdownAbs', 'MAX DRAWDOWN $', function (v) { return money(v); }],
      ['sharpe', 'SHARPE', function (v) { return num(v, 2); }],
      ['sortino', 'SORTINO', function (v) { return num(v, 2); }],
      ['exposurePct', 'EXPOSURE', function (v) { return pctN(v, 1); }]
    ];
    function openDetail(id) {
      S.detailId = id;
      var panel = q('detail-panel');
      panel.hidden = false;
      q('detail').innerHTML = '<div class="wb-empty">LOADING RUN ' + esc(id) + '…</div>';
      api('GET', '/runs/get?id=' + encodeURIComponent(id)).then(function (r) {
        if (destroyed || S.detailId !== id) return;
        if (!r || r.error) { q('detail').innerHTML = '<span class="err-note">RUN UNREACHABLE — ' + esc(errText(r)) + '</span>'; return; }
        S.detailRun = r;
        renderDetail();
      });
    }
    function renderDetail() {
      var r = S.detailRun;
      if (!r) return;
      q('detail-note').textContent = r.id + ' · ' + (r.strategyName || '') + ' · ' + (r.symbol || '');
      if (r.kind === 'condensed') {
        var agg = r.aggregateStats || {};
        q('detail').innerHTML =
          '<div class="wb-det-head"><b>' + esc(r.id) + '</b> · ' + esc(r.strategyName || '') + ' <span class="wb-chip">CONDENSED ×' + (r.runCount || 0) + '</span></div>' +
          '<div class="wb-hint">This record folded ' + (r.runCount || 0) + ' runs (' + esc(fmtWhen(r.span && r.span.firstRunAt)) + ' → ' + esc(fmtWhen(r.span && r.span.lastRunAt)) + '). Individual trades and equity series were wiped at condense time — the aggregates below are exact, recomputed from the retained per-run skeletons. Symbols: ' +
            esc((r.symbols || []).map(function (x) { return x.symbol + ' ×' + x.runs; }).join(', ') || '—') + ' · total trades ' + (r.totalTrades != null ? r.totalTrades : '—') + '.</div>' +
          '<table class="tt wb-t"><thead><tr><th>METRIC</th><th>MEAN</th><th>MEDIAN</th><th>BEST</th><th>WORST</th><th>NULLS</th></tr></thead><tbody>' +
          Object.keys(agg).map(function (m) {
            var a = agg[m] || {};
            var fmt = /Pct/.test(m) ? pctN : (m === 'tradeCount' ? function (v) { return num(v, 0); } : (m === 'winRate' ? function (v) { return fracPct(v, 1); } : (/(netPnl|DrawdownAbs|expectancy|avg|gross)/.test(m) ? money : function (v) { return num(v, 2); })));
            return '<tr><td>' + esc(m) + '</td><td class="num">' + fmt(a.mean) + '</td><td class="num">' + fmt(a.median) + '</td>' +
              '<td class="num">' + fmt(a.best) + '</td><td class="num">' + fmt(a.worst) + '</td><td class="num">' + (a.nullCount != null ? a.nullCount : '—') + '</td></tr>';
          }).join('') + '</tbody></table>' +
          '<div class="wb-rs-add"><button type="button" class="mini-btn wb-danger" data-act="run-delete" data-id="' + esc(r.id) + '">DELETE CONDENSED RECORD (PURGE)</button></div>' +
          '<div class="wb-note" data-wb="detail-msg"></div>';
        return;
      }
      var st = r.stats || {};
      var statsHTML = '<div class="wb-statgrid">' + STAT_ROWS.map(function (row) {
        return '<div class="wb-stat"><span class="wb-sk">' + row[1] + '</span><span class="wb-sv num ' + (row[0] === 'netPnl' || row[0] === 'returnPct' ? cls(st[row[0]]) : '') + '">' + row[2](st[row[0]]) + '</span></div>';
      }).join('') + '</div>';
      var params = r.params || {};
      var paramKeys = Object.keys(params).filter(function (k) { return params[k] == null || ['number', 'string', 'boolean'].includes(typeof params[k]); });
      var warnings = (r.importMeta && r.importMeta.warnings) || r.warnings || [];
      var trades = Array.isArray(r.trades) ? r.trades : [];
      var shown = trades.slice(0, 100);
      var tradesHTML = trades.length
        ? '<table class="tt wb-t"><thead><tr><th>ENTRY</th><th>ENTRY PX</th><th>EXIT</th><th>EXIT PX</th><th>SIDE</th><th>QTY</th><th>P&amp;L</th><th>EXIT REASON</th></tr></thead><tbody>' +
          shown.map(function (t) {
            return '<tr><td class="num">' + esc(fmtWhen(t.entryT)) + '</td><td class="num">' + num(t.entryPx != null ? t.entryPx : t.entryPrice, 2) + '</td>' +
              '<td class="num">' + esc(fmtWhen(t.exitT)) + '</td><td class="num">' + num(t.exitPx != null ? t.exitPx : t.exitPrice, 2) + '</td>' +
              '<td>' + esc(String(t.side || '').toUpperCase()) + '</td><td class="num">' + (t.qty != null ? t.qty : '—') + '</td>' +
              '<td class="num ' + cls(t.pnl) + '">' + moneyS(t.pnl) + '</td><td>' + esc(t.exitReason || '') + '</td></tr>';
          }).join('') + '</tbody></table>' +
          (trades.length > shown.length ? '<div class="wb-hint">SHOWING ' + shown.length + ' OF ' + trades.length + ' TRADES (display cap — the run record holds them all).</div>' : '')
        : '<div class="wb-empty">NO TRADES IN THIS RUN.</div>';
      q('detail').innerHTML =
        '<div class="wb-det-head"><b>' + esc(r.id) + '</b> · ' + esc(r.strategyName || '') + ' on <b>' + esc(r.symbol || '') + '</b>' +
          ' · ' + esc(r.timeframe || '') + ' · ' + esc(fmtWhen(r.createdAt)) +
          ' · ' + (r.origin === 'imported' ? 'IMPORTED' + (r.importMeta && r.importMeta.format ? ' · ' + esc(String(r.importMeta.format).toUpperCase()) + ' · ' + esc(r.importMeta.filename || '') : '') : 'BUILT-IN') +
          (r.strategyHash ? ' · hash ' + esc(String(r.strategyHash).slice(0, 12)) + '…' : '') +
          (r.tradesTruncated ? ' · TRADES CAPPED IN STORE' : '') + (r.equityDownsampled ? ' · SERIES DOWNSAMPLED IN STORE' : '') + '</div>' +
        statsHTML +
        (paramKeys.length ? '<div class="wb-hint">PARAMS — ' + paramKeys.map(function (k) { return esc(k) + ' = ' + esc(params[k]); }).join(' · ') + '</div>' : '') +
        (warnings.length ? '<div class="wb-warn">' + warnings.map(function (w) { return '<div>⚠ ' + esc(w) + '</div>'; }).join('') + '</div>' : '') +
        '<div class="wb-chartbox"><div class="wb-chart" data-wb="detail-chart"></div></div>' +
        '<details class="wb-adv" open><summary>TRADES (' + trades.length + ')</summary>' + tradesHTML + '</details>' +
        '<details class="wb-adv"><summary>MONTE CARLO — WAS IT THE ORDER, OR LUCK?</summary>' +
          '<div class="wb-batchrow">' +
            '<label class="wb-pfield">SIMULATIONS<input class="wb-in wb-pin" type="number" step="1" min="10" max="10000" data-wb="mc-n" value="1000"></label>' +
            '<label class="wb-pfield">SEED<input class="wb-in wb-pin" type="number" step="1" data-wb="mc-seed" value="1"></label>' +
            '<label class="wb-pfield">CAPITAL BASE $<input class="wb-in wb-pin" type="number" step="any" min="0" data-wb="mc-capital" value="' + (r.initialCapital != null ? esc(r.initialCapital) : '') + '" placeholder="' + (r.initialCapital != null ? '' : 'REQUIRED — THIS RUN CARRIES NONE') + '"></label>' +
            '<button type="button" class="mini-btn" data-act="mc-run">RUN MONTE CARLO</button>' +
            '<span class="wb-hint">Seeded and reproducible — a Monte Carlo number is only citable with its n and seed, and both are recorded on the result.</span>' +
          '</div><div data-wb="mc-results"><div class="wb-empty">Not run yet for this backtest.</div></div>' +
        '</details>' +
        '<div class="wb-rs-add"><button type="button" class="mini-btn wb-danger" data-act="run-delete" data-id="' + esc(r.id) + '">DELETE RUN</button></div>' +
        '<div class="wb-note" data-wb="detail-msg"></div>';
      var host = q('detail-chart');
      var data = seriesOf(r.equitySeries);
      if (host) {
        if (data.length && !makeChart(host, [{ data: data, color: '#2962ff', width: 2 }])) {
          host.innerHTML = '<div class="wb-empty">CHART LIBRARY UNAVAILABLE IN THIS PAGE.</div>';
        } else if (!data.length) {
          host.innerHTML = '<div class="wb-empty">NO EQUITY SERIES ON THIS RUN.</div>';
        }
      }
      q('detail-panel').scrollIntoView({ block: 'nearest' });
    }
    function doMonteCarlo() {
      if (!S.detailRun) return;
      var n = parseInt(q('mc-n').value, 10);
      var seed = parseInt(q('mc-seed').value, 10);
      var box = q('mc-results');
      box.innerHTML = '<div class="wb-empty">SHUFFLING…</div>';
      var capEl = q('mc-capital');
      var cap = capEl ? parseFloat(capEl.value) : NaN;
      api('POST', '/runs/monte-carlo', { runId: S.detailRun.id, n: isNum(n) ? n : undefined, seed: isNum(seed) ? seed : undefined, initialCapital: isNum(cap) && cap > 0 ? cap : undefined }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error || !r.analysis) { box.innerHTML = '<span class="err-note">MONTE CARLO FAILED — ' + esc(errText(r)) + '</span>'; return; }
        var sh = r.analysis.shuffle || {};
        var sig = r.analysis.significance;
        function distRow(label, dist, actual, rank, fmt) {
          if (!dist) return '';
          return '<tr><td>' + label + '</td><td class="num"><b>' + fmt(actual) + '</b></td>' +
            '<td class="num">' + fmt(dist.p5) + '</td><td class="num">' + fmt(dist.p25) + '</td><td class="num">' + fmt(dist.p50) + '</td>' +
            '<td class="num">' + fmt(dist.p75) + '</td><td class="num">' + fmt(dist.p95) + '</td><td class="num">' + (isNum(rank) ? rank.toFixed(1) : '—') + '</td></tr>';
        }
        var html = '<div class="wb-hint">METHOD ' + esc(sh.method || '') + ' · N = ' + (sh.n != null ? sh.n : '—') + ' · SEED = ' + (sh.seed != null ? sh.seed : '—') + ' · RNG ' + esc(sh.rng || '') + ' · ' + (sh.tradeCount != null ? sh.tradeCount + ' TRADES' : (sh.periodCount != null ? sh.periodCount + ' PERIODS' : '')) +
          (r.capitalBase != null ? ' · CAPITAL BASE ' + money(r.capitalBase) + (r.capitalSource === 'supplied' ? ' (SUPPLIED FOR THIS ANALYSIS — NOT FROM THE RUN)' : ' (FROM THE RUN)') : '') + '</div>' +
          '<table class="tt wb-t"><thead><tr><th>METRIC</th><th>ACTUAL</th><th>P5</th><th>P25</th><th>MEDIAN</th><th>P75</th><th>P95</th><th>ACTUAL RANK %</th></tr></thead><tbody>' +
          distRow('MAX DRAWDOWN $', sh.distributions && sh.distributions.maxDrawdownAbs, sh.actual && sh.actual.maxDrawdownAbs, sh.actualPercentileRank && sh.actualPercentileRank.maxDrawdownAbs, money) +
          distRow('MAX DRAWDOWN %', sh.distributions && sh.distributions.maxDrawdownPct, sh.actual && sh.actual.maxDrawdownPct, sh.actualPercentileRank && sh.actualPercentileRank.maxDrawdownPct, function (v) { return pctN(v); }) +
          distRow('FINAL RETURN %', sh.distributions && sh.distributions.finalReturnPct, sh.actual && sh.actual.finalReturnPct, sh.actualPercentileRank && sh.actualPercentileRank.finalReturnPct, function (v) { return pctN(v); }) +
          '</tbody></table>' +
          (sh.note ? '<div class="wb-hint">' + esc(sh.note) + '</div>' : '');
        if (sig) {
          html += '<div class="wb-sig"><div>EXPECTANCY ' + money(sig.expectancy) + ' / TRADE · P(RESAMPLED EXPECTANCY ≤ 0) = <b>' +
            (isNum(sig.pExpectancyAtOrBelowZero) ? (sig.pExpectancyAtOrBelowZero * 100).toFixed(1) + '%' : '—') + '</b> · N = ' + sig.n + ' · SEED = ' + sig.seed + '</div>' +
            '<div class="wb-siglabel">' + esc(sig.label || '') + '</div></div>';
        }
        box.innerHTML = html;
      });
    }
    var runDeleteArmed = null;
    function deleteRun(id, btn) {
      if (runDeleteArmed !== id) {
        runDeleteArmed = id;
        btn.textContent = 'CONFIRM DELETE?';
        setTimeout(function () { if (runDeleteArmed === id) { runDeleteArmed = null; btn.textContent = 'DELETE RUN'; } }, 3000);
        return;
      }
      runDeleteArmed = null;
      api('POST', '/runs/delete', { id: id }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { var m = q('detail-msg'); if (m) m.innerHTML = '<span class="err-note">DELETE FAILED — ' + esc(errText(r)) + '</span>'; return; }
        q('detail-panel').hidden = true;
        S.detailRun = null; S.detailId = null;
        delete S.compareSel[id];
        loadRuns();
      });
    }

    // ---------------------------------------------------------- deployments
    function loadDeployments() {
      return api('GET', '/paper/deployments').then(function (r) {
        if (destroyed) return;
        S.deployments = Array.isArray(r) ? r : [];
        renderDeployments();
      });
    }
    function loadAccounts() {
      return api('GET', '/paper/accounts').then(function (r) {
        if (destroyed) return;
        S.accounts = Array.isArray(r) ? r : ((r && r.accounts) || []);
        renderDeployForm();
      });
    }
    function renderDeployForm() {
      var host = q('deployments');
      if (!host) return;
      var form = host.querySelector('[data-wb="dep-form"]');
      var html =
        '<div class="wb-batchrow" data-wb="dep-form">' +
          '<label class="wb-pfield">STRATEGY<select class="term-sel wb-osel" data-wb="dep-strategy">' +
            (S.strategies.length ? S.strategies.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') : '<option value="">NO SAVED STRATEGIES</option>') +
          '</select></label>' +
          '<label class="wb-pfield">PAPER ACCOUNT<select class="term-sel wb-osel" data-wb="dep-account">' +
            (S.accounts.length ? S.accounts.map(function (a) { return '<option value="' + esc(a) + '">' + esc(a) + '</option>'; }).join('') : '<option value="">NO ACCOUNTS — CREATE ONE IN BOTS</option>') +
          '</select></label>' +
          '<label class="wb-pfield">SYMBOL<input class="wb-in wb-sym" data-wb="dep-symbol" type="text" value="' + esc(symbol()) + '"></label>' +
          '<label class="wb-pfield">ALLOCATION %<input class="wb-in wb-pin" type="number" step="any" min="1" max="100" data-wb="dep-alloc" value="100"></label>' +
          '<button type="button" class="mini-btn" data-act="dep-create">DEPLOY TO PAPER</button>' +
        '</div>' +
        '<div class="wb-note" data-wb="dep-msg"></div>' +
        '<div data-wb="dep-list"></div><div data-wb="dep-vs"></div>';
      host.innerHTML = html + (host.querySelector('[data-wb="dep-list"]') ? '' : '');
      renderDeployList();
    }
    function renderDeployments() { renderDeployForm(); }
    function renderDeployList() {
      var host = q('dep-list');
      if (!host) return;
      if (!S.deployments.length) {
        host.innerHTML = '<div class="wb-empty">NO DEPLOYMENTS — deploy a saved strategy and it trades that paper account bar by bar, from an immutable snapshot.</div>';
        return;
      }
      host.innerHTML = '<table class="tt wb-t"><thead><tr><th>ID</th><th>STRATEGY</th><th>SYM</th><th>ACCOUNT</th><th>STATUS</th><th>WARMUP</th><th>LOT</th><th>TRADES</th><th></th></tr></thead><tbody>' +
        S.deployments.map(function (d) {
          var w = d.warmup || {};
          var warm = w.ready == null ? '—' : w.ready ? '<span class="up">READY</span>' : '<span class="wb-warming">WARMING UP ' + (w.barsLoaded || 0) + '/' + (w.barsRequired != null ? w.barsRequired : '—') + ' BARS</span>';
          var lot = d.lot ? (d.lot.qty + ' @ ' + num(d.lot.entryPx, 2)) : 'FLAT';
          var btns = '';
          if (d.status === 'running') btns += '<button type="button" class="wb-add" data-act="dep-pause" data-id="' + esc(d.id) + '">PAUSE</button>';
          if (d.status === 'paused') btns += '<button type="button" class="wb-add" data-act="dep-resume" data-id="' + esc(d.id) + '">RESUME</button>';
          if (d.status !== 'stopped') btns += '<button type="button" class="wb-add" data-act="dep-stop" data-id="' + esc(d.id) + '">STOP</button>' +
            '<button type="button" class="wb-add" data-act="dep-force" data-id="' + esc(d.id) + '">FORCE EXIT</button>';
          btns += '<button type="button" class="wb-add" data-act="dep-vs" data-id="' + esc(d.id) + '">VS BACKTEST</button>';
          return '<tr><td class="num">' + esc(d.id) + '</td><td>' + esc(d.strategyName || '') + '</td><td>' + esc(d.symbol || '') + '</td>' +
            '<td>' + esc(d.accountId || '') + '</td>' +
            '<td>' + esc(String(d.status || '').toUpperCase()) + (d.pausedReason ? ' <span class="dim">(' + esc(d.pausedReason) + ')</span>' : '') + '</td>' +
            '<td>' + warm + '</td><td class="num">' + esc(lot) + '</td><td class="num">' + ((d.trades || []).length) + '</td>' +
            '<td class="wb-depbtns">' + btns + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    function depAction(act, id) {
      var path = { 'dep-pause': '/paper/deployments/pause', 'dep-resume': '/paper/deployments/resume',
        'dep-stop': '/paper/deployments/stop', 'dep-force': '/paper/deployments/force-exit' }[act];
      var msg = q('dep-msg');
      api('POST', path, { id: id }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { if (msg) msg.innerHTML = '<span class="err-note">' + esc(errText(r)) + '</span>'; return; }
        if (msg) msg.textContent = id + ' — ' + act.replace('dep-', '').toUpperCase() + ' DONE.';
        loadDeployments();
      });
    }
    function depCreate() {
      var msg = q('dep-msg');
      var strat = q('dep-strategy').value;
      var acct = q('dep-account').value;
      var sym = (q('dep-symbol').value || '').trim().toUpperCase();
      var alloc = parseFloat(q('dep-alloc').value);
      if (!strat || !acct || !sym) { if (msg) msg.innerHTML = '<span class="err-note">STRATEGY, ACCOUNT AND SYMBOL ARE ALL REQUIRED.</span>'; return; }
      api('POST', '/paper/deployments/create', { strategyRef: strat, accountId: acct, symbol: sym, allocationPct: isNum(alloc) ? alloc : undefined }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { if (msg) msg.innerHTML = '<span class="err-note">DEPLOY FAILED — ' + esc(errText(r)) + '</span>'; return; }
        if (msg) msg.innerHTML = 'DEPLOYED <b>' + esc(r.id) + '</b> — snapshot hash ' + esc(String(r.strategyHash || '').slice(0, 12)) + '… The window warms up live from new closed bars; until it reads READY the deployment honestly reads "no signal".';
        loadDeployments();
      });
    }
    function depVs(id) {
      var box = q('dep-vs');
      box.innerHTML = '<div class="wb-empty">LOADING COMPARISON…</div>';
      api('GET', '/paper/deployments/vs?id=' + encodeURIComponent(id)).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { box.innerHTML = '<span class="err-note">VS FAILED — ' + esc(errText(r)) + '</span>'; return; }
        var bt = r.backtest, pp = r.paper || {};
        function side(label, st, extra) {
          if (!st) return '<div class="wb-vs-side"><div class="wb-vs-h">' + label + '</div><div class="wb-empty">' + esc(extra || 'NONE') + '</div></div>';
          return '<div class="wb-vs-side"><div class="wb-vs-h">' + label + '</div>' +
            '<div class="wb-stat"><span class="wb-sk">NET P&L</span><span class="wb-sv num ' + cls(st.netPnl) + '">' + moneyS(st.netPnl) + '</span></div>' +
            '<div class="wb-stat"><span class="wb-sk">RETURN</span><span class="wb-sv num">' + pctN(st.returnPct) + '</span></div>' +
            '<div class="wb-stat"><span class="wb-sk">TRADES</span><span class="wb-sv num">' + num(st.tradeCount, 0) + '</span></div>' +
            '<div class="wb-stat"><span class="wb-sk">WIN RATE</span><span class="wb-sv num">' + fracPct(st.winRate, 1) + '</span></div>' +
            '<div class="wb-stat"><span class="wb-sk">MAX DD</span><span class="wb-sv num">' + pctN(st.maxDrawdownPct == null ? null : -Math.abs(st.maxDrawdownPct)) + '</span></div></div>';
        }
        box.innerHTML = '<div class="wb-vs"><div class="wb-vs-h">DEPLOYMENT ' + esc(r.deploymentId || id) + ' — ' + esc(r.strategyName || '') + ' on ' + esc(r.symbol || '') +
          (bt ? ' · backtest run ' + esc(bt.runId) + (bt.strategyHashMatched ? ' (HASH MATCHED)' : ' (NAME MATCH ONLY — hash differs)') : '') + '</div>' +
          '<div class="wb-vs-cols">' + side('BACKTEST', bt && bt.stats, 'NO BACKTEST RUN FOUND FOR THIS STRATEGY') + side('PAPER (THIS DEPLOYMENT)', pp.stats) + '</div>' +
          (pp.openPosition ? '<div class="wb-hint">OPEN LOT — ' + esc(pp.openPosition.side) + ' ' + pp.openPosition.qty + ' @ ' + num(pp.openPosition.entryPx, 2) +
            ' · mark ' + num(pp.openPosition.markPx, 2) + ' (' + esc(pp.openPosition.markSource || 'none') + ') · unrealized ' + moneyS(pp.openPosition.unrealizedPnl) + '</div>' : '<div class="wb-hint">FLAT — no open lot.</div>') +
          '</div>';
      });
    }

    // ---------------------------------------------------------- import
    function renderImport() {
      var info = '<div class="wb-info" data-wb="imp-info" hidden>' +
        '<div class="wb-info-t">' + esc(IMPORT_INFO.title) + '</div><p>' + esc(IMPORT_INFO.intro) + '</p>' +
        IMPORT_INFO.formats.map(function (f) { return '<p><b>' + esc(f.name) + '</b> — ' + esc(f.detail) + '</p>'; }).join('') +
        '<p>' + esc(IMPORT_INFO.limits) + '</p><p>' + esc(IMPORT_INFO.afterImport) + '</p></div>';
      q('import').innerHTML =
        '<div class="wb-drop" data-wb="imp-drop">DRAG A RESULTS FILE HERE — OR CLICK TO BROWSE' +
          '<div class="wb-drop-sub">TradingView CSV · Freqtrade zip/json · MetaTrader HTML · QuantConnect JSON · vectorbt / generic CSV</div></div>' +
        '<input type="file" data-wb="imp-file" hidden>' +
        '<div class="wb-rs-add"><button type="button" class="wb-add" data-act="imp-info">ⓘ WHAT A VALID UPLOAD NEEDS</button></div>' +
        info +
        '<div data-wb="imp-preview"></div>';
      var drop = q('imp-drop');
      drop.addEventListener('click', function () { q('imp-file').click(); });
      drop.addEventListener('dragover', function (ev) { ev.preventDefault(); drop.classList.add('wb-drop-on'); });
      drop.addEventListener('dragleave', function () { drop.classList.remove('wb-drop-on'); });
      drop.addEventListener('drop', function (ev) {
        ev.preventDefault();
        drop.classList.remove('wb-drop-on');
        var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (f) importFile(f);
      });
      q('imp-file').addEventListener('change', function (ev) {
        var f = ev.target.files && ev.target.files[0];
        if (f) importFile(f);
        ev.target.value = '';
      });
    }
    function importFile(file) {
      var box = q('imp-preview');
      box.innerHTML = '<div class="wb-empty">READING ' + esc(file.name) + '…</div>';
      fileToBase64(file).then(function (b64) {
        S.imp = { filename: file.name, dataBase64: b64, preview: null };
        return api('POST', '/import/preview', { filename: file.name, dataBase64: b64 });
      }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { box.innerHTML = '<span class="err-note">IMPORT REJECTED — ' + esc(errText(r)) + '</span>'; return; }
        S.imp.preview = r;
        renderImportPreview();
      }).catch(function (e) {
        if (!destroyed) box.innerHTML = '<span class="err-note">IMPORT FAILED — ' + esc((e && e.message) || e) + '</span>';
      });
    }
    function mappingFieldsHTML(proposal, headers) {
      if (!proposal) return '';
      var fields = proposal.fields || proposal.mapping || proposal;
      var keys = Object.keys(fields).filter(function (k) { return fields[k] && typeof fields[k] === 'object'; });
      if (!keys.length) return '';
      return '<div class="wb-mapform"><div class="wb-lab">MATCH THE COLUMNS — WE NEVER GUESS</div>' +
        keys.map(function (k) {
          var f = fields[k];
          var cur = f.column || '';
          var cands = (f.candidates && f.candidates.length) ? f.candidates : headers;
          var opts = [''].concat(cands.filter(function (c) { return c !== ''; }));
          return '<label class="wb-pfield">' + esc(k.toUpperCase()) +
            '<select class="term-sel wb-osel" data-mapfield="' + esc(k) + '">' +
            '<option value="">— UNMATCHED —</option>' +
            opts.map(function (c) { return '<option value="' + esc(c) + '"' + (cur === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
            '</select></label>';
        }).join('') +
        (proposal.unresolved && proposal.unresolved.length ? '<div class="wb-hint">UNRESOLVED: ' + esc(proposal.unresolved.join(' · ')) + '</div>' : '') +
      '</div>';
    }
    function renderImportPreview() {
      var p = S.imp.preview;
      var box = q('imp-preview');
      if (!p) { box.innerHTML = ''; return; }
      var html = '<div class="wb-imp-head">FILE <b>' + esc(p.filename) + '</b> · DETECTED: <b>' + esc(String(p.format || 'unknown').toUpperCase()) + '</b> · STATUS: <b>' + esc(String(p.status || '').toUpperCase()) + '</b></div>';
      (p.warnings || []).forEach(function (w) { html += '<div class="wb-warn">⚠ ' + esc(w) + '</div>'; });
      if (p.status === 'needs-mapping') {
        html += mappingFieldsHTML(p.mappingProposal, p.headers || []);
      }
      (p.runs || []).forEach(function (run, i) {
        html += '<div class="wb-imp-run"><b>' + esc(run.strategyName || 'IMPORTED') + '</b> · ' + esc(run.symbol || 'UNKNOWN') +
          (run.symbolConfirmed ? ' <span class="dim">(symbol confirmed)</span>' : ' <span class="wb-warming">(symbol NOT confirmed — check it below)</span>') +
          ' · ' + (run.tradeCount || 0) + ' trades · ' + esc(fmtWhen(run.rangeStart)) + ' → ' + esc(fmtWhen(run.rangeEnd)) +
          ' · net ' + moneyS(run.stats && run.stats.netPnl) +
          (run.equityBasis ? ' · equity basis: ' + esc(run.equityBasis) : '') +
          (run.exclusions && run.exclusions.length ? '<div class="wb-hint">EXCLUDED — ' + run.exclusions.map(function (x) { return esc(x.count + ' ' + x.kind + ' (' + x.reason + ')'); }).join(' · ') + '</div>' : '') +
          (run.warnings && run.warnings.length ? run.warnings.map(function (w) { return '<div class="wb-warn">⚠ ' + esc(w) + '</div>'; }).join('') : '') +
          '</div>';
      });
      if (p.status === 'duplicate') {
        html += '<div class="wb-warn">THIS EXACT FILE WAS ALREADY IMPORTED AS RUN ' + esc(p.duplicateOf || '') + '. <label><input type="checkbox" data-wb="imp-allowdup"> IMPORT ANYWAY AS A COPY</label></div>';
      }
      var needsSym = (p.runs || []).some(function (run) { return run.symbolConfirmed === false; });
      if (needsSym && p.status === 'ready') {
        var guess = (p.runs[0] && p.runs[0].symbol) || '';
        html += '<div class="wb-batchrow"><label class="wb-pfield">CONFIRM SYMBOL<input class="wb-in wb-sym" data-wb="imp-symbol" type="text" value="' + (guess === 'UNKNOWN' ? '' : esc(guess)) + '" placeholder="e.g. AAPL"></label></div>';
      }
      html += '<div class="wb-rs-add"><button type="button" class="mini-btn" data-act="imp-commit">SAVE TO HISTORY</button>' +
        '<button type="button" class="wb-add" data-act="imp-cancel">DISCARD</button></div><div class="wb-note" data-wb="imp-msg"></div>';
      box.innerHTML = html;
    }
    function importCommit() {
      if (!S.imp) return;
      var p = S.imp.preview;
      var opts = {};
      if (p && p.status === 'needs-mapping') {
        var mapping = {};
        qa('imp-preview') && Array.prototype.forEach.call(el.querySelectorAll('[data-mapfield]'), function (sel) {
          if (sel.value) mapping[sel.getAttribute('data-mapfield')] = sel.value;
        });
        opts.mapping = mapping;
        if (p.mappingProposal && p.mappingProposal.shape) opts.shape = p.mappingProposal.shape;
      }
      var symEl = q('imp-symbol');
      if (symEl && symEl.value.trim()) opts.symbol = symEl.value.trim().toUpperCase();
      var dup = q('imp-allowdup');
      if (dup && dup.checked) opts.allowDuplicate = true;
      var msg = q('imp-msg');
      if (msg) msg.textContent = 'SAVING…';
      api('POST', '/import/commit', { filename: S.imp.filename, dataBase64: S.imp.dataBase64, opts: opts }).then(function (r) {
        if (destroyed) return;
        if (!r || r.error) { if (msg) msg.innerHTML = '<span class="err-note">SAVE FAILED — ' + esc(errText(r)) + '</span>'; return; }
        var ids = (r.runs || []).map(function (x) { return x.id; });
        if (msg) msg.innerHTML = 'IMPORTED — run' + (ids.length === 1 ? '' : 's') + ' ' + ids.map(function (i) { return '<b>' + esc(i) + '</b>'; }).join(', ') + ' in History.';
        if (r.preview) { S.imp.preview = r.preview; }
        loadRuns();
      });
    }

    // ---------------------------------------------------------- events
    el.addEventListener('change', function (ev) {
      var t = ev.target;
      if (destroyed || !t || !t.getAttribute) return;
      var path, ref;
      if (t.hasAttribute('data-opkind')) {
        path = t.getAttribute('data-opkind');
        ref = parentOf(S.strategy, path);
        ref.parent[ref.key] = defaultOperand(t.value);
        renderBuilder();
      } else if (t.hasAttribute('data-opind')) {
        path = t.getAttribute('data-opind');
        var op = getPath(S.strategy, path);
        var spec = specOf(t.value);
        if (op && spec) {
          op.name = spec.id;
          op.params = {};
          (spec.params || []).forEach(function (p) { op.params[p.key] = p.default; });
          op.line = (spec.outputs || ['value']).filter(function (l) { return l !== 'chikou'; })[0];
        }
        renderBuilder();
      } else if (t.hasAttribute('data-opline')) {
        getPath(S.strategy, t.getAttribute('data-opline')).line = t.value;
      } else if (t.hasAttribute('data-opfield')) {
        getPath(S.strategy, t.getAttribute('data-opfield')).field = t.value;
      } else if (t.hasAttribute('data-opvalue')) {
        var v = parseFloat(t.value);
        getPath(S.strategy, t.getAttribute('data-opvalue')).value = isNum(v) ? v : 0;
      } else if (t.hasAttribute('data-opparam')) {
        var parts = t.getAttribute('data-opparam').split('|');
        var op2 = getPath(S.strategy, parts[0]);
        if (op2) { op2.params = op2.params || {}; var pv = parseFloat(t.value); if (isNum(pv)) op2.params[parts[1]] = pv; }
      } else if (t.hasAttribute('data-condop')) {
        getPath(S.strategy, t.getAttribute('data-condop')).op = t.value;
      } else if (t.hasAttribute('data-rslogic')) {
        getPath(S.strategy, t.getAttribute('data-rslogic')).logic = t.value;
      } else if (t.hasAttribute('data-legmode')) {
        var key = t.getAttribute('data-legmode');
        S.strategy.risk[key] = t.value ? { mode: t.value, value: key === 'trailing' ? 5 : 2, atrPeriod: 14 } : null;
        renderAdvanced();
      } else if (t.hasAttribute('data-legfield')) {
        var lp = t.getAttribute('data-legfield').split('|');
        var leg = S.strategy.risk[lp[0]];
        if (leg) { var lv = parseFloat(t.value); if (isNum(lv)) leg[lp[1]] = lv; }
      } else if (t.hasAttribute('data-szfield')) {
        var sv = parseFloat(t.value);
        if (isNum(sv)) S.strategy.sizing[t.getAttribute('data-szfield')] = sv;
      } else if (t.getAttribute('data-wb') === 'direction') {
        S.strategy.direction = t.value;
      } else if (t.getAttribute('data-wb') === 'fee-pct') {
        var fv = parseFloat(t.value); if (isNum(fv)) { S.strategy.fees = S.strategy.fees || {}; S.strategy.fees.feePct = fv / 100; }
      } else if (t.getAttribute('data-wb') === 'slip-pct') {
        var svv = parseFloat(t.value); if (isNum(svv)) { S.strategy.fees = S.strategy.fees || {}; S.strategy.fees.slippagePct = svv / 100; }
      } else if (t.getAttribute('data-wb') === 'lib-sel') {
        if (t.value) loadStrategy(t.value);
      } else if (t.getAttribute('data-wb') === 'lib-name') {
        S.strategy.name = t.value;
      } else if (t.getAttribute('data-wb') === 'hist-filter') {
        S.runFilter = t.value;
        renderHistory();
      } else if (t.hasAttribute('data-cmp')) {
        var id = t.getAttribute('data-cmp');
        if (t.checked) {
          var n = Object.keys(S.compareSel).filter(function (k) { return S.compareSel[k]; }).length;
          if (n >= 8) { t.checked = false; return; }
          S.compareSel[id] = true;
        } else delete S.compareSel[id];
        updateCompareBtn();
      } else if (t.hasAttribute('data-batch')) {
        var bp = t.getAttribute('data-batch').split('|');
        var row = S.batchRows[parseInt(bp[1], 10)];
        if (row) { row[bp[0]] = t.value; renderBatch(); }
      }
    });
    el.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== el && !(t.getAttribute && t.getAttribute('data-act'))) t = t.parentElement;
      if (!t || t === el || destroyed) return;
      var act = t.getAttribute('data-act');
      var path = t.getAttribute('data-path');
      if (act === 'add-cond') {
        var rs = getPath(S.strategy, path);
        rs.conditions.push({ left: defaultOperand('price'), op: 'gt', right: defaultOperand('value') });
        renderBuilder();
      } else if (act === 'add-group') {
        getPath(S.strategy, path).groups.push({ logic: 'all', conditions: [], groups: [] });
        renderBuilder();
      } else if (act === 'del-cond') {
        var cp = parentOf(S.strategy, path);
        cp.parent.splice(cp.key, 1);
        renderBuilder();
      } else if (act === 'del-group') {
        var gp = parentOf(S.strategy, path);
        gp.parent.splice(gp.key, 1);
        renderBuilder();
      } else if (act === 'lib-new') {
        S.currentId = null; S.strategy = blankStrategy(); libMsg('NEW STRATEGY — unsaved working copy.'); renderBuilder();
      } else if (act === 'lib-save') saveStrategy(false);
      else if (act === 'lib-saveas') saveStrategy(true);
      else if (act === 'lib-rename') {
        if (!S.currentId) { libMsg('<span class="err-note">NOTHING LOADED TO RENAME.</span>'); return; }
        var nm = (q('lib-name').value || '').trim();
        if (!nm) { libMsg('<span class="err-note">NAME IS EMPTY.</span>'); return; }
        api('POST', '/strategies/update', { id: S.currentId, name: nm }).then(function (r) {
          if (destroyed) return;
          if (!r || r.error) { libMsg('<span class="err-note">RENAME FAILED — ' + esc(errText(r)) + '</span>'); return; }
          S.strategy.name = nm;
          libMsg('RENAMED TO <b>' + esc(nm) + '</b> — the hash does not move on a rename, so run history stays coherent.');
          loadStrategies(S.currentId);
        });
      } else if (act === 'lib-delete') deleteStrategy(t);
      else if (act === 'run-backtest') doRun();
      else if (act === 'batch-add') { if (S.batchRows.length < 3) { S.batchRows.push({ path: '', from: '', to: '', step: '' }); renderBatch(); } }
      else if (act === 'batch-del') { S.batchRows.splice(parseInt(t.getAttribute('data-i'), 10), 1); renderBatch(); }
      else if (act === 'batch-run') doBatch();
      else if (act === 'wf-run') doWalkForward();
      else if (act === 'hist-refresh') loadRuns();
      else if (act === 'compare') doCompare();
      else if (act === 'open-run') { if (!ev.target.hasAttribute('data-cmp')) openDetail(t.getAttribute('data-id')); }
      else if (act === 'condense-ask') condenseAsk();
      else if (act === 'condense-do') condenseDo();
      else if (act === 'condense-cancel') { condenseArmedFor = null; q('condense-confirm').innerHTML = ''; }
      else if (act === 'mc-run') doMonteCarlo();
      else if (act === 'run-delete') deleteRun(t.getAttribute('data-id'), t);
      else if (act === 'dep-create') depCreate();
      else if (act === 'dep-pause' || act === 'dep-resume' || act === 'dep-stop' || act === 'dep-force') depAction(act, t.getAttribute('data-id'));
      else if (act === 'dep-vs') depVs(t.getAttribute('data-id'));
      else if (act === 'imp-info') { var ip = q('imp-info'); if (ip) ip.hidden = !ip.hidden; }
      else if (act === 'imp-commit') importCommit();
      else if (act === 'imp-cancel') { S.imp = null; q('imp-preview').innerHTML = ''; }
    });

    // ---------------------------------------------------------- init
    q('run-symbol').value = symbol();
    renderBuilder();
    renderImport();
    api('GET', '/catalog').then(function (r) {
      if (destroyed) return;
      if (Array.isArray(r)) {
        S.catalog = r;
        r.forEach(function (c) { S.catalogById[c.id] = c; });
        renderBuilder(); // rebuild operand dropdowns now the catalog is real
      } else {
        q('builder').innerHTML = '<div class="wb-empty">INDICATOR CATALOG UNREACHABLE — ' + esc(errText(r)) + '</div>';
      }
    });
    loadStrategies();
    loadRuns();
    loadAccounts().then(loadDeployments);

    var instance = {
      destroy: function () {
        destroyed = true;
        killCharts();
        el.innerHTML = '';
        if (current === instance) current = null;
      }
    };
    current = instance;
    return instance;
  }

  function unmount() { if (current) current.destroy(); }

  window.TERM_VIEWS.strategy = { id: 'strategy', label: 'STRATEGY', mount: mount, unmount: unmount };
})();
