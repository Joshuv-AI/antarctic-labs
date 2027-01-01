/* ALERTS C — ALERT DELIVERY (2026-12-29, the operator's photographed pick:
 * Alerts C "List With Drawers"; an earlier lane recommendation for A
 * is superseded by his pick). iOS-Settings grammar: one row per region
 * (name, live instability, a one-line summary of how it will reach
 * you), one row open at a time as a drawer holding delivery on/off,
 * the instability threshold, the ALERT-class toggle, quiet hours and
 * timed mutes. Global quiet hours and PAUSE EVERYTHING sit on top.
 *
 * Everything shown is real: scores are the regions' live pulses
 * (/api/regions), settings persist server-side (region-alert-prefs.json
 * via /api/regions/alerts/prefs) and the delivery pass enforces them
 * (src/regions.js alertPasses), subscriptions are the real webhook
 * subs, and LAST DELIVERED reads the real delivery log. The one
 * delivery transport that exists is the webhook — the drawer says so
 * where the pick shows channel names; email/mesh are labeled not
 * wired, never faked.
 *
 * Viewing is free; changing settings is Pro-gated server-side exactly
 * like subscribe — a refusal is printed in the panel, plainly.
 *
 * The panel is height-capped against the real fixed chrome (header
 * above, legend strip below — measured, not guessed) and its footer
 * line lives inside the panel flow, so the legend can never overlap
 * it (the C frame's own defect, build-reference E1, not reproduced).
 * Removable: delete this file + alerts-panel.css + the board.html
 * mounts (button, links, script).
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const REGION_DEFAULTS = { delivery: true, threshold: 40, alertClass: true, quietMode: 'global', quietStart: '23:00', quietEnd: '06:00', muteUntil: null };
  const state = { open: false, loaded: false, regions: [], prefs: null, tier: null, subs: [], lastDel: {}, openId: null, notice: '', tab: 'delivery' };

  async function getJson(url, opts) {
    const r = await fetch(url, opts);
    const out = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(out.message || out.error || (url + ' -> ' + r.status)); e.payload = out; throw e; }
    /* Demo read-only envelope (fix lane 1, P-6/P-7): the public demo's
       shim answers every non-GET with HTTP 200 + {error, demo:true}.
       Without this check, PAUSE EVERYTHING and every prefs write were
       treated as success and failed silently. Surface the envelope as
       an error so the panel prints the refusal in its notice line;
       production never sends it (refusals there are non-200). */
    if (out && out.demo === true && out.error) { const e = new Error(out.error); e.payload = out; throw e; }
    return out;
  }
  async function loadAll() {
    const [reg, pf] = await Promise.all([getJson('/api/regions'), getJson('/api/regions/alerts/prefs')]);
    state.regions = reg.regions || [];
    state.prefs = pf.prefs;
    state.tier = pf.tier;
    state.subs = pf.subscriptions || [];
    state.lastDel = pf.lastDeliveries || {};
    state.loaded = true;
  }
  function eff(regionId) {
    const p = state.prefs || { global: {}, regions: {} };
    return { ...REGION_DEFAULTS, ...((p.regions || {})[regionId] || {}) };
  }
  function globalPrefs() {
    return { quietEnabled: false, quietStart: '23:00', quietEnd: '06:00', pausedUntil: null, ...((state.prefs && state.prefs.global) || {}) };
  }
  function subFor(regionId) { return state.subs.find(s => s.regionId === regionId) || null; }
  function paused() { const g = globalPrefs(); return g.pausedUntil && g.pausedUntil > Date.now(); }
  function fmtDay(ts) {
    return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  }
  function fmtWhen(ts) {
    return fmtDay(ts) + ', ' + new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function ageStr(ts) {
    const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (m < 60) return m + ' MIN AGO';
    if (m < 60 * 24) return Math.round(m / 60) + ' H AGO';
    return Math.round(m / (60 * 24)) + ' D AGO';
  }
  function summaryFor(r) {
    const e = eff(r.id);
    if (paused()) return 'PAUSED — EVERYTHING HELD';
    if (e.muteUntil === 'forever') return 'MUTED UNTIL I SAY · STILL TRACKED';
    if (e.muteUntil && e.muteUntil > Date.now()) return 'MUTED UNTIL ' + fmtDay(e.muteUntil) + ' · STILL TRACKED';
    if (!subFor(r.id)) return 'VIEW ONLY — NO DELIVERY SET';
    if (!e.delivery) return 'DELIVERY OFF';
    const g = globalPrefs();
    const quiet = e.quietMode === 'off' ? 'NO QUIET HOURS'
      : e.quietMode === 'custom' ? 'QUIET ' + e.quietStart + '–' + e.quietEnd
      : (g.quietEnabled ? 'QUIET ' + g.quietStart + '–' + g.quietEnd : 'NO QUIET HOURS');
    return 'WEBHOOK · AT ' + e.threshold + '+ · ' + quiet;
  }

  async function postPrefs(scope, regionId, patch) {
    try {
      const out = await getJson('/api/regions/alerts/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, regionId, patch }) });
      state.prefs = out.prefs;
      state.notice = '';
    } catch (e) {
      state.notice = e.message;
      try { await loadAll(); } catch {}
    }
    render();
  }
  async function subscribe(regionId, url) {
    try {
      await getJson('/api/regions/' + encodeURIComponent(regionId) + '/alerts/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ webhookUrl: url }) });
      state.notice = '';
      await loadAll();
    } catch (e) { state.notice = e.message; }
    render();
  }
  async function unsubscribe(regionId, subId) {
    try {
      await getJson('/api/regions/' + encodeURIComponent(regionId) + '/alerts/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: subId }) });
      state.notice = '';
      await loadAll();
    } catch (e) { state.notice = e.message; }
    render();
  }

  /* ---------------- render ---------------- */
  function switchHtml(on, cls) {
    return '<button type="button" class="ap-switch ' + (cls || '') + (on ? ' on' : '') + '" aria-pressed="' + !!on + '"><span class="ap-knob"></span></button>';
  }
  function drawerHtml(r) {
    const e = eff(r.id), g = globalPrefs(), sub = subFor(r.id);
    const muted = e.muteUntil === 'forever' || (e.muteUntil && e.muteUntil > Date.now());
    const last = state.lastDel[r.id];
    let h = '<div class="ap-drawer">';
    h += '<div class="ap-drow"><span class="ap-dk">Alert me when instability passes</span><span class="ap-dv mono" data-thrv>' + e.threshold + ' / 100</span></div>';
    h += '<input type="range" class="ap-slider" data-thr min="0" max="100" step="1" value="' + e.threshold + '" aria-label="Instability threshold">';
    h += '<div class="ap-drow"><span class="ap-dk">Or on any ALERT-class event</span><span class="ap-dstate' + (e.alertClass ? ' on' : '') + '">' + (e.alertClass ? 'ON' : 'OFF') + '</span>' + switchHtml(e.alertClass, 'sm') + '</div>';
    h += '<div class="ap-drow"><span class="ap-dk">Deliver by</span><span class="ap-dv">WEBHOOK PUSH</span></div>';
    if (sub) {
      let host = sub.webhookUrl;
      try { host = new URL(sub.webhookUrl).host; } catch {}
      h += '<div class="ap-subline"><span>Subscribed · ' + esc(host) + '</span><button type="button" class="ap-mini" data-unsub>UNSUBSCRIBE</button></div>';
    } else {
      h += '<div class="ap-subform"><input type="url" data-hookurl placeholder="https://your-endpoint.example/alerts" aria-label="Webhook URL"><button type="button" class="ap-mini go" data-sub>SUBSCRIBE</button></div>';
    }
    h += '<p class="ap-note">Email and mesh delivery aren\u2019t wired yet — the webhook is the one real channel today.</p>';
    h += '<div class="ap-drow"><span class="ap-dk">Topics</span><span class="ap-dv">STORY ALERTS · POSTURE CHANGES</span></div>';
    h += '<div class="ap-drow"><span class="ap-dk">Quiet hours</span><span class="ap-seg">' +
      ['global', 'off', 'custom'].map(m => '<button type="button" data-qm="' + m + '"' + (e.quietMode === m ? ' class="on"' : '') + '>' + (m === 'global' ? 'FOLLOW GLOBAL' : m.toUpperCase()) + '</button>').join('') + '</span></div>';
    if (e.quietMode === 'custom') {
      h += '<div class="ap-drow"><span class="ap-dk">Quiet window</span><span class="ap-times"><input type="time" data-qstart value="' + esc(e.quietStart) + '"> – <input type="time" data-qend value="' + esc(e.quietEnd) + '"></span></div>';
    } else if (e.quietMode === 'global') {
      h += '<div class="ap-drow"><span class="ap-dk">Quiet window</span><span class="ap-dv">' + (g.quietEnabled ? esc(g.quietStart) + '–' + esc(g.quietEnd) + ' · GLOBAL' : 'GLOBAL QUIET HOURS OFF') + '</span></div>';
    }
    h += '<div class="ap-mutes">' +
      (muted
        ? '<span class="ap-muted-note">MUTED ' + (e.muteUntil === 'forever' ? 'UNTIL I SAY' : 'UNTIL ' + fmtWhen(e.muteUntil)) + ' · STILL TRACKED</span><button type="button" class="ap-mini go" data-mute="off">UNMUTE</button>'
        : '<button type="button" class="ap-mini" data-mute="24h">MUTE 24 H</button><button type="button" class="ap-mini" data-mute="7d">MUTE 7 D</button><button type="button" class="ap-mini" data-mute="forever">MUTE UNTIL I SAY</button>') +
      '</div>';
    h += '<div class="ap-last">' + (last
      ? 'LAST DELIVERED: ' + esc(last.title || last.alertId || 'REGION ALERT') + ' · ' + ageStr(last.ts)
      : 'NO DELIVERIES YET') + '</div>';
    h += '</div>';
    return h;
  }
  function render() {
    const panel = $('alerts-panel'); if (!panel) return;
    const g = globalPrefs();
    let h = '<div class="ap-head"><span class="ap-title">ALERT DELIVERY</span>' +
      '<span class="ap-pro">PRO · VIEWING ALWAYS FREE</span>' +
      '<button type="button" class="ap-x" id="ap-close" aria-label="Close alert delivery">✕</button></div>';
    if (state.notice) h += '<div class="ap-notice">' + esc(state.notice) + '</div>';
    // A1 (2027-01-01): RULES + INBOX tabs beside DELIVERY — the rules
    // layer (src/alert-rules.js) renders into #ap-rules-root; this
    // panel only owns the tab bar so its own render cycle and the
    // rules UI never fight over the same DOM.
    h += '<div class="ap-tabs">' +
      [['delivery', 'DELIVERY'], ['rules', 'MY RULES'], ['inbox', 'INBOX']].map(([t, label]) =>
        '<button type="button" data-aptab="' + t + '"' + (state.tab === t ? ' class="on"' : '') + '>' + label +
        (t === 'inbox' && state.unreadCount ? ' · ' + state.unreadCount : '') + '</button>').join('') + '</div>';
    if (state.tab !== 'delivery') {
      h += '<div id="ap-rules-root"></div>';
      panel.innerHTML = h;
      wire(panel);
      if (window.CIAlertRules) window.CIAlertRules.mount(panel.querySelector('#ap-rules-root'), state.tab);
      return;
    }
    h += '<div class="ap-global">' +
      '<div class="ap-grow"><span class="ap-chip">QUIET HOURS</span>' +
      '<span class="ap-times"><input type="time" id="ap-g-start" value="' + esc(g.quietStart) + '"> – <input type="time" id="ap-g-end" value="' + esc(g.quietEnd) + '"></span>' +
      '<span class="ap-gnote">ALERT-class only</span>' + switchHtml(g.quietEnabled, 'ap-g-switch') + '</div>' +
      '<div class="ap-grow">' + (paused()
        ? '<span class="ap-chip warn">PAUSED</span><span class="ap-gtxt">Everything held until ' + fmtWhen(g.pausedUntil) + '</span><button type="button" class="ap-mini go" id="ap-resume">RESUME</button>'
        : '<span class="ap-chip warn">PAUSE</span><span class="ap-gtxt">Hold every delivery for 24 hours</span><button type="button" class="ap-mini" id="ap-pause">PAUSE EVERYTHING 24 H</button>') +
      '</div></div>';
    h += '<div class="ap-list">';
    if (!state.loaded) h += '<div class="ap-empty">Loading alert settings…</div>';
    else if (!state.regions.length) h += '<div class="ap-empty">No regions in the current store.</div>';
    for (const r of state.regions) {
      const open = state.openId === r.id;
      const score = r.pulse && r.pulse.score != null ? r.pulse.score : null;
      h += '<div class="ap-item' + (open ? ' open' : '') + '">' +
        '<div class="ap-row" data-row="' + esc(r.id) + '" role="button" tabindex="0" aria-expanded="' + open + '">' +
        '<span class="ap-rname">' + esc(r.name) + '</span>' +
        '<span class="ap-rscore ' + esc((r.pulse && r.pulse.band) || 'none') + '">' + (score == null ? 'NO SIGNAL' : 'INSTABILITY ' + score) + '</span>' +
        (open
          ? switchHtml(eff(r.id).delivery, 'ap-row-switch')
          : '<span class="ap-rsum">' + esc(summaryFor(r)) + '</span><span class="ap-chev">›</span>') +
        '</div>' +
        (open ? drawerHtml(r) : '') +
        '</div>';
    }
    h += '</div>';
    h += '<div class="ap-foot">ONE ROW OPEN AT A TIME — EVERYTHING ELSE READS IN ONE LINE. ' + state.regions.length + ' REGIONS + YOUR OWN, SAME LIST.</div>';
    panel.innerHTML = h;
    wire(panel);
  }
  function wire(panel) {
    $('ap-close').onclick = () => setOpen(false);
    for (const b of panel.querySelectorAll('[data-aptab]')) b.onclick = () => {
      state.tab = b.dataset.aptab;
      if (state.tab !== 'delivery' && window.CIAlertRules) window.CIAlertRules.refresh().catch(() => {});
      render();
    };
    const gStart = $('ap-g-start'), gEnd = $('ap-g-end');
    if (gStart) gStart.onchange = () => postPrefs('global', null, { quietStart: gStart.value });
    if (gEnd) gEnd.onchange = () => postPrefs('global', null, { quietEnd: gEnd.value });
    const gSwitch = panel.querySelector('.ap-g-switch');
    if (gSwitch) gSwitch.onclick = ev => { ev.stopPropagation(); postPrefs('global', null, { quietEnabled: !globalPrefs().quietEnabled }); };
    const pauseBtn = $('ap-pause'), resumeBtn = $('ap-resume');
    if (pauseBtn) pauseBtn.onclick = () => postPrefs('global', null, { pausedUntil: Date.now() + 24 * 3600e3 });
    if (resumeBtn) resumeBtn.onclick = () => postPrefs('global', null, { pausedUntil: null });
    for (const row of panel.querySelectorAll('[data-row]')) {
      const toggle = () => {
        state.openId = state.openId === row.dataset.row ? null : row.dataset.row;
        render();
      };
      row.onclick = ev => {
        if (ev.target.closest('.ap-switch')) return; // the row's own delivery switch handles itself
        toggle();
      };
      row.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } };
    }
    const item = panel.querySelector('.ap-item.open');
    if (!item) return;
    const id = state.openId;
    const rowSwitch = item.querySelector('.ap-row-switch');
    if (rowSwitch) rowSwitch.onclick = ev => { ev.stopPropagation(); postPrefs('region', id, { delivery: !eff(id).delivery }); };
    const drawer = item.querySelector('.ap-drawer');
    if (!drawer) return;
    const acSwitch = drawer.querySelector('.ap-switch.sm');
    if (acSwitch) acSwitch.onclick = () => postPrefs('region', id, { alertClass: !eff(id).alertClass });
    const thr = drawer.querySelector('[data-thr]'), thrv = drawer.querySelector('[data-thrv]');
    if (thr) {
      thr.oninput = () => { if (thrv) thrv.textContent = thr.value + ' / 100'; };
      thr.onchange = () => postPrefs('region', id, { threshold: Number(thr.value) });
    }
    for (const b of drawer.querySelectorAll('[data-qm]')) b.onclick = () => postPrefs('region', id, { quietMode: b.dataset.qm });
    const qs = drawer.querySelector('[data-qstart]'), qe = drawer.querySelector('[data-qend]');
    if (qs) qs.onchange = () => postPrefs('region', id, { quietStart: qs.value });
    if (qe) qe.onchange = () => postPrefs('region', id, { quietEnd: qe.value });
    for (const b of drawer.querySelectorAll('[data-mute]')) b.onclick = () => {
      const m = b.dataset.mute;
      const patch = m === 'off' ? { muteUntil: null } : m === 'forever' ? { muteUntil: 'forever' } : { muteUntil: Date.now() + (m === '7d' ? 7 : 1) * 24 * 3600e3 };
      postPrefs('region', id, patch);
    };
    const subBtn = drawer.querySelector('[data-sub]');
    if (subBtn) subBtn.onclick = () => {
      const input = drawer.querySelector('[data-hookurl]');
      const url = input && input.value.trim();
      if (!url) { state.notice = 'Paste the webhook URL your alerts should be delivered to.'; render(); return; }
      subscribe(id, url);
    };
    const unsubBtn = drawer.querySelector('[data-unsub]');
    if (unsubBtn) unsubBtn.onclick = () => { const s = subFor(id); if (s) unsubscribe(id, s.id); };
  }

  /* ---------------- open / close ---------------- */
  function placePanel() {
    const panel = $('alerts-panel'); if (!panel) return;
    const legend = $('map-legend');
    let bottom = 52;
    if (legend) { const r = legend.getBoundingClientRect(); if (r.height) bottom = Math.round(window.innerHeight - r.top) + 12; }
    panel.style.bottom = bottom + 'px';
  }
  async function setOpen(on) {
    state.open = !!on;
    const panel = $('alerts-panel'), btn = $('alerts-btn');
    if (panel) panel.hidden = !state.open;
    if (btn) btn.classList.toggle('on', state.open);
    if (state.open) {
      if (window.CILeftSlot) window.CILeftSlot.claim('alerts'); // left slot: one panel at a time
      placePanel();
      render();
      try { await loadAll(); } catch (e) { state.notice = e.message; }
      render();
    }
  }
  function boot() {
    const btn = $('alerts-btn'); if (!btn) return;
    btn.onclick = () => setOpen(!state.open);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.open) setOpen(false); });
    window.addEventListener('resize', placePanel);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CIAlertsPanel = { setOpen, state };
})();
