/* FIELD PLANNER — daughter-board client (experimental, the operator 2026-12-28).
   One panel, three sections: STOPS / ROUTE / ALONG THE WAY. Build a trip
   from the board's own marked items (or dropped pins), get PRIMARY + up to
   two ALTERNATE routes from the server (src/planner.js, OSRM), and read
   what's along the chosen line in travel order.

   Server contract: GET /api/boards/:id/plans · POST /api/boards/:id/plan/route
   · POST /api/control/boards/:id/plans. If the plans endpoint 404s the
   feature flag (features.fieldPlanner) is off and this script exits without
   touching the page. Removal: delete this file + board-plan.css + the two
   tags in board.html.

   MARKUP INTERPLAY (the operator 2026-12-28 3:20 AM): the trip's routes render as
   a persistent MapLibre layer set (fp-* layers) that does NOT depend on
   this panel being open — closing the panel never clears the lines, so a
   markup layer can draw over the comparison. While markup mode is active
   (signaled by the markup lane via window event 'ci-markup' /
   'ci-markup-mode', the window.__ciMarkup.active flag, or a direct call to
   FieldPlan.setMarkupSuspended(true)), this panel suspends ALL of its own
   input — route selection, stop edits, map-tap stop adding — and changes
   nothing. On exit, every control resumes with the trip exactly as it was:
   same stops, same chosen route, panel still open. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hav = (aLat, aLon, bLat, bLon) => { const R = 6371, d = Math.PI / 180, dLa = (bLat - aLat) * d, dLo = (bLon - aLon) * d; const h = Math.sin(dLa / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

  let fpBoard = null, fpDefs = {}, fpStops = [], fpOptions = [], fpChosen = 0;
  let fpOpen = false, fpAddMode = false, fpMarkup = false, fpLayersReady = false;
  let fpSaved = [], fpPlanId = null, fpCandidates = null, fpBusy = false, fpSeq = 0;
  const fpMarkers = [];
  const KIND_DOT = { hazard: '#FF2E2E', fuel: '#E8B33C', camera: '#7FCEF0', shelter: '#34E0C8', pharmacy: '#3ED6B5', hospital: '#FF8FA3', water: '#58B7E6', transit: '#B48CE8', gauge: '#E8B33C', road: '#FF7A29', airfield: '#9AA7B4' };

  const fpMap = () => { try { return (typeof map !== 'undefined' && map) ? map : null; } catch { return null; } };
  const fpSnapshot = () => { try { return (typeof current !== 'undefined' && current && current.board && current.board.id === fpBoard) ? current : null; } catch { return null; } };

  /* ---------------- markup suspension ---------------- */
  function setMarkup(active) {
    const on = !!active;
    if (on === fpMarkup) return;
    fpMarkup = on;
    const note = $('fp-markup-note'); if (note) note.hidden = !on;
    document.body.classList.toggle('fp-markup-active', on);
  }
  window.addEventListener('ci-markup', e => setMarkup(e && e.detail && e.detail.active));
  window.addEventListener('ci-markup-mode', e => setMarkup(e && e.detail && e.detail.active));
  // Primary real mechanism: the markup lane exposes window.BoardMarkup with
  // isActive() (public/board-markup.js) — poll it; the event/flag hooks above
  // and FieldPlan.setMarkupSuspended below are belt-and-braces for the same
  // contract.
  setInterval(() => {
    try { if (window.BoardMarkup && typeof window.BoardMarkup.isActive === 'function') setMarkup(!!window.BoardMarkup.isActive()); } catch {}
    try { if (window.__ciMarkup) setMarkup(!!window.__ciMarkup.active); } catch {}
  }, 400);
  const guarded = fn => (...a) => { if (fpMarkup) return; return fn(...a); };

  /* ---------------- map layers (persistent) ---------------- */
  function ensureLayers() {
    const m = fpMap(); if (!m || fpLayersReady) return;
    try {
      if (!m.getSource('fp-lines')) {
        m.addSource('fp-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addSource('fp-segs', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'fp-casing', type: 'line', source: 'fp-lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#03090F', 'line-width': 7, 'line-opacity': 0.7 } });
        m.addLayer({ id: 'fp-alt', type: 'line', source: 'fp-lines', filter: ['==', ['get', 'role'], 'alt'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#34E0C8', 'line-width': 3, 'line-opacity': 0.25 } });
        m.addLayer({ id: 'fp-chosen', type: 'line', source: 'fp-lines', filter: ['==', ['get', 'role'], 'chosen'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#34E0C8', 'line-width': 4.5, 'line-opacity': 0.95 } });
        m.addLayer({ id: 'fp-seg-line', type: 'line', source: 'fp-segs', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FF2E2E', 'line-width': 6, 'line-opacity': 0.85 } });
      }
      fpLayersReady = true;
    } catch { /* style not loaded yet — retried by the poll */ }
  }
  setInterval(ensureLayers, 400);
  function sliceKm(coords, fromKm, toKm) {
    const cum = [0];
    for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + hav(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]));
    const ptAt = km => { let i = 1; while (i < cum.length - 1 && cum[i] < km) i++; const span = (cum[i] - cum[i - 1]) || 1, t = Math.max(0, Math.min(1, (km - cum[i - 1]) / span)); return [coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])]; };
    const out = [ptAt(fromKm)];
    for (let i = 0; i < coords.length; i++) if (cum[i] > fromKm && cum[i] < toKm) out.push(coords[i]);
    out.push(ptAt(toKm));
    return out;
  }
  function drawTrip() {
    const m = fpMap(); if (!m || !fpLayersReady) return;
    const feats = fpOptions.map((o, i) => ({ type: 'Feature', properties: { role: i === fpChosen ? 'chosen' : 'alt' }, geometry: { type: 'LineString', coordinates: o.geometry } }));
    try { m.getSource('fp-lines').setData({ type: 'FeatureCollection', features: feats }); } catch {}
    const chosen = fpOptions[fpChosen];
    const segs = chosen ? (chosen.segments || []).filter(s => s.toKm > s.fromKm).map(s => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: sliceKm(chosen.geometry, s.fromKm, s.toKm) } })) : [];
    try { m.getSource('fp-segs').setData({ type: 'FeatureCollection', features: segs }); } catch {}
    for (const mk of fpMarkers) mk.remove(); fpMarkers.length = 0;
    fpStops.forEach((s, i) => {
      const el = document.createElement('div'); el.className = 'fp-stop-pin'; el.textContent = String(i + 1);
      fpMarkers.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([s.lon, s.lat]).addTo(m));
    });
  }
  function clearDrawings() {
    const m = fpMap();
    if (m && fpLayersReady) { try { m.getSource('fp-lines').setData({ type: 'FeatureCollection', features: [] }); m.getSource('fp-segs').setData({ type: 'FeatureCollection', features: [] }); } catch {} }
    for (const mk of fpMarkers) mk.remove(); fpMarkers.length = 0;
  }

  /* ---------------- panel DOM ---------------- */
  function buildPanel() {
    const tr = document.querySelector('#topbar .top-right');
    if (tr && !$('fp-open-btn')) {
      const b = document.createElement('button');
      b.id = 'fp-open-btn'; b.className = 'fp-open-btn'; b.textContent = 'PLAN';
      b.title = 'Field planner — build a trip from marked items';
      b.onclick = () => togglePanel();
      tr.insertBefore(b, tr.firstChild);
    }
    if ($('fp-panel')) return;
    const p = document.createElement('aside');
    p.id = 'fp-panel'; p.hidden = true;
    p.innerHTML = `
      <div class="col-head">FIELD PLAN <span class="fp-exp">EXPERIMENTAL</span><button id="fp-close" class="fp-x" aria-label="Close planner">✕</button></div>
      <div id="fp-markup-note" class="fp-markup-note" hidden>MARKUP ACTIVE — route selection paused; trip unchanged</div>
      <div id="fp-reval" class="fp-reval" hidden></div>
      <div class="fp-saved-row">
        <input id="fp-name" class="fp-name" type="text" placeholder="Plan name" maxlength="80">
        <select id="fp-saved" class="fp-saved"><option value="">SAVED PLANS…</option></select>
      </div>
      <div class="col-head col-head-2">STOPS</div>
      <div id="fp-stops"></div>
      <button id="fp-add" class="fp-btn">＋ ADD STOP — TAP THE MAP</button>
      <div class="fp-hint">Tap a marked item (hospital, fuel, shelter, camera, stop…) to add it — or tap anywhere to drop a pin.</div>
      <div class="col-head col-head-2">ROUTE</div>
      <div id="fp-route-status" class="fp-status">Add at least 2 stops.</div>
      <div id="fp-options"></div>
      <div class="col-head col-head-2">ALONG THE WAY <span id="fp-brief-count" class="mono col-head-num"></span></div>
      <div id="fp-brief"><div class="fp-status">The brief lists what's inside 1 km of the chosen route, in travel order.</div></div>
      <div class="fp-actions">
        <button id="fp-save" class="fp-btn fp-act">SAVE PLAN</button>
        <button id="fp-export" class="fp-btn fp-act">EXPORT TEXT</button>
        <button id="fp-clear" class="fp-btn fp-act">CLEAR</button>
      </div>`;
    document.body.appendChild(p);
    $('fp-close').onclick = () => togglePanel(false);
    $('fp-add').onclick = guarded(() => setAddMode(!fpAddMode));
    $('fp-save').onclick = guarded(savePlan);
    $('fp-export').onclick = guarded(exportPlan);
    $('fp-clear').onclick = guarded(clearPlan);
    $('fp-saved').onchange = guarded(e => { const id = e.target.value; if (id) loadSaved(id); });
  }
  function togglePanel(force) {
    fpOpen = force != null ? !!force : !fpOpen;
    const p = $('fp-panel'); if (p) p.hidden = !fpOpen;
    const b = $('fp-open-btn'); if (b) b.classList.toggle('on', fpOpen);
    if (fpOpen) { seedCenterIfEmpty(); renderStops(); }
  }

  /* ---------------- stops ---------------- */
  function defOf() { return fpDefs[fpBoard]; }
  function seedCenterIfEmpty() {
    const d = defOf(); if (!d || fpStops.length) return;
    fpStops = [{ name: (d.center.label || d.name) + ' — board center', type: 'Start', lat: d.center.lat, lon: d.center.lon }];
  }
  function renderStops() {
    const w = $('fp-stops'); if (!w) return;
    w.innerHTML = fpStops.map((s, i) => `<div class="fp-stop-row">
      <span class="fp-stop-n">${i + 1}</span>
      <span class="fp-stop-main"><span class="fp-stop-name">${esc(s.name)}</span><span class="fp-stop-type">${esc(s.type)}</span></span>
      <button class="fp-mini" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="fp-mini" data-act="dn" data-i="${i}" ${i === fpStops.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="fp-mini" data-act="rm" data-i="${i}">✕</button></div>`).join('') ||
      '<div class="fp-status">No stops yet.</div>';
    w.querySelectorAll('.fp-mini').forEach(btn => btn.onclick = guarded(() => {
      const i = Number(btn.dataset.i), act = btn.dataset.act;
      if (act === 'rm') fpStops.splice(i, 1);
      else if (act === 'up' && i > 0) [fpStops[i - 1], fpStops[i]] = [fpStops[i], fpStops[i - 1]];
      else if (act === 'dn' && i < fpStops.length - 1) [fpStops[i + 1], fpStops[i]] = [fpStops[i], fpStops[i + 1]];
      fpPlanId = null; afterStopsChanged();
    }));
  }
  function afterStopsChanged() {
    renderStops(); drawTripStopsOnly();
    if (fpStops.length >= 2) compute();
    else { fpOptions = []; renderOptions(); renderBrief(); drawTrip(); $('fp-route-status').textContent = 'Add at least 2 stops.'; }
  }
  function drawTripStopsOnly() { // keep stop pins live even before a route exists
    const keep = fpOptions; if (!keep.length) { const m = fpMap(); if (m && fpLayersReady) drawTrip(); }
    else drawTrip();
  }
  function setAddMode(on) {
    fpAddMode = !!on;
    const b = $('fp-add'); if (b) { b.classList.toggle('on', fpAddMode); b.textContent = fpAddMode ? 'TAP THE MAP… (TAP AGAIN TO STOP)' : '＋ ADD STOP — TAP THE MAP'; }
    const m = fpMap(); if (m) m.getCanvas().style.cursor = fpAddMode ? 'crosshair' : '';
    if (fpAddMode) loadCandidates();
  }
  function typeOf(it) {
    if (it.__kind === 'camera') return 'Camera';
    if (it.__kind === 'transit') return 'Transit stop';
    if (it.cls === 'osm-infra') { const c = (it.props && it.props.category) || 'facility'; return c.charAt(0).toUpperCase() + c.slice(1); }
    if (it.cls === 'shelters') return 'Shelter';
    if (it.cls === 'fl511-cams') return 'Camera';
    if (it.cls === 'river-gauges') return 'River gauge';
    return (it.cls || 'marked item').replace(/-/g, ' ');
  }
  async function loadCandidates() {
    if (fpCandidates && fpCandidates.board === fpBoard) return;
    const d = defOf(); if (!d) return;
    const cand = [];
    const snap = fpSnapshot();
    const items = snap ? (snap.localItems || []) : [];
    for (const it of items) if (it.lat != null) cand.push({ name: it.title, type: typeOf(it), lat: it.lat, lon: it.lon });
    const dLa = d.radiusKm / 110, dLo = d.radiusKm / (111 * Math.cos(d.center.lat * Math.PI / 180));
    const bbox = [d.center.lon - dLo, d.center.lat - dLa, d.center.lon + dLo, d.center.lat + dLa].join(',');
    try { const j = await (await fetch(`/api/cameras?bbox=${bbox}&limit=1500`)).json();
      for (const c of (j.cameras || [])) cand.push({ name: c.name || 'Camera', type: 'Camera', lat: c.lat, lon: c.lon }); } catch {}
    try { const j = await (await fetch(`/api/transit-stops?bbox=${bbox}`)).json();
      for (const s of (j.stops || [])) cand.push({ name: s.name || 'Transit stop', type: 'Transit stop', lat: s.lat, lon: s.lon }); } catch {}
    fpCandidates = { board: fpBoard, items: cand };
  }
  function onMapClick(e) {
    if (!fpOpen || !fpAddMode || fpMarkup) return;
    const { lat, lng } = e.lngLat;
    let best = null, bd = 0.35; // a marked item within 350 m of the tap wins the stop
    const items = fpCandidates && fpCandidates.board === fpBoard ? fpCandidates.items : [];
    for (const c of items) { const d = hav(lat, lng, c.lat, c.lon); if (d < bd) { bd = d; best = c; } }
    fpStops.push(best ? { name: best.name, type: best.type, lat: best.lat, lon: best.lon }
      : { name: 'Dropped pin', type: 'Pin', lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lng * 1e5) / 1e5 });
    fpPlanId = null;
    afterStopsChanged();
  }

  /* ---------------- routing ---------------- */
  async function compute() {
    if (fpStops.length < 2 || fpBusy) return;
    fpBusy = true; const seq = ++fpSeq;
    const st = $('fp-route-status'); if (st) st.textContent = 'Routing on the OSM road network…';
    try {
      const r = await fetch(`/api/boards/${encodeURIComponent(fpBoard)}/plan/route`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stops: fpStops }) });
      const j = await r.json();
      if (seq !== fpSeq) return;
      if (!r.ok || j.error) { if (st) st.textContent = 'Routing failed: ' + (j.error || r.status); fpOptions = []; }
      else {
        fpOptions = j.options || [];
        if (fpChosen >= fpOptions.length) fpChosen = 0;
        if (st) st.textContent = fpOptions.length + ' option' + (fpOptions.length === 1 ? '' : 's') + ' · corridor ' + j.corridorKm + ' km · ' + new Date(j.computedAt).toLocaleTimeString();
      }
    } catch (e) { if (seq === fpSeq && st) st.textContent = 'Routing failed: ' + e.message; fpOptions = []; }
    fpBusy = false;
    renderOptions(); renderBrief(); drawTrip();
  }
  function renderOptions() {
    const w = $('fp-options'); if (!w) return;
    w.innerHTML = fpOptions.map((o, i) => `<div class="fp-opt${i === fpChosen ? ' sel' : ''}" data-i="${i}">
      <span class="fp-opt-label">${esc(o.label)}${o.legSwapped ? ` <span class="fp-opt-leg">leg ${o.legSwapped} differs</span>` : ''}</span>
      <span class="fp-opt-nums mono">${o.distanceKm} km · ${o.durationMin} min</span>
      <span class="fp-opt-char">${esc(o.character || '')}</span></div>`).join('');
    w.querySelectorAll('.fp-opt').forEach(row => row.onclick = guarded(() => choose(Number(row.dataset.i))));
  }
  function choose(i) {
    if (!fpOptions[i]) return;
    fpChosen = i; renderOptions(); renderBrief(); drawTrip();
  }
  function renderBrief() {
    const w = $('fp-brief'); if (!w) return;
    const o = fpOptions[fpChosen];
    const cnt = $('fp-brief-count');
    if (!o) { w.innerHTML = '<div class="fp-status">The brief lists what\'s inside 1 km of the chosen route, in travel order.</div>'; if (cnt) cnt.textContent = ''; return; }
    if (cnt) cnt.textContent = o.brief.length + (o.truncated ? '+' + o.truncated + ' more' : '');
    w.innerHTML = (o.brief || []).map(e => `<div class="fp-brief-row${e.hazard ? ' hz' : ''}">
      <span class="fp-km mono">km ${Number(e.atKm).toFixed(1)}</span><span class="fp-dot" style="background:${KIND_DOT[e.kind] || '#9AA7B4'}"></span><span class="fp-brief-label">${esc(e.label)}</span></div>`).join('')
      || '<div class="fp-status">Nothing marked inside the corridor on this route.</div>';
  }

  /* ---------------- saved plans ---------------- */
  function renderSaved() {
    const sel = $('fp-saved'); if (!sel) return;
    sel.innerHTML = '<option value="">SAVED PLANS…</option>' + fpSaved.map(p => `<option value="${esc(p.id)}"${p.id === fpPlanId ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  }
  async function refreshPlans() {
    try { const j = await (await fetch(`/api/boards/${encodeURIComponent(fpBoard)}/plans`)).json(); fpSaved = j.plans || []; }
    catch { fpSaved = []; }
    renderSaved();
  }
  function loadSaved(id) {
    const p = fpSaved.find(x => x.id === id); if (!p) return;
    fpPlanId = id;
    fpStops = (p.stops || []).map(s => ({ ...s }));
    const rv = $('fp-reval');
    if (rv && p.revalidation) {
      rv.hidden = false;
      rv.className = 'fp-reval ' + (p.revalidation.status === 'FLAGGED' ? 'flagged' : 'clear');
      rv.textContent = p.revalidation.status === 'FLAGGED'
        ? '⚠ SAVED ROUTE FLAGGED — ' + p.revalidation.reason
        : 'Saved route checked just now: CLEAR — ' + p.revalidation.reason + '. Recomputing fresh options…';
    }
    const nm = $('fp-name'); if (nm) nm.value = p.name || '';
    renderStops();
    if (fpStops.length >= 2) compute(); else { fpOptions = []; renderOptions(); renderBrief(); drawTrip(); }
  }
  async function savePlan() {
    const o = fpOptions[fpChosen];
    if (!o || fpStops.length < 2) { const st = $('fp-route-status'); if (st) st.textContent = 'Nothing to save — build a trip first.'; return; }
    const name = ($('fp-name').value || '').trim() || ('Plan — ' + fpStops[0].name.split(' — ')[0] + ' → ' + fpStops[fpStops.length - 1].name.split(' — ')[0]);
    try {
      const r = await fetch(`/api/control/boards/${encodeURIComponent(fpBoard)}/plans`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ save: { id: fpPlanId || undefined, name, stops: fpStops, optionLabel: o.label, distanceKm: o.distanceKm, durationMin: o.durationMin, character: o.character, geometry: o.geometry }, reason: 'field planner panel save' }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      fpPlanId = j.plan.id; fpSaved = j.plans || fpSaved;
      renderSaved();
      const st = $('fp-route-status'); if (st) st.textContent = 'Saved — ' + name;
    } catch (e) { const st = $('fp-route-status'); if (st) st.textContent = 'Save failed: ' + e.message; }
  }
  function exportPlan() {
    const o = fpOptions[fpChosen];
    const lines = [];
    lines.push('FIELD PLAN — ' + (($('fp-name').value || '').trim() || 'untitled') + ' · board ' + fpBoard);
    lines.push('STOPS:');
    fpStops.forEach((s, i) => lines.push(`  ${i + 1}. ${s.name} (${s.type}) — ${s.lat}, ${s.lon}`));
    if (o) {
      lines.push(`ROUTE — ${o.label}: ${o.distanceKm} km · ${o.durationMin} min · ${o.character || ''}`);
      lines.push('ALONG THE WAY (1 km corridor, travel order):');
      for (const e of o.brief || []) lines.push(`  km ${Number(e.atKm).toFixed(1)} · ${e.label}`);
      if (o.truncated) lines.push(`  (+${o.truncated} more items in the corridor)`);
    } else lines.push('ROUTE: not computed');
    const text = lines.join('\n');
    const done = () => { const b = $('fp-export'); if (b) { const t = b.textContent; b.textContent = 'COPIED ✓'; setTimeout(() => b.textContent = t, 1600); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch {} ta.remove();
  }
  function clearPlan() {
    fpStops = []; fpOptions = []; fpChosen = 0; fpPlanId = null; fpCandidates = null;
    const rv = $('fp-reval'); if (rv) rv.hidden = true;
    const nm = $('fp-name'); if (nm) nm.value = '';
    seedCenterIfEmpty(); renderStops(); renderOptions(); renderBrief(); clearDrawings(); drawTrip();
    const st = $('fp-route-status'); if (st) st.textContent = 'Cleared. Add at least 2 stops.';
    setAddMode(false);
  }

  /* ---------------- board lifecycle ---------------- */
  async function initBoard(id) {
    fpBoard = id; fpStops = []; fpOptions = []; fpChosen = 0; fpPlanId = null; fpCandidates = null; fpSaved = [];
    clearDrawings();
    await refreshPlans();
    if (fpOpen) { seedCenterIfEmpty(); renderStops(); renderOptions(); renderBrief(); }
  }
  async function boot() {
    let defs;
    try { const j = await (await fetch('/api/boards')).json(); defs = j.boards || []; } catch { return; }
    for (const d of defs) fpDefs[d.id] = d;
    const sel = $('board-switch');
    const startId = (sel && sel.value) || (typeof boardId !== 'undefined' ? boardId : null) || (defs[0] && defs[0].id);
    // Feature-flag probe: a 404 here means the planner is disabled — exit silently.
    try { const r = await fetch(`/api/boards/${encodeURIComponent(startId)}/plans`); if (!r.ok) return; } catch { return; }
    buildPanel();
    fpBoard = startId;
    await refreshPlans();
    if (sel) sel.addEventListener('change', () => initBoard(sel.value));
    // Attach the map-tap handler once the map exists.
    const iv = setInterval(() => { const m = fpMap(); if (m) { m.on('click', onMapClick); clearInterval(iv); } }, 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ---------------- public handle (agent + QA + markup lane) ---------------- */
  window.FieldPlan = {
    open: () => togglePanel(true),
    close: () => togglePanel(false),
    toggle: () => togglePanel(),
    isOpen: () => fpOpen,
    setStops: stops => { if (fpMarkup) return false; fpStops = (stops || []).map(s => ({ name: String(s.name || 'Stop'), type: String(s.type || 'Pin'), lat: Number(s.lat), lon: Number(s.lon) })); fpPlanId = null; afterStopsChanged(); return true; },
    addStop: s => { if (fpMarkup) return false; fpStops.push({ name: String(s.name || 'Stop'), type: String(s.type || 'Pin'), lat: Number(s.lat), lon: Number(s.lon) }); fpPlanId = null; afterStopsChanged(); return true; },
    choose, compute,
    setMarkupSuspended: setMarkup,
    isMarkupSuspended: () => fpMarkup,
    state: () => ({ board: fpBoard, open: fpOpen, stops: fpStops.length, options: fpOptions.length, chosen: fpChosen, markupSuspended: fpMarkup, saved: fpSaved.length }),
  };
})();
