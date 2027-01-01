/* Central Intelligence — GLOBE ENERGY layer (grids lane, 2026-12-28).
   The globe's energy picture, two products:
   · MAJOR PLANTS — the WRI GPPD catalog at ≥1,000 MW (the threshold is
     stated in the panel, never hidden): ~1.6k plants that ARE the
     world's bulk generation, colored by each plant's own fuel, sized by
     capacity class (heavy ≥2 GW / large 1–2 GW — three discrete classes,
     the board's discipline). Below 1 GW a plant is board-scale data;
     plotting all 34,936 on the globe would be noise wearing a uniform.
   · INTERCONNECTORS — the named cross-border links (curated reference
     set): lines between their published landing points, teal when
     operational, amber dashed when under construction, faint when
     planned. Transmission LINES are board-scale only — at globe scale
     a voltage-tagged OSM line is sub-pixel, so the globe carries the
     links and the plants, and says so.
   Same additive contract as globe-space.js: primitives only (survive
     entities.removeAll), own panel section appended via MutationObserver,
   own pick handler + card. Data from /api/energy/*. */
(function () {
  'use strict';
  const FUEL = {
    wind: '#4FB286', solar: '#F2C230', hydro: '#3E7FC4', nuclear: '#B48CE8',
    geothermal: '#E4572E', coal: '#8A7A6A', gas: '#E8862E', oil: '#7A6A58',
    biomass: '#7A9A3D', other: '#9AA7B4',
  };
  const FUEL_LABEL = { wind: 'Wind', solar: 'Solar', hydro: 'Hydro', nuclear: 'Nuclear', geothermal: 'Geothermal',
    coal: 'Coal', gas: 'Gas', oil: 'Oil', biomass: 'Biomass & waste', other: 'Other / storage' };
  const MAJOR_MW = 1000; // stated threshold for the globe picture
  let viewer = null, built = false, plants = [], links = [], pipes = [];
  let plantPts = null, plantLbls = null, linkLines = null, linkPts = null, pipeLines = null, pipePts = null;
  const state = { links: false, labels: false, pipes: false }; /* CALM DEFAULT (Dec 28): energy catalog OFF at boot */
  const PIPE_COLOR = { oil: '#C9CFDA', gas: '#E8A33D', products: '#B48CE8' };
  for (const k of Object.keys(FUEL)) state['fuel_' + k] = false;
  /* Persistence (swarm chrome lane, Dec 28): this module was the one globe
     module with NO saved state — toggles died on reload, breaking the
     operator-state-wins law every other module follows (gcLayers.v1 etc.).
     Saved geLayers.v1 now wins over the calm defaults, and every toggle
     writes back. */
  try {
    const savedE = JSON.parse(localStorage.getItem('geLayers.v1') || '{}');
    for (const k of ['links', 'labels', 'pipes']) if (typeof savedE[k] === 'boolean') state[k] = savedE[k];
    for (const k of Object.keys(FUEL)) if (typeof savedE['fuel_' + k] === 'boolean') state['fuel_' + k] = savedE['fuel_' + k];
  } catch (e) {}
  function saveEnergyOn() { try { localStorage.setItem('geLayers.v1', JSON.stringify(state)); } catch (e) {} }

  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */
  function $(id) { return document.getElementById(id); }

  function ensureSection() {
    /* Icon audit fix (Lane 6): this section targeted $('layer-panel'),
       an id that does not exist — the panel element is #layers-panel
       and every other globe module appends into #layers-body. The
       ENERGY toggles therefore NEVER rendered. Now appends into
       #layers-body with the standard lp-sec / lp-row / cnt markup.
       Checkbox checked-state is Lane 5's calm-defaults call — the
       markup below keeps their unchecked state untouched. */
    const panel = $('layers-body');
    if (!panel || $('lp-energy')) return;
    const sec = document.createElement('div');
    sec.id = 'lp-energy';
    const dot = c => `<span class="gmv-dot" style="background:${c}"></span>`;
    const fuelRows = Object.keys(FUEL).map(k =>
      `<label class="lp-row"><input type="checkbox" class="lpe-fuel" data-fuel="${k}"><span>${dot(FUEL[k])}Plants ≥1 GW — ${FUEL_LABEL[k]}</span><span class="cnt" id="lpe-n-${k}">—</span></label>`).join('');
    sec.innerHTML = `<div class="lp-sec">ENERGY</div>${fuelRows}` +
      `<label class="lp-row"><input type="checkbox" id="lpe-links"><span>${dot('#34E0C8')}Interconnectors — named links</span><span class="cnt" id="lpe-n-links">—</span></label>` +
      `<label class="lp-row"><input type="checkbox" id="lpe-pipes"><span>${dot('#E8A33D')}Trunk pipelines — named lines</span><span class="cnt" id="lpe-n-pipes">—</span></label>` +
      `<label class="lp-row"><input type="checkbox" id="lpe-labels"><span>${dot('#E8EDF2')}Plant name labels (largest)</span><span class="cnt"></span></label>` +
      `<div class="lp-note" id="lpe-status">loading energy catalog…</div>` +
      `<div class="lp-note">Globe shows plants ≥1,000 MW only — smaller plants live on the boards. Grid lines are board-scale; the globe carries links + plants.</div>`;
    panel.appendChild(sec);
    /* restore toggle state from module state on recreate (other globe
       modules render checked from their `on` state the same way) */
    sec.querySelectorAll('.lpe-fuel').forEach(cb => { cb.checked = !!state['fuel_' + cb.dataset.fuel]; });
    const _ll = sec.querySelector('#lpe-links'); if (_ll) _ll.checked = !!state.links;
    const _pp = sec.querySelector('#lpe-pipes'); if (_pp) _pp.checked = !!state.pipes;
    const _lb = sec.querySelector('#lpe-labels'); if (_lb) _lb.checked = !!state.labels;
    /* the panel re-renders wipe this section; refill counts on recreate */
    if (plants.length) {
      const counts = {};
      for (const p of plants) counts[p.fuel || 'other'] = (counts[p.fuel || 'other'] || 0) + 1;
      for (const k of Object.keys(FUEL)) { const el = sec.querySelector('#lpe-n-' + k); if (el) el.textContent = counts[k] || 0; }
      const nl = sec.querySelector('#lpe-n-links'); if (nl) nl.textContent = links.length;
      const np = sec.querySelector('#lpe-n-pipes'); if (np) np.textContent = pipes.length;
      const st = sec.querySelector('#lpe-status');
      if (st) st.textContent = `${plants.length} plants ≥1 GW · ${links.length} named links · ${pipes.length} trunk pipelines · WRI GPPD + published figures`;
    }
    sec.addEventListener('change', e => {
      const t = e.target;
      if (t.classList && t.classList.contains('lpe-fuel')) state['fuel_' + t.dataset.fuel] = t.checked;
      else if (t.id === 'lpe-links') state.links = t.checked;
      else if (t.id === 'lpe-pipes') state.pipes = t.checked;
      else if (t.id === 'lpe-labels') state.labels = t.checked;
      else return;
      saveEnergyOn();
      rebuild();
    });
  }
  const panelObserver = new MutationObserver(() => { if ($('layers-body')) ensureSection(); });
  panelObserver.observe(document.documentElement, { childList: true, subtree: true });

  function clearAll() {
    if (!viewer) return;
    for (const c of [plantPts, plantLbls, linkLines, linkPts, pipeLines, pipePts]) if (c) { try { viewer.scene.primitives.remove(c); } catch (e) {} }
    plantPts = plantLbls = linkLines = linkPts = pipeLines = pipePts = null;
  }
  function rebuild() {
    if (!viewer || !built) return;
    clearAll();
    const prim = viewer.scene.primitives;
    /* Icon audit (Lane 6): plants render as the boards' bolt chip on the
       plant's fuel color (board.js fuel_* icons: dark bolt on fuel
       ground), sized by capacity — heavy ≥2 GW steps up, same size
       language as the boards' PLANT_PX classes. Point fallback if the
       glyph module failed to load. */
    const G = window.GlobeGlyphs;
    plantPts = prim.add(G ? new Cesium.BillboardCollection() : new Cesium.PointPrimitiveCollection());
    plantLbls = prim.add(new Cesium.LabelCollection());
    let drawn = 0;
    const labelCands = [];
    for (const p of plants) {
      if (!state['fuel_' + (p.fuel || 'other')]) continue;
      const heavy = p.capacityMw >= 2000;
      if (G) plantPts.add({ position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 0),
        image: G.boltOn(FUEL[p.fuel || 'other']),
        width: heavy ? 20 : 16, height: heavy ? 20 : 16,
        scaleByDistance: new Cesium.NearFarScalar(2.0e6, 1.15, 2.2e7, 0.75),
        id: { kind: 'plant', rec: p } });
      else plantPts.add({ position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 0),
        pixelSize: heavy ? 10 : 8, color: Cesium.Color.fromCssColorString(FUEL[p.fuel || 'other']).withAlpha(0.92),
        outlineColor: Cesium.Color.WHITE, outlineWidth: heavy ? 1 : 0,
        scaleByDistance: new Cesium.NearFarScalar(2.0e6, 1.15, 2.2e7, 0.75),
        id: { kind: 'plant', rec: p } });
      drawn++;
      if (p.capacityMw >= 3000) labelCands.push(p);
    }
    if (state.labels) {
      labelCands.sort((a, b) => b.capacityMw - a.capacityMw);
      for (const p of labelCands.slice(0, 14)) {
        plantLbls.add({ position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 0),
          text: String(p.name || '').slice(0, 24).toUpperCase(), font: '10px "JetBrains Mono", monospace',
          fillColor: Cesium.Color.fromCssColorString('#F2F5F7'), outlineColor: Cesium.Color.BLACK, outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(9, -7),
          scaleByDistance: new Cesium.NearFarScalar(3.0e6, 1.0, 2.4e7, 0.0),
          translucencyByDistance: new Cesium.NearFarScalar(3.0e6, 1.0, 2.4e7, 0.0) });
      }
    }
    if (state.links) {
      linkLines = prim.add(new Cesium.PolylineCollection());
      linkPts = prim.add(new Cesium.PointPrimitiveCollection());
      for (const l of links) {
        const col = l.status === 'operational' ? '#34E0C8' : l.status === 'construction' ? '#E8A33D' : '#9AA7B4';
        const alpha = l.status === 'planned' ? 0.45 : 0.9;
        const mat = l.status === 'construction'
          ? Cesium.Material.fromType('PolylineDash', { color: Cesium.Color.fromCssColorString(col).withAlpha(alpha), dashLength: 22 })
          : Cesium.Material.fromType('Color', { color: Cesium.Color.fromCssColorString(col).withAlpha(alpha) });
        linkLines.add({ positions: Cesium.Cartesian3.fromDegreesArray([l.from.lon, l.from.lat, l.to.lon, l.to.lat]),
          width: l.status === 'operational' ? 2 : 1.5, material: mat, id: { kind: 'link', rec: l } });
        for (const end of [l.from, l.to]) linkPts.add({ position: Cesium.Cartesian3.fromDegrees(end.lon, end.lat, 0),
          pixelSize: 5, color: Cesium.Color.fromCssColorString(col).withAlpha(0.95),
          outlineColor: Cesium.Color.BLACK, outlineWidth: 1, id: { kind: 'link', rec: l } });
      }
    }
    if (state.pipes) {
      pipeLines = prim.add(new Cesium.PolylineCollection());
      pipePts = prim.add(new Cesium.PointPrimitiveCollection());
      for (const l of pipes) {
        const col = PIPE_COLOR[l.kind] || '#C9CFDA';
        const inactive = l.status === 'inactive';
        const mat = inactive
          ? Cesium.Material.fromType('PolylineDash', { color: Cesium.Color.fromCssColorString(col).withAlpha(0.45), dashLength: 22 })
          : Cesium.Material.fromType('Color', { color: Cesium.Color.fromCssColorString(col).withAlpha(0.85) });
        pipeLines.add({ positions: Cesium.Cartesian3.fromDegreesArray([l.from.lon, l.from.lat, l.to.lon, l.to.lat]),
          width: 1.8, material: mat, id: { kind: 'pipe', rec: l } });
        for (const end of [l.from, l.to]) pipePts.add({ position: Cesium.Cartesian3.fromDegrees(end.lon, end.lat, 0),
          pixelSize: 4.5, color: Cesium.Color.fromCssColorString(col).withAlpha(0.9),
          outlineColor: Cesium.Color.BLACK, outlineWidth: 1, id: { kind: 'pipe', rec: l } });
      }
    }
    window.__globeEnergy = { plants: drawn, plantsTotal: plants.length, links: state.links ? links.length : 0, pipes: state.pipes ? pipes.length : 0 };
    applyVisibility();
  }

  /* Zoom gating (the operator item 15): plant points (the globe's ≥1 GW top
     tier of the 34.9k catalog) and plant name labels render only from
     METRO band (B3) down. Interconnector LINES and pipeline LINES —
     including their endpoint dots — are geography, not points: always
     visible at every band (their own toggles still govern them). */
  const zg = b => !window.CIZoom || window.CIZoom.atLeast(b);
  function applyVisibility() {
    const zB3 = zg('B3');
    if (plantPts) plantPts.show = zB3;
    if (plantLbls) plantLbls.show = state.labels && zB3;
    if (viewer) viewer.scene.requestRender();
  }

  function card(html) {
    let el = $('energy-card');
    if (!el) { el = document.createElement('div'); el.id = 'energy-card'; document.body.appendChild(el); }
    el.innerHTML = html + '<button class="ec-x" aria-label="close">✕</button>';
    el.style.display = 'block';
    el.querySelector('.ec-x').addEventListener('click', () => { el.style.display = 'none'; });
  }
  function showPlant(p) {
    card(`<div class="ec-k">POWER PLANT — ${esc((FUEL_LABEL[p.fuel || 'other'] || '').toUpperCase())}</div>` +
      `<div class="ec-t">${esc(p.name)}</div>` +
      `<div class="ec-r">${p.capacityMw != null ? esc(p.capacityMw) + ' MW' : 'capacity not published'}${p.operator ? ' · ' + esc(p.operator) : ''}${p.country ? ' · ' + esc(p.country) : ''}</div>` +
      `<div class="ec-m">WRI Global Power Plant Database · GLOBAL CATALOG</div>`);
  }
  function showLink(l) {
    card(`<div class="ec-k">INTERCONNECTOR — ${esc((l.status || '').toUpperCase())}</div>` +
      `<div class="ec-t">${esc(l.name)}</div>` +
      `<div class="ec-r">${esc(l.from.label)}, ${esc(l.from.country)} → ${esc(l.to.label)}, ${esc(l.to.country)}</div>` +
      `<div class="ec-r">${l.capacityMw != null ? esc(l.capacityMw) + ' MW · ' : ''}${esc(l.kind || '')}${l.note ? ' · ' + esc(l.note) : ''}</div>` +
      `<div class="ec-m">Reference data (${esc(l.src || 'published figures')}) — landing points at published town granularity</div>`);
  }
  function showPipe(l) {
    const cap = l.capacity ? esc(l.capacity.value.toLocaleString('en-US')) + ' ' + esc(l.capacity.unit) : null;
    card(`<div class="ec-k">TRUNK PIPELINE — ${esc((l.status || '').toUpperCase())}</div>` +
      `<div class="ec-t">${esc(l.name)}</div>` +
      `<div class="ec-r">${esc(l.from.label)}, ${esc(l.from.country)} → ${esc(l.to.label)}, ${esc(l.to.country)}</div>` +
      `<div class="ec-r">${cap ? cap + ' · ' : ''}${esc(l.kind || '')} trunk${l.note ? ' · ' + esc(l.note) : ''}</div>` +
      `<div class="ec-m">Reference data (${esc(l.src || 'published figures')}) — endpoints at published terminal granularity</div>`);
  }
  window.__openEnergyCard = kind => {
    if (kind === 'pipe') { const l = pipes.find(x => x.id === 'druzhba') || pipes[0]; if (l) { showPipe(l); return true; } return false; }
    if (kind === 'link') { const l = links.find(x => x.status === 'operational') || links[0]; if (l) { showLink(l); return true; } return false; }
    const p = plants.slice().sort((a, b) => (b.capacityMw || 0) - (a.capacityMw || 0))[0];
    if (p) { showPlant(p); return true; } return false;
  };

  async function load() {
    const st = $('lpe-status');
    try {
      const [pr, lr, tr] = await Promise.all([
        fetch(`/api/energy/plants?minCapacity=${MAJOR_MW}&limit=6000`).then(r => r.json()),
        fetch('/api/energy/interconnectors').then(r => r.json()),
        fetch('/api/energy/pipelines').then(r => r.json()),
      ]);
      plants = pr.plants || []; links = lr.links || []; pipes = tr.links || [];
      const counts = {};
      for (const p of plants) counts[p.fuel || 'other'] = (counts[p.fuel || 'other'] || 0) + 1;
      for (const k of Object.keys(FUEL)) { const el = $('lpe-n-' + k); if (el) el.textContent = counts[k] || 0; }
      const nl = $('lpe-n-links'); if (nl) nl.textContent = links.length;
      const np = $('lpe-n-pipes'); if (np) np.textContent = pipes.length;
      if (st) st.textContent = `${plants.length} plants ≥1 GW · ${links.length} named links · ${pipes.length} trunk pipelines · WRI GPPD + published figures`;
      built = true;
      rebuild();
    } catch (e) {
      if (st) st.textContent = 'energy catalog unreachable — nothing drawn rather than invented';
    }
  }

  function attach(v) {
    if (!v || viewer === v) return;
    viewer = v;
    if (window.CIZoom) window.CIZoom.register('energy', applyVisibility);
    ensureSection();
    const handler = new Cesium.ScreenSpaceEventHandler(v.scene.canvas);
    handler.setInputAction(movement => {
      const picked = v.scene.pick(movement.position);
      const id = picked && picked.id;
      if (!id || typeof id !== 'object') return;
      if (id.kind === 'plant') showPlant(id.rec);
      else if (id.kind === 'link') showLink(id.rec);
      else if (id.kind === 'pipe') showPipe(id.rec);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    load();
  }

  window.GlobeEnergy = { attach };
})();
