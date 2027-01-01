/* UI-2 REHOME (2026-12-31, board redesign) — every redesign surface moved
 * behind its CIRail door, per board-reorg-build/WIRING-MAP.md.
 *
 * Method: the legacy surfaces keep their own DOM nodes, renderers and
 * state — this module MOVES those nodes into the rail category slots
 * (#ci-slot-<cat>) and registers an open/close pair per category with
 * CIRail. Moving a node preserves every writer that addresses it by id
 * (app.js / revamp.js / regions.js / layouts.js write several of these
 * ids unguarded), so nothing throws on a missing node.
 *
 * The dissolved top bars (#ci-legacy-chrome) are emptied into the slots
 * and a hidden writer-vault (#ci-rehome-vault, display:none) that keeps
 * the remaining door buttons (LAYERS / TODAY / LISTEN / WATCH / DEBRIEF /
 * LAYOUTS / REGIONS / ALERTS / TOOLS …) addressable for programmatic
 * clicks; the wrapper itself is then REMOVED from the DOM.
 * Two nodes are NOT removed, named for the coordinator: #wedge-layer /
 * #wedge-group and #presentation-rail — app.js writes both UNGUARDED
 * (drawWedges L454, renderRailDiff L765) and app.js is outside this
 * lane's ownership beyond the FLYTO-PATCH sites. They stay display:none
 * (rail.css R4) until an app.js owner guards those two writers.
 *
 * Badges (D4 — counts only): FEED = events tracked, ALERTS = active
 * alerts, mirrored from the retired pills' own values on home and from
 * the feed/alert modules' state on board. No other category carries a
 * badge — no other true count exists.
 *
 * TEAM: the Team panel (Option B) is built by team.js (GAP-BUILD closed
 * 2026-12-31) and mounted into the slot by the TEAM registration below;
 * the mesh surfaces that exist ride in the same slot — the mesh panel
 * node, when a node is present — unchanged.
 */
(function () {
  'use strict';

  var path = location.pathname;
  var PAGE = /board\.html$/.test(path) || /\/board$/.test(path) ? 'board'
    : (path === '/' || /index\.html$/.test(path)) ? 'home' : 'other';
  if (PAGE === 'other') return;

  function $(id) { return document.getElementById(id); }
  function move(el, parent) {
    if (el && parent && el.parentNode !== parent) parent.appendChild(el);
    return el;
  }
  function click(el) { if (el) { try { el.click(); } catch (e) {} } }
  function head(slot, cls, text) {
    var d = document.createElement('div');
    d.className = 'rh-head ' + (cls || '');
    d.textContent = text;
    slot.appendChild(d);
    return d;
  }
  function doorBtn(slot, label, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'rh-door'; b.textContent = label;
    b.addEventListener('click', fn);
    slot.appendChild(b);
    return b;
  }

  /* ---------- analytic panel sections (BRIEF / MEDIA / REGIONS / ALERTS)
     panels.js + panels-loader.js ship on home; on board they are loaded
     on first use and CIPanelTile renders each panel into its new home.
     The TODAY stack's ORDER is split per WIRING-MAP: 7 analytic panels
     → BRIEF · regions → REGIONS · livenews → MEDIA · wanted → ALERTS. */
  var panelsLibState = (window.CIPanels && window.CIPanelTile) ? 'ready' : 'idle';
  var panelsWaiters = [];
  function ensurePanelsLib(cb) {
    if (panelsLibState === 'ready') { cb(); return; }
    panelsWaiters.push(cb);
    if (panelsLibState === 'loading') return;
    panelsLibState = 'loading';
    var load = function (src, next) {
      var s = document.createElement('script');
      s.src = src; s.onload = next; s.onerror = next;
      document.body.appendChild(s);
    };
    load('panels.js', function () {
      load('panels-loader.js', function () {
        panelsLibState = (window.CIPanels && window.CIPanelTile) ? 'ready' : 'failed';
        var w = panelsWaiters; panelsWaiters = [];
        w.forEach(function (f) { try { f(); } catch (e) {} });
      });
    });
  }
  var panelHosts = {};   // panelId -> host el (built once, refreshed on open)
  function panelSection(slot, id, title) {
    if (panelHosts[id]) { move(panelHosts[id].wrap, slot); return panelHosts[id]; }
    var wrap = document.createElement('section');
    wrap.className = 'rh-panel-sec';
    wrap.dataset.panelId = id;   // fix pass I2: lets sectionize file this section by panel id
    wrap.innerHTML = '<div class="rh-panel-title"></div><div class="rh-panel-host"></div>';
    wrap.querySelector('.rh-panel-title').textContent = title;
    slot.appendChild(wrap);
    var rec = { wrap: wrap, host: wrap.querySelector('.rh-panel-host'), id: id };
    panelHosts[id] = rec;
    return rec;
  }
  function renderPanel(rec) {
    ensurePanelsLib(function () {
      if (window.CIPanelTile) window.CIPanelTile(rec.host, rec.id);
      else rec.host.innerHTML = '<div class="today-absent">Panel renderer unavailable on this surface.</div>';
    });
  }
  var BRIEF_PANELS = [
    ['risk-overview', 'STRATEGIC RISK OVERVIEW'], ['instability', 'COUNTRY INSTABILITY'],
    ['groups', 'GROUPS REPORTED BY REGION'], ['predictions', 'PREDICTIONS'],
    ['chokepoints', 'SUPPLY CHAIN — CHOKEPOINTS'], ['social', 'SOCIAL SIGNALS'],
    ['energy', 'ENERGY COMPLEX'],
  ];

  function boot() {
    if (!window.CIRail) return false;
    var R = window.CIRail;
    var slot = {};
    R.categories.forEach(function (c) { slot[c] = R.slot(c); });
    /* UI-1 stub notes retire now that real content wires in. */
    document.querySelectorAll('.ci-slot-note').forEach(function (n) { n.remove(); });

    var vault = document.createElement('div');
    vault.id = 'ci-rehome-vault'; vault.hidden = true; vault.setAttribute('aria-hidden', 'true');
    document.body.appendChild(vault);

    /* Sysmenu Layouts on the BOARD (gate-prod fix, 2026-12-31): layouts.js
       ships only on index.html and needs a #layouts-btn node. Following
       the writer-vault pattern: the button node lives in the vault
       (addressable for rail.js's programmatic click), and layouts.js +
       layouts.css load on demand. layouts.js also exposes
       window.CILayouts, which rail.js prefers. */
    if (PAGE === 'board' && !$('layouts-btn')) {
      var lb = document.createElement('button');
      lb.type = 'button'; lb.id = 'layouts-btn'; lb.className = 'layer-btn';
      lb.setAttribute('aria-pressed', 'false'); lb.textContent = 'LAYOUTS';
      vault.appendChild(lb);
      var lxCss = document.createElement('link');
      lxCss.rel = 'stylesheet'; lxCss.href = 'layouts.css';
      document.head.appendChild(lxCss);
      var lx = document.createElement('script');
      lx.src = 'layouts.js';
      document.body.appendChild(lx);
    }

    /* ================= LAYERS ================= */
    (function () {
      var built = false;
      function buildSearch() {
        if (built) return; built = true;
        var search = document.createElement('input');
        search.type = 'search'; search.className = 'rh-search';
        search.placeholder = 'Search layers…'; search.setAttribute('aria-label', 'Search layers');
        search.addEventListener('input', function () {
          var q = search.value.trim().toLowerCase();
          slot.layers.querySelectorAll('.ml-row').forEach(function (row) {
            row.style.display = (!q || row.textContent.toLowerCase().indexOf(q) !== -1) ? '' : 'none';
          });
        });
        slot.layers.appendChild(search);
      }
      function moveBoardCtl() {
        var ctl = document.querySelector('.map-layers');
        if (!ctl) return false;
        buildSearch();
        move(ctl, slot.layers);   // board.js keeps its element reference; presets head it, ADVANCED is its last section
        move($('ground-col'), slot.layers);   // Ground pack panel rides with its layer (§1)
        return true;
      }
      if (PAGE === 'board') {
        /* Gate-prod fix (2026-12-31): the control used to move only on
           first LAYERS open, so the legacy .map-layers sat visible on
           the resting board. Move it at BOOT — the slot body is hidden
           until the panel opens, so the resting board is clean like
           home. board.js creates the control when the map initialises,
           which can land after this boot: watch for it briefly. */
        if (!moveBoardCtl()) {
          var tries = 0;
          var iv = setInterval(function () {
            if (moveBoardCtl() || ++tries > 300) clearInterval(iv);
          }, 200);
        }
      }
      R.registerPanel('layers', {
        open: function () {
          if (PAGE === 'home') {
            var lp = $('layers-panel');
            move(lp, slot.layers);
            if (lp && lp.hidden) click($('layers-btn'));   // app.js open path (search head rides inside)
            if (lp) lp.hidden = false;
          } else {
            moveBoardCtl();   // idempotent — normally already moved at boot
          }
        },
        close: function () {
          if (PAGE === 'home') {
            var lp = $('layers-panel');
            if (lp && !lp.hidden && window.CICloseLayers) window.CICloseLayers();
            else if (lp) lp.hidden = true;
          }
        },
      });
    })();

    /* ================= FEED ================= */
    (function () {
      var built = false;
      R.registerPanel('feed', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'home') move($('time-chips'), slot.feed);   // time chips scope the feed — its head (§2)
            move($('feed-col'), slot.feed);
            if (PAGE === 'board') {
              move($('inbound-wrap'), slot.feed);   // inbound strip is summoned with the feed (§2)
              var foot = document.createElement('div'); foot.className = 'rh-foot';
              var db = document.createElement('button');
              db.type = 'button'; db.className = 'rh-door'; db.textContent = 'REPLAY THIS WATCH — DEBRIEF C';
              db.addEventListener('click', function () { if (window.CIDebriefC) window.CIDebriefC.open(); });
              foot.appendChild(db); slot.feed.appendChild(foot);   // Debrief C at the FEED foot (§2)
            }
          }
          if (PAGE === 'board') {
            var inw = $('inbound-wrap');
            if (inw) {   // visible only while FEED is open, and only when it carries cards
              var cards = $('inbound-cards');
              inw.hidden = !(cards && cards.children.length);
            }
          }
          sectionize('feed', SEC_DEFS.feed);
        },
        close: function () {
          if (PAGE === 'board') { var inw = $('inbound-wrap'); if (inw) inw.hidden = true; }
        },
      });
    })();

    /* ================= BRIEF ================= */
    (function () {
      var recs = null;
      R.registerPanel('brief', {
        open: function () {
          if (PAGE === 'home') {
            var pills = document.querySelector('.tb-pills');   // DIRECTION / SIGNAL readouts at the panel head (§3)
            if (pills) { move(pills, slot.brief); pills.classList.add('rh-readouts'); }
            move($('today-panel'), slot.brief);   // node stays addressable for panels-loader/layouts writers; kept hidden — the stack's content renders as the sections below
            var tp = $('today-panel'); if (tp) tp.hidden = true;
          }
          if (!recs) { recs = BRIEF_PANELS.map(function (p) { return panelSection(slot.brief, p[0], p[1]); }); }
          recs.forEach(renderPanel);
          sectionize('brief', SEC_DEFS.brief);
        },
        close: function () {},
      });
    })();

    /* ================= MEDIA ================= */
    (function () {
      var live = null, built = false;
      R.registerPanel('media', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'board') move($('media-col'), slot.media);   // counts + LISTEN/WATCH-in-view (§4)
            else {
              doorBtn(slot.media, 'LISTEN — LIVE RADIO', function () { if (window.CIBroadcast) window.CIBroadcast.openListen(); });
              doorBtn(slot.media, 'WATCH — LIVE TV', function () { if (window.CIBroadcast) window.CIBroadcast.openWatch(); });
            }
            live = panelSection(slot.media, 'livenews', 'LIVE NEWS');
          }
          renderPanel(live);
          sectionize('media', SEC_DEFS.media);
        },
        close: function () {},
      });
    })();

    /* ================= REGIONS ================= */
    (function () {
      var news = null, built = false;
      R.registerPanel('regions', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'board') {
              move($('region-panel'), slot.regions);
              move($('region-col'), slot.regions);
              move($('risk-col'), slot.regions);          // Region at Risk (§5)
              move($('ground-watch-col'), slot.regions);  // Watchlist + GROUND Δ (§5)
            } else {
              var vt = document.querySelector('.view-tabs');   // board jump = the home regions door
              if (vt) move(vt, slot.regions);
            }
            news = panelSection(slot.regions, 'regions', 'REGIONAL NEWS');
          }
          if (PAGE === 'board' && window.CIRegions) window.CIRegions.togglePanel(true);
          var rp = $('region-panel'); if (rp) rp.hidden = false;
          var rc = $('region-col'); if (rc && rc.innerHTML.trim()) rc.hidden = false;
          renderPanel(news);
          sectionize('regions', SEC_DEFS.regions);
        },
        close: function () {
          if (PAGE === 'board' && window.CIRegions) window.CIRegions.togglePanel(false);
        },
      });
    })();

    /* ================= ALERTS ================= */
    (function () {
      var wanted = null, built = false;
      R.registerPanel('alerts', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'board') move($('alerts-panel'), slot.alerts);
            else {
              var host = document.createElement('div'); host.className = 'rh-alert-list';
              host.innerHTML = '<div class="rh-head">TOP ALERTS</div><div class="rh-alert-rows"><div class="today-absent">Loading…</div></div>';
              slot.alerts.appendChild(host);
              fetch('/api/snapshot').then(function (r) { return r.json(); }).then(function (j) {
                var rows = host.querySelector('.rh-alert-rows');
                var alerts = ((j && j.alerts) || []).slice(0, 12);
                rows.innerHTML = alerts.length ? '' : '<div class="today-absent">No alerts in the current snapshot.</div>';
                alerts.forEach(function (a) {
                  var d = document.createElement('div'); d.className = 'rh-alert-row';
                  d.textContent = (a.title || a.headline || a.name || 'Alert') + '';
                  rows.appendChild(d);
                });
              }).catch(function () {
                var rows = host.querySelector('.rh-alert-rows');
                if (rows) rows.innerHTML = '<div class="today-absent">Alerts unavailable.</div>';
              });
            }
            wanted = panelSection(slot.alerts, 'wanted', 'MOST WANTED');
            /* Finding 29 (fix pass I1): Most Wanted lives BEHIND A CLICK —
               a tab inside ALERTS. Its body stays collapsed (and unrendered)
               until the visitor opens it; scrolling happens inside it. */
            if (wanted && wanted.host) {
              wanted.host.style.display = 'none';
              var wt = document.createElement('button'); wt.type = 'button'; wt.className = 'rh-wanted-tab';
              wt.textContent = 'OPEN ▸'; wt.setAttribute('aria-expanded', 'false');
              wt.addEventListener('click', function () {
                var openNow = wanted.host.style.display !== 'none';
                wanted.host.style.display = openNow ? 'none' : '';
                wanted.host.style.maxHeight = openNow ? '' : '62vh';
                wanted.host.style.overflowY = openNow ? '' : 'auto';
                wt.textContent = openNow ? 'OPEN ▸' : 'CLOSE ▾';
                wt.setAttribute('aria-expanded', String(!openNow));
                if (!openNow) renderPanel(wanted);
              });
              var wtitle = wanted.wrap.querySelector('.rh-panel-title');
              if (wtitle) { wtitle.appendChild(document.createTextNode(' ')); wtitle.appendChild(wt); }
            }
          }
          if (PAGE === 'board' && window.CIAlertsPanel) window.CIAlertsPanel.setOpen(true);
          var ap = $('alerts-panel'); if (ap) ap.hidden = false;
          /* wanted renders on first open of its tab, not on panel open */
        },
        close: function () {
          if (PAGE === 'board' && window.CIAlertsPanel) window.CIAlertsPanel.setOpen(false);
        },
      });
    })();

    /* ================= TOOLS ================= */
    (function () {
      var built = false;
      R.registerPanel('tools', {
        open: function () {
          if (built) return; built = true;
          if (PAGE === 'board') {
            doorBtn(slot.tools, 'TOOLS WORKSPACE — ALL 20 TOOLS', function () { click($('tools-open-btn')); });
            /* MAP WORK DOORS REMOVED (M1, 2026-12-31 — finding 25):
               MEASURE DISTANCE, DROP A PIN, FIELD PLANNER, MARKUP and
               YOUR PIN LISTS used to live here, mixing map work into the
               tools tab. Map work now starts where it belongs — the
               press-and-hold RADIAL DIAL on the map (board-dial.js,
               NOCTVRN pick N8-A): + MARKER and MEASURE fire from the
               dial directly, and markup / field planner / pin lists keep
               their own map surfaces (Layers markup row, the on-map PLAN
               button, the Layers YOUR PINS section). Tools is tools only. */
            move($('ground-sim-col'), slot.tools);   // Ground-Like-This results (§7 Map Work)
          } else {
            head(slot.tools, 'rh-subhead', 'MAP WORK — GLOBE');
            doorBtn(slot.tools, 'MEASURE · MARKUP · PINS — IN LAYERS', function () { R.open('layers'); });
            var note = document.createElement('div'); note.className = 'today-absent';
            note.textContent = 'The 20-tool workspace lives on the daughter board (TOOLS there).';
            slot.tools.appendChild(note);
          }
        },
        close: function () {},
      });
    })();

    /* ================= TEAM ================= */
    (function () {
      R.registerPanel('team', {
        open: function () {
          /* The Team panel (Option B) is built by team.js (GAP-BUILD
             closed 2026-12-31): CITeam.mount builds Session · Members ·
             Talk · Reports · Voice · Geofences into the slot. The mesh
             surfaces still ride along exactly as before — the mesh
             panel exists only when a node is present (presence rule). */
          if (window.CITeam) window.CITeam.mount(slot.team);
          var mp = $('mesh-panel');
          if (mp) { move(mp, slot.team); if (window.MeshPanel) window.MeshPanel.toggle(true); mp.hidden = false; }
          var mb = $('mesh-open-btn'); if (mb) move(mb, slot.team);
        },
        close: function () { if (window.MeshPanel) window.MeshPanel.toggle(false); },
      });
    })();

    /* ================= section navigation (finding 26, fix pass I2) ====
       FEED / BRIEF / MEDIA / REGIONS get the Team treatment (I1): a tab
       bar at the head of the slot, ONE section open at a time, scroll
       inside the open section only — never one endless column. Structure
       only: existing nodes are MOVED into section wrappers, never cloned
       or re-rendered, so every id-addressed writer keeps working.
       Idempotent: called at the end of each panel's open(), it files any
       late-arriving children into their section and hides tabs whose
       section carries nothing visible. */
    function rhGroupTest(g) { return g.test; }
    function sectionize(cat, def) {
      var s = slot[cat];
      if (!s) return;
      var body = s.closest ? s.closest('.ci-panel-body') : null;
      if (body) body.classList.add('rh-host');
      var bar = s.querySelector(':scope > .rh-tabs');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'rh-tabs'; bar.setAttribute('role', 'tablist');
        /* pinned heads (time chips, readout pills) stay above the tabs */
        var anchor = null;
        Array.prototype.forEach.call(s.children, function (ch) {
          if (def.pin && def.pin(ch)) anchor = ch;
        });
        if (anchor && anchor.nextSibling) s.insertBefore(bar, anchor.nextSibling);
        else if (anchor) s.appendChild(bar);
        else s.insertBefore(bar, s.firstChild);
        def.groups.forEach(function (g) {
          var sec = document.createElement('div');
          sec.className = 'rh-sec'; sec.dataset.rhSec = g.key; sec.hidden = true;
          s.appendChild(sec);
          var tb = document.createElement('button');
          tb.type = 'button'; tb.className = 'rh-tab'; tb.dataset.rhSec = g.key;
          tb.setAttribute('role', 'tab'); tb.textContent = g.label;
          tb.addEventListener('click', function () { activateSection(cat, def, g.key); });
          bar.appendChild(tb);
        });
      }
      /* file every loose child into its group (pinned + ignored stay put) */
      Array.prototype.slice.call(s.children).forEach(function (ch) {
        if (ch === bar || ch.classList.contains('rh-sec')) return;
        if (def.pin && def.pin(ch)) return;
        if (def.ignore && def.ignore(ch)) return;
        var g = null;
        for (var i = 0; i < def.groups.length; i++) {
          if (rhGroupTest(def.groups[i])(ch)) { g = def.groups[i]; break; }
        }
        if (!g) g = def.groups[def.groups.length - 1];
        var sec = s.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        if (sec && ch.parentNode !== sec) sec.appendChild(ch);
      });
      refreshSectionTabs(cat, def);
    }
    function sectionHasContent(sec) {
      if (!sec) return false;
      var kids = sec.children;
      for (var i = 0; i < kids.length; i++) { if (!kids[i].hidden) return true; }
      return kids.length > 0 && sec.textContent.trim().length > 0 && !sec.hidden &&
        Array.prototype.some.call(kids, function (k) { return !k.hidden; });
    }
    function refreshSectionTabs(cat, def) {
      var s = slot[cat];
      if (!s) return;
      var bar = s.querySelector(':scope > .rh-tabs');
      if (!bar) return;
      var visible = [];
      def.groups.forEach(function (g) {
        var sec = s.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        var tb = bar.querySelector('.rh-tab[data-rh-sec="' + g.key + '"]');
        var has = sectionHasContent(sec);
        if (tb) tb.hidden = !has;
        if (has) visible.push(g.key);
      });
      bar.hidden = visible.length < 2;   // one section needs no tab bar
      var cur = s.dataset.rhActive;
      if (!cur || visible.indexOf(cur) === -1) cur = visible[0];
      if (cur) activateSection(cat, def, cur);
    }
    function activateSection(cat, def, key) {
      var s = slot[cat];
      if (!s) return;
      s.dataset.rhActive = key;
      def.groups.forEach(function (g) {
        var sec = s.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        if (sec) sec.hidden = g.key !== key;
      });
      var bar = s.querySelector(':scope > .rh-tabs');
      if (bar) bar.querySelectorAll('.rh-tab').forEach(function (tb) {
        tb.classList.toggle('on', tb.dataset.rhSec === key);
      });
    }
    function byId(id) { return function (el) { return el.id === id; }; }
    function byPanel(id) { return function (el) { return el.dataset && el.dataset.panelId === id; }; }
    function byClass(cls) { return function (el) { return el.classList && el.classList.contains(cls); }; }
    var SEC_DEFS = {
      feed: {
        pin: byId('time-chips'),
        groups: [
          { key: 'feed', label: 'FEED', test: byId('feed-col') },
          { key: 'inbound', label: 'INBOUND', test: byId('inbound-wrap') },
          { key: 'debrief', label: 'DEBRIEF', test: byClass('rh-foot') },
        ],
      },
      brief: {
        pin: byClass('tb-pills'),
        ignore: byId('today-panel'),   // kept hidden by design; its content renders as the sections
        groups: [
          { key: 'risk-overview', label: 'RISK', test: byPanel('risk-overview') },
          { key: 'instability', label: 'INSTABILITY', test: byPanel('instability') },
          { key: 'groups', label: 'GROUPS', test: byPanel('groups') },
          { key: 'predictions', label: 'PREDICT', test: byPanel('predictions') },
          { key: 'chokepoints', label: 'CHOKEPOINTS', test: byPanel('chokepoints') },
          { key: 'social', label: 'SOCIAL', test: byPanel('social') },
          { key: 'energy', label: 'ENERGY', test: byPanel('energy') },
          { key: 'data', label: 'DATA', test: byId('data-col') },
        ],
      },
      media: {
        groups: [
          { key: 'watch', label: 'WATCH & LISTEN', test: function (el) { return el.id === 'media-col' || (el.classList && el.classList.contains('rh-door')); } },
          { key: 'livenews', label: 'LIVE NEWS', test: byPanel('livenews') },
        ],
      },
      regions: {
        groups: [
          { key: 'regions', label: 'REGIONS', test: function (el) { return el.id === 'region-panel' || el.id === 'region-col' || (el.classList && el.classList.contains('view-tabs')); } },
          { key: 'risk', label: 'AT RISK', test: byId('risk-col') },
          { key: 'watchlist', label: 'WATCHLIST', test: byId('ground-watch-col') },
          { key: 'news', label: 'NEWS', test: byPanel('regions') },
        ],
      },
    };
    /* the outer bodies scroller locks while a sectioned panel is open —
       the open section owns the scroll (finding 26) */
    document.addEventListener('ci:category', function (ev) {
      var bodies = document.querySelector('.ci-panel-bodies');
      if (!bodies) return;
      var cat = ev && ev.detail && ev.detail.category;
      var on = !!(ev.detail && ev.detail.open && SEC_DEFS[cat]);
      bodies.classList.toggle('rh-lock', on);
      if (on) refreshSectionTabs(cat, SEC_DEFS[cat]);
    });

    /* ================= legacy chrome dissolution =================
       Everything still addressed by unguarded writers keeps its node —
       in a slot (above) or in the hidden vault. The wrapper goes. */
    var legacy = $('ci-legacy-chrome');
    if (legacy) {
      Array.prototype.slice.call(legacy.children).forEach(function (ch) { vault.appendChild(ch); });
      legacy.remove();
    }
    if (PAGE === 'home') {
      var mc = $('market-clock'); if (mc) mc.remove();   // C7: strip OFF the CI home (market-clock.js is existence-guarded); Terminal keeps its own
      var dr = $('debrief-btn'); if (dr) dr.addEventListener('click', function () { /* location debrief keeps its map-context door (§10) */ });
    }

    /* ================= badges (D4) + strip content (C4) ================= */
    var stripAlert = $('ci-strip-alert');
    function numOf(el) {
      if (!el) return null;
      var m = String(el.textContent || '').match(/\d+/);
      return m ? parseInt(m[0], 10) : null;
    }
    function tick() {
      if (PAGE === 'home') {
        var ev = numOf($('events-pill')); if (ev != null) R.setBadge('feed', ev);
        var al = numOf($('alerts-pill')); if (al != null) R.setBadge('alerts', al);
        var dir = $('direction'), sig = $('signal-pill');
        if (stripAlert && al != null) stripAlert.textContent = al > 0 ? (al + ' active alert' + (al === 1 ? '' : 's')) : 'No active alerts';
      } else {
        var fc = numOf($('feed-count')); if (fc != null) R.setBadge('feed', fc);
        var ac = null;
        var abCount = $('ab-count');   // alert-bar queue counter "1 OF N" — N is the true active queue count
        if (abCount) { var mm = String(abCount.textContent || '').match(/OF\s+(\d+)/i); if (mm) ac = parseInt(mm[1], 10); }
        if (ac != null) R.setBadge('alerts', ac);
        var bar = $('alert-bar');   // alert-bar.js's top-alert line → strip centre
        if (stripAlert && bar) {
          var t = bar.querySelector('.ab-headline, .ab-title, [class*=headline]');
          if (t && t.textContent.trim()) stripAlert.textContent = t.textContent.trim();
        }
        var sr = $('ci-strip-region'), sc = $('ci-strip-coords');
        try {
          if (sr && typeof current !== 'undefined' && current && current.board && current.board.name) sr.textContent = String(current.board.name).toUpperCase();
          if (sc && typeof map !== 'undefined' && map && map.getCenter) {
            var c = map.getCenter();
            sc.textContent = c.lat.toFixed(2) + ', ' + c.lng.toFixed(2);
          }
        } catch (e) {}
      }
    }
    tick(); setInterval(tick, 3000);

    /* system menu: Sources & data → the home DATA column's new home */
    document.addEventListener('ci:system-action', function (ev) {
      var a = ev && ev.detail && ev.detail.action;
      if (a === 'sources') {
        if (PAGE === 'home') { move($('data-col'), slot.brief); R.open('brief'); sectionize('brief', SEC_DEFS.brief); }
        else if (window.CIHood) { /* board: hood strip carries source state */ }
      }
    });

    document.body.classList.add('ci-rehomed');
    return true;
  }

  (function wait() {
    if (boot()) return;
    var n = 0;
    var iv = setInterval(function () {
      n++;
      if (boot() || n > 100) clearInterval(iv);
    }, 100);
  })();
})();
