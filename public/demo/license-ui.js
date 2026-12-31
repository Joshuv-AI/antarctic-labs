// LICENSE UI (2026-12-30, final-10% lane) — the buyer-facing activation
// surface for src/license.js. The Pro backend shipped with routes
// (/api/license/*, /api/update/*) but NO UI: a buyer who paid had nowhere
// in the app to paste their key. This file is that entry point.
//
// Behavior:
//   - Boots on board.html, terminal.html, index.html. Fetches
//     /api/license/status + /api/update/status. If the surface does not
//     answer (the static demo, an older build), the UI removes itself —
//     no dead chip, no dead button, ever.
//   - TWO KEY KINDS, one field (2026-12-30, activation seam fix): the
//     key a buyer gets from the fulfillment email is an agent token,
//     not an ALP1 license — pasting it here used to die on the license
//     format check. The panel now routes by shape: ALP1.… keys go to
//     /api/license/activate as before; anything else goes to
//     POST /api/pro/redeem, which registers the emailed key in this
//     install's token store with the Pro scopes. Either way the panel
//     renders the resulting tier state: /api/license/status reports
//     both the license and the redeemed key (proToken), and the
//     UI-session tier read (src/regions.js tierForRequest) honors
//     both, so Pro shows active here AND works in the app.
//   - Mounts one chip into the page's top bar (board .top-right,
//     terminal .term-top-right, CI home #topbar). The chip opens a panel:
//       free/none  -> what Pro unlocks, the key field, Activate, and a
//                     Get Pro link; plus the claim-page pointer for a
//                     buyer whose email has not arrived.
//       active     -> plan + status, Deactivate, update state.
//       revoked / stale / invalid -> the plain state, what it means, the
//                     key field, and the support address.
//   - An available update (from /api/update/status) shows in the panel
//     with the download link, and dots the chip.
//   - The key is sent once, to exactly one endpoint (the license
//     activate endpoint for ALP1 keys, the redeem endpoint for emailed
//     keys); it is never stored client-side and never rendered back
//     (the APIs return the kid / token id, never the key).
// Removable: delete this file + pro-surface.css + the three script tags
// + the routes-license removable set in src/server.js.
(function () {
  'use strict';
  var BUY_URL = 'https://antarctic-labs.com/#pricing';
  var CLAIM_URL = 'https://antarctic-labs.com/pro/claim';
  var SUPPORT = 'hello@antarctic-labs.com';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  async function getJson(url) {
    const r = await fetch(url, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('http-' + r.status);
    return r.json();
  }
  async function postJson(url, obj) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(obj || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || ('http-' + r.status)); e.body = j; e.status = r.status; throw e; }
    return j;
  }
  function fmtDay(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch { return '—'; }
  }

  var state = { license: null, redeemed: null, update: null, open: false, msg: null, msgKind: '', loaded: false, pendingOpen: false, surfaceDown: false };
  var chip = null, panel = null, globalWired = false;

  // Shape test, mirroring src/license.js verifyKey: an ALP1 license is
  // 'ALP1.<payload>.<signature>' (whitespace-insensitive — email
  // clients wrap lines). Anything else pasted here is treated as the
  // emailed fulfillment key and routed to the redeem endpoint.
  function isLicenseKey(key) {
    return /^ALP1\./.test(String(key || '').replace(/\s+/g, ''));
  }
  function proActive() {
    var lic = state.license || {};
    return lic.state === 'active' || !!(state.redeemed && state.redeemed.active);
  }

  function chipLabel() {
    var lic = state.license || {};
    if (proActive()) return 'PRO · ACTIVE';
    if (lic.state === 'revoked' || lic.state === 'stale' || lic.state === 'invalid') return 'PRO · CHECK';
    return 'GET PRO';
  }

  function render() {
    if (!panel) return;
    var lic = state.license || {};
    if (state.surfaceDown) {
      if (chip) chip.textContent = 'GET PRO';
      panel.innerHTML = '<button type="button" class="lic-x" id="lic-close" aria-label="Close">✕</button>' +
        '<h3>ANTARCTIC LABS PRO</h3>' +
        '<p class="lic-sub">The license surface did not answer on this build, so Pro state cannot be checked here. The board, the map and the data stay free for everyone.</p>' +
        '<div class="lic-row"><a class="lic-btn ghost" href="' + BUY_URL + '" target="_blank" rel="noopener">GET PRO — $20/MO</a></div>';
      wire();
      return;
    }
    if (!state.loaded) {
      /* Skeleton state (Mo4 pattern, gate-prod fix 2026-12-31): the
         panel + CILicense exist from script load; until the status
         fetches land, the panel says so plainly instead of the sysmenu
         GET PRO action being a no-op for minutes on a loaded box. */
      if (chip) chip.textContent = 'GET PRO';
      panel.innerHTML = '<button type="button" class="lic-x" id="lic-close" aria-label="Close">✕</button>' +
        '<h3>ANTARCTIC LABS PRO</h3>' +
        '<p class="lic-sub">Checking this install\u2019s license\u2026</p>' +
        '<div class="lic-row"><a class="lic-btn ghost" href="' + BUY_URL + '" target="_blank" rel="noopener">GET PRO — $20/MO</a></div>';
      wire();
      return;
    }
    if (chip) {
      chip.textContent = chipLabel();
      chip.classList.toggle('pro', proActive());
      chip.classList.toggle('attn', lic.state === 'revoked' || lic.state === 'invalid');
    }
    var dot = chip ? chip.querySelector('.lic-dot') : null;
    var upd = state.update;
    var hasUpd = !!(upd && upd.updateAvailable);
    if (hasUpd && !dot && chip) { dot = document.createElement('span'); dot.className = 'lic-dot'; chip.appendChild(dot); }
    if (!hasUpd && dot) dot.remove();

    var h = '';
    h += '<button type="button" class="lic-x" id="lic-close" aria-label="Close">✕</button>';
    if (lic.state === 'active') {
      h += '<h3>ANTARCTIC LABS PRO</h3>';
      h += '<p class="lic-sub">Pro is active on this install. Delivered region alerts, the full agent registry, agent write actions and beta update access are unlocked.</p>';
      h += '<p class="lic-meta">Plan <b>' + esc(lic.plan || 'monthly') + '</b> · Key <b>' + esc(lic.kid || '—') + '</b><br>Activated ' + esc(fmtDay(lic.activatedAt)) +
        (lic.lastRevCheckAt ? ' · Last license check ' + esc(fmtDay(lic.lastRevCheckAt)) : '') + '</p>';
      h += '<div class="lic-row"><button type="button" class="lic-btn danger" id="lic-deactivate">REMOVE KEY</button></div>';
    } else if (state.redeemed && state.redeemed.active) {
      var rd = state.redeemed;
      h += '<h3>ANTARCTIC LABS PRO</h3>';
      h += '<p class="lic-sub">Pro is active on this install — unlocked by the key from your Pro email. Delivered region alerts, the full agent registry and agent write actions are unlocked.</p>';
      h += '<p class="lic-meta">Plan <b>Pro</b> · Redeemed key <b>' + esc(rd.id || '—') + '</b>' +
        (rd.since ? '<br>Redeemed ' + esc(fmtDay(rd.since)) : '') +
        '<br>The same key is your agent credential — present it as a Bearer token to the agent API / MCP.</p>';
    } else {
      h += '<h3>ANTARCTIC LABS PRO</h3>';
      if (lic.state === 'revoked') {
        h += '<p class="lic-sub">This key has been revoked — a cancelled or refunded subscription ends Pro when its paid period ends. If that is wrong, contact <b>' + esc(SUPPORT) + '</b>.</p>';
      } else if (lic.state === 'stale') {
        h += '<p class="lic-sub">Pro is paused: this install has not been able to check its license for a while. Reconnect to the internet and it resumes on its own — or paste the key again below.</p>';
      } else if (lic.state === 'invalid') {
        h += '<p class="lic-sub">The stored key is not valid anymore. Paste the current key from your Pro email below.</p>';
      } else {
        h += '<p class="lic-sub">Pro unlocks delivered region alerts, the full 144-action agent registry (free gets 71 read-only), agent write actions — strategy, paper trading, imports, journal — and beta updates. The board, the map and the data stay free for everyone.</p>';
      }
      h += '<label for="lic-key">PRO KEY — FROM YOUR EMAIL</label>';
      h += '<input type="text" id="lic-key" placeholder="Paste the whole key from your Pro email" autocomplete="off" spellcheck="false">';
      h += '<div class="lic-row"><button type="button" class="lic-btn" id="lic-activate">ACTIVATE PRO</button>' +
        '<a class="lic-btn ghost" href="' + BUY_URL + '" target="_blank" rel="noopener">GET PRO — $20/MO</a></div>';
      h += '<p class="lic-meta">Paid but no email yet? Re-issue your key on the <a href="' + CLAIM_URL + '" target="_blank" rel="noopener" style="color:inherit">claim page</a> with your Stripe receipt details.</p>';
    }
    if (hasUpd) {
      h += '<div class="lic-update">Update available: <b>v' + esc(upd.latest) + '</b>' +
        (upd.notes ? ' — ' + esc(upd.notes) : '') +
        (upd.downloadUrl ? '<br><a href="' + esc(upd.downloadUrl) + '" target="_blank" rel="noopener">Download the update</a>' : '') + '</div>';
    } else if (upd && upd.current) {
      h += '<p class="lic-meta">App version <b>' + esc(upd.current) + '</b> · up to date' +
        (upd.lastCheckAt ? ' (checked ' + esc(fmtDay(upd.lastCheckAt)) + ')' : '') + '</p>';
    }
    if (state.msg) h += '<p class="lic-msg ' + esc(state.msgKind) + '">' + esc(state.msg) + '</p>';
    panel.innerHTML = h;
    wire();
  }

  function wire() {
    var close = panel.querySelector('#lic-close');
    if (close) close.onclick = () => setOpen(false);
    var act = panel.querySelector('#lic-activate');
    if (act) act.onclick = activate;
    var input = panel.querySelector('#lic-key');
    if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') activate(); });
    var deact = panel.querySelector('#lic-deactivate');
    if (deact) deact.onclick = async () => {
      try {
        const out = await postJson('/api/license/deactivate', {});
        state.license = out.license;
        state.msg = 'Key removed. This install is back to the free tier.';
        state.msgKind = '';
      } catch (e) { state.msg = 'Could not remove the key: ' + e.message; state.msgKind = 'err'; }
      render();
    };
  }

  async function activate() {
    var input = panel.querySelector('#lic-key');
    var key = input ? input.value.trim() : '';
    if (!key) { state.msg = 'Paste the whole key from your Pro email first.'; state.msgKind = 'err'; render(); return; }
    if (!isLicenseKey(key)) {
      // The fulfillment email's key: an agent token, not an ALP1
      // license. Redeem it into this install's token store (loopback
      // endpoint, src/routes-pro.js) and render the tier it lands in.
      try {
        const out = await postJson('/api/pro/redeem', { key });
        const rec = (out && out.result && out.result.record) || null;
        if (rec && rec.tier === 'pro') {
          state.redeemed = { active: true, tier: rec.tier, id: rec.id, since: rec.createdAt };
          state.msg = out.result.already
            ? 'That key is already redeemed on this install — Pro is active.'
            : 'Pro is active on this install. Welcome aboard.';
          state.msgKind = 'ok';
        } else {
          state.msg = 'That key was accepted but did not unlock Pro. Contact ' + SUPPORT + ' and we will sort it out.';
          state.msgKind = 'err';
        }
      } catch (e) {
        const em = (e.body && e.body.error && e.body.error.message) || (e.body && e.body.message) || e.message;
        state.msg = em || 'That key was not accepted. Check for typos — the whole key, exactly as it arrived.';
        state.msgKind = 'err';
      }
      render();
      return;
    }
    try {
      const out = await postJson('/api/license/activate', { key });
      state.license = out.license;
      state.msg = 'Pro is active on this install. Welcome aboard.';
      state.msgKind = 'ok';
    } catch (e) {
      if (e.status === 429) { state.msg = 'Too many attempts — wait a few minutes and try again.'; }
      else { state.msg = (e.body && e.body.message) || 'That key was not accepted. Check for typos — the whole key, exactly as it arrived.'; }
      state.msgKind = 'err';
    }
    render();
  }

  function wireGlobal() {
    if (globalWired) return;
    globalWired = true;
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.open) setOpen(false); });
    document.addEventListener('click', e => {
      if (!state.open || !panel) return;
      if (panel.contains(e.target) || (chip && chip.contains(e.target))) return;
      /* The sysmenu GET PRO item is this panel's main door, and its
         click BUBBLES to this listener in the same dispatch that
         rail.js's item handler used to open the panel — without this
         exemption the panel opens and closes inside one event, which
         is exactly the "GET PRO is a no-op" failure (fix2, measured:
         menu opened, item clicked, panel hidden again at readback).
         A click inside the system menu is never an outside click. */
      if (e.target && e.target.closest && e.target.closest('#ci-sysmenu')) return;
      setOpen(false);
    });
  }
  /* The panel needs only document.body — it can exist (and open) even
     when the chip's mount point (.top-right etc.) is not in the DOM
     yet. That split is the fix2 early-boot fix: CILicense.open() must
     never wait on the chip. */
  function ensurePanel() {
    if (panel) return panel;
    if (!document.body) return null;
    panel = document.createElement('section');
    panel.className = 'lic-panel';
    panel.id = 'lic-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Antarctic Labs Pro');
    document.body.appendChild(panel);
    wireGlobal();
    render();
    return panel;
  }
  function setOpen(on) {
    state.open = !!on;
    if (state.open) state.pendingOpen = false;
    if (state.open && !ensurePanel()) { state.pendingOpen = true; return; }
    if (panel) panel.hidden = !state.open;
    if (state.open) render();
  }
  /* fix2 (2026-12-31): CILicense is registered FIRST, unconditionally,
     the moment this script executes — not inside mountSkeleton, whose
     mount-point query can legitimately fail during early boot. open()
     queues through pendingOpen when the DOM is not ready and flushes
     the moment the panel mounts, so the rail.js 'pro' action is never
     a no-op on any page where this file has run. (What this cannot
     fix from inside this file: board.html loads ~37 scripts before
     license-ui.js — measured responseEnd 1,136 ms after navigation in
     the fix2 session — so a probe earlier than that still finds
     undefined. That window is board.html's script order; it closes
     before rail.js, which wires the first clickable GET PRO, loads.) */
  window.CILicense = { status: () => state.license, redeemed: () => state.redeemed, open: () => setOpen(true), close: () => setOpen(false) };

  /* Mo4 pattern (gate-prod fix, 2026-12-31): chip + panel skeleton +
     window.CILicense are registered IMMEDIATELY at script load — the
     rail.js 'pro' action must never be a no-op on a booted page. The
     async status fetches only fill the skeleton in; if the surface
     does not answer at all (static demo / older build), the skeleton
     removes itself then, exactly as the old gated boot stayed
     invisible — no dead chip, no dead button, ever. */
  var mounted = false;
  function mountSkeleton() {
    ensurePanel();
    if (state.pendingOpen && panel) setOpen(true);
    if (mounted) return;
    var mount = document.querySelector('.top-right') ||
      document.querySelector('.term-top-right') ||
      document.querySelector('#topbar');
    if (!mount) return;
    mounted = true;

    chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'lic-chip';
    chip.id = 'lic-chip';
    chip.setAttribute('aria-haspopup', 'dialog');
    chip.onclick = () => setOpen(!state.open);
    mount.appendChild(chip);
    render();
  }
  function unmount() {
    /* Never delete the API under an in-flight or completed user click:
       if the panel is open (or an open is queued), keep CILicense and
       show the honest down state instead. The silent self-removal is
       only for surfaces the user never touched. */
    if (state.open || state.pendingOpen) {
      state.surfaceDown = true;
      if (panel) { panel.hidden = false; state.open = true; }
      render();
      return;
    }
    if (chip) chip.remove();
    if (panel) panel.remove();
    chip = null; panel = null;
    if (window.CILicense) delete window.CILicense;
  }

  async function boot() {
    mountSkeleton();
    var lic, upd;
    try {
      lic = await getJson('/api/license/status');
      upd = await getJson('/api/update/status').catch(() => null);
    } catch (e) {
      unmount(); // no license surface on this build (demo / older) — stay invisible
      return;
    }
    if (!lic || !lic.license) { unmount(); return; }
    state.license = lic.license;
    state.redeemed = (lic.proToken && lic.proToken.active) ? lic.proToken : null;
    state.update = upd ? upd.update : null;
    state.loaded = true;
    render();
  }

  mountSkeleton();
  /* Mount-point retry: if the chip's mount node is not in the DOM yet
     at parse time, keep trying briefly — the panel already works via
     ensurePanel, this only chases the chip. */
  if (!mounted) {
    var mountTries = 0;
    var mountIv = setInterval(() => { mountSkeleton(); if (mounted || ++mountTries > 20) clearInterval(mountIv); }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
