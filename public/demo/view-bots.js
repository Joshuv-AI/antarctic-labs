// BOTS view — PAPER LAB v2 surface (terminal evolution, Wave B rebuild,
// 2026-12-29). Fake-money paper trading against src/terminal/paper.js
// (v2: presets, fee/slippage models, guardrails, simulation fidelity,
// stop / stop-limit / trailing / bracket orders, lifecycle) plus
// paper-analytics (flow-adjusted stats, SPY benchmark overlay, export).
//
// Registration: window.TERM_VIEWS.bots = { id, label, mount, unmount }.
// ctx.api(path, { method, body }) resolves to parsed JSON. Two error
// dialects exist on the paper surface and both are rendered in plain
// words with the server text verbatim + code attached:
//   Wave 3 routes:  { error: { code, message } }
//   Wave A/B routes: { error: 'text', code }
//
// LIVE TRADING stays a locked label, never a control: no key fields, no
// enable button, nothing here posts anywhere but /api/terminal/paper/*.
//
// Honesty rules kept from v1: null price/equity renders as —, never an
// invented number; notSimulated labels render verbatim; guardrail
// rejections show rule/limit/observed from the account's guardrailLog;
// simulated venue errors are labeled SIMULATED from the simLog.
(function () {
  'use strict';

  window.TERM_VIEWS = window.TERM_VIEWS || {};

  var S = null;

  function freshState(el, ctx) {
    return {
      el: el, ctx: ctx || {}, mounted: true,
      accounts: [], accountId: null, account: null,
      accountsState: 'loading', accountsError: null, accountError: null,
      presets: [], formMode: null, // 'create' | 'edit' | null (hidden)
      side: 'buy', otype: 'market',
      fills: null, fillsFor: null,
      analytics: null, analyticsFor: null,
      charts: [], ros: [],
    };
  }

  // ------------------------------------------------------------ helpers
  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function fmtNum(v, dp) {
    if (!isNum(v)) return '—';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function fmtMoney(v) {
    if (!isNum(v)) return '—';
    return (v < 0 ? '-$' : '$') + fmtNum(Math.abs(v), 2);
  }
  function fmtSignedMoney(v) {
    if (!isNum(v)) return '—';
    return (v > 0 ? '+' : '') + fmtMoney(v);
  }
  function fmtQty(v) {
    if (!isNum(v)) return '—';
    return String(Number(Number(v).toFixed(8)));
  }
  function fmtPrice(v) {
    if (!isNum(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1) return fmtNum(v, 2);
    if (a >= 0.01) return fmtNum(v, 4);
    return String(Number(v.toFixed(8)));
  }
  function fmtPctN(v, dp) { // already percent units
    if (!isNum(v)) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(dp == null ? 2 : dp) + '%';
  }
  function fmtFracPct(v, dp) {
    if (!isNum(v)) return '—';
    return (v * 100).toFixed(dp == null ? 1 : dp) + '%';
  }
  function pnlCls(v) { return isNum(v) ? (v > 0 ? 'up' : v < 0 ? 'down' : '') : ''; }
  function ctxSymbol() {
    try {
      var s = S.ctx && S.ctx.symbol;
      var v = typeof s === 'function' ? s() : s;
      return v ? String(v).toUpperCase() : '';
    } catch (e) { return ''; }
  }
  function fmtTime(t) {
    if (t == null) return '—';
    var d = new Date(t);
    if (isNaN(d.getTime())) return String(t);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
      p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function toDay(t) {
    if (t == null) return null;
    var d = new Date(typeof t === 'number' ? (t > 1e11 ? t : t * 1000) : t);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }

  // ------------------------------------------------------------ errors
  var PLAIN = {
    STALE_QUOTE: 'The newest price is too old to trade against — paper orders only fill on fresh quotes. Wait for the feed to refresh and try again.',
    MISSING_QUOTE: 'No price is available for this symbol right now, so the order was not placed.',
    INSUFFICIENT_CASH: 'The account does not have enough cash for this order.',
    INSUFFICIENT_POSITION: 'The account does not hold enough of this symbol for that order (shorting is off for this account, or the sale exceeds the position).',
    ACCOUNT_NOT_FOUND: 'That paper account no longer exists.',
    ACCOUNT_EXISTS: 'An account with that name already exists — pick a different name.',
    ORDER_NOT_FOUND: 'That order is no longer open.',
    INVALID_ORDER: 'The order was rejected as invalid.',
    INVALID_ACCOUNT: 'The account details were rejected as invalid.',
    SIMULATED_VENUE_ERROR: 'SIMULATED venue error — the fidelity simulation rejected this order on purpose. It is labeled simulated in the log below; nothing real failed.',
  };
  function makeErr(code, message, status) {
    var e = new Error(message || code || 'Request failed');
    e.code = code || null;
    e.serverMessage = message || null;
    e.status = status || null;
    e.isPaperViewError = true;
    return e;
  }
  function errFromBody(j, status) {
    var code = null, msg = null;
    if (j && typeof j === 'object') {
      if (j.error && typeof j.error === 'object') { code = j.error.code || null; msg = j.error.message || null; }
      else if (typeof j.error === 'string') { msg = j.error; }
      if (!code && j.code) code = j.code;
      if (!msg && j.message) msg = j.message;
    }
    return makeErr(code, msg || (status ? 'Request failed — HTTP ' + status : 'Request failed'), status);
  }
  function isNetworkErr(e) {
    return !!e && !e.code && !e.status &&
      (e instanceof TypeError || /failed to fetch|network|load failed/i.test(e.message || ''));
  }
  function showErr(box, e, context) {
    if (!box) return;
    box.innerHTML = '';
    box.hidden = false;
    var main = h('div');
    if (isNetworkErr(e)) {
      main.textContent = 'The paper service did not answer — the terminal server may be down or still starting. Nothing was submitted; try again in a moment.';
    } else if (e && e.code && PLAIN[e.code]) {
      main.textContent = PLAIN[e.code];
    } else if (e && e.code && /^GUARDRAIL_/.test(e.code)) {
      main.textContent = 'A pre-trade GUARDRAIL rejected this order — it was not placed and nothing was clamped. The exact rule, limit and observed value are in the guardrail log below.';
    } else {
      main.textContent = (e && (e.serverMessage || e.message)) || 'Something went wrong.';
    }
    box.appendChild(main);
    var bits = [];
    if (e && e.code) bits.push(e.code);
    if (e && e.serverMessage && e.code && (PLAIN[e.code] || /^GUARDRAIL_/.test(e.code)) && e.serverMessage !== PLAIN[e.code]) {
      bits.push('server: ' + e.serverMessage);
    }
    if (e && e.status) bits.push('HTTP ' + e.status);
    if (context) bits.push(context);
    if (bits.length) box.appendChild(h('div', 'vb-errcode', bits.join(' · ')));
  }
  function showOk(box, text) {
    if (!box) return;
    box.innerHTML = '';
    box.hidden = false;
    box.appendChild(h('div', null, text));
  }
  function hideBox(box) { if (box) { box.hidden = true; box.innerHTML = ''; } }

  // ------------------------------------------------------------ api
  function apiReq(method, path, body) {
    var api = S.ctx && S.ctx.api;
    var p;
    if (typeof api === 'function') {
      p = Promise.resolve().then(function () { return api(path, { method: method, body: body }); });
    } else {
      p = fetch(path, {
        method: method,
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: body != null ? JSON.stringify(body) : undefined,
      }).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (j) {
          if (res.ok === false) throw errFromBody(j, res.status);
          return j;
        });
      });
    }
    return p.then(function (res) {
      if (res && typeof res === 'object' && res.error) throw errFromBody(res, null);
      return res;
    }).catch(function (e) {
      if (e && e.isPaperViewError) throw e;
      if (e && e.body) throw errFromBody(e.body, e.status);
      throw e;
    });
  }

  // ------------------------------------------------------------ data flow
  function normalizeAccounts(j) {
    var list = null;
    if (Array.isArray(j)) list = j;
    else if (j && Array.isArray(j.accounts)) list = j.accounts;
    else if (j && Array.isArray(j.ids)) list = j.ids;
    if (!list) return [];
    return list.map(function (a) {
      return typeof a === 'string' ? a : (a && (a.id || a.name)) || null;
    }).filter(Boolean);
  }
  function unwrapAccount(j) {
    if (j && typeof j === 'object') {
      if (j.account && typeof j.account === 'object') return j.account;
      if (j.result && typeof j.result === 'object' && j.result.positions) return j.result;
    }
    return j;
  }
  function loadAccounts(keepSelection) {
    S.accountsState = 'loading';
    renderAccountBar();
    return apiReq('GET', '/api/terminal/paper/accounts').then(function (j) {
      if (!S.mounted) return;
      S.accounts = normalizeAccounts(j);
      if (!keepSelection || S.accounts.indexOf(S.accountId) === -1) {
        S.accountId = S.accounts.length ? S.accounts[0] : null;
      }
      S.accountsState = S.accounts.length ? 'ready' : 'empty';
      renderAccountBar();
      if (S.accountId) loadAccount();
      else { S.account = null; renderAll(); }
    }).catch(function (e) {
      if (!S.mounted) return;
      S.accountsState = 'unreachable';
      S.accountsError = e;
      renderAccountBar();
      renderAll();
    });
  }
  function loadAccount() {
    if (!S.accountId) return Promise.resolve();
    var id = S.accountId;
    return apiReq('GET', '/api/terminal/paper/account?id=' + encodeURIComponent(id)).then(function (j) {
      if (!S.mounted || S.accountId !== id) return;
      S.account = unwrapAccount(j);
      S.accountError = null;
      renderAll();
      loadFills(id);
    }).catch(function (e) {
      if (!S.mounted || S.accountId !== id) return;
      S.account = null;
      S.accountError = e;
      renderAll();
    });
  }
  // Fills ride the export payload (the account view carries none);
  // the same payload backs the JSON/CSV download buttons.
  function loadFills(id) {
    return apiReq('GET', '/api/terminal/paper/export?accountId=' + encodeURIComponent(id)).then(function (r) {
      if (!S.mounted || S.accountId !== id) return;
      S.exportData = r;
      S.fills = (r && r.json && Array.isArray(r.json.fills)) ? r.json.fills : [];
      S.fillsFor = id;
      renderFills();
    }).catch(function () {
      if (!S.mounted || S.accountId !== id) return;
      S.fills = null;
      S.fillsFor = id;
      renderFills();
    });
  }

  // ------------------------------------------------------------ skeleton
  function panel(title, noteText) {
    var p = h('section', 'tpanel vb-panel');
    var hd = h('div', 'tp-head');
    hd.appendChild(h('span', null, title));
    if (noteText != null) hd.appendChild(h('span', 'tp-head-note', noteText));
    p.appendChild(hd);
    var body = h('div', 'tp-body');
    p.appendChild(body);
    return { panel: p, body: body, note: hd.lastChild };
  }
  function buildSkeleton() {
    var el = S.el;
    el.innerHTML = '';
    var wrap = h('div', 'vb-wrap');

    // ---- account bar
    var acct = h('div', 'tpanel vb-acct');
    var ah = h('div', 'tp-head');
    ah.appendChild(h('span', null, 'PAPER LAB — ACCOUNTS'));
    ah.appendChild(h('span', 'tp-head-note', 'FAKE MONEY · LOCAL ONLY · NO BROKER CONNECTED'));
    acct.appendChild(ah);
    var arow = h('div', 'vb-acctrow');
    arow.appendChild(h('label', 'vb-lab', 'ACCOUNT'));
    S.acctSel = h('select', 'vb-sel vb-acctsel');
    S.acctSel.addEventListener('change', function () {
      S.accountId = S.acctSel.value || null;
      S.account = null; S.fills = null; S.analytics = null;
      renderAll();
      loadAccount();
    });
    arow.appendChild(S.acctSel);
    S.newBtn = h('button', 'vb-btn', 'NEW ACCOUNT');
    S.newBtn.type = 'button';
    S.newBtn.addEventListener('click', function () { openForm('create'); });
    arow.appendChild(S.newBtn);
    S.editBtn = h('button', 'vb-btn', 'EDIT CONFIG');
    S.editBtn.type = 'button';
    S.editBtn.addEventListener('click', function () { openForm('edit'); });
    arow.appendChild(S.editBtn);
    S.refreshBtn = h('button', 'vb-btn', 'REFRESH');
    S.refreshBtn.type = 'button';
    S.refreshBtn.addEventListener('click', function () { loadAccounts(true); });
    arow.appendChild(S.refreshBtn);
    S.statsEl = h('div', 'vb-stats');
    arow.appendChild(S.statsEl);
    acct.appendChild(arow);

    // lifecycle row
    var lrow = h('div', 'vb-acctrow vb-liferow');
    lrow.appendChild(h('label', 'vb-lab', 'AMOUNT $'));
    S.lifeAmt = h('input', 'vb-in vb-lifeamt');
    S.lifeAmt.type = 'number'; S.lifeAmt.min = '0'; S.lifeAmt.step = 'any'; S.lifeAmt.placeholder = '0.00';
    lrow.appendChild(S.lifeAmt);
    [['TOP UP', 'topup'], ['WITHDRAW', 'withdraw'], ['RESET', 'reset'], ['CLONE', 'clone'], ['ARCHIVE', 'archive'], ['DELETE', 'delete']]
      .forEach(function (pair) {
        var b = h('button', 'vb-btn' + (pair[1] === 'delete' || pair[1] === 'reset' ? ' vb-dangerbtn' : ''), pair[0]);
        b.type = 'button';
        b.addEventListener('click', function () { onLifecycle(pair[1], b); });
        lrow.appendChild(b);
        if (pair[1] === 'delete') S.deleteBtn = b;
      });
    acct.appendChild(lrow);
    S.lifeMsg = h('div', 'vb-acctmsg');
    acct.appendChild(S.lifeMsg);

    S.formHost = h('div');
    acct.appendChild(S.formHost);
    S.acctMsg = h('div', 'vb-acctmsg');
    acct.appendChild(S.acctMsg);
    wrap.appendChild(acct);

    // ---- main split
    var main = h('div', 'vb-main');
    var left = h('div', 'vb-col');
    var right = h('div', 'vb-col');

    var pos = panel('POSITIONS', '');
    S.posBody = pos.body; S.posNote = pos.note;
    left.appendChild(pos.panel);
    var ord = panel('ORDERS — OPEN + PENDING', '');
    S.ordBody = ord.body; S.ordNote = ord.note;
    left.appendChild(ord.panel);
    var fil = panel('FILLS HISTORY', 'FROM THE ACCOUNT LEDGER (EXPORT)');
    S.fillBody = fil.body;
    left.appendChild(fil.panel);

    right.appendChild(buildTicket());
    var hon = panel('SIMULATION HONESTY', 'WHAT IS NOT SIMULATED · GUARDRAILS · SIM LOG');
    S.honBody = hon.body;
    right.appendChild(hon.panel);
    right.appendChild(buildAnalytics());
    right.appendChild(buildGate());

    main.appendChild(left);
    main.appendChild(right);
    wrap.appendChild(main);
    el.appendChild(wrap);
  }

  // ---- create / edit config form (one form, two modes)
  function numField(label, val, step) {
    var wrap = h('label', 'vb-lab vb-nf', label);
    var inp = h('input', 'vb-in');
    inp.type = 'number'; inp.step = step || 'any';
    if (val != null) inp.value = String(val);
    wrap.appendChild(inp);
    return { wrap: wrap, input: inp };
  }
  function openForm(mode) {
    if (mode === 'edit' && !S.account) return;
    if (S.formMode === mode) { closeForm(); return; }
    S.formMode = mode;
    buildForm();
  }
  function closeForm() {
    S.formMode = null;
    S.formHost.innerHTML = '';
  }
  function buildForm() {
    var mode = S.formMode;
    var a = mode === 'edit' ? S.account : null;
    var host = S.formHost;
    host.innerHTML = '';
    var f = h('form', 'vb-form vb-configform');
    f.appendChild(h('div', 'vb-formtitle', mode === 'create' ? 'NEW PAPER ACCOUNT' : 'EDIT CONFIG — ' + (a ? a.id : '')));

    if (mode === 'create') {
      f.appendChild(h('label', 'vb-lab', 'PRESET'));
      S.fPreset = h('select', 'vb-sel');
      var none = h('option', null, 'CUSTOM — SET EVERYTHING BELOW'); none.value = '';
      S.fPreset.appendChild(none);
      S.presets.forEach(function (p) {
        var o = h('option', null, p.label); o.value = p.key;
        S.fPreset.appendChild(o);
      });
      S.fPreset.addEventListener('change', function () { applyPresetToForm(); });
      f.appendChild(S.fPreset);
      f.appendChild(h('label', 'vb-lab', 'ACCOUNT ID'));
      S.fId = h('input', 'vb-in');
      S.fId.type = 'text'; S.fId.placeholder = 'e.g. MAIN'; S.fId.autocomplete = 'off'; S.fId.spellcheck = false;
      f.appendChild(S.fId);
      f.appendChild(h('label', 'vb-lab', 'STARTING CASH $'));
      S.fCash = h('input', 'vb-in');
      S.fCash.type = 'number'; S.fCash.min = '0'; S.fCash.step = 'any'; S.fCash.value = '100000';
      f.appendChild(S.fCash);
    }
    f.appendChild(h('label', 'vb-lab', 'DISPLAY NAME'));
    S.fName = h('input', 'vb-in');
    S.fName.type = 'text'; S.fName.autocomplete = 'off'; S.fName.spellcheck = false;
    if (a && a.name) S.fName.value = a.name;
    f.appendChild(S.fName);

    // ADVANCED — the depth lives here, per the UI law.
    var adv = h('details', 'vb-adv');
    var sum = h('summary', null, 'ADVANCED — FEES · SLIPPAGE · SHORTING · GUARDRAILS · FIDELITY');
    adv.appendChild(sum);
    var advBody = h('div', 'vb-advbody');

    advBody.appendChild(h('label', 'vb-lab', 'ACCOUNT TYPE'));
    S.fType = h('select', 'vb-sel');
    [['cash', 'CASH'], ['margin-sim', 'MARGIN-SIM (SIMULATED MARGIN)']].forEach(function (pair) {
      var o = h('option', null, pair[1]); o.value = pair[0]; S.fType.appendChild(o);
    });
    if (a && a.accountType) S.fType.value = a.accountType;
    S.fType.disabled = mode === 'edit'; // structural — not editable in place
    advBody.appendChild(S.fType);
    var lev = numField('LEVERAGE CAP (MARGIN-SIM)', a && a.leverageCap != null ? a.leverageCap : 1);
    S.fLev = lev.input; S.fLev.disabled = mode === 'edit';
    advBody.appendChild(lev.wrap);

    advBody.appendChild(h('label', 'vb-lab', 'FEE MODEL'));
    S.fFeeKind = h('select', 'vb-sel');
    [['zero', 'ZERO'], ['pct', '% OF VALUE'], ['perShare', 'PER SHARE (IBKR SHAPE)'], ['flat', 'FLAT PER ORDER']].forEach(function (pair) {
      var o = h('option', null, pair[1]); o.value = pair[0]; S.fFeeKind.appendChild(o);
    });
    advBody.appendChild(S.fFeeKind);
    S.fFeeFields = h('div', 'vb-feefields');
    advBody.appendChild(S.fFeeFields);
    S.fFeeKind.addEventListener('change', renderFeeFields);

    advBody.appendChild(h('label', 'vb-lab', 'SLIPPAGE MODEL'));
    S.fSlipKind = h('select', 'vb-sel');
    [['none', 'NONE'], ['fixedBps', 'FIXED BPS']].forEach(function (pair) {
      var o = h('option', null, pair[1]); o.value = pair[0]; S.fSlipKind.appendChild(o);
    });
    advBody.appendChild(S.fSlipKind);
    S.fSlipFields = h('div', 'vb-feefields');
    advBody.appendChild(S.fSlipFields);
    S.fSlipKind.addEventListener('change', renderSlipFields);

    var shortRow = h('label', 'vb-checkrow');
    S.fShort = h('input');
    S.fShort.type = 'checkbox';
    if (a && a.shorting) S.fShort.checked = true;
    shortRow.appendChild(S.fShort);
    shortRow.appendChild(h('span', null, ' SHORTING (SIMULATED — NO BORROW / LOCATE / RECALL)'));
    advBody.appendChild(shortRow);

    advBody.appendChild(h('div', 'vb-subhead', 'GUARDRAILS — PRE-TRADE RISK GATE (BLANK = OFF; A TRIP REJECTS, NEVER CLAMPS)'));
    var g = (a && a.guardrails) || {};
    S.gMaxOrder = numField('MAX ORDER VALUE $', g.maxOrderValue); advBody.appendChild(S.gMaxOrder.wrap);
    S.gMaxPos = numField('MAX POSITION SIZE (QTY)', g.maxPositionSize); advBody.appendChild(S.gMaxPos.wrap);
    S.gMaxGross = numField('MAX GROSS EXPOSURE $', g.maxGrossExposure); advBody.appendChild(S.gMaxGross.wrap);
    S.gMaxLoss = numField('MAX DAILY LOSS $ (VS DAY-START EQUITY)', g.maxDailyLoss); advBody.appendChild(S.gMaxLoss.wrap);
    S.gWinCount = numField('MAX ORDERS PER WINDOW — COUNT', g.maxOrdersPerWindow ? g.maxOrdersPerWindow.count : null, '1'); advBody.appendChild(S.gWinCount.wrap);
    S.gWinMs = numField('WINDOW LENGTH (SECONDS)', g.maxOrdersPerWindow ? g.maxOrdersPerWindow.windowMs / 1000 : null); advBody.appendChild(S.gWinMs.wrap);
    advBody.appendChild(h('label', 'vb-lab', 'RESTRICTED SYMBOLS (COMMA LIST)'));
    S.gRestricted = h('input', 'vb-in');
    S.gRestricted.type = 'text'; S.gRestricted.placeholder = 'e.g. GME, TSLA';
    if (g.restrictedSymbols && g.restrictedSymbols.length) S.gRestricted.value = g.restrictedSymbols.join(', ');
    advBody.appendChild(S.gRestricted);

    advBody.appendChild(h('div', 'vb-subhead', 'SIMULATION FIDELITY — OPT-IN REALISM, EVERY ARTIFACT LABELED SIMULATED'));
    var fd = (a && a.fidelity) || {};
    S.fdLatency = numField('FILL LATENCY (MS)', fd.fillLatencyMs != null ? fd.fillLatencyMs : 0, '1'); advBody.appendChild(S.fdLatency.wrap);
    S.fdErrPct = numField('SIMULATED VENUE-ERROR RATE (%)', fd.orderErrorRate != null ? fd.orderErrorRate * 100 : 0); advBody.appendChild(S.fdErrPct.wrap);
    S.fdSeed = numField('ERROR SEED (INTEGER, BLANK = ACCOUNT HASH)', fd.errorSeed, '1'); advBody.appendChild(S.fdSeed.wrap);
    S.fdQuoteAge = numField('MAX QUOTE AGE (SECONDS, BLANK = STORE DEFAULT)', fd.maxQuoteAgeMs != null ? fd.maxQuoteAgeMs / 1000 : null); advBody.appendChild(S.fdQuoteAge.wrap);

    f.appendChild(adv);

    var submit = h('button', 'vb-btn vb-formsubmit', mode === 'create' ? 'CREATE ACCOUNT' : 'SAVE CONFIG');
    submit.type = 'submit';
    f.appendChild(submit);
    S.formErr = h('div', 'vb-err'); S.formErr.hidden = true;
    f.appendChild(S.formErr);
    f.addEventListener('submit', onSubmitForm);
    host.appendChild(f);

    if (a) fillFormFromAccount(a);
    renderFeeFields();
    renderSlipFields();
  }
  function renderFeeFields() {
    if (!S.fFeeFields) return;
    var kind = S.fFeeKind.value;
    S.fFeeFields.innerHTML = '';
    S.feeInputs = {};
    if (kind === 'pct') {
      S.feeInputs.pct = numField('FEE % OF VALUE', 0.1);
      S.fFeeFields.appendChild(S.feeInputs.pct.wrap);
    } else if (kind === 'perShare') {
      S.feeInputs.perShare = numField('PER SHARE $', 0.005);
      S.feeInputs.minFee = numField('MIN FEE $', 1);
      S.feeInputs.maxPct = numField('MAX % OF VALUE (CAP)', 1);
      S.fFeeFields.appendChild(S.feeInputs.perShare.wrap);
      S.fFeeFields.appendChild(S.feeInputs.minFee.wrap);
      S.fFeeFields.appendChild(S.feeInputs.maxPct.wrap);
    } else if (kind === 'flat') {
      S.feeInputs.amount = numField('FLAT FEE $', 0);
      S.fFeeFields.appendChild(S.feeInputs.amount.wrap);
    }
  }
  function renderSlipFields() {
    if (!S.fSlipFields) return;
    S.fSlipFields.innerHTML = '';
    S.slipInputs = {};
    if (S.fSlipKind.value === 'fixedBps') {
      S.slipInputs.bps = numField('SLIPPAGE (BPS)', 0);
      S.fSlipFields.appendChild(S.slipInputs.bps.wrap);
    }
  }
  function fillFormFromAccount(a) {
    var fm = a.feeModel || { kind: 'zero' };
    S.fFeeKind.value = fm.kind || 'zero';
    renderFeeFields();
    if (S.feeInputs) {
      if (fm.kind === 'pct' && S.feeInputs.pct) S.feeInputs.pct.input.value = String((fm.pct || 0) * 100);
      if (fm.kind === 'perShare') {
        if (S.feeInputs.perShare) S.feeInputs.perShare.input.value = String(fm.perShare != null ? fm.perShare : '');
        if (S.feeInputs.minFee) S.feeInputs.minFee.input.value = String(fm.minFee != null ? fm.minFee : '');
        if (S.feeInputs.maxPct) S.feeInputs.maxPct.input.value = String(fm.maxPctOfValue != null ? fm.maxPctOfValue * 100 : '');
      }
      if (fm.kind === 'flat' && S.feeInputs.amount) S.feeInputs.amount.input.value = String(fm.amount != null ? fm.amount : '');
    }
    var sm = a.slippageModel || { kind: 'none' };
    S.fSlipKind.value = sm.kind || 'none';
    renderSlipFields();
    if (sm.kind === 'fixedBps' && S.slipInputs && S.slipInputs.bps) S.slipInputs.bps.input.value = String(sm.bps != null ? sm.bps : '');
  }
  function applyPresetToForm() {
    var key = S.fPreset.value;
    var p = S.presets.filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    var c = p.config || {};
    if (S.fId && !S.fId.value) S.fId.value = p.key;
    if (S.fName) S.fName.value = c.name || '';
    if (S.fCash && c.startingCash != null) S.fCash.value = String(c.startingCash);
    if (S.fType && c.accountType) S.fType.value = c.accountType;
    if (S.fLev && c.leverageCap != null) S.fLev.value = String(c.leverageCap);
    fillFormFromAccount({ feeModel: c.feeModel, slippageModel: c.slippageModel, shorting: c.shorting });
    if (S.fShort && c.shorting != null) S.fShort.checked = !!c.shorting;
  }
  function numOrNull(inp) {
    if (!inp) return null;
    var v = parseFloat(inp.value);
    return isFinite(v) ? v : null;
  }
  function collectConfig() {
    var feeKind = S.fFeeKind.value;
    var feeModel = { kind: feeKind };
    if (feeKind === 'pct') feeModel.pct = (numOrNull(S.feeInputs.pct.input) || 0) / 100;
    if (feeKind === 'perShare') {
      feeModel.perShare = numOrNull(S.feeInputs.perShare.input) || 0;
      feeModel.minFee = numOrNull(S.feeInputs.minFee.input) || 0;
      var mp = numOrNull(S.feeInputs.maxPct.input);
      feeModel.maxPctOfValue = mp == null ? null : mp / 100;
    }
    if (feeKind === 'flat') feeModel.amount = numOrNull(S.feeInputs.amount.input) || 0;
    var slippageModel = { kind: S.fSlipKind.value };
    if (slippageModel.kind === 'fixedBps') slippageModel.bps = numOrNull(S.slipInputs.bps.input) || 0;
    var guardrails = {
      maxOrderValue: numOrNull(S.gMaxOrder.input),
      maxPositionSize: numOrNull(S.gMaxPos.input),
      maxGrossExposure: numOrNull(S.gMaxGross.input),
      maxDailyLoss: numOrNull(S.gMaxLoss.input),
      maxOrdersPerWindow: null,
      restrictedSymbols: (S.gRestricted.value || '').split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean),
    };
    var wc = numOrNull(S.gWinCount.input), wsec = numOrNull(S.gWinMs.input);
    if (wc != null && wsec != null) guardrails.maxOrdersPerWindow = { count: Math.floor(wc), windowMs: wsec * 1000 };
    var fidelity = {
      fillLatencyMs: numOrNull(S.fdLatency.input) || 0,
      orderErrorRate: (numOrNull(S.fdErrPct.input) || 0) / 100,
      errorSeed: numOrNull(S.fdSeed.input),
      maxQuoteAgeMs: numOrNull(S.fdQuoteAge.input) == null ? null : numOrNull(S.fdQuoteAge.input) * 1000,
    };
    return { feeModel: feeModel, slippageModel: slippageModel, guardrails: guardrails, fidelity: fidelity, shorting: !!S.fShort.checked };
  }
  function onSubmitForm(ev) {
    ev.preventDefault();
    hideBox(S.formErr);
    var cfg = collectConfig();
    if (S.formMode === 'create') {
      var id = (S.fId.value || '').trim();
      var cash = parseFloat(S.fCash.value);
      if (!id) { showErr(S.formErr, makeErr('INVALID_ACCOUNT', 'Give the account an ID.')); return; }
      if (!isFinite(cash) || cash <= 0) { showErr(S.formErr, makeErr('INVALID_ACCOUNT', 'Starting cash must be a positive number.')); return; }
      var config = {
        name: (S.fName.value || '').trim() || id, startingCash: cash,
        accountType: S.fType.value, leverageCap: numOrNull(S.fLev.input) || 1,
        feeModel: cfg.feeModel, slippageModel: cfg.slippageModel,
        guardrails: cfg.guardrails, fidelity: cfg.fidelity, shorting: cfg.shorting,
      };
      var presetKey = S.fPreset && S.fPreset.value ? S.fPreset.value : null;
      apiReq('POST', '/api/terminal/paper/create', { id: id, preset: presetKey || undefined, config: config }).then(function () {
        if (!S.mounted) return;
        S.accountId = id;
        closeForm();
        loadAccounts(true);
      }).catch(function (e) { if (S.mounted) showErr(S.formErr, e); });
    } else {
      var patch = {
        name: (S.fName.value || '').trim() || undefined,
        feeModel: cfg.feeModel, slippageModel: cfg.slippageModel,
        guardrails: cfg.guardrails, fidelity: cfg.fidelity, shorting: cfg.shorting,
      };
      apiReq('POST', '/api/terminal/paper/config', { accountId: S.accountId, patch: patch }).then(function () {
        if (!S.mounted) return;
        closeForm();
        loadAccount();
      }).catch(function (e) { if (S.mounted) showErr(S.formErr, e); });
    }
  }

  // ------------------------------------------------------------ lifecycle
  var lifeArmed = {};
  function onLifecycle(kind, btn) {
    if (!S.accountId) { showLife('Select an account first.', true); return; }
    if ((kind === 'reset' || kind === 'delete') && !lifeArmed[kind]) {
      lifeArmed[kind] = true;
      var old = btn.textContent;
      btn.textContent = 'CONFIRM ' + old + '?';
      setTimeout(function () { lifeArmed[kind] = false; btn.textContent = old; }, 3000);
      return;
    }
    lifeArmed[kind] = false;
    var amt = parseFloat(S.lifeAmt.value);
    var body = { accountId: S.accountId };
    if (kind === 'topup' || kind === 'withdraw') {
      if (!isFinite(amt) || amt <= 0) { showLife('Enter a positive amount first.', true); return; }
      body.amount = amt;
    }
    if (kind === 'clone') body.newId = S.accountId + '-copy';
    btn.disabled = true;
    apiReq('POST', '/api/terminal/paper/' + kind, body).then(function () {
      if (!S.mounted) return;
      btn.disabled = false;
      showLife(kind.toUpperCase() + ' done — ' + S.accountId + '.', false);
      if (kind === 'delete') { S.accountId = null; S.account = null; loadAccounts(false); }
      else if (kind === 'clone') loadAccounts(true);
      else loadAccount();
      if (kind === 'archive') loadAccounts(true);
    }).catch(function (e) {
      if (!S.mounted) return;
      btn.disabled = false;
      showLife(null, false);
      var box = h('div', 'vb-err'); box.hidden = false;
      showErr(box, e);
      S.lifeMsg.innerHTML = '';
      S.lifeMsg.appendChild(box);
    });
  }
  function showLife(text, isErr) {
    S.lifeMsg.innerHTML = '';
    if (!text) return;
    S.lifeMsg.appendChild(h('div', isErr ? 'vb-err-inline' : 'vb-note', text));
  }

  // ------------------------------------------------------------ ticket
  var ORDER_TYPES = [
    ['market', 'MARKET'], ['limit', 'LIMIT'], ['stop', 'STOP'],
    ['stop-limit', 'STOP-LIMIT'], ['trailing', 'TRAILING'], ['bracket', 'BRACKET']
  ];
  function buildTicket() {
    var p = h('section', 'tpanel vb-panel');
    var hd = h('div', 'tp-head');
    hd.appendChild(h('span', null, 'ORDER TICKET'));
    hd.appendChild(h('span', 'tp-head-note', 'PAPER · FILLS AT LIVE QUOTE'));
    p.appendChild(hd);
    var f = h('form', 'vb-form');
    f.appendChild(h('label', 'vb-lab', 'SYMBOL'));
    S.tSym = h('input', 'vb-in vb-tsym');
    S.tSym.type = 'text'; S.tSym.autocomplete = 'off'; S.tSym.spellcheck = false; S.tSym.placeholder = 'AAPL';
    f.appendChild(S.tSym);
    f.appendChild(h('label', 'vb-lab', 'SIDE'));
    var seg = h('div', 'vb-seg');
    S.buyBtn = h('button', 'vb-segbtn buy active', 'BUY'); S.buyBtn.type = 'button';
    S.sellBtn = h('button', 'vb-segbtn sell', 'SELL'); S.sellBtn.type = 'button';
    S.buyBtn.addEventListener('click', function () { setSide('buy'); });
    S.sellBtn.addEventListener('click', function () { setSide('sell'); });
    seg.appendChild(S.buyBtn); seg.appendChild(S.sellBtn);
    f.appendChild(seg);
    f.appendChild(h('label', 'vb-lab', 'TYPE'));
    var seg2 = h('div', 'vb-seg vb-seg-wrap');
    S.typeBtns = {};
    ORDER_TYPES.forEach(function (pair) {
      var b = h('button', 'vb-segbtn' + (pair[0] === 'market' ? ' active' : ''), pair[1]);
      b.type = 'button';
      b.addEventListener('click', function () { setType(pair[0]); });
      S.typeBtns[pair[0]] = b;
      seg2.appendChild(b);
    });
    f.appendChild(seg2);
    S.typeFields = h('div');
    f.appendChild(S.typeFields);
    f.appendChild(h('label', 'vb-lab', 'QUANTITY'));
    S.tQty = h('input', 'vb-in');
    S.tQty.type = 'number'; S.tQty.min = '0'; S.tQty.step = 'any'; S.tQty.placeholder = '0';
    f.appendChild(S.tQty);
    S.tifRow = h('div');
    f.appendChild(S.tifRow);
    S.placeBtn = h('button', 'vb-place buy', 'PLACE PAPER BUY');
    S.placeBtn.type = 'submit';
    f.appendChild(S.placeBtn);
    S.tOk = h('div', 'vb-ok'); S.tOk.hidden = true; f.appendChild(S.tOk);
    S.tErr = h('div', 'vb-err'); S.tErr.hidden = true; f.appendChild(S.tErr);
    f.addEventListener('submit', onPlaceOrder);
    p.appendChild(f);
    renderTypeFields();
    return p;
  }
  function setSide(side) {
    S.side = side;
    S.buyBtn.classList.toggle('active', side === 'buy');
    S.sellBtn.classList.toggle('active', side === 'sell');
    S.placeBtn.textContent = 'PLACE PAPER ' + side.toUpperCase() + (S.otype === 'bracket' ? ' BRACKET' : '');
    S.placeBtn.className = 'vb-place ' + side;
  }
  function setType(t) {
    S.otype = t;
    Object.keys(S.typeBtns).forEach(function (k) { S.typeBtns[k].classList.toggle('active', k === t); });
    renderTypeFields();
    setSide(S.side);
  }
  function priceField(label, key, placeholder) {
    var row = h('div', 'vb-fieldrow');
    row.appendChild(h('label', 'vb-lab', label));
    var inp = h('input', 'vb-in');
    inp.type = 'number'; inp.min = '0'; inp.step = 'any'; inp.placeholder = placeholder || '0.00';
    row.appendChild(inp);
    S.tf = S.tf || {};
    S.tf[key] = inp;
    return row;
  }
  function renderTypeFields() {
    if (!S.typeFields) return;
    S.typeFields.innerHTML = '';
    S.tifRow.innerHTML = '';
    S.tf = {};
    var t = S.otype;
    if (t === 'limit') {
      S.typeFields.appendChild(priceField('LIMIT PRICE', 'limitPrice'));
    } else if (t === 'stop') {
      S.typeFields.appendChild(priceField('STOP PRICE', 'stopPrice'));
    } else if (t === 'stop-limit') {
      S.typeFields.appendChild(priceField('STOP PRICE', 'stopPrice'));
      S.typeFields.appendChild(priceField('LIMIT PRICE', 'limitPrice'));
    } else if (t === 'trailing') {
      S.typeFields.appendChild(priceField('TRAIL % (E.G. 5 = 5%)', 'trailPct'));
      S.typeFields.appendChild(priceField('OR TRAIL POINTS', 'trailPoints'));
    } else if (t === 'bracket') {
      var row = h('div', 'vb-fieldrow');
      row.appendChild(h('label', 'vb-lab', 'ENTRY'));
      S.tf.entryType = h('select', 'vb-sel');
      [['market', 'MARKET'], ['limit', 'LIMIT']].forEach(function (pair) {
        var o = h('option', null, pair[1]); o.value = pair[0]; S.tf.entryType.appendChild(o);
      });
      row.appendChild(S.tf.entryType);
      S.typeFields.appendChild(row);
      S.typeFields.appendChild(priceField('ENTRY LIMIT PRICE (LIMIT ENTRIES)', 'limitPrice'));
      S.typeFields.appendChild(priceField('TAKE-PROFIT PRICE', 'takeProfitPrice'));
      S.typeFields.appendChild(priceField('OR TAKE-PROFIT %', 'takeProfitPct'));
      S.typeFields.appendChild(priceField('STOP-LOSS PRICE', 'stopLossPrice'));
      S.typeFields.appendChild(priceField('OR STOP-LOSS %', 'stopLossPct'));
      var note = h('div', 'vb-note', 'Children stay PENDING until the entry fills, then run OCO: first child to fill cancels the other. % legs resolve against the entry fill price.');
      S.typeFields.appendChild(note);
    }
    if (t !== 'market') {
      var trow = h('div', 'vb-fieldrow');
      trow.appendChild(h('label', 'vb-lab', 'TIME IN FORCE'));
      S.tf.tif = h('select', 'vb-sel');
      [['GTC', 'GTC'], ['GTD', 'GTD (EXPIRES)']].forEach(function (pair) {
        var o = h('option', null, pair[1]); o.value = pair[0]; S.tf.tif.appendChild(o);
      });
      trow.appendChild(S.tf.tif);
      S.tf.expires = h('input', 'vb-in');
      S.tf.expires.type = 'datetime-local';
      S.tf.expires.title = 'GTD expiry';
      trow.appendChild(S.tf.expires);
      S.tifRow.appendChild(trow);
      var dnote = h('div', 'vb-note', 'DAY orders are not supported — there is no market-session calendar yet, and a fake session boundary would be a lie. Use GTC or GTD.');
      S.tifRow.appendChild(dnote);
    }
  }
  function tfNum(key) {
    var inp = S.tf && S.tf[key];
    if (!inp) return null;
    var v = parseFloat(inp.value);
    return isFinite(v) && v > 0 ? v : null;
  }
  function onPlaceOrder(ev) {
    ev.preventDefault();
    hideBox(S.tOk); hideBox(S.tErr);
    if (!S.accountId) { showErr(S.tErr, makeErr('ACCOUNT_NOT_FOUND', 'Create or select a paper account first.')); return; }
    if (S.account && S.account.status === 'archived') { showErr(S.tErr, makeErr('ACCOUNT_ARCHIVED', 'This account is archived — orders are closed. Clone or create a new account to trade.')); return; }
    var sym = (S.tSym.value || '').trim().toUpperCase() || ctxSymbol();
    var qty = parseFloat(S.tQty.value);
    if (!sym) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Enter a symbol.')); return; }
    if (!isFinite(qty) || qty <= 0) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Quantity must be a positive number.')); return; }
    var base = { accountId: S.accountId, symbol: sym, side: S.side, qty: qty };
    var path = '/api/terminal/paper/order';
    var body = base;
    function tifInto(b) {
      if (S.tf && S.tf.tif && S.tf.tif.value === 'GTD') {
        b.tif = 'GTD';
        var ex = S.tf.expires && S.tf.expires.value ? new Date(S.tf.expires.value) : null;
        if (!ex || isNaN(ex.getTime())) { showErr(S.tErr, makeErr('INVALID_ORDER', 'GTD needs an expiry date/time.')); return false; }
        b.expiresAt = ex.toISOString();
      }
      return true;
    }
    if (S.otype === 'market') { body.type = 'market'; }
    else if (S.otype === 'limit') {
      var lp = tfNum('limitPrice');
      if (lp == null) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Limit price must be a positive number.')); return; }
      body.type = 'limit'; body.limitPrice = lp;
      if (!tifInto(body)) return;
    } else if (S.otype === 'stop') {
      var sp = tfNum('stopPrice');
      if (sp == null) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Stop price must be a positive number.')); return; }
      body.stopPrice = sp; path = '/api/terminal/paper/order/stop';
      if (!tifInto(body)) return;
    } else if (S.otype === 'stop-limit') {
      var sp2 = tfNum('stopPrice'), lp2 = tfNum('limitPrice');
      if (sp2 == null || lp2 == null) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Stop and limit prices must be positive numbers.')); return; }
      body.stopPrice = sp2; body.limitPrice = lp2; path = '/api/terminal/paper/order/stop-limit';
      if (!tifInto(body)) return;
    } else if (S.otype === 'trailing') {
      var tpct = tfNum('trailPct'), tpts = tfNum('trailPoints');
      if ((tpct == null) === (tpts == null)) { showErr(S.tErr, makeErr('INVALID_ORDER', 'Give exactly one of trail % or trail points.')); return; }
      if (tpct != null) body.trailPct = tpct / 100;
      if (tpts != null) body.trailPoints = tpts;
      path = '/api/terminal/paper/order/trailing';
      if (!tifInto(body)) return;
    } else if (S.otype === 'bracket') {
      body.entryType = S.tf.entryType ? S.tf.entryType.value : 'market';
      if (body.entryType === 'limit') {
        var elp = tfNum('limitPrice');
        if (elp == null) { showErr(S.tErr, makeErr('INVALID_ORDER', 'A limit entry needs an entry limit price.')); return; }
        body.limitPrice = elp;
      }
      var tpp = tfNum('takeProfitPrice'), tpc = tfNum('takeProfitPct');
      var slp = tfNum('stopLossPrice'), slc = tfNum('stopLossPct');
      if ((tpp == null) === (tpc == null) || (slp == null) === (slc == null)) {
        showErr(S.tErr, makeErr('INVALID_ORDER', 'Bracket needs exactly one take-profit (price or %) and one stop-loss (price or %).'));
        return;
      }
      if (tpp != null) body.takeProfitPrice = tpp; else body.takeProfitPct = tpc / 100;
      if (slp != null) body.stopLossPrice = slp; else body.stopLossPct = slc / 100;
      path = '/api/terminal/paper/order/bracket';
      if (!tifInto(body)) return;
    }
    S.placeBtn.disabled = true;
    apiReq('POST', path, body).then(function (res) {
      if (!S.mounted) return;
      S.placeBtn.disabled = false;
      if (res && typeof res === 'object' && (res.positions || res.openOrders)) S.account = unwrapAccount(res);
      showOk(S.tOk, describePlacement(sym));
      renderAll();
      loadAccount();
    }).catch(function (e) {
      if (!S.mounted) return;
      S.placeBtn.disabled = false;
      showErr(S.tErr, e);
      renderHonesty(); // a guardrail trip lands in the log even when placement throws
    });
  }
  function describePlacement(sym) {
    var labels = { market: 'MARKET', limit: 'LIMIT', stop: 'STOP', 'stop-limit': 'STOP-LIMIT', trailing: 'TRAILING STOP', bracket: 'BRACKET' };
    return (labels[S.otype] || S.otype.toUpperCase()) + ' ' + S.side.toUpperCase() + ' — ' + sym +
      '. Account refreshed: fills appear under FILLS, working orders under ORDERS.';
  }
  function onCancel(orderId, btn) {
    if (!S.accountId || orderId == null) return;
    btn.disabled = true;
    apiReq('POST', '/api/terminal/paper/cancel', { accountId: S.accountId, orderId: orderId }).then(function () {
      if (!S.mounted) return;
      loadAccount();
    }).catch(function (e) {
      if (!S.mounted) return;
      btn.disabled = false;
      if (S.ordErr) showErr(S.ordErr, e);
    });
  }

  // ------------------------------------------------------------ analytics
  function buildAnalytics() {
    var p = h('section', 'tpanel vb-panel');
    var hd = h('div', 'tp-head');
    hd.appendChild(h('span', null, 'ANALYTICS'));
    hd.appendChild(h('span', 'tp-head-note', 'FLOW-ADJUSTED · MARKS: YAHOO DAILY CLOSES'));
    p.appendChild(hd);
    var body = h('div', 'tp-body');
    var row = h('div', 'vb-acctrow');
    S.anBtn = h('button', 'vb-btn', 'LOAD / REFRESH ANALYTICS');
    S.anBtn.type = 'button';
    S.anBtn.addEventListener('click', loadAnalytics);
    row.appendChild(S.anBtn);
    S.anExpJson = h('button', 'vb-btn', 'EXPORT JSON');
    S.anExpJson.type = 'button';
    S.anExpJson.addEventListener('click', function () { downloadExport('json'); });
    row.appendChild(S.anExpJson);
    S.anExpCsv = h('button', 'vb-btn', 'EXPORT CSV (FILLS LEDGER)');
    S.anExpCsv.type = 'button';
    S.anExpCsv.addEventListener('click', function () { downloadExport('csv'); });
    row.appendChild(S.anExpCsv);
    body.appendChild(row);
    S.anBody = h('div');
    S.anBody.appendChild(h('div', 'tp-empty',
      'Analytics are computed on demand — equity curve, flow-adjusted return (deposits never count as gains), per-symbol stats and the SPY overlay.'));
    body.appendChild(S.anBody);
    p.appendChild(body);
    return p;
  }
  function loadAnalytics() {
    if (!S.accountId) return;
    var id = S.accountId;
    S.anBody.innerHTML = '';
    S.anBody.appendChild(h('div', 'tp-empty', 'COMPUTING…'));
    apiReq('GET', '/api/terminal/paper/analytics?accountId=' + encodeURIComponent(id)).then(function (r) {
      if (!S.mounted || S.accountId !== id) return;
      S.analytics = r; S.analyticsFor = id;
      renderAnalytics();
    }).catch(function (e) {
      if (!S.mounted || S.accountId !== id) return;
      S.anBody.innerHTML = '';
      var box = h('div', 'vb-err'); box.hidden = false;
      showErr(box, e);
      S.anBody.appendChild(box);
    });
  }
  function statBox(label, value, clsName) {
    var d = h('div', 'vb-stat');
    d.appendChild(h('span', 'vb-sk', label));
    d.appendChild(h('span', 'vb-sv vb-num ' + (clsName || ''), value));
    return d;
  }
  function killCharts() {
    S.ros.forEach(function (ro) { try { ro.disconnect(); } catch (e) {} });
    S.ros = [];
    S.charts.forEach(function (c) { try { c.remove(); } catch (e) {} });
    S.charts = [];
  }
  function lineChart(host, seriesList, heightPx) {
    var LC = window.LightweightCharts;
    if (!LC || typeof LC.createChart !== 'function') return false;
    host.innerHTML = '';
    host.style.height = (heightPx || 180) + 'px';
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
      var ser = chart.addSeries(LC.LineSeries, { color: s.color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
      ser.setData(s.data);
    });
    chart.timeScale().fitContent();
    S.charts.push(chart);
    var ro = new ResizeObserver(function () {
      if (!S.mounted) return;
      var r = host.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) chart.applyOptions({ width: Math.floor(r.width), height: Math.floor(r.height) });
    });
    ro.observe(host);
    S.ros.push(ro);
    return true;
  }
  function seriesFrom(points, key) {
    var byDay = {};
    (points || []).forEach(function (p) {
      if (!p) return;
      var day = toDay(p.t);
      var v = p[key];
      if (day && isNum(v)) byDay[day] = v;
    });
    return Object.keys(byDay).sort().map(function (d) { return { time: d, value: byDay[d] }; });
  }
  function renderAnalytics() {
    var r = S.analytics;
    if (!r) return;
    killCharts();
    var host = S.anBody;
    host.innerHTML = '';
    if (r.note) host.appendChild(h('div', 'vb-note', r.note));
    var st = r.stats || {};
    var grid = h('div', 'vb-stats vb-anstats');
    grid.appendChild(statBox('FLOW-ADJUSTED RETURN', fmtPctN(r.flowAdjustedReturnPct), pnlCls(r.flowAdjustedReturnPct)));
    grid.appendChild(statBox('NET P&L (ROUND TRIPS)', fmtSignedMoney(st.netPnl), pnlCls(st.netPnl)));
    grid.appendChild(statBox('RETURN ON STARTING CASH', fmtPctN(st.returnPct), pnlCls(st.returnPct)));
    grid.appendChild(statBox('TRADES', st.tradeCount != null ? String(st.tradeCount) : '—'));
    grid.appendChild(statBox('WIN RATE', st.winRate != null ? fmtFracPct(st.winRate, 1) : '—'));
    grid.appendChild(statBox('PROFIT FACTOR', st.profitFactor != null ? fmtNum(st.profitFactor, 2) : '—'));
    grid.appendChild(statBox('MAX DRAWDOWN', st.maxDrawdownPct != null ? fmtPctN(-Math.abs(st.maxDrawdownPct)) : '—'));
    grid.appendChild(statBox('SHARPE', st.sharpe != null ? fmtNum(st.sharpe, 2) : '—'));
    grid.appendChild(statBox('FEES PAID', fmtMoney(r.totalFees)));
    if (r.exposure) {
      grid.appendChild(statBox('EXPOSURE NET', r.exposure.net != null ? fmtFracPct(r.exposure.net, 1) : '—'));
      grid.appendChild(statBox('EXPOSURE GROSS', r.exposure.gross != null ? fmtFracPct(r.exposure.gross, 1) : '—'));
    }
    host.appendChild(grid);
    if (r.marksMissing && r.marksMissing.length) {
      host.appendChild(h('div', 'vb-note', 'NO FETCHABLE HISTORY FOR: ' + r.marksMissing.join(', ') +
        ' — valued at average cost in the curve; unrealized P&L for them is null, never invented.'));
    }
    host.appendChild(h('div', 'vb-subhead', 'EQUITY CURVE'));
    var ch = h('div', 'vb-chart');
    host.appendChild(ch);
    var eqData = seriesFrom(r.curve, 'equity');
    if (eqData.length) {
      if (!lineChart(ch, [{ data: eqData, color: '#2962ff' }], 190)) {
        ch.appendChild(h('div', 'tp-empty', 'CHART LIBRARY UNAVAILABLE IN THIS PAGE.'));
      }
    } else {
      ch.appendChild(h('div', 'tp-empty', 'NO EQUITY HISTORY YET — the curve starts with the account’s first snapshot.'));
    }
    // benchmark overlay vs SPY — labels verbatim from the API payload
    host.appendChild(h('div', 'vb-subhead', 'BENCHMARK OVERLAY'));
    if (r.benchmark && r.benchmark.points && r.benchmark.points.length) {
      var bm = r.benchmark.benchmark || {};
      host.appendChild(h('div', 'vb-note',
        'ACCOUNT (FLOW-ADJUSTED %) vs ' + (bm.label || 'BENCHMARK') +
        (bm.source ? ' · SOURCE: ' + bm.source : '') + (bm.delay ? ' · ' + bm.delay : '') +
        ' · BOTH SIDES REBASED TO % FROM THE FIRST CURVE POINT'));
      var bch = h('div', 'vb-chart');
      host.appendChild(bch);
      var acctLine = seriesFrom(r.benchmark.points, 'accountPct');
      var benchLine = seriesFrom(r.benchmark.points, 'benchmarkPct');
      if (!lineChart(bch, [{ data: acctLine, color: '#2962ff' }, { data: benchLine, color: '#787b86' }], 170)) {
        bch.appendChild(h('div', 'tp-empty', 'CHART LIBRARY UNAVAILABLE IN THIS PAGE.'));
      }
      var legend = h('div', 'vb-note');
      legend.innerHTML = '<span style="color:#2962ff">— ACCOUNT</span> · <span style="color:#787b86">— ' + esc(bm.label || 'BENCHMARK') + '</span>';
      host.appendChild(legend);
    } else {
      host.appendChild(h('div', 'tp-empty', 'BENCHMARK UNAVAILABLE — SPY history could not be fetched, so no overlay line is drawn rather than a fabricated one.'));
    }
    // per-symbol table
    if (r.perSymbol && r.perSymbol.length) {
      host.appendChild(h('div', 'vb-subhead', 'PER SYMBOL'));
      var t = table(['SYMBOL', 'REALIZED', 'UNREALIZED', 'TRADES', 'WIN RATE', 'OPEN QTY', 'AVG COST']);
      r.perSymbol.forEach(function (row) {
        var tr = h('tr');
        tr.appendChild(cell(row.symbol, 'sym'));
        tr.appendChild(cell(fmtSignedMoney(row.realized), 'vb-num ' + pnlCls(row.realized)));
        tr.appendChild(cell(fmtSignedMoney(row.unrealized), 'vb-num ' + pnlCls(row.unrealized)));
        tr.appendChild(cell(String(row.trades != null ? row.trades : '—'), 'vb-num'));
        tr.appendChild(cell(row.winRate != null ? fmtFracPct(row.winRate, 0) : '—', 'vb-num'));
        tr.appendChild(cell(fmtQty(row.openQty), 'vb-num'));
        tr.appendChild(cell(fmtPrice(row.avgCost), 'vb-num'));
        t.body.appendChild(tr);
      });
      host.appendChild(t.table);
    }
  }
  function downloadExport(kind) {
    if (!S.accountId) return;
    var id = S.accountId;
    apiReq('GET', '/api/terminal/paper/export?accountId=' + encodeURIComponent(id)).then(function (r) {
      if (!S.mounted) return;
      S.exportData = r;
      S.fills = (r && r.json && Array.isArray(r.json.fills)) ? r.json.fills : S.fills;
      renderFills();
      var content, type, name;
      if (kind === 'csv') {
        content = (r && r.csv) || '';
        type = 'text/csv';
        name = 'paper-' + id + '-fills.csv';
      } else {
        content = JSON.stringify(r && r.json, null, 1);
        type = 'application/json';
        name = 'paper-' + id + '-export.json';
      }
      var blob = new Blob([content], { type: type });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }).catch(function (e) {
      if (!S.mounted) return;
      var box = h('div', 'vb-err'); box.hidden = false;
      showErr(box, e);
      S.anBody.innerHTML = '';
      S.anBody.appendChild(box);
    });
  }

  // ---- THE GATE — chrome only. A label, not a control.
  function buildGate() {
    var g = h('div', 'vb-gate');
    g.setAttribute('role', 'note');
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'vb-gate-lock');
    svg.setAttribute('aria-hidden', 'true');
    var body = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    body.setAttribute('x', '4'); body.setAttribute('y', '10');
    body.setAttribute('width', '16'); body.setAttribute('height', '10');
    body.setAttribute('rx', '2');
    var shackle = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shackle.setAttribute('d', 'M8 10V7a4 4 0 0 1 8 0v3');
    svg.appendChild(body); svg.appendChild(shackle);
    g.appendChild(svg);
    var txt = h('div', 'vb-gate-txt');
    txt.appendChild(h('div', 'vb-gate-title', 'LIVE TRADING — LOCKED'));
    txt.appendChild(h('div', 'vb-gate-sub',
      'Not part of this build, and nothing on this screen can turn it on. Live mode unlocks only with the operator’s explicit go-ahead and their own exchange keys, entered by them on this PC. Until then this lab runs on fake money only.'));
    g.appendChild(txt);
    return g;
  }

  // ------------------------------------------------------------ renders
  function stat(label, value, clsName) {
    var d = h('div', 'vb-stat');
    d.appendChild(h('span', 'vb-sk', label));
    d.appendChild(h('span', 'vb-sv vb-num ' + (clsName || ''), value));
    return d;
  }
  function dayPnl(a) {
    if (!a || !isNum(a.equity) || !Array.isArray(a.snapshots) || !a.snapshots.length) return null;
    var snaps = a.snapshots.slice().sort(function (x, y) {
      return new Date(x.t).getTime() - new Date(y.t).getTime();
    });
    var start = new Date(); start.setHours(0, 0, 0, 0);
    var baseline = null;
    for (var i = 0; i < snaps.length; i++) {
      var t = new Date(snaps[i].t).getTime();
      if (isFinite(t) && t < start.getTime() && isNum(snaps[i].equity)) baseline = snaps[i];
    }
    if (!baseline) {
      var firstToday = snaps.filter(function (s) { return new Date(s.t).getTime() >= start.getTime() && isNum(s.equity); })[0];
      if (firstToday) baseline = firstToday;
    }
    return baseline ? a.equity - baseline.equity : null;
  }
  function feeSummary(a) {
    var fm = a && a.feeModel;
    if (!fm) return '—';
    if (fm.kind === 'zero') return 'ZERO';
    if (fm.kind === 'pct') return fmtFracPct(fm.pct, 3) + ' OF VALUE';
    if (fm.kind === 'perShare') return '$' + fmtPrice(fm.perShare) + '/SH · MIN $' + fmtPrice(fm.minFee) + (fm.maxPctOfValue != null ? ' · CAP ' + fmtFracPct(fm.maxPctOfValue, 1) : '');
    if (fm.kind === 'flat') return fmtMoney(fm.amount) + ' FLAT';
    return String(fm.kind).toUpperCase();
  }
  function renderAccountBar() {
    if (!S.mounted) return;
    var sel = S.acctSel;
    sel.innerHTML = '';
    if (S.accountsState === 'loading') {
      sel.appendChild(h('option', null, 'LOADING…'));
      sel.disabled = true;
    } else if (S.accountsState === 'unreachable') {
      sel.appendChild(h('option', null, 'UNREACHABLE'));
      sel.disabled = true;
    } else if (!S.accounts.length) {
      sel.appendChild(h('option', null, 'NO ACCOUNTS'));
      sel.disabled = true;
    } else {
      sel.disabled = false;
      S.accounts.forEach(function (id) {
        var o = h('option', null, id); o.value = id;
        if (id === S.accountId) o.selected = true;
        sel.appendChild(o);
      });
    }
    S.statsEl.innerHTML = '';
    var a = S.account;
    if (a) {
      var dp = dayPnl(a);
      S.statsEl.appendChild(stat('EQUITY', fmtMoney(a.equity)));
      S.statsEl.appendChild(stat('CASH', fmtMoney(a.cash)));
      S.statsEl.appendChild(stat('BUYING POWER', fmtMoney(a.buyingPower)));
      S.statsEl.appendChild(stat('DAY P&L', dp == null ? '—' : fmtSignedMoney(dp), dp == null ? '' : pnlCls(dp)));
      S.statsEl.appendChild(stat('REALIZED P&L', fmtSignedMoney(a.realizedPnl), pnlCls(a.realizedPnl)));
      var hasUnreal = (a.positions || []).some(function (p) { return isNum(p.unrealizedPnl); });
      if (hasUnreal) {
        var un = a.positions.reduce(function (s2, p) { return s2 + (isNum(p.unrealizedPnl) ? p.unrealizedPnl : 0); }, 0);
        S.statsEl.appendChild(stat('UNREALIZED', fmtSignedMoney(un), pnlCls(un)));
      }
      S.statsEl.appendChild(stat('FEES PAID', fmtMoney(a.totalFees)));
      S.statsEl.appendChild(stat('FEE MODEL', feeSummary(a)));
      if (a.status) S.statsEl.appendChild(stat('STATUS', String(a.status).toUpperCase()));
      if (S.deleteBtn) S.deleteBtn.disabled = a.status !== 'archived';
    } else {
      S.statsEl.appendChild(stat('EQUITY', '—'));
      S.statsEl.appendChild(stat('CASH', '—'));
      S.statsEl.appendChild(stat('DAY P&L', '—'));
      if (S.deleteBtn) S.deleteBtn.disabled = true;
    }
    S.acctMsg.innerHTML = '';
    if (S.accountsState === 'loading') {
      S.acctMsg.appendChild(h('div', 'vb-note', 'Loading paper accounts…'));
    } else if (S.accountsState === 'unreachable') {
      var e1 = h('div', 'vb-err'); e1.hidden = false;
      showErr(e1, S.accountsError);
      S.acctMsg.appendChild(e1);
    } else if (S.accountsState === 'empty') {
      S.acctMsg.appendChild(h('div', 'vb-note', 'No paper accounts yet — create one to start the lab. Fake money only; nothing here touches a real account.'));
      if (!S.formMode) openForm('create');
    } else if (S.accountError) {
      var e2 = h('div', 'vb-err'); e2.hidden = false;
      showErr(e2, S.accountError);
      S.acctMsg.appendChild(e2);
    } else if (a && a.status === 'archived') {
      S.acctMsg.appendChild(h('div', 'vb-note', 'This account is ARCHIVED — read-only. Clone it to trade again, or delete it.'));
    } else if (a && !isNum(a.equity)) {
      S.acctMsg.appendChild(h('div', 'vb-note', 'No fresh quotes right now — equity and P&L can’t be priced, so they show as — rather than a made-up number.'));
    }
  }
  function emptyState(body, title, sub) {
    body.innerHTML = '';
    var d = h('div', 'tp-empty');
    d.appendChild(h('div', 'tp-empty-title', title));
    d.appendChild(h('div', 'tp-empty-sub', sub));
    body.appendChild(d);
  }
  function table(headers) {
    var t = h('table', 'vb-tbl');
    var thead = h('thead'); var tr = h('tr');
    headers.forEach(function (x) { tr.appendChild(h('th', null, x)); });
    thead.appendChild(tr); t.appendChild(thead);
    var tb = h('tbody'); t.appendChild(tb);
    return { table: t, body: tb };
  }
  function cell(text, clsName) { return h('td', clsName || null, text); }

  function renderPositions() {
    var a = S.account;
    if (!a) {
      if (S.posNote) S.posNote.textContent = S.accountsState === 'unreachable' ? 'SERVICE UNREACHABLE' : '';
      emptyState(S.posBody, 'NO ACCOUNT LOADED', 'Positions appear here once a paper account is selected.');
      return;
    }
    var pos = a.positions || [];
    var unpriced = pos.some(function (p) { return !isNum(p.price); });
    if (S.posNote) S.posNote.textContent = unpriced ? 'SOME PRICES UNAVAILABLE — P&L PARTIAL' : (pos.length + (pos.length === 1 ? ' POSITION' : ' POSITIONS'));
    if (!pos.length) {
      emptyState(S.posBody, 'NO POSITIONS', 'This account holds nothing yet. Place a paper order from the ticket.');
      return;
    }
    var t = table(['SYMBOL', 'SIDE', 'QTY', 'AVG COST', 'LAST', 'MKT VALUE', 'UNREAL P&L']);
    pos.forEach(function (p) {
      var tr = h('tr');
      tr.appendChild(cell(p.symbol, 'sym'));
      tr.appendChild(cell(p.side ? String(p.side).toUpperCase() : (p.qty < 0 ? 'SHORT' : 'LONG'), p.qty < 0 ? 'down' : ''));
      tr.appendChild(cell(fmtQty(p.qty), 'vb-num'));
      tr.appendChild(cell(fmtPrice(p.avgCost), 'vb-num'));
      tr.appendChild(cell(fmtPrice(p.price), 'vb-num'));
      tr.appendChild(cell(fmtMoney(p.marketValue), 'vb-num'));
      tr.appendChild(cell(fmtSignedMoney(p.unrealizedPnl), 'vb-num ' + pnlCls(p.unrealizedPnl)));
      t.body.appendChild(tr);
    });
    S.posBody.innerHTML = '';
    S.posBody.appendChild(t.table);
  }
  function triggerText(o) {
    var bits = [];
    if (o.limitPrice != null) bits.push('LIMIT ' + fmtPrice(o.limitPrice));
    if (o.stopPrice != null) bits.push('STOP ' + fmtPrice(o.stopPrice));
    if (o.trailPct != null) bits.push('TRAIL ' + fmtFracPct(o.trailPct, 1));
    if (o.trailPoints != null) bits.push('TRAIL ' + fmtPrice(o.trailPoints) + ' PTS');
    if (o.bestPrice != null) bits.push('BEST ' + fmtPrice(o.bestPrice));
    if (o.bracket && o.bracket.role) bits.push('ROLE ' + String(o.bracket.role).toUpperCase());
    if (o.tif) bits.push(o.tif);
    return bits.join(' · ') || '—';
  }
  function renderOrders() {
    var a = S.account;
    if (!a) {
      if (S.ordNote) S.ordNote.textContent = '';
      emptyState(S.ordBody, 'NO ACCOUNT LOADED', 'Working orders appear here, with cancel.');
      return;
    }
    var orders = (a.openOrders || []).concat(a.pendingOrders || []);
    if (S.ordNote) S.ordNote.textContent = orders.length ? orders.length + ' WORKING' : '';
    if (!orders.length) {
      emptyState(S.ordBody, 'NO WORKING ORDERS', 'Limit, stop, trailing and bracket orders rest here until the quote triggers them or you cancel. Bracket children show as PENDING until their entry fills.');
      return;
    }
    var t = table(['SYMBOL', 'SIDE', 'TYPE', 'QTY', 'TRIGGER / TERMS', 'STATUS', 'PLACED', '']);
    orders.forEach(function (o) {
      var tr = h('tr');
      tr.appendChild(cell(o.symbol, 'sym'));
      tr.appendChild(cell(String(o.side || '').toUpperCase(), o.side === 'sell' ? 'down' : 'up'));
      tr.appendChild(cell(String(o.type || '').toUpperCase(), 'dim'));
      tr.appendChild(cell(fmtQty(o.qty), 'vb-num'));
      tr.appendChild(cell(triggerText(o), 'vb-num dim'));
      tr.appendChild(cell(String(o.status || '').toUpperCase(), o.status === 'pending' ? 'vb-pending' : ''));
      tr.appendChild(cell(fmtTime(o.createdAt), 'vb-num dim'));
      var c = h('td');
      if (o.status === 'open') {
        var btn = h('button', 'vb-btn vb-cancel', 'CANCEL');
        btn.type = 'button';
        btn.addEventListener('click', function () { onCancel(o.id, btn); });
        c.appendChild(btn);
      }
      tr.appendChild(c);
      t.body.appendChild(tr);
      if (o.rejectionReason || o.guardrailReason || o.reason) {
        var rr = h('tr');
        var rc = h('td', 'vb-rejrow', 'REJECTED AT FILL — ' + (o.rejectionReason || o.guardrailReason || o.reason));
        rc.colSpan = 8;
        rr.appendChild(rc);
        t.body.appendChild(rr);
      }
    });
    S.ordBody.innerHTML = '';
    S.ordBody.appendChild(t.table);
    S.ordErr = h('div', 'vb-err'); S.ordErr.hidden = true;
    S.ordBody.appendChild(S.ordErr);
  }
  function renderFills() {
    if (!S.fillBody) return;
    var fills = S.fills;
    if (!S.account) {
      emptyState(S.fillBody, 'NO ACCOUNT LOADED', 'Executed paper orders land here — price, quantity and fee, as filled.');
      return;
    }
    if (fills == null) {
      emptyState(S.fillBody, 'FILLS UNAVAILABLE', 'The fills ledger (export payload) did not answer for this account. Nothing is invented in its place.');
      return;
    }
    if (!fills.length) {
      emptyState(S.fillBody, 'NO FILLS YET', 'Executed paper orders land here — price, quantity and fee, as filled.');
      return;
    }
    var t = table(['TIME', 'SYMBOL', 'SIDE', 'QTY', 'PRICE', 'FEE', 'TYPE', 'NOTES']);
    fills.slice().reverse().slice(0, 40).forEach(function (fl) {
      var tr = h('tr');
      tr.appendChild(cell(fmtTime(fl.t), 'vb-num dim'));
      tr.appendChild(cell(fl.symbol, 'sym'));
      tr.appendChild(cell(String(fl.side || '').toUpperCase(), fl.side === 'sell' ? 'down' : 'up'));
      tr.appendChild(cell(fmtQty(fl.qty), 'vb-num'));
      tr.appendChild(cell(fmtPrice(fl.price), 'vb-num'));
      tr.appendChild(cell(fmtMoney(fl.fee), 'vb-num'));
      tr.appendChild(cell(String(fl.type || '').toUpperCase(), 'dim'));
      var notes = [];
      if (fl.simulatedLatencyMs != null) notes.push('SIMULATED LATENCY ' + fl.simulatedLatencyMs + 'MS');
      if (fl.slippageApplied) notes.push('SLIPPAGE ' + fmtPrice(fl.slippageApplied));
      if (fl.bracket && fl.bracket.role) notes.push('BRACKET ' + String(fl.bracket.role).toUpperCase());
      tr.appendChild(cell(notes.join(' · ') || '—', 'dim'));
      t.body.appendChild(tr);
    });
    S.fillBody.innerHTML = '';
    S.fillBody.appendChild(t.table);
    if (fills.length > 40) S.fillBody.appendChild(h('div', 'vb-note', 'SHOWING THE LATEST 40 OF ' + fills.length + ' FILLS — the export carries them all.'));
  }
  function renderHonesty() {
    if (!S.honBody) return;
    var a = S.account;
    var host = S.honBody;
    host.innerHTML = '';
    if (!a) {
      host.appendChild(h('div', 'tp-empty', 'Load an account to see exactly what its simulation does and does not model.'));
      return;
    }
    host.appendChild(h('div', 'vb-subhead', 'NOT SIMULATED — STATED, NEVER IMPLIED'));
    (a.notSimulated || []).forEach(function (line) {
      host.appendChild(h('div', 'vb-honline', line));
    });
    var sm = a.slippageModel || {};
    host.appendChild(h('div', 'vb-honline', 'SLIPPAGE MODEL: ' + String(sm.kind || 'none').toUpperCase() +
      (sm.kind === 'fixedBps' ? ' · ' + sm.bps + ' BPS' : '') + ' · FEE MODEL: ' + feeSummary(a) +
      ' · ACCOUNT TYPE: ' + String(a.accountType || 'cash').toUpperCase() + (a.shorting ? ' · SHORTING ON (SIMULATED)' : ' · SHORTING OFF')));
    // guardrail log
    host.appendChild(h('div', 'vb-subhead', 'GUARDRAIL REJECTIONS — EVERY REFUSAL, WITH ITS NUMBERS'));
    var gl = (a.guardrailLog || []).slice().reverse();
    if (!gl.length) {
      host.appendChild(h('div', 'vb-note', 'No guardrail has tripped on this account. Configured limits: ' + guardrailSummary(a.guardrails)));
    } else {
      var t = table(['TIME', 'PHASE', 'RULE', 'LIMIT', 'OBSERVED', 'ORDER']);
      gl.slice(0, 12).forEach(function (g) {
        var tr = h('tr');
        tr.appendChild(cell(fmtTime(g.t), 'vb-num dim'));
        tr.appendChild(cell(String(g.phase || '').toUpperCase(), 'dim'));
        tr.appendChild(cell(String(g.rule || ''), 'vb-guard'));
        tr.appendChild(cell(g.limit != null ? (typeof g.limit === 'object' ? JSON.stringify(g.limit) : fmtNum(g.limit, 2)) : '—', 'vb-num'));
        tr.appendChild(cell(g.observed != null ? fmtNum(g.observed, 2) : '—', 'vb-num vb-guard'));
        tr.appendChild(cell((g.side ? String(g.side).toUpperCase() + ' ' : '') + fmtQty(g.qty) + ' ' + (g.symbol || ''), 'vb-num'));
        t.body.appendChild(tr);
      });
      host.appendChild(t.table);
      if (gl.length > 12) host.appendChild(h('div', 'vb-note', 'SHOWING THE LATEST 12 OF ' + gl.length + ' (log capped at 100).'));
    }
    // sim log — simulated artifacts, labeled as simulated
    host.appendChild(h('div', 'vb-subhead', 'SIM LOG — SIMULATED EVENTS (NOT REAL ERRORS)'));
    var sl = (a.simLog || []).slice().reverse();
    if (!sl.length) {
      host.appendChild(h('div', 'vb-note', 'No simulated events recorded. Simulated venue errors appear here only when the fidelity error rate is above zero — each one labeled SIMULATED.'));
    } else {
      var t2 = table(['TIME', 'KIND', 'SIMULATED?', 'ORDER', 'DRAW / RATE']);
      sl.slice(0, 12).forEach(function (s2) {
        var tr = h('tr');
        tr.appendChild(cell(fmtTime(s2.t), 'vb-num dim'));
        tr.appendChild(cell(String(s2.kind || '').toUpperCase(), 'dim'));
        tr.appendChild(cell(s2.simulated ? 'SIMULATED' : '—', 'vb-simtag'));
        tr.appendChild(cell((s2.side ? String(s2.side).toUpperCase() + ' ' : '') + fmtQty(s2.qty) + ' ' + (s2.symbol || '') + (s2.orderType ? ' · ' + String(s2.orderType).toUpperCase() : ''), 'vb-num'));
        tr.appendChild(cell((s2.draw != null ? 'draw ' + s2.draw : '') + (s2.rate != null ? ' · rate ' + s2.rate : ''), 'vb-num dim'));
        t2.body.appendChild(tr);
      });
      host.appendChild(t2.table);
    }
  }
  function guardrailSummary(g) {
    if (!g) return 'none configured.';
    var bits = [];
    if (g.maxOrderValue != null) bits.push('max order $' + fmtNum(g.maxOrderValue, 0));
    if (g.maxPositionSize != null) bits.push('max position ' + g.maxPositionSize);
    if (g.maxGrossExposure != null) bits.push('max gross $' + fmtNum(g.maxGrossExposure, 0));
    if (g.maxDailyLoss != null) bits.push('max daily loss $' + fmtNum(g.maxDailyLoss, 0));
    if (g.maxOrdersPerWindow) bits.push('max ' + g.maxOrdersPerWindow.count + ' orders / ' + Math.round(g.maxOrdersPerWindow.windowMs / 1000) + 's');
    if (g.restrictedSymbols && g.restrictedSymbols.length) bits.push('restricted: ' + g.restrictedSymbols.join(', '));
    return bits.length ? bits.join(' · ') + '.' : 'all limits off.';
  }
  function renderAll() {
    if (!S.mounted) return;
    renderAccountBar();
    renderPositions();
    renderOrders();
    renderFills();
    renderHonesty();
  }

  // ------------------------------------------------------------ mount
  function mount(el, ctx) {
    unmount();
    S = freshState(el, ctx);
    buildSkeleton();
    var sym = ctxSymbol();
    if (sym) S.tSym.value = sym;
    renderAll();
    apiReq('GET', '/api/terminal/paper/presets').then(function (r) {
      if (S && S.mounted && Array.isArray(r)) S.presets = r;
    }).catch(function () { /* presets are a convenience; custom create still works */ });
    loadAccounts(false);
  }
  function unmount() {
    if (S) {
      S.mounted = false;
      killCharts();
      if (S.el) S.el.innerHTML = '';
    }
    S = null;
  }

  window.TERM_VIEWS.bots = { id: 'bots', label: 'BOTS', mount: mount, unmount: unmount };
})();
