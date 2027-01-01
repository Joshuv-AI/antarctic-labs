/* DEBRIEF C — THE WATCH, REPLAYED (2026-12-30). The session-timeline
   debrief panel, built to the operator's photographed Debrief C pick. This is
   NOT the location brief (public/debrief.js + GET /api/debrief, which
   stays exactly as it is): this is the watch itself, replayed — the
   auto-collected journal (public/watch-journal.js + /api/watch) rendered
   as an include/exclude timeline the operator curates into a debrief.
   Form, per the mock: step chips (1 TIMELINE · 2 COMPOSE · 3 LOCATION ·
   4 SHARE), timeline rows with include checkboxes, compose written over
   the timeline, location + SHARE / EXPORT pinned at the foot, and the
   included-only map contract — while the panel is open, the debrief
   layer on the map renders ONLY included events, under a chip that says
   so and counts them.
   Placement (item 29): opened from the layers panel's TOOLS rows (the
   left selector set), so it docks LEFT in the mesh/region slot.
   Honesty: an empty watch shows an empty timeline with a plain
   explanation — never filler dressed as events. */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtClock(ts) {
    var d = new Date(ts); if (isNaN(d)) return '';
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + String(m).padStart(2, '0') + ' ' + ap;
  }
  var KIND_COLOR = {
    board: '#7FD4FF', region: '#7FD4FF', feed: '#94C5FF', alert: '#FF2E2E',
    camera: '#E8B33C', route: '#34E0C8', pin: '#FF7A29', markup: '#FF7A29',
    mesh: '#B388FF', note: '#94C5FF',
  };
  var SRC = 'debrief-c-src', LYR_PT = 'debrief-c-points', LYR_LN = 'debrief-c-lines';
  var panel = null, chip = null, bodyEl = null, listEl = null, composeEl = null, locSel = null, exportRow = null;
  var isOpen = false, mapWired = false, composeTimer = null;

  function map() { return window.__boardMap || null; }

  function build() {
    panel = document.createElement('aside');
    panel.id = 'debrief-c-panel'; panel.hidden = true;
    panel.setAttribute('aria-label', 'Watch debrief — session timeline');
    panel.innerHTML =
      '<div class="dbc-head"><span class="dbc-title">DEBRIEF — THE WATCH, REPLAYED</span>' +
      '<span class="dbc-auto">AUTO-COLLECTED</span>' +
      '<button type="button" class="dbc-close" id="dbc-close" aria-label="Close watch debrief">×</button></div>' +
      '<div class="dbc-steps" role="group" aria-label="Debrief steps">' +
      '<button type="button" class="dbc-step on" data-step="timeline">1 · TIMELINE</button>' +
      '<button type="button" class="dbc-step" data-step="compose">2 · COMPOSE</button>' +
      '<button type="button" class="dbc-step" data-step="location">3 · LOCATION</button>' +
      '<button type="button" class="dbc-step" data-step="share">4 · SHARE</button></div>' +
      '<div class="dbc-body" id="dbc-body">' +
      '<div class="dbc-sec-head" id="dbc-sec-timeline">TIMELINE</div>' +
      '<div id="dbc-list"></div>' +
      '<div class="dbc-sec-head" id="dbc-sec-compose">COMPOSE — WRITTEN OVER THE TIMELINE</div>' +
      '<textarea class="dbc-compose" id="dbc-compose" placeholder="What the watch came to. Written over the timeline — the export leads with this."></textarea>' +
      '<div class="dbc-sec-head" id="dbc-sec-location">LOCATION</div>' +
      '<select class="dbc-loc" id="dbc-loc" aria-label="Debrief location"></select>' +
      '</div>' +
      '<div class="dbc-foot" id="dbc-sec-share">' +
      '<button type="button" class="dbc-share-btn" id="dbc-share">SHARE / EXPORT →</button>' +
      '<div class="dbc-export-row" id="dbc-export-row">' +
      '<button type="button" data-exp="md">MARKDOWN ↓</button>' +
      '<button type="button" data-exp="text">TEXT ↓</button>' +
      '<button type="button" data-exp="json">JSON ↓</button>' +
      '<button type="button" data-exp="copy">COPY TEXT</button></div>' +
      '<div class="dbc-note" id="dbc-foot-note"></div>' +
      '</div>';
    document.body.appendChild(panel);
    chip = document.createElement('div');
    chip.id = 'debrief-c-chip'; chip.hidden = true;
    document.body.appendChild(chip);
    bodyEl = panel.querySelector('#dbc-body');
    listEl = panel.querySelector('#dbc-list');
    composeEl = panel.querySelector('#dbc-compose');
    locSel = panel.querySelector('#dbc-loc');
    exportRow = panel.querySelector('#dbc-export-row');
    panel.querySelector('#dbc-close').addEventListener('click', close);
    panel.querySelectorAll('.dbc-step').forEach(function (b) {
      b.addEventListener('click', function () { gotoStep(b.dataset.step); });
    });
    composeEl.addEventListener('input', function () {
      clearTimeout(composeTimer);
      composeTimer = setTimeout(function () {
        if (window.CIWatch) CIWatch.setState({ compose: composeEl.value });
      }, 600);
    });
    locSel.addEventListener('change', function () {
      if (window.CIWatch) CIWatch.setState({ location: locSel.value });
    });
    panel.querySelector('#dbc-share').addEventListener('click', function () {
      exportRow.classList.toggle('open');
      gotoStep('share');
    });
    exportRow.querySelectorAll('button[data-exp]').forEach(function (b) {
      b.addEventListener('click', function () { doExport(b.dataset.exp); });
    });
    if (window.CIWatch) CIWatch.subscribe(render);
    populateLocations();
  }

  function gotoStep(step) {
    panel.querySelectorAll('.dbc-step').forEach(function (b) { b.classList.toggle('on', b.dataset.step === step); });
    if (step === 'share') { panel.querySelector('.dbc-foot').scrollIntoView({ block: 'end' }); return; }
    var el = panel.querySelector('#dbc-sec-' + step);
    if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (step === 'compose' && composeEl) composeEl.focus({ preventScroll: true });
  }

  async function populateLocations() {
    var opts = [];
    try {
      var bj = await (await fetch('/api/boards')).json();
      var boards = (bj.boards || []).filter(b => b.enabled !== false);
      for (var b of boards) {
        var label = (b.center && b.center.label) || b.name || b.id;
        opts.push('<option value="' + esc(String(label).toUpperCase()) + '">' + esc(String(label).toUpperCase()) + '</option>');
      }
    } catch (e) { /* boards list unavailable — the watch label still names the place */ }
    var w = window.CIWatch ? CIWatch.get() : null;
    var fallback = (w && (w.label || '')).toUpperCase();
    if (fallback && !opts.some(o => o.includes('value="' + fallback + '"'))) {
      opts.unshift('<option value="' + esc(fallback) + '">' + esc(fallback) + '</option>');
    }
    if (!opts.length) opts.push('<option value="">CURRENT VIEW</option>');
    locSel.innerHTML = opts.join('');
    if (w && w.location) locSel.value = w.location;
    else if (fallback) locSel.value = fallback;
  }

  /* ---------- timeline ---------- */
  function rowHtml(e) {
    var sub = [e.source ? String(e.source).toUpperCase() : '', e.note ? String(e.note).toUpperCase() : '']
      .filter(Boolean).join(' · ');
    if (!e.included) sub = (sub ? sub + ' · ' : '') + 'NOT INCLUDED';
    return '<div class="dbc-row' + (e.included ? '' : ' off') + '" data-evid="' + esc(e.id) + '">' +
      '<span class="dbc-time">' + esc(fmtClock(e.ts)) + '</span>' +
      '<span class="dbc-main"><span class="dbc-row-title">' + esc(e.title) + '</span>' +
      (sub ? '<div class="dbc-row-sub">' + esc(sub) + '</div>' : '') + '</span>' +
      '<label class="dbc-check"><input type="checkbox" data-inc="' + esc(e.id) + '"' + (e.included ? ' checked' : '') +
      ' aria-label="Include in debrief"></label></div>';
  }
  function render() {
    if (!panel) return;
    var w = window.CIWatch ? CIWatch.get() : { events: [], compose: '' };
    var evs = (w.events || []).slice().sort((a, b) => a.ts - b.ts);
    if (!evs.length) {
      listEl.innerHTML = '<div class="dbc-empty">Nothing collected yet. The watch is recording — open a board or a region, check a camera, plan a route, drop a pin, save a markup, and it lands here on its own. A quiet watch produces a short timeline, and that is the truth of it.</div>';
    } else if (!evs.some(e => e.included)) {
      listEl.innerHTML = '<div class="dbc-empty">Everything collected is excluded — the debrief would be empty. Re-include items below to build it.</div>' +
        evs.map(rowHtml).join('');
    } else {
      listEl.innerHTML = evs.map(rowHtml).join('');
    }
    listEl.querySelectorAll('input[data-inc]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var patch = { included: {} };
        patch.included[cb.dataset.inc] = cb.checked;
        if (window.CIWatch) CIWatch.setState(patch);
      });
      cb.addEventListener('click', function (ev) { ev.stopPropagation(); });
    });
    listEl.querySelectorAll('.dbc-row').forEach(function (row) {
      row.addEventListener('click', function () {
        var e = evs.find(x => x.id === row.dataset.evid);
        var m = map();
        if (e && m && e.lat != null && e.lon != null) {
          if (window.CrucixJump) window.CrucixJump.gatedFlyTo(m, { center: [e.lon, e.lat], zoom: Math.max(m.getZoom(), 10), duration: 700 });
          else m.flyTo({ center: [e.lon, e.lat], zoom: Math.max(m.getZoom(), 10), duration: 700 });
        }
      });
    });
    if (document.activeElement !== composeEl && composeEl.value !== (w.compose || '')) composeEl.value = w.compose || '';
    var inc = evs.filter(e => e.included);
    var mappable = inc.filter(e => (e.lat != null && e.lon != null) || e.geometry);
    chip.textContent = 'INCLUDED ITEMS ONLY — ' + mappable.length + ' OF ' + inc.length + ' SHOWN ON MAP';
    var note = panel.querySelector('#dbc-foot-note');
    if (note) note.textContent = evs.length
      ? inc.length + ' of ' + evs.length + ' collected events included · the export carries exactly those, and counts the rest as excluded.'
      : 'The export of an empty watch says so — nothing is dressed up.';
    updateMapLayer(evs);
  }

  /* ---------- the included-only map contract ---------- */
  function wireMap() {
    var m = map();
    if (!m || mapWired) return mapWired;
    var add = function () {
      if (!m.getSource(SRC)) m.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (!m.getLayer(LYR_LN)) m.addLayer({
        id: LYR_LN, type: 'line', source: SRC,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#34E0C8', 'line-width': 3, 'line-opacity': 0.9 },
      });
      if (!m.getLayer(LYR_PT)) m.addLayer({
        id: LYR_PT, type: 'circle', source: SRC,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#0a1420', 'circle-stroke-width': 1.5,
          'circle-opacity': 0.95,
        },
      });
      mapWired = true;
      render();
    };
    if (m.loaded()) add(); else m.on('load', add);
    return mapWired;
  }
  function updateMapLayer(evs) {
    var m = map();
    if (!m || !isOpen) return;
    if (!wireMap()) return;
    var src = m.getSource(SRC);
    if (!src) return;
    var feats = [];
    for (var e of evs) {
      if (!e.included) continue; // THE CONTRACT: excluded events never render
      if (e.geometry && e.geometry.type === 'LineString') {
        feats.push({ type: 'Feature', geometry: e.geometry, properties: { color: KIND_COLOR[e.kind] || '#94C5FF', title: e.title } });
      } else if (e.lat != null && e.lon != null) {
        feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lon, e.lat] }, properties: { color: KIND_COLOR[e.kind] || '#94C5FF', title: e.title } });
      }
    }
    src.setData({ type: 'FeatureCollection', features: feats });
  }
  function setMapVisible(v) {
    var m = map();
    if (!m) return;
    for (var id of [LYR_PT, LYR_LN]) {
      if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none');
    }
  }

  /* ---------- export ---------- */
  async function doExport(kind) {
    if (!window.CIWatch) return;
    if (composeEl && composeEl.value !== CIWatch.get().compose) CIWatch.setState({ compose: composeEl.value });
    if (locSel && locSel.value) CIWatch.setState({ location: locSel.value });
    await CIWatch.flush();
    var id = encodeURIComponent(CIWatch.id);
    if (kind === 'copy') {
      try {
        var r = await fetch('/api/watch/' + id + '/export?format=text');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        await navigator.clipboard.writeText(await r.text());
        flashNote('Debrief text copied.');
      } catch (e) {
        flashNote('Copy failed — the server copy could not be read (' + e.message + '). The downloads below still work from the same record.');
      }
      return;
    }
    var a = document.createElement('a');
    a.href = '/api/watch/' + id + '/export?format=' + kind;
    a.download = '';
    document.body.appendChild(a); a.click(); a.remove();
    flashNote('Export downloaded — it carries the included events only, with the excluded count stated.');
  }
  function flashNote(msg) {
    var note = panel.querySelector('#dbc-foot-note');
    if (note) note.textContent = msg;
  }

  /* ---------- open / close ---------- */
  function open() {
    if (window.CILeftSlot) window.CILeftSlot.claim('debrief'); // left slot: one panel at a time
    if (!panel) build();
    if (window.CIWatch) {
      CIWatch.syncFromServer().then(function () { render(); });
    }
    panel.hidden = false; chip.hidden = false; isOpen = true;
    wireMap(); setMapVisible(true); render();
    var b = document.getElementById('ml-debrief-c'); if (b) b.classList.add('on');
  }
  function close() {
    if (panel) panel.hidden = true;
    if (chip) chip.hidden = true;
    isOpen = false;
    setMapVisible(false);
    var b = document.getElementById('ml-debrief-c'); if (b) b.classList.remove('on');
    if (window.CIWatch) CIWatch.flush();
  }
  function toggle() { if (isOpen) close(); else open(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen) close(); });
  window.CIDebriefC = { open: open, close: close, toggle: toggle };
})();
