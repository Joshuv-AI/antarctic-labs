/* UI-1 CHROME (2026-12-31, board redesign) — CIRail: the rail API every
   other lane wires against, the Mo5 Esc stack, the boot failsafe, and the
   shell wiring for the status strip / view cluster / system menu.
 *
 * CONTRACT (WIRING-MAP §0, SHIP-PLAN §4 UI-1):
 *   CIRail.registerPanel(category, {open, close})
 *     - category: layers|feed|media|alerts|tools|team
 *       (REGIONS folded into FEED 2027-01-01, lane F1 — regions live at
 *       the top of the Feed panel now; there is no regions category.
 *       BRIEF folded into FEED 2027-01-02, lane MERGE-BRIEF-FEED —
 *       Brief's content is the spine of the merged FEED tab; there is
 *       no brief category. 'brief' survives as an ALIAS: open/toggle/
 *       registerPanel/setBadge/slot with 'brief' resolve to 'feed',
 *       and open('brief') additionally fires 'ci:open-brief-section'
 *       so saved layouts and old deep links land on the Brief section
 *       inside FEED instead of a dead category.)
 *     - open(slotEl) is called when the category opens; slotEl is the
 *       category's body slot inside the wide panel shell (#ci-slot-<cat>).
 *     - close() is called when it closes (another category, toggle, Esc).
 *     - Without a registration the category opens the shell with its stub
 *       slot — UI-2 replaces stubs by registering.
 *   CIRail.open(category) / CIRail.closeAll() / CIRail.toggle(category)
 *   CIRail.setBadge(category, nOrNull) — counts only (D4); null hides.
 *   CIRail.slot(category) — the body slot element for a category.
 *   CIRail.esc.push(name, fn) / .pop() / .clear(name) — the Mo5 stack:
 *     one Escape keystroke pops the topmost registered closer; repeated
 *     Esc returns to the bare map. Panels that are not rail categories
 *     (legacy panels, menus, cards) register here as they are re-wired.
 *   Events: 'ci:category' {category, open} · 'ci:system-action' {action}
 *     · 'ci:view-style' {style} · 'ci:night-mode' {mode}
 *
 * One panel at a time: opening a category closes the current one first,
 * through its registered close(). Panels dock at the left beside the
 * rail (the existing left-slot position, generalised).
 */
(function () {
  'use strict';

  var CATEGORIES = ['layers', 'feed', 'media', 'alerts', 'tools', 'team'];
  var TITLES = {
    layers: 'LAYERS', feed: 'FEED', media: 'MEDIA',
    alerts: 'ALERTS', tools: 'TOOLS', team: 'TEAM',
  };
  /* BRIEF→FEED alias (lane MERGE-BRIEF-FEED): any caller still naming
     the retired category lands on the merged tab. */
  function norm(cat) { return cat === 'brief' ? 'feed' : cat; }

  /* ---------------- Mo5 Esc stack ---------------- */
  var escStack = [];
  function escPush(name, fn) {
    escClear(name);
    escStack.push({ name: name, fn: fn });
  }
  function escClear(name) {
    escStack = escStack.filter(function (e) { return e.name !== name; });
  }
  function escPop() {
    var e = escStack.pop();
    if (!e) return false;
    try { e.fn(); } catch (err) { /* a closer must never break Esc */ }
    return true;
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' || ev.keyCode === 27) {
      if (escPop()) ev.preventDefault();
    }
  });

  /* ---------------- panel registry ---------------- */
  var handlers = {};   // cat -> {open, close}
  var active = null;   // currently open category or null

  var panel = document.getElementById('ci-panel');
  var titleEl = document.getElementById('ci-panel-title');

  function slot(cat) { return document.getElementById('ci-slot-' + norm(cat)); }
  function bodyEl(cat) { return document.querySelector('.ci-panel-body[data-body="' + cat + '"]'); }

  function showBody(cat) {
    CATEGORIES.forEach(function (c) {
      var b = bodyEl(c);
      if (b) b.hidden = c !== cat;
    });
    if (titleEl) titleEl.textContent = TITLES[cat] || cat.toUpperCase();
  }

  function markRail(cat, on) {
    var btn = document.querySelector('.cir-cat[data-cat="' + cat + '"]');
    if (btn) {
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function open(cat) {
    var wantBrief = cat === 'brief';
    cat = norm(cat);
    if (CATEGORIES.indexOf(cat) === -1) return;
    if (active === cat) {
      if (wantBrief) document.dispatchEvent(new CustomEvent('ci:open-brief-section'));
      return;
    }
    if (active) closeCategory(active, true);
    active = cat;
    showBody(cat);
    if (panel) { panel.hidden = false; void panel.offsetWidth; panel.classList.add('open'); }
    markRail(cat, true);
    var h = handlers[cat];
    if (h && typeof h.open === 'function') {
      try { h.open(slot(cat)); } catch (e) { /* handler errors stay the handler's */ }
    }
    escPush('ci-panel', function () { closeAll(); });
    document.dispatchEvent(new CustomEvent('ci:category', { detail: { category: cat, open: true } }));
    if (wantBrief) document.dispatchEvent(new CustomEvent('ci:open-brief-section'));
  }

  function closeCategory(cat, silent) {
    var h = handlers[cat];
    if (h && typeof h.close === 'function') {
      try { h.close(); } catch (e) { /* idempotent closers only */ }
    }
    markRail(cat, false);
    if (active === cat) active = null;
    if (!silent) {
      document.dispatchEvent(new CustomEvent('ci:category', { detail: { category: cat, open: false } }));
    }
  }

  function closeAll() {
    if (active) closeCategory(active);
    if (panel) { panel.classList.remove('open'); panel.hidden = true; }
    escClear('ci-panel');
  }

  function toggle(cat) {
    cat = norm(cat);
    if (active === cat) closeAll();
    else open(cat);
  }

  function registerPanel(cat, h) {
    cat = norm(cat);
    if (CATEGORIES.indexOf(cat) === -1 || !h) return;
    handlers[cat] = h;
  }

  function setBadge(cat, n) {
    var btn = document.querySelector('.cir-cat[data-cat="' + norm(cat) + '"]');
    if (!btn) return;
    var badge = btn.querySelector('.cir-badge');
    if (!badge) return;
    if (n === null || n === undefined || n === '' ) { badge.hidden = true; badge.textContent = ''; return; }
    var v = Number(n);
    badge.textContent = isFinite(v) ? (v > 99 ? '99+' : String(v)) : String(n);
    badge.hidden = false;
  }

  window.CIRail = {
    registerPanel: registerPanel,
    open: open,
    closeAll: closeAll,
    toggle: toggle,
    setBadge: setBadge,
    slot: slot,
    active: function () { return active; },
    categories: CATEGORIES.slice(),
    esc: { push: escPush, pop: escPop, clear: escClear, depth: function () { return escStack.length; } },
  };

  /* ---------------- rail buttons ---------------- */
  CATEGORIES.forEach(function (cat) {
    var btn = document.querySelector('.cir-cat[data-cat="' + cat + '"]');
    if (btn) btn.addEventListener('click', function () { toggle(cat); });
  });
  var closeBtn = document.getElementById('ci-panel-close');
  if (closeBtn) closeBtn.addEventListener('click', closeAll);

  /* search head — opens the existing command bar (⌘K palette) */
  var searchBtn = document.getElementById('cir-search');
  if (searchBtn) searchBtn.addEventListener('click', function () {
    if (window.CI_COMMAND_BAR && typeof window.CI_COMMAND_BAR.open === 'function') {
      window.CI_COMMAND_BAR.open();
    } else {
      document.dispatchEvent(new CustomEvent('ci:system-action', { detail: { action: 'search' } }));
    }
  });

  /* ---------------- system menu ---------------- */
  var sysBtn = document.getElementById('cir-system');
  var sysMenu = document.getElementById('ci-sysmenu');
  function sysOpen(on) {
    if (!sysMenu) return;
    var show = typeof on === 'boolean' ? on : !sysMenu.classList.contains('open');
    sysMenu.classList.toggle('open', show);
    sysMenu.hidden = !show;
    if (sysBtn) sysBtn.classList.toggle('active', show);
    if (show) escPush('ci-sysmenu', function () { sysOpen(false); });
    else escClear('ci-sysmenu');
  }
  if (sysBtn) sysBtn.addEventListener('click', function () { sysOpen(); });
  if (sysMenu) {
    sysMenu.querySelectorAll('[data-sys-action]').forEach(function (el) {
      el.addEventListener('click', function () {
        var action = el.getAttribute('data-sys-action');
        sysOpen(false);
        document.dispatchEvent(new CustomEvent('ci:system-action', { detail: { action: action } }));
        /* Doors that already have a working target tonight: */
        if (action === 'hood') { location.href = 'hood.html'; }
        if (action === 'sources') { location.href = 'hood.html'; } /* fix pass I1: Sources & Data IS the sources surface (hood.html, 'Sources & Health') — it was an unwired event on the board (finding 12/14) */
        if (action === 'pro' && window.CILicense && typeof window.CILicense.open === 'function') window.CILicense.open();
        if (action === 'layouts') {
          /* layouts.js exposes CILayouts on every surface it loads on
             (home directly; board via rehome.js's vault button + lazy
             load). Prefer the direct API; the button click is the
             fallback for a surface where the module is still loading. */
          if (window.CILayouts && typeof window.CILayouts.toggle === 'function') window.CILayouts.toggle();
          else {
            var lb = document.getElementById('layouts-btn');
            if (lb) lb.click();
          }
        }
        if (action === 'home-setting') {
          /* home-setting.js's open mechanism is CIHome.open() — the old
             [data-home-setting-door] element never existed anywhere. */
          if (window.CIHome && typeof window.CIHome.open === 'function') window.CIHome.open();
          else {
            var hs = document.querySelector('[data-home-setting-door]');
            if (hs) hs.click();
          }
        }
        /* Docs / About (fix lane 1, P-5): these were window.open popups —
           popup blockers (and the demo's sandboxed frame) killed them
           silently, so the doors read as dead. They now navigate the
           same way Sources & Data does (location.href, same tab) to the
           site's merged Docs / About pages — the targets this menu has
           always pointed at. */
        if (action === 'docs') { location.href = 'https://antarctic-labs.com/docs'; }
        if (action === 'about') { location.href = 'https://antarctic-labs.com/about'; }
      });
    });
  }

  /* ---------------- rail foot: Drone Console door ---------------- */
  var droneBtn = document.getElementById('cir-drones');
  if (droneBtn) droneBtn.addEventListener('click', function () {
    if (window.DroneConsole && typeof window.DroneConsole.open === 'function') {
      window.DroneConsole.open();
    } else {
      /* Home surface: the console module ships on the board — UI-2 wires
         the cross-surface door; the event is the contract. */
      document.dispatchEvent(new CustomEvent('ci:system-action', { detail: { action: 'drones' } }));
    }
  });

  /* ---------------- view cluster ---------------- */
  document.querySelectorAll('#ci-view-cluster [data-view-style]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('#ci-view-cluster [data-view-style]').forEach(function (x) {
        x.classList.toggle('active', x === b);
      });
      document.dispatchEvent(new CustomEvent('ci:view-style', { detail: { style: b.getAttribute('data-view-style') } }));
    });
  });
  var styleDoor = document.getElementById('ci-style-door');
  if (styleDoor) styleDoor.addEventListener('click', function () { open('layers'); });

  /* Night-mode switcher (C9's named exception rides in this cluster).
     No pre-existing night-mode surface exists in source to re-home —
     this switcher owns the state (html[data-night-mode] + localStorage)
     and the 'ci:night-mode' event; map-side application is UI-3's. */
  var nightBtns = document.querySelectorAll('#ci-view-cluster [data-night-mode]');
  function setNight(mode, silent) {
    /* RED mode removed (the operator, 2027-01-01): a browser that saved 'red'
       before the removal falls back to DAY instead of re-skinning. */
    if (mode === 'red') mode = 'day';
    document.documentElement.setAttribute('data-night-mode', mode);
    try { localStorage.setItem('ci-night-mode', mode); } catch (e) {}
    nightBtns.forEach(function (x) { x.classList.toggle('active', x.getAttribute('data-night-mode') === mode); });
    if (!silent) document.dispatchEvent(new CustomEvent('ci:night-mode', { detail: { mode: mode } }));
  }
  nightBtns.forEach(function (b) {
    b.addEventListener('click', function () { setNight(b.getAttribute('data-night-mode')); });
  });
  /* N11-A (fix pass I1): the pick puts the night switcher in the TOP BAR,
     not the bottom-left view cluster. Move the wired group node up. */
  (function () {
    var grp = document.querySelector('#ci-view-cluster .ci-vc-group[aria-label="Night mode"]');
    if (!grp) return;
    var bar = document.createElement('div'); bar.id = 'ci-night-top'; bar.setAttribute('aria-label', 'Night mode');
    bar.appendChild(grp);
    document.body.appendChild(bar);
  })();
  var savedNight = 'day';
  try { savedNight = localStorage.getItem('ci-night-mode') || 'day'; } catch (e) {}
  if (nightBtns.length) setNight(savedNight, true);

  /* ---------------- strip: legend toggle + home readout mirror ------- */
  var legendBtn = document.getElementById('ci-legend-toggle');
  if (legendBtn) legendBtn.addEventListener('click', function () {
    document.body.classList.toggle('ci-legend-open');
  });

  /* Home surface: app.js already writes region + coordinates into the
     (now hidden) corner readout — mirror them into the strip's left end
     so the strip is live tonight; UI-2 may rewire the writers directly. */
  var stripRegion = document.getElementById('ci-strip-region');
  var stripCoords = document.getElementById('ci-strip-coords');
  var srcRegion = document.getElementById('top-region');
  var srcCoords = document.getElementById('view-coords');
  if ((srcRegion || srcCoords) && (stripRegion || stripCoords)) {
    setInterval(function () {
      if (srcRegion && stripRegion && srcRegion.textContent) stripRegion.textContent = srcRegion.textContent;
      if (srcCoords && stripCoords && srcCoords.textContent) stripCoords.textContent = srcCoords.textContent;
    }, 1000);
  }

  /* ---------------- boot failsafe ----------------
     The boot plate dismisses on ready (app.js / board.js hide #loading
     when their data lands). It must NEVER stick: after the failsafe
     window the plate dismisses itself regardless (the homepage splash
     stuck bug is the failure this guards). */
  setTimeout(function () {
    var l = document.getElementById('loading');
    if (!l) return;
    var visible = !l.hidden && l.style.display !== 'none' &&
      getComputedStyle(l).display !== 'none';
    if (visible) {
      l.style.display = 'none';
      l.hidden = true;
      l.setAttribute('data-boot-failsafe', 'fired');
    }
  }, 15000);
})();
