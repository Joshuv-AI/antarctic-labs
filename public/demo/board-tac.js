/* TACSYNC DATA LAYERS (restoration lane R-F, 2027-01-01) — T1-A GPS
 * jamming + T2-C night light, in the picks' form, on real data only.
 *
 * T1-A: "GPS jamming" toggle (NEW badge) in the Layers panel + heat on
 * the board + a GNSS JAMMING affected-areas tile (areas, severity
 * chips, report counts, tap-to-fly). Data: GET /api/gnss-jamming —
 * GPSJam's public daily H3 file, aggregated server-side
 * (src/feeds/gpsjam.js). GPSwise's own feed is paid/API-gated, so the
 * source line names what actually feeds the layer. When the payload
 * says connected:false the tile states that in one line and lists NO
 * areas — the mock's numbers (Gdańsk 341 etc.) never render.
 *
 * T2-C: "Night light" toggle (NEW badge), VIIRS glow underlay (NASA
 * GIBS Black Marble WMTS tiles — probed live), the pick's two controls
 * ("Dark enough for NVG ≤ 0.1 LUX" + "Show glow underlay") and the
 * footer line. The NVG lux OUTLINES are gated on a values-bearing
 * VIIRS monthly composite: /api/night-light reports it NOT CONNECTED
 * (NOAA ArcGIS monthly ImageServer 404; EOG ships whole-globe GeoTIFFs,
 * not tiles), so the footer states that instead of a fabricated count
 * and no lux field is synthesized from the glow tiles.
 *
 * Layers-panel integration: board.js re-renders .map-layers wholesale,
 * so this module re-injects its TACSYNC group after every render
 * (MutationObserver) and keeps its own state. Removable: delete this
 * file + board-tac.css + the board.html tags + src/routes-tac.js +
 * src/feeds/gpsjam.js + the tacSegs lines in src/server.js.
 */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = {
    jamOn: false, jamData: null, jamLoading: false,
    nightOn: false, nvg: true, glow: true, nightData: null, nightLoading: false,
  };
  const map = () => window.__boardMap || null;

  /* ---------------- Layers panel injection ---------------- */
  function jamSourceLine() {
    const d = S.jamData;
    if (S.jamLoading) return 'GNSS INTERFERENCE \u00b7 LOADING\u2026<br>Source: GPSJam / public interference reports';
    if (!d) return 'GNSS INTERFERENCE \u00b7 UPDATED DAILY<br>Source: GPSJam / public interference reports';
    if (!d.connected) return 'GNSS INTERFERENCE \u00b7 SOURCE NOT CONNECTED<br>Source: GPSJam / public interference reports';
    return 'GNSS INTERFERENCE \u00b7 UPDATED DAILY \u00b7 ' + esc(d.date || '') + '<br>Source: GPSJam / public interference reports';
  }
  function nightSourceLine() {
    const d = S.nightData;
    let h = 'AMBIENT LIGHT ESTIMATE \u00b7 VIIRS MONTHLY COMPOSITE<br>';
    if (d && d.glow && d.glow.connected) h += 'Glow underlay: VIIRS Black Marble nightly mosaic (NASA GIBS). ';
    h += 'Ground lux is an estimate, not a sensor reading.';
    if (d && d.nvg && !d.nvg.connected) h += '<br>NVG outlines: not connected \u2014 no values-bearing VIIRS tile service is reachable.';
    return h;
  }
  function sectionHtml() {
    return '<div class="ml-group">TACSYNC</div>' +
      '<label class="ml-row' + (S.jamOn ? '' : ' off') + '"><input type="checkbox" data-tac="jam" ' + (S.jamOn ? 'checked' : '') + '>' +
      '<span class="ml-ic" style="background:#FF2E8F"></span><span class="ml-name">GPS jamming</span>' +
      '<span class="tac-new">NEW</span><span class="ml-count">' + (S.jamData && S.jamData.connected ? S.jamData.areas.length + ' areas' : '') + '</span></label>' +
      '<div class="tac-src">' + jamSourceLine() + '</div>' +
      '<label class="ml-row' + (S.nightOn ? '' : ' off') + '"><input type="checkbox" data-tac="night" ' + (S.nightOn ? 'checked' : '') + '>' +
      '<span class="ml-ic" style="background:#E8B33C"></span><span class="ml-name">Night light</span>' +
      '<span class="tac-new">NEW</span><span class="ml-count"></span></label>' +
      (S.nightOn ? '<div class="tac-controls">' +
        '<label class="tac-ctl"><input type="checkbox" data-tac="nvg" ' + (S.nvg ? 'checked' : '') + '><span>Dark enough for NVG</span><span class="tac-lux">\u2264 0.1 LUX</span></label>' +
        '<label class="tac-ctl"><input type="checkbox" data-tac="glow" ' + (S.glow ? 'checked' : '') + '><span>Show glow underlay</span></label>' +
        '</div>' : '') +
      '<div class="tac-src">' + nightSourceLine() + '</div>';
  }
  function inject() {
    const ctl = document.querySelector('.map-layers');
    if (!ctl || ctl.querySelector('[data-tac="jam"]')) return;
    const host = document.createElement('div');
    host.className = 'tac-group';
    host.innerHTML = sectionHtml();
    const foot = ctl.querySelector('.ml-foot');
    if (foot) ctl.insertBefore(host, foot); else ctl.appendChild(host);
    const jam = host.querySelector('[data-tac="jam"]');
    jam.onchange = () => { S.jamOn = jam.checked; onJamToggle(); refreshSection(); };
    const night = host.querySelector('[data-tac="night"]');
    night.onchange = () => { S.nightOn = night.checked; onNightToggle(); refreshSection(); };
    const nvg = host.querySelector('[data-tac="nvg"]');
    if (nvg) nvg.onchange = () => { S.nvg = nvg.checked; paintNightFoot(); };
    const glow = host.querySelector('[data-tac="glow"]');
    if (glow) glow.onchange = () => { S.glow = glow.checked; applyNightLayers(); };
  }
  function refreshSection() {
    const host = document.querySelector('.tac-group');
    if (host) host.remove();
    inject();
  }
  const obs = new MutationObserver(() => inject());
  function boot() {
    obs.observe(document.body, { childList: true, subtree: true });
    inject();
  }

  /* ---------------- T1-A jamming: heat + tile ---------------- */
  async function loadJam() {
    if (S.jamData || S.jamLoading) return;
    S.jamLoading = true; refreshSection(); paintJamTile();
    try { S.jamData = await (await fetch('/api/gnss-jamming')).json(); }
    catch (e) { S.jamData = { connected: false, error: e.message, areas: [], cells: [] }; }
    S.jamLoading = false;
    if (S.jamOn) { applyJamLayers(); }
    refreshSection(); paintJamTile();
  }
  function onJamToggle() {
    if (S.jamOn) { loadJam(); applyJamLayers(); paintJamTile(); }
    else { applyJamLayers(); paintJamTile(); }
  }
  function jamGeoJson() {
    const feats = [];
    for (const c of (S.jamData && S.jamData.cells) || []) {
      if (!c.boundary) continue;
      feats.push({ type: 'Feature', properties: { severity: c.severity, bad: c.bad },
        geometry: { type: 'Polygon', coordinates: [[...c.boundary, c.boundary[0]]] } });
    }
    return { type: 'FeatureCollection', features: feats };
  }
  function applyJamLayers() {
    const m = map(); if (!m) return;
    const want = S.jamOn && S.jamData && S.jamData.connected;
    try {
      if (want) {
        const data = jamGeoJson();
        if (m.getSource('tac-jam')) m.getSource('tac-jam').setData(data);
        else m.addSource('tac-jam', { type: 'geojson', data });
        if (!m.getLayer('tac-jam-fill')) {
          m.addLayer({ id: 'tac-jam-fill', type: 'fill', source: 'tac-jam', paint: {
            'fill-color': ['match', ['get', 'severity'], 'SEVERE', '#FF2E8F', 'MODERATE', '#FF7A29', '#E8B33C'],
            'fill-opacity': ['match', ['get', 'severity'], 'SEVERE', 0.5, 'MODERATE', 0.38, 0.22] } });
        }
        m.setLayoutProperty('tac-jam-fill', 'visibility', 'visible');
      } else if (m.getLayer('tac-jam-fill')) {
        m.setLayoutProperty('tac-jam-fill', 'visibility', 'none');
      }
    } catch (e) { /* layer degrades silently; the tile still carries the data */ }
  }
  function sevChip(sev) { return '<span class="tac-sev ' + esc(String(sev || 'LOW').toLowerCase()) + '">' + esc(sev || 'LOW') + '</span>'; }
  function paintJamTile() {
    let tile = document.getElementById('tac-jam-tile');
    if (!S.jamOn) { if (tile) tile.hidden = true; return; }
    if (!tile) {
      tile = document.createElement('aside');
      tile.id = 'tac-jam-tile';
      tile.className = 'tac-tile';
      document.body.appendChild(tile);
    }
    tile.hidden = false;
    const d = S.jamData;
    let h = '<div class="tac-tile-head"><span>GNSS JAMMING</span><span class="tac-tile-meta">' +
      (d && d.connected ? 'GLOBAL \u00b7 ' + esc(d.date || '') : '') + '</span></div>';
    if (S.jamLoading || !d) h += '<div class="tac-tile-note">Loading the daily interference file\u2026</div>';
    else if (!d.connected) h += '<div class="tac-tile-note">Source not connected \u2014 GPSJam / public interference reports did not answer. No areas are shown, and none are invented.</div>';
    else {
      h += '<div class="tac-tile-sub">AFFECTED AREAS \u00b7 TAP TO FLY</div>';
      if (!d.areas.length) h += '<div class="tac-tile-note">No area clears the reporting floor in the ' + esc(d.date || '') + ' file.</div>';
      for (const a of d.areas) {
        h += '<button type="button" class="tac-area" data-lat="' + a.lat + '" data-lon="' + a.lon + '">' +
          '<span class="tac-area-main"><span class="tac-area-name">' + esc(a.name) + ' ' + sevChip(a.severity) + '</span>' +
          '<span class="tac-area-sub">' + a.lat.toFixed(2) + '\u00b0, ' + a.lon.toFixed(2) + '\u00b0 \u00b7 ' + a.cells + ' cells \u00b7 ' + Math.round(a.share * 100) + '% of aircraft reporting low accuracy</span></span>' +
          '<span class="tac-area-count">' + a.reports + '<small>REPORTS \u00b7 24 H</small></span></button>';
      }
      h += '<div class="tac-tile-note">' + esc(d.note || '') + '</div>';
    }
    tile.innerHTML = h;
    for (const el of tile.querySelectorAll('.tac-area')) el.onclick = () => {
      const m = map(); if (!m) return;
      const o = { center: [parseFloat(el.dataset.lon), parseFloat(el.dataset.lat)], zoom: Math.max(m.getZoom(), 6), duration: 900 };
      if (window.CrucixJump) window.CrucixJump.gatedFlyTo(m, o); else m.flyTo(o);
    };
  }

  /* ---------------- T2-C night light ---------------- */
  async function loadNight() {
    if (S.nightData || S.nightLoading) return;
    S.nightLoading = true;
    try { S.nightData = await (await fetch('/api/night-light')).json(); }
    catch (e) { S.nightData = { glow: { connected: false }, nvg: { connected: false, reason: 'Layer descriptor unreachable: ' + e.message } }; }
    S.nightLoading = false;
    applyNightLayers(); paintNightFoot(); refreshSection();
  }
  function onNightToggle() {
    if (S.nightOn) { loadNight(); applyNightLayers(); paintNightFoot(); }
    else { applyNightLayers(); paintNightFoot(); }
  }
  function applyNightLayers() {
    const m = map(); if (!m) return;
    const d = S.nightData;
    const wantGlow = S.nightOn && S.glow && d && d.glow && d.glow.connected && d.glow.tiles;
    try {
      if (wantGlow) {
        if (!m.getSource('tac-viirs')) {
          m.addSource('tac-viirs', { type: 'raster', tiles: [d.glow.tiles], tileSize: 256,
            attribution: 'Night lights: VIIRS / NOAA \u00b7 NASA GIBS Black Marble' });
        }
        if (!m.getLayer('tac-viirs-glow')) {
          const firstSymbol = (m.getStyle().layers || []).find(l => l.type === 'symbol');
          m.addLayer({ id: 'tac-viirs-glow', type: 'raster', source: 'tac-viirs',
            paint: { 'raster-opacity': 0.85 } }, firstSymbol && firstSymbol.id);
        }
        m.setLayoutProperty('tac-viirs-glow', 'visibility', 'visible');
      } else if (m.getLayer('tac-viirs-glow')) {
        m.setLayoutProperty('tac-viirs-glow', 'visibility', 'none');
      }
    } catch (e) { /* glow degrades silently; panel states the source */ }
  }
  function paintNightFoot() {
    let foot = document.getElementById('tac-night-foot');
    if (!S.nightOn || !S.nvg) { if (foot) foot.hidden = true; return; }
    if (!foot) {
      foot = document.createElement('div');
      foot.id = 'tac-night-foot';
      foot.className = 'tac-night-foot';
      document.body.appendChild(foot);
    }
    foot.hidden = false;
    const d = S.nightData;
    if (d && d.nvg && !d.nvg.connected) {
      foot.innerHTML = '<b>NVG-OK areas in view: not available</b> \u2014 the VIIRS monthly composite values are not connected, so no area is outlined and no lux is estimated from the glow tiles.';
    } else if (d && d.nvg && d.nvg.connected) {
      foot.innerHTML = '<b>NVG outlines on</b> \u2014 areas at or under ' + esc(String(d.nvg.thresholdLux)) + ' lux est. are outlined in teal.';
    } else {
      foot.innerHTML = 'Loading the night-light layer state\u2026';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CITacLayers = { state: S, loadJam, loadNight, applyJamLayers, applyNightLayers, paintJamTile, paintNightFoot };
})();
