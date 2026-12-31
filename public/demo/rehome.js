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
          }
          if (PAGE === 'board' && window.CIAlertsPanel) window.CIAlertsPanel.setOpen(true);
          var ap = $('alerts-panel'); if (ap) ap.hidden = false;
          renderPanel(wanted);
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
            head(slot.tools, 'rh-subhead', 'MAP WORK');
            doorBtn(slot.tools, 'MEASURE DISTANCE', function () { if (window.BoardMeasure) window.BoardMeasure.toggle(); });
            doorBtn(slot.tools, 'FIELD PLANNER', function () { if (window.FieldPlan) window.FieldPlan.open(); });
            /* Pins & Markup doors live HERE now (WIRING-MAP §7: the
               layers-panel tail doors retired to TOOLS Map Work —
               gate-prod fix lane 2026-12-31). Real module APIs, not a
               bounce back into LAYERS. */
            doorBtn(slot.tools, 'MARKUP — DRAW ON THE MAP', function () { if (window.BoardMarkup) window.BoardMarkup.toggle(); });
            doorBtn(slot.tools, 'DROP A PIN', function () { if (window.BoardPins) window.BoardPins.setPinMode(true); });
            doorBtn(slot.tools, 'YOUR PIN LISTS', function () { if (window.BoardPins) window.BoardPins.setPanel(true); });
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
        if (PAGE === 'home') { move($('data-col'), slot.brief); R.open('brief'); }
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
