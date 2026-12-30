/* CROSS-TILE (2026-12-29, Finance Terminal finalize package 1, item 1) —
 * ONE shared small component used by BOTH systems, accent-coded by the
 * SOURCE system of the data it shows:
 *   INTEL tile  (orange) — CI events on a Terminal asset page.
 *   MARKETS strip (green) — tied tickers + live moves on a CI place /
 *   chokepoint / port / country card.
 * REAL-OR-ABSENT: the backend answers {connected:false} when no real
 * connection exists and the component then renders NOTHING (host is
 * emptied and hidden) — never an empty shell.
 * ONE-TAP FLIP: tapping the Intel tile flips to CI landed on the place
 * (globe flies there, the place card opens); tapping a Markets chip
 * flips to the Terminal landed on that asset. The target travels via
 * localStorage 'ci-flip-target' through the existing sys-switch page
 * mechanism and is consumed once, on arrival, by the receiving page
 * (CI home: below; Terminal: terminal-app.js boot).
 * NO MAP IN THE TERMINAL: this component is traces only — tiles, strips,
 * chips, flips. It draws no map surface anywhere.
 */
(function () {
  'use strict';
  var TKEY = 'ci-flip-target';
  var SYSKEY = 'ci-active-system';
  var PAGES = { ci: 'index.html', terminal: 'terminal.html' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(v, d) { return v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function pct(v) { return v == null || isNaN(v) ? '—' : (v >= 0 ? '+' : '') + Number(v).toFixed(2) + '%'; }
  function cls(v) { return v == null || isNaN(v) ? '' : (v >= 0 ? 'up' : 'down'); }
  function ago(iso) {
    if (!iso) return '';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 5400) return Math.round(s / 60) + 'm ago';
    if (s < 129600) return Math.round(s / 3600) + 'h ago';
    return Math.round(s / 86400) + 'd ago';
  }
  function getJSON(url) { return fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); }); }
  function absent(host, panel) {
    if (host) { host.innerHTML = ''; host.style.display = 'none'; }
    if (panel) panel.hidden = true;
  }

  function flip(system, target) {
    try {
      localStorage.setItem(SYSKEY, system);
      localStorage.setItem(TKEY, JSON.stringify(Object.assign({ system: system, t: Date.now() }, target || {})));
      sessionStorage.setItem('ci-sys-transition', '1');
    } catch (e) { /* private mode — navigation still lands on the system */ }
    location.href = PAGES[system];
  }
  function consume(system) {
    try {
      var raw = localStorage.getItem(TKEY);
      if (!raw) return null;
      var t = JSON.parse(raw);
      localStorage.removeItem(TKEY);
      if (!t || t.system !== system || Date.now() - t.t > 10 * 60e3) return null;
      return t;
    } catch (e) { return null; }
  }

  /* ------------------------------------------------ INTEL tile (orange) */
  function mountIntel(host, opts) {
    if (!host || !opts || !opts.symbol) return;
    var symbol = String(opts.symbol).toUpperCase().trim();
    host.style.display = '';
    host.innerHTML = '<div class="xt xt-intel xt-loading">INTEL · LOADING…</div>';
    getJSON('/api/crossover/asset?symbol=' + encodeURIComponent(symbol)).then(function (j) {
      if (!j || !j.connected) { absent(host, opts.panel); return; }
      if (opts.panel) opts.panel.hidden = false;
      var q = j.quote;
      var head = '<div class="xt-head"><span class="xt-tag xt-tag-intel">INTEL</span>' +
        '<span class="xt-title">' + esc(j.label || symbol) + ' — EVENTS IN CI</span>' +
        (q ? '<span class="xt-quote">' + fmt(q.price) + ' <span class="' + cls(q.changePct) + '">' + pct(q.changePct) + '</span></span>' : '') +
        '</div>';
      var why = j.whyMoving ? '<div class="xt-why"><span class="xt-why-k">WHY IT’S MOVING</span> ' + esc(j.whyMoving.line) + '</div>' : '';
      var evs = (j.events || []).slice(0, 3).map(function (e) {
        return '<div class="xt-ev"><span class="xt-sev xt-sev-' + esc(e.severity || 'story') + '"></span>' +
          '<span class="xt-ev-t">' + esc(e.title) + '</span>' +
          '<span class="xt-ev-m">' + esc(e.source || '') + ' · ' + ago(e.time) + '</span></div>';
      }).join('');
      host.innerHTML = '<div class="xt xt-intel" role="button" tabindex="0" title="Open in Central Intelligence">' +
        head + why + evs +
        '<div class="xt-foot">TAP TO OPEN IN CENTRAL INTELLIGENCE →</div></div>';
      var tile = host.querySelector('.xt-intel');
      var go = function () { flip('ci', j.flipPlace ? { name: j.flipPlace.name, lat: j.flipPlace.lat, lon: j.flipPlace.lon, kind: j.flipPlace.kind } : { name: j.label }); };
      tile.addEventListener('click', go);
      tile.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
    }).catch(function () { absent(host, opts.panel); });
  }

  /* ---------------------------------------------- MARKETS strip (green) */
  function mountMarkets(host, opts) {
    if (!host || !opts || (!opts.name && !opts.country && opts.lat == null)) return;
    var qs = 'name=' + encodeURIComponent(opts.name || '') +
      (opts.lat != null ? '&lat=' + opts.lat + '&lon=' + opts.lon : '') +
      (opts.country ? '&country=' + encodeURIComponent(opts.country) : '');
    getJSON('/api/crossover/place?' + qs).then(function (j) {
      if (!j || !j.connected || !(j.assets || []).length) { absent(host); return; }
      host.style.display = '';
      var chips = j.assets.map(function (a) {
        return '<button type="button" class="xt-chip" data-sym="' + esc(a.symbol) + '" title="Open ' + esc(a.symbol) + ' in the Terminal">' +
          '<span class="xt-chip-sym">' + esc(a.symbol) + '</span> ' + fmt(a.price) +
          ' <span class="' + cls(a.changePct) + '">' + pct(a.changePct) + '</span></button>';
      }).join('');
      host.innerHTML = '<div class="xt xt-markets"><div class="xt-head">' +
        '<span class="xt-tag xt-tag-markets">MARKETS</span>' +
        '<span class="xt-title">' + esc(j.basis || 'Tied markets') + '</span></div>' +
        '<div class="xt-chips">' + chips + '</div>' +
        '<div class="xt-src">' + esc(j.source || '') + '</div></div>';
      Array.prototype.forEach.call(host.querySelectorAll('.xt-chip'), function (chip) {
        chip.addEventListener('click', function (ev) {
          ev.stopPropagation();
          flip('terminal', { symbol: chip.getAttribute('data-sym') });
        });
      });
    }).catch(function () { absent(host); });
  }

  window.CrossTile = { mountIntel: mountIntel, mountMarkets: mountMarkets, flip: flip, consume: consume };

  /* CI landing: arriving on the CI home from a Terminal tile tap — fly
   * the globe to the place and open its card (nav-home owns the card). */
  function bootCI() {
    if (document.documentElement.getAttribute('data-system') !== 'ci') return;
    var t = consume('ci');
    if (!t || t.lat == null || t.lon == null) return;
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (window.CINavHome && window.CINavHome.openPlace) {
        clearInterval(iv);
        window.CINavHome.openPlace({ name: t.name || 'Place', lat: t.lat, lon: t.lon, category: 'From the Terminal' });
      } else if (tries > 40) clearInterval(iv);
    }, 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootCI);
  else bootCI();
})();
