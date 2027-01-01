/* Crucix / Central Intelligence — surface. Vanilla JS, no build step.
   Every rendered value traces to /api/snapshot or /api/stage fields. */
'use strict';
const $ = s => document.querySelector(s);
/* HOME (item 23, 2026-12-30): a per-user setting (CIHome, home-setting.js),
   NOT a shipped constant. Null until the user sets one; the operator edition
   seeds the home area via /api/health (src/home.js), public installs seed nothing.
   Every use below is null-guarded: no home -> no marker, label, rings or
   distance readout. */
let HOME = (window.CIHome && CIHome.get()) || null;
if (window.CIHome) CIHome.onChange(h => { HOME = h; globeRenderKey = null; renderGlobeEntities(); drawGlobe(); updateReadout(); });
const SELFTEST = new URLSearchParams(location.search).has('selftest');
const state = {
  snap: null, stage: { focus: null, highlightEventId: null, hiddenDomains: [], presentedTiles: [], seq: 0, working: null },
  lastStageSeq: null, /* stage contract v2: last applied seq; stale/out-of-order events are ignored */
  stageFocusSeen: false, fitted: false, es: null, esBackoff: 1000, lastOkAt: 0,
  layersOn: { events: true, clusters: true, routes: true, aircraft: true, civilAircraft: false, posture: true, graticule: true }, /* CALM DEFAULTS (Dec 28, the operator 1:14 PM): core event indicators + mil air + routes ON; civil air OFF. Operator toggles are client-local state and win once touched. */
  userHiddenDomains: new Set(), userHiddenSources: new Set(), userHiddenSevs: new Set(), /* advanced layers panel, client-local */
  tileEls: new Map(), /* tileId -> {el, sig} */
  tileActed: new Set(), /* tileIds whose one-shot map/dossier action already fired */
  pendingHighlight: null, pendingDossiers: new Set(),
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;
function sevNorm(sev){
  if (typeof sev === 'number') return sev >= 80 ? 'critical' : sev >= 70 ? 'high' : sev >= 40 ? 'medium' : 'low';
  const s = String(sev || '').toLowerCase();
  if (s.includes('crit')) return 'critical'; if (s.includes('high')) return 'high';
  if (s.includes('med')) return 'medium'; if (s.includes('low')) return 'low'; return 'none';
}
function fmtTime(iso){ const d = new Date(iso); if (isNaN(d)) return '--:--'; return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', hour12:false}); }
function fmtTimeS(iso){ const d = new Date(iso); if (isNaN(d)) return '—'; return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false}); }
function ageStr(iso){ if(!iso) return '—'; const s = Math.max(0,(Date.now()-new Date(iso).getTime())/1000); if(isNaN(s)) return '—'; if(s<60) return Math.floor(s)+'s'; if(s<3600) return Math.floor(s/60)+'m'; return Math.floor(s/3600)+'h'; }
function bearingTo(from, to){ const r=Math.PI/180, y=Math.sin((to.lon-from.lon)*r)*Math.cos(to.lat*r), x=Math.cos(from.lat*r)*Math.sin(to.lat*r)-Math.sin(from.lat*r)*Math.cos(to.lat*r)*Math.cos((to.lon-from.lon)*r); return (Math.atan2(y,x)/r+360)%360; }
/* P-05 marker grammar: fill = SEVERITY only (domain colour on a dot is noise at world zoom).
   Glacier is the UI/data accent; Aurora is healthy-only. */
const SEV_FILL = { critical:'#FF2E2E', high:'#FF7A29', medium:'#E8B33C', low:'rgba(127,206,240,.45)', none:'rgba(138,146,156,.5)' };
const GLACIER = '#7FCEF0';
function haversineKm(aLat,aLon,bLat,bLon){ if(aLat==null||bLat==null) return null; const R=6371,d=Math.PI/180; const dLat=(bLat-aLat)*d,dLon=(bLon-aLon)*d; const h=Math.sin(dLat/2)**2+Math.cos(aLat*d)*Math.cos(bLat*d)*Math.sin(dLon/2)**2; return 2*R*Math.asin(Math.sqrt(h)); }
/* Field-name semantics: domains LISTED in hiddenDomains are hidden, all others shown.
   (Amendment prose said "other domains are hidden" — that contradicts the field name;
   flagged in the build report. Flip this one function if the server means the opposite.) */
/* Effective domain visibility = stage-hidden ∪ user-hidden (panel). Stage changes
   never touch user choices and vice versa. */
function domainVisible(d){ const hd = state.stage.hiddenDomains || []; return !hd.includes(d) && !state.userHiddenDomains.has(d); }
function sourceVisible(id){ return !id || !state.userHiddenSources.has(id); }
function sevVisible(sev){ return !state.userHiddenSevs.has(sevNorm(sev)); }
function eventVisible(ev){ return domainVisible(ev.domain) && sourceVisible(ev.source) && sevVisible(ev.severity); }

/* ---------- Map (MapLibre GL + Protomaps PMTiles vector basemap) ----------
   Ported from Leaflet 1:1: same overlays, classes, popups and zoom-tier logic.
   Zoom numbers shift by -1 vs Leaflet (same ground scale): Leaflet z5 home view
   is MapLibre z4, Leaflet tiers z<=3 / z4-5 / z>=6 become ML z<=2 / z3-4 / z>=5.
   Center/coordinate order is [lon, lat] everywhere below. */
const pmtilesProtocol = new pmtiles.Protocol();
maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile);
let map = null, mapReady = false;
const markerSets = { events: new Set(), clusters: new Set(), aircraft: new Set() };
function clearMarkerSet(set){ set.forEach(m => { try{ m.remove(); }catch(_){} }); set.clear(); }
function elFromHTML(html){ const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function flyToLL(lat, lon, zoom){
  if (cesiumViewer && window.Cesium){
    /* UI-3 FLYTO-PATCH (UI-2 adoption, 2026-12-31): the fixed 1.6s becomes
       CIFly's distance-scaled duration law, origin = current camera. */
    let dur = 1.6;
    if (window.CIFly){ try{ const pc = cesiumViewer.camera.positionCartographic; if (pc) dur = Math.max(0.6, CIFly.durationForKm(CIFly.havKm(Cesium.Math.toDegrees(pc.latitude), Cesium.Math.toDegrees(pc.longitude), lat, lon)) / 1000); }catch(_){} }
    cesiumViewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, 2800000), duration: dur });
    return;
  }
  if (mapReady && map){ if (window.CIFly) CIFly.to(map, { center: [lon, lat], zoom }); else map.flyTo({ center: [lon, lat], zoom }); }
}
/* View center for the chrome (locator, readout, compass): the globe camera
   when it exists, else the home setting, else a neutral world center.
   The flat parent map is gone (Dec 28 reversal). */
function getViewCenter(){
  if (cesiumViewer && window.Cesium){
    const c = cesiumViewer.camera.positionCartographic;
    if (c) return { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), height: c.height };
  }
  if (map){ const c = map.getCenter(); return { lat: c.lat, lon: c.lng, height: null }; }
  return HOME ? { lat: HOME.lat, lon: HOME.lon, height: null } : { lat: 20, lon: 0, height: null };
}
/* Phase D posture fills: country polygons colored by the maintained posture from
   /api/postures (computed board, never hand-set). Geometry: /assets/countries.geojson.
   MapLibre cannot restyle per-feature from JS like L.geoJSON setStyle, so the
   joined status/stress are precomputed onto each feature as properties and the
   layers style off them with match expressions built from POSTURE_STYLE. */
const POSTURE_STYLE = {
  'at-war':          { color:'#FF2E2E', fillColor:'#FF2E2E', fillOpacity:0.34, weight:1 },
  'regional-war':    { color:'#FF5A3C', fillColor:'#FF5A3C', fillOpacity:0.26, weight:1 },
  'civil-war':       { color:'#C04DF0', fillColor:'#C04DF0', fillOpacity:0.28, weight:1 },
  'involved-limited':{ color:'#FF7A29', fillColor:'#FF7A29', fillOpacity:0.20, weight:0.7 },
  'internal-unrest': { color:'#E8B33C', fillColor:'#E8B33C', fillOpacity:0.18, weight:0.7 },
  'heating-up':      { color:'#7FCEF0', fillColor:'#7FCEF0', fillOpacity:0.13, weight:0.6 },
  'stable':          { color:'rgba(127,206,240,.18)', fillColor:'#7FCEF0', fillOpacity:0.03, weight:0.4 },
};
let countriesGJ = null, postureByName = {}, postureFetchedAt = 0;
function postureFC(){
  if (!countriesGJ) return { type:'FeatureCollection', features: [] };
  return { type:'FeatureCollection', features: countriesGJ.features.map(f => {
    const p = postureByName[f.properties.name];
    return { type:'Feature', geometry: f.geometry, properties: { name: f.properties.name, status: p ? p.status : 'stable', stress: p && p.stressFlag ? 1 : 0 } };
  })};
}
function postureMatch(prop){
  const expr = ['match', ['get','status']];
  for (const [k, v] of Object.entries(POSTURE_STYLE)) expr.push(k, v[prop]);
  expr.push(POSTURE_STYLE.stable[prop]);
  return expr;
}
function addOverlayLayers(){
  /* z-order bottom -> top: posture fills, connections, graticule (all above the
     basemap style layers, below the DOM markers) */
  map.addSource('posture', { type:'geojson', data: postureFC() });
  map.addLayer({ id:'posture-fill', type:'fill', source:'posture',
    paint:{ 'fill-color': postureMatch('fillColor'), 'fill-opacity': postureMatch('fillOpacity') } });
  map.addLayer({ id:'posture-line', type:'line', source:'posture', filter:['!=', ['get','stress'], 1],
    paint:{ 'line-color': postureMatch('color'), 'line-width': postureMatch('weight') } });
  /* stress = dashed, heavier outline (Leaflet dashArray '3 3' + weight>=1.4);
     line-dasharray is not data-driven in MapLibre, so stress gets its own layer */
  map.addLayer({ id:'posture-line-stress', type:'line', source:'posture', filter:['==', ['get','stress'], 1],
    paint:{ 'line-color': postureMatch('color'), 'line-width': ['max', postureMatch('weight'), 1.4], 'line-dasharray': [2, 2] } });
  map.on('click', 'posture-fill', e => {
    const name = e.features && e.features[0] && e.features[0].properties.name; if (!name) return;
    const p = postureByName[name];
    new maplibregl.Popup({ closeButton: true, maxWidth: '300px' }).setLngLat(e.lngLat)
      .setHTML(`<b>${esc(name)}</b><br>${p ? `Posture: <b>${esc(p.status)}</b>${p.stressFlag ? ' · economic stress' : ''}<br>${esc(p.rule || '')}` : 'No fused evidence in the current window — no posture computed.'}`)
      .addTo(map);
  });
  map.on('mouseenter', 'posture-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'posture-fill', () => { map.getCanvas().style.cursor = ''; });
  map.addSource('connections', { type:'geojson', data:{ type:'FeatureCollection', features: [] } });
  map.addLayer({ id:'conn-glow', type:'line', source:'connections', filter:['==', ['get','top'], 1],
    paint:{ 'line-color': GLACIER, 'line-width': 6, 'line-opacity': 0.28 } });
  map.addLayer({ id:'conn-line', type:'line', source:'connections',
    paint:{ 'line-color': GLACIER,
      'line-width': ['case', ['==', ['get','top'], 1], 2.5, 1.25],
      'line-opacity': ['case', ['==', ['get','top'], 1], 1, ['==', ['get','offView'], 1], 0.18, 0.38] } });
  map.on('click', 'conn-line', e => {
    const idx = e.features && e.features[0] && e.features[0].properties.idx;
    const c = (state._conns || [])[idx]; if (!c) return;
    showDetail(); setScoreChip(c.score, sevNorm(c.severity)); $('#d-title').textContent = 'Connection';
    $('#d-meta').innerHTML = `SCORE <span class="mono">${num(c.score) ?? '—'}</span> · SEVERITY ${esc(String(c.severity ?? '—').toUpperCase())}`;
    $('#d-summary').textContent = c.text || '—'; $('#d-breakdown-wrap').style.display = 'none'; $('#d-url').hidden = true; $('#d-extra').textContent = '';
  });
  map.on('mouseenter', 'conn-line', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'conn-line', () => { map.getCanvas().style.cursor = ''; });
  /* P-07.4 graticule at world zoom only: 20-degree lines, Glacier 5% — real cartography */
  const grat = [];
  for (let lat = -60; lat <= 60; lat += 20) grat.push({ type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates: [[-180, lat], [180, lat]] } });
  for (let lon = -180; lon < 180; lon += 20) grat.push({ type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates: [[lon, -80], [lon, 80]] } });
  map.addSource('graticule', { type:'geojson', data:{ type:'FeatureCollection', features: grat } });
  map.addLayer({ id:'graticule', type:'line', source:'graticule', layout:{ visibility:'none' },
    paint:{ 'line-color': GLACIER, 'line-width': 1, 'line-opacity': 0.05 } });
  applyPostureVisibility();
}
function applyPostureVisibility(){
  if (!mapReady || !map) return;
  const v = state.layersOn.posture ? 'visible' : 'none';
  for (const id of ['posture-fill', 'posture-line', 'posture-line-stress'])
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
}
async function loadPostureFills(){
  try{
    countriesGJ = await (await fetch('/assets/countries.geojson')).json();
    if (mapReady && map && map.getSource('posture')) map.getSource('posture').setData(postureFC());
    refreshPostureFills(true);
  }catch(e){ /* fills are additive — the board works without them */ }
}
async function refreshPostureFills(force){
  if (!countriesGJ) return; const now = Date.now(); if (!force && now - postureFetchedAt < 30000) return; postureFetchedAt = now;
  try{ const j = await (await fetch('/api/postures', {cache:'no-store'})).json();
    postureByName = {}; for (const c of (j.countries || [])) postureByName[c.country] = { status: c.effectiveStatus, stressFlag: !!(c.stress && c.stress.flag), rule: c.rule };
    if (mapReady && map && map.getSource('posture')) map.getSource('posture').setData(postureFC());
  }catch(e){ /* keep last good fills */ }
}
loadPostureFills();
let focusRing = null;
const eventMarkers = new Map(); /* event id -> marker */

/* Compass widget REMOVED (the operator, Dec 28 3:12 AM — the top-left cluster
   does not carry into the new UI). The SVG-driving code stays, null-guarded,
   so nothing else in this file changes; the region/coordinate readout moved
   into the topbar sub-line (same element ids, still updated below). */
(function(){ const g = $('#compass-ticks'); if (!g) return; let s=''; for(let a=0;a<360;a+=30){ const r1=a%90===0?46:50, x1=60+r1*Math.sin(a*Math.PI/180), y1=60-r1*Math.cos(a*Math.PI/180), x2=60+54*Math.sin(a*Math.PI/180), y2=60-54*Math.cos(a*Math.PI/180); s+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;} g.innerHTML=s; })();
function updateCompass(){
  const needle = $('#needle'), tick = $('#home-tick');
  if (needle) needle.setAttribute('transform','rotate(0 60 60)'); /* globe heading is north-up: needle = true north */
  if (!tick) return;
  if (!HOME) return; /* no home set — no home tick to point anywhere */
  const vc = getViewCenter(), c = { lat: vc.lat, lng: vc.lon }, b = bearingTo({lat:c.lat, lon:c.lng}, HOME);
  tick.setAttribute('transform',`rotate(${b.toFixed(1)} 60 60)`);
}
/* (the flat parent's move/zoom hooks died with it; the globe camera moveEnd
   listener registered in showGlobe drives the same chrome updates) */

/* ---------- P-02 view-aware location readout ---------- */
const VIEW_BOXES = [
  ['FLORIDA WATCH', 24.5, 31.2, -87.6, -79.8], ['US SOUTHEAST', 24.5, 37.5, -92, -75], ['US EAST', 24.5, 47.5, -80, -66],
  ['CENTRAL AMERICA / CARIBBEAN', 5, 25, -92, -60], ['SOUTH AMERICA', -35, 5, -80, -50], ['EUROPE', 35, 60, -10, 32],
  ['AFRICA', -12, 35, -18, 52], ['MIDDLE EAST', 12, 42, 32, 63], ['SOUTH ASIA', 5, 37, 60, 98],
  ['EAST ASIA', 18, 54, 98, 142], ['OCEANIA', -48, -10, 112, 180], ['NORTH AMERICA', 15, 55, -128, -60],
  ['NORTH ATLANTIC', 20, 55, -60, -10], ['SOUTH ATLANTIC', -35, 5, -50, 15], ['PACIFIC', -35, 35, 142, -150],
];
function fmtCoord(lat, lon){
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
}
function updateReadout(){
  const vc = getViewCenter();
  const c = { lat: vc.lat, lng: vc.lon };
  const z = vc.height ? Math.max(0, Math.round(Math.log2(24000000 / vc.height))) : (map ? Math.round(map.getZoom()) : 0);
  let label = 'GLOBAL';
  if (z > 2){
    for (const [name, mnLat, mxLat, mnLon, mxLon] of VIEW_BOXES){
      const inLon = mnLon <= mxLon ? (c.lng >= mnLon && c.lng <= mxLon) : (c.lng >= mnLon || c.lng <= mxLon);
      if (c.lat >= mnLat && c.lat <= mxLat && inLon){ label = name; break; }
    }
  }
  if (state.focusLabel && Date.now() < (state.focusLabelUntil || 0)) label = 'FOCUS · ' + state.focusLabel.toUpperCase();
  $('#top-region').textContent = label;
  $('#view-coords').textContent = `${fmtCoord(c.lat, c.lng)} · Z${z}`;
  const dist = HOME ? haversineKm(c.lat, c.lng, HOME.lat, HOME.lon) : null;
  const he = $('#home-extra'); /* element left with the removed compass cluster */
  if (he) he.textContent = (dist != null && dist > 5)
    ? ` · ${Math.round(dist).toLocaleString('en-US')} KM · ${String(Math.round(bearingTo({lat:c.lat, lon:c.lng}, HOME))).padStart(3, '0')}°`
    : '';
}
let readoutTimer = null;
function onMapMoveEnd(){ clearTimeout(readoutTimer); readoutTimer = setTimeout(()=>{ updateReadout(); drawGlobe(); }, 150); }

/* ---------- P-08 locator dot-globe ---------- */
let landBits = null;
function decodeLandmask(){
  if (landBits || !window.__LANDMASK) return landBits;
  try {
    const bin = atob(window.__LANDMASK.b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    landBits = arr;
  } catch { landBits = null; }
  return landBits;
}
function ortho(lat, lon, lat0, lon0){
  const r = Math.PI / 180, phi = lat * r, phi0 = lat0 * r, dl = (lon - lon0) * r;
  const cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(dl);
  if (cosc < 0) return null;
  return { x: Math.cos(phi) * Math.sin(dl), y: Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(dl), cosc };
}
function drawGlobe(){
  const cv = $('#globe'); if (!cv) return;
  const bits = decodeLandmask(); if (!bits) return;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const S = 132, C = S / 2, R = 62;
  ctx.clearRect(0, 0, S, S);
  const vc = getViewCenter(), lat0 = vc.lat, lon0 = vc.lon;
  const M = window.__LANDMASK;
  ctx.fillStyle = 'rgba(127,206,240,.55)';
  for (let row = 0; row < M.h; row++){
    const lat = 90 - (row + 0.5) * (180 / M.h);
    for (let col = 0; col < M.w; col++){
      const i = row * M.w + col;
      if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
      const lon = -180 + (col + 0.5) * (360 / M.w);
      const p = ortho(lat, lon, lat0, lon0); if (!p) continue;
      ctx.globalAlpha = p.cosc < 0.25 ? 0.3 : 0.85;
      ctx.fillRect(C + p.x * R - 0.8, C - p.y * R - 0.8, 1.6, 1.6);
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(127,206,240,.4)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.stroke();
  const snap = state.snap;
  if (snap){
    for (const e of (snap.events || [])){
      if (num(e.lat) == null || (num(e.score) ?? 0) < 40) continue;
      const p = ortho(e.lat, e.lon, lat0, lon0); if (!p) continue;
      ctx.fillStyle = SEV_FILL[sevNorm(e.severity)] || SEV_FILL.none;
      ctx.fillRect(C + p.x * R - 1, C - p.y * R - 1, 2, 2);
    }
    const top = [...(snap.alerts || [])].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0))[0];
    if (top && num(top.lat) != null){ const p = ortho(top.lat, top.lon, lat0, lon0); if (p){ ctx.fillStyle = '#FF2E2E'; ctx.fillRect(C + p.x * R - 1.5, C - p.y * R - 1.5, 3, 3); } }
  }
  const hp = HOME ? ortho(HOME.lat, HOME.lon, lat0, lon0) : null;
  if (hp){ ctx.strokeStyle = '#34E0C8'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(C + hp.x * R, C - hp.y * R, 3, 0, Math.PI * 2); ctx.stroke(); }
}

/* ---------- Detail / evidence panel ---------- */
function closeDetail(){ $('#detail-panel').hidden = true; document.body.classList.remove('detail-open'); }
$('#detail-close').addEventListener('click', closeDetail);
document.addEventListener('keydown', e => { if (e.key === 'Escape'){ closeDetail(); closeLayersPanel(); } });
function showDetail(){ closeLayersPanel(); if (window.CICloseToday) window.CICloseToday(); $('#detail-panel').hidden = false; document.body.classList.add('detail-open'); }
function setScoreChip(score, sev){
  const chip = $('#d-score-chip');
  if (num(score) == null){ chip.hidden = true; return; }
  chip.hidden = false; chip.className = 'd-score-chip sev-' + sev; chip.textContent = 'SCORE ' + score;
}
function openEventDetail(ev){
  if(!ev) return;
  showDetail();
  $('#d-title').textContent = ev.title || '(untitled event)';
  const sev = sevNorm(ev.severity);
  setScoreChip(ev.score, sev);
  const corr = ev.corroborators || [];
  $('#d-meta').innerHTML =
    `<span class="sev sev-${sev}">${esc(String(ev.severity ?? '—').toUpperCase())}</span> · SCORE <span class="mono">${num(ev.score) ?? '—'}</span><br>` +
    `SOURCE ${esc(ev.source || '—')}${ev.attribution ? ' · ' + esc(ev.attribution) : ''}<br>` +
    `TIME ${esc(ev.time ? fmtTimeS(ev.time) + ' · ' + new Date(ev.time).toLocaleDateString() : '—')}` +
    `${ev.region ? '<br>REGION ' + esc(ev.region) : ''}${ev.domain ? ' · DOMAIN ' + esc(ev.domain).toUpperCase() : ''}` +
    `${ev.country ? '<br>COUNTRY ' + esc(ev.country) + (ev.countryVia ? ' (via ' + esc(ev.countryVia) + ')' : '') : ''}` +
    `${corr.length ? '<br>CORROBORATED BY ' + esc(corr.join(', ').toUpperCase()) : ''}` +
    `${ev.alertWhy ? '<br>ALERT BECAUSE ' + esc(ev.alertWhy) : ''}`;
  $('#d-summary').textContent = ev.summary || 'No summary provided by source.';
  const bd = ev.scoreBreakdown, wrap = $('#d-breakdown-wrap');
  if (bd && typeof bd === 'object'){
    wrap.style.display = '';
    /* P-10: breakdown as bars scaled to each component's maximum */
    const rows = [
      { name:'Base', val: num(bd.base), max: 90, text: num(bd.base) ?? '—' },
      { name:'Recency', val: num(bd.recency), max: 1, text: num(bd.recency) != null ? '×' + Number(bd.recency).toFixed(2) : '—' },
      { name:'Corroboration', val: num(bd.corroboration), max: 24, text: num(bd.corroboration) ?? '—' },
      { name:'Local', val: num(bd.local), max: 30, text: num(bd.local) ?? '—', hot: (num(bd.local) || 0) > 0 },
    ];
    $('#d-breakdown').innerHTML = rows.map(r =>
      `<div class="bd-row"><span class="bd-name">${r.name}</span><span class="bd-track"><div class="bd-fill${r.hot ? ' local-hot' : ''}" style="width:${r.val == null ? 0 : Math.max(0, Math.min(100, r.val / r.max * 100)).toFixed(1)}%"></div></span><span class="bd-val">${esc(r.text)}</span></div>`).join('');
    $('#d-score').innerHTML = `${num(ev.score) ?? '—'}<small>TOTAL SCORE</small>`;
  } else { wrap.style.display=''; $('#d-breakdown').innerHTML = '<div class="bd-row"><span class="bd-name">Breakdown</span><span class="bd-val">n/a</span></div>'; $('#d-score').textContent=''; }
  /* P-09 honesty line: a wedged alert's wedge encodes location only */
  const wedged = [...(state.snap ? state.snap.alerts || [] : [])].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0)).slice(0,2).some(a=>a.id===ev.id);
  $('#d-extra').textContent = wedged ? 'WEDGE = LOCATION ONLY — SOURCE PROVIDES NO BEARING' : '';
  const a = $('#d-url'); if (ev.url){ a.href = ev.url; a.hidden = false; } else a.hidden = true;
}
function openClusterDetail(cl, events){
  showDetail();
  setScoreChip(cl.topScore, sevNorm(cl.topSeverity));
  $('#d-title').textContent = cl.title || 'Cluster';
  $('#d-meta').innerHTML = `<span class="sev sev-${sevNorm(cl.topSeverity)}">${esc(String(cl.topSeverity ?? '—').toUpperCase())}</span> · TOP SCORE <span class="mono">${num(cl.topScore) ?? '—'}</span><br>COUNT ${cl.count ?? '—'}<br>DOMAINS ${esc((cl.domains||[]).join(', ') || '—')}<br>SOURCES ${esc((cl.sources||[]).join(', ') || '—')}`;
  $('#d-summary').textContent = events && events.length ? events.slice(0,5).map(e=>e.title).join(' · ') : 'No member events in snapshot.';
  $('#d-breakdown-wrap').style.display = 'none'; $('#d-url').hidden = true; $('#d-extra').textContent = '';
}
function openPlaceDetail(d){
  showDetail();
  setScoreChip(null, 'none');
  $('#d-title').textContent = (d.place ? d.place.name : 'Place') + ' — place dossier';
  const c = d.counts || {};
  const chg = w => { const o = d.changed && d.changed[w]; if (!o) return '—'; return `${o.new ?? 0} NEW${o.escalated ? ' · ' + o.escalated + ' ESCALATED' : ''}`; };
  $('#d-meta').innerHTML =
    `EVENTS <span class="mono">${c.events ?? '—'}</span> · ALERTS <span class="mono">${c.alerts ?? '—'}</span> · MAPPED <span class="mono">${c.mapped ?? '—'}</span><br>` +
    `CHANGED 24H <span class="mono">${chg('last24h')}</span> · 7D <span class="mono">${chg('last7d')}</span><br>` +
    `TREND ${esc(d.trend ? String(d.trend.status || '—') : '—')}${d.trend && d.trend.points ? ' · ' + d.trend.points + ' OBSERVATIONS' : ''}` +
    `${d.sources && d.sources.length ? '<br>SOURCES ' + esc(d.sources.map(s=>s.id).join(', ').toUpperCase()) : ''}`;
  const tops = (d.topEvents || []).slice(0, 6);
  $('#d-summary').textContent = tops.length ? tops.map(e=>`${e.title} [${e.score}]`).join(' · ') : 'No current events inside this place.';
  $('#d-breakdown-wrap').style.display = 'none'; $('#d-url').hidden = true;
  const stories = (d.topStories || []).slice(0, 3);
  $('#d-extra').textContent = stories.length ? 'TOP STORIES: ' + stories.map(s=>`${s.title} (${s.updates} updates)`).join(' · ') : '';
  /* a place dossier has no single score and no source URL — make sure a previous
     event panel's chip/link can never bleed into this view */
  $('#d-score-chip').hidden = true; $('#d-url').hidden = true;
  /* MERGED COUNTRY PAGE (finalize pkg #2 item 3): a country dossier links
     the one merged CI+Terminal country page, reusing the drawer link slot. */
  if (d.place && d.place.kind === 'country'){
    const a = $('#d-url');
    a.href = '/country.html?c=' + encodeURIComponent(d.place.name) + '&sys=ci';
    a.textContent = 'COUNTRY PAGE →';
    a.removeAttribute('target'); a.hidden = false;
  }
}

/* ---------- Map layers ---------- */
function curvedLine(a, b){
  const mx=(a.lat+b.lat)/2, my=(a.lon+b.lon)/2, dx=b.lat-a.lat, dy=b.lon-a.lon, lift=0.22;
  const cx=mx-dy*lift, cy=my+dx*lift, pts=[];
  for(let i=0;i<=32;i++){ const t=i/32, u=1-t; pts.push([u*u*a.lat+2*u*t*cx+t*t*b.lat, u*u*a.lon+2*u*t*cy+t*t*b.lon]); }
  return pts;
}
let acPopup = null; /* shared aircraft tooltip popup */
function renderMapLayers(){
  const snap = state.snap;
  clearMarkerSet(markerSets.events); clearMarkerSet(markerSets.clusters); clearMarkerSet(markerSets.aircraft); eventMarkers.clear();
  if (acPopup){ acPopup.remove(); acPopup = null; }
  if(!snap) { drawWedges(); renderGlobeEntities(); return; }
  const events = snap.events || [], byId = new Map(events.map(e=>[e.id,e]));
  const z = mapReady && map ? map.getZoom() : 1;
  const alertIds = new Set((snap.alerts||[]).map(a=>a.id));
  if (mapReady && map && map.getLayer('graticule'))
    map.setLayoutProperty('graticule', 'visibility', z <= 2 && state.layersOn.graticule ? 'visible' : 'none'); /* graticule only at world zoom (P-07.4); ML z<=2 = Leaflet z<=3 */
  /* connections / routes — P-09: only the top connection gets full treatment */
  state._conns = [];
  if (mapReady && map && map.getSource('connections')){
    const feats = [];
    if (state.layersOn.routes){
      const conns = [...(snap.connections||[])].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0));
      const bounds = map.getBounds();
      conns.forEach((c,i)=>{
        if(!c.from || !c.to) return; const pts = curvedLine(c.from, c.to);
        const mid = pts[Math.floor(pts.length/2)];
        const offView = mid ? !bounds.contains([mid[1], mid[0]]) : false;
        const idx = state._conns.push(c) - 1;
        feats.push({ type:'Feature', properties:{ idx, top: i===0 ? 1 : 0, offView: offView ? 1 : 0 },
          geometry:{ type:'LineString', coordinates: pts.map(p=>[p[1], p[0]]) } });
      });
    }
    map.getSource('connections').setData({ type:'FeatureCollection', features: feats });
  }
  if (mapReady && map){
    /* clusters — P-05 count chips; membership drives event suppression by zoom tier */
    const clusterMembers = new Set();
    if (state.layersOn.clusters){
      (snap.clusters||[]).filter(cl=>{ const ds=cl.domains||[]; if (ds.length && !ds.some(domainVisible)) return false; const ss=cl.sources||[]; return !ss.length || ss.some(sourceVisible); }).forEach(cl=>{
        if(num(cl.lat)==null||num(cl.lon)==null) return;
        (cl.eventIds||[]).forEach(id=>clusterMembers.add(id));
        const sev = sevNorm(cl.topSeverity);
        const el = elFromHTML(`<div class="cluster-badge" style="width:22px;height:22px;${z>=5?'opacity:.55':''}"><span class="cb-count sev-${sev}">${esc(cl.count ?? '')}</span></div>`);
        const m = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([cl.lon, cl.lat]).addTo(map);
        el.addEventListener('click',()=>openClusterDetail(cl, events.filter(e=>(cl.eventIds||[]).includes(e.id))));
        markerSets.clusters.add(m);
      });
    }
    /* events — P-05 zoom tiers (ML, -1 vs Leaflet): z<=2 clusters+alerts only; z3-4 + score>=40 non-members; z>=5 all */
    events.filter(ev=>state.layersOn.events && eventVisible(ev)).forEach(ev=>{
      if(num(ev.lat)==null||num(ev.lon)==null) return;
      const isAlert = alertIds.has(ev.id);
      if (z <= 2 && !isAlert) return;
      if (z >= 3 && z <= 4 && !isAlert && ((num(ev.score) ?? 0) < 40 || clusterMembers.has(ev.id))) return;
      const sev = sevNorm(ev.severity);
      const size = isAlert ? 12 : (z >= 5 ? 10 : 8);
      const cls = 'evt-dot' + (isAlert ? ' alert-ring sev-' + sev : '');
      const bg = SEV_FILL[sev] || SEV_FILL.none;
      const el = elFromHTML(`<div class="${cls}" style="width:${size}px;height:${size}px;background:${bg}"></div>`);
      const m = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([ev.lon, ev.lat]).addTo(map);
      el.addEventListener('click',()=>openEventDetail(ev)); eventMarkers.set(ev.id, m); markerSets.events.add(m);
    });
    /* aircraft — military + civil layers; glyph sized/faded by zoom (texture, never peers of markers).
       Contract has no heading field, so glyphs are unrotated. */
    if (state.layersOn.aircraft || state.layersOn.civilAircraft){
      const glyphPx = z <= 3 ? 11 : 13, glyphAlpha = z <= 3 ? 0.35 : 0.6;
      /* mil array is source adsb_mil, civil array is adsb_civ: source toggles hide their aircraft too */
      const milAc = state.layersOn.aircraft && sourceVisible('adsb_mil') ? ((snap.layers && snap.layers.aircraft)||[]) : [];
      const civAc = state.layersOn.civilAircraft && sourceVisible('adsb_civ') ? ((snap.layers && snap.layers.civilAircraft)||[]) : [];
      const allAc = [...milAc, ...civAc];
      allAc.forEach(ac=>{
        if(num(ac.lat)==null||num(ac.lon)==null) return;
        const el = elFromHTML(`<div class="plane-glyph" style="font-size:${glyphPx}px;opacity:${glyphAlpha};line-height:${glyphPx+3}px">✈</div>`);
        el.style.width = '16px'; el.style.height = '16px';
        const m = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([ac.lon, ac.lat]).addTo(map);
        const tip = `${ac.callsign||'—'}${num(ac.alt)!=null?' · '+ac.alt+' ft':''}${ac.type?' · '+ac.type:''}`;
        el.addEventListener('mouseenter',()=>{ if (acPopup) acPopup.remove(); acPopup = new maplibregl.Popup({ closeButton:false, closeOnClick:false, offset:12, className:'ac-tip' }).setLngLat([ac.lon, ac.lat]).setText(tip).addTo(map); });
        el.addEventListener('mouseleave',()=>{ if (acPopup){ acPopup.remove(); acPopup = null; } });
        markerSets.aircraft.add(m);
      });
    }
  }
  drawWedges();
  renderGlobeEntities();
  if (state.pendingHighlight){ const id=state.pendingHighlight; state.pendingHighlight=null; highlightEvent(id); }
  state.pendingDossiers.forEach(id=>{ const ev=byId.get(id); if(ev) openEventDetail(ev); }); state.pendingDossiers.clear();
}
function drawWedges(){
  const g = $('#wedge-group'); if(!g) return; /* wedges retired (R4, redesign 2026-12-31): node removed from index.html; guard keeps legacy callers safe */
  if(!state.snap){ g.innerHTML=''; return; }
  const alerts = [...(state.snap.alerts||[])].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0)).slice(0,2);
  const W = innerWidth;
  if (!mapReady || !map){ g.innerHTML=''; return; }
  /* P-09 wedge geometry: length by zoom tier (11% W ML z<=2, 7% z3-5, 4.5% z>=6 — Leaflet tiers -1), sector 9deg */
  const z = map.getZoom(), wedgeFrac = z<=2 ? 0.11 : z<=5 ? 0.07 : 0.045;
  const L = W*wedgeFrac, half = 4.5*Math.PI/180; let s='';
  alerts.forEach((ev,i)=>{
    if(num(ev.lat)==null||num(ev.lon)==null) return;
    const p = map.project([ev.lon, ev.lat]);
    /* No bearing field in the contract: wedges point north. Flagged in report. */
    const a0 = -Math.PI/2-half, a1 = -Math.PI/2+half;
    const x1=p.x+L*Math.cos(a0), y1=p.y+L*Math.sin(a0), x2=p.x+L*Math.cos(a1), y2=p.y+L*Math.sin(a1);
    s += `<polygon points="${p.x},${p.y} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="url(#wedgeGrad)"/>` +
         `<circle cx="${p.x}" cy="${p.y}" r="${(W*0.02).toFixed(0)}" fill="url(#poolGrad)" ${i===0?'class="wedge-pool-top"':''}/>` +
         `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#ff2e2e"/>`;
  });
  g.innerHTML = s;
}

/* ---------- Viewport-aware feed scope (the operator, 2026-12-29) ----------
   The Intel feed follows the map: deep zoom = a 50-100 km bubble, mid zoom
   = the visible region, full zoom-out = global. Scope math/naming/partition
   live in feed-scope.js (pure, unit-tested); here we own the viewport
   (Cesium camera), the watchlist, and the rendering. Recompute happens on
   camera move-END behind a 300 ms debounce — never per pan frame. */
try { localStorage.removeItem('ci-feed-scope-mode'); } catch (_) {} /* the old persisted FOLLOW/GLOBAL toggle mode is deleted, never read again (the operator, Dec 29 evening — no feed modes, the feed simply follows the map) */
const feedScope = {
  peekWire: false,
  scope: { mode: 'global' },   /* effective scope; global until the camera first reports */
  sig: 'global',
  places: null,                /* /assets/places-lite.json — the server gazetteer, exported */
  watchPlaces: [],             /* watchlist entries resolved to gazetteer places */
  tickerPlaces: [],            /* unified watchlist: home countries of watched TERMINAL tickers, resolved the same way; each carries viaTickers[] */
  timer: null,
};
function globeViewport(){
  if (!window.FeedScope) return null;
  if (cesiumViewer && window.Cesium){
    const C = Cesium;
    try {
      const c = cesiumViewer.camera.positionCartographic;
      if (c && c.height >= 7500000) return { centerLat: C.Math.toDegrees(c.latitude), centerLon: C.Math.toDegrees(c.longitude), widthKm: 20000, heightKm: 20000, bbox: null };
      const rect = cesiumViewer.camera.computeViewRectangle(cesiumViewer.scene.globe.ellipsoid);
      if (rect) return FeedScope.viewportFromBounds(C.Math.toDegrees(rect.west), C.Math.toDegrees(rect.south), C.Math.toDegrees(rect.east), C.Math.toDegrees(rect.north));
      if (c) return FeedScope.viewportFromHeight(C.Math.toDegrees(c.latitude), C.Math.toDegrees(c.longitude), c.height);
    } catch (e) { /* camera mid-flight — the next moveEnd recomputes */ }
  }
  if (map && mapReady){ const b = map.getBounds(); return FeedScope.viewportFromBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth()); }
  return null;
}
function scheduleFeedScope(){
  clearTimeout(feedScope.timer);
  feedScope.timer = setTimeout(() => {
    if (!window.FeedScope) return;
    const vp = globeViewport(); if (!vp) return;
    const sc = FeedScope.computeScope(vp);
    feedScope.scope = sc;
    const sig = FeedScope.scopeSignature(sc);
    if (sig !== feedScope.sig){ feedScope.sig = sig; renderFeedRows({ preserveScroll: true }); }
    else updateFeedScopeChip();
  }, 300);
}
async function loadFeedScopeData(){
  if (!window.FeedScope) return;
  try { feedScope.places = await (await fetch('/assets/places-lite.json')).json(); } catch (e) { /* naming falls back to the built-in tables */ }
  try {
    const j = await (await fetch('/api/watchlist', { cache: 'no-store' })).json();
    feedScope.watchPlaces = (j.watchlists || []).map(w => FeedScope.resolvePlaceLite(feedScope.places, w.place)).filter(Boolean);
  } catch (e) { /* watchlist exemption retries on the next snapshot render */ }
  try {
    /* UNIFIED WATCHLIST (2026-12-29): a watched ticker lights up its home
       country here — same exemption path as a watched place, tagged VIA
       WATCHED TICKER so the two provenances never blur. */
    const uj = await (await fetch('/api/watchlist/unified', { cache: 'no-store' })).json();
    feedScope.tickerPlaces = (uj.tickerHomes || []).map(h => {
      const p = FeedScope.resolvePlaceLite(feedScope.places, h.country);
      return p ? Object.assign({}, p, { viaTickers: h.tickers }) : null;
    }).filter(Boolean);
  } catch (e) { /* unified store unavailable — CI places still exempt on their own */ }
  updateFeedScopeChip(); renderFeedRows({ preserveScroll: true });
}
function updateFeedScopeChip(){
  const chip = $('#feed-scope-chip'); if (!chip) return;
  /* Pure label — it names the effective scope, it is not a control. */
  if (!window.FeedScope || !feedScope.scope || feedScope.scope.mode === 'global'){
    chip.textContent = 'Feed: Global';
    const w = $('#feed-wire'); if (w) w.hidden = true;
    return;
  }
  chip.textContent = 'Feed: ' + FeedScope.nameScope(feedScope.scope, feedScope.places);
}
/* Resolve a composed feed row to coordinates + exemption. Geo comes from the
   row's events (eventId + member eventIds for grouped rollups); a row with
   no resolvable coordinates is location-less (wire). Exempt = critical lane,
   indicator tripwires, score >= 70 (the alert gate), or a watchlist hit —
   those are NEVER hidden by a pan. */
function resolveFeedRow(f){
  const ids = [f.eventId, ...(Array.isArray(f.eventIds) ? f.eventIds : [])].filter(Boolean);
  const coords = []; let country = null; const seen = new Set();
  for (const id of ids){
    if (seen.has(id)) continue; seen.add(id);
    const ev = findEvent(id); if (!ev) continue;
    if (!country && ev.country) country = ev.country;
    if (num(ev.lat) != null && num(ev.lon) != null) coords.push({ lat: ev.lat, lon: ev.lon });
  }
  let viaTickers = null;
  if (window.FeedScope && feedScope.tickerPlaces.length){
    const syms = [];
    for (const p of feedScope.tickerPlaces) if (FeedScope.watchlistHit(coords, country, [p])) syms.push(...(p.viaTickers || []));
    if (syms.length) viaTickers = [...new Set(syms)];
  }
  const exempt = f.kind === 'critical' || f.kind === 'indicator' || (num(f.score) ?? 0) >= 70 ||
    !!(window.FeedScope && FeedScope.watchlistHit(coords, country, feedScope.watchPlaces)) || !!viaTickers;
  return { row: f, coords, exempt, viaTickers };
}
function rankFeedRows(rawFeed){
  const scored = rawFeed.filter(f => num(f.score) != null).sort((a, b) => (b.score - a.score) || (new Date(b.time) - new Date(a.time)));
  const unscored = rawFeed.filter(f => num(f.score) == null).sort((a, b) => new Date(b.time) - new Date(a.time));
  const ranked = [], held = [];
  for (const f of [...scored, ...unscored]){
    const n = ranked.length;
    if (n >= 2 && ranked[n - 1].source === f.source && ranked[n - 2].source === f.source) held.push(f);
    else ranked.push(f);
  }
  return [...ranked, ...held];
}
function feedRowHTML(f, pinned, viaTickers){
  let headline = f.title || '', tag = '';
  if (f.source === 'gdelt'){ const m = /^(.{2,42}?) — (.+)$/.exec(headline); if (m){ tag = m[1]; headline = m[2]; } }
  const sev = sevNorm(f.severity), isAlert = (num(f.score) ?? 0) >= 70;
  const pinTag = viaTickers && viaTickers.length ? 'PINNED · VIA WATCHED TICKER ' + esc(viaTickers.join(', ')) : 'PINNED · OUTSIDE VIEW';
  const metaBits = [esc(f.source || ''), tag ? `<span class="feed-tag">${esc(tag.toUpperCase())}</span>` : '', fmtTime(f.time), ageStr(f.time) + ' AGO', (f.corroborators ? `+${f.corroborators} CORROB` : ''), pinned ? `<span class="feed-pin">${pinTag}</span>` : ''].filter(Boolean).join(' · ');
  return `<div class="feed-row${isAlert ? ' is-alert' : ''}${pinned ? ' is-pinned' : ''}" data-evid="${esc(f.eventId || '')}"><span class="feed-chip sev-${sev}">${num(f.score) ?? '—'}</span><span class="feed-main"><span class="feed-title">${esc(headline)}</span><br><span class="feed-meta">${metaBits}</span></span></div>`;
}
function renderFeedRows(opts){
  opts = opts || {};
  const snap = state.snap; if (!snap) return;
  const col = $('#feed-col');
  const prevScroll = opts.preserveScroll && col ? col.scrollTop : null;
  const rawFeed = [...(snap.feed || [])];
  const cap = innerHeight < 800 ? 9 : 11;
  const wireBtn = $('#feed-wire');
  const scope = feedScope.scope;
  let html = '', total = rawFeed.length, moreCount = 0;
  if (!window.FeedScope || scope.mode === 'global'){
    const feed = rankFeedRows(rawFeed);
    const shown = feed.slice(0, cap);
    html = shown.map(f => feedRowHTML(f, false)).join('');
    moreCount = feed.length - shown.length; total = feed.length;
    if (wireBtn) wireBtn.hidden = true;
  } else {
    const part = FeedScope.partitionItems(rawFeed.map(resolveFeedRow), scope);
    const pinnedRows = rankFeedRows(part.pinned.map(i => i.row));
    const mainRows = rankFeedRows(part.main.map(i => i.row));
    const wireRows = rankFeedRows(part.wire.map(i => i.row));
    const shownMain = mainRows.slice(0, cap);
    moreCount = mainRows.length - shownMain.length;
    total = pinnedRows.length + mainRows.length;
    /* a pinned row is TAGGED when it survives only by exemption (out of
       scope, or location-less); an exempt row inside the view renders as a
       normal alert row — it earned its place geographically too. */
    const pinnedHTML = part.pinned.map(it => {
      const survivesByExemption = !it.coords.length || !it.coords.some(c => FeedScope.inScope(scope, c.lat, c.lon));
      return feedRowHTML(it.row, survivesByExemption, survivesByExemption ? it.viaTickers : null);
    }).join('');
    html = pinnedHTML + shownMain.map(f => feedRowHTML(f, false)).join('');
    if (!pinnedRows.length && !shownMain.length && !feedScope.peekWire)
      html = '<div class="feed-title" style="color:var(--ink)">Nothing in this view right now. Zoom out or move the map. The feed follows it.</div>';
    if (wireBtn){
      if (wireRows.length){
        wireBtn.hidden = false;
        wireBtn.textContent = feedScope.peekWire
          ? `· showing ${wireRows.length} wire item${wireRows.length === 1 ? '' : 's'} without location — tap to hide`
          : `· ${wireRows.length} wire item${wireRows.length === 1 ? '' : 's'} without location hidden — tap to peek`;
      } else wireBtn.hidden = true;
    }
    if (feedScope.peekWire && wireRows.length)
      html += '<div class="feed-wire-divider mono">NO LOCATION — WIRE ITEMS</div>' + wireRows.map(f => feedRowHTML(f, false)).join('');
  }
  $('#feed-count').textContent = total ? `(${total})` : '';
  /* No-flicker (the operator, Note 7): an unchanged row set is never re-assigned —
     the wholesale innerHTML swap + listener re-wire on every snapshot poll
     was the home feed's vanish-reappear. Only a real change re-renders. */
  const rowsHtml = html || '<div class="feed-title" style="color:var(--dim)">No feed items in this snapshot.</div>';
  if (renderFeedRows._last !== rowsHtml) {
    renderFeedRows._last = rowsHtml;
    $('#feed-rows').innerHTML = rowsHtml;
    document.querySelectorAll('.feed-row').forEach(r => r.addEventListener('click', () => { const ev = r.dataset.evid ? findEvent(r.dataset.evid) : null; if (ev){ openEventDetail(ev); if (num(ev.lat) != null) flyToLL(ev.lat, ev.lon, Math.max(map ? map.getZoom() : 0, 5)); } }));
  }
  const more = $('#feed-more'); if (moreCount > 0){ more.hidden = false; more.textContent = `+${moreCount} more in view`; } else more.hidden = true;
  if (prevScroll != null && col) col.scrollTop = prevScroll;
  updateFeedScopeChip();
}
(function initFeedScope(){
  const w = $('#feed-wire');
  if (w) w.addEventListener('click', () => { feedScope.peekWire = !feedScope.peekWire; renderFeedRows({ preserveScroll: true }); });
  updateFeedScopeChip();
  loadFeedScopeData();
})();
window.__crucixFeedScope = { state: feedScope, refresh: scheduleFeedScope, viewport: globeViewport, resolve: resolveFeedRow }; /* QA hook, same pattern as __crucixGlobeCam — no setMode: there is no mode anymore (the operator, Dec 29 evening) */

/* ---------- Panels / stats ---------- */
function renderPanels(){
  const snap = state.snap; if(!snap) return;
  const meta = snap.meta || {}, events = snap.events || [], alerts = snap.alerts || [], sources = snap.sources || [];
  const asofEl = $('#asof'); /* #asof removed from the brand block (J4, Dec 28) — guarded */
  if (asofEl) asofEl.textContent = 'AS OF ' + ((meta.lastSweep ?? snap.lastSweep) ? fmtTimeS(meta.lastSweep ?? snap.lastSweep) : '—');
  const dirTxt = meta.direction ? String(meta.direction).toUpperCase() : '—';
  const dirEl = $('#direction'); dirEl.textContent = dirTxt;
  dirEl.className = 'mono dir-val ' + (dirTxt === 'RISK-ON' ? 'risk-on' : dirTxt === 'RISK-OFF' ? 'risk-off' : 'mixed'); /* P-11 */
  const ok = sources.filter(s=>s.status==='ok').length;
  $('#sources-live').textContent = sources.length ? `${ok}/${sources.length}` : '—/—';
  /* feed — P-06 story-first ranking + viewport scope live in renderFeedRows()
     (see the feed-scope section above); renderPanels just calls it. */
  renderFeedRows();
  /* domains */
  const bd = meta.byDomain || {}; let dRows=[];
  const pushD=(name,count,sev)=>dRows.push({name,count,sev});
  if (Array.isArray(bd)) bd.forEach(d=>pushD(d.domain??d.name, d.count??0, d.maxSeverity??d.severity));
  else Object.entries(bd).forEach(([k,v])=>{ if(typeof v==='number') pushD(k,v,null); else pushD(k, v.count??0, v.maxSeverity??v.severity); });
  if(!dRows.length){ const c={}; events.forEach(e=>{c[e.domain||'unknown']=(c[e.domain||'unknown']||0)+1;}); Object.entries(c).forEach(([k,v])=>pushD(k,v,null)); }
  dRows.sort((a,b)=>b.count-a.count);
  $('#domain-rows').innerHTML = dRows.map(d=>{ const sev = d.sev?sevNorm(d.sev):sevNorm(Math.max(0,...events.filter(e=>e.domain===d.name).map(e=>{const s=sevNorm(e.severity); return s==='critical'?4:s==='high'?3:s==='medium'?2:s==='low'?1:0;}))||'none'); return `<div class="data-row"><span class="dot sev-${sev}"></span><span>${esc(d.name)}</span><span class="cnt">${d.count}</span></div>`; }).join('') || '<div class="data-row">—</div>';
  /* sources */
  $('#source-rows').innerHTML = sources.map(s=>`<div class="data-row"><span class="dot ${esc(s.status||'gated')}"></span><span class="src-name">${esc(s.name||'')}</span><span class="src-meta">${s.items ?? '—'} · ${ageStr(s.lastOk)}</span></div>${s.status==='gated'&&s.note?`<div class="src-note">${esc(s.note)}</div>`:''}`).join('') || '<div class="data-row">No sources reported.</div>';
  /* stats — the four bottom tiles were REMOVED (the operator, Dec 28 12:57 PM);
     these writers are guarded so the render loop survives their absence.
     The numbers live in the top bar pills + the slim coverage line. */
  if ($('#st-events')) {
  $('#st-events').textContent = num(meta.eventsTotal) ?? events.length;
  $('#st-events-sub1').textContent = `mapped ${num(meta.eventsMapped) ?? events.filter(e=>num(e.lat)!=null).length}`;
  $('#st-events-sub2').textContent = `alerts ${alerts.length}`;
  const topAlert = [...alerts].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0))[0];
  $('#st-alerts').textContent = alerts.length;
  $('#st-alerts-sub1').textContent = topAlert ? (topAlert.title||'—') : 'no alerts ≥ 70';
  $('#st-alerts-sub2').textContent = topAlert ? `top score ${num(topAlert.score) ?? '—'}` : 'score ≥ 70';
  $('#st-sources').textContent = sources.length ? `${ok}/${sources.length}` : '—';
  $('#st-sources-sub1').textContent = `stale ${sources.filter(s=>s.status==='stale').length}`;
  $('#st-sources-sub2').textContent = `gated ${sources.filter(s=>s.status==='gated').length} · error ${sources.filter(s=>s.status==='error').length}`;
  const top10 = events.map(e=>num(e.score)).filter(v=>v!=null).sort((a,b)=>b-a).slice(0,10);
  $('#st-signal').textContent = top10.length ? (top10.reduce((a,b)=>a+b,0)/top10.length).toFixed(1) : '—';
  $('#st-signal-sub1').textContent = `direction ${meta.direction ? String(meta.direction).toUpperCase() : '—'}`;
  $('#st-signal-sub2').textContent = num(meta.kpIndex)!=null ? `Kp ${meta.kpIndex}` : 'Kp —';
  /* sparkline — only if server supplied meta.spark */
  const spark = Array.isArray(meta.spark) && meta.spark.length>1 ? meta.spark.map(Number).filter(isFinite) : null;
  const sw = $('#spark-wrap');
  if (spark){ sw.hidden=false; const w=600,h=16,mx=Math.max(...spark,1),mn=Math.min(...spark,0); const pts=spark.map((v,i)=>`${(i/(spark.length-1)*w).toFixed(1)},${(h-2-((v-mn)/Math.max(1,mx-mn))*(h-4)).toFixed(1)}`).join(' '); $('#spark').setAttribute('viewBox',`0 0 ${w} ${h}`); $('#spark').innerHTML=`<polyline points="${pts}" fill="none" stroke="#7FCEF0" stroke-width="1.4" opacity="0.85"/>`; }
  else sw.hidden = true;
  }
  /* PRICE TICKER REMOVED (the operator prices-OUT rule; flow audit GAP-2,
     Dec 28): the bottom-left stress/markets ticker rendered index, metal
     and crypto prices whenever meta.stress/meta.markets existed. The
     render path is deleted and the #ticker element is gone from
     index.html. Prices belong nowhere on this surface — the Energy
     panel's EIA context rows are a separate, already-flagged question. */
  /* first-fit */
  if(!state.fitted && !state.stageFocusSeen){
    state.fitted = true;
    const pts = events.filter(e=>num(e.lat)!=null).map(e=>[e.lon,e.lat]);
    if(pts.length>1 && mapReady && map){
      const b = pts.reduce((acc,p)=>acc.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      if (window.CIFly) CIFly.fit(map, b, { padding: 80 }); else map.fitBounds(b, { padding: 80 });
    }
  }
  updateLiveInd();
}
/* LIVE window: 16 minutes = tier-1 sweep cadence (15 min) + 1 min grace.
   Sweeps run every 15 min, so a shorter window would read STALE almost always. */
const LIVE_WINDOW_S = 16*60;
function updateLiveInd(){
  const el=$('#live-ind'), ls=state.snap && ((state.snap.meta && state.snap.meta.lastSweep) ?? state.snap.lastSweep);
  /* Replay owns the badge while active — it can never read LIVE. */
  if(window.__crucixReplayActive){ el.textContent='◉ REPLAY · '+(window.__crucixReplayLabel||''); el.className='live-ind replay'; return; }
  if(!state.snap){ el.textContent='CONNECTING'; el.className='live-ind stale'; return; }
  const age = ls ? (Date.now()-new Date(ls).getTime())/1000 : Infinity;
  /* Boot store state (server snapshot.boot): before the first live sweep of
     this server process completes, the picture is the persisted last-good
     store — the badge says so, with the data's real age, never "LIVE". */
  const storeState=state.snap.boot&&state.snap.boot.storeState;
  /* J4 (the operator, Dec 28 1:29 PM): the hyphenated last-good label is removed
     at his order — the badge still states the data's real age and that a
     refresh is running, and the stale state below still says STALE
     plainly. The honesty signal stays; only the label he disliked is gone. */
  if(storeState==='last-good'){ el.textContent=`○ ${ageStr(ls)} OLD · REFRESHING`; el.className='live-ind stale'; return; }
  if(storeState==='empty'){ el.textContent='○ NO DATA YET'; el.className='live-ind stale'; return; }
  if(age<LIVE_WINDOW_S){ el.textContent='● LIVE'; el.className='live-ind live'; }
  else { el.textContent=`○ STALE · ${ageStr(ls)}`; el.className='live-ind stale'; }
}
setInterval(()=>{ const clockEl = $('#clock'); if (clockEl) clockEl.textContent = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}); updateLiveInd(); renderStageInd(); },1000); /* #clock removed from the brand block (J4) — guarded so the interval never throws */

/* stage focus flight: stage zoom values are Leaflet-scale, hence the -1 shift */
function doFocusFlight(focus){
  if (!focus || num(focus.lat) == null || num(focus.lon) == null) return;
  if (cesiumViewer && window.Cesium){
    let focusDur = 1.8;
    if (window.CIFly){ try{ const pc = cesiumViewer.camera.positionCartographic; if (pc) focusDur = Math.max(0.6, CIFly.durationForKm(CIFly.havKm(Cesium.Math.toDegrees(pc.latitude), Cesium.Math.toDegrees(pc.longitude), focus.lat, focus.lon)) / 1000); }catch(_){} }
    cesiumViewer.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(focus.lon, focus.lat, num(focus.zoom) != null && num(focus.zoom) >= 7 ? 900000 : 3500000), duration: focusDur });
    return;
  }
  if (!mapReady || !map) return;
  flyToLL(focus.lat, focus.lon, num(focus.zoom) != null ? num(focus.zoom) - 1 : Math.max(map.getZoom(), 6));
  if (focusRing){ focusRing.remove(); focusRing = null; }
  const el = elFromHTML('<div class="focus-ring" style="width:34px;height:34px"></div>');
  el.style.pointerEvents = 'none';
  focusRing = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([focus.lon, focus.lat]).addTo(map);
  setTimeout(()=>{ if (focusRing){ focusRing.remove(); focusRing = null; } }, 5000);
}

/* ---------- Stage (agent-driven) ---------- */
function youtubeId(url){ if(!url) return null; const m=String(url).match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/); return m?m[1]:null; }
function tileSig(t){ return JSON.stringify(t); }
function renderRailDiff(tiles){
  const rail=$('#presentation-rail'), inner=$('#rail-tiles');
  if(!rail || !inner) return; /* guarded (redesign 2026-12-31): node is deletion-ready; see coordinator note */
  const wanted=new Map(tiles.map(t=>[t.tileId,t]));
  for(const [id,rec] of [...state.tileEls]){ if(!wanted.has(id)){ rec.el.remove(); state.tileEls.delete(id); } }
  tiles.forEach(t=>{
    const sig=tileSig(t), ex=state.tileEls.get(t.tileId);
    if(ex && ex.sig===sig) return;
    if(ex) ex.el.remove();
    const el=buildTile(t); state.tileEls.set(t.tileId,{el,sig});
    inner.appendChild(el);
    /* one-shot actions on first presentation */
    if(!ex){
      if(t.kind==='map'){ const ev=findEvent(t.eventId); if(ev&&num(ev.lat)!=null){ flyToLL(ev.lat, ev.lon, Math.max(map ? map.getZoom() : 0, 6)); state.tileActed.add(t.tileId); } }
      if(t.kind==='dossier'){ const ev=findEvent(t.eventId); if(ev) openEventDetail(ev); else if(t.eventId) state.pendingDossiers.add(t.eventId); }
    }
  });
  const rc=$('#rail-count'); if(rc) rc.textContent = tiles.length?`(${tiles.length})`:'';
  rail.hidden = tiles.length===0;
  /* P-10: first tile is the focal tile (corner brackets) */
  inner.querySelectorAll('.ptile').forEach((el,i)=>el.classList.toggle('focal', i===0));
}
function buildTile(t){
  const ev=findEvent(t.eventId);
  const title=t.title||(ev&&ev.title)||'(untitled)', src=t.source||(ev&&ev.source)||'—';
  const when=t.addedAt?fmtTime(t.addedAt):(ev&&ev.time?fmtTime(ev.time):'');
  if(t.kind==='video'){ const vid=youtubeId(t.url); if(vid){ const d=document.createElement('div'); d.className='ptile ptile-video'; d.innerHTML=`<iframe src="https://www.youtube-nocookie.com/embed/${esc(vid)}" title="${esc(title)}" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe><div class="ptile-pad"><div class="ptile-kind">VIDEO</div><div class="ptile-title">${esc(title)}</div><div class="ptile-meta">${esc(src)}${when?' · '+when:''}</div></div>`; return d; } }
  if(t.kind==='camera' && t.url && /\.(jpe?g|png|gif|webp)(\?|#|$)/i.test(String(t.url))){ const d=document.createElement('div'); d.className='ptile ptile-camera'; d.innerHTML=`<img src="${esc(t.url)}" alt="${esc(title)}" loading="lazy"><div class="ptile-pad"><div class="ptile-kind">CAMERA</div><div class="ptile-title">${esc(title)}</div><div class="ptile-meta">${esc(src)}${when?' · '+when:''}</div></div>`; return d; }
  if(t.kind==='panel' && t.panel){ const d=document.createElement('div'); d.className='ptile ptile-panel'; d.innerHTML=`<div class="ptile-pad"><div class="ptile-kind">PANEL</div><div class="ptile-title">${esc(title)}</div></div><div class="ptile-panel-body"></div>`; const host=d.querySelector('.ptile-panel-body'); if(window.CIPanelTile) window.CIPanelTile(host, t.panel); else host.textContent='Panel loader unavailable'; return d; }
  /* P-10 place tile: a real dossier panel, filled from /api/places/:name/dossier */
  if(t.kind==='place'){
    const d=document.createElement('div'); d.className='ptile ptile-place';
    d.innerHTML=`<div class="ptile-kind">PLACE DOSSIER</div><div class="ptile-title">${esc(title)}</div><div class="ptile-dossier-line" data-role="line">Loading place dossier…</div><div class="ptile-meta">${esc(src)}${when?' · '+when:''}</div><div class="ptile-open">OPEN DOSSIER →</div>`;
    let dossier=null;
    const load=async()=>{ try{ const r=await fetch('/api/places/'+encodeURIComponent(t.place||'')+'/dossier',{cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); dossier=await r.json();
      const line=d.querySelector('[data-role="line"]'); if(line&&d.isConnected){ const c=dossier.counts||{}; const top=(dossier.topEvents||[])[0];
        line.textContent=`${c.events ?? '—'} events · ${c.alerts ?? '—'} alerts · trend ${dossier.trend ? dossier.trend.status : '—'}${top ? ' · top: ' + top.title : ''}`; }
    }catch(e){ const line=d.querySelector('[data-role="line"]'); if(line&&d.isConnected) line.textContent='Place dossier unavailable ('+(e&&e.message||'error')+').'; } };
    load();
    d.style.cursor='pointer';
    d.addEventListener('click',async()=>{ if(!dossier) await load(); if(dossier) openPlaceDetail(dossier); });
    return d;
  }
  const b=document.createElement('button'); b.type='button'; b.className='ptile';
  const kindLabel={article:'ARTICLE',video:'VIDEO',map:'MAP FOCUS',dossier:'DOSSIER',camera:'CAMERA'}[t.kind]||String(t.kind||'').toUpperCase();
  /* P-10: dossier tiles carry the score chip + summary line; article tiles carry source + mono domain */
  let extra='';
  if(t.kind==='dossier' && ev){ const sev=sevNorm(ev.severity); const sum140=String(ev.summary||''); const sumCut=sum140.length>140?sum140.slice(0,140).replace(/\s+\S*$/,'')+'…':sum140; extra=`<div style="margin:4px 0"><span class="feed-chip sev-${sev}">${num(ev.score) ?? '—'}</span></div>${ev.summary?`<div class="ptile-dossier-line">${esc(sumCut)}</div>`:''}`; }
  if(t.kind==='article'){ let host=''; try{ host=new URL(t.url||(ev&&ev.url)||'').hostname.replace(/^www\./,''); }catch{} extra=host?`<div class="ptile-domain">${esc(host)}</div>`:''; }
  b.innerHTML=`<div class="ptile-kind">${esc(kindLabel)}</div><div class="ptile-title">${esc(title)}</div>${extra}<div class="ptile-meta">${esc(src)}${when?' · '+when:''}</div><div class="ptile-open">${t.kind==='map'?'FLY TO EVENT →':t.kind==='dossier'?'OPEN EVIDENCE →':t.kind==='camera'&&!t.url?'No public camera linked to this event yet':'OPEN ↗'}</div>`;
  b.addEventListener('click',()=>{
    if(t.kind==='map'){ const e2=findEvent(t.eventId); if(e2&&num(e2.lat)!=null) flyToLL(e2.lat, e2.lon, Math.max(map ? map.getZoom() : 0, 6)); }
    else if(t.kind==='dossier'){ const e2=findEvent(t.eventId); if(e2) openEventDetail(e2); }
    else if(t.url) window.open(t.url,'_blank','noopener');
  });
  return b;
}
function findEvent(id){ return id && state.snap ? (state.snap.events||[]).find(e=>e.id===id) || (state.snap.alerts||[]).find(e=>e.id===id) : null; }
function highlightEvent(id){
  const ev=findEvent(id);
  if(!ev){ state.pendingHighlight=id; return; }
  openEventDetail(ev);
  if(num(ev.lat)!=null) flyToLL(ev.lat, ev.lon, Math.max(map ? map.getZoom() : 0, 5));
  requestAnimationFrame(()=>{ const m=eventMarkers.get(id); const el=m&&m.getElement&&m.getElement(); if(el){ el.classList.add('marker-highlight'); setTimeout(()=>el.classList.remove('marker-highlight'),6500); } });
}
function renderStageInd(){
  const ind=$('#stage-ind'); if(!ind) return;
  const w=state.stage && state.stage.working, s=state.stage || {};
  const show=!!(w || (s.presentedTiles||[]).length || s.focus);
  ind.hidden=!show; if(!show) return;
  if(w){ const secs=Math.max(0,Math.floor((Date.now()-(Number(w.since)||Date.now()))/1000));
    ind.innerHTML=`<span class="stage-dot"></span>AGENT WORKING — ${esc(String(w.label||'Working').toUpperCase())} · ${secs}s`; }
  else ind.innerHTML=`<span class="stage-dot"></span>AGENT STAGE`;
}
function applyStage(raw, opts={}){
  if(!raw || typeof raw!=='object') return;
  /* seq guard: ignore stale / out-of-order stage events */
  if(typeof raw.seq==='number'){ if(state.lastStageSeq!=null && raw.seq<=state.lastStageSeq) return; state.lastStageSeq=raw.seq; }
  const s={ focus: raw.focus??null, highlightEventId: raw.highlightEventId??null, hiddenDomains: Array.isArray(raw.hiddenDomains)?raw.hiddenDomains:[], presentedTiles: Array.isArray(raw.presentedTiles)?raw.presentedTiles:[], seq: typeof raw.seq==='number'?raw.seq:(state.stage.seq??0), working: raw.working??null };
  const prev=state.stage;
  state.stage=s;
  /* focus */
  if(s.focus && num(s.focus.lat)!=null && num(s.focus.lon)!=null){
    /* P-02 stage-focus override for the location readout (focus + 10s) */
    const placeTile=[...s.presentedTiles].reverse().find(t=>t.kind==='place');
    const focusEv=s.highlightEventId?findEvent(s.highlightEventId):null;
    const lbl=(placeTile&&placeTile.place)||(focusEv&&focusEv.region)||null;
    if(lbl){ state.focusLabel=lbl; state.focusLabelUntil=Date.now()+10000; updateReadout(); }
    const key=`${s.focus.lat},${s.focus.lon},${s.focus.zoom}`;
    if(opts.initial || state._focusKey!==key){
      if (cesiumViewer || (mapReady && map)){
        state._focusKey=key; state.stageFocusSeen=true;
        doFocusFlight(s.focus);
      } else {
        state._pendingFocus = s.focus; /* globe still loading: flown once it exists */
      }
    }
  } else if(!s.focus && state._focusKey){ state._focusKey=null; }
  /* highlight */
  if(s.highlightEventId && s.highlightEventId!==prev.highlightEventId) highlightEvent(s.highlightEventId);
  /* curation + rail */
  if(JSON.stringify(s.hiddenDomains)!==JSON.stringify(prev.hiddenDomains)){ renderMapLayers(); renderLayersPanel(); }
  renderRailDiff(s.presentedTiles);
  renderStageInd();
}

/* ---------- Data plumbing ---------- */
function unwrapSnapshot(p){ if(!p) return null; if(p.events||p.meta) return p; if(p.snapshot) return p.snapshot; if(p.type==='snapshot'&&(p.data||p.snapshot)) return p.data||p.snapshot; return null; }
function unwrapStage(p){ if(!p) return null; if(p.focus!==undefined||p.presentedTiles!==undefined||p.highlightEventId!==undefined||p.hiddenDomains!==undefined||p.seq!==undefined||p.working!==undefined) return p; if(p.stage) return p.stage; if(p.type==='stage'&&p.data) return p.data; return null; }
function acceptSnapshot(snap){ if(!snap) return;
  /* Replay mode (globe-replay.js): live snapshots must not clobber the
     replayed picture. The replay module stashes them via noteLive() and
     restores the latest on exit; its own renders pass __replayRenderPass. */
  if(window.__crucixReplayActive && !window.__replayRenderPass){ if(window.CrucixReplay) window.CrucixReplay.noteLive(snap); return; }
  state.snap=snap; state.lastOkAt=Date.now();
  /* Progressive hydration: a snapshot WITH data dismisses the loading state
     (with server-side disk hydration that is the last-good picture, served
     instantly and badged by age in the live indicator). A snapshot with NO
     data yet keeps the honest awaiting state up instead of revealing an
     empty world — it clears the moment the first sweep lands. */
  const hasData=((snap.events||[]).length>0)||((snap.feed||[]).length>0);
  if(hasData){ $('#loading').style.display='none'; }
  else { const lt=$('#loading-title'); lt.textContent='AWAITING FIRST SWEEP'; lt.classList.remove('error'); $('#loading-sub').textContent='No persisted store yet — the first live sweep is still landing. This screen fills in the moment it does.'; $('#loading').style.display='flex'; }
  renderPanels(); renderMapLayers(); renderLayersPanel(); drawGlobe(); updateReadout(); refreshPostureFills(false);
  /* stage arrived before data: fire deferred one-shot map-tile flights now the event is resolvable */
  state.stage.presentedTiles.forEach(t=>{ if(t.kind==='map' && !state.tileActed.has(t.tileId)){ const ev=findEvent(t.eventId); if(ev&&num(ev.lat)!=null){ state.tileActed.add(t.tileId); flyToLL(ev.lat, ev.lon, Math.max(map ? map.getZoom() : 0, 6)); } } }); if(SELFTEST){ const c={events:(snap.events||[]).length,clusters:document.querySelectorAll('.cluster-badge').length,alerts:(snap.alerts||[]).length,wedges:document.querySelectorAll('#wedge-group polygon').length,connections:(snap.connections||[]).length,aircraft:(((snap.layers||{}).aircraft||[]).length+((snap.layers||{}).civilAircraft||[]).length),feedRows:document.querySelectorAll('.feed-row').length,presentedTiles:state.stage.presentedTiles.length}; window.__crucixSelftest=c; console.log('[crucix-selftest]',JSON.stringify(c)); } }
async function fetchSnapshot(){ try{ const r=await fetch('/api/snapshot',{cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); acceptSnapshot(await r.json()); return true; }catch(e){ showApiError(e); return false; } }
/* Replay module entry point: render a replay snapshot through the normal
   pipeline, flagged so the replay guard above lets it through. */
window.__crucixAcceptSnapshot=function(snap){ window.__replayRenderPass=true; try{ acceptSnapshot(snap); } finally{ window.__replayRenderPass=false; } };
window.__crucixFetchSnapshot=fetchSnapshot;
async function fetchStage(){ try{ const r=await fetch('/api/stage',{cache:'no-store'}); if(!r.ok) return false; const j=await r.json(); const st=unwrapStage(j); if(st){ applyStage(st,{initial:true}); return true; } }catch(e){ /* stage endpoint optional at first paint; SSE may still deliver */ } return false; }
function showApiError(e){
  if(state.snap) return; /* keep last good frame; live indicator shows stale */
  const lt=$('#loading-title'); lt.textContent='API UNREACHABLE'; lt.classList.add('error');
  $('#loading-sub').textContent='Could not reach /api/snapshot ('+(e&&e.message||'network error')+'). Retrying automatically — no data is being shown in the meantime.';
  $('#loading').style.display='flex';
}
function connectStream(){
  if(state.es) { try{state.es.close();}catch(_){} }
  const es=new EventSource('/api/stream'); state.es=es;
  const onMsg=raw=>{ state.esBackoff=1000; let p; try{p=JSON.parse(raw.data);}catch(_){return;} if(raw.type==='stage'){ applyStage(unwrapStage(p)); return; } const snap=unwrapSnapshot(p); if(snap) acceptSnapshot(snap); };
  es.onmessage=onMsg;
  es.addEventListener('stage',onMsg);
  es.addEventListener('snapshot',onMsg);
  es.onerror=()=>{ try{es.close();}catch(_){} if(state.es===es) state.es=null; const wait=state.esBackoff; state.esBackoff=Math.min(30000,state.esBackoff*2); setTimeout(()=>{ fetchSnapshot(); connectStream(); },wait); };
}
/* layer toggles (aircraft / routes / clusters) — same show/hide semantics:
   renderMapLayers rebuilds marker sets + connection source honoring layersOn */
function syncLayerButtons(){
  document.querySelectorAll('.layer-btn[data-layer]').forEach(b=>{
    const k = b.dataset.layer;
    const on = k === 'aircraft' ? (state.layersOn.aircraft || state.layersOn.civilAircraft) : !!state.layersOn[k];
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
  });
}
document.querySelectorAll('.layer-btn[data-layer]').forEach(b=>b.addEventListener('click',()=>{
  const k = b.dataset.layer;
  if (k === 'aircraft'){ /* shortcut parity: the old button drove mil + civil together */
    const v = !(state.layersOn.aircraft && state.layersOn.civilAircraft);
    state.layersOn.aircraft = v; state.layersOn.civilAircraft = v;
  } else state.layersOn[k] = !state.layersOn[k];
  syncLayerButtons(); renderMapLayers(); renderGlobeEntities(); renderLayersPanel();
}));

/* ---------- Advanced layers panel (NOTHING GETS BURIED, the operator 11:46 PM) ----------
   Every geo-located class is showable/hideable here: render classes, domains,
   source packs + sources, severity. State is client-local (the Sets + layersOn
   above); snapshot refreshes re-render rows with fresh counts while checkbox
   state is read back from that state by key, so choices survive refreshes.
   Stage hiddenDomains and user-hidden domains are separate sets — the effective
   hidden set is their union and neither side clobbers the other. */
function openLayersPanel(){
  renderLayersPanel();
  $('#layers-panel').hidden = false;
  document.body.classList.add('layers-open');
  closeDetail();
  if (window.CICloseToday) window.CICloseToday();
  const b = $('#layers-btn'); if (b){ b.classList.add('active'); b.setAttribute('aria-pressed', 'true'); }
}
function closeLayersPanel(){
  const p = $('#layers-panel'); if (!p || p.hidden) return;
  p.hidden = true; document.body.classList.remove('layers-open');
  const b = $('#layers-btn'); if (b){ b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); }
}
/* UI elevation pass: cross-module sheet coordination (panels-loader closes
   these when TODAY opens; showDetail/openLayersPanel close TODAY in return).
   One right-side sheet at a time — consumer-map discipline. */
window.CICloseDetail = closeDetail;
window.CICloseLayers = closeLayersPanel;
/* SHAREABLE LAYOUTS (2026-12-29): named layer/panel presets
   (public/layouts.js) read and write the operator's layer state through
   this one hook — the state itself stays owned here. get() returns a
   detached copy; set() applies known keys only and re-renders through the
   same path the layer toggles use. */
window.CILayoutState = {
  get() {
    return {
      layersOn: Object.assign({}, state.layersOn),
      hiddenDomains: Array.from(state.userHiddenDomains),
      hiddenSources: Array.from(state.userHiddenSources),
      hiddenSevs: Array.from(state.userHiddenSevs),
    };
  },
  set(s) {
    if (!s || typeof s !== 'object') return;
    if (s.layersOn) for (const k of Object.keys(state.layersOn)) if (k in s.layersOn) state.layersOn[k] = !!s.layersOn[k];
    if (Array.isArray(s.hiddenDomains)) state.userHiddenDomains = new Set(s.hiddenDomains);
    if (Array.isArray(s.hiddenSources)) state.userHiddenSources = new Set(s.hiddenSources);
    if (Array.isArray(s.hiddenSevs)) state.userHiddenSevs = new Set(s.hiddenSevs);
    syncLayerButtons(); renderMapLayers(); renderGlobeEntities(); renderLayersPanel();
  },
};
function domainRowsData(){
  const bd = (state.snap && state.snap.meta && state.snap.meta.byDomain) || {};
  const rows = [];
  if (Array.isArray(bd)) bd.forEach(d=>rows.push({ name: d.domain ?? d.name, count: d.count ?? 0 }));
  else Object.entries(bd).forEach(([k, v])=>rows.push({ name: k, count: typeof v === 'number' ? v : (v.count ?? 0) }));
  if (!rows.length && state.snap){ const c = {}; (state.snap.events || []).forEach(e=>{ c[e.domain || 'unknown'] = (c[e.domain || 'unknown'] || 0) + 1; }); Object.entries(c).forEach(([k, v])=>rows.push({ name: k, count: v })); }
  return rows.sort((a, b)=>b.count - a.count);
}
function sourceGroupsData(){
  /* Payload shapes, in order: (a) sources carry a string `pack` membership ->
     group by it; (b) pack sources carry pack:true + feeds:<n> (current live
     shape) -> FEED PACKS group + DIRECT SOURCES group; (c) neither -> flat. */
  const srcs = (state.snap && state.snap.sources) || [];
  if (srcs.some(s => typeof s.pack === 'string' && s.pack)){
    const groups = new Map();
    for (const s of srcs){ const g = s.pack || 'Other'; if (!groups.has(g)) groups.set(g, { name: g, tier: s.tier || null, members: [] }); groups.get(g).members.push(s); }
    return [...groups.values()];
  }
  if (srcs.some(s => s.pack === true)){
    return [
      { name: 'FEED PACKS', tier: null, members: srcs.filter(s => s.pack === true) },
      { name: 'DIRECT SOURCES', tier: null, members: srcs.filter(s => s.pack !== true) },
    ];
  }
  return [{ name: 'SOURCES', tier: null, members: srcs }];
}
function renderLayersPanel(){
  const body = $('#layers-body'); if (!body) return;
  const snap = state.snap;
  const evCount = snap ? (snap.events || []).length : 0;
  const milN = snap ? ((snap.layers || {}).aircraft || []).length : 0;
  const civN = snap ? ((snap.layers || {}).civilAircraft || []).length : 0;
  const layerDefs = [
    ['events', 'Events', evCount], ['clusters', 'Clusters', snap ? (snap.clusters || []).length : 0],
    ['routes', 'Connections', snap ? (snap.connections || []).length : 0],
    ['aircraft', 'Aircraft (mil)', milN], ['civilAircraft', 'Civil aircraft', civN],
  ];
  let h = '<div class="lp-sec">MAP LAYERS</div>' + layerDefs.map(([k, label, cnt]) =>
    `<label class="lp-row${state.layersOn[k] ? '' : ' off'}"><input type="checkbox" data-kind="layer" data-key="${k}"${state.layersOn[k] ? ' checked' : ''}><span>${label}</span><span class="cnt">${cnt}</span></label>`).join('');
  const dRows = domainRowsData();
  h += '<div class="lp-sec">DOMAINS</div>' + (dRows.length ? dRows.map(d => {
    const stageHidden = (state.stage.hiddenDomains || []).includes(d.name);
    return `<label class="lp-row${state.userHiddenDomains.has(d.name) ? ' off' : ''}"><input type="checkbox" data-kind="domain" data-key="${esc(d.name)}"${state.userHiddenDomains.has(d.name) ? '' : ' checked'}><span>${esc(d.name)}</span>${stageHidden ? '<span class="lp-tag">AGENT-HIDDEN</span>' : ''}<span class="cnt">${d.count}</span></label>`;
  }).join('') : '<div class="lp-note">No domains in this snapshot.</div>');
  for (const g of sourceGroupsData()){
    const visN = g.members.filter(s => !state.userHiddenSources.has(s.id)).length;
    const allVis = g.members.length > 0 && visN === g.members.length, noneVis = visN === 0;
    const feedsTot = g.members.reduce((a, s)=>a + (num(s.feeds) ?? 0), 0);
    h += `<div class="lp-sec"><label class="lp-row lp-pack-head"><input type="checkbox" data-kind="packgroup" data-key="${esc(g.name)}"${allVis ? ' checked' : ''}><span>${esc(g.name)}${g.tier ? ' · ' + esc(String(g.tier)).toUpperCase() : ''}</span><span class="cnt">${feedsTot ? feedsTot + ' feeds · ' : ''}${visN}/${g.members.length} on</span></label></div>`;
    h += g.members.map(s =>
      `<label class="lp-row sub${state.userHiddenSources.has(s.id) ? ' off' : ''}"><input type="checkbox" data-kind="source" data-key="${esc(s.id)}"${state.userHiddenSources.has(s.id) ? '' : ' checked'}><span class="dot ${esc(s.status || 'gated')}"></span><span class="src-name">${esc(s.name || s.id)}</span><span class="cnt">${num(s.feeds) != null ? s.feeds + 'f · ' : ''}${s.items ?? '—'}</span></label>`).join('')
      || '<div class="lp-note">No sources reported.</div>';
    body._packMembers = body._packMembers || {}; body._packMembers[g.name] = g.members.map(s => s.id);
  }
  const sevCounts = { critical: 0, high: 0, medium: 0, low: 0, none: 0 };
  if (snap) (snap.events || []).forEach(e => { sevCounts[sevNorm(e.severity)]++; });
  h += '<div class="lp-sec">SEVERITY</div>' + ['critical', 'high', 'medium', 'low', 'none'].map(sv =>
    `<label class="lp-row${state.userHiddenSevs.has(sv) ? ' off' : ''}"><input type="checkbox" data-kind="sev" data-key="${sv}"${state.userHiddenSevs.has(sv) ? '' : ' checked'}><span class="dot sev-${sv}"></span><span>${sv === 'none' ? 'None / unscored' : sv[0].toUpperCase() + sv.slice(1)}</span><span class="cnt">${sevCounts[sv]}</span></label>`).join('');
  body.innerHTML = h;
  /* mixed pack groups render indeterminate */
  document.querySelectorAll('#layers-body input[data-kind="packgroup"]').forEach(cb => {
    const members = (body._packMembers || {})[cb.dataset.key] || [];
    const vis = members.filter(id => !state.userHiddenSources.has(id)).length;
    cb.indeterminate = members.length > 0 && vis > 0 && vis < members.length;
  });
}
$('#layers-body') && $('#layers-body').addEventListener('change', e => {
  const cb = e.target; if (!cb || cb.tagName !== 'INPUT') return;
  const kind = cb.dataset.kind, key = cb.dataset.key, on = cb.checked;
  if (kind === 'layer'){
    state.layersOn[key] = on;
    if (key === 'posture') applyPostureVisibility();
    syncLayerButtons();
  } else if (kind === 'domain'){
    on ? state.userHiddenDomains.delete(key) : state.userHiddenDomains.add(key);
  } else if (kind === 'source'){
    on ? state.userHiddenSources.delete(key) : state.userHiddenSources.add(key);
  } else if (kind === 'packgroup'){
    const members = ($('#layers-body')._packMembers || {})[key] || [];
    members.forEach(id => { on ? state.userHiddenSources.delete(id) : state.userHiddenSources.add(id); });
  } else if (kind === 'sev'){
    on ? state.userHiddenSevs.delete(key) : state.userHiddenSevs.add(key);
  } else return;
  renderMapLayers(); renderGlobeEntities(); renderLayersPanel();
});
{ const lb = $('#layers-btn'); if (lb) lb.addEventListener('click', ()=>{ $('#layers-panel').hidden ? openLayersPanel() : closeLayersPanel(); }); }
{ const lc = $('#layers-close'); if (lc) lc.addEventListener('click', closeLayersPanel); }

/* ---------- Flat parent map: REMOVED (Dec 28, the operator's reversal) ----------
   The MapLibre flat parent surface is gone as a surface: no #map element, no
   init, no toggle. The Cesium globe below is the global view; daughter boards
   keep their own flat MapLibre (board.js, untouched). The guarded flat-render
   helpers above stay inert (map/mapReady are never set) so panels, feed and
   stage logic are unaffected. */

/* ---------- Globe (CesiumJS) — THE global surface (Dec 28 reversal) ----------
   The parent opens on the globe; there is no flat parent view or toggle.
   Same snapshot: clusters as count badges (members suppressed), events as
   severity points with top-score labels, aircraft as texture points,
   connections as polylines through the curvedLine points (reads as an arc
   on the sphere), HOME marker. All classes honor the layers panel. */
let globeActive = true, cesiumViewer = null, cesiumLoadPromise = null;
function loadCesium(){
  if (window.Cesium) return Promise.resolve(true);
  if (cesiumLoadPromise) return cesiumLoadPromise;
  cesiumLoadPromise = new Promise(resolve=>{
    window.CESIUM_BASE_URL = '/vendor/cesium/';
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/cesium/Widgets/widgets.css'; document.head.appendChild(css);
    const sc = document.createElement('script'); sc.src = '/vendor/cesium/Cesium.js';
    sc.onload = ()=>resolve(!!window.Cesium); sc.onerror = ()=>resolve(false);
    document.head.appendChild(sc);
  });
  return cesiumLoadPromise;
}
async function showGlobe(){
  globeActive = true;
  const wl = $('#wedge-layer'); if (wl) wl.style.display = 'none'; /* wedges retired (R4): node removed from index.html; guarded */
  const gv = $('#globe-view'); gv.hidden = false;
  const ok = await loadCesium();
  if (!globeActive) return; /* user flipped back while Cesium was loading */
  if (!ok){ gv.innerHTML = '<div class="globe-fallback">3D GLOBE LIBRARY FAILED TO LOAD</div>'; return; }
  if (!cesiumViewer){
    /* The ONLY base imagery is the bundled photographic earth texture
       (/assets/blue-marble.jpg — NASA Blue Marble, self-hosted): the
       viewer's first frame already has a real Earth on any network, and
       the globe's face never depends on a tile host answering. (Dec 28
       globe fix pass: the old OSM probe-and-swap is REMOVED — it made the
       base inconsistent frame-to-frame, street cartography wrapped on a
       sphere at orbit distance. The generated stand-in texture survives
       only as an offline fallback at /assets/blue-marble-generated.jpg.) */
    let bmProvider = null;
    try { bmProvider = await Cesium.SingleTileImageryProvider.fromUrl('/assets/blue-marble.jpg', { credit: 'NASA Blue Marble' }); }
    catch(e){
      try { bmProvider = await Cesium.SingleTileImageryProvider.fromUrl('/assets/blue-marble-generated.jpg', { credit: 'Land data: Natural Earth' }); }
      catch(e2){ bmProvider = null; }
    }
    const opts = {
      geocoder: false, homeButton: false, sceneModePicker: false, baseLayerPicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
      vrButton: false, selectionIndicator: false, infoBox: false,
    };
    const baseProvider = bmProvider;
    try{ opts.baseLayer = new Cesium.ImageryLayer(baseProvider); cesiumViewer = new Cesium.Viewer('globe-view', opts); }
    catch(e){ opts.baseLayer = undefined; opts.imageryProvider = baseProvider; cesiumViewer = new Cesium.Viewer('globe-view', opts); }
    cesiumViewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#020409');
    if (cesiumViewer.scene.globe) cesiumViewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a1626');
    /* Atmosphere rim: SkyAtmosphere gives the limb its blue glow against
       space. Shifts are gentle — calm product light, not a sci-fi poster. */
    try{
      const sa = cesiumViewer.scene.skyAtmosphere;
      if (sa){ sa.show = true; sa.hueShift = 0.02; sa.saturationShift = 0.15; sa.brightnessShift = 0.12; }
      const atm = cesiumViewer.scene.atmosphere;
      if (atm && 'lightIntensity' in atm) atm.lightIntensity = 16.0;
      if (cesiumViewer.scene.globe && 'atmosphereLightIntensity' in cesiumViewer.scene.globe)
        cesiumViewer.scene.globe.atmosphereLightIntensity = 16.0;
    }catch(e){}
    /* Globe fix pass rendering polish (Dec 28): full-resolution canvas,
       FXAA, ground atmosphere, sharp texture sampling, and NO scene
       lighting terminator on the base — the day/night shade belongs to
       the terminator module's own imagery layer, so the night side can
       never wash out into a black disc (frame 132 failure mode). The
       globe baseColor is a deep ocean, so even a texture hiccup reads
       as planet, never void. */
    try{
      const sc = cesiumViewer.scene;
      cesiumViewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 2);
      if (sc.postProcessStages && sc.postProcessStages.fxaa) sc.postProcessStages.fxaa.enabled = true;
      const gl = sc.globe;
      if (gl){
        gl.showGroundAtmosphere = true;
        gl.maximumScreenSpaceError = 1.5;
        gl.enableLighting = false;
        gl.baseColor = Cesium.Color.fromCssColorString('#10283f');
      }
    }catch(e){}
    /* Starfield enrichment: the vendored Tycho skybox alone reads sparse at
       globe framing, so add a fixed star shell (world-space points, depth-
       tested against the globe, deterministic seed). Tasteful density only. */
    try{
      const stars = new Cesium.PointPrimitiveCollection();
      const starCols = ['#ffffff', '#cfe0ff', '#ffe9c9', '#9fb8ff'];
      let seed = 1234567; const rnd = ()=>{ seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 2400; i++){
        const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rr = Math.sqrt(1 - u * u) * 4.2e8;
        stars.add({
          position: new Cesium.Cartesian3(rr * Math.cos(th), rr * Math.sin(th), u * 4.2e8),
          color: Cesium.Color.fromCssColorString(starCols[(rnd() * starCols.length) | 0]).withAlpha(0.3 + rnd() * 0.65),
          pixelSize: rnd() < 0.93 ? 1 : 2,
        });
      }
      cesiumViewer.scene.primitives.add(stars);
    }catch(e){}
    /* Imagery tuning for the photographic texture: gentle lift only —
       the photo already carries real terrain color; the old values were
       tuned to push contrast into the flat generated stand-in. */
    const tuneImagery = layer => { if (!layer) return;
      layer.brightness = 1.03; layer.contrast = 1.07; layer.saturation = 1.10; layer.gamma = 1.0; };
    if (bmProvider) tuneImagery(cesiumViewer.imageryLayers.get(0));
    const credit = cesiumViewer.creditDisplay && cesiumViewer.creditDisplay.container;
    if (credit) credit.style.display = 'none'; /* attribution lives in #attribution, as on the flat map */
    /* Lane P (2026-12-29): the instant-paint placeholder (#globe-paint)
       cross-fades out on the first REAL rendered frame — never on a
       timer — so the user watches a planet the whole boot, not a void. */
    try{ const gp = document.getElementById('globe-paint');
      if (gp){ const off = cesiumViewer.scene.postRender.addEventListener(()=>{ try{ off(); }catch(e){} gp.classList.add('gp-done'); setTimeout(()=>{ try{ gp.remove(); }catch(e){} }, 700); }); }
    }catch(e){}
    const handler = new Cesium.ScreenSpaceEventHandler(cesiumViewer.scene.canvas);
    handler.setInputAction(click=>{
      const picked = cesiumViewer.scene.pick(click.position);
      if (picked && picked.id && picked.id._crucixEventId){ const ev = findEvent(picked.id._crucixEventId); if (ev) openEventDetail(ev); return; }
      if (picked && picked.id && picked.id._crucixClusterId){
        const cl = ((state.snap && state.snap.clusters) || []).find(c=>c.id === picked.id._crucixClusterId);
        if (cl) openClusterDetail(cl, ((state.snap && state.snap.events) || []).filter(e=>(cl.eventIds||[]).includes(e.id)));
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    /* Default framing (Dec 28 globe fix pass): the disc fills the frame
       HEIGHT with a small margin (~9,200 km over HOME ≈ 82% of the
       vertical FOV) — the old 17,000 km framing left the globe at barely
       half the frame with dead space around it. Focus flights still dive
       on demand. */
    cesiumViewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(HOME ? HOME.lon : 0, HOME ? HOME.lat : 20, 9200000) });
    cesiumViewer.camera.moveEnd.addEventListener(()=>{ drawGlobe(); updateReadout(); updateCompass(); });
    cesiumViewer.camera.moveEnd.addEventListener(()=>{ scheduleFeedScope(); }); /* viewport feed scope: move-END only, debounced inside */
    scheduleFeedScope();
    updateReadout(); updateCompass(); drawGlobe();
    if (state._pendingFocus){ const f = state._pendingFocus; state._pendingFocus = null; state.stageFocusSeen = true; doFocusFlight(f); }
  } else {
    cesiumViewer.resize();
  }
  renderGlobeEntities();
}
/* Globe indicators — sized for orbit distance, not map zoom. Clusters render
   as count badges and suppress their member events (same grammar as the flat
   tiers); standalone events are severity dots, alerts largest; the top events
   by score carry text labels. Every class honors the layers panel state
   (layersOn + domain/source/severity visibility) — the panel governs the
   globe now that the flat parent is gone. */
/* Lane P (2026-12-29) — NO-FLICKER GLOBE ENTITIES. This function used to
   open with entities.removeAll() and rebuild every event/cluster/arc on
   EVERY snapshot push: the whole indicator set vanished and reappeared
   each sweep (the operator's flicker note). Now it builds the DESIRED set with
   a visual signature per entity and reconciles: an entity whose key and
   signature are unchanged is never touched — it stays on screen while
   its replacement data is already in hand. Only true deltas (new,
   moved, re-scored, re-labeled, vanished) are added/removed. */
const globeEntCache = new Map(); let globeEntViewer = null, globeRenderKey = null;
const snapIds = new WeakMap(); let snapIdCounter = 0;
function snapIdOf(s){ if (!s || typeof s !== 'object') return '0'; let id = snapIds.get(s); if (!id){ id = ++snapIdCounter; snapIds.set(s, id); } return 's' + id; }
function reconcileGlobeEntities(v, desired){
  for (const [key, rec] of globeEntCache){
    const d = desired.get(key);
    if (!d || d.sig !== rec.sig){ try { v.entities.remove(rec.ent); } catch(e){} globeEntCache.delete(key); }
  }
  for (const [key, d] of desired){
    if (!globeEntCache.has(key)){ const ent = d.make(); globeEntCache.set(key, { ent, sig: d.sig }); }
  }
}
function renderGlobeEntities(){
  if (!globeActive || !cesiumViewer || !window.Cesium) return;
  const v = cesiumViewer, C = Cesium;
  if (globeEntViewer !== v){ globeEntCache.clear(); globeEntViewer = v; globeRenderKey = null; }
  let camHNow = 9200000;
  try { camHNow = v.camera.positionCartographic.height || camHNow; } catch(e){}
  const renderKey = [snapIdOf(state.snap),
    JSON.stringify(state.layersOn || {}),
    [...(state.userHiddenDomains || [])].join(','), [...(state.userHiddenSources || [])].join(','), [...(state.userHiddenSevs || [])].join(','),
    (state.stage && state.stage.hiddenDomains || []).join(','), Math.round(Math.log2(Math.max(camHNow, 1) / 1000))].join('~');
  if (renderKey === globeRenderKey) return; /* nothing visual changed — hold the current frame */
  const desired = new Map();
  const put = (key, sig, make) => { desired.set(key, { sig, make }); };
  /* HOME marker — only when a home is actually set (item 23). No home:
     no entity at all, and the label always names the user's own home. */
  if (HOME) put('home', ['home', HOME.lat, HOME.lon, HOME.name || ''].join('|'), () => v.entities.add({
    position: C.Cartesian3.fromDegrees(HOME.lon, HOME.lat),
    point: { pixelSize: 10, color: C.Color.fromCssColorString('#34E0C8'), outlineColor: C.Color.WHITE, outlineWidth: 1.5 },
    label: { text: 'HOME · ' + String(HOME.name || 'HOME').toUpperCase(), font: '10px "Space Grotesk", sans-serif', fillColor: C.Color.fromCssColorString('#e8f0f2'), pixelOffset: new C.Cartesian2(0, -16), disableDepthTestDistance: Number.POSITIVE_INFINITY },
  }));
  const snap = state.snap;
  if (!snap){ reconcileGlobeEntities(v, desired); globeRenderKey = renderKey; window.__crucixGlobeEntities = v.entities.values.length; return; }
  const alertIds = new Set((snap.alerts || []).map(a=>a.id));
  const events = snap.events || [];
  /* clusters — count badges; membership suppresses member event dots */
  const memberIds = new Set();
  if (state.layersOn.clusters){
    (snap.clusters || []).filter(cl=>{
      const ds = cl.domains || []; if (ds.length && !ds.some(domainVisible)) return false;
      const ss = cl.sources || []; return !ss.length || ss.some(sourceVisible);
    }).forEach(cl=>{
      if (num(cl.lat) == null || num(cl.lon) == null) return;
      (cl.eventIds || []).forEach(id=>memberIds.add(id));
      const sev = sevNorm(cl.topSeverity);
      put('cl:' + cl.id, [cl.count, sev, cl.lat, cl.lon].join('|'), () => {
        const ent = v.entities.add({
          position: C.Cartesian3.fromDegrees(cl.lon, cl.lat),
          point: { pixelSize: 19, color: C.Color.fromCssColorString('#0b1a2e'), outlineColor: C.Color.fromCssColorString(SEV_FILL[sev] || SEV_FILL.none), outlineWidth: 2, disableDepthTestDistance: Number.POSITIVE_INFINITY },
          label: { text: String(cl.count ?? ''), font: 'bold 10px "JetBrains Mono", monospace', fillColor: C.Color.fromCssColorString('#dceefb'),
            horizontalOrigin: C.HorizontalOrigin.CENTER, verticalOrigin: C.VerticalOrigin.CENTER, disableDepthTestDistance: Number.POSITIVE_INFINITY },
        });
        ent._crucixClusterId = cl.id;
        return ent;
      });
    });
  }
  /* events — top rendered by score get title labels, DECLUTTERED
     (Dec 28 globe fix pass): candidates are the top 24 by score; a label
     is placed only if no already-placed label sits within a minimum
     angular separation that scales with camera height — labels are
     near-constant screen size, so degrees that are roomy close-in stack
     into one smear at orbit distance (frame 102's Northeast corridor).
     The cap stays 8 PLACED labels; the higher-scored label always wins
     a collision. Labels also fade with camera distance and are depth-
     tested, so far-side labels no longer bleed through the disc. */
  if (state.layersOn.events){
    const renderable = events.filter(ev=>num(ev.lat) != null && num(ev.lon) != null && eventVisible(ev) && !memberIds.has(ev.id));
    let camH = 9200000;
    try { camH = cesiumViewer.camera.positionCartographic.height || camH; } catch(e){}
    const minSepDeg = Math.max(3, Math.min(20, 20 * camH / 9200000));
    const placedLabels = [];
    const topIds = new Set();
    [...renderable].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0)).slice(0, 24).forEach(ev=>{
      if (topIds.size >= 8) return;
      const clash = placedLabels.some(p=>{
        const dLat = p.lat - ev.lat;
        let dLon = Math.abs(p.lon - ev.lon); if (dLon > 180) dLon = 360 - dLon;
        return Math.hypot(dLat, dLon * Math.cos(ev.lat * Math.PI / 180)) < minSepDeg;
      });
      if (!clash){ placedLabels.push(ev); topIds.add(ev.id); }
    });
    renderable.forEach(ev=>{
      const sev = sevNorm(ev.severity), isAlert = alertIds.has(ev.id), score = num(ev.score) ?? 0;
      const px = isAlert ? 15 : score >= 55 ? 10 : 8;
      const labelText = topIds.has(ev.id) ? String(ev.title || '').trim() : '';
      put('ev:' + ev.id, [sev, isAlert ? 1 : 0, px, labelText, ev.lat, ev.lon].join('|'), () => {
        const spec = {
          position: C.Cartesian3.fromDegrees(ev.lon, ev.lat),
          point: { pixelSize: px,
            color: C.Color.fromCssColorString(SEV_FILL[sev] || SEV_FILL.none),
            outlineColor: isAlert ? C.Color.WHITE : C.Color.fromCssColorString('#050b16'), outlineWidth: isAlert ? 2 : 1,
            disableDepthTestDistance: Number.POSITIVE_INFINITY },
        };
        if (labelText){
          spec.label = { text: labelText.length > 30 ? labelText.slice(0, 29) + '…' : labelText, font: '11px "Space Grotesk", sans-serif',
            fillColor: C.Color.fromCssColorString('#e8f0f2'), outlineColor: C.Color.fromCssColorString('#050b16'), outlineWidth: 2,
            style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, -14),
            translucencyByDistance: new C.NearFarScalar(12000000, 1.0, 30000000, 0.25) };
        }
        const ent = v.entities.add(spec);
        ent._crucixEventId = ev.id;
        return ent;
      });
    });
  }
  /* aircraft — owned by globe-movement.js (Lane 6 icon audit): contract
     plane glyphs, mil orange / civil sky, sized by size class; vessels,
     USNI reported and trains render there too. The old bare-dot block
     below stays only as a fallback if that module failed to load. */
  if (!window.GlobeMovement){
    const milAc = state.layersOn.aircraft && sourceVisible('adsb_mil') ? ((snap.layers && snap.layers.aircraft) || []) : [];
    const civAc = state.layersOn.civilAircraft && sourceVisible('adsb_civ') ? ((snap.layers && snap.layers.civilAircraft) || []) : [];
    [...milAc, ...civAc].forEach(ac=>{
      if (num(ac.lat) == null || num(ac.lon) == null) return;
      put('ac:' + (ac.id || ac.icao || ac.callsign || (ac.lat + ',' + ac.lon)), ac.lat + '|' + ac.lon, () => v.entities.add({ position: C.Cartesian3.fromDegrees(ac.lon, ac.lat),
        point: { pixelSize: 5, color: C.Color.fromCssColorString('rgba(127,206,240,.55)'), disableDepthTestDistance: Number.POSITIVE_INFINITY } }));
    });
  }
  /* connections — arcs through the same curvedLine points */
  if (state.layersOn.routes){
    [...(snap.connections || [])].sort((a,b)=>(num(b.score)??0)-(num(a.score)??0)).forEach((c, i)=>{
      if (!c.from || !c.to) return;
      const flat = [];
      curvedLine(c.from, c.to).forEach(p=>flat.push(p[1], p[0]));
      put('cn:' + i + ':' + flat[0] + ',' + flat[1] + '>' + flat[flat.length - 2] + ',' + flat[flat.length - 1], (i === 0 ? 'top' : 'std') + '|' + flat.length, () => v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(flat), width: i === 0 ? 2.5 : 1.25,
        material: C.Color.fromCssColorString(GLACIER).withAlpha(i === 0 ? 0.9 : 0.4), arcType: C.ArcType.GEODESIC } }));
    });
  }
  reconcileGlobeEntities(v, desired);
  globeRenderKey = renderKey;
  try { v.scene.requestRender(); } catch(e){}
  window.__crucixGlobeEntities = v.entities.values.length;
  if (window.GlobeMovement) window.GlobeMovement.attach(cesiumViewer); /* movement layer (globe-movement.js): aircraft/vessel/train contract glyphs as billboards, additive primitives */
  if (window.GlobeSpace) window.GlobeSpace.attach(cesiumViewer); /* space layer (globe-space.js): additive primitives, survives entities.removeAll() */
  if (window.GlobeEnergy) window.GlobeEnergy.attach(cesiumViewer); /* energy layer (globe-energy.js): major plants by fuel + interconnectors, same primitives contract */
  if (window.GlobeSites) window.GlobeSites.attach(cesiumViewer); /* sites layer (globe-sites.js): ancient/military/scientific catalogs, additive primitives */
  if (window.GlobeWanted) window.GlobeWanted.attach(cesiumViewer);
  if (window.GlobeHumanitarian) window.GlobeHumanitarian.attach(cesiumViewer); /* humanitarian layer (globe-humanitarian.js): HDX camp points, populations only with dates, additive primitives */ /* wanted layer (globe-wanted.js): country-level last-known markers only, additive primitives */
  if (window.GlobeLandmarks) window.GlobeLandmarks.attach(cesiumViewer); /* landmarks layer (globe-landmarks.js): labeled famous/reference tier of the landmarks pack, additive primitives; full universe is board-scale */
  if (window.GlobeUniversities) window.GlobeUniversities.attach(cesiumViewer); /* universities layer (globe-universities.js): ranked top-200 tier in gold, additive primitives; full universe is board-scale */
  if (window.GlobeExchanges) window.GlobeExchanges.attach(cesiumViewer); /* exchanges layer (globe-exchanges.js): 21 major stock exchanges, open green / lunch amber / closed dim from regular hours, additive primitives */
  if (window.GlobeRadio) window.GlobeRadio.attach(cesiumViewer); /* radio layer (globe-radio.js): Radio Browser geo-located stations as ~2° place cells, click a cell to list + play its stations (broadcast.js); additive primitives */
  if (window.GlobeMesh) window.GlobeMesh.attach(cesiumViewer); /* mesh layer (globe-mesh.js): Meshtastic/LoRa nodes + reports + hazard geometry; renders NOTHING unless a node is present (presence rule) */
  if (window.GlobeRail) window.GlobeRail.attach(cesiumViewer); /* rail layer (globe-rail.js): major rail/metro stations as a point class — lines are board-scale */
  if (window.GlobeCables) window.GlobeCables.attach(cesiumViewer); /* cable layer (globe-cables.js): TeleGeography published routes as hairlines + landing dots, additive primitives */
  if (window.GlobeAirspace) window.GlobeAirspace.attach(cesiumViewer); /* airspace layer (globe-airspace.js): standing conflict-zone tints at country granularity + temporary TFR geometry, additive ground primitives */
  if (window.GlobeWx) window.GlobeWx.attach(cesiumViewer); /* weather-visuals layer (globe-wx.js): live warning/outlook polygons as ground primitives UNDER the event markers + lightning cells contract, additive */
  if (window.GlobeInternet) window.GlobeInternet.attach(cesiumViewer); /* internet-health layer (globe-internet.js): IODA per-country state washes (GroundPrimitives), states expire to UNKNOWN past staleAfter */
  if (window.GlobeTerminator) window.GlobeTerminator.attach(cesiumViewer); /* terminator (globe-terminator.js): locally-computed night shade as imagery layer idx 1 + subsolar marker — attach BEFORE radar so radar imagery stacks above it */
  if (window.GlobeRadar) window.GlobeRadar.attach(cesiumViewer); /* radar layer (globe-radar.js): RainViewer animated radar/satellite imagery (IEM WMS fallback), frame-time chip */
  if (window.GlobeMeasure) window.GlobeMeasure.attach(cesiumViewer); /* measure+rings (globe-measure.js): click-to-measure on empty globe + HOME distance rings, additive primitives */
  if (window.GlobeMarkup) window.GlobeMarkup.attach(cesiumViewer); /* markup (globe-markup.js): the operator's geo-anchored ground-width ink on the globe, additive primitives */
  if (window.GlobePins) window.GlobePins.attach(cesiumViewer); /* pins (globe-pins.js): the operator's saved places from /api/pins, additive primitives; drop/edit/delete round-trip to the same store as the boards */
}
window.__crucixSetView = mode => { if (mode === 'globe') showGlobe(); }; /* screenshot/verify hook — globe is the only parent view */
window.__crucixGlobeCam = (lon, lat, altM) => { if (cesiumViewer){ /* honest zoom floor (globe-imagery.js): never frame the globe deeper than its loaded imagery can render sharp */ const fl = (window.CIGlobeImagery && window.CIGlobeImagery.floorM()) || 0; const alt = Math.max(altM || 9200000, fl); cesiumViewer.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt) }); renderGlobeEntities(); } }; /* screenshot hook: frame the globe (lon/lat/altitude), re-render so label declutter uses the framed height */

/* boot: the Cesium globe is the global surface (flat parent removed Dec 28,
   the operator's reversal) — open on it, then stage, snapshot, stream */
(async()=>{ showGlobe(); await fetchStage(); await fetchSnapshot(); connectStream(); })();
