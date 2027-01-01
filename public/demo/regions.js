/* REGIONS (2026-12-29, Lane R — Note 11: boards become regions) — board
 * client for the region system. Mounts on board.html only. Removable:
 * delete this file + regions.css + the board.html mounts + the
 * window.CIRegions hooks in board.js.
 *
 * FEED MERGE (2027-01-01, lane F1): there is no REGIONS rail tab any
 * more — the operator folded REGIONS into FEED. This module is now the region
 * engine INSIDE the Feed panel: it renders the regions strip at the top
 * of the panel (#ci-feed-regions, built by rehome.js), the picker list
 * and the region picture, which live in the panel's REGION section, and
 * it anchors the feed stream while a region is active. Entering/exiting
 * a region dispatches 'ci:region' so the panel chrome (the slim region
 * header under the strip) can follow.
 *
 * What it does:
 *   - REGIONS button -> picker panel: curated regions + theaters with a
 *     LIVE PULSE (instability score chip + top signal) per row, the
 *     operator's custom regions, and the local boards as the
 *     street-level tier (QA boards are never listed).
 *   - ENTER a region: the map flies to it, the right column becomes the
 *     region picture (pulse, countries ranked, top stories, chokepoints,
 *     upcoming, local boards, watchlist), and the local feed re-scopes to
 *     the region (board.js renderLocalFeed/updateBoardFeedChip defer to
 *     window.CIRegions while a region is active).
 *   - Boards stay reachable through the hidden #board-switch select —
 *     this file drives it; board.js's own boot/deep-link flow is
 *     untouched.
 *   - Custom regions: DRAW A REGION delegates to the Draw B radius tool
 *     (public/draw-region.js — the picked default; the drag-rectangle
 *     below remains the fallback when that file is absent): place ->
 *     size -> name & watch -> POST /api/regions/custom. "Use current
 *     view" creates from the visible bounds without drawing.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isQa = b => /^qa-/i.test(b.id || '') || /\(QA/i.test(b.name || '') || /^\s*QA\b/i.test(b.name || '');

  const state = {
    regions: [], boards: [], active: null, page: null, panelOpen: false,
    drawArmed: false, drawStart: null, drawRect: null,
  };

  async function getJson(url, opts) {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error(url + ' -> ' + r.status);
    return r.json();
  }

  /* ---------------- picker panel ---------------- */
  function pulseChip(p) {
    if (!p || p.score == null) return '<span class="rp-chip none">—</span>';
    return '<span class="rp-chip ' + esc(p.band || 'low') + '">' + p.score + '</span>';
  }
  function regionRow(r) {
    const sig = r.pulse && r.pulse.topSignal ? r.pulse.topSignal.title : '';
    return '<button type="button" class="rp-row' + (state.active && state.active.id === r.id ? ' active' : '') + '" data-region="' + esc(r.id) + '">' +
      pulseChip(r.pulse) +
      '<span class="rp-name">' + esc(r.name) + '</span>' +
      '<span class="rp-meta">' + r.members + ' countries</span>' +
      '<span class="rp-signal" title="' + esc(sig) + '">' + esc(sig) + '</span></button>';
  }
  function renderPanel() {
    const panel = $('region-panel'); if (!panel) return;
    const macro = state.regions.filter(r => r.kind === 'region');
    const theaters = state.regions.filter(r => r.kind === 'theater');
    const custom = state.regions.filter(r => r.kind === 'custom');
    let h = '<div class="rp-head"><span class="rp-title">REGIONS</span><button type="button" class="rp-close" id="rp-close">✕</button></div>' +
      /* HonestStates A (R-B, ledger #20): one inline line, not a
         paragraph — the boards tier names itself in its section head
         below (LOCAL BOARDS — STREET LEVEL). */
      '<p class="rp-note">Curated regions — the number is each region\u2019s live instability pulse; entering one re-centers the map, picture and feed on it.</p>';
    h += '<div class="rp-sec">REGIONS</div>' + macro.map(regionRow).join('');
    h += '<div class="rp-sec">THEATERS</div>' + theaters.map(regionRow).join('');
    if (custom.length) h += '<div class="rp-sec">MY REGIONS</div>' + custom.map(regionRow).join('');
    const boards = state.boards.filter(b => !isQa(b));
    if (boards.length) {
      h += '<div class="rp-sec">LOCAL BOARDS — STREET LEVEL</div>' + boards.map(b =>
        '<button type="button" class="rp-row rp-board" data-board="' + esc(b.id) + '"><span class="rp-name">' + esc(b.name) + '</span><span class="rp-meta">' + esc(b.kind || '') + '</span></button>').join('');
    }
    h += '<button type="button" class="rp-draw" id="rp-draw">' + (state.drawArmed ? (window.CIDrawRegion ? 'RADIUS REGION OPEN — CLICK TO CLOSE' : 'DRAG ON THE MAP TO DRAW — CLICK TO CANCEL') : '✎ DRAW A REGION') + '</button>';
    h += '<button type="button" class="rp-draw" id="rp-view" style="margin-top:6px">USE CURRENT VIEW AS A REGION</button>';
    h += '<div id="rp-form-slot"></div><div class="rp-err" id="rp-err"></div>';
    panel.innerHTML = h;
    $('rp-close').onclick = () => togglePanel(false);
    for (const el of panel.querySelectorAll('[data-region]')) el.onclick = () => { enter(el.dataset.region); };
    for (const el of panel.querySelectorAll('[data-board]')) el.onclick = () => { loadBoard(el.dataset.board); togglePanel(false); };
    $('rp-draw').onclick = () => armDraw(!state.drawArmed);
    $('rp-view').onclick = () => {
      const map = window.__boardMap; if (!map) return;
      const b = map.getBounds();
      showNameForm({ w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() });
    };
  }
  function togglePanel(open, opts) {
    state.panelOpen = open == null ? !state.panelOpen : open;
    /* F1: inside the Feed panel the picker no longer claims the left
       slot by default (the rail panel already owns the left side);
       callers that still dock it standalone can pass {claim:true}. */
    if (state.panelOpen && !(opts && opts.noClaim) && window.CILeftSlot) window.CILeftSlot.claim('regions'); // left slot: one panel at a time
    const panel = $('region-panel'), btn = $('region-btn');
    if (panel) panel.hidden = !state.panelOpen;
    if (btn) btn.classList.toggle('on', state.panelOpen);
    if (state.panelOpen) renderPanel();
  }
  async function refreshLists() {
    try {
      const [reg, brd] = await Promise.all([getJson('/api/regions'), getJson('/api/boards')]);
      state.regions = reg.regions || [];
      state.boards = (brd.boards || []).map(b => ({ id: b.id, name: b.name, kind: b.kind }));
    } catch (e) { /* panel renders what it has; absence is honest */ }
    if (state.panelOpen) renderPanel();
    renderStrip();
  }

  /* ---------------- feed strip (F1) ----------------
     The regions strip at the top of the merged Feed panel: one chip per
     region (pulse chip + name), ALL first, and a trailing door to the
     full region view (picker list + draw tools). rehome.js owns the
     host node (#ci-feed-regions); this module owns its content and
     re-renders it on every list refresh / enter / exit, so the pulses
     and the active state never go stale. */
  function renderStrip() {
    const host = $('ci-feed-regions'); if (!host) return;
    const chip = r => '<button type="button" class="cff-chip' + (state.active && state.active.id === r.id ? ' active' : '') + '" data-strip-region="' + esc(r.id) + '" title="' + esc(r.name) + (r.pulse && r.pulse.topSignal ? ' — ' + esc(r.pulse.topSignal.title) : '') + '">' + pulseChip(r.pulse) + '<span class="cff-chip-name">' + esc(r.name) + '</span></button>';
    let h = '<div class="cff-strip-row">' +
      '<button type="button" class="cff-chip cff-all' + (state.active ? '' : ' active') + '" data-strip-all="1">ALL</button>' +
      state.regions.map(chip).join('') +
      '<button type="button" class="cff-chip cff-more" data-strip-more="1">✎ ALL REGIONS · DRAW</button></div>';
    host.innerHTML = h;
    const all = host.querySelector('[data-strip-all]');
    if (all) all.onclick = () => { if (state.active) exit(); };
    for (const el of host.querySelectorAll('[data-strip-region]')) el.onclick = () => enter(el.dataset.stripRegion);
    const more = host.querySelector('[data-strip-more]');
    if (more) more.onclick = () => {
      if (window.CIFeedRegions) window.CIFeedRegions.showRegionView();
      else togglePanel(true);
    };
  }
  function regionEvent() {
    document.dispatchEvent(new CustomEvent('ci:region', { detail: { active: state.active ? state.active.id : null } }));
  }

  /* ---------------- boards (street tier) ---------------- */
  function loadBoard(id) {
    const sel = $('board-switch'); if (!sel) return;
    sel.value = id;
    sel.dispatchEvent(new Event('change'));
  }

  /* ---------------- region picture + feed ---------------- */
  function renderColumn() {
    const col = $('region-col'); if (!col) return;
    const page = state.page;
    if (!page || !page.found) { col.hidden = true; return; }
    const rg = page.region || {};
    const p = page.pulse || {};
    let h = '<div class="rc-head"><div><div class="rc-kind">' + esc((rg.kind || 'region').toUpperCase()) + ' · ' + (rg.members || []).length + ' COUNTRIES</div>' +
      '<div class="rc-name">' + esc(rg.name) + '</div></div><button type="button" class="rc-close" id="rc-close" title="Exit region">✕</button></div>';
    h += '<p class="rc-rule">' + esc(rg.rule) + '</p>';
    h += '<div class="rc-pulse"><span class="rc-score ' + esc(p.band || 'none') + '">' + (p.score == null ? 'no signal' : p.score) + '</span>' +
      '<span class="rc-status">' + esc(p.band ? p.band.toUpperCase() : '') + (p.status ? '<br>worst posture: ' + esc(p.status) : '') + (p.asOf ? '<br>as of ' + esc(String(p.asOf).slice(0, 16).replace('T', ' ')) : '') + '</span></div>';
    /* T6-C CONFLICT (restoration R-F, 2027-01-01): the full section
       lives HERE, on the region picture — three stat blocks, the air-
       alerts chip, the timestamped event list, the pulse note — fed by
       page.conflict (src/regions.js regionConflict over the real fused
       event store). The Regional News panel keeps only a one-line
       pointer to this section. No board layer, no territorial lines. */
    const cf = page.conflict || null;
    h += '<div class="rc-sec rc-conflict-head">CONFLICT' +
      (cf && cf.airAlertsActive ? '<span class="rc-air-chip">' + cf.airAlertsActive + ' AIR ALERT' + (cf.airAlertsActive === 1 ? '' : 'S') + ' ACTIVE</span>' : '') + '</div>';
    if (cf) {
      h += '<div class="rc-conflict-stats">' +
        '<div class="rc-cstat"><span class="rc-cnum red">' + cf.events24h + '</span><span class="rc-clab">EVENTS \u00b7 24 H</span></div>' +
        '<div class="rc-cstat"><span class="rc-cnum orange">' + cf.strikesReported + '</span><span class="rc-clab">STRIKES REPORTED</span></div>' +
        '<div class="rc-cstat"><span class="rc-cnum blue">' + cf.infraDamage + '</span><span class="rc-clab">INFRA DAMAGE</span></div></div>';
      if (cf.events && cf.events.length) {
        h += cf.events.map(e =>
          '<div class="rc-cevent"><span class="rc-ctime">' + esc(e.time ? String(e.time).slice(11, 16) : '') + '</span>' +
          '<span class="rc-ckind">' + esc(e.kind) + '</span><span class="rc-ctitle">' + esc(e.title) + '</span></div>').join('');
      } else {
        h += '<div class="rc-up">No conflict events in the last 24 hours in the current store.</div>';
      }
      if (cf.pulseNote) h += '<div class="rc-sec">PULSE NOTE</div><p class="rc-pulse-note">' + esc(cf.pulseNote) + '</p>';
      h += '<div class="rc-conflict-src">' + esc(cf.source || '') + '<br>' + esc(cf.caveat || '') + '</div>';
    } else {
      h += '<div class="rc-up">Conflict counts are not carried by this region payload.</div>';
    }
    /* F1 dedupe (2027-01-01): the picture no longer repeats TOP SIGNAL
       or TOP STORIES. The top signal rides the slim region header under
       the strip (always visible while the region is active), and the
       region's stories ARE the feed stream — entering the region
       re-anchors it (renderFeed below). One home per fact. */
    if (page.countries && page.countries.length) {
      h += '<div class="rc-sec">COUNTRIES RANKED</div>' + page.countries.slice(0, 8).map(c =>
        '<div class="rc-country"><span class="rp-chip ' + esc(c.band || 'low') + '">' + c.score + '</span><span class="rc-cname">' + esc(c.name) + '</span><span class="rc-cstat">' + esc(c.status || '') + '</span></div>').join('');
    }
    if (page.chokepoints && page.chokepoints.length) {
      h += '<div class="rc-sec">CHOKEPOINTS INSIDE</div><div class="rc-chiprow">' + page.chokepoints.map(c => '<span class="rc-chip">' + esc(c.name) + '</span>').join('') + '</div>';
    }
    if (page.upcoming && page.upcoming.length) {
      h += '<div class="rc-sec">UPCOMING</div>' + page.upcoming.slice(0, 4).map(u => '<div class="rc-up">' + esc(u.time ? String(u.time).slice(0, 16).replace('T', ' ') : '') + ' — ' + esc(u.title || '') + '</div>').join('');
    }
    if (page.localBoards && page.localBoards.length) {
      h += '<div class="rc-sec">LOCAL BOARDS — STREET LEVEL</div><div class="rc-chiprow">' + page.localBoards.map(b =>
        '<span class="rc-chip board" data-board="' + esc(b.id) + '">' + esc(b.name) + '</span>').join('') + '</div>';
    }
    if (page.watchlist && page.watchlist.length) {
      h += '<div class="rc-sec">ON YOUR WATCHLIST</div><div class="rc-chiprow">' + page.watchlist.map(w => '<span class="rc-chip">' + esc(w) + '</span>').join('') + '</div>';
    }
    h += '<div class="rc-sec">REGION ALERTS</div><div class="rc-alert-note">' +
      (page.alerts && page.alerts.length ? '<b>' + page.alerts.length + ' active</b> — listed on the region page, visible to everyone. ' : 'None active right now. ') +
      'Delivered alerts (push, off-dashboard) are a <b>Pro</b> feature.</div>';
    h += '<div class="rc-actions"><a href="region.html?r=' + encodeURIComponent(rg.id) + '">REGION PAGE →</a><button type="button" id="rc-exit">EXIT REGION</button></div>';
    col.innerHTML = h;
    col.hidden = false;
    /* The region column owns the right side while a region is open:
       the two right tiles (MEDIA IN VIEW / REGION AT RISK) yield, the
       same way the retired BOARD DATA monolith did (fidelity A6/A7/A8). */
    if (window.CIBoardTiles) window.CIBoardTiles.setRegionMode(true);
    $('rc-close').onclick = exit;
    $('rc-exit').onclick = exit;
    for (const el of col.querySelectorAll('[data-board]')) el.onclick = () => loadBoard(el.dataset.board);
    for (const el of col.querySelectorAll('.rc-story')) el.onclick = () => {
      const lat = parseFloat(el.dataset.lat), lon = parseFloat(el.dataset.lon);
      const map = window.__boardMap;
      if (map && Number.isFinite(lat) && Number.isFinite(lon)) {
        const o = { center: [lon, lat], zoom: Math.max(map.getZoom(), 7), duration: 900 };
        if (window.CrucixJump) window.CrucixJump.gatedFlyTo(map, o); else map.flyTo(o);
      }
    };
  }

  function renderFeed() {
    const rows = $('feed-rows'); if (!rows || !state.page) return;
    const stories = state.page.topStories || [];
    if (!stories.length) {
      rows.innerHTML = '<div class="feed-empty">Nothing scored in ' + esc(state.page.region.name) + ' in the last 72 hours — the region is quiet in the current store.</div>';
      return;
    }
    rows.innerHTML = stories.map(s =>
      '<div class="feed-row rfeed-row" data-lat="' + (s.lat != null ? s.lat : '') + '" data-lon="' + (s.lon != null ? s.lon : '') + '"><div class="fr-t"><span class="rf-score">' + (s.score != null ? Math.round(s.score) : '') + '</span>' + esc(s.title) + '</div>' +
      '<div class="fr-m">' + esc(s.domain || '') + (s.time ? ' · ' + esc(String(s.time).slice(0, 16).replace('T', ' ')) : '') + '</div></div>').join('');
    for (const el of rows.querySelectorAll('.rfeed-row')) el.onclick = () => {
      const lat = parseFloat(el.dataset.lat), lon = parseFloat(el.dataset.lon);
      const map = window.__boardMap;
      if (map && Number.isFinite(lat) && Number.isFinite(lon)) {
        const o = { center: [lon, lat], zoom: Math.max(map.getZoom(), 7), duration: 900 };
        if (window.CrucixJump) window.CrucixJump.gatedFlyTo(map, o); else map.flyTo(o);
      }
    };
  }
  function renderChip() {
    const chip = $('bf-scope-chip'); if (!chip || !state.page) return;
    /* Pure label (the feed's toggle buttons no longer exist — the operator,
       Dec 29 evening). While the region anchor holds, the chip names
       the region; once a map gesture releases the anchor, board.js's
       own chip naming takes over again. */
    chip.textContent = 'Feed: ' + state.page.region.name + ' — region';
  }

  async function enter(id) {
    try {
      const page = await getJson('/api/regions/' + encodeURIComponent(id));
      if (!page.found) return;
      state.active = { id: page.region.id };
      state.page = page;
      togglePanel(false);
      /* Anchor the feed to this region (the operator, Dec 29 evening): the
         selection at the top re-anchors the local feed; the user's
         first direct map gesture releases it back to viewport-follow. */
      if (window.__crucixBoardFeedScope) window.__crucixBoardFeedScope.anchorRegion();
      renderColumn();
      renderFeed(); renderChip();
      const map = window.__boardMap;
      if (map && page.region.bbox) {
        /* No-void jumps (2026-12-29): entering a far region from a local
           board used to fly the camera past the board archive's edge into
           a black void. The jump gate prefetches the destination's tiles
           while this view stays painted, arms the world underlay, then
           flies the arc. Falls back to the raw fitBounds without it. */
        const bb = [[page.region.bbox.w, page.region.bbox.s], [page.region.bbox.e, page.region.bbox.n]];
        if (window.CrucixJump) window.CrucixJump.gatedFitBounds(map, bb, { padding: 40 });
        else map.fitBounds(bb, { padding: 40, duration: 1000 });
      }
      if (state.panelOpen) renderPanel();
      renderStrip(); regionEvent();
      /* WATCH JOURNAL (Debrief C): entering a region is a watch event —
         the mock's "Watch starts — Central Florida region opened". */
      if (window.CIWatch) CIWatch.log('region', {
        title: 'Region opened — ' + page.region.name, source: 'YOU', note: 'REGION OPENED',
        lat: page.region.bbox ? (page.region.bbox.s + page.region.bbox.n) / 2 : null,
        lon: page.region.bbox ? (page.region.bbox.w + page.region.bbox.e) / 2 : null,
      });
    } catch (e) { /* honest absence: nothing renders */ }
  }
  function exit() {
    state.active = null; state.page = null;
    const col = $('region-col'); if (col) col.hidden = true;
    if (window.CIBoardTiles) window.CIBoardTiles.setRegionMode(false);
    if (window.__crucixBoardFeedScope) window.__crucixBoardFeedScope.refresh();
    renderStrip(); regionEvent();
  }

  /* ---------------- custom regions: draw + name ---------------- */
  function showNameForm(bbox) {
    const slot = $('rp-form-slot'); if (!slot) return;
    slot.innerHTML = '<div class="rp-form"><input id="rp-name" type="text" placeholder="Name this region" maxlength="60"><button type="button" id="rp-save">SAVE</button></div>';
    const input = $('rp-name'); input.focus();
    $('rp-save').onclick = () => createFromBbox(input.value, bbox);
  }
  async function createFromBbox(name, bbox) {
    const err = $('rp-err');
    try {
      const out = await getJson('/api/regions/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, bbox }) });
      await refreshLists();
      if (out.region && out.region.id) enter(out.region.id);
      return out;
    } catch (e) {
      if (err) err.textContent = 'Could not save the region: ' + e.message;
      return null;
    }
  }
  function armDraw(on) {
    const map = window.__boardMap; if (!map) return;
    /* Draw B radius tool (2026-12-29): when public/draw-region.js is
     * loaded it owns the draw interaction (the picked default — radius
     * first); the rectangle drag below stays as the fallback for builds
     * without it. */
    if (window.CIDrawRegion) {
      state.drawArmed = on;
      if (on) togglePanel(false);
      window.CIDrawRegion.setArmed(on);
      renderPanel();
      return;
    }
    state.drawArmed = on;
    if (on) {
      togglePanel(true);
      map.dragPan.disable();
      map.getCanvas().style.cursor = 'crosshair';
      map.once('mousedown', onDrawDown);
    } else {
      map.dragPan.enable();
      map.getCanvas().style.cursor = '';
      clearDrawRect();
    }
    renderPanel();
  }
  function clearDrawRect() {
    const map = window.__boardMap;
    if (map && state.drawRect && map.getSource('region-draw')) map.getSource('region-draw').setData({ type: 'FeatureCollection', features: [] });
    state.drawStart = null; state.drawRect = null;
  }
  function ensureDrawLayer(map) {
    if (!map.getSource('region-draw')) {
      map.addSource('region-draw', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'region-draw-fill', type: 'fill', source: 'region-draw', paint: { 'fill-color': '#34E0C8', 'fill-opacity': 0.18 } });
      map.addLayer({ id: 'region-draw-line', type: 'line', source: 'region-draw', paint: { 'line-color': '#34E0C8', 'line-width': 1.5, 'line-dasharray': [3, 2] } });
    }
  }
  function rectFeature(a, b) {
    const w = Math.min(a.lng, b.lng), e = Math.max(a.lng, b.lng), s = Math.min(a.lat, b.lat), n = Math.max(a.lat, b.lat);
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }, properties: {} };
  }
  function onDrawDown(e) {
    const map = window.__boardMap; if (!map || !state.drawArmed) return;
    ensureDrawLayer(map);
    state.drawStart = e.lngLat;
    const move = ev => { map.getSource('region-draw').setData({ type: 'FeatureCollection', features: [rectFeature(state.drawStart, ev.lngLat)] }); };
    const up = ev => {
      map.off('mousemove', move);
      const a = state.drawStart, b = ev.lngLat;
      const bbox = { w: Math.min(a.lng, b.lng), s: Math.min(a.lat, b.lat), e: Math.max(a.lng, b.lng), n: Math.max(a.lat, b.lat) };
      state.drawArmed = false;
      map.dragPan.enable(); map.getCanvas().style.cursor = '';
      clearDrawRect();
      togglePanel(true);
      showNameForm(bbox);
    };
    map.on('mousemove', move);
    map.once('mouseup', up);
  }

  /* ---------------- boot ---------------- */
  function boot() {
    const btn = $('region-btn'); if (!btn) return;
    btn.onclick = () => togglePanel();
    refreshLists();
    setInterval(refreshLists, 120000); /* pulses stay live in the picker */
    /* Deep link from the region page's OPEN ON MAP doors (Region C
     * re-form, 2026-12-29): board.html?region=<id> enters that region.
     * Enter immediately if the map is already up; otherwise wait for
     * it briefly so the camera flight isn't lost, then enter anyway —
     * the region column and feed anchor render either way. */
    const want = new URLSearchParams(location.search).get('region');
    if (want) {
      if (window.__boardMap) enter(want);
      else {
        let waited = 0;
        const t = setInterval(() => {
          waited += 300;
          if (window.__boardMap || waited >= 4000) { clearInterval(t); enter(want); }
        }, 300);
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CIRegions = {
    enter, exit, createFromBbox, armDraw, refreshLists, togglePanel,
    feedActive: () => !!state.active,
    renderFeed, renderChip, renderStrip,
    state,
  };
})();
