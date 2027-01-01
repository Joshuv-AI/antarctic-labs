// TERMINAL APP — data layer + panels (2026-12-28, Option A).
// Same-origin /api/terminal/* on the CI server (src/terminal.js:
// keyless adapters — Yahoo chart API, Cboe delayed options, U.S.
// Treasury curve, SEC EDGAR XBRL, RSS per-symbol news). The OpenBB
// sidecar (Option B) can slot behind the same contract later; nothing
// here depends on it. Chart = vendored Lightweight Charts v5
// (Apache-2.0, attribution logo ON); indicators computed here in JS
// (LWC ships none). Real-time exists in exactly one place: Binance
// public WebSocket for crypto pairs, labeled LIVE only while the
// socket is actually open. Everything else is delayed and says so.
// Overlap wiring (terminal-ci-overlap-2026-12-28.md): the stress strip
// reads CI's /api/snapshot meta (CI's own Yahoo feed — zero new
// polling), CI DESK embeds CI's energy/predictions/chokepoints panels,
// MARKET NEWS wire tab reads CI's /api/feed. The watchlist is ONE unified
// store across CI + Terminal (finalize package #2 item 1, 2026-12-29 —
// supersedes the two-watchlists rule): /api/watchlist/unified.
(function () {
  'use strict';
  var API = '/api/terminal';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (v, d) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); };
  var pct = function (v) { return v == null || isNaN(v) ? '—' : (v >= 0 ? '+' : '') + Number(v).toFixed(2) + '%'; };
  var cls = function (v) { return v == null || isNaN(v) ? '' : (v >= 0 ? 'up' : 'down'); };
  var ago = function (t) { if (!t) return ''; var s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000); if (s < 90) return Math.round(s) + 's ago'; if (s < 5400) return Math.round(s / 60) + 'm ago'; if (s < 129600) return Math.round(s / 3600) + 'h ago'; return Math.round(s / 86400) + 'd ago'; };
  function getJSON(url) { return fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); }); }

  var state = { symbol: 'AAPL', tf: '1D', ws: null, wsSym: null, lastBar: null };

  // ------------------------------------------ watchlist (UNIFIED store, 2026-12-29)
  // ONE watchlist across Central Intelligence + Terminal (finalize package
  // #2 item 1): the server store at /api/watchlist/unified is the source of
  // truth for both systems. This panel renders three groups: the watched
  // SYMBOLS (quotes; an INTEL chip marks entries that came from the CI
  // side), the PLACES watched in CI (chips — a tap flips to CI), and FROM
  // YOUR INTEL WATCHLIST — for each watched country, its currency / main
  // index / major companies as addable suggestions (server-computed from
  // data we hold; a country with no quotable market simply never appears).
  // localStorage 'term-watchlist-v1' is now only an offline mirror + the
  // one-time migration source: on first boot against the unified store the
  // browser's existing list (or the standing default seed it has always
  // shown) is pushed up once ('term-watchlist-unified-v1' flag); after
  // that the server list rules and the mirror just follows it.
  var WL_KEY = 'term-watchlist-v1';
  var WL_MIGRATED_KEY = 'term-watchlist-unified-v1';
  var WL_DEFAULT = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'BTC-USD', 'ETH-USD', 'GLD', 'TLT'];
  var watchlist = [];
  var wlOrigin = {};        // symbol -> 'ci' | 'terminal'
  var wlPlaces = [];        // unified place entries (watched in CI)
  var wlSuggestions = [];   // [{ country, items: [{symbol, name, type, watched}] }]
  try { watchlist = JSON.parse(localStorage.getItem(WL_KEY) || 'null') || []; } catch (e) { watchlist = []; }
  if (!watchlist.length) watchlist = WL_DEFAULT.slice();
  function saveWl() { try { localStorage.setItem(WL_KEY, JSON.stringify(watchlist)); } catch (e) {} }
  function postUnified(payload) {
    return fetch('/api/watchlist/unified', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); });
  }
  function applyUnified(v) {
    if (!v || !Array.isArray(v.tickers)) return;
    watchlist = v.tickers.map(function (e) { return e.key; });
    wlOrigin = {}; v.tickers.forEach(function (e) { wlOrigin[e.key] = e.origin; });
    wlPlaces = v.places || [];
    wlSuggestions = v.suggestions || [];
    saveWl(); renderWatchlist(); refreshQuotes();
  }
  function loadUnifiedWatchlist() {
    getJSON('/api/watchlist/unified').then(function (v) {
      var migrated = false;
      try { migrated = localStorage.getItem(WL_MIGRATED_KEY) === '1'; } catch (e) {}
      if (!migrated) {
        return postUnified({ migrateTickers: watchlist }).then(function (v2) {
          try { localStorage.setItem(WL_MIGRATED_KEY, '1'); } catch (e) {}
          applyUnified(v2);
        });
      }
      applyUnified(v);
    }).catch(function () { /* unified store unreachable — the local mirror keeps the panel alive */ });
  }
  function addTicker(sym, suggestedFrom) {
    sym = String(sym || '').trim().toUpperCase(); if (!sym) return;
    if (watchlist.indexOf(sym) === -1) { watchlist.push(sym); saveWl(); renderWatchlist(); refreshQuotes(); }
    postUnified({ add: { kind: 'ticker', symbol: sym, origin: 'terminal', suggestedFrom: suggestedFrom || undefined } })
      .then(applyUnified).catch(function () {});
  }
  function removeTicker(sym) {
    watchlist = watchlist.filter(function (x) { return x !== sym; });
    saveWl(); renderWatchlist(); refreshQuotes();
    postUnified({ remove: { kind: 'ticker', symbol: sym } }).then(applyUnified).catch(function () {});
  }
  function flipToCI() {
    try { localStorage.setItem('ci-active-system', 'ci'); } catch (e) {}
    location.href = 'index.html';
  }
  var wlQuotes = {};
  function renderWatchlist() {
    $('wl-count').textContent = watchlist.length + ' SYMBOLS' + (wlPlaces.length ? ' · ' + wlPlaces.length + ' PLACES' : '');
    var html = '';
    if (!watchlist.length && !wlPlaces.length && !wlSuggestions.length) {
      $('wl-body').innerHTML = '<div class="tp-empty"><div class="tp-empty-title">WATCHLIST EMPTY</div><div class="tp-empty-sub">Add a symbol above.</div></div>'; return;
    }
    html += watchlist.map(function (s) {
      var q = wlQuotes[s];
      var last = q && !q.error ? fmt(q.price) : '—';
      var chg = q && !q.error ? pct(q.changePct) : '—';
      return '<div class="wl-row' + (s === state.symbol ? ' active' : '') + '" data-sym="' + esc(s) + '">' +
        '<span class="wl-sym">' + esc(s) + (wlOrigin[s] === 'ci' ? '<span class="wl-chip">INTEL</span>' : '') + '</span><span class="wl-num">' + last + '</span>' +
        '<span class="wl-num ' + cls(q && q.changePct) + '">' + chg + '</span>' +
        '<button type="button" class="wl-x" data-del="' + esc(s) + '" title="Remove">×</button></div>';
    }).join('');
    if (wlPlaces.length) {
      html += '<div class="wl-sec">WATCHED IN INTEL</div><div class="wl-places">' + wlPlaces.map(function (p) {
        return '<span class="wl-place" data-place="' + esc(p.key) + '" title="Open in Central Intelligence">' + esc(p.key) + '<span class="wl-chip">INTEL</span></span>';
      }).join('') + '</div>';
    }
    if (wlSuggestions.length) {
      html += '<div class="wl-sec">FROM YOUR INTEL WATCHLIST</div>' + wlSuggestions.map(function (g) {
        return '<div class="wl-sugg-country">' + esc(g.country.toUpperCase()) + '</div>' + g.items.map(function (it) {
          return '<div class="wl-sugg" data-sym="' + esc(it.symbol) + '">' +
            '<span class="wl-sym">' + esc(it.symbol) + '</span>' +
            '<span class="wl-sugg-name">' + esc(it.name) + ' · ' + esc(it.type.toUpperCase()) + '</span>' +
            (it.watched ? '<span class="wl-chip on">WATCHING</span>'
                        : '<button type="button" class="wl-add-btn" data-add="' + esc(it.symbol) + '" data-from="' + esc(g.country) + '">+ ADD</button>') +
            '</div>';
        }).join('');
      }).join('');
    }
    $('wl-body').innerHTML = html;
    Array.prototype.forEach.call($('wl-body').querySelectorAll('.wl-row'), function (row) {
      row.addEventListener('click', function (ev) {
        var del = ev.target.getAttribute && ev.target.getAttribute('data-del');
        if (del) { removeTicker(del); return; }
        loadSymbol(row.getAttribute('data-sym'));
      });
    });
    Array.prototype.forEach.call($('wl-body').querySelectorAll('.wl-place'), function (el) {
      el.addEventListener('click', function () { flipToCI(); });
    });
    Array.prototype.forEach.call($('wl-body').querySelectorAll('.wl-sugg'), function (row) {
      row.addEventListener('click', function (ev) {
        var add = ev.target.getAttribute && ev.target.getAttribute('data-add');
        if (add) { addTicker(add, ev.target.getAttribute('data-from')); return; }
        loadSymbol(row.getAttribute('data-sym'));
      });
    });
  }
  function renderTape() {
    var items = watchlist.map(function (s) { return wlQuotes[s]; }).filter(function (q) { return q && !q.error && q.price != null; });
    if (!items.length) { $('tape-items').innerHTML = ''; $('tape-empty').style.display = ''; return; }
    $('tape-empty').style.display = 'none';
    $('tape-items').innerHTML = items.map(function (q) {
      return '<span class="tt-item" data-sym="' + esc(q.symbol) + '"><b>' + esc(q.symbol) + '</b> ' + fmt(q.price) +
        ' <span class="' + cls(q.changePct) + '">' + pct(q.changePct) + '</span></span>';
    }).join('');
    Array.prototype.forEach.call($('tape-items').querySelectorAll('.tt-item'), function (el) {
      el.addEventListener('click', function () { loadSymbol(el.getAttribute('data-sym')); });
    });
  }
  function setFeed(ok, note) {
    var label = ok ? 'FEED · LIVE (DELAYED ~15M)' : 'FEED · UNAVAILABLE — RETRYING';
    $('term-feed-state').innerHTML = '<span class="feed-dot"></span>' + label;
    $('tsb-feed').innerHTML = '<span class="feed-dot"></span>' + (ok ? 'FEED CONNECTED · YAHOO KEYLESS · DELAYED' : 'FEED UNAVAILABLE');
    if (note) $('tsb-mid').textContent = note;
  }
  function refreshQuotes() {
    if (!watchlist.length) return Promise.resolve();
    return getJSON(API + '/quote?symbols=' + encodeURIComponent(watchlist.join(','))).then(function (r) {
      (r.quotes || []).forEach(function (q) { wlQuotes[q.symbol] = q; });
      var any = (r.quotes || []).some(function (q) { return !q.error; });
      setFeed(any, r.stale ? 'TERMINAL — STALE · SERVING LAST GOOD QUOTES (' + ago(new Date(Date.now() - (r.staleAgeMs || 0)).toISOString()) + ') · UPSTREAM SLOW/UNREACHABLE' : any ? 'TERMINAL — QUOTES AS OF ' + new Date(r.asOf).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' · SOURCE: YAHOO (DELAYED)' : 'TERMINAL — DATA SOURCE UNREACHABLE FROM THIS HOST RIGHT NOW');
      renderWatchlist(); renderTape(); renderPortfolio();
    }).catch(function () { setFeed(false); });
  }

  // ------------------------------------------------------------ stress strip (CI shared read — zero new polling)
  function refreshStress() {
    getJSON('/api/snapshot').then(function (snap) {
      var m = (snap && snap.meta) || {};
      var s = m.stress || {};
      var bits = [];
      [['VIX', s.vix], ['WTI OIL', s.oil], ['GOLD', s.gold], ['BTC', s.btc], ['DXY', s.dxy]].forEach(function (kv) {
        if (kv[1] && kv[1].value != null) bits.push('<span class="tt-item"><b>' + kv[0] + '</b> ' + fmt(kv[1].value) + ' <span class="' + cls(kv[1].changePct) + '">' + pct(kv[1].changePct) + '</span></span>');
      });
      if (bits.length) {
        var host = $('tape-items');
        if ($('tape-empty').style.display !== 'none') { $('tape-empty').style.display = 'none'; }
        host.innerHTML = '<span class="tt-sep">CI STRESS ·</span>' + bits.join('') + host.innerHTML;
      }
    }).catch(function () {});
  }

  // ------------------------------------------------------------ indicators (JS — LWC ships none)
  function smaArr(vals, n) {
    var out = new Array(vals.length).fill(null), s = 0;
    for (var i = 0; i < vals.length; i++) { s += vals[i]; if (i >= n) s -= vals[i - n]; if (i >= n - 1) out[i] = s / n; }
    return out;
  }
  function emaArr(vals, n) {
    var out = new Array(vals.length).fill(null), k = 2 / (n + 1), e = null;
    for (var i = 0; i < vals.length; i++) { e = e === null ? vals[i] : (vals[i] - e) * k + e; if (i >= n - 1) out[i] = e; }
    return out;
  }
  function rsiArr(closes, n) {
    n = n || 14; var out = new Array(closes.length).fill(null);
    if (closes.length < n + 1) return out;
    var g = 0, l = 0, i, d;
    for (i = 1; i <= n; i++) { d = closes[i] - closes[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0); }
    var ag = g / n, al = l / n;
    out[n] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (i = n + 1; i < closes.length; i++) {
      d = closes[i] - closes[i - 1];
      ag = (ag * (n - 1) + Math.max(d, 0)) / n; al = (al * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    return out;
  }

  // ------------------------------------------------------------ chart (Lightweight Charts v5)
  var TF = {
    '1m': { interval: '1m', agg: null }, '5m': { interval: '5m', agg: null }, '15m': { interval: '15m', agg: null },
    '1H': { interval: '60m', agg: null }, '4H': { interval: '60m', agg: '4h' },
    '1D': { interval: '1d', agg: null }, '1W': { interval: '1d', agg: 'W' }, '1M': { interval: '1d', agg: 'M' }
  };
  var chart = null, cSeries = null, vSeries = null, sma20S = null, sma50S = null, sma200S = null,
      rsiS = null, macdS = null, sigS = null, histS = null, rawBars = [], curBars = [];
  function initChart() {
    var el = $('lw-chart');
    chart = LightweightCharts.createChart(el, {
      layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#d1d4dc',
        fontFamily: "'JetBrains Mono', monospace", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: 'rgba(42,46,57,.55)' }, horzLines: { color: 'rgba(42,46,57,.55)' } },
      rightPriceScale: { borderColor: '#2a2e39' },
      timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 }
    });
    cSeries = chart.addSeries(LightweightCharts.CandlestickSeries, {
      upColor: '#089981', downColor: '#f23645', wickUpColor: '#089981', wickDownColor: '#f23645', borderVisible: false });
    vSeries = chart.addSeries(LightweightCharts.HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' } });
    chart.priceScale('').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    var line = function (color) { return { color: color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }; };
    sma20S = chart.addSeries(LightweightCharts.LineSeries, line('#ff9a3c'));
    sma50S = chart.addSeries(LightweightCharts.LineSeries, line('#2962ff'));
    sma200S = chart.addSeries(LightweightCharts.LineSeries, line('#b26ae0'));
    chart.addPane();
    rsiS = chart.addSeries(LightweightCharts.LineSeries, line('#4caf7d'), 1);
    chart.addPane();
    macdS = chart.addSeries(LightweightCharts.LineSeries, line('#d1d4dc'), 2);
    sigS = chart.addSeries(LightweightCharts.LineSeries, line('#ff9a3c'), 2);
    histS = chart.addSeries(LightweightCharts.HistogramSeries, { priceScaleId: '' }, 2);
    chart.priceScale('', 2).applyOptions({ scaleMargins: { top: 0.2, bottom: 0.2 } });
    var panes = chart.panes();
    if (panes[1]) panes[1].setStretchFactor(0.5);
    if (panes[2]) panes[2].setStretchFactor(0.5);
    chart.subscribeCrosshairMove(function (param) {
      if (!param || !param.time || !curBars.length) return;
      var b = null;
      for (var i = 0; i < curBars.length; i++) { if (curBars[i].time === param.time) { b = curBars[i]; break; } }
      if (!b) { var d = param.seriesData.get(cSeries); if (d) b = d; }
      if (b && b.open != null) $('chart-foot-l').textContent = 'O ' + fmt(b.open) + ' · H ' + fmt(b.high) + ' · L ' + fmt(b.low) + ' · C ' + fmt(b.close);
    });
    new ResizeObserver(function () {
      var r = el.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) chart.applyOptions({ width: Math.floor(r.width), height: Math.floor(r.height) });
    }).observe(el);
  }
  function aggregate(bars, mode) {
    var out = [], key = null, cur = null;
    function keyOf(t) {
      var d = new Date(t * 1000);
      if (mode === '4h') return Math.floor(t / 14400);
      if (mode === 'W') { var dd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); dd.setUTCDate(dd.getUTCDate() - ((dd.getUTCDay() + 6) % 7)); return dd.getTime() / 1000; }
      return d.getUTCFullYear() * 100 + (d.getUTCMonth() + 1);
    }
    function timeOf(t) {
      if (mode === '4h') return Math.floor(t / 14400) * 14400;
      var d = new Date(t * 1000);
      if (mode === 'W') { var dd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); dd.setUTCDate(dd.getUTCDate() - ((dd.getUTCDay() + 6) % 7)); return dd.getTime() / 1000; }
      return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
    }
    bars.forEach(function (b) {
      var k = keyOf(b.t);
      if (k !== key) { if (cur) out.push(cur); key = k; cur = { time: timeOf(b.t), open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 }; }
      else { cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volume += b.volume || 0; }
    });
    if (cur) out.push(cur);
    return out;
  }
  function paintChart() {
    if (!chart) initChart();
    var cfg = TF[state.tf];
    var daily = cfg.interval === '1d';
    if (cfg.agg && daily) {
      var ag = aggregate(rawBars, cfg.agg);
      curBars = ag.map(function (b) { return { time: new Date(b.time * 1000).toISOString().slice(0, 10), open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }; });
    } else if (cfg.agg) {
      curBars = aggregate(rawBars, cfg.agg);
    } else {
      var seen = {};
      curBars = [];
      rawBars.forEach(function (b) {
        var time = daily ? b.date.slice(0, 10) : b.t;
        if (seen[time]) return; seen[time] = 1;
        curBars.push({ time: time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 });
      });
      curBars.sort(function (a, b) { return a.time < b.time ? -1 : 1; });
    }
    if (!curBars.length) { $('chart-empty').style.display = ''; $('chart-empty').querySelector('.chart-empty-title').textContent = 'NO BARS RETURNED FOR THIS TIMEFRAME'; return; }
    $('chart-empty').style.display = 'none';
    cSeries.setData(curBars.map(function (b) { return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }; }));
    vSeries.setData(curBars.map(function (b) { return { time: b.time, value: b.volume, color: b.close >= b.open ? 'rgba(8,153,129,.45)' : 'rgba(242,54,69,.45)' }; }));
    var closes = curBars.map(function (b) { return b.close; });
    function lineData(arr) { var o = []; for (var i = 0; i < arr.length; i++) if (arr[i] != null) o.push({ time: curBars[i].time, value: +arr[i].toFixed(4) }); return o; }
    sma20S.setData(lineData(smaArr(closes, 20)));
    sma50S.setData(lineData(smaArr(closes, 50)));
    sma200S.setData(lineData(smaArr(closes, 200)));
    rsiS.setData(lineData(rsiArr(closes)));
    var e12 = emaArr(closes, 12), e26 = emaArr(closes, 26);
    var macdLine = closes.map(function (_, i) { return (e12[i] != null && e26[i] != null) ? e12[i] - e26[i] : null; });
    var compact = macdLine.filter(function (v) { return v != null; });
    var sigCompact = emaArr(compact, 9);
    var sigLine = [], si = 0;
    macdLine.forEach(function (v) { sigLine.push(v == null ? null : sigCompact[si++]); });
    macdS.setData(lineData(macdLine));
    sigS.setData(lineData(sigLine));
    histS.setData(curBars.map(function (b, i) {
      var h = (macdLine[i] != null && sigLine[i] != null) ? macdLine[i] - sigLine[i] : 0;
      return { time: b.time, value: +h.toFixed(4), color: h >= 0 ? 'rgba(8,153,129,.6)' : 'rgba(242,54,69,.6)' };
    }));
    chart.timeScale().fitContent();
    state.lastBar = curBars[curBars.length - 1];
    var last = state.lastBar;
    $('chart-foot-l').textContent = 'O ' + fmt(last.open) + ' · H ' + fmt(last.high) + ' · L ' + fmt(last.low) + ' · C ' + fmt(last.close);
    $('chart-foot-r').textContent = state.tf + ' · ' + curBars.length + ' BARS · ' + (daily ? 'DAILY · EOD' : 'INTRADAY · DELAYED ~15M') + (isCrypto(state.symbol) ? ' · WS LIVE WHEN CONNECTED' : '') + (state.chartStale ? ' · STALE — LAST GOOD' : '');
  }
  function loadHistory() {
    var cfg = TF[state.tf];
    $('chart-empty').style.display = '';
    var t = $('chart-empty').querySelector('.chart-empty-title'); if (t) t.textContent = 'LOADING CHART…';
    return getJSON(API + '/history?symbol=' + encodeURIComponent(state.symbol) + '&interval=' + cfg.interval).then(function (r) {
      if (r.error) { var tt = $('chart-empty').querySelector('.chart-empty-title'); if (tt) tt.textContent = 'CHART UNAVAILABLE — ' + String(r.error).toUpperCase(); return; }
      rawBars = r.bars || [];
      state.chartStale = !!r.stale;
      $('chart-sym').textContent = state.symbol + (r.meta && r.meta.name ? ' — ' + r.meta.name : '');
      $('chart-exch').textContent = ((r.meta && r.meta.exchange) || '—') + ' · ' + ((r.meta && r.meta.currency) || 'USD');
      paintChart();
    }).catch(function () { var tt = $('chart-empty').querySelector('.chart-empty-title'); if (tt) tt.textContent = 'CHART REQUEST FAILED'; });
  }

  // ------------------------------------------------------------ Binance WS (the one real-time lane)
  function isCrypto(sym) { return /-USD$/.test(sym); }
  function wsClose() { if (state.ws) { try { state.ws.close(); } catch (e) {} state.ws = null; state.wsSym = null; } }
  function wsOpen() {
    wsClose();
    if (!isCrypto(state.symbol)) return;
    var pair = state.symbol.replace('-USD', 'USDT').toLowerCase();
    var hosts = ['wss://stream.binance.com:9443/ws/', 'wss://stream.binance.vision/ws/'];
    var hi = 0;
    function connect() {
      var ws;
      try { ws = new WebSocket(hosts[hi] + pair + '@aggTrade'); } catch (e) { return; }
      state.ws = ws; state.wsSym = state.symbol;
      ws.onopen = function () { $('term-feed-state').innerHTML = '<span class="feed-dot"></span>FEED · ' + state.symbol + ' LIVE · BINANCE WS'; };
      ws.onmessage = function (ev) {
        try {
          var d = JSON.parse(ev.data); var price = parseFloat(d.p);
          if (!price || !state.lastBar || !cSeries) return;
          var t = Math.floor(d.T / 1000);
          var base = state.lastBar;
          var bar = { time: base.time, open: base.open, high: Math.max(base.high, price), low: Math.min(base.low, price), close: price };
          if (typeof bar.time === 'number' && t > bar.time && TF[state.tf].interval !== '1d') bar = { time: t, open: price, high: price, low: price, close: price };
          state.lastBar = Object.assign({}, base, bar);
          cSeries.update({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close });
          $('chart-foot-l').textContent = 'LIVE ' + fmt(price) + ' · BINANCE WS · ' + new Date(d.T).toLocaleTimeString();
        } catch (e) {}
      };
      ws.onclose = function () { if (state.wsSym === state.symbol && isCrypto(state.symbol)) { hi = (hi + 1) % hosts.length; setTimeout(function () { if (state.wsSym === state.symbol) connect(); }, 4000); } };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
    }
    connect();
  }

  // ------------------------------------------------------------ scorecard
  function renderScorecard(r) {
    var head = $('score-head'), body = $('score-body');
    if (!r || r.error) { head.innerHTML = ''; body.innerHTML = '<div class="err-note">Scorecard unavailable: ' + esc(r ? r.error : 'no response') + '</div>'; return; }
    var c = r.composite;
    head.innerHTML = '<span class="sc-lean ' + c.lean.replace(' ', '-') + '">' + esc(c.lean) + '</span>' +
      '<span class="sc-counts"><span class="up">' + c.bullish + ' BULLISH</span> · <span class="down">' + c.bearish + ' BEARISH</span> · ' + c.neutral + ' NEUTRAL · ' + c.scored + ' OF ' + c.total + ' SIGNALS SCORED</span>' +
      '<span class="dim">LAST ' + fmt(r.price) + '</span>';
    var groups = {};
    r.signals.forEach(function (s) { (groups[s.group] = groups[s.group] || []).push(s); });
    body.innerHTML = Object.keys(groups).map(function (g) {
      return '<div class="sc-group">' + esc(g.toUpperCase()) + '</div>' + groups[g].map(function (s) {
        var badge = s.verdict === 'nodata' ? '<span class="sc-badge nodata">NO DATA</span>'
          : '<span class="sc-badge ' + s.verdict + '">' + s.verdict.toUpperCase() + '</span>';
        return '<div class="sc-row"><span class="sc-name">' + esc(s.name) + '</span><span class="sc-val">' + esc(s.value == null ? '—' : s.value) + '</span>' + badge + '</div>' +
          '<div class="sc-detail">' + esc(s.detail || '') + '</div>';
      }).join('');
    }).join('') + (r.stale ? '<div class="sc-detail">STALE — last good scorecard; upstream slow/unreachable right now.</div>' : '') +
      (r.context && r.context.debtToEquity != null ? '<div class="sc-detail">Context (unscored): liabilities/equity ' + r.context.debtToEquity + ' — SEC XBRL, ' + esc(r.context.company || '') + '.</div>' : '') +
      '<div class="sc-detail">' + esc(r.source || '') + '</div>';
  }
  function loadScorecard() { $('score-sym').textContent = state.symbol; getJSON(API + '/scorecard?symbol=' + encodeURIComponent(state.symbol)).then(renderScorecard).catch(function () { renderScorecard(null); }); }

  // ------------------------------------------------------------ options
  function renderOptions(r) {
    var body = $('options-body');
    $('options-sym').textContent = state.symbol;
    if (!r || r.error) { $('options-note').textContent = 'CHAIN'; body.innerHTML = '<div class="err-note">' + esc(r ? r.error : 'Options request failed.') + '</div>'; return; }
    $('options-note').textContent = (r.provider === 'cboe-delayed' ? 'CBOE · DELAYED · IV+GREEKS' : 'YAHOO · DELAYED') + (r.expiration ? ' · EXP ' + r.expiration : '') + (r.stale ? ' · STALE — LAST GOOD' : '');
    function table(rows, label) {
      if (!rows || !rows.length) return '';
      var near = rows;
      if (r.spot) { var sorted = rows.slice().sort(function (a, b) { return Math.abs(a.strike - r.spot) - Math.abs(b.strike - r.spot); }); near = sorted.slice(0, 14).sort(function (a, b) { return a.strike - b.strike; }); }
      return '<div class="opt-h">' + label + '</div><table class="opt-t"><thead><tr><th>STRIKE</th><th>BID</th><th>ASK</th><th>LAST</th><th>VOL</th><th>OI</th><th>IV</th><th>Δ</th></tr></thead><tbody>' +
        near.map(function (o) {
          return '<tr><td>' + fmt(o.strike) + '</td><td>' + fmt(o.bid) + '</td><td>' + fmt(o.ask) + '</td><td>' + fmt(o.last) + '</td><td>' + fmt(o.volume, 0) + '</td><td>' + fmt(o.openInterest, 0) + '</td><td>' + (o.iv == null ? '—' : (o.iv * 100).toFixed(1) + '%') + '</td><td>' + (o.delta == null ? '—' : Number(o.delta).toFixed(2)) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    body.innerHTML = '<div class="opt-spot">UNDERLYING ' + fmt(r.spot) + ' · NEAREST EXPIRY ' + esc(r.expiration || '—') + ' · ' + (r.expirations ? r.expirations.length : 0) + ' EXPIRIES</div>' +
      table(r.calls, 'CALLS') + table(r.puts, 'PUTS') + '<div class="sc-detail">' + esc(r.source || '') + '</div>';
  }
  function loadOptions() { getJSON(API + '/options?symbol=' + encodeURIComponent(state.symbol)).then(renderOptions).catch(function () { renderOptions(null); }); }

  // ------------------------------------------------------------ news (CI wire + symbol RSS)
  var newsTab = 'wire';
  function renderWire() {
    getJSON('/api/feed?limit=80').then(function (r) {
      var rows = (r && (r.items || r.feed || r.rows)) || [];
      var kw = /market|stock|fed|inflation|earnings|oil|gold|bitcoin|crypto|treasury|bond|dollar|tariff|jobs|gdp|rate/i;
      var fin = rows.filter(function (x) { return kw.test((x.title || '') + ' ' + (x.domain || '')); });
      var show = (fin.length >= 5 ? fin : rows).slice(0, 18);
      if (!show.length) { $('news-body').innerHTML = '<div class="err-note">CI wire returned no items in this window.</div>'; return; }
      $('news-body').innerHTML = show.map(function (x) {
        return '<div class="news-item"><a href="' + esc(x.link || x.url || '#') + '" target="_blank" rel="noopener">' + esc(x.title || '') + '</a><div class="news-meta">' + esc(x.source || x.outlet || '') + ' · ' + ago(x.time || x.ts || x.date) + '</div></div>';
      }).join('') + '<div class="sc-detail">Shared read of CI\u2019s wire (overlap audit) — CI fetches it; the terminal never re-polls it.</div>';
    }).catch(function () { $('news-body').innerHTML = '<div class="err-note">CI wire unreachable.</div>'; });
  }
  function renderSymbolNews() {
    getJSON(API + '/news?symbol=' + encodeURIComponent(state.symbol)).then(function (r) {
      if (!r || r.error || !r.items) { $('news-body').innerHTML = '<div class="err-note">' + esc(r ? r.error : 'News request failed.') + '</div>'; return; }
      $('news-body').innerHTML = r.items.map(function (x) {
        return '<div class="news-item"><a href="' + esc(x.url || '#') + '" target="_blank" rel="noopener">' + esc(x.title || '') + '</a><div class="news-meta">' + esc(x.source || '') + ' · ' + ago(x.date) + '</div></div>';
      }).join('') + '<div class="sc-detail">Per-symbol RSS via ' + esc(r.provider || '') + ' — headlines as published; no real-time wire exists keyless (census).</div>';
    }).catch(function () { $('news-body').innerHTML = '<div class="err-note">News request failed.</div>'; });
  }
  function renderNews() { if (newsTab === 'wire') renderWire(); else renderSymbolNews(); }

  // ------------------------------------------------------------ paper panel (Wave B: server accounts)
  // RETIRED: the browser-local portfolio (localStorage 'term-paper-v1').
  // Nothing writes to it anymore. If it still holds rows they render
  // READ-ONLY, labeled legacy; otherwise this panel mirrors the first
  // server paper account. The live paper surface is BOTS (Paper Lab).
  var P_KEY = 'term-paper-v1';
  var legacyPositions = [];
  try { legacyPositions = JSON.parse(localStorage.getItem(P_KEY) || '[]'); } catch (e) { legacyPositions = []; }
  if (!Array.isArray(legacyPositions)) legacyPositions = [];
  var portServerLoaded = false;
  function renderPortfolio() {
    var body = $('port-body');
    if (!body) return;
    if (legacyPositions.length) {
      var total = 0, cost = 0;
      var rows = legacyPositions.map(function (p) {
        var q = wlQuotes[p.symbol]; var last = q && !q.error ? q.price : null;
        var val = last != null ? last * p.shares : null, pl = val != null ? val - p.avg * p.shares : null;
        if (val != null) { total += val; cost += p.avg * p.shares; }
        return '<tr><td>' + esc(p.symbol) + '</td><td>' + fmt(p.shares, 0) + '</td><td>' + fmt(p.avg) + '</td><td>' + fmt(last) + '</td><td class="' + cls(pl) + '">' + (pl == null ? '—' : (pl >= 0 ? '+' : '') + fmt(pl)) + '</td></tr>';
      }).join('');
      body.innerHTML = '<table class="opt-t"><thead><tr><th>SYM</th><th>SH</th><th>AVG</th><th>LAST</th><th>P/L</th></tr></thead><tbody>' + rows + '</tbody></table>';
      var tpl = total - cost;
      $('port-total').innerHTML = 'LEGACY LOCAL PORTFOLIO — READ-ONLY · PAPER VALUE ' + fmt(total) + ' · P/L <span class="' + cls(tpl) + '">' + (tpl >= 0 ? '+' : '') + fmt(tpl) + '</span><br>PAPER LAB (BOTS TAB) IS THE LIVE SURFACE — THIS BROWSER-LOCAL LIST IS RETIRED AND NO LONGER UPDATES.';
      return;
    }
    if (portServerLoaded) return; // server render owns the panel after first load
    body.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">LOADING PAPER ACCOUNT…</div><div class="tp-empty-sub">Reading the server paper accounts. Trading happens in the Paper Lab (BOTS tab).</div></div>';
    getJSON(API + '/paper/accounts').then(function (r) {
      var ids = Array.isArray(r) ? r : ((r && r.accounts) || []);
      if (!ids.length) {
        portServerLoaded = true;
        body.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">NO PAPER ACCOUNTS</div><div class="tp-empty-sub">Create one in the Paper Lab (BOTS tab) — positions mirror here read-only.</div></div>';
        $('port-total').innerHTML = '';
        return null;
      }
      return getJSON(API + '/paper/account?id=' + encodeURIComponent(ids[0]));
    }).then(function (a) {
      if (!a) return;
      portServerLoaded = true;
      var acct = a.account || a;
      var pos = acct.positions || [];
      if (!pos.length) {
        body.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">NO POSITIONS — ' + esc(acct.id || '') + '</div><div class="tp-empty-sub">Trade in the Paper Lab (BOTS tab); positions mirror here read-only.</div></div>';
      } else {
        body.innerHTML = '<table class="opt-t"><thead><tr><th>SYM</th><th>SIDE</th><th>QTY</th><th>AVG</th><th>LAST</th><th>P/L</th></tr></thead><tbody>' +
          pos.map(function (p) {
            return '<tr><td>' + esc(p.symbol) + '</td><td>' + esc(String(p.side || (p.qty < 0 ? 'short' : 'long')).toUpperCase()) + '</td><td>' + fmt(p.qty, 0) + '</td><td>' + fmt(p.avgCost) + '</td><td>' + fmt(p.price) + '</td><td class="' + cls(p.unrealizedPnl) + '">' + (p.unrealizedPnl == null ? '—' : (p.unrealizedPnl >= 0 ? '+' : '') + fmt(p.unrealizedPnl)) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
      $('port-total').innerHTML = 'ACCOUNT ' + esc(acct.id || '') + ' · EQUITY ' + (acct.equity == null ? '—' : fmt(acct.equity)) + ' · READ-ONLY MIRROR — PAPER LAB (BOTS TAB) IS THE LIVE SURFACE';
    }).catch(function () {
      body.innerHTML = '<div class="tp-empty"><div class="tp-empty-title">PAPER ACCOUNTS UNREACHABLE</div><div class="tp-empty-sub">The server paper layer did not answer. Nothing is shown rather than invented numbers.</div></div>';
    });
  }

  // ------------------------------------------------------------ yield curve + indices + CI desk
  function loadYield() {
    getJSON(API + '/yieldcurve').then(function (r) {
      var body = $('yc-body');
      if (!r || r.error || !r.points) { body.innerHTML = '<div class="err-note">' + esc(r ? r.error : 'Curve request failed.') + '</div>'; return; }
      var pts = r.points, w = 520, h = 170, padL = 34, padB = 18, padT = 10, padR = 8;
      var rates = pts.map(function (p) { return p.rate; });
      var lo = Math.floor((Math.min.apply(null, rates) - 0.25) * 4) / 4, hi = Math.ceil((Math.max.apply(null, rates) + 0.25) * 4) / 4;
      var X = function (i) { return padL + (w - padL - padR) * (i / (pts.length - 1)); };
      var Y = function (v) { return padT + (h - padT - padB) * (1 - (v - lo) / (hi - lo)); };
      var grid = '';
      for (var g = lo; g <= hi + 1e-9; g += 0.5) grid += '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + Y(g) + '" y2="' + Y(g) + '" stroke="#2a2e39"/><text x="' + (padL - 4) + '" y="' + (Y(g) + 3) + '" fill="#787b86" font-size="9" text-anchor="end">' + g.toFixed(1) + '</text>';
      var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.rate).toFixed(1); }).join(' ');
      var dots = pts.map(function (p, i) { return '<circle cx="' + X(i) + '" cy="' + Y(p.rate) + '" r="2.5" fill="#2962ff"/><text x="' + X(i) + '" y="' + (h - 4) + '" fill="#787b86" font-size="8.5" text-anchor="middle">' + esc(p.term) + '</text><text x="' + X(i) + '" y="' + (Y(p.rate) - 6) + '" fill="#d1d4dc" font-size="9" text-anchor="middle">' + p.rate.toFixed(2) + '</text>'; }).join('');
      body.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%">' + grid + '<path d="' + path + '" fill="none" stroke="#2962ff" stroke-width="1.6"/>' + dots + '</svg>' +
        '<div class="sc-detail">As of ' + esc(r.asOf || '—') + ' · ' + esc(r.source || '') + (r.stale ? ' · STALE — LAST GOOD' : '') + '</div>';
    }).catch(function () { $('yc-body').innerHTML = '<div class="err-note">Curve request failed.</div>'; });
  }
  function loadIndices() {
    getJSON(API + '/indices').then(function (r) {
      var body = $('idx-body');
      if (!r || r.error) { body.innerHTML = '<div class="err-note">' + esc(r ? r.error : 'Indices request failed.') + '</div>'; return; }
      body.innerHTML = '<table class="opt-t"><tbody>' + r.indices.map(function (x) {
        return '<tr data-country="' + esc(x.country) + '" title="Open the merged country page"><td>' + esc(x.name) + ' <span class="dim">' + esc(x.country) + '</span></td><td>' + (x.error ? '—' : fmt(x.price)) + '</td><td class="' + cls(x.changePct) + '">' + (x.error ? 'NO DATA' : pct(x.changePct)) + '</td></tr>';
      }).join('') + '</tbody></table><div class="sc-detail">' + esc(r.source || '') + (r.stale ? ' · STALE — LAST GOOD' : '') + ' · CLICK A ROW FOR THE MERGED COUNTRY PAGE</div>';
      // MERGED COUNTRY PAGE (finalize pkg #2 item 3): index rows are a
      // Terminal entry point — same page the CI side opens, Terminal chrome.
      Array.prototype.forEach.call(body.querySelectorAll('tr[data-country]'), function (tr) {
        tr.style.cursor = 'pointer';
        tr.addEventListener('click', function () {
          location.href = '/country.html?c=' + encodeURIComponent(tr.getAttribute('data-country')) + '&sys=terminal';
        });
      });
      /* MARKET CLOCK (2026-12-29): closed markets must read CLOSED, not
         dead — stash the payload for market-clock.js and let it stamp
         MKT CLOSED / LUNCH chips on rows whose exchange is not open. */
      window.__termIndices = r;
      if (window.MarketClock) window.MarketClock.decorateIndices();
    }).catch(function () { $('idx-body').innerHTML = '<div class="err-note">Indices request failed.</div>'; });
  }
  function loadCIDesk() {
    var body = $('ci-body');
    var parts = [];
    var pending = 3;
    function fin() { if (--pending === 0) body.innerHTML = parts.length ? parts.join('') : '<div class="err-note">No CI panel answered in this window.</div>'; }
    getJSON('/api/panels/energy').then(function (r) {
      var rows = (r && (r.rows || r.items || r.data)) || [];
      if (Array.isArray(rows) && rows.length) {
        parts.push('<div class="ci-h">ENERGY (CI PANEL)</div>' + rows.slice(0, 6).map(function (x) {
          return '<div class="ci-row"><span>' + esc(x.name || x.title || x.label || '') + '</span><span>' + esc(x.value != null ? x.value : (x.status || '')) + '</span></div>';
        }).join(''));
      } else if (r && typeof r === 'object') {
        var keys = Object.keys(r).filter(function (k) { return typeof r[k] !== 'object'; }).slice(0, 6);
        if (keys.length) parts.push('<div class="ci-h">ENERGY (CI PANEL)</div>' + keys.map(function (k) { return '<div class="ci-row"><span>' + esc(k) + '</span><span>' + esc(r[k]) + '</span></div>'; }).join(''));
      }
      fin();
    }).catch(fin);
    getJSON('/api/panels/predictions').then(function (r) {
      var rows = (r && (r.rows || r.items || r.data || r.predictions)) || [];
      if (Array.isArray(rows) && rows.length) {
        parts.push('<div class="ci-h">PREDICTIONS / SYSTEM CALLS (CI) — FORECASTS, NOT TRADING SIGNALS</div>' + rows.slice(0, 5).map(function (x) {
          return '<div class="ci-row"><span>' + esc(x.title || x.question || x.name || '') + '</span><span>' + esc(x.probability != null ? Math.round(x.probability * 100) + '%' : (x.value != null ? x.value : '')) + '</span></div>';
        }).join(''));
      }
      fin();
    }).catch(fin);
    getJSON('/api/internet/summary').then(function (r) {
      if (r && typeof r === 'object') {
        var keys = Object.keys(r).filter(function (k) { return typeof r[k] !== 'object'; }).slice(0, 5);
        if (keys.length) parts.push('<div class="ci-h">INTERNET OUTAGES (CI)</div>' + keys.map(function (k) { return '<div class="ci-row"><span>' + esc(k) + '</span><span>' + esc(r[k]) + '</span></div>'; }).join(''));
      }
      fin();
    }).catch(fin);
  }

  // ------------------------------------------------------------ backtest
  function drawBtCurve(cv, curve) {
    var dpr = window.devicePixelRatio || 1;
    var W = cv.clientWidth || 520, H = 150;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
    var x = cv.getContext('2d'); x.scale(dpr, dpr); x.clearRect(0, 0, W, H);
    var all = []; curve.forEach(function (p) { all.push(p.strategy, p.buyHold); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); if (hi === lo) hi = lo + 1;
    var X = function (i) { return 30 + (W - 36) * (i / (curve.length - 1)); };
    var Y = function (v) { return 6 + (H - 22) * (1 - (v - lo) / (hi - lo)); };
    x.strokeStyle = '#2a2e39'; x.fillStyle = '#787b86'; x.font = '9px JetBrains Mono';
    [lo, (lo + hi) / 2, hi].forEach(function (v) { x.beginPath(); x.moveTo(30, Y(v)); x.lineTo(W - 6, Y(v)); x.stroke(); x.fillText(v.toFixed(2) + '×', 2, Y(v) + 3); });
    function line(key, color) { x.strokeStyle = color; x.lineWidth = 1.4; x.beginPath(); curve.forEach(function (p, i) { var px = X(i), py = Y(p[key]); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); }
    line('buyHold', '#787b86'); line('strategy', '#2962ff');
    x.fillStyle = '#787b86'; x.fillText(curve[0].date, 30, H - 4); x.fillText(curve[curve.length - 1].date, W - 76, H - 4);
  }
  function runBacktest() {
    var fast = parseInt($('bt-fast').value, 10) || 50, slow = parseInt($('bt-slow').value, 10) || 200;
    $('bt-sym').textContent = state.symbol;
    $('bt-body').innerHTML = '<div class="err-note">Running 10-year backtest…</div>';
    getJSON(API + '/backtest?symbol=' + encodeURIComponent(state.symbol) + '&fast=' + fast + '&slow=' + slow).then(function (r) {
      if (!r || r.error) { $('bt-body').innerHTML = '<div class="err-note">' + esc(r ? r.error : 'Backtest failed.') + '</div>'; return; }
      var s = r.strategy, b = r.buyHold;
      $('bt-body').innerHTML =
        '<div class="bt-stats"><div><span class="dim">RULE</span> ' + esc(r.rule) + '</div>' +
        '<div><span class="dim">PERIOD</span> ' + esc(r.from) + ' → ' + esc(r.to) + ' · ' + r.bars + ' BARS · ' + r.trades + ' TRADES</div>' +
        '<table class="opt-t"><thead><tr><th></th><th>TOTAL</th><th>CAGR</th><th>MAX DD</th><th>END $1 →</th></tr></thead><tbody>' +
        '<tr><td>STRATEGY</td><td class="' + cls(s.totalReturnPct) + '">' + pct(s.totalReturnPct) + '</td><td>' + pct(s.cagrPct) + '</td><td class="down">' + pct(s.maxDrawdownPct) + '</td><td>' + fmt(s.endingEquity, 3) + '</td></tr>' +
        '<tr><td>BUY &amp; HOLD</td><td class="' + cls(b.totalReturnPct) + '">' + pct(b.totalReturnPct) + '</td><td>' + pct(b.cagrPct) + '</td><td class="down">' + pct(b.maxDrawdownPct) + '</td><td>' + fmt(b.endingEquity, 3) + '</td></tr>' +
        '</tbody></table><canvas id="bt-canvas" style="width:100%"></canvas>' +
        '<div class="sc-detail">' + esc(r.spec) + ' · ' + esc(r.source) + (r.stale ? ' · STALE — LAST GOOD' : '') + '</div></div>';
      var cv = $('bt-canvas'); if (cv && r.curve) drawBtCurve(cv, r.curve);
    }).catch(function () { $('bt-body').innerHTML = '<div class="err-note">Backtest request failed.</div>'; });
  }

  // ------------------------------------------------------------ symbol loading + wiring
  function loadSymbol(sym) {
    state.symbol = String(sym || 'AAPL').toUpperCase().trim();
    if (watchlist.indexOf(state.symbol) === -1) { watchlist.unshift(state.symbol); saveWl(); postUnified({ add: { kind: 'ticker', symbol: state.symbol, origin: 'terminal' } }).then(applyUnified).catch(function () {}); }
    renderWatchlist();
    loadHistory().then(function () { wsOpen(); });
    loadScorecard(); loadOptions(); renderNews(); renderPortfolio(); refreshQuotes();
    if (window.CrossTile) CrossTile.mountIntel($('xt-intel-body'), { symbol: state.symbol, panel: $('panel-xt-intel') });
  }
  window.TERM_LOAD_SYMBOL = loadSymbol; // COMMAND BAR (2026-12-29) — jump-to-symbol hook for public/command-bar.js
  Array.prototype.forEach.call(document.querySelectorAll('.tf-chips button'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.tf-chips button'), function (x) { x.classList.remove('active'); });
      b.classList.add('active'); state.tf = b.textContent.trim();
      loadHistory().then(function () { wsOpen(); });
    });
  });
  $('term-search-form').addEventListener('submit', function (ev) { ev.preventDefault(); var v = $('term-symbol-input').value.trim(); if (v) loadSymbol(v); });
  $('wl-add-form').addEventListener('submit', function (ev) {
    ev.preventDefault(); var v = $('wl-add-input').value.trim().toUpperCase(); if (!v) return;
    $('wl-add-input').value = ''; addTicker(v);
  });
  // port-add-form retired with the local portfolio (Wave B) — the form
  // no longer exists in terminal.html; paper trading lives in BOTS.
  Array.prototype.forEach.call(document.querySelectorAll('.news-tabs button'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.news-tabs button'), function (x) { x.classList.remove('active'); });
      b.classList.add('active'); newsTab = b.getAttribute('data-tab'); renderNews();
    });
  });
  $('bt-run').addEventListener('click', runBacktest);

  // boot
  renderWatchlist(); loadUnifiedWatchlist(); renderPortfolio();
  var flipT = window.CrossTile ? CrossTile.consume('terminal') : null;
  loadSymbol(flipT && flipT.symbol ? flipT.symbol : 'AAPL');
  loadYield(); loadIndices(); loadCIDesk();
  setTimeout(refreshStress, 2500);
  setInterval(refreshQuotes, 120000);
  setInterval(loadIndices, 600000);
  setInterval(loadYield, 3600000);
})();
