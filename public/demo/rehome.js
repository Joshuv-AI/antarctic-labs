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

  /* ---------- analytic panel sections (BRIEF / MEDIA / ALERTS, and
     REGIONAL NEWS inside FEED since the F1 merge)
     panels.js + panels-loader.js ship on home; on board they are loaded
     on first use and CIPanelTile renders each panel into its new home.
     The TODAY stack's ORDER is split per WIRING-MAP: 7 analytic panels
     → BRIEF · regions → FEED (REGIONAL NEWS) · livenews → MEDIA ·
     wanted → ALERTS. */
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

    /* ================= FEED (REGIONS folded in — lane F1, 2027-01-01) ==
       the operator's call: REGIONS and FEED are one tab now, called FEED. The
       regions strip (built here, content owned by regions.js) pins to
       the top of the panel; selecting a region re-anchors the stream
       and raises the slim region header under the strip; the region
       view (picker + picture + at-risk + watchlist) is a section inside
       the panel; REGIONAL NEWS keeps its own section. Nothing the old
       REGIONS tab could do is lost — it is all re-homed below. */
    var feedNews = null;
    function updateRegionHead() {
      var headEl = $('ci-feed-region-head'); if (!headEl) return;
      var st = window.CIRegions && window.CIRegions.state;
      var page = st && st.page;
      if (!page || !page.region) { headEl.hidden = true; return; }
      var p = page.pulse || {};
      var chip = headEl.querySelector('.cff-rh-chip');
      chip.className = 'cff-rh-chip rp-chip ' + (p.band || 'none');
      chip.textContent = p.score == null ? '—' : String(p.score);
      headEl.querySelector('.cff-rh-name').textContent = page.region.name;
      headEl.querySelector('.cff-rh-signal').textContent = p.topSignal ? p.topSignal.title : '';
      headEl.hidden = false;
    }
    document.addEventListener('ci:region', updateRegionHead);
    (function () {
      var built = false;
      R.registerPanel('feed', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'home') {
              move($('time-chips'), slot.feed);   // time chips scope the feed — its head (§2)
              var vt = document.querySelector('.view-tabs');   // board jump = the home region selector; rides pinned under the chips
              if (vt) move(vt, slot.feed);
            }
            if (PAGE === 'board') {
              /* the strip + the slim region header — pinned heads of the
                 merged panel (SEC_DEFS.feed pin keeps them above the
                 section tabs). regions.js fills the strip and raises
                 the header via the 'ci:region' event. */
              var strip = document.createElement('div');
              strip.id = 'ci-feed-regions'; strip.className = 'cff-strip';
              strip.setAttribute('aria-label', 'Regions');
              slot.feed.appendChild(strip);
              var rhead = document.createElement('div');
              rhead.id = 'ci-feed-region-head'; rhead.className = 'cff-rhead'; rhead.hidden = true;
              rhead.innerHTML =
                '<span class="cff-rh-chip rp-chip none">—</span>' +
                '<span class="cff-rh-name"></span>' +
                '<span class="cff-rh-signal"></span>' +
                '<span class="cff-alert-mount" data-alert-mount="region"></span>' +
                '<button type="button" class="cff-rh-btn" data-rh-detail="1">REGION DETAIL →</button>' +
                '<button type="button" class="cff-rh-btn" data-rh-debrief="1">DEBRIEF THIS WATCH →</button>' +
                '<button type="button" class="cff-rh-btn" data-rh-clear="1">✕ ALL</button>';
              /* A1 ALERTS HOOK: [data-alert-mount="region"] above is the
                 clean mount point for lane A1's "Alert on this region"
                 control — it belongs in this header, beside the region
                 name. F1 leaves the mount empty on purpose. */
              rhead.querySelector('[data-rh-detail]').addEventListener('click', function () {
                if (window.CIFeedRegions) window.CIFeedRegions.showRegionView();
              });
              /* DEBRIEF, IN CONTEXT (lane MERGE-BRIEF-FEED, MG-8): the
                 watch debrief lives HERE now — in the slim header of the
                 region you are actually looking at — not as a stray
                 button at the foot of the whole Feed. You finish
                 watching a region, you debrief that watch. */
              rhead.querySelector('[data-rh-debrief]').addEventListener('click', function () {
                if (window.CIDebriefC) window.CIDebriefC.open();
              });
              rhead.querySelector('[data-rh-clear]').addEventListener('click', function () {
                if (window.CIRegions) window.CIRegions.exit();
              });
              slot.feed.appendChild(rhead);
            }
            /* MERGED BRIEF (lane MERGE-BRIEF-FEED, MG-1/MG-2): Brief's
               home inside the one FEED tab. The container is built FIRST
               so it files into the first section; buildMergedBrief()
               fills it with Brief's own surfaces, unchanged in shape,
               under Brief's own sub-tab bar (see below). */
            var lede = document.createElement('div');
            lede.id = 'ci-feed-lede'; lede.className = 'ci-feed-lede';
            lede.textContent = 'START HERE — THE BRIEF FIRST, THEN THE LIVE STREAM, REGIONS AND LOCAL.';
            slot.feed.appendChild(lede);
            var briefBox = document.createElement('div');
            briefBox.id = 'ci-merged-brief'; briefBox.className = 'ci-merged-brief';
            slot.feed.appendChild(briefBox);
            buildMergedBrief(briefBox);
            move($('feed-col'), slot.feed);
            if (PAGE === 'board') {
              move($('region-panel'), slot.feed);        // picker: full list + draw + boards (REGION section)
              move($('region-col'), slot.feed);          // region picture (REGION section)
              move($('risk-col'), slot.feed);            // Region at Risk (§5, now the REGION section)
              move($('ground-watch-col'), slot.feed);    // Watchlist + GROUND Δ (§5, now the REGION section)
              move($('inbound-wrap'), slot.feed);   // inbound strip is summoned with the feed (§2)
              /* DEBRIEF, IN CONTEXT (MG-8): a second in-context home,
                 inside the REGION section itself — the place screen you
                 are already reading. The stray FEED-foot debrief button
                 is GONE (MG-7); the capability (CIDebriefC) is untouched
                 and also lives in the slim region header above. */
              var dctx = document.createElement('div'); dctx.className = 'ci-debrief-context';
              dctx.innerHTML = '<div class="ci-dctx-line">Finished with this region? Replay everything this watch collected, as a timeline you curate.</div>';
              var dcb = document.createElement('button');
              dcb.type = 'button'; dcb.className = 'rh-door'; dcb.textContent = 'REPLAY THIS WATCH — DEBRIEF';
              dcb.addEventListener('click', function () { if (window.CIDebriefC) window.CIDebriefC.open(); });
              dctx.appendChild(dcb); slot.feed.appendChild(dctx);
            }
            feedNews = panelSection(slot.feed, 'regions', 'REGIONAL NEWS');
          }
          if (PAGE === 'board') {
            var inw = $('inbound-wrap');
            if (inw) {   // visible only while FEED is open, and only when it carries cards
              var cards = $('inbound-cards');
              inw.hidden = !(cards && cards.children.length);
            }
            if (window.CIRegions) {
              window.CIRegions.renderStrip();
              /* the picker is the region view's front door: visible
                 whenever no region is active (the old REGIONS tab opened
                 on it); an active region shows its picture instead. */
              if (!window.CIRegions.feedActive()) window.CIRegions.togglePanel(true, { noClaim: true });
            }
            updateRegionHead();
          }
          renderPanel(feedNews);
          /* Brief panels refresh on every FEED open, exactly as they
             did on every BRIEF open before the merge. */
          if (briefRecs) briefRecs.forEach(renderPanel);
          var bb = $('ci-merged-brief'); if (bb) briefSectionize(bb);
          sectionize('feed', SEC_DEFS.feed);
        },
        close: function () {
          if (PAGE === 'board') {
            var inw = $('inbound-wrap'); if (inw) inw.hidden = true;
            if (window.CIRegions) window.CIRegions.togglePanel(false);
          }
        },
      });
      /* the region view, for doors outside this module (First Run's
         PICK A REGION FIRST, the strip's ALL REGIONS chip, the slim
         header's REGION DETAIL): show the picker inside the panel's
         REGION section. Assumes FEED is the open category. */
      window.CIFeedRegions = {
        showRegionView: function () {
          if (window.CIRegions) window.CIRegions.togglePanel(true, { noClaim: true });
          activateSection('feed', SEC_DEFS.feed, 'region');
        },
      };
    })();

    /* ================= BRIEF — now the spine of FEED =================
       (lane MERGE-BRIEF-FEED, MG-2): there is no brief category any
       more. buildMergedBrief fills the #ci-merged-brief container
       inside the FEED slot with EXACTLY what the BRIEF panel carried —
       same readout pills, same as-of line, same seven analytic panel
       sections in the same order, same hidden #today-panel node for
       its writers — filed under Brief's own sub-tab bar (SEC_DEFS.brief)
       by briefSectionize(), so Brief's interior shape does not change;
       only its address does (FEED → BRIEF). Panel ids, panelSection
       hosts and every id-addressed writer are untouched. */
    var briefRecs = null;
    function buildMergedBrief(box) {
      if (PAGE === 'home') {
        var pills = document.querySelector('.tb-pills');   // DIRECTION / SIGNAL readouts at the Brief head (§3)
        if (pills) { move(pills, box); pills.classList.add('rh-readouts'); }
        move($('today-panel'), box);   // node stays addressable for panels-loader/layouts writers; kept hidden — the stack's content renders as the sections below
        var tp = $('today-panel'); if (tp) tp.hidden = true;
      }
      if (!briefRecs) { briefRecs = BRIEF_PANELS.map(function (p) { return panelSection(box, p[0], p[1]); }); }
      briefRecs.forEach(renderPanel);
      /* Brief as-of (fix lane 1, T-5) — preserved verbatim, now pinned
         at the Brief container's head inside FEED. */
      if (!document.getElementById('ci-brief-asof')) {
        var asof = document.createElement('div');
        asof.id = 'ci-brief-asof'; asof.className = 'ci-brief-asof';
        asof.textContent = 'BRIEF DATA AS OF —';
        box.insertBefore(asof, box.firstChild);
        fetch('/api/panels/risk-overview').then(function (r) { return r.json(); }).then(function (p) {
          var t = p && (p.asOf || (p.body && p.body.asOf));
          var d = t ? new Date(t) : null;
          if (d && !isNaN(d)) asof.textContent = 'BRIEF DATA AS OF ' + d.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).toUpperCase();
        }).catch(function () { /* the per-panel stamps still carry their own as-of */ });
      }
      briefSectionize(box);
    }
    /* Doors that used to open the BRIEF category now land on the Brief
       section inside FEED: CIRail's 'brief' alias fires this event, and
       the system menu's Sources door calls CIMergedBrief.showData(). */
    window.CIMergedBrief = {
      show: function () { activateSection('feed', SEC_DEFS.feed, 'brief'); },
      showData: function () {
        activateSection('feed', SEC_DEFS.feed, 'brief');
        var box = $('ci-merged-brief');
        if (box) briefActivate(box, 'data');
      },
    };
    document.addEventListener('ci:open-brief-section', function () {
      if (window.CIMergedBrief) window.CIMergedBrief.show();
    });

    /* ================= MEDIA ================= */
    (function () {
      var live = null, built = false;
      R.registerPanel('media', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE === 'board') move($('media-col'), slot.media);   // counts + LISTEN-in-view (§4)
            else {
              var listenDoor = doorBtn(slot.media, 'LISTEN — LIVE RADIO', function () { if (window.CIBroadcast) window.CIBroadcast.openListen(); });
              listenDoor.dataset.mediaTab = 'listen';
              var watchDoor = doorBtn(slot.media, 'WATCH — LIVE TV', function () { if (window.CIBroadcast) window.CIBroadcast.openWatch(); });
              watchDoor.dataset.mediaTab = 'livenews';
            }
            live = panelSection(slot.media, 'livenews', 'LIVE NEWS');
            /* MEDIA SPLIT (verdict round, 2027-01-01 — the operator's order):
               the WATCH HERE scroll section leaves the Listen tab and
               moves INTO Live News, BELOW the panel's featured/suggested
               block (the panel host renders first; the wrap is appended
               after it inside the same section, so the order inside the
               tab is: featured/suggested, then WATCH HERE, then the
               rest). Node move only — board.js keeps rendering into
               #bc-board-tv by id. */
            var watchWrap = $('media-watch-wrap');
            if (watchWrap && live && live.wrap) live.wrap.appendChild(watchWrap);
          }
          renderPanel(live);
          sectionize('media', SEC_DEFS.media);
        },
        close: function () {},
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

    /* ================= TOOLS =================
       DIRECT OPEN (finish pass T1, 2027-01-01 — the operator's order):
       clicking TOOLS in the rail opens the full tools workspace
       immediately. The intermediate slot door ("TOOLS WORKSPACE —
       ALL 20 TOOLS") is gone: the rail click toggles the workspace
       itself (open when closed, closed when open), and the rail
       panel shell steps aside the moment the workspace takes over,
       so there is exactly one click and one surface. The workspace
       is tools.js's Big Tile, opened through its public handle
       (window.CITools); the legacy #tools-open-btn keeps working
       for programmatic doors. ground-sim-col is no longer parked
       here — tiles.js adopts it as the GROUND LIKE THIS board tile
       by id, which is its designed home (§7 Map Work). */
    (function () {
      var built = false, steppingAside = false;
      R.registerPanel('tools', {
        open: function () {
          if (!built) {
            built = true;
            if (PAGE !== 'board') {
              head(slot.tools, 'rh-subhead', 'MAP WORK — GLOBE');
              doorBtn(slot.tools, 'MEASURE · MARKUP · PINS — IN LAYERS', function () { R.open('layers'); });
              var note = document.createElement('div'); note.className = 'today-absent';
              note.textContent = 'The 20-tool workspace lives on the daughter board (TOOLS there).';
              slot.tools.appendChild(note);
            }
          }
          if (PAGE === 'board' && window.CITools) {
            if (window.CITools.isOpen()) window.CITools.close();
            else window.CITools.open();
            /* The shell opened only to receive this click; close it
               without letting our own close() undo the workspace. */
            steppingAside = true;
            R.closeAll();
            steppingAside = false;
          }
        },
        close: function () {
          if (steppingAside) return;
          if (PAGE === 'board' && window.CITools && window.CITools.isOpen()) window.CITools.close();
        },
      });
      /* The workspace is not the rail's active category (the shell
         stepped aside), so another category opening would not close
         it through the registry — close it here instead: one
         surface at a time, same as every other category. */
      document.addEventListener('ci:category', function (e) {
        if (PAGE !== 'board' || !window.CITools) return;
        if (e.detail && e.detail.open && e.detail.category !== 'tools' && window.CITools.isOpen()) {
          window.CITools.close();
        }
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
          /* T-7 (verdict round, cross-lane fix, 2027-01-02): the legacy
             standalone mesh panel NO LONGER auto-opens here. TEAM-MESH
             restored the operator's picked Mesh section INSIDE Team (team.js
             mounts it as part of CITeam.mount), and the old auto-open
             duplicated it — two mesh surfaces in one panel. The in-Team
             Mesh section is the one mesh surface now. The standalone
             module's code is untouched; only this auto-open is gone.
             The mesh-open-btn door node is likewise no longer moved
             into the slot — it stays wherever it lives, unmoved, so
             no second door to the duplicate rides inside Team. */
          /* (mesh-open-btn intentionally not moved — see T-7 above) */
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
          /* Brief DATA (fix lane 1, P-12): #data-col exists only on the
             home surface. On the board the DATA group could only ever
             be an empty section behind a permanently hidden tab, so the
             group is not created there at all — no tab is presented for
             a surface this page does not carry. Home is unchanged. */
          if (g.key === 'data' && !document.getElementById('data-col')) return;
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
    /* ---------- nested Brief sections (lane MERGE-BRIEF-FEED) -------
       Brief keeps its OWN tab bar inside the merged container — the
       same sectionize pattern (one section open, scroll inside it),
       scoped to the container instead of a rail slot. SEC_DEFS.brief
       is reused unchanged: same groups, same order, same pin/ignore. */
    function briefSectionize(box) {
      var def = SEC_DEFS.brief;
      var bar = box.querySelector(':scope > .rh-tabs');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'rh-tabs'; bar.setAttribute('role', 'tablist');
        var anchor = null;
        Array.prototype.forEach.call(box.children, function (ch) {
          if (def.pin && def.pin(ch)) anchor = ch;
        });
        if (anchor && anchor.nextSibling) box.insertBefore(bar, anchor.nextSibling);
        else if (anchor) box.appendChild(bar);
        else box.insertBefore(bar, box.firstChild);
        def.groups.forEach(function (g) {
          if (g.key === 'data' && !document.getElementById('data-col')) return;
          var sec = document.createElement('div');
          sec.className = 'rh-sec'; sec.dataset.rhSec = g.key; sec.hidden = true;
          box.appendChild(sec);
          var tb = document.createElement('button');
          tb.type = 'button'; tb.className = 'rh-tab'; tb.dataset.rhSec = g.key;
          tb.setAttribute('role', 'tab'); tb.textContent = g.label;
          tb.addEventListener('click', function () { briefActivate(box, g.key); });
          bar.appendChild(tb);
        });
      }
      Array.prototype.slice.call(box.children).forEach(function (ch) {
        if (ch === bar || ch.classList.contains('rh-sec')) return;
        if (def.pin && def.pin(ch)) return;
        if (def.ignore && def.ignore(ch)) return;
        var g = null;
        for (var i = 0; i < def.groups.length; i++) {
          if (def.groups[i].test(ch)) { g = def.groups[i]; break; }
        }
        if (!g) g = def.groups[def.groups.length - 1];
        var sec = box.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        if (sec && ch.parentNode !== sec) sec.appendChild(ch);
      });
      /* tab visibility mirrors the outer rule: a tab shows only when
         its section carries visible content */
      var visible = [];
      def.groups.forEach(function (g) {
        var sec = box.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        var tb = bar.querySelector('.rh-tab[data-rh-sec="' + g.key + '"]');
        var has = sectionHasContent(sec);
        if (tb) tb.hidden = !has;
        if (has) visible.push(g.key);
      });
      bar.hidden = visible.length < 2;
      var cur = box.dataset.rhActive;
      if (!cur || visible.indexOf(cur) === -1) cur = visible[0];
      if (cur) briefActivate(box, cur);
    }
    function briefActivate(box, key) {
      box.dataset.rhActive = key;
      SEC_DEFS.brief.groups.forEach(function (g) {
        var sec = box.querySelector(':scope > .rh-sec[data-rh-sec="' + g.key + '"]');
        if (sec) sec.hidden = g.key !== key;
      });
      var bar = box.querySelector(':scope > .rh-tabs');
      if (bar) bar.querySelectorAll('.rh-tab').forEach(function (tb) {
        tb.classList.toggle('on', tb.dataset.rhSec === key);
      });
    }
    function byId(id) { return function (el) { return el.id === id; }; }
    function byPanel(id) { return function (el) { return el.dataset && el.dataset.panelId === id; }; }
    function byClass(cls) { return function (el) { return el.classList && el.classList.contains(cls); }; }
    var SEC_DEFS = {
      feed: {
        /* MERGED FEED (lane MERGE-BRIEF-FEED, MG-4): Brief core FIRST —
           the BRIEF section is group #1 and the default landing — then
           Feed's own sections folded in after it: the live STREAM (the
           board's local feed lives inside #feed-col: board.js renders
           the viewport-scoped local items there, falling back to the
           wider stream under its honest label), REGIONAL NEWS, REGION,
           INBOUND. The DEBRIEF group is GONE (MG-7): no rh-foot exists
           in this panel any more; the debrief lives in context (MG-8).
           Pinned heads: home time chips + board jump, board regions
           strip + slim region header (F1), and the merged lede — all
           stay above the tabs. */
        pin: function (el) {
          return el.id === 'time-chips' || el.id === 'ci-feed-regions' || el.id === 'ci-feed-region-head' ||
            el.id === 'ci-feed-lede' ||
            (el.classList && el.classList.contains('view-tabs'));
        },
        groups: [
          { key: 'brief', label: 'BRIEF', test: byId('ci-merged-brief') },
          { key: 'stream', label: 'STREAM', test: byId('feed-col') },
          { key: 'news', label: 'REGIONAL NEWS', test: byPanel('regions') },
          { key: 'region', label: 'REGION', test: function (el) { return el.id === 'region-panel' || el.id === 'region-col' || el.id === 'risk-col' || el.id === 'ground-watch-col' || (el.classList && el.classList.contains('ci-debrief-context')); } },
          { key: 'inbound', label: 'INBOUND', test: byId('inbound-wrap') },
        ],
      },
      brief: {
        pin: function (el) { return (el.classList && el.classList.contains('tb-pills')) || el.id === 'ci-brief-asof'; },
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
        /* MEDIA SPLIT (verdict round, 2027-01-01 — the operator's order):
           Tab 1 = LISTEN only (radio: #media-col now carries only the
           listen wrap; the watch wrap moved into the livenews section).
           Tab 2 = LIVE NEWS (the livenews panel — featured/suggested
           first — with WATCH HERE below it inside the same section). */
        groups: [
          { key: 'listen', label: 'LISTEN', test: function (el) { return el.id === 'media-col' || (el.dataset && el.dataset.mediaTab === 'listen'); } },
          { key: 'livenews', label: 'LIVE NEWS', test: function (el) { return (el.dataset && el.dataset.panelId === 'livenews') || (el.dataset && el.dataset.mediaTab === 'livenews'); } },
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
        if (PAGE === 'home') {
          /* Sources & Data's home column rode in the old BRIEF slot;
             it now rides in the Brief container's DATA section inside
             the merged FEED (the 'brief' alias opens FEED, the event
             lands us on BRIEF, then DATA). */
          R.open('brief');
          var box = $('ci-merged-brief');
          if (box) { move($('data-col'), box); briefSectionize(box); if (window.CIMergedBrief) window.CIMergedBrief.showData(); }
        }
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
