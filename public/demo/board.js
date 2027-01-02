// Daughter board client — PRESENTATION REBUILD (2026-12-27 night).
// Contract unchanged: GET /api/boards, GET /api/boards/:id/snapshot.
// The first view failed its user: a dark disc of unlabeled bubbles. This build
// makes the MAP carry the story alone — cover the panels and the frame still
// answers: where am I, what's around me, where do I go, what's coming at me.
//   · Geography first: labeled cities + water, a labeled center and radius
//     ring, a scale bar.
//   · Routes ON the ground: every precomputed plan drawn over the road net,
//     egress solid / objective dotted, destinations labeled at the edge,
//     chokepoints marked on the selected line, invalidated = alert red.
//   · One icon language: shape + color = what it is. Size encodes NOTHING
//     (stated in the legend). Aircraft are their own glyph layer, never
//     mixed into the facility pins.
//   · Legend lives ON the map, grouped MOVEMENT / GROUND TRUTH / CONTEXT;
//     defaults are movement-critical, the board opens calm.
//
// MAPLIBRE PORT (2026-12-28): the ground changed — Esri raster tiles out,
// Protomaps vector base (public/assets/ci-style.json over PMTiles) in.
// The overlay design is FROZEN (screenshots 44/45 are the acceptance
// reference): same icons, route colors, chips, legend, panels, inbound
// strip. Only the engine under them moved Leaflet → MapLibre GL JS.
// Zoom semantics shifted with the engine: MapLibre zoom ≈ Leaflet zoom − 1
// for the same view, so every zoom threshold below is the Leaflet value − 1.
const $ = id => document.getElementById(id);
const SEV_COLOR = { critical: '#FF2E2E', high: '#FF7A29', moderate: '#E8B33C', low: '#7FCEF0' };
const params = new URLSearchParams(location.search);
let boardId = params.get('id') || ''; /* no shipped-in default board (item 23): loadBoards() falls back to the first configured board, and an install with no boards states that plainly */
let map = null, mapReady = null, current = null, framedFor = null, layerCtlEl = null;
let selectedRoute = null;
let hoverRoute = null;
const groups = {}; // name -> { markers: [maplibregl.Marker], layers: [layerId] }
const routeLines = {}; // plan id -> { bounds }
const routeBounds = {}; // plan id -> [[w,s],[e,n]]
// Layer visibility — defaults: movement-critical + ground-truth core ON,
// context minority (bridges, parent layer, radar) OFF. The board opens calm.
const vis = { /* CALM DEFAULTS (Dec 28, the operator 1:14 PM): movement + ground-truth + weather core ON; cameras and every heavy catalog (sites/military/science/bunkers/archaeology/camps/universities/wrecks/UNESCO/landmarks) OFF — each one checkbox away in this same panel.
  ENERGY DEFAULTS OFF (Dec 29, Lane R — the operator demo feedback Note 2): the whole ENERGY group (generation by fuel, turbines, grid lines, pipelines, interconnectors) plus the energy-sector facility rows (power plants, substations) now default OFF. the operator, first-hand on the demo: energy layers are "important but not absolutely crucial" and the stack of default-on layers made the board heavy and slow to load. Every one is one checkbox away in this same panel, and an explicit toggle now overrides the zoom floors (see manualVis) so the click is always visible. */
  routes: true, gauges: true, cameras: false, transit: true, raillines: true, metrolines: true, livetrains: true,
  fuel: true, hospital: true, pharmacy: true, airfields: true, wx: true, aircraft: true, milair: true, power: false,
  vessels: true, vessels_naval: true, vessels_cargo: true, vessels_tanker: true,
  vessels_passenger: true, vessels_fishing: true, vessels_pleasure: true, vessels_other: true,
  reported: true,
  substations: false, dams: true, waterworks: true, ports: true, firestations: true, cables: true, cableroutes: true,
  wastewater: false, police: false, comms: false,
  alerts: true, fires: true, marine: true, seismic: true,
  tradepoints: false,
  trails_hiking: true, trails_bike: false, parks: true,
  trailheads: true, campsites: true, peaks: true,
  /* MAP DOCTRINE (M1 fix pass, 2026-12-31 — walkthrough findings 3 + audit
     A §7): the point catalogs below (sites classes, humanitarian camps,
     outdoor POI, universities/wrecks/UNESCO, and every lm_* landmark class
     further down) now default ON. They were the audit's "absent by
     default" pattern — a visitor at default settings saw zero of the
     39,701 landmarks at any zoom. Their ZOOM floors (z12, famous/ranked
     tier z10.5) and span gates still govern WHEN they paint, so the board
     still opens calm; what changed is that zooming in now reveals them
     without a checkbox hunt — the map behaves like Apple/Google Maps:
     detail loads because you went there, not because you enabled it. */
  ancient: true, military: true, milclosed: true, science: true, bunkers: true, bunkersgone: true, doomsday: true,
  arch_rockart: true, arch_pyramids: true, arch_observatory: true, arch_underwater: true,
  arch_battlefields: true, arch_ghosttowns: true, arch_roads: true, arch_necropolis: true,
  arch_wonders: true, arch_fortresses: true,
  camps: true,
  universities: true, wrecks: true, unesco: true,
  evacroutes: true, evaczones: true, shelters: true, closures: true, fireperims: true,
  wxpoly: true, wxoutlook: true, lightning: true,
  gen_wind: false, gen_solar: false, gen_hydro: false, gen_nuclear: false, gen_geothermal: false,
  gen_coal: false, gen_gas: false, gen_oil: false, gen_biomass: false, gen_other: false,
  turbines: false, gridlines: false, interconnectors: false, pipelines: false,
  bridges: false, parent: false, radar: false, usgs: false,
  hillshade: true, terrain3d: false, satfloor: false, /* TERRAIN (Integration Wave 1, 2026-12-31) — Mapterhorn ground: hillshade ON by default so relief reads on the flat board; 3D extrusion + satellite floor are opt-in */
  lm_crater: true, lm_volcano: true, lm_embassy: true, lm_wonders: true, lm_curiosity: true,
  lm_monument: true, lm_sacred: true, lm_lighthouse: true, lm_crossing: true, lm_waterfall: true,
  lm_cave: true, lm_summit: true, lm_canyon: true, lm_sinkhole: true, lm_geyser: true,
  lm_glacier: true, lm_dam: true, lm_bridge: true, lm_tunnel: true, lm_lock: true,
  lm_structure: true, lm_mine: true, lm_cemetery: true,
  satellite: false, rings: false, markup: true, pins: true };
/* ESSENTIAL preset snapshot (fidelity item 30 / audit A2): the shipped calm
   defaults above, captured before any toggle can mutate `vis`. "Essential"
   in the panel's preset chips means exactly this state — crucial on, energy
   and heavy catalogs off — never a second, drifting definition. */
const ESSENTIAL_VIS = { ...vis };
/* ---------- explicit-toggle override (Dec 29, Lane R — Note 3) ----------
   THE BUG THE OPERATOR HIT: layer checkboxes flipped `vis`, but two silent
   gates sat between the checkbox and the pixels — the ZOOM_MIN floors
   (applyZoomGates force-disables a layer for every render below its
   floor; energy floors are z12 while boards open at z5–z7) and the span
   gates (plants draw only when the viewport span is <= 320 km, turbines
   <= 60 km). Clicking "Generation — wind" at board zoom changed nothing
   on screen, and the panel said nothing about why. A toggle that does
   not visibly do anything is a broken toggle.
   THE RULE NOW: the floors and span gates govern DEFAULT-ON layers only
   (they exist so the board opens calm and fast). A layer the operator
   has EXPLICITLY toggled this session is in manualVis, and manual intent
   wins over both gates — the draw functions cluster at low zoom, so the
   cost stays bounded — and the panel shows a "z12+" tag on any default-on
   layer currently hidden by its floor, so state is never silent again. */
const manualVis = new Set();
/* ---------- CISA critical-infrastructure sectors ----------
   Every facility class (OSM board inventory + global catalog) carries a
   sector; the layer panel's sector rows are the master gate — a sector
   switched OFF hides every facility in it, whatever its class toggle says.
   Sector ids are shared with the store (osm-infra props.sector, /api/infra
   record.sector); names are the CISA sector names. */
const CAT_SECTOR = { fuel: 'energy', power: 'energy', substation: 'energy',
  hospital: 'healthcare', pharmacy: 'healthcare', dam: 'dams',
  waterworks: 'water', wastewater: 'water',
  aerodrome: 'transportation', bridge: 'transportation', port: 'transportation', tradepoint: 'transportation',
  firestation: 'emergency', police: 'emergency', comms: 'communications', cable: 'communications' };
const CAT_KEY = { fuel: 'fuel', hospital: 'hospital', pharmacy: 'pharmacy', aerodrome: 'airfields', bridge: 'bridges',
  power: 'power', substation: 'substations', dam: 'dams', waterworks: 'waterworks', wastewater: 'wastewater',
  port: 'ports', firestation: 'firestations', police: 'police', comms: 'comms', cable: 'cables', tradepoint: 'tradepoints' };
const SECTOR_NAMES = { energy: 'Energy', dams: 'Dams', water: 'Water & Wastewater', healthcare: 'Healthcare & Public Health',
  transportation: 'Transportation Systems', emergency: 'Emergency Services', communications: 'Communications',
  food: 'Food & Agriculture', financial: 'Financial Services', information: 'Information Technology',
  government: 'Government Facilities', nuclear: 'Nuclear Reactors & Materials', chemical: 'Chemical',
  commercial: 'Commercial Facilities', manufacturing: 'Critical Manufacturing', defense: 'Defense Industrial Base' };
const SECTOR_ORDER = ['energy', 'dams', 'water', 'healthcare', 'transportation', 'emergency', 'communications',
  'food', 'financial', 'information', 'government', 'nuclear', 'chemical', 'commercial', 'manufacturing', 'defense'];
const sectorVis = {}; // sector id -> bool, default ON (facilities were on by default before sectors existed)

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function age(ms) { if (!ms) return 'never'; const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); if (s < 90) return s + 's ago'; if (s < 5400) return Math.round(s / 60) + 'm ago'; return Math.round(s / 3600) + 'h ago'; }
function ago(iso) { const t = Date.parse(iso); return Number.isFinite(t) ? age(t) : ''; }
function havKm(a, b) { const R = 6371, dLa = (b[0] - a[0]) * Math.PI / 180, dLo = (b[1] - a[1]) * Math.PI / 180;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)); }
// Destination point on a sphere — used for the radius-ring polygon + framing.
function destPt(lat, lon, distKm, brgDeg) { const d = distKm / 6371, br = brgDeg * Math.PI / 180, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
  const lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [la2 * 180 / Math.PI, lo2 * 180 / Math.PI]; }
/* ---------- UI-3 MAP modules (2026-12-31): CIFly (M3) + hover previews (M2) ----------
   board.html is owned by another lane, so these two modules load from
   here; every call site guards on their presence and falls back to the
   raw MapLibre call / no preview, so a failed module load can never
   break the board. */
for (const _ui3src of ['flyto.js', 'hover-preview.js', 'board-dial.js']) {
  const _sc = document.createElement('script'); _sc.src = _ui3src; _sc.async = true;
  document.head.appendChild(_sc);
}
/* M1 fix pass (2026-12-31): the radial dial's chrome + the night-mode
   re-skin live in their own stylesheets, loaded the same head-injection
   way so board.html stays untouched by this lane. */
for (const _ui3css of ['board-dial.css', 'board-night.css']) {
  const _lk = document.createElement('link'); _lk.rel = 'stylesheet'; _lk.href = _ui3css;
  document.head.appendChild(_lk);
}
function ciFlyTo(opts) { if (window.CIFly && map) CIFly.to(map, opts); else if (map) map.flyTo(opts); }
function ciFitBounds(bounds, opts) { if (window.CIFly && map) CIFly.fit(map, bounds, opts); else if (map) map.fitBounds(bounds, opts); }
/* Hover-preview binding for pooled markers: the spec object is LIVE —
   mkMarker refreshes its fields on every render pass, the pointer
   binding is attached exactly once per element. */
function bindHover(el, spec, mk, opts) {
  if (!el || !spec) return;
  if (!el._hpLive) el._hpLive = {};
  for (const k of Object.keys(el._hpLive)) delete el._hpLive[k];
  Object.assign(el._hpLive, spec);
  if (!el._hpLive.onPin) el._hpLive.onPin = opts.onClick || (opts.popupHtml && mk ? () => { try { mk.togglePopup(); } catch (e) {} } : null);
  if (el._hpBound) return;
  el._hpBound = true;
  const bind = () => { if (window.CIHoverPreview) CIHoverPreview.attach(el, el._hpLive); else setTimeout(bind, 250); };
  bind();
}
/* Generic preview from a marker's existing popup HTML (place class):
   title + first sub line, parsed from data already on the client. */
function previewFromPopup(html, cls) {
  const tmp = document.createElement('div'); tmp.innerHTML = html || '';
  const t = tmp.querySelector('.pop-title'), sub = tmp.querySelector('.pop-sub'), meta = tmp.querySelector('.pop-meta');
  const rows = [];
  if (sub && sub.textContent.trim()) rows.push(['Detail', sub.textContent.trim().slice(0, 64)]);
  if (meta && meta.textContent.trim()) rows.push(['Source', meta.textContent.trim().slice(0, 64)]);
  return { cls: cls || 'place', title: t ? t.textContent.trim() : 'Place', rows, mediaText: 'NO IMAGE' };
}

function boundsForRadius(c, radiusKm) { const ne = destPt(c.lat, c.lon, radiusKm * Math.SQRT2, 45), sw = destPt(c.lat, c.lon, radiusKm * Math.SQRT2, 225); return [[sw[1], sw[0]], [ne[1], ne[0]]]; }

/* Fetch scope (2026-12-31, S1 data lane, on M1's flag): the standing
   catalogs (infra, sites, landmarks, humanitarian) used to be fetched
   with the board's own radius as the bbox, so their markers stopped at
   the board circle — an invisible fence in the DATA even after the
   drawn ring and the render gates were removed (M1). The map doctrine
   is one continuous map: Regions are jump-to shortcuts, not fences.
   Catalog fetches now cover 3x the board radius (floor 75 km, cap
   250 km) around the region center, so panning well outside the circle
   still has content; rendering stays viewport-culled. Cameras and
   transit stops already fetch viewport-scoped and are unchanged. The
   board SNAPSHOT itself remains radius-scoped server-side by design
   (boards.js: "the board's contract is the circle") — the feed and the
   snapshot-carried layers are the region's own set; the widening here
   covers the standing-catalog families a panning visitor sees. */
function fetchRadiusKm(b) { return Math.min(Math.max((b.radiusKm || 25) * 3, 75), 250); }
function fetchBoundsForBoard(b) { return boundsForRadius(b.center, fetchRadiusKm(b)); }
// Basemap extract per board: the detailed Florida extracts cover home; a
// New York metro board rides the metro extracts; any other board rides
// the world extract (z0–6 — coarse ground, full-fidelity overlay data;
// named honestly in the infra census report). Street-detail archives for
// New York + Rotterdam swap in at street zooms via the detail policy
// below (2026-12-31).
const NY_WIDE_URL = 'pmtiles:///maps/new-york-wide.pmtiles';
const NY_DETAIL_URL = 'pmtiles:///maps/new-york.pmtiles';
const NY_WIDE_BOX = { w: -74.55, s: 40.32, e: -73.45, n: 41.13 }; // new-york-wide.pmtiles header bounds
const NY_DETAIL_BOX = { w: -74.06, s: 40.67, e: -73.88, n: 40.90 }; // new-york.pmtiles header bounds
const RT_DETAIL_URL = 'pmtiles:///maps/rotterdam.pmtiles';
const RT_DETAIL_BOX = { w: 3.92, s: 51.85, e: 4.68, n: 52.03 }; // rotterdam.pmtiles header bounds
function tilesetFor(b) { const c = b.center;
  const inFlorida = c.lat > 23.5 && c.lat < 32 && c.lon > -88.5 && c.lon < -79;
  if (inFlorida) return b.radiusKm <= 150 ? 'pmtiles:///maps/florida.pmtiles' : 'pmtiles:///maps/florida-wide.pmtiles';
  if (c.lat > NY_WIDE_BOX.s && c.lat < NY_WIDE_BOX.n && c.lon > NY_WIDE_BOX.w && c.lon < NY_WIDE_BOX.e) return NY_WIDE_URL;
  return 'pmtiles:///maps/world.pmtiles'; }

/* ---------- detail tileset policy (Lane N, 2026-12-29) ----------
   florida.pmtiles carries native geometry to z11 (its file header —
   an earlier version of this comment claimed z14; audit A §10 proved
   that false and the M1 pass corrected the constants below) and covers
   only Central Florida (header bounds below); florida-wide.pmtiles
   covers the whole state but only to z9. A wide Florida board (the home board) therefore
   used to spend its street zooms overzooming z11 geometry — generalized
   roads, no minor-street network, coarse curves — even over ground the
   z14 archive covers in full. Policy: when the operator zooms INTO the
   z14 box, the basemap source swaps to the z14 archive; when the view
   leaves the box or zooms back out, it swaps home. The swap is a source
   URL change only (the setUrl pattern renderAll already uses for board
   switches) — style, layers, overlays and markers are untouched.
   Hysteresis (enter: viewport fully inside the box eroded ~3 km at
   z>=11.25; exit: viewport escapes the box dilated ~3 km, or z<11.0)
   keeps the boundary from flapping. Generalized 2026-12-31: the same
   policy now runs off DETAIL_RULES (below) — florida-wide homes swap to
   the Florida z14 archive, new-york-wide homes swap to the New York
   core archive, and world homes swap to the Rotterdam archive inside
   its box. Boards with no rule are untouched. */
const FL_DETAIL_URL = 'pmtiles:///maps/florida.pmtiles';
const FL_WIDE_URL = 'pmtiles:///maps/florida-wide.pmtiles';
const FL_DETAIL_BOX = { w: -82.60, s: 27.90, e: -80.10, n: 29.70 }; // florida.pmtiles header bounds
let detailTilesetOn = false;
function syncDetailTileset() {
  if (!map || !current) return;
  const src = map.getSource('basemap');
  if (!src || !src.setUrl) return;
  const home = tilesetFor(current.board);
  let want = home;
  const rule = DETAIL_RULES.find(r => r.home === home);
  if (rule) {
    const z = map.getZoom(), vb = map.getBounds(), M = 0.03; // ~3 km, degrees
    const box = archiveBounds(rule.url) || rule.box; // header truth when resolved (demo/prod cuts differ)
    const inside = m => vb.getWest() >= box.w + m && vb.getEast() <= box.e - m &&
      vb.getSouth() >= box.s + m && vb.getNorth() <= box.n - m;
    if (!detailTilesetOn && z >= 11.25 && inside(M)) detailTilesetOn = true;
    else if (detailTilesetOn && (z < 11.0 || !inside(-M))) detailTilesetOn = false;
    if (detailTilesetOn) want = rule.url;
  } else detailTilesetOn = false;
  if (src.url !== want) { try { src.setUrl(want); } catch {} }
  window.__tilesetActive = src.url || want;
}

/* ---------- world underlay + regional boosters + jump prep ----------
   (No-void jumps, 2026-12-29; continuity pass, Lane R2, 2027-01-01)
   The basemap source is bound to the board: a board's archive contains
   no tiles outside its extract, so any camera move landing outside it
   (region enter, a worldwide nav/command-bar jump, a far story) used to
   paint the style background — a black void — forever. Fix: clone
   stacks of the whole basemap layer sheet on underlay archives,
   inserted UNDER the board's own layers:
     worldbase   — world.pmtiles, full planet (production z0–7; the
                   demo extract is z0–6 with the heaviest context
                   layers filtered out — see extract-pmtiles.py).
     boostbase-us / boostbase-eu — regional mid-zoom archives
                   (production z0–9, demo z0–8) over the two demo
                   boards' home continents, so a pan off the board
                   keeps real road networks and town labels at mid
                   zooms instead of dropping straight to the coarse
                   world ceiling.
   Exactly ONE underlay stack is visible at a time (the board's own
   stack always paints above it): none when the view sits comfortably
   inside the active board archive, a booster when the view centre is
   inside its box past the world ceiling, else the world stack. The
   pre-R2 underlay cloned only lines/labels (M1 ghosting fix) — which
   left water/earth/landcover unpainted outside the box, so coastlines
   vanished at the archive edge and the box read as a pasted sticker
   (the operator's 2027-01-01 pan footage). Ground fills are cloned again:
   every archive is cut from the SAME planet build (planetiler
   buildtime 2026-03-28, v4.15.2 — verified in every header), so at
   shared zooms the ground geometry is the same geometry, and the
   fills are uniform-colour, so residual overdraw is a union, never a
   doubling. Line/label doubling against the BOARD stack is still
   governed by the comfortably-inside gate, as before. jump-gate.js
   does the prefetch/hold half; __crucixJumpPrep below is its hook. */
const WORLD_URL = 'pmtiles:///maps/world.pmtiles';
const WORLD_PATH = '/maps/world.pmtiles';
const BOOSTERS = [
  { key: 'us', srcId: 'boostbase-us', prefix: 'bu-', url: 'pmtiles:///maps/boost-us.pmtiles', path: '/maps/boost-us.pmtiles', box: { w: -80.5, s: 34.5, e: -69.5, n: 45.5 } },
  { key: 'eu', srcId: 'boostbase-eu', prefix: 'be-', url: 'pmtiles:///maps/boost-eu.pmtiles', path: '/maps/boost-eu.pmtiles', box: { w: -3, s: 49, e: 10, n: 54.5 } },
];
const ARCHIVE_BOUNDS = {
  [FL_DETAIL_URL]: FL_DETAIL_BOX, // florida.pmtiles header bounds
  [FL_WIDE_URL]: { w: -87.20, s: 24.20, e: -75.40, n: 33.40 }, // florida-wide.pmtiles header bounds
  [NY_DETAIL_URL]: NY_DETAIL_BOX, // new-york.pmtiles header bounds
  [NY_WIDE_URL]: NY_WIDE_BOX, // new-york-wide.pmtiles header bounds
  [RT_DETAIL_URL]: RT_DETAIL_BOX, // rotterdam.pmtiles header bounds
};
/* Fallback values are the archives' own header maxzooms (audit A §2/§10
   tile-level probe, 2026-12-31): florida 11, florida-wide 9 — earlier
   code claimed 14/11, which sized the jump-prep prefetch on a false
   premise. The DEMO carries different cuts of several archives than
   production (zoom-capped / bbox-clipped extracts), so these constants
   are only fallbacks: resolveArchiveMeta() below replaces them with
   each served file's real PMTiles header at runtime. */
const ARCHIVE_MAXZOOM = { [FL_DETAIL_URL]: 11, [FL_WIDE_URL]: 9, [WORLD_URL]: 6,
  [NY_DETAIL_URL]: 14, [NY_WIDE_URL]: 12, [RT_DETAIL_URL]: 14 };
/* Detail-swap rules for syncDetailTileset (defined above; evaluated at
   call time, after every const here exists). */
const DETAIL_RULES = [
  { home: FL_WIDE_URL, url: FL_DETAIL_URL, box: FL_DETAIL_BOX },
  { home: NY_WIDE_URL, url: NY_DETAIL_URL, box: NY_DETAIL_BOX },
  { home: WORLD_URL, url: RT_DETAIL_URL, box: RT_DETAIL_BOX },
];
/* Header truth (Lane R2): read each archive's real bounds + maxzoom
   from its PMTiles header once the pmtiles lib is up, and re-settle
   the underlay/detail decisions on the true values. Deployments whose
   files are missing or unreadable keep the coded fallbacks. */
const ARCHIVE_META = {};
/* Session-level negative cache (Fix Lane 2, 2027-01-01 — audit S-5):
   an archive whose header request FAILS is dead for the rest of this
   session. It is never selected as an underlay, never handed to the
   jump gate for prefetch, and never probed again — the perpetual-404
   loop (boost-us / boost-eu, whose extracts have not landed anywhere)
   dies after exactly one failed header request per archive per
   session. The door stays open for the day the real archives land: a
   fresh session probes again. */
const ARCHIVE_DEAD = new Set();
function archiveDead(url) { return ARCHIVE_DEAD.has(url); }
function archiveLive(url) { const m = ARCHIVE_META[url]; return !!m && !m.dead && !!m.bounds; }
function archiveBounds(url) { const m = ARCHIVE_META[url]; return (m && m.bounds) || ARCHIVE_BOUNDS[url] || null; }
function archiveMaxzoom(url) { const m = ARCHIVE_META[url]; return (m && m.maxzoom) || ARCHIVE_MAXZOOM[url] || 6; }
let archiveMetaStarted = false;
function resolveArchiveMeta() {
  if (archiveMetaStarted) return; archiveMetaStarted = true;
  if (!window.pmtiles || !window.pmtiles.PMTiles) return;
  const urls = [WORLD_URL, NY_WIDE_URL, NY_DETAIL_URL, RT_DETAIL_URL, FL_DETAIL_URL, FL_WIDE_URL, ...BOOSTERS.map(b => b.url)];
  for (const u of urls) {
    try {
      const p = new window.pmtiles.PMTiles(location.origin + u.replace('pmtiles://', ''));
      p.getHeader().then(h => {
        if (h && isFinite(h.minLon) && isFinite(h.maxLon) && isFinite(h.maxZoom)) {
          ARCHIVE_META[u] = { bounds: { w: h.minLon, s: h.minLat, e: h.maxLon, n: h.maxLat }, maxzoom: h.maxZoom };
          try { installLiveBoosterStacks(); } catch {}
          try { syncWorldUnderlay(); } catch {}
          try { syncDetailTileset(); } catch {}
        } else { ARCHIVE_DEAD.add(u); ARCHIVE_META[u] = { dead: true }; try { syncWorldUnderlay(); } catch {} }
      }).catch(() => { ARCHIVE_DEAD.add(u); ARCHIVE_META[u] = { dead: true }; try { syncWorldUnderlay(); } catch {} });
    } catch { ARCHIVE_DEAD.add(u); ARCHIVE_META[u] = { dead: true }; }
  }
}
let underlayStacks = []; // [{key, ids}] — key 'world' or a BOOSTERS key
let underlayActive; // undefined = unset, null = none, else the visible stack's key
function addWorldUnderlay(style) {
  if (!style || !style.sources || !style.sources.basemap) return;
  // Only the vector basemap sheet clones onto the underlay sources.
  // Other sources (the Mapterhorn raster-dem behind ci-hillshade,
  // Integration Wave 1) are global already and must NOT be retargeted —
  // a hillshade layer pointed at a vector source fails style validation
  // and takes the whole style down with it.
  /* Booster stacks are NOT built here anymore (Fix Lane 2, 2027-01-01
     — audit S-5): a MapLibre vector source initialises by fetching its
     archive header the moment the style loads, layer visibility or
     not, so a booster source whose archive is missing errored at style
     load and its source NEVER reported loaded — map.loaded() could
     never sustain while a dead booster source sat in the style. A
     booster stack is now installed live (addBoosterStackLive) only
     after that booster's header has resolved for real. */
  const defs = [{ key: 'world', srcId: 'worldbase', prefix: 'wb-', url: WORLD_URL }];
  const all = [];
  underlayStacks = [];
  for (const d of defs) {
    if (style.sources[d.srcId]) { underlayStacks.push({ key: d.key, ids: (style.layers || []).filter(l => l.source === d.srcId).map(l => l.id) }); continue; }
    style.sources[d.srcId] = { type: 'vector', url: d.url, attribution: style.sources.basemap.attribution };
    const clones = [];
    for (const l of style.layers) {
      if (l.source !== 'basemap') continue;
      /* Underlay clones start HIDDEN (Fix Lane 2, 2027-01-01 — audit
         S-5): syncWorldUnderlay() shows exactly the one stack the view
         needs, and a booster stack may only be shown after its header
         has resolved live. Starting visible made MapLibre request
         booster tiles from first paint — before any selection logic
         ran — so a missing booster archive 404'd perpetually and kept
         map.loaded() from ever sustaining. */
      clones.push({ ...l, id: d.prefix + l.id, source: d.srcId, layout: { ...(l.layout || {}), visibility: 'none' } });
    }
    underlayStacks.push({ key: d.key, ids: clones.map(c => c.id) });
    all.push(...clones); // world first, boosters above it, board sheet above all
  }
  const idx = style.layers.findIndex(l => l.source);
  style.layers.splice(idx < 0 ? style.layers.length : idx, 0, ...all);
}
/* Install a booster's underlay stack into the LIVE map — called only
   once that booster's PMTiles header has resolved (archiveLive), so a
   missing booster never becomes a MapLibre source at all (see the
   addWorldUnderlay note). Clones the board sheet off the live style,
   inserts it above the world clones and below the board's own layers,
   starts hidden; syncWorldUnderlay() decides visibility. */
function addBoosterStackLive(b) {
  if (!map || !map.getStyle || map.getSource(b.srcId)) return;
  const style = map.getStyle();
  if (!style || !style.sources || !style.sources.basemap) return;
  const boardLayers = (style.layers || []).filter(l => l.source === 'basemap');
  if (!boardLayers.length) return;
  try { map.addSource(b.srcId, { type: 'vector', url: b.url, attribution: style.sources.basemap.attribution }); } catch { return; }
  const ids = [];
  for (const l of boardLayers) {
    const clone = { ...l, id: b.prefix + l.id, source: b.srcId, layout: { ...(l.layout || {}), visibility: 'none' } };
    try { map.addLayer(clone, boardLayers[0].id); ids.push(clone.id); } catch {}
  }
  if (ids.length) underlayStacks.push({ key: b.key, ids });
}
function installLiveBoosterStacks() {
  for (const b of BOOSTERS) if (archiveLive(b.url)) addBoosterStackLive(b);
}
/* Pick the one underlay stack for the current (or destination) view.
   Hysteresis mirrors the pre-R2 pattern: a stack switches off only
   when the view is comfortably inside the board archive (eroded
   ~5 km); it comes back the moment the view escapes the box dilated
   ~2 km. Booster enter/stay margins work the same way on the view
   centre. */
function pickUnderlay(destBbox) {
  const src = map && map.getSource('basemap');
  if (!src) return null;
  let vb, clng, clat;
  const zoom = map.getZoom();
  if (destBbox) { vb = destBbox; clng = (vb.w + vb.e) / 2; clat = (vb.s + vb.n) / 2; }
  else { const b = map.getBounds(); vb = { w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() }; const c = map.getCenter(); clng = c.lng; clat = c.lat; }
  const inside = (bx, m) => vb.w >= bx.w + m && vb.e <= bx.e - m && vb.s >= bx.s + m && vb.n <= bx.n - m;
  const isWorldBase = src.url === WORLD_URL;
  const box = archiveBounds(src.url);
  if (box && !isWorldBase && (underlayActive === null ? inside(box, -0.02) : inside(box, 0.05))) return null;
  if (zoom >= archiveMaxzoom(WORLD_URL) + 0.25) {
    for (const b of BOOSTERS) {
      // A booster whose header never resolved (file missing/unreadable
      // in this deployment) is never selected — the world stack serves
      // its box instead of a void. A booster whose header FAILED is
      // session-dead (ARCHIVE_DEAD, Fix Lane 2): likewise never
      // selected, and never re-probed this session.
      if (!archiveLive(b.url)) continue;
      const m = underlayActive === b.key ? -0.15 : 0.05;
      if (clng >= b.box.w + m && clng <= b.box.e - m && clat >= b.box.s + m && clat <= b.box.n - m) return b.key;
    }
  }
  return isWorldBase ? null : 'world';
}
function syncWorldUnderlay(destBbox) {
  if (!map || !underlayStacks.length) return;
  const want = pickUnderlay(destBbox || null);
  if (want === underlayActive) return;
  underlayActive = want;
  for (const st of underlayStacks) {
    const vis = st.key === want ? 'visible' : 'none';
    for (const id of st.ids) { try { map.setLayoutProperty(id, 'visibility', vis); } catch {} }
  }
  window.__worldUnderlayOn = want !== null && want !== undefined;
  window.__underlayActive = want;
}
/* Jump-gate hook: before a gated jump, arm the underlay for the
   destination and hand the gate the archives worth prefetching (world
   always; a booster when the destination intersects its box; the
   active board archive when the destination intersects it). Bounds
   and maxzooms are the header-resolved values when available. */
window.__crucixJumpPrep = function (destBbox) {
  try { syncWorldUnderlay(destBbox || null); } catch {}
  const archives = [{ path: WORLD_PATH, maxzoom: archiveMaxzoom(WORLD_URL) }];
  try {
    if (destBbox) for (const b of BOOSTERS) {
      /* Only a booster with a LIVE resolved header is worth prefetching
         (Fix Lane 2, 2027-01-01 — audit S-5): handing a missing booster
         to the jump gate made its prefetch reader hammer the tile host
         with header/tile requests that all 404'd, on every gated jump,
         forever. Session-dead and never-resolved boosters are skipped;
         the world archive always covers the destination. */
      if (!archiveLive(b.url)) continue;
      if (destBbox.e >= b.box.w && destBbox.w <= b.box.e && destBbox.n >= b.box.s && destBbox.s <= b.box.n)
        archives.push({ path: b.path, maxzoom: archiveMaxzoom(b.url), bounds: b.box });
    }
    const src = map && map.getSource('basemap');
    if (src && src.url && src.url !== WORLD_URL) {
      archives.push({ path: src.url.replace('pmtiles://', ''), maxzoom: archiveMaxzoom(src.url), bounds: archiveBounds(src.url) });
    }
  } catch {}
  return { archives };
};

/* ---------- one icon language ---------- */
const ICONS = {
  fuel:     { bg: '#F2B33D', svg: '<svg viewBox="0 0 24 24"><path fill="#261900" d="M6.5 2h7a1 1 0 0 1 1 1v18h-9V3a1 1 0 0 1 1-1zm1.5 2.5V10h5V4.5h-5z"/><path d="M15 8.5 18 12v5.2a1.8 1.8 0 0 0 3.6 0V10.4L19 7" fill="none" stroke="#261900" stroke-width="1.8"/></svg>' },
  hospital: { bg: '#E5484D', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M9.2 3.5h5.6v5.6h5.6v5.6h-5.6v5.6H9.2v-5.6H3.6V9.1h5.6z"/></svg>' },
  pharmacy: { bg: '#12836F', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.4" fill="none" stroke="#fff" stroke-width="2"/><path fill="#fff" d="M10.2 7.9h3.6v2.3h2.3v3.6h-2.3v2.3h-3.6v-2.3H7.9v-3.6h2.3z"/></svg>' },
  plane:    { bg: '#7FCEF0', svg: '<svg viewBox="0 0 24 24"><path fill="#06283D" d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>' },
  bolt:     { bg: '#FFE066', svg: '<svg viewBox="0 0 24 24"><path fill="#2A2100" d="M7 2v11h3v9l7-12h-4l4-8z"/></svg>' },
  gauge:    { bg: '#34E0C8', svg: '<svg viewBox="0 0 24 24"><path fill="#04302A" d="M12 2.9s6.6 7.1 6.6 11.6a6.6 6.6 0 1 1-13.2 0C5.4 10 12 2.9 12 2.9z"/></svg>' },
  waves:    { bg: '#2E7FC2', svg: '<svg viewBox="0 0 24 24"><path d="M2.5 8.5c3-3.2 6-3.2 9.5 0s6.5 3.2 10 0M2.5 15.5c3-3.2 6-3.2 9.5 0s6.5 3.2 10 0" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/></svg>' },
  anchor:   { bg: '#4FA8D8', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.6" r="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M12 6.6V21M8.2 10.8h7.6M4 14.2a8 8 0 0 0 16 0M4 14.2 2.8 17M4 14.2l2.8 1M20 14.2l1.2 2.8M20 14.2l-2.8 1" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>' },
  flame:    { bg: '#E4572E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z"/></svg>' },
  warn:     { bg: '#FFB35C', svg: '<svg viewBox="0 0 24 24"><path fill="#1A1000" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>' },
  warnRed:  { bg: '#FF2E2E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>' },
  flag:     { bg: '#BFE9FF', svg: '<svg viewBox="0 0 24 24"><path fill="#0B2A3F" d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z"/></svg>' },
  camera:   { bg: '#7A6FD0', svg: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6.5" width="19" height="12.5" rx="2" fill="#fff"/><path d="M9 6.5 10.8 3.5h2.4L15 6.5z" fill="#fff"/><circle cx="12" cy="12.7" r="3.4" fill="#7A6FD0"/></svg>' },
  stone:    { bg: '#C89B5A', svg: '<svg viewBox="0 0 24 24"><path fill="#2A1C05" d="M4 21V9.5A1.5 1.5 0 0 1 6.5 8.2l.6.2A1.5 1.5 0 0 1 8 9.8V21H4zm12 0V9.8a1.5 1.5 0 0 1 .9-1.4l.6-.2A1.5 1.5 0 0 1 20 9.5V21h-4zM3 3.2A1.3 1.3 0 0 1 4.3 1.9h15.4A1.3 1.3 0 0 1 21 3.2v1.6a1.3 1.3 0 0 1-1.3 1.3H4.3A1.3 1.3 0 0 1 3 4.8V3.2z"/></svg>' },
  milbase:  { bg: '#5F7186', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>' },
  atom:     { bg: '#E8B33C', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.9" fill="#2A2100"/><g fill="none" stroke="#2A2100" stroke-width="1.5"><ellipse cx="12" cy="12" rx="9.5" ry="3.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)"/></g></svg>' },
  biohazard: { bg: '#C2255C', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.7" fill="#fff"/><circle cx="12" cy="12" r="8" fill="none" stroke="#fff" stroke-width="2.2" stroke-dasharray="13.6 3.17" transform="rotate(-90 12 12)"/><circle cx="12" cy="12" r="4.9" fill="none" stroke="#fff" stroke-width="1.8" stroke-dasharray="8.2 2.06" transform="rotate(30 12 12)"/><path d="M12 12 12 7.2M12 12 7.8 14.4M12 12 16.2 14.4" stroke="#fff" stroke-width="1.6"/></svg>' },
  bunker:   { bg: '#5C6650', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M2.5 20.5v-3.2A9.5 8.2 0 0 1 12 9a9.5 8.2 0 0 1 9.5 8.3v3.2h-19zM8 13.2h8v2.1H8z"/></svg>' },
  mortar:   { bg: '#3E6FB0', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 3.5 1.5 9 12 14.5 21 10.1V15h2V9L12 3.5zM5.8 12.7v4.1c0 1.8 2.8 3.2 6.2 3.2s6.2-1.4 6.2-3.2v-4.1l-6.2 3.1-6.2-3.1z"/></svg>' },
  mortarGold: { bg: '#E8B33C', svg: '<svg viewBox="0 0 24 24"><path fill="#2A2100" d="M12 3.5 1.5 9 12 14.5 21 10.1V15h2V9L12 3.5zM5.8 12.7v4.1c0 1.8 2.8 3.2 6.2 3.2s6.2-1.4 6.2-3.2v-4.1l-6.2 3.1-6.2-3.1z"/></svg>' },
  bus:      { bg: '#4C7DD9', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4.5 3.5h15a1 1 0 0 1 1 1V16a2 2 0 0 1-2 2h-.5v2.2a1.3 1.3 0 0 1-1.3 1.3h-1.4a1.3 1.3 0 0 1-1.3-1.3V18H10v2.2a1.3 1.3 0 0 1-1.3 1.3H7.3A1.3 1.3 0 0 1 6 20.2V18h-.5a2 2 0 0 1-2-2V4.5a1 1 0 0 1 1-1zm1 2v5h13v-5h-13zM7.2 15.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zm9.6 0a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z"/></svg>' },
  train:    { bg: '#7A5FD0', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M5.5 2.5h13a1 1 0 0 1 1 1V15a3.5 3.5 0 0 1-3.5 3.5c-.5 0-.9-.1-1.4-.3L16.8 21a.9.9 0 0 1-1.3 1.2L12 19.6l-3.5 2.6A.9.9 0 0 1 7.2 21l2.2-2.8c-.5.2-.9.3-1.4.3A3.5 3.5 0 0 1 4.5 15V3.5a1 1 0 0 1 1-1zm1 2.5v5h11v-5h-11zM8.3 15.9a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zm7.4 0a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z"/></svg>' },
  bridge:   { bg: '#5B6B7C', svg: '<svg viewBox="0 0 24 24"><path d="M2.5 19h19M4.5 19a7.5 6.5 0 0 1 15 0M12 12.5V19M7.2 15 12 19l4.8-4" fill="none" stroke="#fff" stroke-width="1.8"/></svg>' },
  pylon:    { bg: '#E8B33C', svg: '<svg viewBox="0 0 24 24"><path fill="#2A2100" d="M10.2 2h3.6l.7 4.5h-1.8L15.8 22h-2.4l-1.4-7.2L10.6 22H8.2l3.1-15.5H9.5z"/><path fill="#2A2100" d="M5 6.5 12 4l7 2.5v2L12 6.2 5 8.5z"/></svg>' },
  dam:      { bg: '#3D7EA6', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M8 3h8l1.5 18h-11z"/><path d="M1.8 7.5c1.8-1.5 3.6-1.5 5.4 0M1.8 12c1.8-1.5 3.6-1.5 5.4 0M16.8 7.5c1.8-1.5 3.6-1.5 5.4 0M16.8 12c1.8-1.5 3.6-1.5 5.4 0" stroke="#fff" fill="none" stroke-width="1.6"/></svg>' },
  drop:     { bg: '#2E7FC2', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.9s6.6 7.1 6.6 11.6a6.6 6.6 0 1 1-13.2 0C5.4 10 12 2.9 12 2.9z"/></svg>' },
  wdrop:    { bg: '#5F7161', svg: '<svg viewBox="0 0 24 24"><path d="M12 2.9s6.6 7.1 6.6 11.6a6.6 6.6 0 1 1-13.2 0C5.4 10 12 2.9 12 2.9z" fill="none" stroke="#fff" stroke-width="1.7"/><path fill="#fff" d="M9.8 11.2h4.4L12 15z"/></svg>' },
  port:     { bg: '#1B4F72', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.6" r="2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M12 6.6V21M8.2 10.8h7.6M4 14.2a8 8 0 0 0 16 0M4 14.2 2.8 17M4 14.2l2.8 1M20 14.2l1.2 2.8M20 14.2l-2.8 1" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>' },
  bell:     { bg: '#B03A2E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.5a6 6 0 0 0-6 6v3.8L4.2 16h15.6L18 12.3V8.5a6 6 0 0 0-6-6zM9.8 18a2.3 2.3 0 0 0 4.4 0z"/></svg>' },
  shield:   { bg: '#2C3E70', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2 4.5 4.8v6.1c0 4.9 3.2 8.9 7.5 10.6 4.3-1.7 7.5-5.7 7.5-10.6V4.8z"/><path fill="#2C3E70" d="M12 6.2l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z"/></svg>' },
  tower:    { bg: '#8E44AD', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 7.5 15.5 22h-2.2L12 16.8 10.7 22H8.5z"/><circle cx="12" cy="5.6" r="1.6" fill="#fff"/><path d="M7.4 3.4a6.8 6.8 0 0 0 0 5.4M16.6 3.4a6.8 6.8 0 0 1 0 5.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>' },
  cable:    { bg: '#0E7C7B', svg: '<svg viewBox="0 0 24 24"><circle cx="8.6" cy="15.4" r="4.8" fill="none" stroke="#fff" stroke-width="2.1"/><circle cx="15.4" cy="8.6" r="4.8" fill="none" stroke="#fff" stroke-width="2.1"/></svg>' },
  hub:      { bg: '#B7791F', svg: '<svg viewBox="0 0 24 24"><path d="M12 3.5 20.5 12 12 20.5 3.5 12Z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="#fff"/></svg>' },
  ship:     { bg: '#3E6B8C', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 1.2 15.9 6.8 15 21.6h-6L8.1 6.8Z"/><rect x="10" y="9.8" width="4" height="3.6" fill="#3E6B8C"/></svg>' },
  generic:  { bg: '#7FCEF0', svg: '<svg viewBox="0 0 24 24"><path fill="#06283D" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>' },
  signpost: { bg: '#7C5C2E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M11 2h2v20h-2z"/><path fill="#fff" d="M13 3.8 20.5 6.3 13 8.8zM11 9.8 3.5 12.3 11 14.8z"/></svg>' },
  parking:  { bg: '#2E5FA3', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M7 21.5v-19h6.4a5.2 5.2 0 0 1 0 10.4H9.6v8.6zm2.6-10.7h3.7a3.1 3.1 0 1 0 0-6.2H9.6z"/></svg>' },
  camp:     { bg: '#C75146', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 3.4 1.8 21h20.4z"/><path fill="#C75146" d="M12 11.4 7.4 21h9.2z"/><path fill="#fff" d="M12 3.4v4.4M12 5.2l5.2 1.4-5.2 1.8z"/></svg>' },
  tent:     { bg: '#D97B29', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.8 1.8 21h20.4z"/><path fill="#D97B29" d="M12 10.6 6.8 21h10.4z"/></svg>' },
  shelter:  { bg: '#2E9E6B', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.5 1.5 11.5h3.2V21h14.6v-9.5h3.2z"/><path fill="#2E9E6B" d="M10.9 11h2.2v2.2h2.2v2.2h-2.2v2.2h-2.2v-2.2H8.7V13h2.2z"/></svg>' },
  noentry:  { bg: '#D43A2F', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M8.5 2.5h7l6 6v7l-6 6h-7l-6-6v-7z"/><path fill="#D43A2F" d="M6.8 10.9h10.4v2.2H6.8z"/></svg>' },
  hut:      { bg: '#9C6644', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.5 1.5 11.5h3.2V21h14.6v-9.5h3.2z"/><path fill="#9C6644" d="M10 21v-6h4v6z"/></svg>' },
  peak:     { bg: '#6E7F8D', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M2 20.5 9.2 5.8l4.1 7.4 2.4-3.9L22 20.5z"/><path fill="#6E7F8D" d="M9.2 5.8 7.6 9l1.6 1.2L10.8 9z"/></svg>' },
  eye:      { bg: '#2A9D8F', svg: '<svg viewBox="0 0 24 24"><path d="M12 5.2c5.2 0 9.6 3.1 11 6.8-1.4 3.7-5.8 6.8-11 6.8S2.4 15.7 1 12c1.4-3.7 5.8-6.8 11-6.8z" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="12" cy="12" r="3.1" fill="#fff"/></svg>' },
  info:     { bg: '#546E7A', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.6" fill="#fff"/><path fill="#546E7A" d="M10.9 10.4h2.2V18h-2.2zM10.9 5.9h2.2v2.5h-2.2z"/></svg>' },
  tree:     { bg: '#3E7C4F', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 1.8 6.2 9.6h3L4.6 15.4h5.9V22h3v-6.6h5.9L14.8 9.6h3z"/></svg>' },
  bike:     { bg: '#58B7E6', svg: '<svg viewBox="0 0 24 24"><circle cx="6" cy="16.8" r="3.4" fill="none" stroke="#06283D" stroke-width="1.7"/><circle cx="18" cy="16.8" r="3.4" fill="none" stroke="#06283D" stroke-width="1.7"/><path d="M6 16.8 9.8 8.2h5l3.2 8.6M9.8 8.2 8.5 5.6H6.6M15 8.2l-2.3 8.6" fill="none" stroke="#06283D" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
  whs:      { bg: '#D8C690', svg: '<svg viewBox="0 0 24 24"><path fill="#3A2E00" d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z"/></svg>' },
  whsC:     { bg: '#C8A24A', svg: '<svg viewBox="0 0 24 24"><path fill="#2A1C05" d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z"/></svg>' },
  whsDanger:{ bg: '#B03A2E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z"/></svg>' },
  wreck:    { bg: '#4A7A96', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4.2 6.2l1.5-.3 1 4.9 8.6-1.7-.6-3 1.2-.2.6 3 2.3-.5 1.2 2.8-16.9 3.4-1.2-2.7 1.8-.4-1-4.8zM2 17.6c1.7-1 3.4-1 5.1 0 1.7-1 3.4-1 5.1 0 1.7-1 3.4-1 5.1 0 1.5-.9 3-.9 4.7-.2v1.9c-1.7-.7-3.2-.6-4.7.2-1.7 1-3.4 1-5.1 0-1.7 1-3.4 1-5.1 0-1.7 1-3.4 1-5.1 0V17.6z"/></svg>' },
  crater:   { bg: '#8A6D3B', svg: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="12" cy="12" r="3.2" fill="#fff"/></svg>' },
  falls:    { bg: '#2471A3', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4 3h16v2.6H4zM6.6 5.6h2.6v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4H8.4c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6h.7zm4.4 0h2.6v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4h-3.3c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6H11zm4.4 0H18v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4h-3.3c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6h.4zM3.4 20.4h17.2v1.8H3.4z"/></svg>' },
  volcano:  { bg: '#922B21', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M2.5 21 9.3 9.5h5.4L21.5 21z"/><path fill="#922B21" d="M10.1 11.3 12 7.9l1.9 3.4-1.9 1.5z"/><circle cx="12" cy="4.4" r="1.7" fill="#fff"/></svg>' },
  cavearch: { bg: '#6D4C41', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M3 21V11.2A9 8.4 0 0 1 21 11.2V21h-5.2v-5.2a3.8 3.4 0 0 0-7.6 0V21z"/></svg>' },
  canyon:   { bg: '#A04000', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M2 3h6.6L10.2 9 11 21H2zM22 3h-6.6L13.8 9 13 21h9z"/></svg>' },
  spring:   { bg: '#117A65', svg: '<svg viewBox="0 0 24 24"><path d="M7 20.5c0-3.2 2.2-4.3 2.2-7M12 20.5c0-3.8 2.4-5 2.4-8.2M17 20.5c0-3.2 2.2-4.3 2.2-7" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/><path fill="#fff" d="M3.6 21h16.8v1.6H3.6z"/></svg>' },
  glacier:  { bg: '#2E5FA3', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M1.8 19.5 8 5.8l3.1 5.2 2.4-3.6 8.7 12.1z"/><path fill="#2E5FA3" d="M8 5.8 6.7 8.6l1.7 1.4 1.7-1.5z"/></svg>' },
  tunnel:   { bg: '#4A235A', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M3 21V12.2a9 9 0 0 1 18 0V21h-4.2v-7.8a4.8 4.8 0 0 0-9.6 0V21z"/></svg>' },
  lockgate: { bg: '#0E6251', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M3.6 3h2.6v18H3.6zM17.8 3h2.6v18h-2.6zM6.2 8.2 11.4 12l-5.2 3.8zM17.8 8.2 12.6 12l5.2 3.8z"/></svg>' },
  spire:    { bg: '#9A7D0A', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M11.2 1.4h1.6l.8 3.4h1.6v16.7H8.8V4.8h1.6zM10.6 8.4h2.8M10.6 11.8h2.8M10.6 15.2h2.8" stroke="#9A7D0A" stroke-width=".9"/></svg>' },
  pick:     { bg: '#616A6B', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12.9 2.4c4 .6 7.2 2.8 9.2 6.2l-1.4 1.1c-1.6-2.7-4-4.5-7-5.1l-.9 2 1.9 12.8-2.4.4L10.4 7.3l-1-.5C7 8.1 5.1 10.4 4.2 13.2L2.6 12.6C3.7 8.9 6.1 5.9 9.6 4.2l.9-2z"/></svg>' },
  light:    { bg: '#B03A2E', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M10.1 9h3.8l.9 12H9.2zM9 5.4h6V9H9zM12 1.8l1 2.3h-2zM4.8 5 2.2 3.7l.7-1.5 2.6 1.3zM19.2 5l2.6-1.3-.7-1.5-2.6 1.3z"/></svg>' },
  column:   { bg: '#8C6D1F', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4 3.4h16v2.4H4zM6.2 7.9h2.4v9.5H6.2zM10.8 7.9h2.4v9.5h-2.4zM15.4 7.9h2.4v9.5h-2.4zM4 19.5h16v2.4H4z"/></svg>' },
  temple:   { bg: '#5D4037', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 1.6 13.1 4h-2.2zM12 4.6a6.4 6.4 0 0 1 6.4 6.4v.9H5.6V11A6.4 6.4 0 0 1 12 4.6zM4 13.4h16v1.7H4zM5.6 16.4h2.5v4.9H5.6zM10.75 16.4h2.5v4.9h-2.5zM15.9 16.4h2.5v4.9h-2.5z"/></svg>' },
  grave:    { bg: '#4D5656', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2.8a7.2 7.2 0 0 1 7.2 7.2v11.2H4.8V10A7.2 7.2 0 0 1 12 2.8zm-1.1 3.4v3H8.5v2.2h2.4V16h2.2v-4.6h2.4V9.2h-2.4v-3z"/></svg>' },
  border:   { bg: '#935116', svg: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4 21.2V4.6A1.6 1.6 0 0 1 5.6 3h.8A1.6 1.6 0 0 1 8 4.6v16.6zm12 0V4.6A1.6 1.6 0 0 1 17.6 3h.8A1.6 1.6 0 0 1 20 4.6v16.6zM8 8.4h8v2.7H8z"/></svg>' },
  turbine:  { bg: '#4FB286', svg: '<svg viewBox="0 0 24 24"><g fill="#fff"><path d="M12 11.1 10.9 2.6a1.1 1.1 0 0 1 2.2 0z"/><path d="M13 12.6l7.4 4.2a1.1 1.1 0 0 1-1.1 1.9L12.4 13.5z"/><path d="M11 12.6l-7.4 4.2a1.1 1.1 0 0 0 1.1 1.9l6.9-5.2z"/></g><path fill="#fff" d="M11.2 12.8h1.6L13.6 22h-3.2z"/><circle cx="12" cy="12.2" r="1.5" fill="#2A4A3A"/></svg>' },
  solar:    { bg: '#F2C230', svg: '<svg viewBox="0 0 24 24"><path fill="#2A2100" d="M3.2 9.2 20.8 5.4l1.7 7.8L4.9 17z"/><path d="M9.4 8.1 11 15.9M14.8 6.9l1.6 7.8M5.6 12.3l15.9-3.5" stroke="#F2C230" stroke-width="1.1" fill="none"/><path fill="#2A2100" d="M10.5 17.4h2.4l.8 4.1h-4z"/></svg>' },
};
/* ---------- energy: generation by fuel (GPPD catalog) ----------
   Fuel keys + colors mirror src/energy.js (the store's taxonomy). The
   bolt glyph rides a fuel-colored ground; plant pins STEP UP by capacity
   class — heavy ≥2 GW / large ≥500 MW / light below — the one place on
   this board where pin size carries meaning (stated in the legend
   footer). Three discrete classes, same discipline as aircraft sizes. */
const FUEL_META = {
  wind: { label: 'Wind', short: 'WIND', color: '#4FB286' },
  solar: { label: 'Solar', short: 'SOLAR', color: '#F2C230' },
  hydro: { label: 'Hydro', short: 'HYDRO', color: '#3E7FC4' },
  nuclear: { label: 'Nuclear', short: 'NUKE', color: '#B48CE8' },
  geothermal: { label: 'Geothermal', short: 'GEO', color: '#E4572E' },
  coal: { label: 'Coal', short: 'COAL', color: '#8A7A6A' },
  gas: { label: 'Gas', short: 'GAS', color: '#E8862E' },
  oil: { label: 'Oil', short: 'OIL', color: '#7A6A58' },
  biomass: { label: 'Biomass & waste', short: 'BIO', color: '#7A9A3D' },
  other: { label: 'Other / storage', short: 'OTHER', color: '#9AA7B4' },
};
const BOLT_SVG = '<svg viewBox="0 0 24 24"><path fill="#14100A" d="M7 2v11h3v9l7-12h-4l4-8z"/></svg>';
for (const [k, m] of Object.entries(FUEL_META)) ICONS['fuel_' + k] = { bg: m.color, svg: BOLT_SVG };
const PLANT_PX = { heavy: 26, large: 22, light: 17, unknown: 17 };
function plantPx(mw) { return mw == null ? PLANT_PX.unknown : mw >= 2000 ? PLANT_PX.heavy : mw >= 500 ? PLANT_PX.large : PLANT_PX.light; }
const PLANE_SVG = c => `<svg viewBox="0 0 24 24"><path fill="${c}" d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>`;
/* Movement icon contract (2026-12-28, air+sea expansion):
   - Aircraft: ONE plane glyph family (PLANE_SVG), THREE sizes by size
     class — heavy 22px / large 16px / light 11px (unknown type = large).
     Military = same glyph in signal orange; civil = sky. Never a second
     shape language for military.
   - Vessels: ONE ship glyph family (SHIP_SVG, top-down hull), colored by
     type class; naval is its own hot color so it reads instantly.
   - Staleness is rendered, never hidden: a fix older than 15 min draws at
     40% opacity; older than 45 min (air) / 60 min (sea) it is not drawn —
     a track that has not updated is not presented as live.
   - USNI reported positions are NOT live: gold ship glyph at 55% opacity
     with a dashed ring, popup states REPORTED + the article date. */
const AIR_PX = { heavy: 22, large: 16, light: 11 };
const SHIP_SVG = c => `<svg viewBox="0 0 24 24"><path fill="${c}" d="M12 1.2 15.9 6.8 15 21.6h-6L8.1 6.8Z"/><rect x="10" y="9.8" width="4" height="3.6" fill="#06283D" fill-opacity=".5"/></svg>`;
const VESSEL_COLORS = { naval: '#FF5340', cargo: '#8FA8BF', tanker: '#B48CE8', passenger: '#3ED6B5', fishing: '#7BC96F', pleasure: '#F2E38A', other: '#9AA7B4' };
const VESSEL_CLASSES = ['naval', 'cargo', 'tanker', 'passenger', 'fishing', 'pleasure', 'other'];

/* ---------- MapLibre marker helpers (Leaflet divIcon equivalents) ----------
   The board.css inner styles (.pin, .cluster-badge, .geo-label, …) are
   unchanged; these helpers only replace Leaflet's positioning shell.
   Elements whose inner CSS self-centers via transform (iconAnchor [0,0] in
   Leaflet) use anchor 'top-left'; centered icons use anchor 'center'. */
/* ---------- marker viewport culling (Lane N, 2026-12-29) ----------
   Draw functions build markers for the whole BOARD snapshot, but at
   street zoom the viewport shows a tiny fraction of the board — the rest
   were invisible DOM nodes the renderer still had to transform on every
   frame (901 markers at z14/z16 on the home board, most offscreen). Now a
   render pass computes a cull box (viewport + 75% margin); markers
   outside it are created and registered (bookkeeping, popups, click
   handlers all intact) but never added to the map, so they cost no DOM
   or per-frame transform work. When the operator pans beyond the box,
   the moveend hook in ensureMap re-renders and the box follows. Nothing
   visible changes: a marker outside viewport+margin cannot be seen. */
let cullBox = null;
/* ---------- no-flicker render passes (Lane P, 2026-12-29) ----------
   renderMapBody used to clearGroups() — removing EVERY marker and
   GeoJSON source — then rebuild ~25 draw passes from scratch, on every
   zoomend and every 90 s data refresh. The whole overlay set visibly
   vanished and reappeared each time (the operator's flicker note). Now a pass
   POOLS the existing markers by visual signature (group + position +
   class + rendered html): a draw call whose marker already exists
   claims the pooled marker untouched — same DOM node, same popup, same
   handlers — and only genuinely new/changed markers are created. At
   pass end, unclaimed pooled markers (their data vanished or moved)
   are removed. GeoJSON layers persist across passes: addGeoLayer
   setData()s the existing source in place, and only layer ids no draw
   function touched this pass are removed, after the pass completes.
   The current frame therefore survives until its replacement exists,
   per item — never a blanket clear. clearGroups() remains the hard
   reset for board switches. */
let markerPool = null;        // Map<sig, Marker> while a pass is running
let passTouchedLayers = null; // Set<layerId> while a pass is running
let poolBoardId = null;
function markerSig(groupName, lat, lon, className, html) {
  return groupName + '|' + lat.toFixed(5) + '|' + lon.toFixed(5) + '|' + className + '|' + html;
}
function beginRenderPass() {
  if (markerPool) { // a previous pass aborted mid-draw — flush its pool
    for (const mk of markerPool.values()) { try { mk.remove(); } catch (e) {} }
    markerPool = null;
  }
  if (!current || current.board.id !== poolBoardId) { clearGroups(); poolBoardId = current ? current.board.id : null; }
  markerPool = new Map();
  for (const g of Object.values(groups)) {
    for (const mk of g.markers) {
      if (mk._poolSig && !markerPool.has(mk._poolSig)) markerPool.set(mk._poolSig, mk);
      else { try { mk.remove(); } catch (e) {} } /* exact duplicate (or sig-less): an identical twin is pooled — removing this one is invisible */
    }
    g.markers = [];
  }
  passTouchedLayers = new Set();
  for (const k of Object.keys(routeLines)) delete routeLines[k];
  for (const k of Object.keys(routeBounds)) delete routeBounds[k];
}
function endRenderPass() {
  if (markerPool) { for (const mk of markerPool.values()) { try { mk.remove(); } catch (e) {} } markerPool = null; }
  if (passTouchedLayers) {
    for (const g of Object.values(groups)) {
      g.layers = g.layers.filter(id => {
        if (passTouchedLayers.has(id)) return true;
        try { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); } catch (e) {}
        return false;
      });
    }
    passTouchedLayers = null;
  }
}
function computeCullBox() {
  if (!map) { cullBox = null; return; }
  const b = map.getBounds();
  const dx = (b.getEast() - b.getWest()) * 0.75, dy = (b.getNorth() - b.getSouth()) * 0.75;
  cullBox = { w: b.getWest() - dx, e: b.getEast() + dx, s: b.getSouth() - dy, n: b.getNorth() + dy };
}
function mkMarker(groupName, lat, lon, className, html, opts = {}) {
  const sig = markerSig(groupName, lat, lon, className, html);
  const inCull = !cullBox || (lon >= cullBox.w && lon <= cullBox.e && lat >= cullBox.s && lat <= cullBox.n);
  if (markerPool && markerPool.has(sig)) {
    const mk = markerPool.get(sig); markerPool.delete(sig);
    if (inCull && !mk._onMap) { mk.addTo(map); mk._onMap = true; }
    if (!inCull && mk._onMap) { mk.remove(); mk._onMap = false; }
    reg(groupName).markers.push(mk);
    bindHover(mk.getElement(), opts.preview || (opts.popupHtml ? previewFromPopup(opts.popupHtml, opts.previewCls) : null), mk, opts);
    return mk;
  }
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  if (opts.size) { el.style.width = opts.size[0] + 'px'; el.style.height = opts.size[1] + 'px'; }
  if (opts.zIndex != null) el.style.zIndex = opts.zIndex; // Leaflet zIndexOffset equivalent
  if (opts.interactive === false) el.style.pointerEvents = 'none';
  const mk = new maplibregl.Marker({ element: el, anchor: opts.anchor || 'center', offset: opts.offset || [0, 0] });
  mk.setLngLat([lon, lat]);
  if (opts.popupHtml) mk.setPopup(new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setHTML(opts.popupHtml));
  if (opts.onClick) el.addEventListener('click', ev => { ev.stopPropagation(); opts.onClick(); });
  if (inCull) { mk.addTo(map); mk._onMap = true; } else mk._onMap = false;
  mk._poolSig = sig;
  reg(groupName).markers.push(mk);
  bindHover(el, opts.preview || (opts.popupHtml ? previewFromPopup(opts.popupHtml, opts.previewCls) : null), mk, opts);
  return mk;
}
function pinMarker(groupName, lat, lon, icon, size, popupHtml) {
  /* N9-C (R-C restoration, 2027-01-01): single pins render in the
     ring + letter language (board-markers.js) — ring colour =
     affiliation, letter = kind, "KIND · AFFILIATION" caption under.
     The glyph-chip form this replaces is what fidelity ledger F45
     scored DIVERGED. Aggregate cluster badges (clusterMarker) keep
     the count form on purpose: a letter on an aggregate of unlike
     things would be a false claim (see board-markers.js header). */
  if (window.CIMarkers) {
    const spec = CIMarkers.kindForIcon(icon);
    return mkMarker(groupName, lat, lon, 'pin-wrap',
      CIMarkers.ringHtml(spec, Math.max(22, size || 22), true),
      { popupHtml });
  }
  const d = ICONS[icon];
  return mkMarker(groupName, lat, lon, 'pin-wrap',
    `<div class="pin${size <= 18 ? ' sm' : ''}" style="background:${d.bg};width:${size}px;height:${size}px">${d.svg}</div>`,
    { size: [size, size], popupHtml });
}
function clusterMarker(groupName, lat, lon, icon, n, label, onClick) {
  const d = ICONS[icon];
  return mkMarker(groupName, lat, lon, 'cluster-wrap',
    `<div class="cluster-badge" style="border-color:${d.bg}"><span class="pin" style="background:${d.bg};width:17px;height:17px;border:none;box-shadow:none;border-radius:4px">${d.svg}</span>${n}${label ? `<small>${esc(label)}</small>` : ''}</div>`,
    { anchor: 'top-left', zIndex: 600, onClick });
}
// Permanent name label riding beside a pin (Leaflet permanent tooltip).
function pinLabel(groupName, lat, lon, name, west) {
  return mkMarker(groupName, lat, lon, 'pin-label-wrap', `<div class="pin-label">${esc(name)}</div>`,
    { anchor: west ? 'right' : 'left', offset: [west ? -11 : 11, 0], interactive: false });
}

/* ---------- layer-group bookkeeping (Leaflet L.layerGroup equivalent) ---------- */
function reg(name) { if (!groups[name]) groups[name] = { markers: [], layers: [] }; return groups[name]; }
function group(name) { return reg(name); } // draw functions register into it via helpers
function addGeoLayer(groupName, id, data, layerDef, beforeId) {
  if (passTouchedLayers) passTouchedLayers.add(id);
  try {
    if (map.getSource(id)) { map.getSource(id).setData(data); }
    else { map.addSource(id, { type: 'geojson', data }); map.addLayer({ ...layerDef, id, source: id }, beforeId); }
    if (!reg(groupName).layers.includes(id)) reg(groupName).layers.push(id);
  } catch (e) { /* style not settled yet (or tileset broken upstream) — the
      style.load re-render retries; DOM markers are unaffected. */ }
  return id;
}
function clearGroups() {
  for (const g of Object.values(groups)) {
    for (const mk of g.markers) mk.remove();
    g.markers = [];
    for (const id of g.layers) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }
    g.layers = [];
  }
  for (const k of Object.keys(routeLines)) delete routeLines[k];
  for (const k of Object.keys(routeBounds)) delete routeBounds[k];
}
// Grid clustering: below a zoom threshold, dense point sets render as
// icon+count cells; clicking a cell flies into it and the points resolve.
function clusterCells(pts, cellDeg) {
  const cells = new Map();
  for (const p of pts) { const k = Math.floor(p.lat / cellDeg) + ':' + Math.floor(p.lon / cellDeg); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  const out = [];
  for (const arr of cells.values()) {
    if (arr.length === 1) { out.push({ single: arr[0] }); continue; }
    out.push({ cluster: { lat: arr.reduce((s, p) => s + p.lat, 0) / arr.length, lon: arr.reduce((s, p) => s + p.lon, 0) / arr.length, n: arr.length, items: arr } });
  }
  return out;
}
function expandCluster(c) {
  let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  for (const p of c.items) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
  ciFitBounds([[w, s], [e, n]], { padding: 70, maxZoom: 10 });
}

function popup(it) {
  const secName = it.props ? (it.props.sectorName || (it.props.sector && SECTOR_NAMES[it.props.sector])) : null;
  return `<div class="pop-title">${esc(it.title)}</div>` +
    (it.summary ? `<div class="pop-sub">${esc(it.summary)}</div>` : '') +
    (secName ? `<div class="pop-meta">${esc((it.props && it.props.classLabel) || 'Facility')} · ${esc(secName)} sector</div>` : '') +
    `<div class="pop-meta">${esc(it.source || '')}${it.distanceKm != null ? ' · ' + it.distanceKm + ' km from center' : ''}${it.time ? ' · ' + esc(ago(it.time)) : ''}</div>` +
    (it.url ? `<a class="pop-link" href="${esc(it.url)}" target="_blank" rel="noopener">OPEN SOURCE ↗</a>` : '');
}

/* ---------- geography furniture (real places, real coordinates) ---------- */
const PLACES = [
  ['ORLANDO', 28.5383, -81.3792, 1], ['DAYTONA BEACH', 29.2308, -81.1028, 1], ['CAPE CANAVERAL', 28.4200, -80.3800, 1],
  ['TAMPA', 27.9506, -82.4572, 1], ['JACKSONVILLE', 30.3322, -81.6557, 1], ['MIAMI', 25.7617, -80.1918, 1],
  ['KISSIMMEE', 28.2920, -81.4076, 2], ['TITUSVILLE', 28.6122, -80.8076, 2], ['MELBOURNE', 28.0836, -80.6081, 2],
  ['DELTONA', 28.9005, -81.2637, 2], ['DELAND', 29.0283, -81.3031, 2], ['OCALA', 29.1872, -82.1401, 2],
  ['LAKELAND', 28.0395, -81.9498, 2], ['GAINESVILLE', 29.6516, -82.3248, 2], ['ST. AUGUSTINE', 29.9012, -81.3124, 2],
];

function vesselCount(s, cls) { const v = s.layers && s.layers.vessels; return v ? v.points.filter(p => (p.typeClass || 'other') === cls).length : 0; }

/* ---------- layer definitions for the on-map legend ---------- */
const LAYER_DEFS = [
  { group: 'MOVEMENT', key: 'routes', name: 'Egress & objective routes', line: 'solid', count: s => (s.routePlans || []).length },
  { group: 'MOVEMENT', key: 'evacroutes', name: 'Evacuation routes — official (state GIS)', line: 'solid', cls: 'evac-routes', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['evac-routes']; return l ? l.features.length : 0; } },
  { group: 'MOVEMENT', key: 'evaczones', name: 'Evacuation zones — official', line: 'solid', cls: 'evac-zones', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['evac-zones']; return l ? l.features.length : 0; } },
  { group: 'MOVEMENT', key: 'shelters', name: 'Shelters — published lists', icon: 'shelter', cls: 'shelters', onlyIfClass: true,
    count: s => s.localItems.filter(i => i.cls === 'shelters').length },
  { group: 'MOVEMENT', key: 'closures', name: 'Road closures — live 511', icon: 'noentry', cls: 'road-events', onlyIfClass: true,
    count: s => s.localItems.filter(i => i.cls === 'road-events' && i.props && i.props.closure).length },
  { group: 'MOVEMENT', key: 'fireperims', name: 'Wildfire perimeters (WFIGS)', icon: 'flame', cls: 'fire-perims', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['fire-perims']; return l ? l.features.length : 0; } },
  { group: 'MOVEMENT', key: 'gauges', name: 'River gauges — water on routes', icon: 'gauge', cls: 'river-gauges' },
  { group: 'MOVEMENT', key: 'cameras', name: 'Road cameras', icon: 'camera', cls: 'fl511-cams' },
  { group: 'MOVEMENT', key: 'transit', name: 'Transit stops & stations', icon: 'bus', count: () => transitViewCount != null ? (transitViewCount === 0 ? 'no coverage' : transitViewCount) : '' },
  { group: 'MOVEMENT', key: 'raillines', name: 'Rail lines', line: 'solid', cls: 'osm-rail', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-rail']; return l ? l.paths.filter(p => p.kind === 'rail' || p.kind === 'railroute').length : 0; } },
  { group: 'MOVEMENT', key: 'metrolines', name: 'Metro & tram lines', line: 'solid', cls: 'osm-rail', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-rail']; return l ? l.paths.filter(p => p.kind === 'metro' || p.kind === 'tram').length : 0; } },
  { group: 'MOVEMENT', key: 'livetrains', name: 'Live trains', icon: 'train', count: s => (s.layers && s.layers['rail-live'] ? s.layers['rail-live'].points.length : 0) },
  { group: 'MOVEMENT', key: 'tradepoints', name: 'Trade points — dry ports · border crossings · rail terminals', icon: 'hub', count: () => infraItems.filter(r => INFRA_CAT[r.cls] === 'tradepoint').length },
  { group: 'MOVEMENT', key: 'vessels', name: 'Vessels — live AIS', icon: 'ship', count: s => (s.layers && s.layers.vessels ? s.layers.vessels.points.length : 0) },
  { group: 'MOVEMENT', key: 'vessels_naval', name: 'Vessels — naval (AIS)', icon: 'ship', count: s => vesselCount(s, 'naval') },
  { group: 'MOVEMENT', key: 'vessels_cargo', name: 'Vessels — cargo', icon: 'ship', count: s => vesselCount(s, 'cargo') },
  { group: 'MOVEMENT', key: 'vessels_tanker', name: 'Vessels — tanker', icon: 'ship', count: s => vesselCount(s, 'tanker') },
  { group: 'MOVEMENT', key: 'vessels_passenger', name: 'Vessels — passenger', icon: 'ship', count: s => vesselCount(s, 'passenger') },
  { group: 'MOVEMENT', key: 'vessels_fishing', name: 'Vessels — fishing', icon: 'ship', count: s => vesselCount(s, 'fishing') },
  { group: 'MOVEMENT', key: 'vessels_pleasure', name: 'Vessels — pleasure', icon: 'ship', count: s => vesselCount(s, 'pleasure') },
  { group: 'MOVEMENT', key: 'vessels_other', name: 'Vessels — other', icon: 'ship', count: s => vesselCount(s, 'other') },
  { group: 'MOVEMENT', key: 'reported', name: 'Naval — reported positions (USNI)', icon: 'ship', count: s => (s.layers && s.layers['vessels-reported'] ? s.layers['vessels-reported'].points.length : 0) },
  { group: 'GROUND TRUTH', key: 'fuel', name: 'Fuel', icon: 'fuel', cat: 'fuel' },
  { group: 'GROUND TRUTH', key: 'hospital', name: 'Hospitals', icon: 'hospital', cat: 'hospital' },
  { group: 'GROUND TRUTH', key: 'pharmacy', name: 'Pharmacies', icon: 'pharmacy', cat: 'pharmacy' },
  { group: 'GROUND TRUTH', key: 'airfields', name: 'Airfields', icon: 'plane', cat: 'aerodrome' },
  { group: 'GROUND TRUTH', key: 'wx', name: 'Weather stations', icon: 'flag', cls: 'metar' },
  { group: 'GROUND TRUTH', key: 'aircraft', name: 'Aircraft (live) — all', bareGlyph: true, count: s => (s.layers && s.layers['air-local'] ? s.layers['air-local'].points.length : 0) },
  { group: 'GROUND TRUTH', key: 'milair', name: 'Aircraft — military only', bareGlyph: true, count: s => (s.layers && s.layers['air-local'] ? s.layers['air-local'].points.filter(p => p.mil).length : 0) },
  { group: 'GROUND TRUTH', key: 'power', name: 'Power plants', icon: 'bolt', cat: 'power' },
  { group: 'GROUND TRUTH', key: 'substations', name: 'Substations', icon: 'pylon', cat: 'substation' },
  { group: 'GROUND TRUTH', key: 'bridges', name: 'Bridges / crossings', icon: 'bridge', cat: 'bridge' },
  { group: 'GROUND TRUTH', key: 'dams', name: 'Dams', icon: 'dam', cat: 'dam' },
  { group: 'GROUND TRUTH', key: 'waterworks', name: 'Water treatment', icon: 'drop', cat: 'waterworks' },
  { group: 'GROUND TRUTH', key: 'wastewater', name: 'Wastewater plants', icon: 'wdrop', cat: 'wastewater' },
  { group: 'GROUND TRUTH', key: 'ports', name: 'Ports / harbours', icon: 'port', cat: 'port' },
  { group: 'GROUND TRUTH', key: 'firestations', name: 'Fire stations', icon: 'bell', cat: 'firestation' },
  { group: 'GROUND TRUTH', key: 'police', name: 'Police stations', icon: 'shield', cat: 'police' },
  { group: 'GROUND TRUTH', key: 'comms', name: 'Comms masts / towers', icon: 'tower', cat: 'comms' },
  { group: 'GROUND TRUTH', key: 'cables', name: 'Cable landings (global catalog)', icon: 'cable', count: () => infraItems.filter(r => r.cls === 'cable-landing').length },
  { group: 'GROUND TRUTH', key: 'cableroutes', name: 'Submarine cable routes', line: 'solid',
    count: s => (s.layers && s.layers['cables'] ? s.layers['cables'].paths.length : 0) },
  { group: 'ENERGY', key: 'gen_wind', name: 'Generation — wind', icon: 'fuel_wind', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'wind').length },
  { group: 'ENERGY', key: 'gen_solar', name: 'Generation — solar', icon: 'fuel_solar', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'solar').length },
  { group: 'ENERGY', key: 'gen_hydro', name: 'Generation — hydro', icon: 'fuel_hydro', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'hydro').length },
  { group: 'ENERGY', key: 'gen_nuclear', name: 'Generation — nuclear', icon: 'fuel_nuclear', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'nuclear').length },
  { group: 'ENERGY', key: 'gen_geothermal', name: 'Generation — geothermal', icon: 'fuel_geothermal', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'geothermal').length },
  { group: 'ENERGY', key: 'gen_coal', name: 'Generation — coal', icon: 'fuel_coal', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'coal').length },
  { group: 'ENERGY', key: 'gen_gas', name: 'Generation — gas', icon: 'fuel_gas', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'gas').length },
  { group: 'ENERGY', key: 'gen_oil', name: 'Generation — oil', icon: 'fuel_oil', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'oil').length },
  { group: 'ENERGY', key: 'gen_biomass', name: 'Generation — biomass & waste', icon: 'fuel_biomass', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'biomass').length },
  { group: 'ENERGY', key: 'gen_other', name: 'Generation — other / storage', icon: 'fuel_other', count: () => infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === 'other').length },
  { group: 'ENERGY', key: 'turbines', name: 'Wind turbines & solar sites (OSM)', icon: 'turbine', cls: 'osm-energy', onlyIfClass: true,
    count: s => s.localItems.filter(i => i.cls === 'osm-energy').length },
  { group: 'ENERGY', key: 'gridlines', name: 'Grid — transmission lines', line: 'solid', cls: 'osm-grid', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-grid']; return l ? l.paths.length : 0; } },
  { group: 'ENERGY', key: 'pipelines', name: 'Pipelines — network + named trunks', line: 'solid', cls: 'osm-pipelines', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-pipelines']; return (l ? l.paths.length : 0) + trunkPipeCount; } },
  { group: 'ENERGY', key: 'interconnectors', name: 'Interconnectors — named links', icon: 'cable', count: () => energyLinkCount },
  { group: 'WEATHER', key: 'wxpoly', name: 'Warning polygons — live geometry', line: 'solid', count: () => wxLiveCount('warning') },
  { group: 'WEATHER', key: 'wxoutlook', name: 'SPC convective outlooks', line: 'solid', count: () => wxLiveCount('outlook') },
  { group: 'WEATHER', key: 'lightning', name: 'Lightning density', dot: '#FFE066', count: () => wxLightningCells },
  { group: 'WEATHER', key: 'radar', name: 'Weather radar — animated (RainViewer)', dot: '#4FA8D8', count: () => '' },
  { group: 'WEATHER', key: 'satellite', name: 'Satellite IR — animated', dot: '#B8C4CE', count: () => '' },
  { group: 'CONTEXT', key: 'alerts', name: 'Zone weather & alerts', icon: 'warn', cls: 'nws-local' },
  { group: 'CONTEXT', key: 'fires', name: 'Wildfires', icon: 'flame', cls: 'fl-fires' },
  { group: 'CONTEXT', key: 'marine', name: 'Marine & tides', icon: 'anchor', count: s => s.localItems.filter(i => i.cls === 'marine-obs' || i.cls === 'tides').length },
  { group: 'CONTEXT', key: 'seismic', name: 'Seismic', icon: 'warn', cls: 'seismic-local', onlyIfClass: true },
  { group: 'CONTEXT', key: 'parent', name: 'Parent-layer events', hollow: true, count: s => s.globalItems.length },
  { group: 'CONTEXT', key: 'usgs', name: 'USGS topo (US)', dot: '#D8C690', count: () => '' },
  { group: 'CONTEXT', key: 'hillshade', name: 'Hillshade — Mapterhorn relief', dot: '#7FA88F', count: () => '' },
  { group: 'CONTEXT', key: 'terrain3d', name: '3D terrain — true-scale ground', dot: '#7FA88F', count: () => '' },
  { group: 'CONTEXT', key: 'satfloor', name: 'Satellite floor — Sentinel-2 · NAIP (US)', dot: '#9FB8C8', count: () => '' },
  { group: 'CONTEXT', key: 'rings', name: 'Distance rings — 10/25/50/100 km', line: 'solid', count: () => '' },
  { group: 'OUTDOOR', key: 'trails_hiking', name: 'Hiking routes', line: 'solid', cls: 'osm-trails', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-trails']; return l ? l.paths.filter(p => p.routeType === 'hiking').length : 0; } },
  { group: 'OUTDOOR', key: 'trails_bike', name: 'Bike / MTB routes', icon: 'bike', cls: 'osm-trails', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-trails']; return l ? l.paths.filter(p => p.routeType !== 'hiking').length : 0; } },
  { group: 'OUTDOOR', key: 'parks', name: 'Parks & protected areas', icon: 'tree', cls: 'osm-parks', onlyIfClass: true,
    count: s => { const l = s.layers && s.layers['osm-parks']; return l ? l.areas.length : 0; } },
  { group: 'OUTDOOR', key: 'trailheads', name: 'Trailheads & parking', icon: 'signpost',
    count: s => outdoorCount(s, 'trailheads') },
  { group: 'OUTDOOR', key: 'campsites', name: 'Campsites & shelters', icon: 'tent',
    count: s => outdoorCount(s, 'campsites') },
  { group: 'OUTDOOR', key: 'peaks', name: 'Peaks & viewpoints', icon: 'peak',
    count: s => outdoorCount(s, 'peaks') },
  { group: 'SITES', key: 'ancient', name: 'Ancient & megalithic sites', icon: 'stone',
    count: () => sitesData.ancient.length },
  { group: 'SITES', key: 'military', name: 'Military installations', icon: 'milbase',
    count: () => sitesData.military.filter(r => r.status !== 'decommissioned').length },
  { group: 'SITES', key: 'milclosed', name: 'Military — decommissioned (source-stated)', icon: 'milbase',
    count: () => sitesData.military.filter(r => r.status === 'decommissioned').length },
  { group: 'SITES', key: 'science', name: 'Scientific structures', icon: 'atom',
    count: () => sitesData.science.length },
  { group: 'SITES', key: 'bunkers', name: 'Bunkers & missile sites', icon: 'bunker',
    count: () => sitesData.bunkers.filter(r => r.cls !== 'doomsday-commercial' && r.status !== 'decommissioned' && r.status !== 'abandoned').length },
  { group: 'SITES', key: 'bunkersgone', name: 'Bunkers — abandoned / decommissioned (source-stated)', icon: 'bunker',
    count: () => sitesData.bunkers.filter(r => r.cls !== 'doomsday-commercial' && (r.status === 'decommissioned' || r.status === 'abandoned')).length },
  { group: 'SITES', key: 'doomsday', name: 'Doomsday — commercial', icon: 'bunker',
    count: () => sitesData.bunkers.filter(r => r.cls === 'doomsday-commercial').length },
  { group: 'SITES', key: 'universities', name: 'Universities & colleges (ranked = gold)', icon: 'mortar',
    count: () => sitesData.universities.length },
  { group: 'SITES', key: 'wrecks', name: 'Shipwrecks (famous tier labeled)', icon: 'wreck',
    count: () => sitesData.wrecks.length },
  { group: 'SITES', key: 'unesco', name: 'UNESCO cultural heritage (danger = red)', icon: 'whsC',
    count: () => sitesData.unesco.length },
  { group: 'SITES', key: 'arch_rockart', name: 'Rock art & cave art', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'rock-art').length },
  { group: 'SITES', key: 'arch_pyramids', name: 'Pyramids — full fields (Nubian / Mesoamerican / Chinese)', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'pyramid-deep').length },
  { group: 'SITES', key: 'arch_observatory', name: 'Ancient observatories & astronomical sites', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'observatory').length },
  { group: 'SITES', key: 'arch_underwater', name: 'Sunken ancient sites (published locations)', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'underwater-ancient').length },
  { group: 'SITES', key: 'arch_battlefields', name: 'Historic battlefields', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'battlefield').length },
  { group: 'SITES', key: 'arch_ghosttowns', name: 'Ghost towns & abandoned settlements', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'ghost-town').length },
  { group: 'SITES', key: 'arch_roads', name: 'Ancient roads & routes (lines where published)', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'ancient-road').length },
  { group: 'SITES', key: 'arch_necropolis', name: 'Necropolises & burial landscapes', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'necropolis').length },
  { group: 'SITES', key: 'arch_wonders', name: 'Wonders & oldest structures (reference tier)', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'wonder-oldest').length },
  { group: 'SITES', key: 'arch_fortresses', name: 'Fortresses & castles (heritage tier)', icon: 'stone',
    count: () => sitesData.archaeology.filter(r => r.cls === 'fortress-castle').length },
  { group: 'HUMANITARIAN', key: 'camps', name: 'Refugee / IDP camps (HDX lists)', icon: 'camp',
    count: () => humData.camps.length },
  { group: 'LANDMARKS', key: 'lm_crater', name: 'Impact craters', icon: 'crater',
    count: () => lmCount('crater') },
  { group: 'LANDMARKS', key: 'lm_waterfall', name: 'Waterfalls', icon: 'falls',
    count: () => lmCount('waterfall') },
  { group: 'LANDMARKS', key: 'lm_cave', name: 'Caves', icon: 'cavearch',
    count: () => lmCount('cave') },
  { group: 'LANDMARKS', key: 'lm_volcano', name: 'Volcanoes — landmarks', icon: 'volcano',
    count: () => lmCount('volcano') },
  { group: 'LANDMARKS', key: 'lm_summit', name: 'Great summits & peaks', icon: 'peak',
    count: () => lmCount('summit') },
  { group: 'LANDMARKS', key: 'lm_canyon', name: 'Canyons & gorges', icon: 'canyon',
    count: () => lmCount('canyon') },
  { group: 'LANDMARKS', key: 'lm_sinkhole', name: 'Cenotes & sinkholes', icon: 'drop',
    count: () => lmCount('sinkhole') },
  { group: 'LANDMARKS', key: 'lm_geyser', name: 'Geysers & hot springs', icon: 'spring',
    count: () => lmCount('geyser') },
  { group: 'LANDMARKS', key: 'lm_glacier', name: 'Famous glaciers (positions dated)', icon: 'glacier',
    count: () => lmCount('glacier') },
  { group: 'LANDMARKS', key: 'lm_dam', name: 'Great dams', icon: 'dam',
    count: () => lmCount('dam') },
  { group: 'LANDMARKS', key: 'lm_bridge', name: 'Bridges — length on record', icon: 'bridge',
    count: () => lmCount('bridge') },
  { group: 'LANDMARKS', key: 'lm_tunnel', name: 'Tunnels — length on record', icon: 'tunnel',
    count: () => lmCount('tunnel') },
  { group: 'LANDMARKS', key: 'lm_lock', name: 'Canal locks & great canals', icon: 'lockgate',
    count: () => lmCount('lock') },
  { group: 'LANDMARKS', key: 'lm_structure', name: 'Tallest structures', icon: 'spire',
    count: () => lmCount('structure') },
  { group: 'LANDMARKS', key: 'lm_mine', name: 'Deep & famous mines', icon: 'pick',
    count: () => lmCount('mine') },
  { group: 'LANDMARKS', key: 'lm_lighthouse', name: 'Lighthouses', icon: 'light',
    count: () => lmCount('lighthouse') },
  { group: 'LANDMARKS', key: 'lm_monument', name: 'Monuments & memorials', icon: 'column',
    count: () => lmCount('monument') },
  { group: 'LANDMARKS', key: 'lm_sacred', name: 'Pilgrimage & sacred sites', icon: 'temple',
    count: () => lmCount('sacred') },
  { group: 'LANDMARKS', key: 'lm_cemetery', name: 'Famous cemeteries', icon: 'grave',
    count: () => lmCount('cemetery') },
  { group: 'LANDMARKS', key: 'lm_wonders', name: 'Wonders — reference tiers (labeled)', icon: 'whs',
    count: () => lmCount('wonders') },
  { group: 'LANDMARKS', key: 'lm_embassy', name: 'Embassies & consulates', icon: 'flag',
    count: () => lmCount('embassy') },
  { group: 'LANDMARKS', key: 'lm_crossing', name: 'Border crossings', icon: 'border',
    count: () => lmCount('crossing') },
  { group: 'LANDMARKS', key: 'lm_curiosity', name: 'Curiosities & extremes', icon: 'signpost',
    count: () => lmCount('curiosity') },
];
/* ---------- ADVANCED — ALL LAYERS (2026-12-28, the operator: NOTHING GETS BURIED) ----------
   Every geo-located thing in the store must be SHOWABLE. The curated groups
   above cover the classes they name; EVERY other class in the snapshot —
   every snapshot.classes entry, every snapshot.layers key, every OSM
   category — gets a row in the ADVANCED section below, default OFF (calm),
   rendered by the generic renderer in the same pin/cluster language. */
const COVERED_CLS = new Set(['river-gauges', 'fl511-cams', 'metar', 'air-local', 'nws-local', 'iem-lsr',
  'fl-fires', 'marine-obs', 'tides', 'seismic-local', 'osm-infra', 'vessels', 'vessels-reported', 'osm-trails', 'osm-parks', 'osm-rail', 'osm-energy', 'osm-grid', 'osm-pipelines', 'cables',
  'evac-routes', 'evac-zones', 'shelters', 'road-events', 'fire-perims']);
const advVis = {}; // adv key -> bool, default OFF
let advDefsCache = [];
function advIconFor(cls, name) { const t = (cls + ' ' + (name || '')).toLowerCase();
  if (/fire|flame/.test(t)) return 'flame'; if (/cam/.test(t)) return 'camera';
  if (/fuel|gas|petrol/.test(t)) return 'fuel'; if (/hosp|medic|health|clinic/.test(t)) return 'hospital';
  if (/pharm/.test(t)) return 'pharmacy'; if (/air|flight|adsb|airport|aerod/.test(t)) return 'plane';
  if (/power|energy|electric|grid/.test(t)) return 'bolt'; if (/gauge|river|hydro/.test(t)) return 'gauge';
  if (/marine|buoy|ocean/.test(t)) return 'anchor'; if (/tide|water/.test(t)) return 'waves';
  if (/bridge/.test(t)) return 'bridge'; if (/alert|warn|weather|storm|seismic|quake|fema|disaster|declar/.test(t)) return 'warn';
  return 'generic'; }
function computeAdvDefs(s) {
  const defs = [], seen = new Set();
  const layerKind = {}; for (const [k, v] of Object.entries(s.layers || {})) layerKind[k] = v && v.kind;
  for (const c of s.classes || []) {
    if (COVERED_CLS.has(c.cls) || layerKind[c.cls] === 'geojson' || seen.has(c.cls)) continue;
    seen.add(c.cls);
    defs.push({ kind: 'cls', key: 'cls:' + c.cls, cls: c.cls, name: c.name || c.cls,
      count: (c.items || 0) + (c.layerPoints || 0), icon: advIconFor(c.cls, c.name) });
  }
  for (const [k, v] of Object.entries(s.layers || {})) {
    if (COVERED_CLS.has(k) || v.kind === 'geojson' || (s.classes || []).some(c => c.cls === k)) continue;
    defs.push({ kind: 'layer', key: 'layer:' + k, cls: k, name: k,
      count: (v.points || []).length, icon: advIconFor(k, k) });
  }
  const cats = new Set();
  for (const it of s.localItems) if (it.cls === 'osm-infra' && it.props && it.props.category) cats.add(it.props.category);
  for (const cat of cats) { if (CATS.some(c => c.cat === cat)) continue;
    defs.push({ kind: 'osm', key: 'osm:' + cat, cls: 'osm-infra', cat, name: 'OSM — ' + cat,
      count: s.localItems.filter(i => i.cls === 'osm-infra' && i.props && i.props.category === cat).length,
      icon: advIconFor(cat, cat) }); }
  return defs;
}
function drawAdvanced(s, z) {
  group('adv');
  for (const def of advDefsCache) {
    if (!advVis[def.key]) continue;
    // Item classes (and OSM categories): pins + grid clusters, same language.
    if (def.kind === 'cls' || def.kind === 'osm') {
      const items = (def.kind === 'osm'
        ? s.localItems.filter(i => i.cls === 'osm-infra' && i.props && i.props.category === def.cat)
        : s.localItems.filter(i => i.cls === def.cls)).filter(i => i.lat != null);
      const label = def.kind === 'osm' ? def.cat.toUpperCase().slice(0, 9) : '';
      const addPin = it => pinMarker('adv', it.lat, it.lon, def.icon, 20, popup(it));
      if (z < 9) for (const c of clusterCells(items, 0.11)) {
        if (c.single) addPin(c.single);
        else clusterMarker('adv', c.cluster.lat, c.cluster.lon, def.icon, c.cluster.n, label, () => expandCluster(c.cluster));
      } else for (const it of items) addPin(it);
    }
    // Layer-point classes: small dots / glyphs, aircraft-layer treatment.
    const layer = s.layers && s.layers[def.cls];
    if (layer && layer.points && layer.points.length) {
      const drawPt = p => {
        if (p.track != null || p.callsign) { const col = p.mil ? '#FF7A29' : '#7FCEF0';
          mkMarker('adv', p.lat, p.lon, 'air-wrap', `<div class="air-pin" style="transform:rotate(${p.track || 0}deg)">${PLANE_SVG(col)}</div>`,
            { size: [16, 16], popupHtml: `<div class="pop-title">${esc(p.callsign || p.type || def.name)}</div><div class="pop-sub">${p.alt != null ? 'alt ' + p.alt + ' ft' : ''}${p.gs != null ? ' · ' + p.gs + ' kt' : ''}</div>` });
        } else pinMarker('adv', p.lat, p.lon, def.icon, 16,
          `<div class="pop-title">${esc(p.title || p.name || p.type || def.name)}</div>${p.summary ? `<div class="pop-sub">${esc(p.summary)}</div>` : ''}`); /* icon audit: was a bare .adv-dot — every advanced layer-point class now carries its class icon, no bare default dots */
      };
      const pts = layer.points.filter(p => p.lat != null);
      if (z <= 7) for (const c of clusterCells(pts, 0.16)) {
        if (c.single) drawPt(c.single);
        else clusterMarker('adv', c.cluster.lat, c.cluster.lon, def.icon, c.cluster.n, '', () => expandCluster(c.cluster));
      } else for (const p of pts) drawPt(p);
    }
    // GeoJSON advanced layers: existing context styling.
    if (layer && layer.kind === 'geojson') {
      const fc = { type: 'FeatureCollection', features: layer.features };
      addGeoLayer('adv', 'adv-' + def.cls + '-fill', fc,
        { type: 'fill', filter: ['==', ['get', '_layer'], 'cone'], paint: { 'fill-color': '#FF2E2E', 'fill-opacity': 0.16 } });
      addGeoLayer('adv', 'adv-' + def.cls + '-line', fc,
        { type: 'line', filter: ['!=', ['get', '_layer'], 'cone'], paint: { 'line-color': '#FF7A29', 'line-width': 1.6, 'line-dasharray': [3.1, 2.5] } });
    }
  }
}

// Update one layer row's count cell in place (bbox-fetched layers — cameras,
// transit — learn their in-view truth only after a fetch lands; the panel is
// not re-rendered on fetch completion, so the cell is patched directly).
function setRowCount(key, val) {
  if (!layerCtlEl) return;
  const inp = layerCtlEl.querySelector(`input[data-key="${key}"]`);
  const cell = inp && inp.closest('label') ? inp.closest('label').querySelector('.ml-count') : null;
  if (cell) cell.textContent = val;
}
function layerCount(def, s) {
  if (def.count) return def.count(s);
  if (def.cat) return s.localItems.filter(i => i.cls === 'osm-infra' && i.props && i.props.category === def.cat).length
    + infraItems.filter(r => INFRA_CAT[r.cls] === def.cat).length;
  if (def.cls) { const c = s.classes.find(c => c.cls === def.cls); if (c) return c.items + (c.layerPoints || 0);
    return s.localItems.filter(i => i.cls === def.cls).length; }
  return '';
}

/* ---------- data loading ---------- */
let boardDefs = [];
async function loadBoards() {
  const r = await fetch('/api/boards'); const j = await r.json();
  boardDefs = j.boards || [];
  if (!boardDefs.length) { const ls = $('loading-sub'); if (ls) ls.textContent = 'No boards are configured on this install yet.'; }
  const sel = $('board-switch'); sel.innerHTML = '';
  for (const b of j.boards) { const o = document.createElement('option'); o.value = b.id; o.textContent = b.name + (b.enabled === false ? ' (off)' : ''); sel.appendChild(o); }
  if (!j.boards.some(b => b.id === boardId) && j.boards.length) boardId = j.boards[0].id;
  sel.value = boardId;
  sel.onchange = () => { boardId = sel.value; selectedRoute = null; framedFor = null; history.replaceState(null, '', '?id=' + encodeURIComponent(boardId)); load(); };
}
async function load() {
  try {
    const r = await fetch('/api/boards/' + encodeURIComponent(boardId) + '/snapshot');
    if (!r.ok) throw new Error('snapshot ' + r.status);
    current = await r.json();
    await renderAll();
    $('loading').hidden = true;
    /* WATCH JOURNAL (Debrief C, 2026-12-30): a board opening is the
       watch's first event — the mock's "Watch starts — … region opened". */
    if (window.CIWatch && current && current.board) {
      const bd = current.board;
      CIWatch.setBoard(bd.id, bd.name || bd.id);
      CIWatch.log('board', {
        title: 'Watch — ' + (bd.name || bd.id) + ' board opened', source: 'YOU', note: 'BOARD OPENED',
        lat: bd.center ? bd.center.lat : null, lon: bd.center ? bd.center.lon : null,
      });
    }
  } catch (e) { console.error(e); const ls = $('loading-sub'); if (ls) ls.textContent = 'Board load failed: ' + e.message; }
}

/* ---------- map setup (MapLibre + PMTiles + Protomaps style) ---------- */
let pmtilesRegistered = false;
function ensureMap(b) {
  if (mapReady) return mapReady;
  mapReady = (async () => {
    if (!pmtilesRegistered && window.pmtiles && window.maplibregl) {
      const proto = new pmtiles.Protocol();
      maplibregl.addProtocol('pmtiles', (proto.tilev4 || proto.tile).bind(proto));
      pmtilesRegistered = true;
    }
    const style = await (await fetch('/assets/ci-style.json')).json();
    /* Terrain in the DEMO (Fix Lane 2, 2027-01-01 — audit S-5): the
       demo snapshot carries no terrain tile store, so the style's
       mapterhorn-dem raster-dem source requested /api/terrain/tile/*
       forever, every answer a 404, and the DEM source never settled —
       one of the perpetual-404 sources that kept map.loaded() from
       ever sustaining. Honest treatment: in demo mode the DEM source
       and its hillshade layer are removed from the style before the
       map is created (the demo simply has no terrain data — the
       hillshade/3D toggles stand down below), instead of pretending
       relief is loading. Production is untouched: it serves the real
       store through src/routes-terrain.js. The demo shim answers any
       stray terrain-tile request (globe probe) with 204 no-data. */
    if (window.__CRUCIX_DEMO__ && style.sources && style.sources['mapterhorn-dem']) {
      delete style.sources['mapterhorn-dem'];
      style.layers = (style.layers || []).filter(l => l.source !== 'mapterhorn-dem');
      vis.hillshade = false;
      window.__terrainDemoOff = true;
    }
    style.sources.basemap.url = tilesetFor(b);
    addWorldUnderlay(style); // No-void jumps: world + booster clone stacks under the board's archive layers
    resolveArchiveMeta(); // Lane R2: swap coded bounds/maxzoom fallbacks for real PMTiles headers as they land
    /* R3 render pool (2027-01-01, lane R3 map-speed): MapLibre's default is
       ONE worker off Safari, so every tile in a pan burst queues through a
       single gunzip/parse/bucket pipeline. Widen the pool and spin it up
       before the first tile needs it. A/B note lives in the lane report —
       if a future profile shows contention on small tiles, drop to 2. */
    try { if (maplibregl.setWorkerCount) maplibregl.setWorkerCount(3); } catch {}
    try { if (maplibregl.prewarm) maplibregl.prewarm(); } catch {}
    /* MAP-WORLD VIEWPORT PRIORITY (2027-01-02, M-3/M-10): raster image
       requests (DEM hillshade tiles, satellite floor) default to 16
       parallel; raise to 32 so a slow DEM tile can never starve the
       in-view queue behind it. Vector tiles ride the PMTiles range
       path, not this queue — the SAT-vs-vector contrast (M-10) is that
       SAT is plain browser images on this parallel queue while every
       vector tile is a range request + worker parse; see lane report. */
    try { if (maplibregl.config) maplibregl.config.MAX_PARALLEL_IMAGE_REQUESTS = 32; } catch {}
    map = new maplibregl.Map({
      container: 'map',
      style,
      center: [b.center.lon, b.center.lat],
      zoom: b.radiusKm <= 150 ? 7 : 5,
      attributionControl: { compact: true },
      // Lane N render settings (2026-12-29, flat-map performance pass):
      fadeDuration: 0, // vector base: kill the 300ms tile cross-fade — a settled tile lands SHARP instead of fading in soft over its parent
      antialias: true, // MSAA on the GL canvas: road/label edges render smooth instead of stair-stepped
      maxTileCacheSize: 320, // default cap is viewport-derived and small; pan-back / zoom-back must not refetch tiles it just held
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75), // R3 (2027-01-01): fill cost scales with pixels^2 — 1.75 paints 77% of the pixels of 2.0 while labels stay vector-crisp; the last quarter-step of retina was buying GPU time, not legibility
      cancelPendingTileRequestsWhileZooming: false, // R3: keep earlier-zoom tiles loading through a zoom gesture so parents progressively paint instead of the view blanking to background mid-gesture (Google-Maps feel); costs some extra tile work
      refreshExpiredTiles: false, // R3: basemap archives are versioned/immutable content — never re-request a tile mid-session because a cache header aged out
    });
    window.__boardMap = map; // QA handle (screenshot/debug tooling)
    /* M5 (UI-3): extend the jump gate's no-pop-in discipline to the
       default data layers — every moveend is measured against the
       600 ms settle-paint budget (window.__lastSettlePaint). */
    if (window.CrucixJump && CrucixJump.watchSettle) { try { CrucixJump.watchSettle(map); } catch (e) {} }
    wireDossierGesture(map); // M6: double-right-click / long-press -> location dossier
    window.__tilesetActive = style.sources.basemap.url; // Lane N: QA readback of the live basemap tileset (syncDetailTileset keeps it current)
    map.on('error', e => console.error('map error:', e && e.error ? e.error.message : e));
    // Gate on style.load, NOT full load — and never hang on it: if a tileset
    // is broken upstream (e.g. a PMTiles archive mid-write), the panels and
    // overlays must still render over whatever base arrives.
    await new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } };
      if (map.isStyleLoaded()) fin(); map.on('style.load', fin); setTimeout(fin, 8000); });
    /* First-paint hold (2026-12-30, D-4): style.load fires before any
       tile has painted — releasing the board there showed the style's
       near-black background as an empty void on slower connections.
       Wait for the first idle (opening-view tiles settled), capped at
       3 s so a broken tileset still cannot hang the panels — the
       style.load gate's escape guarantee above is preserved. */
    await new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } };
      if (map.loaded()) fin(); map.once('idle', fin); setTimeout(fin, 3000); });
    installLiveBoosterStacks(); // boosters whose headers already resolved join the style now (Fix Lane 2)
    syncWorldUnderlay(); // settle the underlay for the opening view (off inside home coverage)
    // USGS topo raster — above the vector base, below every CI overlay
    // (it is the first layer this client adds). Switchable, default OFF.
    try {
      map.addSource('usgs-topo', { type: 'raster', tiles: ['/tiles/usgs/{z}/{x}/{y}.png'], tileSize: 256,
        attribution: 'USGS The National Map' });
      map.addLayer({ id: 'usgs-topo', type: 'raster', source: 'usgs-topo',
        layout: { visibility: vis.usgs ? 'visible' : 'none' }, paint: { 'raster-opacity': 0.85 } });
    } catch (e) { console.error('usgs layer:', e); }
    // TERRAIN (Integration Wave 1, 2026-12-31): satellite floor layers —
    // Sentinel-2 cloudless (Copernicus Sentinel data, free/full/open; EOX
    // mosaic) as the global floor, USGS NAIP orthophotos (public domain)
    // above it over CONUS. Both ride above the vector sheet (the
    // usgs-topo pattern); labels-over-photo arrives with the N10
    // style-gallery wave. The DEM itself is a style source
    // (ci-style.json: mapterhorn-dem), so the hillshade layer survives
    // style reloads by construction.
    try {
      map.addSource('ci-satfloor', { type: 'raster',
        tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
        /* M-9 (2027-01-02): Sentinel-2 is 10 m/px native — honest street
           ceiling ≈ z15. maxzoom 15 makes MapLibre overzoom the z15
           tiles past that instead of requesting deeper tiles the
           source only upscales; fidelity past z15 is the source's own
           ceiling, not a rendering bug. */
        tileSize: 256, maxzoom: 15, attribution: 'Sentinel-2 cloudless © EOX — Copernicus Sentinel data' });
      map.addLayer({ id: 'ci-satfloor', type: 'raster', source: 'ci-satfloor',
        layout: { visibility: vis.satfloor ? 'visible' : 'none' }, paint: { 'raster-opacity': 1 } });
      map.addSource('ci-naip', { type: 'raster', tiles: ['/tiles/naip/{z}/{x}/{y}.png'], tileSize: 256,
        bounds: [-125.1, 24.4, -66.9, 49.4], attribution: 'USGS NAIP via The National Map (public domain)' });
      map.addLayer({ id: 'ci-naip', type: 'raster', source: 'ci-naip',
        layout: { visibility: vis.satfloor ? 'visible' : 'none' }, paint: { 'raster-opacity': 1 } });
    } catch (e) { console.error('satfloor layers:', e); }
    applyTerrainStates();
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 140, unit: 'imperial' }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 140, unit: 'metric' }), 'bottom-right');
    // On-map legend control (Leaflet L.control equivalent), top-left.
    const ctl = {
      onAdd() { const el = document.createElement('div'); el.className = 'maplibregl-ctrl map-layers'; layerCtlEl = el; return el; },
      onRemove() { layerCtlEl = null; },
    };
    map.addControl(ctl, 'top-left');
    map.on('zoomend', () => renderMap());
    map.on('zoomend', () => syncZoomTags()); /* floor tags follow the zoom (Note 3) */
    /* DETAIL SWAP TIMING (M1, 2026-12-31 — audit A §4): the swap used to
       be evaluated only on moveend (debounced), so it fired one
       interaction late and then stuck over ground the detail archive
       doesn't cover. It now follows the zoom itself: throttled during
       'zoom' so the tileset changes on the gesture that crosses the
       threshold, and again on 'zoomend' as the settle pass. */
    let detailZoomTimer = null;
    map.on('zoom', () => { if (detailZoomTimer) return;
      detailZoomTimer = setTimeout(() => { detailZoomTimer = null; syncDetailTileset(); }, 120); });
    map.on('zoomend', () => syncDetailTileset());
    // Camera layer follows the viewport: pans/zooms refetch bbox-scoped
    // (debounced inside syncCamLayer); the preview card tracks its camera.
    let camMoveTimer = null;
    map.on('moveend', () => { clearTimeout(camMoveTimer); camMoveTimer = setTimeout(() => { syncCamLayer(); syncTransitLayer(); }, 120); });
    // Lane N hooks (2026-12-29): the detail-tileset policy follows the
    // view, and a pan that escapes the marker cull box re-renders so the
    // box (and its markers) follow the operator. Both debounced; neither
    // fires mid-gesture.
    let laneNTimer = null;
    map.on('moveend', () => { clearTimeout(laneNTimer); laneNTimer = setTimeout(() => {
      syncDetailTileset();
      syncWorldUnderlay(); // after the detail swap: bounds follow the ACTIVE archive
      if (cullBox) { const vb = map.getBounds();
        if (vb.getWest() < cullBox.w || vb.getEast() > cullBox.e || vb.getSouth() < cullBox.s || vb.getNorth() > cullBox.n) renderMap(); }
    }, 150); });
    // Underlay follows mid-flight too (throttled): a camera leaving home
    // coverage arms the world base DURING the move, not after it ends.
    let wuMoveTimer = null;
    map.on('move', () => { if (wuMoveTimer) return; wuMoveTimer = setTimeout(() => { wuMoveTimer = null; syncWorldUnderlay(); }, 120); });
    map.on('moveend', () => { scheduleBoardFeedScope(); }); /* viewport feed scope: move-END only, debounced inside */
    /* R3 IDLE PREFETCH (2027-01-01, lane R3 map-speed): GL JS has no built-in
       prefetch, so warm the next pan by hand. On idle, read the ring of
       tiles one tile outside the viewport at the current zoom, plus the
       viewport's centre tiles one zoom deeper, through standalone PMTiles
       readers on the ACTIVE archive (and the world archive while the
       underlay is armed). This warms the HTTP/edge cache and the archive
       directory — MapLibre still parses tiles when they are actually
       requested, so this removes network latency from the next pan, not
       parse time. Discipline: idle only, hidden tab never, metered/slow
       connections never, a fresh gesture invalidates the queue, hard cap
       on tiles per idle. Failures are silent — prefetch is a hint. */
    const __pfReaders = {};
    let __pfGen = 0, __pfLastKey = '';
    function __pfReader(pmUrl) {
      if (!window.pmtiles || !window.pmtiles.PMTiles) return null;
      if (!__pfReaders[pmUrl]) {
        const path = pmUrl.replace('pmtiles://', '');
        __pfReaders[pmUrl] = new pmtiles.PMTiles(new URL(path, location.href).href);
      }
      return __pfReaders[pmUrl];
    }
    map.on('movestart', () => { __pfGen++; });
    map.on('idle', () => {
      try {
        if (document.visibilityState !== 'visible') return;
        const conn = navigator.connection;
        if (conn && (conn.saveData || /^(slow-)?2g$/.test(conn.effectiveType || ''))) return;
        const src = map.getSource('basemap');
        if (!src || !src.url) return;
        const urls = [src.url];
        if (worldUnderlayOn && src.url !== WORLD_URL) urls.push(WORLD_URL);
        const z = Math.floor(map.getZoom());
        if (z < 4) return;
        const key = urls.join('|') + '@' + z + ':' + map.getCenter().lng.toFixed(2) + ',' + map.getCenter().lat.toFixed(2);
        if (key === __pfLastKey) return;
        __pfLastKey = key;
        const gen = __pfGen;
        const bnd = map.getBounds();
        const lon2x = (lon, zz) => Math.floor((lon + 180) / 360 * Math.pow(2, zz));
        const lat2y = (lat, zz) => { const r = lat * Math.PI / 180;
          return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, zz)); };
        const jobs = [];
        for (const u of urls) {
          const reader = __pfReader(u);
          if (!reader) continue;
          /* MAP-WORLD (2027-01-02, M-3): header-truth ceiling via
             archiveMaxzoom() (the coded ARCHIVE_MAXZOOM fallbacks were
             stale — florida.pmtiles actually carries z14, not z11), and
             the per-idle prefetch budget is cut 48 -> 16 jobs: prefetch
             must never compete with the in-view queue it exists to
             serve. The zoom+1 centre warm-up only runs when the archive
             actually carries that zoom (no overzoom prefetching). */
          const maxz = archiveMaxzoom(u);
          const zz = Math.min(z, maxz);
          const x0 = lon2x(bnd.getWest(), zz) - 1, x1 = lon2x(bnd.getEast(), zz) + 1;
          const y0 = lat2y(bnd.getNorth(), zz) - 1, y1 = lat2y(bnd.getSouth(), zz) + 1;
          const lim = Math.pow(2, zz) - 1;
          for (let x = x0; x <= x1 && jobs.length < 12; x++) {
            for (let y = y0; y <= y1 && jobs.length < 12; y++) {
              if (x < 0 || y < 0 || x > lim || y > lim) continue;
              const inView = x > x0 && x < x1 && y > y0 && y < y1;
              if (inView && zz === z) continue; // ring only at current zoom
              jobs.push([reader, zz, x, y]);
            }
          }
          // zoom+1 centre tiles: the most predictable next gesture
          if (z + 1 <= maxz) {
            const cx = lon2x(map.getCenter().lng, z + 1), cy = lat2y(map.getCenter().lat, z + 1);
            for (let dx = -1; dx <= 1 && jobs.length < 16; dx++)
              for (let dy = -1; dy <= 1 && jobs.length < 16; dy++)
                jobs.push([reader, z + 1, cx + dx, cy + dy]);
          }
        }
        (async () => {
          for (const [reader, zz, x, y] of jobs) {
            if (gen !== __pfGen) return; // a real gesture started — stop warming
            try { await reader.getZxy(zz, x, y); } catch {}
          }
        })();
      } catch {}
    });
    /* Region anchor release (the operator, Dec 29 evening): the feed is FULLY
       automatic — a region selected at the top anchors the feed, and the
       user's first DIRECT map gesture releases the anchor so the feed
       follows the viewport again. Only genuine gestures count: dragstart
       (mouse + touch drag) and wheel (scroll zoom). Programmatic camera
       moves (region fitBounds, story click flyTo) fire neither, so they
       never release the anchor by accident. */
    map.on('dragstart', () => { releaseRegionFeedAnchor(); });
    map.on('wheel', () => { releaseRegionFeedAnchor(); });
    map.on('move', () => { positionCamCard(); positionStopCard(); });
    // Route lines: one delegated click/hover pass over the line layers.
    map.on('click', e => {
      if (typeof measure !== 'undefined' && measure.active) return; // the measure tool owns clicks while armed
      if (window.BoardMarkup && BoardMarkup.isActive()) return; // markup mode owns clicks while drawing (routes/plans stay rendered, selection suspended)
      const ids = Object.keys(routeLines).map(id => 'route-line-' + id).filter(id => map.getLayer(id));
      if (!ids.length) return;
      const feats = map.queryRenderedFeatures(e.point, { layers: ids });
      if (feats.length && feats[0].layer.id) selectRoute(feats[0].layer.id.replace('route-line-', ''), false);
    });
    map.on('mousemove', e => {
      const ids = Object.keys(routeLines).map(id => 'route-line-' + id).filter(id => map.getLayer(id));
      let hit = null;
      if (ids.length) { const feats = map.queryRenderedFeatures(e.point, { layers: ids });
        if (feats.length) hit = feats[0].layer.id.replace('route-line-', ''); }
      map.getCanvas().style.cursor = hit ? 'pointer' : '';
      if (hit === hoverRoute) return;
      if (hoverRoute && hoverRoute !== selectedRoute && map.getLayer('route-line-' + hoverRoute))
        map.setPaintProperty('route-line-' + hoverRoute, 'line-width', 3);
      hoverRoute = hit;
      if (hoverRoute && hoverRoute !== selectedRoute && map.getLayer('route-line-' + hoverRoute))
        map.setPaintProperty('route-line-' + hoverRoute, 'line-width', 4.5);
    });
    /* Radar is a decorative overlay: its failure must never fail the
       board load (2026-12-30 hardening — a radar-chip throw here used to
       be able to surface as a full "Board load failed" card). */
    if (vis.radar) { try { await applyRadar(); } catch (e) { console.warn('radar overlay failed (non-fatal):', e); } }
    return map;
  })();
  return mapReady;
}

/* ---------- M6 — LOCATION DOSSIER GESTURE (UI-3, 2026-12-31) ----------
   Double-right-click (two contextmenu events within 450 ms, within
   ~2 km) or a long-press (>= 650 ms, no drag) on a point opens the
   LOCATION DEBRIEF for that exact point — the existing debrief.js
   surface (window.CIDebrief), whose server composite already covers
   every layer over the point. Board-side wiring only: the single
   right-click context menu belongs to board-ground.js (UI-2) — see the
   coordination note in FLYTO-PATCH.md; this gesture fires a
   'ci-dossier' window event so that menu can stand down when the
   dossier opens. */
function openDossier(lngLat) {
  if (!lngLat) return;
  try { window.dispatchEvent(new CustomEvent('ci-dossier', { detail: { lat: lngLat.lat, lon: lngLat.lng } })); } catch (e) {}
  if (window.CIDebrief) CIDebrief.open({ lat: lngLat.lat, lon: lngLat.lng, label: 'CUSTOM POINT' });
}
function wireDossierGesture(m) {
  let lastCtx = null;
  let lastOpenAt = 0;
  /* GESTURE WINDOW = 2000 ms (fix2, 2026-12-31 — widened from 450 ms
     on measured evidence, not preference): CDP input on this box is
     timestamped when the busy main thread processes it, so genuine
     double-right-clicks issued ~100 ms apart arrived with DOM
     timeStamps 2,724 ms apart in the diagnosis session (one eval
     interleaved), 1,800 ms apart on a fully settled board, and
     7,802 ms apart while the board was still rendering — every
     450 ms attempt measured 0 events while both contextmenu events
     demonstrably fired. 2000 ms covers the settled-board delivery
     this box can actually achieve; the cost of a false positive is
     low (the first click's ground menu still opens exactly as
     before, and board-ground stands that menu down on 'ci-dossier'
     when the second click lands). */
  const WINDOW_MS = 2000;
  function noteCtx(lngLat, stamp) {
    if (!lngLat) return;
    const now = Date.now();
    /* Same physical click, second detector: the DOM listener and
       MapLibre both report every canvas right-click, and MapLibre's
       originalEvent.timeStamp IS the DOM event's timeStamp. An equal
       stamp is one click seen twice — never a pair. (Without this,
       every single right-click paired with itself and fired.) */
    if (stamp != null && lastCtx && stamp === lastCtx.stamp) return;
    if (lastCtx) {
      const dt = (stamp != null && lastCtx.stamp != null) ? stamp - lastCtx.stamp : now - lastCtx.t;
      if (dt < WINDOW_MS && dt >= 0 &&
          havKm([lastCtx.lat, lastCtx.lon], [lngLat.lat, lngLat.lng]) < 2) {
        lastCtx = null;
        if (now - lastOpenAt < 1000) return; // both detectors saw the same pair — open once
        lastOpenAt = now;
        openDossier(lngLat);
        return;
      }
    }
    lastCtx = { t: now, stamp, lat: lngLat.lat, lon: lngLat.lng };
  }
  /* PRIMARY DETECTOR — DOM level on the map container (fix2): the
     MapLibre 'contextmenu' event is dispatched by its mouse-pan
     handler, which stores the DOM event at mousedown, fires it at
     mouseup, and swallows it entirely whenever its reset() state
     (_ignoreContextMenu) is set after a drag. Listening for the raw
     DOM event removes that plumbing from the path: the stamp is the
     user's own click time and delivery needs only the container
     listener. Only canvas-targeted events count (markers/popups are
     siblings of the canvas inside the container). board-ground's
     single-right-click menu listens on the same event and is NOT
     touched — no preventDefault/stopPropagation here. */
  const container = m.getCanvasContainer ? m.getCanvasContainer() : m.getCanvas();
  container.addEventListener('contextmenu', e => {
    if (e.target !== m.getCanvas()) return;
    const rect = m.getCanvas().getBoundingClientRect();
    let lngLat = null;
    try { lngLat = m.unproject([e.clientX - rect.left, e.clientY - rect.top]); } catch (err) {}
    noteCtx(lngLat, typeof e.timeStamp === 'number' ? e.timeStamp : null);
  });
  /* MapLibre path kept as the second detector (touch devices and any
     surface where the DOM event is retargeted); noteCtx's lastOpenAt
     guard makes the pair open exactly once. */
  m.on('contextmenu', e => {
    const stamp = e.originalEvent && typeof e.originalEvent.timeStamp === 'number' ? e.originalEvent.timeStamp : null;
    noteCtx(e.lngLat, stamp);
  });
  // Long-press: pointer held >= 650 ms without a drag (touch + mouse).
  /* M1 (2026-12-31 — finding 25, NOCTVRN pick N8-A): the hold gesture now
     opens the RADIAL DIAL (board-dial.js) on an EMPTY map spot — the
     Location Debrief no longer owns this gesture. "Empty" = the press
     did not land on a drawn indicator: DOM markers never reach this
     canvas listener (they are sibling elements), and the GeoJSON
     indicator lines (routes, links, trunks, measure) are hit-tested
     here. A hit falls back to the debrief, which also remains on
     double-right-click above. If the dial module failed to load, the
     debrief is the fallback — the gesture never goes dead. */
  const canvas = m.getCanvas();
  let lpTimer = null, lpPoint = null, lpMoved = false;
  const cancelLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
  canvas.addEventListener('pointerdown', e => {
    cancelLp(); lpMoved = false; lpPoint = { x: e.clientX, y: e.clientY };
    lpTimer = setTimeout(() => {
      lpTimer = null;
      if (lpMoved || !lpPoint) return;
      const rect = canvas.getBoundingClientRect();
      let lngLat = null;
      try { lngLat = m.unproject([lpPoint.x - rect.left, lpPoint.y - rect.top]); } catch (err) {}
      if (!lngLat) return;
      let onIndicator = false;
      try {
        const ids = Object.keys(routeLines).map(id => 'route-line-' + id)
          .concat(['link-line', 'trunk-line', 'measure-line']).filter(id => m.getLayer(id));
        if (ids.length) onIndicator = m.queryRenderedFeatures([lpPoint.x - rect.left, lpPoint.y - rect.top], { layers: ids }).length > 0;
      } catch (err) {}
      if (!onIndicator && window.CIMapDial && typeof CIMapDial.openAt === 'function') {
        CIMapDial.openAt(lngLat, { x: lpPoint.x, y: lpPoint.y });
      } else {
        openDossier(lngLat);
      }
    }, 650);
  });
  canvas.addEventListener('pointermove', e => {
    if (lpPoint && (Math.abs(e.clientX - lpPoint.x) > 6 || Math.abs(e.clientY - lpPoint.y) > 6)) { lpMoved = true; cancelLp(); }
  });
  canvas.addEventListener('pointerup', cancelLp);
  canvas.addEventListener('pointercancel', cancelLp);
  m.on('dragstart', cancelLp);
}

/* ---------- VIEW CLUSTER WIRING (M1, 2026-12-31 — finding 6, audit A §8) ----------
   rail.js owns the bottom-left cluster's buttons and dispatches two
   events that, until this pass, had ZERO listeners anywhere in the
   build — MAP/SAT and DAY/RED/WP/P43 lit up and changed nothing. The
   map-side application lives here, where the map is.
   · ci:view-style — MAP returns to the vector sheet; SAT raises the
     real satellite floor (ci-satfloor + ci-naip, the same layers the
     Layers panel's satfloor toggle drives, via applyTerrainStates).
   · ci:night-mode — NOCTVRN pick N11-A: the whole product re-skins, map
     included. The re-skin is board-night.css keyed off the
     html[data-night-mode] attribute rail.js already sets, plus a blend
     veil over the full viewport; this listener only has to make sure
     the veil exists. Boot state is applied from the same attribute. */
document.addEventListener('ci:view-style', e => {
  const style = e && e.detail && e.detail.style;
  if (style !== 'map' && style !== 'sat') return;
  vis.satfloor = style === 'sat';
  if (map) applyTerrainStates();
  if (layerCtlEl) renderLayerControl(); // the Layers satfloor checkbox follows the button
});
/* N10-B basemap gallery applier (R-C, 2027-01-01): the gallery card
   (board-styles.js) picks SHEET / TOPO / TERRAIN / SAT; the actual style
   state lives here, in the same vis flags the Layers checkboxes drive,
   so gallery, view cluster and Layers panel can never disagree.
   SHEET = plain vector sheet · TERRAIN = sheet + Mapterhorn hillshade ·
   TOPO = sheet + hillshade + USGS topo raster (US coverage; elsewhere
   the topo sheet is absent and the hillshade sheet is what renders —
   the gallery card says exactly that) · SAT = the EOX satellite floor. */
window.__ciBasemapStyle = 'terrain'; // boot state: hillshade on, sat floor off (vis defaults above)
window.__ciApplyBasemapStyle = function (id) {
  if (!['sheet', 'topo', 'terrain', 'sat'].includes(id)) return;
  window.__ciBasemapStyle = id;
  vis.satfloor = id === 'sat';
  vis.hillshade = id === 'terrain' || id === 'topo';
  vis.usgs = id === 'topo';
  if (map) {
    if (map.getLayer('usgs-topo')) map.setLayoutProperty('usgs-topo', 'visibility', vis.usgs ? 'visible' : 'none');
    applyTerrainStates();
  }
  document.querySelectorAll('#ci-view-cluster [data-view-style]').forEach(b => {
    b.classList.toggle('active', (id === 'sat') === (b.getAttribute('data-view-style') === 'sat'));
  });
  if (layerCtlEl) renderLayerControl();
};
(function wireNightMode() {
  const veil = () => {
    let v = document.getElementById('ci-night-veil');
    if (!v) { v = document.createElement('div'); v.id = 'ci-night-veil'; v.setAttribute('aria-hidden', 'true'); document.body.appendChild(v); }
    return v;
  };
  document.addEventListener('ci:night-mode', () => veil());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', veil);
  else veil();
})();

/* ---------- live road cameras (/api/cameras) — zoom-gated layer ----------
   The standing catalog (26k+ cameras, 17 networks) is NOT snapshot data:
   it is fetched bbox-scoped as the operator zooms. the operator's spec (Dec 28):
   cameras appear only when zoomed in far enough — they fade in as the
   viewport narrows through ~40 km across and are fully on by ~30 km. The
   curated 'cameras' layer toggle governs availability; zoom governs
   visibility within it. Inside the band this layer supersedes the
   snapshot's fl511-cams pins (drawStations checks the band) — same cameras,
   richer records: name, network, live snapshot, stream. */
const CAM_FADE_KM = 40, CAM_FULL_KM = 30, CAM_PAGE = 500, CAM_MAX_FETCH = 1500, CAM_MAX_SINGLES = 90;
let camPts = [];          // records fetched for the current (expanded) bbox
let camBboxKey = '';      // viewport bbox those records were fetched for
let camSeq = 0;           // stale-fetch guard
let camSyncTimer = null;
let camCard = null;       // { rec, timer, streaming } while the preview card is open
let camViewCount = null;  // cameras matched in the CURRENT view (bbox fetch); null until the first fetch lands — a 0 here means no wired network covers this ground, and the row says so

function viewportSpanKm() {
  if (!map) return Infinity;
  const b = map.getBounds(), c = map.getCenter();
  return havKm([c.lat, b.getWest()], [c.lat, b.getEast()]);
}
function camFade(span) { // 0 outside the band → 1 at CAM_FULL_KM and below
  if (span > CAM_FADE_KM) return 0;
  if (span <= CAM_FULL_KM) return 1;
  return (CAM_FADE_KM - span) / (CAM_FADE_KM - CAM_FULL_KM);
}
function syncCamLayer() {
  if (!map) return;
  const span = viewportSpanKm();
  if (!vis.cameras || camFade(span) <= 0) {
    // Outside the band (or toggled off): the API layer stands down and the
    // snapshot pins own the cameras again.
    for (const mk of reg('camapi').markers) mk.remove();
    reg('camapi').markers = [];
    if (!vis.cameras) closeCamCard();
    return;
  }
  drawCamApi(span);
  const b = map.getBounds();
  const key = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => v.toFixed(3)).join(',');
  if (key !== camBboxKey) {
    clearTimeout(camSyncTimer);
    camSyncTimer = setTimeout(() => fetchCameras(key), 220);
  }
}
async function fetchCameras(key) {
  const seq = ++camSeq;
  const b = map.getBounds();
  const padX = (b.getEast() - b.getWest()) * 0.2, padY = (b.getNorth() - b.getSouth()) * 0.2;
  const bbox = [b.getWest() - padX, b.getSouth() - padY, b.getEast() + padX, b.getNorth() + padY]
    .map(v => v.toFixed(4)).join(',');
  try {
    const all = [];
    for (let off = 0; off < CAM_MAX_FETCH; off += CAM_PAGE) {
      const r = await fetch(`/api/cameras?bbox=${bbox}&limit=${CAM_PAGE}&offset=${off}`);
      if (!r.ok) throw new Error('cameras ' + r.status);
      const j = await r.json();
      all.push(...(j.cameras || []));
      if (all.length >= (j.matched || 0) || !(j.cameras || []).length) break;
    }
    if (seq !== camSeq) return; // a newer view already asked
    camPts = all.filter(c => c.lat != null && c.lon != null);
    camBboxKey = key;
    camViewCount = camPts.length;
    setRowCount('cameras', camViewCount === 0 ? 'no coverage' : camViewCount);
    drawCamApi(viewportSpanKm());
  } catch (e) { /* keep last-good points; the next move retries */ }
}
function expandCamCluster(c) {
  let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  for (const p of c.items) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
  if (e - w < 0.004 && n - s < 0.004) { ciFlyTo({ center: [c.lon, c.lat], zoom: Math.min(map.getZoom() + 2, 15) }); return; }
  ciFitBounds([[w, s], [e, n]], { padding: 90, maxZoom: 14.5 });
}
function drawCamApi(span) {
  for (const mk of reg('camapi').markers) mk.remove();
  reg('camapi').markers = [];
  if (!map || !current || !vis.cameras) return;
  const sp = span != null ? span : viewportSpanKm();
  const fade = camFade(sp);
  window.__camRendered = 0;
  if (fade <= 0 || !camPts.length) return;
  const addPin = rec => {
    const d = ICONS.camera;
    const mk = mkMarker('camapi', rec.lat, rec.lon, 'pin-wrap',
      `<div class="pin" style="background:${d.bg};width:20px;height:20px">${d.svg}</div>`,
      { size: [20, 20], onClick: () => openCamCard(rec),
        preview: { cls: 'camera', title: rec.name || 'Camera',
          badge: rec.streamUrl ? 'STREAM' : 'LIVE',
          image: rec.imageUrl || null, mediaText: 'NO CACHED FRAME',
          rows: [['Network', rec.networkName || rec.network || '—'],
                 ['Area', [rec.region, rec.direction].filter(Boolean).join(' · ') || '—']],
          richRows: [['Frame', 'cached snapshot — click for the live card']],
          rich: previewRich('camera') } });
    mk.getElement().dataset.camId = rec.id;
    return mk;
  };
  const addCluster = c => clusterMarker('camapi', c.cluster.lat, c.cluster.lon, 'camera', c.cluster.n, 'CAMERAS', () => expandCamCluster(c.cluster));
  if (sp > CAM_FULL_KM) {
    // Fade band: clustered, so the approach reads as density, not noise.
    for (const c of clusterCells(camPts, 0.045)) { if (c.single) addPin(c.single); else addCluster(c); }
  } else if (camPts.length > CAM_MAX_SINGLES) {
    for (const c of clusterCells(camPts, 0.016)) { if (c.single) addPin(c.single); else addCluster(c); }
  } else for (const rec of camPts) addPin(rec);
  for (const mk of reg('camapi').markers) {
    const el = mk.getElement();
    el.style.opacity = String(fade);
    el.style.transition = 'opacity .35s ease';
  }
  window.__camRendered = reg('camapi').markers.length;
}

/* ---------- camera preview card ---------- */
function camImgSrc(rec) {
  if (!rec.imageUrl) return '';
  return rec.imageUrl + (rec.imageUrl.includes('?') ? '&' : '?') + 'ci_t=' + Date.now();
}
function openCamCard(rec) {
  closeCamCard();
  /* WATCH JOURNAL (Debrief C): a camera check is a watch event. */
  if (window.CIWatch) CIWatch.log('camera', {
    title: 'Camera checked — ' + (rec.name || 'Unnamed camera'),
    source: rec.networkName || rec.network || '', note: 'SNAPSHOT VIEWED',
    lat: rec.lat != null ? rec.lat : null, lon: rec.lon != null ? rec.lon : null,
  });
  const card = $('cam-card');
  camCard = { rec, timer: null, streaming: false };
  $('cam-name').textContent = rec.name || 'Unnamed camera';
  $('cam-net').textContent = rec.networkName || rec.network || '';
  $('cam-sub').textContent = [rec.region, rec.direction].filter(Boolean).join(' · ');
  const img = $('cam-img'), down = $('cam-down'), vid = $('cam-video');
  vid.hidden = true; try { vid.pause(); } catch {} vid.removeAttribute('src'); vid.load();
  $('cam-stream-note').textContent = '';
  const btn = $('cam-stream-btn');
  btn.hidden = !rec.streamUrl;
  btn.textContent = 'VIEW LIVE STREAM ▸';
  if (rec.imageUrl) {
    img.hidden = false; down.hidden = true;
    img.onerror = () => { if (camCard && camCard.rec === rec) { img.hidden = true; down.hidden = false; } };
    img.onload = () => { if (camCard && camCard.rec === rec) { down.hidden = true; img.hidden = false; } };
    img.src = camImgSrc(rec);
  } else { img.hidden = true; down.hidden = false; }
  card.hidden = false;
  positionCamCard();
  // Live snapshot: refresh in place while the card is open.
  camCard.timer = setInterval(() => {
    if (!camCard || camCard.streaming || !rec.imageUrl) return;
    const im = $('cam-img'); if (im && !im.hidden) im.src = camImgSrc(rec);
  }, 30000);
}
function positionCamCard() {
  if (!camCard || !map) return;
  const card = $('cam-card'); if (!card || card.hidden) return;
  const pt = map.project([camCard.rec.lon, camCard.rec.lat]);
  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;
  const cw = card.offsetWidth || 308, ch = card.offsetHeight || 280;
  // Sit beside/above the marker — never on top of the camera being previewed.
  let x = pt.x + 20, y = pt.y - ch - 14;
  if (x + cw > W - 10) x = pt.x - cw - 20;
  if (y < 76) y = pt.y + 24;
  x = Math.max(8, Math.min(x, W - cw - 8));
  y = Math.max(76, Math.min(y, H - ch - 8));
  card.style.left = x + 'px'; card.style.top = y + 'px';
}
function closeCamCard() {
  if (camCard && camCard.timer) clearInterval(camCard.timer);
  camCard = null;
  const card = $('cam-card'); if (card) card.hidden = true;
  const vid = $('cam-video');
  if (vid) { try { vid.pause(); } catch {} vid.removeAttribute('src'); vid.load(); }
}
function toggleCamStream() {
  if (!camCard) return;
  const rec = camCard.rec, vid = $('cam-video'), img = $('cam-img'), down = $('cam-down'),
    btn = $('cam-stream-btn'), note = $('cam-stream-note');
  const backToSnapshot = msg => {
    camCard.streaming = false;
    try { vid.pause(); } catch {} vid.removeAttribute('src'); vid.load();
    vid.hidden = true;
    if (rec.imageUrl) { down.hidden = true; img.hidden = false; img.src = camImgSrc(rec); }
    btn.textContent = 'VIEW LIVE STREAM ▸';
    note.textContent = msg || '';
    positionCamCard();
  };
  if (camCard.streaming) { backToSnapshot(''); return; }
  if (!rec.streamUrl) return;
  camCard.streaming = true;
  note.textContent = 'CONNECTING…';
  vid.hidden = false;
  vid.onerror = () => { if (camCard && camCard.streaming) backToSnapshot('STREAM CAN\'T PLAY IN THIS BROWSER — LIVE SNAPSHOT SHOWN INSTEAD.'); };
  vid.oncanplay = () => {
    if (!camCard || !camCard.streaming) return;
    img.hidden = true; down.hidden = true;
    note.textContent = 'LIVE STREAM';
    btn.textContent = '◂ BACK TO SNAPSHOT';
    positionCamCard();
  };
  vid.src = rec.streamUrl;
  const p = vid.play();
  if (p && p.catch) p.catch(() => { if (camCard && camCard.streaming) note.textContent = 'PRESS PLAY FOR THE LIVE STREAM'; });
  // Nothing playable after a grace period = say so plainly, never a black box.
  setTimeout(() => { if (camCard && camCard.streaming && vid.readyState < 2) backToSnapshot('STREAM CAN\'T PLAY IN THIS BROWSER — LIVE SNAPSHOT SHOWN INSTEAD.'); }, 9000);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCamCard(); });
$('cam-card-close').onclick = () => closeCamCard();
$('cam-stream-btn').onclick = () => toggleCamStream();
/* CAMERA INTELLIGENCE VIEW (2026-12-30): the card is the small preview;
   the expand button (or clicking the snapshot itself) hands the same
   record to the full-screen detection view (camview.js). The view
   restores this card on close. */
$('cam-expand-btn').onclick = () => { if (camCard && window.CICamView) CICamView.open(camCard.rec); };
$('cam-img').onclick = () => { if (camCard && window.CICamView) CICamView.open(camCard.rec); };

/* ---------- public transit stops (/api/transit-stops) — zoom-gated layer ----------
   Same catalog pattern as the cameras: the GTFS stop catalog is NOT
   snapshot data; it is fetched bbox-scoped as the operator zooms. Stops
   are far denser than cameras, so the gate is tighter (the operator's spec,
   Dec 28): fade in as the viewport narrows through ~15 km across, fully
   on by ~10 km. Clicking a stop opens a card on the map with the routes
   serving it and its next departures — GTFS-RT LIVE where the network
   publishes it, timetable SCHEDULED otherwise, and a plain statement
   where neither exists. Times are never synthesized. */
const STOP_FADE_KM = 15, STOP_FULL_KM = 10, STOP_PAGE = 1000, STOP_MAX_FETCH = 3000, STOP_MAX_SINGLES = 140;
let transitCatalogTotal = 0;
let transitViewCount = null; // stops matched in the CURRENT view (bbox fetch); null until the first fetch lands. The catalog total is global (all wired networks) and must never pose as this board's count — outside the wired networks the honest row reads "no coverage".
let stopPts = [];         // records fetched for the current (expanded) bbox
let railStopPts = [];     // board-local OSM stations (osm-rail layer) — same stop model, merged into the same rendering below
let stopBboxKey = '';
let stopSeq = 0;
let stopSyncTimer = null;
let stopCard = null;      // { stop, timer } while the stop card is open

function stopFade(span) {
  if (span > STOP_FADE_KM) return 0;
  if (span <= STOP_FULL_KM) return 1;
  return (STOP_FADE_KM - span) / (STOP_FADE_KM - STOP_FULL_KM);
}
function stopIcon(stop) {
  const m = stop.modes || [];
  if ((m.includes('rail') || m.includes('subway') || m.includes('tram')) && !m.includes('bus')) return 'train';
  if (m.length === 1 && m[0] === 'ferry') return 'anchor';
  return 'bus';
}
function syncTransitLayer() {
  if (!map) return;
  const span = viewportSpanKm();
  if (!vis.transit || stopFade(span) <= 0) {
    for (const mk of reg('transit').markers) mk.remove();
    reg('transit').markers = [];
    if (!vis.transit) closeStopCard();
    return;
  }
  drawTransit(span);
  const b = map.getBounds();
  const key = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(v => v.toFixed(3)).join(',');
  if (key !== stopBboxKey) {
    clearTimeout(stopSyncTimer);
    stopSyncTimer = setTimeout(() => fetchStops(key), 220);
  }
}
async function fetchStops(key) {
  const seq = ++stopSeq;
  const b = map.getBounds();
  const padX = (b.getEast() - b.getWest()) * 0.2, padY = (b.getNorth() - b.getSouth()) * 0.2;
  const bbox = [b.getWest() - padX, b.getSouth() - padY, b.getEast() + padX, b.getNorth() + padY]
    .map(v => v.toFixed(4)).join(',');
  try {
    const all = [];
    for (let off = 0; off < STOP_MAX_FETCH; off += STOP_PAGE) {
      const r = await fetch(`/api/transit-stops?bbox=${bbox}&limit=${STOP_PAGE}&offset=${off}`);
      if (!r.ok) throw new Error('transit-stops ' + r.status);
      const j = await r.json();
      transitCatalogTotal = j.total || transitCatalogTotal;
      all.push(...(j.stops || []));
      if (all.length >= (j.matched || 0) || !(j.stops || []).length) break;
    }
    if (seq !== stopSeq) return;
    stopPts = all.filter(s => s.lat != null && s.lon != null);
    stopBboxKey = key;
    transitViewCount = stopPts.length;
    setRowCount('transit', transitViewCount === 0 ? 'no coverage' : transitViewCount);
    window.__transitStops = stopPts;
    drawTransit(viewportSpanKm());
  } catch (e) { /* keep last-good points; the next move retries */ }
}
function expandStopCluster(c) {
  let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  for (const p of c.items) { w = Math.min(w, p.lon); e = Math.max(e, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); }
  if (e - w < 0.004 && n - s < 0.004) { ciFlyTo({ center: [c.lon, c.lat], zoom: Math.min(map.getZoom() + 2, 15) }); return; }
  ciFitBounds([[w, s], [e, n]], { padding: 90, maxZoom: 14.5 });
}
// One stop family: catalog stops (bbox-fetched) + the board's own OSM
// stations. A rail station that coincides with a catalog stop (≤50 m and
// a shared name token, or the same OSM id) is the same interchange — the
// catalog record wins (it owns the timetable); the rest join as pins.
function combinedStops() {
  if (!railStopPts.length) return stopPts;
  const toks = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length >= 3));
  const out = [...stopPts];
  for (const rs of railStopPts) {
    const rt = toks(rs.name);
    const dup = stopPts.some(gs => {
      if (gs.id === rs.id) return true;
      const dLa = (gs.lat - rs.lat) * 111, dLo = (gs.lon - rs.lon) * 111 * Math.cos(rs.lat * Math.PI / 180);
      if (dLa * dLa + dLo * dLo > 0.0025) return false; // >50 m apart: distinct stops
      const gt = toks(gs.name);
      return [...rt].some(w => gt.has(w));
    });
    if (!dup) out.push(rs);
  }
  return out;
}
function drawTransit(span) {
  for (const mk of reg('transit').markers) mk.remove();
  reg('transit').markers = [];
  if (!map || !current || !vis.transit) return;
  const sp = span != null ? span : viewportSpanKm();
  // ZOOM-GATE (policy in ZOOM_MIN below): transit stops + rail/metro
  // STATIONS (railStopPts merge in here) are a z12 product — a second,
  // independent gate on top of the span fade; the rail/metro LINES in
  // drawRail are geography and stay at every zoom.
  if (!zoomOk('transit', map.getZoom())) { window.__transitRendered = 0; return; }
  const fade = stopFade(sp);
  window.__transitRendered = 0;
  const stopPtsAll = combinedStops();
  if (fade <= 0 || !stopPtsAll.length) return;
  const addPin = stop => {
    const icon = stopIcon(stop);
    const d = ICONS[icon];
    const mk = mkMarker('transit', stop.lat, stop.lon, 'pin-wrap',
      `<div class="pin" style="background:${d.bg};width:20px;height:20px">${d.svg}</div>`,
      { size: [20, 20], onClick: () => openStopCard(stop),
        preview: { cls: 'place', title: stop.name || 'Transit stop', mediaText: 'TRANSIT STOP',
          rows: [['Modes', (stop.modes || []).join(' · ').toUpperCase() || '—'],
                 ['Network', stop.networkName || stop.network || '—']],
          richRows: [['Routes', ((stop.routes || []).map(r => r.name).slice(0, 4).join(' · ') || '—')],
                     ['Area', stop.region || '—']],
          rich: previewRich('transit') } });
    mk.getElement().dataset.stopId = stop.id;
    return mk;
  };
  const addCluster = c => clusterMarker('transit', c.cluster.lat, c.cluster.lon, stopIcon(c.cluster.items[0]), c.cluster.n, 'STOPS', () => expandStopCluster(c.cluster));
  if (sp > STOP_FULL_KM) {
    for (const c of clusterCells(stopPtsAll, 0.02)) { if (c.single) addPin(c.single); else addCluster(c); }
  } else if (stopPtsAll.length > STOP_MAX_SINGLES) {
    for (const c of clusterCells(stopPtsAll, 0.007)) { if (c.single) addPin(c.single); else addCluster(c); }
  } else for (const stop of stopPtsAll) addPin(stop);
  for (const mk of reg('transit').markers) {
    const el = mk.getElement();
    el.style.opacity = String(fade);
    el.style.transition = 'opacity .35s ease';
  }
  window.__transitRendered = reg('transit').markers.length;
}

/* ---------- transit stop card: routes + next departures ---------- */
function depWhen(iso) {
  const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
  const mins = Math.round((t - Date.now()) / 60000);
  const clock = new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (mins <= 0) return clock + ' · NOW';
  if (mins < 60) return clock + ' · in ' + mins + ' min';
  return clock + ' · in ' + Math.floor(mins / 60) + 'h ' + String(mins % 60).padStart(2, '0') + 'm';
}
async function loadStopDeps(stop) {
  const box = $('stop-deps'), note = $('stop-note');
  try {
    const r = await fetch('/api/transit-stops/departures?id=' + encodeURIComponent(stop.id));
    if (!r.ok) throw new Error('departures ' + r.status);
    const j = await r.json();
    if (!stopCard || stopCard.stop.id !== stop.id) return;
    if (!j.departures || !j.departures.length) {
      box.innerHTML = '<div class="stop-nodeps">NO DEPARTURE TIMES AVAILABLE FOR THIS STOP.</div>';
    } else {
      box.innerHTML = j.departures.map(d => `
        <div class="stop-dep"><span class="stop-route">${esc(d.route)}</span><span class="stop-head">${esc(d.headsign || '')}</span><span class="stop-when">${esc(depWhen(d.at))}</span><span class="stop-kind ${d.kind === 'live' ? 'live' : ''}">${d.kind === 'live' ? 'LIVE' : 'SCHED'}</span></div>`).join('');
    }
    note.textContent = j.note || '';
  } catch (e) {
    if (!stopCard || stopCard.stop.id !== stop.id) return;
    box.innerHTML = '<div class="stop-nodeps">DEPARTURE TIMES COULD NOT BE LOADED.</div>';
    note.textContent = '';
  }
  positionStopCard();
}
function openStopCard(stop) {
  closeStopCard();
  stopCard = { stop, timer: null };
  $('stop-name').textContent = stop.name || 'Transit stop';
  $('stop-net').textContent = stop.networkName || stop.network || '';
  $('stop-sub').textContent = [(stop.modes || []).join(' · ').toUpperCase(), stop.region].filter(Boolean).join(' · ');
  $('stop-routes').innerHTML = (stop.routes || []).map(r => `<span class="stop-chip">${esc(r.name)}</span>`).join('') || '<span class="stop-chip">—</span>';
  $('stop-deps').innerHTML = '<div class="stop-nodeps">LOADING DEPARTURES…</div>';
  $('stop-note').textContent = '';
  $('stop-card').hidden = false;
  positionStopCard();
  loadStopDeps(stop);
  // Live networks move: refresh the board while the card is open.
  stopCard.timer = setInterval(() => { if (stopCard && stopCard.stop.id === stop.id) loadStopDeps(stop); }, 30000);
}
window.__openStopCard = openStopCard; // QA handle, same pattern as __boardMap
function positionStopCard() {
  if (!stopCard || !map) return;
  const card = $('stop-card'); if (!card || card.hidden) return;
  const pt = map.project([stopCard.stop.lon, stopCard.stop.lat]);
  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;
  const cw = card.offsetWidth || 308, ch = card.offsetHeight || 260;
  let x = pt.x + 20, y = pt.y - ch - 14;
  if (x + cw > W - 10) x = pt.x - cw - 20;
  if (y < 76) y = pt.y + 24;
  x = Math.max(8, Math.min(x, W - cw - 8));
  y = Math.max(76, Math.min(y, H - ch - 8));
  card.style.left = x + 'px'; card.style.top = y + 'px';
}
function closeStopCard() {
  if (stopCard && stopCard.timer) clearInterval(stopCard.timer);
  stopCard = null;
  const card = $('stop-card'); if (card) card.hidden = true;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeStopCard(); });
$('stop-card-close').onclick = () => closeStopCard();

/* ---------- map rendering ---------- */
function drawGeo(b) {
  const g = group('geo'), c = [b.center.lat, b.center.lon];
  /* MAP DOCTRINE (M1, 2026-12-31 — findings 2+3, audit A §6): the board
     radius ring is GONE — no circle polygon, no dashed line, no
     "RADIUS · N KM" label. A region is a jump-to shortcut, not a fence:
     nothing on this map is drawn or gated by the board's radius. The
     opt-in distance rings below survive because they are a scale tool
     the operator turns on deliberately (vis.rings, default OFF) — they
     are not the board's boundary and gate nothing. */
  if (vis.rings) {
    for (const r of [10, 25, 50, 100]) {
      const rr = [];
      for (let i = 0; i <= 96; i++) { const p = destPt(b.center.lat, b.center.lon, r, i * 360 / 96); rr.push([p[1], p[0]]); }
      addGeoLayer('geo', 'ci-ring-' + r, { type: 'Feature', geometry: { type: 'LineString', coordinates: rr }, properties: {} },
        { type: 'line', paint: { 'line-color': '#7FCEF0', 'line-width': 1, 'line-opacity': 0.5 } });
      const lp = destPt(b.center.lat, b.center.lon, r, 45);
      mkMarker('geo', lp[0], lp[1], 'ring-wrap', `<div class="ring-label">${r} KM</div>`, { anchor: 'top-left', zIndex: 900, interactive: false });
    }
  }
  // Labeled center — a place marker now, not the middle of a fence.
  // MAP-WORLD DECLUTTER (2027-01-02): the REGION CENTER pin is board
  // furniture, not geography — below z8 (state/continental views) it is
  // not drawn at all, so a zoomed-out map shows places, not the board's
  // own label sitting on top of them. It returns on zoom-in (zoomend
  // re-runs renderMap).
  if (map && map.getZoom() >= 8) mkMarker('geo', c[0], c[1], 'center-wrap', `<div class="center-pin"><div class="center-dot"></div><div class="center-label"><b>${esc((b.center.label || b.name).split(',')[0].toUpperCase())}</b><span>REGION CENTER</span></div></div>`,
    { anchor: 'top-left', offset: [-7, -7], zIndex: 1000, popupHtml: `<div class="pop-title">${esc(b.center.label || b.name)}</div><div class="pop-sub">Region center — the map is continuous from here; zoom anywhere and the detail loads</div>` });
  // City + water labels: VIEWPORT-scoped, like every other catalog on
  // this board (the radius × 1.12 filter is removed — audit A §6). A
  // place label paints when it is in (or just outside) what the operator
  // is looking at; tier-2 places additionally wait for a street-ward
  // zoom instead of a wide board radius.
  const vb = map ? map.getBounds() : null;
  const inView = (lat, lon) => {
    if (!vb) return true;
    const padLat = (vb.getNorth() - vb.getSouth()) * 0.25, padLon = (vb.getEast() - vb.getWest()) * 0.25;
    return lat >= vb.getSouth() - padLat && lat <= vb.getNorth() + padLat &&
           lon >= vb.getWest() - padLon && lon <= vb.getEast() + padLon;
  };
  for (const [name, lat, lon, tier] of PLACES) {
    if (!inView(lat, lon)) continue;
    if (tier === 2 && map && map.getZoom() < 8) continue;
    mkMarker('geo', lat, lon, 'geo-wrap', `<div class="geo-label${tier === 2 ? ' t2' : ''}">${name}</div>`, { anchor: 'top-left', zIndex: 900, interactive: false });
  }
  // The Atlantic label is Florida-board furniture — only place it where it is true.
  if (b.center.lon < -60 && b.center.lon > -90 && b.center.lat > 20 && b.center.lat < 35) {
    const wLon = b.center.lon + (b.radiusKm * 0.94) / (111.2 * Math.cos(b.center.lat * Math.PI / 180));
    mkMarker('geo', b.center.lat + b.radiusKm * 0.16 / 111.2, wLon, 'geo-wrap', '<div class="geo-label water"><span>ATLANTIC OCEAN</span></div>', { anchor: 'top-left', zIndex: 900, interactive: false });
  }
}

/* ---------- EMERGENCY MOVEMENT (2026-12-28) ----------
   Official evacuation routes + zones, published shelters, live closures,
   fire perimeters. One question, answered at a glance: can I still get
   out, and where do I go. Zone colors run A (evacuates first) → E in the
   board's severity ramp; official routes are emerald with a dark casing —
   unmistakable, and not a color anything else on this board uses. */
const ZONE_COLORS = { A: '#FF2E2E', B: '#FF7A29', C: '#E8B33C', D: '#7FCEF0', E: '#4FB286' };
function shelterPopup(it) {
  const p = it.props || {};
  const flag = v => v === true ? 'published: yes' : v === false ? 'published: no' : 'not published by the source';
  return `<div class="pop-title">${esc(it.title)}</div>` +
    (it.summary ? `<div class="pop-sub">${esc(it.summary)}</div>` : '') +
    `<div class="pop-meta">Capacity: ${p.capacity != null ? Number(p.capacity).toLocaleString('en-US') + ' (as published)' : 'not published'}</div>` +
    `<div class="pop-meta">Pets: ${flag(p.pets)} · Special needs: ${flag(p.specialNeeds)}</div>` +
    `<div class="pop-meta">Status: ${esc(p.status || 'listed')}</div>` +
    `<div class="pop-meta">${esc(it.source || '')}${it.distanceKm != null ? ' · ' + it.distanceKm + ' km from center' : ''}</div>` +
    (it.url ? `<a class="pop-link" href="${esc(it.url)}" target="_blank" rel="noopener">OPEN SOURCE ↗</a>` : '');
}
function drawEvac(s, z) {
  group('evac');
  const layers = s.layers || {};
  const zl = layers['evac-zones'];
  if (vis.evaczones && zl && zl.features && zl.features.length) {
    const byZone = {};
    for (const f of zl.features) { const zn = (f.properties && f.properties.zone) || '?'; (byZone[zn] = byZone[zn] || []).push(f); }
    for (const [zn, feats] of Object.entries(byZone)) {
      const col = ZONE_COLORS[zn] || '#8FA8BF';
      const fc = { type: 'FeatureCollection', features: feats };
      addGeoLayer('evac', 'evaczone-fill-' + zn, fc, { type: 'fill', paint: { 'fill-color': col, 'fill-opacity': 0.09 } });
      addGeoLayer('evac', 'evaczone-line-' + zn, fc, { type: 'line', paint: { 'line-color': col, 'line-opacity': 0.55, 'line-width': 1.1, 'line-dasharray': [2.2, 1.6] } });
    }
    for (const lb of (zl.labels || [])) mkMarker('evac', lb.lat, lb.lon, 'zone-chip-wrap',
      `<div class="zone-chip" style="border-color:${ZONE_COLORS[lb.text] || '#8FA8BF'};color:${ZONE_COLORS[lb.text] || '#8FA8BF'}">${esc(lb.text)}</div>`,
      { anchor: 'top-left', interactive: false, zIndex: 800 });
  }
  const fp = layers['fire-perims'];
  if (vis.fireperims && fp && fp.features && fp.features.length) {
    const fc = { type: 'FeatureCollection', features: fp.features };
    addGeoLayer('evac', 'fireperim-fill', fc, { type: 'fill', paint: { 'fill-color': '#E4572E', 'fill-opacity': 0.20 } });
    addGeoLayer('evac', 'fireperim-line', fc, { type: 'line', paint: { 'line-color': '#E4572E', 'line-width': 1.4, 'line-opacity': 0.9 } });
  }
  const er = layers['evac-routes'];
  if (vis.evacroutes && er && er.features && er.features.length) {
    const fc = { type: 'FeatureCollection', features: er.features };
    addGeoLayer('evac', 'evacroute-casing', fc, { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#02120C', 'line-width': 5.5, 'line-opacity': 0.8 } });
    addGeoLayer('evac', 'evacroute-line', fc, { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2EE6A8', 'line-width': 2.8, 'line-opacity': 0.95 } });
    addGeoLayer('evac', 'evacroute-label', fc, { type: 'symbol', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 10, 'symbol-placement': 'line', 'text-max-angle': 30 }, paint: { 'text-color': '#2EE6A8', 'text-halo-color': '#03090F', 'text-halo-width': 1.2 } });
  }
  if (vis.shelters) for (const it of s.localItems.filter(i => i.cls === 'shelters' && i.lat != null))
    pinMarker('evac', it.lat, it.lon, 'shelter', 22, shelterPopup(it));
  if (vis.closures) for (const it of s.localItems.filter(i => i.cls === 'road-events' && i.lat != null))
    pinMarker('evac', it.lat, it.lon, 'noentry', 20, popup(it));
}

const ROUTE_COLOR = st => st === 'INVALIDATED' ? '#FF2E2E' : st === 'AT RISK' ? '#FF7A29' : '#34E0C8';
function routeDestText(p) { const parts = String(p.name || '').split('—'); return (parts.length > 1 ? parts.slice(1).join('—') : (p.to && p.to.label) || p.name).trim(); }
function drawRoutes(s) {
  group('routes'); if (!vis.routes) return;
  for (const p of s.routePlans || []) {
    if (!p.geometry || !p.geometry.length) continue;
    const latlngs = p.geometry.map(c => [c[1], c[0]]);
    const coords = p.geometry; // GeoJSON order [lon, lat] — the snapshot already carries it
    const sel = selectedRoute === p.id, dim = selectedRoute && !sel;
    const col = p.status === 'INVALIDATED' ? '#FF2E2E' : p.kind === 'objective' ? '#E8B33C' : ROUTE_COLOR(p.status);
    const data = { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} };
    addGeoLayer('routes', 'route-casing-' + p.id, data,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#03090F', 'line-width': sel ? 8 : 6, 'line-opacity': dim ? 0.1 : 0.75 } });
    // Objective routes were Leaflet dashArray '1.5 6' + round caps = dotted.
    // MapLibre dasharray is in line-width units: [0.5, 2] at width 3 ≈ that.
    addGeoLayer('routes', 'route-line-' + p.id, data,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': col, 'line-width': sel ? 4.5 : 3, 'line-opacity': dim ? 0.14 : 0.95,
          ...(p.kind === 'objective' ? { 'line-dasharray': [0.5, 2] } : {}) } });
    let w = 1e9, so = 1e9, e = -1e9, n = -1e9;
    for (const [lo, la] of coords) { w = Math.min(w, lo); e = Math.max(e, lo); so = Math.min(so, la); n = Math.max(n, la); }
    routeBounds[p.id] = [[w, so], [e, n]];
    routeLines[p.id] = { bounds: routeBounds[p.id] };
    // Destination chip — pulled ~30px inward along the line from the ring
    // edge, so it sits ON its line inside the frame instead of under a panel
    // or astride the ring (the south chip drowned under the inbound strip).
    if (p.to && p.to.lat != null) {
      const bad = p.status === 'INVALIDATED';
      let chipAt = [p.to.lat, p.to.lon];
      try { const cPt = map.project([s.board.center.lon, s.board.center.lat]);
        const dPt = map.project([chipAt[1], chipAt[0]]);
        const dx = cPt.x - dPt.x, dy = cPt.y - dPt.y, len = Math.hypot(dx, dy) || 1;
        const ll = map.unproject([dPt.x + dx / len * 30, dPt.y + dy / len * 30]);
        chipAt = [ll.lat, ll.lng];
      } catch {}
      mkMarker('routes', chipAt[0], chipAt[1], 'route-dest-wrap',
        `<div class="route-dest" style="border-color:${col}">${bad ? '✕ ' : ''}${esc(routeDestText(p).toUpperCase())}${p.card ? `<small>${p.card.distanceKm} KM · ${p.card.durationMin} MIN${bad ? ' · ' + esc(p.statusReason || 'INVALIDATED') : ''}</small>` : ''}</div>`,
        { anchor: 'top-left', zIndex: 950, onClick: () => selectRoute(p.id, false) });
    }
    // Chokepoints ride the SELECTED line only (all 8 routes share their first
    // kilometres out of the center — marking every line stacks diamonds there).
    if (sel && p.card && p.card.chokepoints && p.card.chokepoints.length) {
      const cum = [0]; for (let i = 1; i < latlngs.length; i++) cum.push(cum[i - 1] + havKm(latlngs[i - 1], latlngs[i]));
      const total = cum[cum.length - 1] || 1, seen = new Set();
      for (const cp of p.card.chokepoints) {
        if (cp.km == null || !p.card.distanceKm) continue;
        const target = (cp.km / p.card.distanceKm) * total;
        let i = 1; while (i < cum.length - 1 && cum[i] < target) i++;
        const key = latlngs[i][0].toFixed(3) + ':' + latlngs[i][1].toFixed(3); if (seen.has(key)) continue; seen.add(key);
        mkMarker('choke', latlngs[i][0], latlngs[i][1], 'choke-wrap', '<div class="choke"></div>',
          { anchor: 'top-left', popupHtml: `<div class="pop-title">${esc(cp.title)}</div><div class="pop-sub">Chokepoint / water crossing — ${cp.km} km along ${esc(p.name)}</div>` });
      }
    }
  }
}

const CATS = [
  { cat: 'fuel', key: 'fuel', icon: 'fuel', label: 'FUEL', cluster: true },
  { cat: 'hospital', key: 'hospital', icon: 'hospital', label: '', cluster: false, labels: true },
  { cat: 'pharmacy', key: 'pharmacy', icon: 'pharmacy', label: 'PHARMACY', cluster: true },
  { cat: 'aerodrome', key: 'airfields', icon: 'plane', label: 'AIRFIELD', cluster: true, labelsZoom: 9 },
  { cat: 'bridge', key: 'bridges', icon: 'bridge', label: 'BRIDGES', cluster: true },
  { cat: 'power', key: 'power', icon: 'bolt', label: '', cluster: false },
  { cat: 'substation', key: 'substations', icon: 'pylon', label: 'SUBSTATION', cluster: true },
  { cat: 'dam', key: 'dams', icon: 'dam', label: 'DAMS', cluster: true },
  { cat: 'waterworks', key: 'waterworks', icon: 'drop', label: 'WATER', cluster: true },
  { cat: 'wastewater', key: 'wastewater', icon: 'wdrop', label: 'WASTEWATER', cluster: true },
  { cat: 'port', key: 'ports', icon: 'port', label: 'PORTS', cluster: true },
  { cat: 'firestation', key: 'firestations', icon: 'bell', label: 'FIRE', cluster: true },
  { cat: 'police', key: 'police', icon: 'shield', label: 'POLICE', cluster: true },
  { cat: 'comms', key: 'comms', icon: 'tower', label: 'COMMS', cluster: true },
];
function drawFacilities(s, z) {
  group('fac');
  const osm = s.localItems.filter(i => i.cls === 'osm-infra' && i.lat != null);
  for (const cfg of CATS) {
    if (!vis[cfg.key]) continue;
    if (sectorVis[CAT_SECTOR[cfg.cat]] === false) continue; // sector master gate
    const items = osm.filter(i => i.props && i.props.category === cfg.cat);
    // Permanent name labels are rationed: the NEAREST FEW only. Labeling every
    // facility turned the first rebuild into a wall of names — the icons and
    // the legend carry identification; labels carry orientation.
    const labelSet = cfg.labels ? new Set([...items].sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9)).slice(0, 5)) : null;
    const addPin = it => { pinMarker('fac', it.lat, it.lon, cfg.icon, 22, popup(it));
      if ((labelSet && labelSet.has(it)) || (cfg.labelsZoom && z >= cfg.labelsZoom)) { const nm = (it.props && it.props.name) || it.title;
        // Labels extend AWAY from the center — east-side labels read right,
        // west-side labels read left — so they spill into open map instead of
        // across the dense middle and the route chips.
        if (nm) { const west = it.lon <= s.board.center.lon; pinLabel('fac', it.lat, it.lon, nm, west); } } };
    if (cfg.cluster && z < 9) for (const c of clusterCells(items, 0.11)) {
      if (c.single) addPin(c.single);
      else clusterMarker('fac', c.cluster.lat, c.cluster.lon, cfg.icon, c.cluster.n, cfg.label, () => expandCluster(c.cluster));
    } else for (const it of items) addPin(it);
  }
}

/* ---------- global infrastructure catalog (/api/infra) ----------
   The standing global registries (WRI power plants, OurAirports airports,
   TeleGeography cable landings) are NOT snapshot data: fetched once per
   board, bbox-scoped to the board's circle, rendered in the same facility
   pin/cluster language as the OSM inventory. Catalog classes ride the
   existing class toggles (plants → Power plants, airports → Airfields,
   ports → Ports, landings → Cable landings) and the sector master gate.
   Span-gated like cameras: a wide board shows them once you zoom in. */
// NOTE: 'power-plant' is deliberately NOT mapped here — GPPD catalog
// plants are drawn by drawEnergy, split BY FUEL under the ENERGY group
// (the old single 'power' bucket hid the fuel, which is the fact that
// matters). The GROUND TRUTH 'power' row now counts the board-local OSM
// plant inventory only (layerCount reads this map for the catalog side).
const INFRA_CAT = { 'airport': 'aerodrome', 'port': 'port', 'cable-landing': 'cable',
  'dry-port': 'tradepoint', 'border-crossing': 'tradepoint', 'rail-terminal': 'tradepoint' };
const INFRA_ICON = { power: 'bolt', aerodrome: 'plane', port: 'port', cable: 'cable', tradepoint: 'hub' };
const INFRA_LABEL = { power: 'POWER PLANT', aerodrome: 'AIRPORT', port: 'PORTS', cable: 'CABLES', tradepoint: 'TRADE POINTS' };
const INFRA_SPAN_KM = 320;
let infraItems = [];
let infraBoardKey = '';
async function fetchInfra(b) {
  const bb = fetchBoundsForBoard(b);
  const bbox = [bb[0][0], bb[0][1], bb[1][0], bb[1][1]].join(',');
  try {
    const all = [];
    for (let off = 0; off < 8000; off += 2000) {
      const r = await fetch(`/api/infra?bbox=${bbox}&limit=2000&offset=${off}`);
      if (!r.ok) throw new Error('infra ' + r.status);
      const j = await r.json();
      all.push(...(j.items || []));
      if (all.length >= (j.matched || 0) || !(j.items || []).length) break;
    }
    infraItems = all.filter(r => r.lat != null && r.lon != null);
  } catch (e) { infraItems = []; }
  if (current) { renderMap(); renderLayerControl(); }
}
function infraPopup(rec) {
  return popup({ title: rec.name, summary: [rec.detail, rec.operator ? 'Operator: ' + rec.operator : null, rec.country,
      rec.liveTraffic ? 'Live: ' + rec.liveTraffic.vesselsWithin30km + ' vessels within 30 km (' + rec.liveTraffic.coverage + ')' : null].filter(Boolean).join(' · '),
    source: rec.source + ' · GLOBAL CATALOG', url: rec.url || null,
    props: { sector: rec.sector, classLabel: rec.classLabel } });
}
function drawInfra(s, z) {
  group('infra');
  if (!infraItems.length || (viewportSpanKm() > INFRA_SPAN_KM && !Object.values(CAT_KEY).some(k => manualVis.has(k)))) return;
  const byCat = {};
  for (const rec of infraItems) { const cat = INFRA_CAT[rec.cls]; if (!cat) continue;
    if (!vis[CAT_KEY[cat]]) continue;
    if (sectorVis[rec.sector] === false) continue;
    (byCat[cat] = byCat[cat] || []).push(rec); }
  for (const [cat, recs] of Object.entries(byCat)) {
    const icon = INFRA_ICON[cat];
    const addPin = rec => { const mk = pinMarker('infra', rec.lat, rec.lon, icon, rec.topPort ? 26 : 22, infraPopup(rec));
      // Top-30 global container ports carry a gold ring — the ranked accent.
      if (rec.topPort && mk.getElement) { const pin = mk.getElement().querySelector('.pin'); if (pin) pin.classList.add('topport'); }
      return mk; };
    if (z < 9) for (const c of clusterCells(recs, 0.11)) {
      if (c.single) addPin(c.single);
      else clusterMarker('infra', c.cluster.lat, c.cluster.lon, icon, c.cluster.n, INFRA_LABEL[cat], () => expandCluster(c.cluster));
    } else for (const rec of recs) addPin(rec);
  }
}

/* ---------- GLOBAL SITES — ancient / military / scientific (2026-12-28) ----------
   Three standing catalogs from feeds/sites.js (Wikidata SPARQL + OSM +
   OurAirports), fetched per board bbox like the infra catalog and drawn
   in the same pin/cluster language. Span-gated like infra: these are
   zoomed-in layers. Status shown is only ever a source-stated status —
   decommissioned military sites get their own toggle and a grey pin. */
const SITES_SPAN_KM = 320;
const ANCIENT_CLS_LABEL = { 'stone-circle': 'Stone circle', pyramid: 'Pyramid', geoglyph: 'Geoglyph', temple: 'Temple', mound: 'Mound / earthwork', 'dolmen-menhir': 'Dolmen / menhir', 'passage-tomb': 'Passage tomb', underwater: 'Underwater structure', other: 'Archaeological site' };
const ARCH_CLS_LABEL = { 'rock-art': 'Rock art / cave art', 'pyramid-deep': 'Pyramid', observatory: 'Ancient observatory', 'underwater-ancient': 'Sunken ancient site', battlefield: 'Historic battlefield', 'ghost-town': 'Ghost town / abandoned settlement', 'ancient-road': 'Ancient road / route', necropolis: 'Necropolis / burial landscape', 'wonder-oldest': 'Wonder / oldest structure (reference)', 'fortress-castle': 'Fortress / castle (heritage tier)' };
const ARCH_VIS = { 'rock-art': 'arch_rockart', 'pyramid-deep': 'arch_pyramids', observatory: 'arch_observatory', 'underwater-ancient': 'arch_underwater', battlefield: 'arch_battlefields', 'ghost-town': 'arch_ghosttowns', 'ancient-road': 'arch_roads', necropolis: 'arch_necropolis', 'wonder-oldest': 'arch_wonders', 'fortress-castle': 'arch_fortresses' };
const MIL_TYPE_LABEL = { 'air-base': 'Air base', 'naval-base': 'Naval base', 'army-post': 'Army post', 'range-training': 'Range / training area', 'radar-comms': 'Radar / comms', other: 'Military installation' };
const SCIENCE_CLS_LABEL = { accelerator: 'Accelerator / collider', fusion: 'Fusion / plasma', 'light-source': 'Light source', 'neutron-source': 'Neutron source', telescope: 'Observatory / telescope', detector: 'Detector / underground lab', lab: 'High-containment laboratory', 'research-station': 'Research station', spaceport: 'Spaceport', other: 'Scientific structure' };
const BUNKER_CLS_LABEL = { bunker: 'Bunker', silo: 'Missile silo', launch: 'Launch complex / missile site', underground: 'Underground facility', 'doomsday-commercial': 'Doomsday — commercial', other: 'Bunker / underground site' };
const DOOM_TYPE_LABEL = { 'converted-silo': 'Converted silo', 'purpose-built': 'Purpose-built', 'former-government': 'Former government' };
const UNI_TYPE_LABEL = { university: 'University', college: 'College', 'institute-of-technology': 'Institute of technology', 'liberal-arts-college': 'Liberal arts college', other: 'Higher education institution' };
let sitesData = { ancient: [], military: [], science: [], bunkers: [], universities: [], wrecks: [], unesco: [], archaeology: [] };
let sitesBoardKey = '';
async function fetchSitesCatalog(ep, bbox, arrKey) {
  const key = arrKey || 'sites';
  const all = [];
  for (let off = 0; off < 60000; off += 5000) {
    const r = await fetch(`/api/${ep}?bbox=${bbox}&limit=5000&offset=${off}`);
    if (!r.ok) throw new Error(ep + ' ' + r.status);
    const j = await r.json();
    all.push(...(j[key] || []));
    if (all.length >= (j.matched || 0) || !(j[key] || []).length) break;
  }
  return all.filter(r => r.lat != null && r.lon != null);
}
async function fetchSites(b) {
  const bb = fetchBoundsForBoard(b);
  const bbox = [bb[0][0], bb[0][1], bb[1][0], bb[1][1]].join(',');
  try {
    sitesData = {
      ancient: await fetchSitesCatalog('ancient', bbox),
      military: await fetchSitesCatalog('military', bbox),
      science: await fetchSitesCatalog('science', bbox),
      bunkers: await fetchSitesCatalog('bunkers', bbox),
      universities: await fetchSitesCatalog('universities', bbox, 'records'),
      wrecks: await fetchSitesCatalog('wrecks', bbox),
      unesco: await fetchSitesCatalog('unesco', bbox),
      archaeology: await fetchSitesCatalog('archaeology', bbox),
    };
  } catch (e) { sitesData = { ancient: [], military: [], science: [], bunkers: [], universities: [], wrecks: [], unesco: [], archaeology: [] }; }
  if (current) { renderMap(); renderLayerControl(); }
}
function sitePopup(rec, kind) {
  const rows = [];
  if (kind === 'ancient') {
    rows.push(ANCIENT_CLS_LABEL[rec.cls] || rec.cls);
    if (rec.culture) rows.push(rec.culture);
    if (rec.country) rows.push(rec.country);
  } else if (kind === 'military') {
    rows.push(MIL_TYPE_LABEL[rec.type] || rec.type);
    rows.push('Status: ' + rec.status + (rec.statusSrc ? ' (' + rec.statusSrc + ')' : ''));
    if (rec.operator) rows.push('Operator: ' + rec.operator);
    if (rec.country) rows.push(rec.country);
  } else if (kind === 'bunkers') {
    if (rec.cls === 'doomsday-commercial') {
      rows.push('Doomsday — commercial');
      if (rec.facilityType) rows.push(DOOM_TYPE_LABEL[rec.facilityType] || rec.facilityType);
      rows.push('Status: ' + rec.status + (rec.statusSrc ? ' (' + rec.statusSrc + ')' : ''));
      if (rec.operator) rows.push('Operator: ' + rec.operator);
      if (rec.place) rows.push(rec.place);
      if (rec.country) rows.push(rec.country);
      return `<div class="pop-title">${esc(rec.name)}</div>` +
        `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
        (rec.desc ? `<div class="pop-sub">${esc(rec.desc)}</div>` : '') +
        (rec.precisionNote ? `<div class="pop-sub">Location precision: ${esc(rec.precision || '')} — ${esc(rec.precisionNote)}</div>` : '') +
        (rec.sourceUrl ? `<div class="pop-sub"><a href="${esc(rec.sourceUrl)}" target="_blank" rel="noopener">Source ↗</a></div>` : '') +
        `<div class="pop-meta">${esc(rec.src || '')} · DOOMSDAY — COMMERCIAL CATALOG</div>`;
    }
    rows.push(BUNKER_CLS_LABEL[rec.cls] || rec.cls);
    rows.push('Status: ' + rec.status + (rec.statusSrc ? ' (' + rec.statusSrc + ')' : ''));
    if (rec.alsoMilitary) rows.push('Also a military installation (' + rec.alsoMilitary + ')');
    if (rec.operator) rows.push('Operator: ' + rec.operator);
    if (rec.country) rows.push(rec.country);
  } else if (kind === 'wrecks') {
    rows.push('Shipwreck' + (rec.type && rec.type !== 'vessel' ? ' — ' + rec.type : ''));
    if (rec.sunkYear) rows.push('Sunk ' + rec.sunkYear);
    if (rec.cause) rows.push('Cause: ' + rec.cause + ' (as published)');
    if (rec.depthM != null) rows.push('Depth ' + rec.depthM + ' m');
    if (rec.waters || rec.country) rows.push(rec.waters || rec.country);
    return `<div class="pop-title">${esc(rec.name)}</div>` +
      `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
      (rec.desc ? `<div class="pop-sub">${esc(rec.desc)}</div>` : '') +
      (rec.approx ? `<div class="pop-sub">Position as published (approximate)</div>` : '') +
      `<div class="pop-meta">${esc(rec.src || '')} · SHIPWRECKS CATALOG</div>`;
  } else if (kind === 'unesco') {
    rows.push(rec.kind === 'mixed' ? 'UNESCO World Heritage — mixed (cultural + natural)' : 'UNESCO World Heritage — cultural');
    if (rec.country) rows.push(rec.country);
    if (rec.year) rows.push('Inscribed ' + rec.year);
    if (rec.criteria) rows.push('Criteria ' + rec.criteria);
    if (rec.danger) rows.push('ON THE LIST OF WORLD HERITAGE IN DANGER (UNESCO)');
    return `<div class="pop-title">${esc(rec.name)}</div>` +
      `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
      (rec.desc ? `<div class="pop-sub">${esc(rec.desc)}</div>` : '') +
      `<div class="pop-meta">${esc(rec.src || '')} · UNESCO CULTURAL CATALOG</div>`;
  } else if (kind === 'archaeology') {
    rows.push(ARCH_CLS_LABEL[rec.cls] || rec.cls);
    if (rec.tier === 'reference') rows.push('Reference tier — labeled set');
    if (rec.cls === 'underwater-ancient') rows.push('Location as published');
    if (rec.cls === 'fortress-castle' && rec.heritage) rows.push('Heritage-registered');
    if (rec.status) rows.push('Status: ' + rec.status + (rec.statusSrc ? ' (' + rec.statusSrc + ')' : ''));
    if (rec.culture) rows.push(rec.culture);
    if (rec.country) rows.push(rec.country);
    return `<div class="pop-title">${esc(rec.name)}</div>` +
      `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
      (rec.desc ? `<div class="pop-sub">${esc(rec.desc)}</div>` : '') +
      `<div class="pop-meta">${esc(rec.src || '')} · ARCHAEOLOGY CATALOG</div>`;
  } else if (kind === 'universities') {
    rows.push(UNI_TYPE_LABEL[rec.type] || rec.type);
    if (rec.city || rec.country) rows.push([rec.city, rec.country].filter(Boolean).join(', '));
    if (rec.founded) rows.push('Founded ' + rec.founded);
    if (rec.students) rows.push(rec.students.toLocaleString() + ' students');
    if (rec.rank) rows.push('Ranked #' + rec.rank.rank + ' (' + rec.rank.band + ') — ' + rec.rank.list + ' ' + rec.rank.year);
    return `<div class="pop-title">${esc(rec.name)}</div>` +
      `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
      (rec.website ? `<div class="pop-sub">${esc(rec.website)}</div>` : '') +
      `<div class="pop-meta">${esc(rec.src || '')} · UNIVERSITIES CATALOG</div>`;
  } else {
    rows.push(SCIENCE_CLS_LABEL[rec.cls] || rec.cls);
    rows.push('Status: ' + rec.status + (rec.statusSrc ? ' (' + rec.statusSrc + ')' : ''));
    if (rec.operator) rows.push('Operator: ' + rec.operator);
    if (rec.cls === 'lab' && rec.bsl) rows.push(rec.bsl + (rec.bslAlt ? ' · also stated ' + rec.bslAlt : '') + (rec.bslSrc ? ' — ' + rec.bslSrc : ''));
    if (rec.cls === 'lab' && rec.opType) rows.push('Operator type: ' + rec.opType);
    if (rec.cls === 'lab' && rec.city) rows.push(rec.city);
    if (rec.country) rows.push(rec.country);
  }
  return `<div class="pop-title">${esc(rec.name)}</div>` +
    `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
    (rec.desc ? `<div class="pop-sub">${esc(rec.desc)}</div>` : '') +
    `<div class="pop-meta">${esc(rec.src || '')} · GLOBAL SITES CATALOG</div>`;
}
function sitePin(rec, kind, closed) {
  // Ranked universities get the gold accent (same treatment as top ports /
  // World Heritage): gold pin, dark glyph. Ranking is an accent, not a gate.
  const icon = kind === 'ancient' ? 'stone' : kind === 'archaeology' ? 'stone' : kind === 'military' ? 'milbase' : kind === 'bunkers' ? 'bunker'
    : kind === 'wrecks' ? 'wreck'
    : kind === 'unesco' ? (rec.danger ? 'whsDanger' : 'whsC')
    : kind === 'universities' ? (rec.rank ? 'mortarGold' : 'mortar')
    : kind === 'science' && rec.cls === 'lab' ? 'biohazard' : 'atom';
  const d = ICONS[icon];
  const bg = closed ? '#6E6E6E' : d.bg;
  return mkMarker('sites', rec.lat, rec.lon, 'pin-wrap',
    `<div class="pin" style="background:${bg};width:22px;height:22px">${d.svg}</div>`,
    { size: [22, 22], popupHtml: sitePopup(rec, kind) });
}
function drawSites(s, z) {
  group('sites');
  if (viewportSpanKm() > SITES_SPAN_KM && !['ancient', 'military', 'milclosed', 'science', 'bunkers', 'bunkersgone', 'doomsday', 'universities', 'wrecks', 'unesco'].some(k => manualVis.has(k))) return;
  const sets = [];
  if (vis.ancient) sets.push(['ancient', sitesData.ancient, false]);
  if (vis.military) sets.push(['military', sitesData.military.filter(r => r.status !== 'decommissioned'), false]);
  if (vis.milclosed) sets.push(['military', sitesData.military.filter(r => r.status === 'decommissioned'), true]);
  if (vis.science) sets.push(['science', sitesData.science, false]);
  if (vis.bunkers) sets.push(['bunkers', sitesData.bunkers.filter(r => r.cls !== 'doomsday-commercial' && r.status !== 'decommissioned' && r.status !== 'abandoned'), false]);
  if (vis.bunkersgone) sets.push(['bunkers', sitesData.bunkers.filter(r => r.cls !== 'doomsday-commercial' && (r.status === 'decommissioned' || r.status === 'abandoned')), true]);
  if (vis.doomsday) sets.push(['bunkers', sitesData.bunkers.filter(r => r.cls === 'doomsday-commercial'), false, 'DOOMSDAY — COMMERCIAL']);
  if (vis.universities) sets.push(['universities', zoomTierFilter(sitesData.universities, 'universities', z), false]);
  if (vis.wrecks) sets.push(['wrecks', sitesData.wrecks, false]);
  if (vis.unesco) sets.push(['unesco', sitesData.unesco, false]);
  for (const [cls, visKey] of Object.entries(ARCH_VIS)) if (vis[visKey]) {
    // arch_roads is mixed: its point markers floor at z12, its LINE
    // geometry (drawn below under the same toggle) is geography and stays.
    if (cls === 'ancient-road' && !zoomOk('arch_roads', z)) continue;
    sets.push(['archaeology', sitesData.archaeology.filter(r => r.cls === cls), false]);
  }
  for (const [kind, recs, closed, labelOverride] of sets) {
    if (!recs.length) continue;
    const icon = kind === 'ancient' ? 'stone' : kind === 'archaeology' ? 'stone' : kind === 'military' ? 'milbase' : kind === 'bunkers' ? 'bunker' : kind === 'universities' ? 'mortar' : kind === 'wrecks' ? 'wreck' : kind === 'unesco' ? 'whsC' : 'atom';
    const label = labelOverride || (kind === 'ancient' ? 'ANCIENT SITES' : kind === 'archaeology' ? (ARCH_CLS_LABEL[recs[0].cls] || 'ARCHAEOLOGY').toUpperCase() : kind === 'science' ? 'SCIENCE' : kind === 'universities' ? 'UNIVERSITIES' : kind === 'wrecks' ? 'SHIPWRECKS' : kind === 'unesco' ? 'UNESCO CULTURAL' : kind === 'bunkers' ? (closed ? 'ABANDONED / DECOMMISSIONED' : 'BUNKERS & MISSILE SITES') : closed ? 'DECOMMISSIONED' : 'MILITARY');
    if (z < 9) for (const c of clusterCells(recs, 0.11)) {
      if (c.single) { sitePin(c.single, kind, closed); if (c.single.label && z >= 7) pinLabel('sites', c.single.lat, c.single.lon, c.single.name); }
      else clusterMarker('sites', c.cluster.lat, c.cluster.lon, icon, c.cluster.n, label, () => expandCluster(c.cluster));
    } else for (const rec of recs) { sitePin(rec, kind, closed); if (rec.label) pinLabel('sites', rec.lat, rec.lon, rec.name); }
  }
  // Ancient-road LINE geometry (OSM-published segments) under the pins.
  if (vis.arch_roads) {
    const roads = sitesData.archaeology.filter(r => r.cls === 'ancient-road' && Array.isArray(r.line) && r.line.length > 1);
    if (roads.length) {
      const feats = roads.map(r => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.line.map(p => [p[1], p[0]]) }, properties: {} }));
      addGeoLayer('sites', 'arch-road-lines', { type: 'FeatureCollection', features: feats },
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#C89B5A', 'line-width': 2, 'line-opacity': 0.8, 'line-dasharray': [2, 1.2] } });
    }
  }
}

/* ---------- LANDMARKS PACK — natural / engineering / cultural / practical /
   curiosities (2026-12-28) ----------
   Standing catalog from feeds/landmarks.js (Wikidata API harvest + OSM
   diplomatic supplement + seed reference tier), fetched per board bbox
   like the sites catalogs and drawn in the same pin/cluster language.
   Famous tier (seed + high-sitelink) gets the gold-ring pin and a name
   label; famous is an accent, never a filter. Span gate is wide
   (900 km): landmarks are sparse and regional by nature. */
const LM_SPAN_KM = 900;
const LM_CLS = {
  crater:    { label: 'Impact crater', icon: 'crater' },
  waterfall: { label: 'Waterfall', icon: 'falls' },
  cave:      { label: 'Cave', icon: 'cavearch' },
  volcano:   { label: 'Volcano — landmark', icon: 'volcano' },
  summit:    { label: 'Summit / peak', icon: 'peak' },
  canyon:    { label: 'Canyon / gorge', icon: 'canyon' },
  sinkhole:  { label: 'Cenote / sinkhole', icon: 'drop' },
  geyser:    { label: 'Geyser / hot spring', icon: 'spring' },
  glacier:   { label: 'Glacier', icon: 'glacier' },
  dam:       { label: 'Dam', icon: 'dam' },
  bridge:    { label: 'Bridge', icon: 'bridge' },
  tunnel:    { label: 'Tunnel', icon: 'tunnel' },
  lock:      { label: 'Canal lock / great canal', icon: 'lockgate' },
  structure: { label: 'Tall structure', icon: 'spire' },
  mine:      { label: 'Mine', icon: 'pick' },
  lighthouse: { label: 'Lighthouse', icon: 'light' },
  monument:  { label: 'Monument / memorial', icon: 'column' },
  sacred:    { label: 'Pilgrimage / sacred site', icon: 'temple' },
  cemetery:  { label: 'Cemetery', icon: 'grave' },
  wonders:   { label: 'Wonder — reference list', icon: 'whs' },
  embassy:   { label: 'Embassy / consulate', icon: 'flag' },
  crossing:  { label: 'Border crossing', icon: 'border' },
  curiosity: { label: 'Geographic curiosity / extreme', icon: 'signpost' },
};
let lmData = { records: [] };
let lmBoardKey = '';
function lmCount(cls) { return lmData.records.filter(r => r.cls === cls).length; }
async function fetchLandmarks(b) {
  const bb = fetchBoundsForBoard(b);
  const bbox = [bb[0][0], bb[0][1], bb[1][0], bb[1][1]].join(',');
  try {
    const all = [];
    for (let off = 0; off < 60000; off += 5000) {
      const r = await fetch(`/api/landmarks?bbox=${bbox}&limit=5000&offset=${off}`);
      if (!r.ok) throw new Error('landmarks ' + r.status);
      const j = await r.json();
      all.push(...(j.records || []));
      if (all.length >= (j.matched || 0) || !(j.records || []).length) break;
    }
    lmData = { records: all.filter(r => r.lat != null && r.lon != null) };
  } catch (e) { lmData = { records: [] }; }
  if (current) { renderMap(); renderLayerControl(); }
}
function lmPopup(rec) {
  const def = LM_CLS[rec.cls] || { label: rec.cls };
  const rows = [def.label + (rec.famous ? ' · FAMOUS TIER' : '')];
  if (rec.country) rows.push(rec.country);
  if (rec.measure) rows.push(rec.measure.label + ' ' + rec.measure.text);
  return `<div class="pop-title">${esc(rec.name)}</div>` +
    `<div class="pop-sub">${esc(rows.join(' · '))}</div>` +
    (rec.note ? `<div class="pop-sub">${esc(rec.note)}</div>` : '') +
    (rec.asOf ? `<div class="pop-sub">${esc(rec.asOf)}</div>` : '') +
    `<div class="pop-meta">${esc(rec.srcLabel || rec.src || '')} · LANDMARKS CATALOG</div>`;
}
function lmPin(rec) {
  const def = LM_CLS[rec.cls] || { icon: 'generic' };
  const d = ICONS[def.icon] || ICONS.generic;
  const bg = rec.famous ? '#E8B33C' : d.bg;
  return mkMarker('landmarks', rec.lat, rec.lon, 'pin-wrap',
    `<div class="pin" style="background:${bg};width:22px;height:22px">${d.svg}</div>`,
    { size: [22, 22], popupHtml: lmPopup(rec),
      preview: { cls: 'place', title: rec.name || 'Landmark', mediaText: 'LANDMARK',
        rows: [['Category', (LM_CLS[rec.cls] && LM_CLS[rec.cls].label) || rec.cls || '—'],
               ['Descriptor', (rec.note || rec.country || (rec.famous ? 'Famous landmark' : 'Catalog landmark')).slice(0, 56)]],
        richRows: [['Tier', rec.famous ? 'FAMOUS' : 'Catalog']],
        rich: previewRich('landmarks') } });
}
function drawLandmarks(s, z) {
  group('landmarks');
  if (viewportSpanKm() > LM_SPAN_KM) return;
  const byCls = {};
  for (const r of lmData.records) { if (vis['lm_' + r.cls]) (byCls[r.cls] = byCls[r.cls] || []).push(r); }
  // ZOOM-GATE tier rule (ZOOM_TIER below): full catalog at z12; the FAMOUS
  // tier alone from z10.5 — the globe's top-tier-earlier rule, mirrored.
  for (const cls of Object.keys(byCls)) { byCls[cls] = zoomTierFilter(byCls[cls], 'landmarks', z); if (!byCls[cls].length) delete byCls[cls]; }
  for (const [cls, recs] of Object.entries(byCls)) {
    if (!recs.length) continue;
    const def = LM_CLS[cls] || { label: cls.toUpperCase(), icon: 'generic' };
    if (z < 9) for (const c of clusterCells(recs, 0.11)) {
      if (c.single) { lmPin(c.single); if (c.single.label && z >= 7) pinLabel('landmarks', c.single.lat, c.single.lon, c.single.name); }
      else clusterMarker('landmarks', c.cluster.lat, c.cluster.lon, def.icon, c.cluster.n, def.label.toUpperCase(), () => expandCluster(c.cluster));
    } else for (const rec of recs) { lmPin(rec); if (rec.label) pinLabel('landmarks', rec.lat, rec.lon, rec.name); }
  }
}

/* ---------- HUMANITARIAN — refugee / IDP camps (2026-12-28) ----------
   Standing catalog from feeds/humanitarian.js (published HDX camp/site
   lists), fetched per board bbox like the sites catalogs and drawn in
   the same pin/cluster language. A camp population is only ever shown
   WITH its source date — the date is part of the fact. Span gate is
   wider than sites (700 km): camps are regional clusters, and a
   displacement board is read at regional zoom. */
const HUM_SPAN_KM = 700;
let humData = { camps: [] };
let humBoardKey = '';
async function fetchHumanitarian(b) {
  const bb = fetchBoundsForBoard(b);
  const bbox = [bb[0][0], bb[0][1], bb[1][0], bb[1][1]].join(',');
  try {
    const all = [];
    for (let off = 0; off < 20000; off += 5000) {
      const r = await fetch(`/api/humanitarian?bbox=${bbox}&limit=5000&offset=${off}`);
      if (!r.ok) throw new Error('humanitarian ' + r.status);
      const j = await r.json();
      all.push(...(j.camps || []));
      if (all.length >= (j.matched || 0) || !(j.camps || []).length) break;
    }
    humData = { camps: all.filter(r => r.lat != null && r.lon != null) };
  } catch (e) { humData = { camps: [] }; }
  if (current) { renderMap(); renderLayerControl(); }
}
function fmtPop(n) { return n == null ? null : Number(n).toLocaleString('en-US'); }
function humPopup(rec) {
  const rows = [];
  rows.push('Refugee / IDP camp');
  if (rec.region) rows.push(rec.region);
  if (rec.country) rows.push(rec.country);
  let html = `<div class="pop-title">${esc(rec.name)}</div>` +
    `<div class="pop-sub">${esc(rows.join(' · '))}</div>`;
  if (rec.population != null && rec.popDate) {
    html += `<div class="pop-sub">Population: ${fmtPop(rec.population)} — as of ${esc(rec.popDate)}${rec.popDateBasis ? ' (' + esc(rec.popDateBasis) + ')' : ''}</div>`;
  } else {
    html += `<div class="pop-sub">Population: not published in the source list</div>`;
  }
  if (rec.org) html += `<div class="pop-sub">Listed by: ${esc(rec.org)}</div>`;
  if (rec.status) html += `<div class="pop-sub">Status (source-stated): ${esc(rec.status)}</div>`;
  for (const st of (rec.stories || [])) {
    html += `<div class="pop-sub">Thread: ${esc(st.title)}</div>`;
  }
  html += `<div class="pop-meta">${esc(rec.datasetTitle || rec.dataset || 'HDX')} · HUMANITARIAN CATALOG</div>`;
  return html;
}
function drawHumanitarian(s, z) {
  group('humanitarian');
  if (!vis.camps) return;
  if (viewportSpanKm() > HUM_SPAN_KM) return;
  const recs = humData.camps;
  if (!recs.length) return;
  if (z < 9) for (const c of clusterCells(recs, 0.11)) {
    if (c.single) { c.single._mk = mkMarker('humanitarian', c.single.lat, c.single.lon, 'pin-wrap',
      `<div class="pin" style="background:${ICONS.camp.bg};width:22px;height:22px">${ICONS.camp.svg}</div>`,
      { size: [22, 22], popupHtml: humPopup(c.single) });
      if (c.single.population != null && z >= 7) pinLabel('humanitarian', c.single.lat, c.single.lon, c.single.name); }
    else clusterMarker('humanitarian', c.cluster.lat, c.cluster.lon, 'camp', c.cluster.n, 'CAMPS', () => expandCluster(c.cluster));
  } else for (const rec of recs) {
    rec._mk = mkMarker('humanitarian', rec.lat, rec.lon, 'pin-wrap',
      `<div class="pin" style="background:${ICONS.camp.bg};width:22px;height:22px">${ICONS.camp.svg}</div>`,
      { size: [22, 22], popupHtml: humPopup(rec) });
    if (rec.population != null) pinLabel('humanitarian', rec.lat, rec.lon, rec.name);
  }
}

window.__humCamps = () => humData.camps.length; // QA handle, same pattern as __boardMap
window.__openCampCard = async nameSub => { // QA handle: fly to a camp and open its card
  const target = (nameSub ? humData.camps.find(c => c.name.toLowerCase().includes(String(nameSub).toLowerCase())) : null)
    || [...humData.camps].sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  if (!target || !map) return null;
  ciFlyTo({ center: [target.lon, target.lat], zoom: 11 });
  await new Promise(r => setTimeout(r, 2600));
  renderMap();
  const mk = (reg('humanitarian').markers || []).find(m => { const ll = m.getLngLat(); return Math.abs(ll.lat - target.lat) < 1e-4 && Math.abs(ll.lng - target.lon) < 1e-4 && m.getPopup(); });
  if (mk && !mk.getPopup().isOpen()) mk.togglePopup();
  return target.name;
};

/* ---------- ENERGY — generation by fuel, turbines, the grid, links ----------
   Four products, one group (grids lane, 2026-12-28):
   · PLANTS BY FUEL — the GPPD catalog (infraItems) split by each plant's
     own fuel, one toggle per fuel, pins stepped by capacity class. This
     replaces the old single 'power' catalog bucket (drawInfra no longer
     maps power-plant records): the fuel IS the fact that matters.
   · TURBINES & SOLAR SITES — boardfeeds osm-energy items (the distributed
     fleet), span-gated like trail POI: close-in data, clustered in the
     badge language, never thinned.
   · THE GRID — boardfeeds osm-grid line layer: transmission lines by
     voltage class, amber, thin, subordinate (drawn before routes/rail so
     movement stays on top). Backbone ≥220 kV bright, regional dimmer.
   · INTERCONNECTORS — the named cross-border links (reference set,
     /api/energy/interconnectors): teal lines between their published
     landing points, capacity on the card. */
let energyLinksAll = [];
let energyLinksBoard = [];
let energyLinkCount = 0;
let trunkPipesAll = [];
let trunkPipesBoard = [];
let trunkPipeCount = 0;
let energyBoardKey = '';
const gridById = {}, linkById = {}, pipeById = {}, trunkById = {};
const SUBSTANCE_COLOR = { oil: '#C9CFDA', gas: '#E8A33D', products: '#B48CE8', water: '#3E7FC4', other: '#8A94A3', unknown: '#6E7A88' };
async function fetchEnergy(b) {
  try {
    const r = await fetch('/api/energy/interconnectors');
    if (!r.ok) throw new Error('energy ' + r.status);
    const j = await r.json();
    energyLinksAll = j.links || [];
  } catch (e) { energyLinksAll = []; }
  try {
    const r = await fetch('/api/energy/pipelines');
    if (r.ok) { const j = await r.json(); trunkPipesAll = j.links || []; }
  } catch (e) { trunkPipesAll = []; }
  /* MAP DOCTRINE (M1, 2026-12-31 — audit A §6): the radius × 1.3 filter
     that used to decide which energy links exist on a board is REMOVED.
     The named-link set is global reference data; the lines are geography
     and paint wherever the operator is looking (the renderer's viewport
     culling bounds the cost). A region jump no longer deletes the grid
     outside its old fence. */
  const near = () => true;
  energyLinksBoard = energyLinksAll.filter(near);
  for (const l of energyLinksBoard) linkById[l.id] = l;
  energyLinkCount = energyLinksBoard.length;
  trunkPipesBoard = trunkPipesAll.filter(near);
  for (const l of trunkPipesBoard) trunkById[l.id] = l;
  trunkPipeCount = trunkPipesBoard.length;
  if (current) { renderMap(); renderLayerControl(); }
}
function trunkPopup(l) {
  const cap = l.capacity ? l.capacity.value.toLocaleString('en-US') + ' ' + l.capacity.unit : null;
  return `<div class="pop-title">${esc(l.name)}</div>` +
    `<div class="pop-sub">${esc(l.from.label)}, ${esc(l.from.country)} → ${esc(l.to.label)}, ${esc(l.to.country)}</div>` +
    `<div class="pop-sub">${cap ? cap + ' · ' : ''}${esc(l.kind || '')} trunk · ${esc(l.status || '')}${l.note ? ' · ' + esc(l.note) : ''}</div>` +
    `<div class="pop-meta">Named trunk pipeline — reference data (${esc(l.src || 'published figures')}); endpoints at published terminal granularity</div>`;
}
function pipePopup(p) {
  const bits = ['Pipeline — ' + p.substance, p.operator || null,
    p.diameter ? 'diameter ' + p.diameter : null,
    p.inBoardKm ? p.inBoardKm + ' km within this board' : null].filter(Boolean).join(' · ');
  return popup({ title: p.name || ('Pipeline — ' + p.substance), summary: bits,
    source: 'OpenStreetMap (Overpass) — diameter only where OSM tags it; unmapped regions read as unmapped, not pipeless' });
}
function energyPlantPopup(rec) {
  const m = FUEL_META[rec.fuel || 'other'] || FUEL_META.other;
  return popup({ title: rec.name,
    summary: [(rec.fuelLabel || m.label) + ' generation', rec.capacityMw != null ? rec.capacityMw + ' MW' : null,
      rec.operator ? 'Operator: ' + rec.operator : null, rec.country].filter(Boolean).join(' · '),
    source: 'WRI Global Power Plant Database · GLOBAL CATALOG', url: rec.url || null,
    props: { sector: 'energy', classLabel: 'Power plant — ' + m.label } });
}
function linkPopup(l) {
  return `<div class="pop-title">${esc(l.name)}</div>` +
    `<div class="pop-sub">${esc(l.from.label)}, ${esc(l.from.country)} → ${esc(l.to.label)}, ${esc(l.to.country)}</div>` +
    `<div class="pop-sub">${l.capacityMw != null ? l.capacityMw + ' MW · ' : ''}${esc(l.kind || '')} · ${esc(l.status || '')}${l.note ? ' · ' + esc(l.note) : ''}</div>` +
    `<div class="pop-meta">Named interconnector — reference data (${esc(l.src || 'published figures')}); landing points at published town granularity</div>`;
}
function gridPopup(p) {
  const bits = [p.vclass === 'backbone' ? 'Transmission — backbone' : 'Transmission — regional',
    p.voltageKv ? p.voltageKv + ' kV' : null, p.operator || null,
    p.inBoardKm ? p.inBoardKm + ' km within this board' : null].filter(Boolean).join(' · ');
  return popup({ title: p.name || (p.vclass === 'backbone' ? 'Backbone line ≥220 kV' : 'Regional line 100–219 kV'),
    summary: bits, source: 'OpenStreetMap (Overpass) — voltage-tagged lines only; untagged grid not shown' });
}
function drawEnergy(s, z) {
  group('energy');
  const stats = { plants: 0, turbines: 0, gridPaths: 0, gridKm: null, links: energyLinksBoard.length };
  // --- plants by fuel (global catalog, span-gated like drawInfra) ---
  if (viewportSpanKm() <= INFRA_SPAN_KM || Object.keys(FUEL_META).some(k => manualVis.has('gen_' + k))) {
    for (const key of Object.keys(FUEL_META)) {
      if (!vis['gen_' + key]) continue;
      const recs = infraItems.filter(r => r.cls === 'power-plant' && (r.fuel || 'other') === key);
      if (!recs.length) continue;
      stats.plants += recs.length;
      const icon = 'fuel_' + key, label = FUEL_META[key].short;
      const addPin = rec => pinMarker('energy', rec.lat, rec.lon, icon, plantPx(rec.capacityMw), energyPlantPopup(rec));
      if (z < 9) for (const c of clusterCells(recs, 0.11)) {
        if (c.single) addPin(c.single);
        else clusterMarker('energy', c.cluster.lat, c.cluster.lon, icon, c.cluster.n, label, () => expandCluster(c.cluster));
      } else for (const rec of recs) addPin(rec);
    }
  }
  // --- turbines & solar sites (board-local OSM, close-in span gate) ---
  if (vis.turbines && (viewportSpanKm() <= OUTDOOR_POI_SPAN_KM || manualVis.has('turbines'))) {
    const items = s.localItems.filter(i => i.cls === 'osm-energy' && i.lat != null);
    stats.turbines = items.length;
    const iconFor = it => (it.props && (it.props.category === 'solargen' || it.props.category === 'solarfarm')) ? 'solar' : 'turbine';
    const addPin = it => pinMarker('energy', it.lat, it.lon, iconFor(it), 18, popup(it));
    if (z < 9) for (const c of clusterCells(items, 0.11)) {
      if (c.single) addPin(c.single);
      else clusterMarker('energy', c.cluster.lat, c.cluster.lon, iconFor(c.cluster.items[0]), c.cluster.n,
        iconFor(c.cluster.items[0]) === 'solar' ? 'SOLAR' : 'TURBINES', () => expandCluster(c.cluster));
    } else for (const it of items) addPin(it);
    // Named farms get rationed name labels, facility-label discipline.
    if (z >= 8) {
      const farms = items.filter(i => i.props && (i.props.category === 'solarfarm' || i.props.category === 'windfarm') && i.props.name)
        .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9)).slice(0, 5);
      for (const f of farms) pinLabel('energy', f.lat, f.lon, f.props.name, f.lon <= s.board.center.lon);
    }
  }
  // --- the grid: transmission lines by voltage class ---
  const gl = s.layers && s.layers['osm-grid'];
  if (gl && vis.gridlines && gl.paths && gl.paths.length) {
    for (const p of gl.paths) gridById[p.id] = p;
    stats.gridPaths = gl.paths.length; stats.gridKm = gl.stats ? gl.stats.kmByClass : null;
    const mk = cls => {
      const feats = [];
      for (const p of gl.paths) { if (p.vclass !== cls) continue;
        for (const seg of p.segments) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: seg }, properties: { pid: p.id } }); }
      return { type: 'FeatureCollection', features: feats };
    };
    const backbone = mk('backbone'), regional = mk('regional');
    if (regional.features.length) addGeoLayer('energy', 'grid-regional', regional,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#B07E2A', 'line-width': 1.2, 'line-opacity': 0.65 } });
    if (backbone.features.length) {
      addGeoLayer('energy', 'grid-backbone-casing', backbone,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0A0C10', 'line-width': 3.6, 'line-opacity': 0.55 } });
      addGeoLayer('energy', 'grid-backbone', backbone,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#F2C230', 'line-width': 2.1, 'line-opacity': 0.92 } });
    }
    drawEnergy._gridBound = drawEnergy._gridBound || new Set();
    for (const lid of ['grid-backbone', 'grid-regional']) {
      if (drawEnergy._gridBound.has(lid) || !map.getLayer(lid)) continue;
      drawEnergy._gridBound.add(lid);
      map.on('click', lid, e => { const f = e.features && e.features[0]; if (!f) return;
        const p = gridById[f.properties.pid]; if (!p) return;
        new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(gridPopup(p)).addTo(map); });
      map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
    }
  }
  // --- pipelines: OSM network by substance + named trunk lines ---
  if (vis.pipelines) {
    const pl = s.layers && s.layers['osm-pipelines'];
    if (pl && pl.paths && pl.paths.length) {
      for (const p of pl.paths) pipeById[p.id] = p;
      stats.pipePaths = pl.paths.length; stats.pipeKm = pl.stats ? pl.stats.kmBySubstance : null;
      const bySub = {};
      for (const p of pl.paths) { (bySub[p.substance] = bySub[p.substance] || []).push(p); }
      for (const [sub, paths] of Object.entries(bySub)) {
        const feats = [];
        for (const p of paths) for (const seg of p.segments)
          feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: seg }, properties: { pid: p.id } });
        const fc = { type: 'FeatureCollection', features: feats };
        addGeoLayer('energy', 'pipe-' + sub, fc,
          { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': SUBSTANCE_COLOR[sub] || '#8A94A3', 'line-width': 1.6, 'line-opacity': 0.8 } });
        const lid = 'pipe-' + sub;
        drawEnergy._pipeBound = drawEnergy._pipeBound || new Set();
        if (!drawEnergy._pipeBound.has(lid) && map.getLayer(lid)) {
          drawEnergy._pipeBound.add(lid);
          map.on('click', lid, e => { const f = e.features && e.features[0]; if (!f) return;
            const p = pipeById[f.properties.pid]; if (!p) return;
            new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(pipePopup(p)).addTo(map); });
          map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
        }
      }
      // Named trunk lines labeled from OSM's own names, longest first.
      const namedPaths = pl.paths.filter(p => p.name).sort((a, b) => b.inBoardKm - a.inBoardKm).slice(0, 6);
      for (const p of namedPaths) {
        let best = null;
        for (const seg of p.segments) { const km = seg.length; if (!best || km > best.n) best = { n: km, c: seg[Math.floor(seg.length / 2)] }; }
        if (best) pinLabel('energy', best.c[1], best.c[0], p.name.toUpperCase(), best.c[0] <= s.board.center.lon);
      }
    }
    // Curated named trunks (reference set) above the mapped network.
    if (trunkPipesBoard.length) {
      stats.trunks = trunkPipesBoard.length;
      const feats = trunkPipesBoard.map(l => ({ type: 'Feature',
        geometry: { type: 'LineString', coordinates: [[l.from.lon, l.from.lat], [l.to.lon, l.to.lat]] },
        properties: { lid: l.id, kind: l.kind, inactive: l.status === 'inactive' ? 1 : 0 } }));
      const fc = { type: 'FeatureCollection', features: feats };
      addGeoLayer('energy', 'trunk-casing', fc,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0A0C10', 'line-width': 4.4, 'line-opacity': 0.5 } });
      addGeoLayer('energy', 'trunk-line', fc,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['match', ['get', 'kind'], 'gas', '#E8A33D', 'products', '#B48CE8', '#C9CFDA'],
            'line-width': 2.4, 'line-opacity': ['case', ['==', ['get', 'inactive'], 1], 0.4, 0.92],
            'line-dasharray': ['case', ['==', ['get', 'inactive'], 1], ['literal', [2, 2]], ['literal', [1, 0]]] } });
      const c = s.board.center;
      for (const l of trunkPipesBoard) {
        const mid = [(l.from.lat + l.to.lat) / 2, (l.from.lon + l.to.lon) / 2];
        pinLabel('energy', mid[0], mid[1], l.name.toUpperCase(), mid[1] <= c.lon); // radius gate removed (M1 doctrine)
      }
      if (!drawEnergy._trunkBound && map.getLayer('trunk-line')) {
        drawEnergy._trunkBound = true;
        map.on('click', 'trunk-line', e => { const f = e.features && e.features[0]; if (!f) return;
          const l = trunkById[f.properties.lid]; if (!l) return;
          new maplibregl.Popup({ offset: 14, maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(trunkPopup(l)).addTo(map); });
        map.on('mouseenter', 'trunk-line', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'trunk-line', () => { map.getCanvas().style.cursor = ''; });
      }
    }
  }
  // --- interconnectors: named links between published landing points ---
  if (vis.interconnectors && energyLinksBoard.length) {
    const feats = energyLinksBoard.map(l => ({ type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[l.from.lon, l.from.lat], [l.to.lon, l.to.lat]] },
      properties: { lid: l.id } }));
    const fc = { type: 'FeatureCollection', features: feats };
    addGeoLayer('energy', 'link-casing', fc,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#04211F', 'line-width': 4.2, 'line-opacity': 0.6 } });
    addGeoLayer('energy', 'link-line', fc,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#34E0C8', 'line-width': 2.2, 'line-opacity': 0.95 } });
    const c = s.board.center;
    for (const l of energyLinksBoard) {
      // Mixed layer: the link LINES are geography (stay at every zoom);
      // only their endpoint pin markers floor — z12, per ZOOM_MIN.
      // Radius gates (× 1.02 pins, × 1.0 labels) removed — M1 doctrine.
      if (zoomOk('interconnectors', z)) for (const end of [l.from, l.to])
        pinMarker('energy', end.lat, end.lon, 'cable', 16, linkPopup(l));
      const mid = [(l.from.lat + l.to.lat) / 2, (l.from.lon + l.to.lon) / 2];
      pinLabel('energy', mid[0], mid[1], l.name.toUpperCase(), mid[1] <= c.lon);
    }
    if (!drawEnergy._linkBound && map.getLayer('link-line')) {
      drawEnergy._linkBound = true;
      map.on('click', 'link-line', e => { const f = e.features && e.features[0]; if (!f) return;
        const l = linkById[f.properties.lid]; if (!l) return;
        new maplibregl.Popup({ offset: 14, maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(linkPopup(l)).addTo(map); });
      map.on('mouseenter', 'link-line', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'link-line', () => { map.getCanvas().style.cursor = ''; });
    }
  }
  window.__energyStats = stats;
}
// QA handle (screenshot tooling): open a named link's card at its midpoint.
window.__openLinkCard = id => { const l = linkById[id]; if (!l || !map) return false;
  new maplibregl.Popup({ offset: 14, maxWidth: '320px' })
    .setLngLat([(l.from.lon + l.to.lon) / 2, (l.from.lat + l.to.lat) / 2]).setHTML(linkPopup(l)).addTo(map); return true; };
// QA handle: open a named trunk pipeline's card at its midpoint.
window.__openPipeCard = id => { const l = trunkById[id]; if (!l || !map) return false;
  new maplibregl.Popup({ offset: 14, maxWidth: '320px' })
    .setLngLat([(l.from.lon + l.to.lon) / 2, (l.from.lat + l.to.lat) / 2]).setHTML(trunkPopup(l)).addTo(map); return true; };

/* ---------- OUTDOOR — trails, parks & protected areas, trail POI ----------
   Boardfeeds osm-trails / osm-parks (OSM via Overpass, the osm-infra pipe).
   Trails are ground movement off-road: named route relations drawn as
   lines in their own colors (hiking green, bike/MTB blue — distinct from
   egress teal and objective gold), labeled, and clickable into a card that
   shows only what OSM states (name, ref, network, distance tag, surface,
   difficulty) — never an invented stat. Park boundaries are AREA data:
   soft green fill + dashed outline + name label, a different line language
   from routes on purpose. Trail POI rides the facility pin language,
   span-gated like the camera layer (pins are a zoomed-in product). */
const OUTDOOR_GROUPS = {
  trailheads: { cats: ['trailhead', 'parking', 'picnic', 'visitor', 'ranger'],
    icons: { trailhead: 'signpost', parking: 'parking', picnic: 'signpost', visitor: 'info', ranger: 'flag' } },
  campsites: { cats: ['campsite', 'shelter', 'hut', 'spring'],
    icons: { campsite: 'tent', shelter: 'hut', hut: 'hut', spring: 'drop' } },
  peaks: { cats: ['peak', 'viewpoint', 'waterfall', 'cave'],
    icons: { peak: 'peak', viewpoint: 'eye', waterfall: 'waves', cave: 'eye' } },
};
const OUTDOOR_POI_SPAN_KM = 60;
const TRAIL_TYPE_LABEL = { hiking: 'Hiking route', bicycle: 'Cycle route', mtb: 'MTB route' };
const NETWORK_LABEL = { iwn: 'international network', nwn: 'national network', rwn: 'regional network', lwn: 'local network',
  icn: 'international network', ncn: 'national network', rcn: 'regional network', lcn: 'local network' };
const trailById = {}, parkById = {};
function outdoorItems(s) { return s.localItems.filter(i => (i.cls === 'osm-trails' || i.cls === 'osm-parks') && i.lat != null && i.props && i.props.category); }
function outdoorCount(s, key) { const g = OUTDOOR_GROUPS[key]; if (!g) return 0;
  return outdoorItems(s).filter(i => g.cats.includes(i.props.category)).length; }
function trailPopup(p) {
  const bits = [TRAIL_TYPE_LABEL[p.routeType] || 'Route',
    p.network ? (NETWORK_LABEL[p.network] || p.network) : null,
    p.lengthKm ? p.lengthKm + ' km total (OSM distance tag)' : (p.inBoardKm + ' km within this board'),
    p.surface ? 'surface: ' + p.surface : null,
    p.difficulty ? 'difficulty: ' + p.difficulty : null,
    p.osmc ? 'waymark: ' + p.osmc : null,
    p.operator || null].filter(Boolean).join(' · ');
  return popup({ title: p.name || (p.ref ? p.ref + ' — unnamed route' : 'Unnamed route'), summary: bits,
    source: 'OpenStreetMap (Overpass)', url: 'https://www.openstreetmap.org/relation/' + p.osmId });
}
function parkPopup(a) {
  const bits = [a.classLabel, a.designation && a.designation !== a.classLabel ? a.designation : null,
    a.operator ? 'Managed by ' + a.operator : null,
    a.areaKm2 ? a.areaKm2 + ' km²' : null,
    a.protectClass ? 'IUCN class ' + a.protectClass : null].filter(Boolean).join(' · ');
  return popup({ title: a.name, summary: bits, source: 'OpenStreetMap (Overpass)',
    url: 'https://www.openstreetmap.org/' + a.osmType + '/' + a.osmId });
}
function drawOutdoor(s, z) {
  // --- trail route lines + park polygons (GeoJSON layers) ---
  const tl = s.layers && s.layers['osm-trails'];
  if (tl && tl.paths && tl.paths.length) {
    group('trails');
    for (const p of tl.paths) trailById[p.id] = p;
    const sets = [
      { on: vis.trails_hiking, id: 'hiking', color: '#7BC96F', paths: tl.paths.filter(p => p.routeType === 'hiking') },
      { on: vis.trails_bike, id: 'bike', color: '#58B7E6', paths: tl.paths.filter(p => p.routeType !== 'hiking') },
    ];
    const labeled = [];
    for (const set of sets) {
      if (!set.on || !set.paths.length) continue;
      const feats = [];
      for (const p of set.paths) for (const seg of p.segments)
        feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: seg }, properties: { pid: p.id } });
      const fc = { type: 'FeatureCollection', features: feats };
      addGeoLayer('trails', 'trail-casing-' + set.id, fc,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#03090F', 'line-width': 4.6, 'line-opacity': 0.6 } });
      addGeoLayer('trails', 'trail-line-' + set.id, fc,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': set.color, 'line-width': 2.4, 'line-opacity': 0.95 } });
      for (const p of set.paths) if (p.name) labeled.push(p);
    }
    // Route name labels ride the longest segment's midpoint — rationed to
    // the most significant named routes, same discipline as facility labels.
    if (z >= 6.5) {
      labeled.sort((a, b) => (b.lengthKm || b.inBoardKm) - (a.lengthKm || a.inBoardKm));
      for (const p of labeled.slice(0, 10)) {
        let best = null;
        for (const seg of p.segments) if (!best || seg.length > best.length) best = seg;
        if (!best) continue;
        const mid = best[Math.floor(best.length / 2)];
        pinLabel('trails', mid[1], mid[0], p.name, mid[0] <= s.board.center.lon);
      }
    }
    drawOutdoor._trailBound = drawOutdoor._trailBound || new Set();
    for (const lid of ['trail-line-hiking', 'trail-line-bike']) {
      if (drawOutdoor._trailBound.has(lid) || !map.getLayer(lid)) continue;
      drawOutdoor._trailBound.add(lid);
      map.on('click', lid, e => { const f = e.features && e.features[0]; if (!f) return;
        const p = trailById[f.properties.pid]; if (!p) return;
        new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(trailPopup(p)).addTo(map); });
      map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
    }
  }
  const pk = s.layers && s.layers['osm-parks'];
  if (pk && vis.parks) {
    group('parks');
    if (pk.areas && pk.areas.length) {
      for (const a of pk.areas) parkById[a.id] = a;
      const feats = [];
      for (const a of pk.areas) for (const ring of a.rings)
        feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { aid: a.id } });
      const fc = { type: 'FeatureCollection', features: feats };
      addGeoLayer('parks', 'parks-fill', fc, { type: 'fill', paint: { 'fill-color': '#3E7C4F', 'fill-opacity': 0.13 } });
      addGeoLayer('parks', 'parks-line', fc,
        { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#8FD14F', 'line-width': 1.6, 'line-dasharray': [4, 2.6], 'line-opacity': 0.9 } });
      // Park names are geography, not pins: geo-labels at area centroids,
      // rationed to the largest areas on the board.
      const big = [...pk.areas].sort((a, b) => b.areaKm2 - a.areaKm2).slice(0, 8);
      for (const a of big) mkMarker('parks', a.centroid[1], a.centroid[0], 'geo-wrap',
        `<div class="geo-label park">${esc(a.name.toUpperCase())}</div>`, { anchor: 'top-left', zIndex: 880, interactive: false });
      if (!drawOutdoor._parkClick && map.getLayer('parks-fill')) {
        drawOutdoor._parkClick = true;
        map.on('click', 'parks-fill', e => { const f = e.features && e.features[0]; if (!f) return;
          const a = parkById[f.properties.aid]; if (!a) return;
          new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(parkPopup(a)).addTo(map); });
        map.on('mouseenter', 'parks-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'parks-fill', () => { map.getCanvas().style.cursor = ''; });
      }
    }
    for (const p of (pk.points || []))
      pinMarker('parks', p.lat, p.lon, 'whs', 18, popup({ title: p.name, summary: 'UNESCO Natural World Heritage Site', source: 'Wikidata / UNESCO' }));
  }
  // --- trail POI pins (span-gated like cameras) ---
  if (viewportSpanKm() <= OUTDOOR_POI_SPAN_KM) {
    group('outdoor');
    const items = outdoorItems(s);
    for (const [key, g] of Object.entries(OUTDOOR_GROUPS)) {
      if (!vis[key]) continue;
      const mine = items.filter(i => g.cats.includes(i.props.category));
      const addPin = it => pinMarker('outdoor', it.lat, it.lon, g.icons[it.props.category] || 'generic', 20, popup(it));
      if (z < 9) for (const c of clusterCells(mine, 0.11)) {
        if (c.single) addPin(c.single);
        else clusterMarker('outdoor', c.cluster.lat, c.cluster.lon, g.icons[c.cluster.items[0].props.category] || 'generic', c.cluster.n,
          key === 'trailheads' ? 'ACCESS' : key === 'campsites' ? 'CAMP' : 'PEAKS', () => expandCluster(c.cluster));
      } else for (const it of mine) addPin(it);
    }
  }
}

function drawStations(s, z) {
  const by = cls => s.localItems.filter(i => i.cls === cls && i.lat != null);
  if (vis.gauges) for (const it of by('river-gauges'))
    pinMarker('wx', it.lat, it.lon, 'gauge', 20, popup(it));
  if (vis.wx) for (const it of by('metar')) {
    pinMarker('wx', it.lat, it.lon, 'flag', 18, popup(it));
    if (z >= 8) pinLabel('wx', it.lat, it.lon, String(it.title).split(' ')[0], false);
  }
  // Snapshot camera pins own the wide views; inside the zoom band the live
  // /api/cameras layer (below) supersedes them — same cameras, richer records.
  if (vis.cameras && viewportSpanKm() > CAM_FADE_KM) for (const it of by('fl511-cams'))
    pinMarker('wx', it.lat, it.lon, 'camera', 20, popup(it));
  if (vis.marine) { for (const it of by('marine-obs')) pinMarker('wx', it.lat, it.lon, 'anchor', 18, popup(it));
    for (const it of by('tides')) pinMarker('wx', it.lat, it.lon, 'waves', 18, popup(it)); }
}

/* ---------- severe-weather polygons + lightning (/api/wx-polygons) ----------
   Live warning/outlook GEOMETRY (feeds/wxpoly.js), fetched like the camera
   catalog — it is NOT snapshot data. Shapes are drawn FIRST in renderMap
   (soft fills + outlines) so every marker and line stacks above them:
   a polygon must never bury an event. Expiry is enforced here too — the
   client drops any shape whose warning has ended, whatever the server
   last said. Click opens the board popup with type / area / expiry.
   LIGHTNING: the store's density-cells contract renders as dots when a
   source exists. Tonight there is none (GOES GLM is NetCDF4-only;
   Blitzortung/WWLLN terms don't clear) — the toggle's count stays 0 and
   the verdict lives in /api/wx-polygons/summary, never a faked strike. */
let wxData = null, wxFetchedAt = 0, wxById = {}, wxLightningCells = 0;
function wxLive(kind) {
  if (!wxData) return [];
  const now = Date.now();
  return (wxData.polygons || []).filter(p => Date.parse(p.expires || '') > now &&
    (!kind || (kind === 'outlook' ? p.kind === 'outlook' : p.kind !== 'outlook')));
}
function wxLiveCount(kind) { return wxLive(kind).length; }
async function fetchWxPolygons() {
  wxFetchedAt = Date.now();
  try {
    const r = await fetch('/api/wx-polygons?limit=1200');
    if (!r.ok) return;
    const j = await r.json();
    wxData = j; wxById = {};
    for (const p of j.polygons || []) wxById[p.id] = p;
    const li = j.lightning || {};
    wxLightningCells = (li.cells || []).filter(c => Date.now() - (c.ts || 0) <= 30 * 60e3).length;
    if (current) { drawWxPolygons(current); renderLayerControl(); }
  } catch (e) { /* keep last-good shapes; next render retries */ }
}
function wxPopup(p) {
  const srcName = { nws: 'NWS', spc: 'NOAA Storm Prediction Center', nhc: 'NOAA NHC', meteoalarm: 'Meteoalarm (EUMETNET)' }[p.source] || p.source;
  return `<div class="pop-title">${esc(p.eventType || 'Weather warning')}</div>` +
    (p.headline ? `<div class="pop-sub">${esc(p.headline)}</div>` : '') +
    (p.area ? `<div class="pop-meta">${esc(p.area)}</div>` : '') +
    `<div class="pop-meta">Expires ${esc(new Date(p.expires).toLocaleString())}${p.expiresApprox ? ' (approx — source publishes no expiry)' : ''}</div>` +
    `<div class="pop-meta">${esc(srcName)} · live geometry — expires with the warning</div>`;
}
function drawWxPolygons(s) {
  if (!map || !s) return;
  if (!wxData) { if (Date.now() - wxFetchedAt > 30000) fetchWxPolygons(); return; }
  if (Date.now() - wxFetchedAt > 5 * 60e3) fetchWxPolygons(); // refresh behind; draw with what we have
  const c = s.board.center, padKm = s.board.radiusKm * 1.6;
  const dLat = padKm / 111, dLon = padKm / (111 * Math.cos(c.lat * Math.PI / 180));
  const inBoard = p => { if (!p.bbox) return true;
    return p.bbox[2] >= c.lon - dLon && p.bbox[0] <= c.lon + dLon && p.bbox[3] >= c.lat - dLat && p.bbox[1] <= c.lat + dLat; };
  const buckets = {}; // key: kind+color -> {color, outlook, feats}
  const add = p => { const key = (p.kind === 'outlook' ? 'wxo' : 'wxw') + '-' + String(p.color || '#8FA8BF').replace('#', '');
    const b = buckets[key] = buckets[key] || { color: p.color || '#8FA8BF', outlook: p.kind === 'outlook', feats: [] };
    b.feats.push({ type: 'Feature', geometry: p.geometry, properties: { pid: p.id } }); };
  if (vis.wxpoly) for (const p of wxLive('warning')) if (inBoard(p)) add(p);
  if (vis.wxoutlook) for (const p of wxLive('outlook')) if (inBoard(p)) add(p);
  drawWxPolygons._bound = drawWxPolygons._bound || new Set();
  for (const [key, b] of Object.entries(buckets)) {
    const fc = { type: 'FeatureCollection', features: b.feats };
    addGeoLayer('wxpoly', key + '-fill', fc,
      { type: 'fill', paint: { 'fill-color': b.color, 'fill-opacity': b.outlook ? 0.13 : 0.18 } });
    addGeoLayer('wxpoly', key + '-line', fc,
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': b.color, 'line-width': 1.3, 'line-opacity': 0.9 } });
    for (const lid of [key + '-fill', key + '-line']) {
      if (drawWxPolygons._bound.has(lid) || !map.getLayer(lid)) continue;
      drawWxPolygons._bound.add(lid);
      map.on('click', lid, e => { const f = e.features && e.features[0]; if (!f) return;
        const p = wxById[f.properties.pid]; if (!p) return;
        new maplibregl.Popup({ offset: 14, maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(wxPopup(p)).addTo(map); });
      map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
    }
  }
  // lightning density cells (contract — empty until a source clears)
  if (vis.lightning && wxData.lightning && (wxData.lightning.cells || []).length) {
    const now = Date.now();
    const feats = (wxData.lightning.cells || []).filter(x => now - (x.ts || 0) <= 30 * 60e3 && Math.abs(x.lat - c.lat) <= dLat * 2 && Math.abs(x.lon - c.lon) <= dLon * 2)
      .map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { n: x.n } }));
    if (feats.length) addGeoLayer('wxpoly', 'wx-bolts', { type: 'FeatureCollection', features: feats },
      { type: 'circle', paint: { 'circle-radius': 5, 'circle-color': '#FFE066', 'circle-opacity': 0.75, 'circle-stroke-color': '#FFF6C8', 'circle-stroke-width': 1 } });
  }
}

function drawContext(s) {
  const by = cls => s.localItems.filter(i => i.cls === cls && i.lat != null);
  if (vis.alerts) {
    for (const it of [...by('nws-local'), ...by('iem-lsr')])
      pinMarker('ctx', it.lat, it.lon, it.severity === 'critical' ? 'warnRed' : 'warn', 22, popup(it));
    for (const [cls, layer] of Object.entries(s.layers || {})) {
      if (!layer || layer.kind !== 'geojson') continue;
      if (cls === 'evac-routes' || cls === 'evac-zones' || cls === 'fire-perims') continue; // own renderer (drawEvac)
      const fc = { type: 'FeatureCollection', features: layer.features };
      addGeoLayer('ctx', 'ctx-' + cls + '-fill', fc,
        { type: 'fill', filter: ['==', ['get', '_layer'], 'cone'],
          paint: { 'fill-color': '#FF2E2E', 'fill-opacity': 0.16 } });
      addGeoLayer('ctx', 'ctx-' + cls + '-cone-line', fc,
        { type: 'line', filter: ['==', ['get', '_layer'], 'cone'],
          paint: { 'line-color': '#FF2E2E', 'line-width': 1.2 } });
      addGeoLayer('ctx', 'ctx-' + cls + '-line', fc,
        { type: 'line', filter: ['!=', ['get', '_layer'], 'cone'],
          paint: { 'line-color': '#FF7A29', 'line-width': 1.6, 'line-dasharray': [3.1, 2.5] } });
    }
  }
  if (vis.fires) for (const it of by('fl-fires'))
    pinMarker('ctx', it.lat, it.lon, 'flame', 22, popup(it));
  if (vis.seismic) for (const it of by('seismic-local'))
    pinMarker('ctx', it.lat, it.lon, 'warn', 20, popup(it));
}

function drawAircraft(s, z) {
  const air = s.layers && s.layers['air-local']; if (!air || !vis.aircraft) return;
  group('air');
  // Movement contract: mil subset has its own toggle; staleness is drawn
  // (dim at >15 min) or dropped (>45 min) — never silently "live".
  const nowMs = Date.parse(s.asOf) || Date.now();
  const pts = air.points.filter(p => {
    if (p.mil && !vis.milair) return false;
    if (p.seen && (nowMs - p.seen) > 45 * 60e3) return false;
    return true;
  });
  const drawPt = p => { const col = p.mil ? '#FF7A29' : '#7FCEF0';
    const px = AIR_PX[p.size] || AIR_PX.large;
    const ageMin = p.seen ? Math.max(0, Math.round((nowMs - p.seen) / 60000)) : 0;
    const stale = ageMin > 15;
    mkMarker('air', p.lat, p.lon, 'air-wrap', `<div class="air-pin" style="transform:rotate(${p.track || 0}deg);width:${px}px;height:${px}px;opacity:${stale ? 0.4 : 1}">${PLANE_SVG(col)}</div>`,
      { size: [px + 4, px + 4],
        preview: { cls: 'aircraft', title: p.callsign || p.type || 'Aircraft', mediaText: 'AIRCRAFT',
          rows: [['Type', p.type || '—'], ['Altitude', p.alt != null ? p.alt + ' ft' : '—'],
                 ['Speed', p.gs != null ? p.gs + ' kt' : '—'], ['Heading', (p.track || 0) + '°']],
          richRows: [['Route', [p.origin || p.from || null, p.dest || p.to || null].filter(Boolean).join(' → ') || '—'],
                     ['Data age', stale ? ageMin + ' min — STALE' : ageMin + ' min'],
                     ['Class', (p.mil ? 'MILITARY · ' : '') + (p.size || 'large')]],
          rich: previewRich('aircraft') },
        popupHtml: `<div class="pop-title">${esc(p.callsign || p.type || 'Aircraft')}</div><div class="pop-sub">${p.type ? esc(p.type) + ' · ' : ''}${p.size || 'large'}${p.alt != null ? ' · alt ' + p.alt + ' ft' : ''}${p.gs != null ? ' · ' + p.gs + ' kt' : ''}${p.mil ? ' · MILITARY' : ''}${p.src ? ' · ' + esc(p.src) : ''}${stale ? ' · STALE — last fix ' + ageMin + 'm ago' : ''}</div>` }); };
  if (z <= 7) for (const c of clusterCells(pts, 0.16)) {
    if (c.single) drawPt(c.single);
    else clusterMarker('air', c.cluster.lat, c.cluster.lon, 'plane', c.cluster.n, 'AIR', () => expandCluster(c.cluster));
  } else for (const p of pts) drawPt(p);
}

/* Vessels: live AIS (parent layer cropped to the board circle by
   boards.js) + USNI reported naval positions. One ship glyph, class
   colors, heading-rotated; per-class toggles in the MOVEMENT group. */
function drawVessels(s, z) {
  const nowMs = Date.parse(s.asOf) || Date.now();
  const live = s.layers && s.layers.vessels;
  if (live && vis.vessels) {
    group('sea');
    const pts = live.points.filter(p => {
      if (!vis['vessels_' + (p.typeClass || 'other')]) return false;
      if (p.seen && (nowMs - p.seen) > 60 * 60e3) return false; // not live anymore — not drawn
      return true;
    });
    const drawPt = p => { const col = VESSEL_COLORS[p.typeClass] || VESSEL_COLORS.other;
      const ageMin = p.seen ? Math.max(0, Math.round((nowMs - p.seen) / 60000)) : 0;
      const stale = ageMin > 15;
      mkMarker('sea', p.lat, p.lon, 'air-wrap', `<div class="air-pin ship-pin" style="transform:rotate(${p.heading != null ? p.heading : (p.cog || 0)}deg);width:17px;height:17px;opacity:${stale ? 0.4 : 1}">${SHIP_SVG(col)}</div>`,
        { size: [21, 21],
          preview: { cls: 'ship', title: p.name || ('MMSI ' + p.mmsi), mediaText: 'VESSEL',
            rows: [['Type', p.typeClass || 'other'], ['Course', (p.cog != null ? p.cog : (p.heading || 0)) + '°'],
                   ['Speed', p.sog != null ? p.sog + ' kt' : '—']],
            richRows: [['Heading', p.heading != null ? p.heading + '°' : '—'],
                       ['Data age', stale ? ageMin + ' min — STALE' : ageMin + ' min'],
                       ['Source', 'AIS · ' + (p.src || 'digitraffic')]],
            rich: previewRich('vessels') },
          popupHtml: `<div class="pop-title">${esc(p.name || ('MMSI ' + p.mmsi))}</div><div class="pop-sub">${esc(p.typeClass || 'other')}${p.sog != null ? ' · ' + p.sog + ' kt' : ''}${p.heading != null ? ' · hdg ' + p.heading + '°' : ''} · AIS (${esc(p.src || 'digitraffic')})${stale ? ' · STALE — last fix ' + ageMin + 'm ago' : ''}</div>` }); };
    if (z <= 7) for (const c of clusterCells(pts, 0.16)) {
      if (c.single) drawPt(c.single);
      else clusterMarker('sea', c.cluster.lat, c.cluster.lon, 'ship', c.cluster.n, 'SEA', () => expandCluster(c.cluster));
    } else for (const p of pts) drawPt(p);
  }
  const rep = s.layers && s.layers['vessels-reported'];
  if (rep && vis.reported) {
    group('sea-rep');
    for (const p of rep.points) {
      mkMarker('sea-rep', p.lat, p.lon, 'air-wrap', `<div class="air-pin ship-pin reported" style="width:19px;height:19px;opacity:.55">${SHIP_SVG('#D8C690')}</div>`,
        { size: [23, 23], popupHtml: `<div class="pop-title">${esc(p.name || 'Naval vessel')} ${esc(p.hull || '')}</div><div class="pop-sub">REPORTED position — ${esc(p.area || '')} · USNI Fleet Tracker${p.asOf ? ' · article ' + esc(String(p.asOf).slice(0, 10)) : ''} · NOT live AIS</div>` });
    }
  }
}

/* ---------- RAIL — lines, metros, live trains (transit family) ----------
   Boardfeeds osm-rail (OSM via Overpass): the geometry half of public
   transit. Rail ways draw as STEEL — dark casing, pale core; freight is
   dashed (usage split only where OSM tags it); a dashed wide underlay at
   street zoom reads as ties. Metro/tram route relations draw in their
   REAL line colours over a dark casing — the recognizable look of a
   transit map, from the relation's own `colour` tag, never assigned.
   Named lines are labeled at their longest segment's midpoint, rationed
   like trail labels. Stations ride the transit stop layer (above) — the
   same pins, the same card. Live trains are parent-layer positions
   cropped to the circle by boards.js, drawn in the movement glyph
   language with staleness rendered, never hidden. */
const railById = {};
const RAIL_KIND_LABEL = { metro: 'Metro line', tram: 'Tram / light-rail line', railroute: 'Named rail route', rail: 'Railway' };
function railPopup(p) {
  const bits = [RAIL_KIND_LABEL[p.kind] || 'Railway',
    p.kind === 'rail' ? ({ passenger: 'passenger line', mainline: 'mainline (mixed traffic)', branch: 'branch line', freight: 'freight / industrial', mixed: 'unclassified' }[p.usage] || 'unclassified') : null,
    p.network || null, p.operator || null,
    p.inBoardKm ? p.inBoardKm + ' km within this board' : null].filter(Boolean).join(' · ');
  return popup({ title: p.name || (p.ref ? p.ref + ' — unnamed line' : (RAIL_KIND_LABEL[p.kind] || 'Railway')),
    summary: bits, source: 'OpenStreetMap (Overpass)',
    url: p.osmId ? 'https://www.openstreetmap.org/relation/' + p.osmId : null });
}
function drawRail(s, z) {
  const rl = s.layers && s.layers['osm-rail'];
  railStopPts = (rl && rl.stations) || [];
  if (!rl || !rl.paths || !rl.paths.length) return;
  group('rail');
  for (const p of rl.paths) railById[p.id] = p;
  const feats = { rail: [], railroute: [], metro: [], tram: [] };
  /* R1 (2027-01-01) — stacked-relation dedupe. OSM carries one route
     relation per service AND direction over the same physical track (the
     NY snapshot holds 137 Amtrak relations: Acela, Northeast Regional
     x12, Silver Star, ... — most of them the SAME Northeast Corridor
     geometry). Drawing every relation stacked the corridor 10-30x and,
     with flat full-width strokes at every zoom, fused the terminal
     district into the rainbow knot in the operator's 2026-12-31 screenshot.
     The geometry is real (verified segment-by-segment); the defect was
     overdrawing it. Each unique track segment now draws ONCE — first
     claimant wins, in identity order (metro/tram carry the line colors,
     then named routes, then plain ways). Popups/labels still resolve
     through railById, so every named service stays clickable. */
  {
    const seenSeg = new Set();
    let drawnPairs = 0, dupPairs = 0;
    const segKey = (a, b) => {
      const ka = a[0].toFixed(5) + ',' + a[1].toFixed(5), kb = b[0].toFixed(5) + ',' + b[1].toFixed(5);
      return ka < kb ? ka + '|' + kb : kb + '|' + ka;
    };
    for (const kind of ['metro', 'tram', 'railroute', 'rail']) {
      for (const p of rl.paths) {
        if (p.kind !== kind) continue;
        for (const seg of p.segments) {
          let run = null;
          const flush = () => { if (run && run.length > 1) feats[kind].push({ type: 'Feature', geometry: { type: 'LineString', coordinates: run },
            properties: { pid: p.id, usage: p.usage || '', color: p.color || '' } }); run = null; };
          for (let i = 1; i < seg.length; i++) {
            const k = segKey(seg[i - 1], seg[i]);
            if (seenSeg.has(k)) { dupPairs++; flush(); continue; }
            seenSeg.add(k); drawnPairs++;
            if (!run) run = [seg[i - 1]];
            run.push(seg[i]);
          }
          flush();
        }
      }
    }
    window.__railDrawnSegs = drawnPairs; window.__railDupSegs = dupPairs;
  }
  const fc = k => ({ type: 'FeatureCollection', features: feats[k] });
  if (vis.raillines && (feats.rail.length || feats.railroute.length)) {
    const both = { type: 'FeatureCollection', features: [...feats.rail, ...feats.railroute] };
    addGeoLayer('rail', 'rail-ties', both,
      { type: 'line', minzoom: 12.3, layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': '#05070A', 'line-width': 6.4, 'line-opacity': 0.55, 'line-dasharray': [0.32, 2.6] } });
    /* R1 (2027-01-01): line widths scale with zoom. The old flat widths
       (3.4/1.7 at every zoom) are street-level weights — at regional zoom
       they compress the whole capture box into a knot. Thin at region
       scale, full weight by street zoom. */
    /* MAP-WORLD DECLUTTER (2027-01-02, the operator verdict round): board rail
       geometry is invisible below regional zoom. At continental zoom the
       NY snapshot's whole rail web painted at full casing width and read
       as clutter over the whole map; rail belongs at z>=9, metro/tram at
       z>=10 (city-regional), ties already sat at z12.3. */
    addGeoLayer('rail', 'rail-casing', both,
      { type: 'line', minzoom: 9, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0D1015', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2.0, 10, 3.0, 13, 3.4], 'line-opacity': 0.9 } });
    addGeoLayer('rail', 'rail-core', both,
      { type: 'line', minzoom: 9, filter: ['!=', ['get', 'usage'], 'freight'], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#C9D2DE', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 10, 1.4, 13, 1.7], 'line-opacity': 0.95 } });
    addGeoLayer('rail', 'rail-core-freight', both,
      { type: 'line', minzoom: 9, filter: ['==', ['get', 'usage'], 'freight'], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#93A0B4', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 10, 1.4, 13, 1.7], 'line-opacity': 0.95, 'line-dasharray': [3, 2.2] } });
  }
  if (vis.metrolines && (feats.metro.length || feats.tram.length)) {
    const both = { type: 'FeatureCollection', features: [...feats.metro, ...feats.tram] };
    addGeoLayer('rail', 'metro-casing', both,
      { type: 'line', minzoom: 10, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#05070A', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4.2, 13, 5], 'line-opacity': 0.85 } });
    addGeoLayer('rail', 'metro-core', both,
      { type: 'line', minzoom: 10, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['case', ['!=', ['get', 'color'], ''], ['get', 'color'], '#B48CE8'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.3, 13, 2.8], 'line-opacity': 0.98 } });
  }
  if (z >= 9.5) {
    const labeled = rl.paths.filter(p => (p.kind === 'metro' || p.kind === 'railroute') && (p.name || p.ref) && ((p.kind === 'metro' && vis.metrolines) || (p.kind === 'railroute' && vis.raillines)));
    labeled.sort((a, b) => b.inBoardKm - a.inBoardKm);
    /* R1: fewer name chips at regional zoom (5) — the full set of 10
       returns as you zoom in (z >= 9.5). */
    for (const p of labeled.slice(0, z >= 9.5 ? 10 : 5)) {
      let best = null;
      for (const seg of p.segments) if (!best || seg.length > best.length) best = seg;
      if (!best) continue;
      const mid = best[Math.floor(best.length / 2)];
      pinLabel('rail', mid[1], mid[0], p.ref && p.name && !p.name.includes(p.ref) ? p.ref + ' · ' + p.name : (p.name || p.ref), mid[0] <= s.board.center.lon);
    }
  }
  drawRail._bound = drawRail._bound || new Set();
  for (const lid of ['rail-core', 'rail-core-freight', 'metro-core']) {
    if (drawRail._bound.has(lid) || !map.getLayer(lid)) continue;
    drawRail._bound.add(lid);
    map.on('click', lid, e => { const f = e.features && e.features[0]; if (!f) return;
      const p = railById[f.properties.pid]; if (!p) return;
      new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(railPopup(p)).addTo(map); });
    map.on('mouseenter', lid, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', lid, () => { map.getCanvas().style.cursor = ''; });
  }
}

/* Live trains: one train glyph, source named in the popup, stale fixes
   dimmed — the movement contract, same as air and sea. */
const TRAIN_SVG = c => `<svg viewBox="0 0 24 24"><path fill="${c}" d="M5.5 2.5h13a1 1 0 0 1 1 1V15a3.5 3.5 0 0 1-3.5 3.5c-.5 0-.9-.1-1.4-.3L16.8 21a.9.9 0 0 1-1.3 1.2L12 19.6l-3.5 2.6A.9.9 0 0 1 7.2 21l2.2-2.8c-.5.2-.9.3-1.4.3A3.5 3.5 0 0 1 4.5 15V3.5a1 1 0 0 1 1-1zm1 2.5v5h11v-5h-11zM8.3 15.9a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zm7.4 0a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z"/></svg>`;
function drawLiveTrains(s, z) {
  const lt = s.layers && s.layers['rail-live'];
  if (!lt || !vis.livetrains) return;
  group('trains-live');
  const nowMs = Date.parse(s.asOf) || Date.now();
  const pts = lt.points.filter(p => !(p.seen && (nowMs - p.seen) > 12 * 60e3));
  window.__liveTrains = pts.length;
  const drawPt = p => { const ageMin = p.seen ? Math.max(0, Math.round((nowMs - p.seen) / 60000)) : 0;
    const stale = ageMin > 5;
    mkMarker('trains-live', p.lat, p.lon, 'air-wrap', `<div class="air-pin" style="width:17px;height:17px;opacity:${stale ? 0.4 : 1}">${TRAIN_SVG('#D8B45A')}</div>`,
      { size: [21, 21], popupHtml: `<div class="pop-title">${esc(p.route || 'Train')} ${esc(p.num || '')}</div><div class="pop-sub">${p.dest ? 'to ' + esc(p.dest) + ' · ' : ''}${p.speedKmh != null ? p.speedKmh + ' km/h · ' : ''}${p.heading != null ? 'hdg ' + p.heading + '° · ' : ''}${esc(p.status || '')} · LIVE (${esc(p.src || '')})${stale ? ' · STALE — last fix ' + ageMin + 'm ago' : ''}</div>` }); };
  if (z <= 7) for (const c of clusterCells(pts, 0.16)) {
    if (c.single) drawPt(c.single);
    else clusterMarker('trains-live', c.cluster.lat, c.cluster.lon, 'train', c.cluster.n, 'TRAINS', () => expandCluster(c.cluster));
  } else for (const p of pts) drawPt(p);
}

function drawParent(s) {
  if (!vis.parent) return;
  // Hollow parent-layer markers as a GeoJSON circle layer (Leaflet
  // circleMarker equivalent); item fields ride in feature properties so
  // the delegated click below can rebuild the same popup.
  const feats = [];
  for (const it of s.globalItems) {
    if (it.lat == null) continue;
    feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [it.lon, it.lat] },
      properties: { title: it.title || '', summary: it.summary || '', source: (it.source || '') + ' · PARENT LAYER',
        distanceKm: it.distanceKm, time: it.time || '', url: it.url || '' } });
  }
  addGeoLayer('parent', 'parent-points', { type: 'FeatureCollection', features: feats },
    { type: 'circle', paint: { 'circle-radius': 4.5, 'circle-opacity': 0, 'circle-stroke-color': '#8fa8bf', 'circle-stroke-width': 1.2 } });
  if (!drawParent._bound && map.getLayer('parent-points')) { drawParent._bound = true;
    map.on('click', 'parent-points', e => { const f = e.features && e.features[0]; if (!f) return;
      const p = f.properties;
      new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(f.geometry.coordinates)
        .setHTML(popup({ title: p.title, summary: p.summary, source: p.source,
          distanceKm: p.distanceKm === 'null' || p.distanceKm === '' ? null : p.distanceKm, time: p.time || null, url: p.url || null })).addTo(map); });
    map.on('mouseenter', 'parent-points', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'parent-points', () => { map.getCanvas().style.cursor = ''; });
    /* M2 feed-event hover (UI-3): the parent layer's events are a
       GeoJSON layer (no DOM markers), so the dwell runs on the map's
       own mousemove stream — same 250 ms rest rule, same settled-map
       rule, rendered through CIHoverPreview.showAt. Content is the
       feature's own properties: data already on the client. */
    let evHoverTimer = null, evHoverKey = null;
    map.on('mousemove', 'parent-points', e => {
      const f = e.features && e.features[0]; if (!f) return;
      const key = (f.properties.title || '') + '|' + f.geometry.coordinates.join(',');
      if (key === evHoverKey) return;
      evHoverKey = key;
      if (evHoverTimer) clearTimeout(evHoverTimer);
      evHoverTimer = setTimeout(() => {
        if (!window.CIHoverPreview || !window.CIHoverPreview.showAt) return;
        const rect = map.getContainer().getBoundingClientRect();
        const p = f.properties;
        CIHoverPreview.showAt(rect.left + e.point.x, rect.top + e.point.y, {
          cls: 'event', title: p.title || 'Event', mediaText: 'FEED EVENT',
          rows: [['Source', (p.source || '').replace(' · PARENT LAYER', '') || '—'],
                 ['Age', p.time ? ago(p.time) || p.time : '—'],
                 ['Distance', p.distanceKm != null && p.distanceKm !== 'null' && p.distanceKm !== '' ? p.distanceKm + ' km' : '—']],
          richRows: [['Summary', (p.summary || '—').slice(0, 56)]],
          rich: previewRich('event'),
          onPin: () => { new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(f.geometry.coordinates)
            .setHTML(popup({ title: p.title, summary: p.summary, source: p.source,
              distanceKm: p.distanceKm === 'null' || p.distanceKm === '' ? null : p.distanceKm, time: p.time || null, url: p.url || null })).addTo(map); },
        });
      }, 250);
    });
    map.on('mouseleave', 'parent-points', () => {
      evHoverKey = null;
      if (evHoverTimer) { clearTimeout(evHoverTimer); evHoverTimer = null; }
      if (window.CIHoverPreview) CIHoverPreview.hide();
    });
  }
  $('global-count') && ($('global-count').textContent = s.globalItems.length);
}

/* ---------- SUBMARINE CABLES — published routes on the board's water ----------
   Parent catalog (feeds/cables.js), cropped server-side in boards.js:
   s.layers['cables'] = {kind:'cable-routes', paths, points}. Same hairline
   treatment as the globe — one glacier line at width ~1, low opacity,
   round joins; landing points are dots at the same weight. The routes are
   TeleGeography's PUBLISHED SCHEMATIC paths (exact seabed routes are not
   published) — the popup says so. */
const cableById = {};
/* Cable path smoothing — twin of globe-cables.js smoothPositions: the
   published waypoints stay exact; between them a centripetal Catmull-Rom
   spline (sampled ~33 km) is clamped to 50 km of the geodesic chord, and a
   span whose chord is entirely water tightens back to the chord if the
   curve would clip a landmask cell. Raw published coords read as
   connect-the-dots at board zoom; this makes them flow like laid cable. */
const CABLE_STEP_DEG = 0.30, CABLE_CAP_KM = 50, CABLE_R = 6371;
let _cableLmBits = null, _cableLmTried = false;
function cableLandBits() {
  if (_cableLmTried) return _cableLmBits;
  _cableLmTried = true;
  try {
    if (!window.__LANDMASK) return null;
    const bin = atob(window.__LANDMASK.b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    _cableLmBits = arr;
  } catch { _cableLmBits = null; }
  return _cableLmBits;
}
function cableIsLand(lat, lon) {
  const bits = cableLandBits(); if (!bits) return false;
  const M = window.__LANDMASK;
  let row = Math.floor((90 - lat) / (180 / M.h)); row = Math.max(0, Math.min(M.h - 1, row));
  let col = Math.floor((lon + 180) / (360 / M.w)); col = Math.max(0, Math.min(M.w - 1, col));
  const i = row * M.w + col;
  return (bits[i >> 3] & (1 << (i & 7))) !== 0;
}
function smoothCableCoords(part) {
  if (!part || part.length < 3) return part;
  const vOf = ([lon, lat]) => { const la = lat * Math.PI / 180, lo = lon * Math.PI / 180; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
  const llOf = v => { const n = Math.hypot(v[0], v[1], v[2]); return [Math.atan2(v[1] / n, v[0] / n) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, v[2] / n))) * 180 / Math.PI]; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const dst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const angKm = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * CABLE_R;
  const slerp = (a, b, t) => { const th = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))); if (th < 1e-9) return a.slice(); const s = Math.sin(th); return mul(add(mul(a, Math.sin((1 - t) * th)), mul(b, Math.sin(t * th))), 1 / s); };
  const cr = (p0, p1, p2, p3, t) => {
    const knot = (pa, pb, t0) => t0 + Math.pow(Math.max(dst(pa, pb), 1e-9), 0.5);
    const t0 = 0, t1 = knot(p0, p1, t0), t2 = knot(p1, p2, t1), t3 = knot(p2, p3, t2), tt = t1 + t * (t2 - t1);
    const A1 = add(mul(p0, (t1 - tt) / (t1 - t0)), mul(p1, (tt - t0) / (t1 - t0)));
    const A2 = add(mul(p1, (t2 - tt) / (t2 - t1)), mul(p2, (tt - t1) / (t2 - t1)));
    const A3 = add(mul(p2, (t3 - tt) / (t3 - t2)), mul(p3, (tt - t2) / (t3 - t2)));
    const B1 = add(mul(A1, (t2 - tt) / (t2 - t0)), mul(A2, (tt - t0) / (t2 - t0)));
    const B2 = add(mul(A2, (t3 - tt) / (t3 - t1)), mul(A3, (tt - t1) / (t3 - t1)));
    return add(mul(B1, (t2 - tt) / (t2 - t1)), mul(B2, (tt - t1) / (t2 - t1)));
  };
  const P = part.map(vOf);
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const n = Math.min(64, Math.max(1, Math.ceil(angKm(p1, p2) / CABLE_R / (CABLE_STEP_DEG * Math.PI / 180))));
    const sm = [], geo = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, g = slerp(p1, p2, t);
      geo.push(g);
      let c = cr(p0, p1, p2, p3, t);
      const cn = Math.hypot(c[0], c[1], c[2]);
      c = cn > 1e-12 ? mul(c, 1 / cn) : g;
      const d = angKm(c, g);
      sm.push(d <= CABLE_CAP_KM ? c : slerp(g, c, CABLE_CAP_KM / d));
    }
    let use = sm;
    if (cableLandBits()) {
      const a = part[i], b = part[i + 1];
      if (!cableIsLand(a[1], a[0]) && !cableIsLand(b[1], b[0])
        && geo.every(g => { const ll = llOf(g); return !cableIsLand(ll[1], ll[0]); })
        && sm.some(s => { const ll = llOf(s); return cableIsLand(ll[1], ll[0]); })) use = geo;
    }
    for (let k = (i === 0 ? 0 : 1); k < use.length; k++) out.push(llOf(use[k]));
  }
  return out;
}
function cablePopup(p) {
  const bits = [p.lengthKm != null ? p.lengthKm.toLocaleString('en-US') + ' km (as published)' : (p.computedKm ? p.computedKm.toLocaleString('en-US') + ' km of published path' : null),
    p.rfs ? 'RFS ' + p.rfs : null,
    (p.owners && p.owners.length) ? p.owners.join(', ') : null,
    (p.landingPoints && p.landingPoints.length) ? 'Lands: ' + p.landingPoints.map(l => l.name).slice(0, 6).join(' · ') + (p.landingPoints.length > 6 ? ' · +' + (p.landingPoints.length - 6) + ' more' : '') : null,
    'Published schematic route — exact seabed paths are not published'].filter(Boolean).join(' · ');
  return popup({ title: p.name, summary: bits, source: 'TeleGeography Submarine Cable Map (CC BY-NC-SA 3.0)', url: 'https://www.submarinecablemap.com/' });
}
function drawCables(s) {
  const cl = s.layers && s.layers['cables'];
  if (!cl || !vis.cableroutes) return;
  group('cables');
  if (cl.paths && cl.paths.length) {
    const feats = [];
    for (const p of cl.paths) { cableById[p.id] = p;
      feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: smoothCableCoords(p.coords) }, properties: { cid: p.id } }); }
    addGeoLayer('cables', 'cable-line', { type: 'FeatureCollection', features: feats },
      { type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7FCEF0', 'line-width': 1.1, 'line-opacity': 0.55 } });
    if (!drawCables._bound && map.getLayer('cable-line')) {
      drawCables._bound = true;
      map.on('click', 'cable-line', e => { const f = e.features && e.features[0]; if (!f) return;
        const p = cableById[f.properties.cid]; if (!p) return;
        new maplibregl.Popup({ offset: 14, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(cablePopup(p)).addTo(map); });
      map.on('mouseenter', 'cable-line', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'cable-line', () => { map.getCanvas().style.cursor = ''; });
    }
  }
  // Landing POINTS floor at z12 (ZOOM_MIN 'cables', same floor as the
  // catalog landing pins in drawInfra); the cable route LINES above are
  // geography and stay at every zoom.
  if (cl.points && cl.points.length && zoomOk('cables', map.getZoom())) {
    const feats = cl.points.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { name: p.name } }));
    addGeoLayer('cables', 'cable-landings', { type: 'FeatureCollection', features: feats },
      { type: 'circle', paint: { 'circle-radius': 2.6, 'circle-color': '#BFE9FF', 'circle-opacity': 0.85, 'circle-stroke-width': 0 } });
  }
}

/* ---------- ZOOM-GATING — ONE central policy (the operator item 15, pass D) ----------
   Every board layer class that renders individual MARKERS has a minimum
   MapLibre zoom below which those markers do not render. Lines and
   polygons that read as geography (routes, evac lines/zones, rail/metro
   lines, cable routes, trails, park boundaries, airspace/wx polygons),
   live movement (aircraft, vessels, live trains), event markers and
   clusters, user pins and markup have NO floor (absent from the maps
   below = always). Cameras keep their existing viewport-span rule ONLY —
   no entry here, no second gate, per spec.
   HOW IT APPLIES — one policy, two mechanisms, no scattered numbers:
   · ZOOM_MIN keys are applied CENTRALLY in renderMap(): for the duration
     of one render pass, vis[key] is forced off for every key whose floor
     is above the current zoom, then restored. Every draw function already
     checks vis[key] before drawing, so this one choke point gates
     facilities, infra catalog pins, sites, humanitarian camps, energy
     plants/turbines and outdoor POI without touching their internals.
   · ZOOM_MIN_NO_SWAP keys render outside that vis path (or mix markers
     with geography lines under one toggle), so they consult zoomOk() at
     their single filtering choke point instead: transit (drawTransit —
     stops AND merged rail/metro stations; second gate on top of its span
     fade), interconnectors (endpoint pins only, in drawEnergy; lines
     stay), arch_roads (point markers only, in drawSites; lines stay),
     cables (landing-point circles in drawCables; the swap ALSO gates the
     drawInfra catalog landing pins under the same key/floor).
   · ZOOM_TIER layers carry a per-record top tier that appears one band
     earlier (mirror of the globe rule): universities RANKED (gold) and
     landmarks FAMOUS at z10.5, the rest of each catalog at z12. Applied
     by zoomTierFilter() where each catalog is filtered before drawing
     (drawSites / drawLandmarks).
   A layer toggled ON but below its floor is silent — it appears on
   zoom-in; no UI text anywhere. zoomend already re-runs renderMap(). */
/* ---------- M4 — THE ZOOM DETAIL LADDER (UI-3, 2026-12-31) ----------
   Written per-class ladder, audited across every board layer def and
   the globe modules (globe-zoom.js carries the Cesium twin of this
   table). Four phases per class:
     AGGREGATE    — below the class floor minus ~2 zooms: the class is
                    present only as clusters/counts (movement classes
                    cluster; catalog classes are absent and their rail
                    counts in the layers panel carry the truth).
     CLASS        — the top tier only, where a tier exists (ZOOM_TIER:
                    ranked universities / famous landmarks from z10.5);
                    otherwise still aggregate.
     INDIVIDUAL   — at the class floor (ZOOM_MIN): individual entities.
     PREVIEW-RICH — floor + 1.5 (movement: z>=10.5; cameras: inside the
                    full-fade span band): hover previews carry their
                    rich rows; below it they carry basic rows only.
   Floors (ZOOM_MIN, the single source): facilities z11 · infra/energy/
   sites/humanitarian/outdoor points z12 · transit stops z12 (+ span
   fade) · cameras span-only (40→30 km fade, no zoom floor, per spec) ·
   movement (aircraft/vessels/trains) no floor, cluster <= z7 ·
   geography lines/polygons (routes, rail, cables, evac, wx) no floor.
   previewRich(cls) is the one gate the M2 preview builders consult. */
const LADDER_RICH_ZOOM = { aircraft: 10.5, vessels: 10.5, camera: 0, transit: 13.5, landmarks: 13.5 };
function previewRich(cls) {
  if (!map) return false;
  if (cls === 'camera') return camFade(viewportSpanKm()) >= 1; // rich only inside the full-fade band
  const floor = LADDER_RICH_ZOOM[cls];
  if (floor != null) return map.getZoom() >= floor;
  return map.getZoom() >= 13; // generic place/event classes
}
window.__ciZoomLadder = { ZOOM_MIN_REF: () => ZOOM_MIN, previewRich, LADDER_RICH_ZOOM };

const ZOOM_MIN = {
  // z11 — shelters + the facility classes (drawFacilities CATS / GROUND TRUTH)
  shelters: 11,
  fuel: 11, hospital: 11, pharmacy: 11, substations: 11, bridges: 11,
  dams: 11, waterworks: 11, wastewater: 11, firestations: 11, police: 11, comms: 11,
  // z12 — infra points (plants / airports / ports / trade points / cable
  // landings), energy points, sites classes, humanitarian, outdoor POI
  power: 12, airfields: 12, ports: 12, tradepoints: 12, cables: 12,
  gen_wind: 12, gen_solar: 12, gen_hydro: 12, gen_nuclear: 12, gen_geothermal: 12,
  gen_coal: 12, gen_gas: 12, gen_oil: 12, gen_biomass: 12, gen_other: 12,
  turbines: 12,
  ancient: 12, military: 12, milclosed: 12, science: 12, bunkers: 12, bunkersgone: 12, doomsday: 12,
  wrecks: 12, unesco: 12,
  arch_rockart: 12, arch_pyramids: 12, arch_observatory: 12, arch_underwater: 12,
  arch_battlefields: 12, arch_ghosttowns: 12, arch_necropolis: 12, arch_wonders: 12,
  arch_fortresses: 12,
  camps: 12,
  trailheads: 12, campsites: 12, peaks: 12,
  // z12, choke-point applied (see ZOOM_MIN_NO_SWAP)
  transit: 12, interconnectors: 12, arch_roads: 12,
};
const ZOOM_MIN_NO_SWAP = new Set(['transit', 'interconnectors', 'arch_roads']);
const ZOOM_TIER = {
  universities: { min: 12, tierMin: 10.5, isTier: r => !!r.rank },   // RANKED (gold) tier earlier
  landmarks:    { min: 12, tierMin: 10.5, isTier: r => !!r.famous }, // FAMOUS tier earlier (all lm_* keys)
};
function zoomOk(key, z) { const m = ZOOM_MIN[key]; return m == null || z >= m; }
function zoomTierFilter(recs, tierKey, z) {
  const t = ZOOM_TIER[tierKey]; if (!t) return recs;
  if (z >= t.min) return recs;
  if (z >= t.tierMin) return recs.filter(t.isTier);
  return [];
}
// Central application: force vis[key] off for below-floor keys for ONE
// render pass; returns the restore function. Only keys that are currently
// ON are touched, and restoration is exact (try/finally in renderMap).
function applyZoomGates(z) {
  const saved = [];
  for (const key of Object.keys(ZOOM_MIN)) {
    if (ZOOM_MIN_NO_SWAP.has(key)) continue;
    if (manualVis.has(key)) continue; // explicit toggle beats the floor (Note 3)
    if (vis[key] && z < ZOOM_MIN[key]) { saved.push(key); vis[key] = false; }
  }
  return () => { for (const k of saved) vis[k] = true; };
}
function renderMap() {
  if (!map || !current) return;
  const restore = applyZoomGates(map.getZoom());
  try { renderMapBody(); } finally { restore(); }
}
function renderMapBody() {
  if (!map || !current) return;
  computeCullBox(); // Lane N: the cull box follows the viewport at every render pass
  if (!map.isStyleLoaded()) { // style still arriving (or tileset broken) —
    // draw the DOM markers now (GeoJSON layers fail soft and are retried
    // on style.load), so a broken base never buries the overlay story.
    map.once('style.load', () => renderMap());
    beginRenderPass();
    const z0 = map.getZoom();
    drawGeo(current.board); drawWxPolygons(current); drawEnergy(current, z0); drawOutdoor(current, z0); drawEvac(current, z0); drawRoutes(current); drawFacilities(current, z0); drawInfra(current, z0); drawSites(current, z0); drawHumanitarian(current, z0); drawLandmarks(current, z0);
    drawStations(current, z0); drawContext(current); drawAircraft(current, z0); drawVessels(current, z0); drawRail(current, z0); drawLiveTrains(current, z0); drawCables(current);
    drawParent(current); drawAdvanced(current, z0);
    syncCamLayer(); syncTransitLayer();
    endRenderPass();
    return;
  }
  beginRenderPass();
  const z = map.getZoom();
  drawGeo(current.board);
  drawWxPolygons(current);
  drawEnergy(current, z);
  drawOutdoor(current, z);
  drawEvac(current, z);
  drawRoutes(current);
  drawFacilities(current, z);
  drawInfra(current, z);
  drawSites(current, z);
  drawHumanitarian(current, z);
  drawLandmarks(current, z);
  drawStations(current, z);
  drawContext(current);
  drawAircraft(current, z);
  drawVessels(current, z);
  drawRail(current, z);
  drawLiveTrains(current, z);
  drawCables(current);
  drawParent(current);
  drawAdvanced(current, z);
  syncCamLayer();
  syncTransitLayer();
  endRenderPass();
}

/* ---------- panels ---------- */
// Sector rows: one toggle per CISA sector that actually has facilities on
// this board (OSM inventory in the snapshot + global catalog in the bbox).
// A sector OFF hides every facility in it — the master gate over the class
// toggles. Sectors with no data behind them get NO row: an empty sector is
// a gap named in the census report, never a fake toggle.
function sectorCounts(s) {
  const counts = {};
  for (const it of s.localItems) if (it.cls === 'osm-infra' && it.props && it.props.sector) counts[it.props.sector] = (counts[it.props.sector] || 0) + 1;
  for (const r of infraItems) counts[r.sector] = (counts[r.sector] || 0) + 1;
  return counts;
}
function sectorSectionHtml(s) {
  const counts = sectorCounts(s);
  const present = SECTOR_ORDER.filter(sec => counts[sec]);
  if (!present.length) return '';
  let h = '<div class="ml-group">CRITICAL INFRASTRUCTURE — BY SECTOR</div>';
  for (const sec of present) {
    const on = sectorVis[sec] !== false;
    h += `<label class="ml-row${on ? '' : ' off'}"><input type="checkbox" data-sector="${esc(sec)}" ${on ? 'checked' : ''}><span class="ml-ic" style="background:#31435C"><span style="color:#BFE9FF;font-size:10.5px;font-weight:700">${esc(sec.slice(0, 2).toUpperCase())}</span></span><span class="ml-name">${esc(SECTOR_NAMES[sec] || sec)}</span><span class="ml-count">${counts[sec]}</span></label>`;
  }
  return h;
}
/* ---------- LAYER PRESETS + PANEL DOORS (fidelity item 30 / audit A1–A3) ----------
   A2: the preset chips (Essential / Movement / All / None) are STATES OF
   THE EXISTING TOGGLES, not a parallel system: a preset writes `vis` /
   `advVis` / `sectorVis` wholesale, then the normal render path applies
   it — the map changes instantly, same as a checkbox click (Note 3).
   Essential = ESSENTIAL_VIS, the shipped calm defaults. Movement = the
   MOVEMENT group only. Manual-intent bookkeeping follows the Note 3 rule:
   Essential restores pristine default semantics (zoom floors govern
   again, so manualVis clears); Movement/All are explicit bulk intent, so
   what they switch ON is marked manual and beats the floors; None leaves
   nothing on to ungate. Sectors go ON under every preset — a sector left
   off would silently gate a preset-on facility, and silent state is the
   bug this panel exists to kill.
   A3: the doors rows (Routes & transit / Forecasts & models / Sources &
   data) open the surfaces that already exist: the nav planner via
   CINav, the system forecasts via /api/forecasts, the source state via
   /api/health — rendered in the panel's own row language. A4 dedup:
   Local Feed / Media in View / Region at Risk are tiles, never doors. */
const PANEL_DOORS = { open: null, fc: null, src: null, kicked: false };
function presetTargets(name) {
  const t = { vis: {}, adv: false };
  if (name === 'essential') { for (const k of Object.keys(ESSENTIAL_VIS)) t.vis[k] = !!ESSENTIAL_VIS[k]; return t; }
  const mv = new Set(LAYER_DEFS.filter(d => d.group === 'MOVEMENT').map(d => d.key));
  for (const d of LAYER_DEFS) t.vis[d.key] = name === 'all' ? true : name === 'movement' ? mv.has(d.key) : false;
  t.adv = name === 'all';
  return t;
}
function activePreset() {
  for (const name of ['essential', 'movement', 'all', 'none']) {
    const t = presetTargets(name);
    let ok = true;
    for (const k of Object.keys(t.vis)) if (!!vis[k] !== t.vis[k]) { ok = false; break; }
    if (ok) for (const d of advDefsCache) if (!!advVis[d.key] !== t.adv) { ok = false; break; }
    if (ok) return name;
  }
  return null;
}
/* TERRAIN (Integration Wave 1, 2026-12-31) — the three ground toggles,
   one applier. LOD budgets (locked pick N1-A): DEM ceiling z14; full
   geometry inside ~3 km viewing distance, simplified to ~18 km, drape
   only beyond (the engines' own level selection follows those bands);
   vertical scale TRUE (exaggeration 1.0) — inflated relief is the cheap
   tell. Enabling 3D pitches the board so the ground reads immediately;
   disabling returns it flat. */
/* SAT OVERLAYS (M-8, 2027-01-02): the satellite floor layers were added
   AFTER (above) the whole vector sheet, so turning SAT on buried every
   street line, label and POI under the photo — pretty, unusable. SAT is
   a base-layer swap, not a different map: when it turns on, the photo
   layers move BELOW the first line layer, the vector sheet's ground
   FILLS (earth / landcover / landuse / water polygons — the photo now
   shows that ground) hide, and every line / symbol / building layer
   stays visible over the photo. When SAT turns off, the fills return.
   DOM-marker overlays were never affected (they ride above the canvas). */
const SAT_GROUND_FILLS = ['earth', 'landcover', 'water'];
function satGroundFill(id) {
  return SAT_GROUND_FILLS.includes(id) || id.startsWith('landuse_') ||
    /^(wb|bu|be)-/.test(id) && (SAT_GROUND_FILLS.includes(id.slice(3)) || id.slice(3).startsWith('landuse_'));
}
function applySatOverlayState() {
  if (!map || !map.getStyle) return;
  const on = !!vis.satfloor;
  const layers = (map.getStyle().layers || []);
  for (const l of layers) {
    if (satGroundFill(l.id)) { try { map.setLayoutProperty(l.id, 'visibility', on ? 'none' : 'visible'); } catch {} }
  }
  if (on) {
    const firstLine = layers.find(l => l.type === 'line' || l.type === 'symbol');
    for (const id of ['ci-satfloor', 'ci-naip']) {
      if (map.getLayer(id) && firstLine) { try { map.moveLayer(id, firstLine.id); } catch {} }
    }
  }
}
function applyTerrainStates() {
  if (!map) return;
  try {
    if (map.getLayer('ci-hillshade')) map.setLayoutProperty('ci-hillshade', 'visibility', vis.hillshade ? 'visible' : 'none');
    for (const id of ['ci-satfloor', 'ci-naip']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis.satfloor ? 'visible' : 'none');
    applySatOverlayState();
    if (vis.terrain3d && map.getSource('mapterhorn-dem')) { map.setTerrain({ source: 'mapterhorn-dem', exaggeration: 1.0 }); if (!map.getPitch()) map.easeTo({ pitch: 55, duration: 800 }); }
    else if (map.getTerrain && map.getTerrain()) { map.setTerrain(null); if (map.getPitch()) map.easeTo({ pitch: 0, duration: 600 }); }
  } catch (e) { console.error('terrain states:', e); }
}
async function applyPreset(name) {
  const t = presetTargets(name);
  const rvWas = !!(vis.radar || vis.satellite);
  for (const k of Object.keys(t.vis)) vis[k] = t.vis[k];
  for (const d of advDefsCache) advVis[d.key] = t.adv;
  for (const sec of SECTOR_ORDER) sectorVis[sec] = true;
  manualVis.clear();
  if (name === 'movement' || name === 'all') {
    for (const k of Object.keys(t.vis)) if (t.vis[k]) manualVis.add(k);
    if (t.adv) for (const d of advDefsCache) manualVis.add('adv:' + d.key);
  }
  if (map && map.getLayer && map.getLayer('usgs-topo'))
    map.setLayoutProperty('usgs-topo', 'visibility', vis.usgs ? 'visible' : 'none');
  applyTerrainStates();
  if (rvWas !== !!(vis.radar || vis.satellite) || (vis.radar || vis.satellite)) await applyRadar();
  renderLayerControl(); renderMap();
}
function doorStatusText() {
  const d = PANEL_DOORS;
  return {
    fc: d.fc && !d.fc.error && d.fc.trackRecord ? (d.fc.trackRecord.open + ' ACTIVE') : '',
    src: d.src && !d.src.error ? (d.src.feeds + ' FEEDS') : '',
    plans: (current && current.routePlans && current.routePlans.length) ? current.routePlans.length + ' PLANS' : '',
  };
}
function forecastsDrawerHtml() {
  const d = PANEL_DOORS.fc;
  if (!d) return '<div class="ml-drawer"><div class="ml-drawer-note">Loading forecasts…</div></div>';
  if (d.error) return `<div class="ml-drawer"><div class="ml-drawer-note">Forecasts unreachable — ${esc(d.error)}</div></div>`;
  const tr = d.trackRecord || {};
  let h = `<div class="ml-drawer"><div class="ml-drawer-sum">TRACK RECORD — ${tr.issued ?? 0} ISSUED · ${tr.open ?? 0} OPEN · ${tr.graded ?? 0} GRADED${tr.graded ? ' · HIT ' + Math.round((tr.hitRateClosed || 0) * 100) + '%' : ''}</div>`;
  const items = [...(d.items || [])].sort((a, b) => (a.status === 'GRADED' ? 1 : 0) - (b.status === 'GRADED' ? 1 : 0)).slice(0, 6);
  if (!items.length) h += '<div class="ml-drawer-note">No system forecasts on file.</div>';
  for (const f of items) {
    const prob = f.probability != null ? Math.round(f.probability * 100) + '%' : esc((f.confidence && f.confidence.phrase) || '');
    h += `<div class="ml-fc"><div class="ml-fc-t">${esc(f.forecast)}</div><div class="ml-fc-m">${prob} · ${esc((f.horizon && f.horizon.text) || '')} · ${esc(f.status || '')}${f.place ? ' · ' + esc(f.place) : ''}</div></div>`;
  }
  return h + '</div>';
}
function sourcesDrawerHtml() {
  const d = PANEL_DOORS.src;
  if (!d) return '<div class="ml-drawer"><div class="ml-drawer-note">Loading sources…</div></div>';
  if (d.error) return `<div class="ml-drawer"><div class="ml-drawer-note">Source state unreachable — ${esc(d.error)}</div></div>`;
  let h = `<div class="ml-drawer"><div class="ml-drawer-sum">${d.sourcesTotal} SOURCES — LIVE ${d.sourcesLive} · STALE ${d.sourcesStale} · GATED ${d.sourcesGated}</div>`;
  const rows = (d.sources || []).slice(0, 15);
  for (const s of rows) {
    const lo = s.lastOk ? Date.now() - Date.parse(s.lastOk) : 0;
    h += `<div class="ml-src-row"><span class="ml-src-dot ${esc(s.status || 'gated')}"></span><span class="ml-src-name">${esc(s.name || s.id || '')}</span><span class="ml-src-meta">${s.items ?? '—'} · ${age(lo)}</span></div>`;
    if (s.status === 'gated' && s.note) h += `<div class="ml-src-note">${esc(s.note)}</div>`;
  }
  if ((d.sources || []).length > rows.length) h += `<div class="ml-drawer-note">+ ${d.sources.length - rows.length} more sources</div>`;
  return h + '</div>';
}
function panelDoorsHtml() {
  const st = doorStatusText(), open = PANEL_DOORS.open;
  let h = '<div class="ml-doors">';
  h += `<button type="button" class="ml-door" data-door="routes"><span class="ml-door-ic">➤</span><span class="ml-door-name">Routes &amp; transit</span><span class="ml-door-st">PLANNER</span></button>`;
  /* ROUTE PLANS door (reachability fix, 2026-12-30): the precomputed
     egress/objective plans lost their only selection UI when the BOARD
     DATA monolith retired #route-rows/#route-card. They live here now
     as a door + drawer in the layers panel — the original renderer
     (renderRoutePanel), rows, card and CSS, unchanged; the drawer just
     gives them their containers back. Data comes from the board
     snapshot (current.routePlans) — no fetch, unlike the other doors. */
  h += `<button type="button" class="ml-door${open === 'plans' ? ' open' : ''}" data-door="plans"><span class="ml-door-ic">⌖</span><span class="ml-door-name">Route plans — precomputed</span><span class="ml-door-st">${esc(st.plans)}</span></button>`;
  if (open === 'plans') h += '<div class="ml-drawer"><div id="route-rows"></div><div id="route-card"></div></div>';
  h += `<button type="button" class="ml-door${open === 'forecasts' ? ' open' : ''}" data-door="forecasts"><span class="ml-door-ic">◐</span><span class="ml-door-name">Forecasts &amp; models</span><span class="ml-door-st" id="ml-door-fc-st">${esc(st.fc)}</span></button>`;
  if (open === 'forecasts') h += forecastsDrawerHtml();
  h += `<button type="button" class="ml-door${open === 'sources' ? ' open' : ''}" data-door="sources"><span class="ml-door-ic">☰</span><span class="ml-door-name">Sources &amp; data</span><span class="ml-door-st" id="ml-door-src-st">${esc(st.src)}</span></button>`;
  if (open === 'sources') h += sourcesDrawerHtml();
  return h + '</div>';
}
async function loadDoorData(kind) {
  const slot = kind === 'forecasts' ? 'fc' : 'src';
  try {
    // 60s ceiling: a wedged endpoint must land on the honest "unreachable"
    // state, never on an eternal "Loading…" (data-state honesty rule) —
    // and 60s, not less, because these two endpoints queue behind the
    // board's own snapshot work on a busy server; a shorter fuse would
    // report "unreachable" for what is only "slow".
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60000);
    const get = async (url) => { try { return await (await fetch(url, { signal: ctl.signal })).json(); } finally { clearTimeout(timer); } };
    if (kind === 'forecasts') {
      const j = await get('/api/forecasts');
      PANEL_DOORS.fc = { items: j.items || [], trackRecord: j.trackRecord || {}, at: Date.now() };
    } else {
      const j = await get('/api/health');
      const feeds = (j.sources || []).reduce((a, s) => a + (s.feeds || 1), 0);
      PANEL_DOORS.src = { sources: j.sources || [], sourcesTotal: j.sourcesTotal ?? (j.sources || []).length, sourcesLive: j.sourcesLive ?? 0, sourcesStale: j.sourcesStale ?? 0, sourcesGated: j.sourcesGated ?? 0, feeds, at: Date.now() };
    }
  } catch (e) { PANEL_DOORS[slot] = { error: e.name === 'AbortError' ? 'no answer in 60s' : e.message, at: Date.now() }; }
  const st = doorStatusText();
  const fEl = $('ml-door-fc-st'); if (fEl) fEl.textContent = st.fc;
  const sEl = $('ml-door-src-st'); if (sEl) sEl.textContent = st.src;
  if (PANEL_DOORS.open === kind) renderLayerControl();
}
function doorDataKick() {
  if (PANEL_DOORS.kicked) return;
  PANEL_DOORS.kicked = true;
  setTimeout(() => { loadDoorData('forecasts'); loadDoorData('sources'); }, 6000);
}
function renderLayerControl() {
  if (!layerCtlEl || !current) return;
  const s = current;
  const rowFor = def => {
    if (def.onlyIfClass && !s.classes.some(c => c.cls === def.cls)) return '';
    if (def.cat && !s.classes.some(c => c.cls === 'osm-infra') && !infraItems.some(r => INFRA_CAT[r.cls] === def.cat)) return ''; // board carries neither the OSM feeder nor catalog items of this class — don't offer its row
    const ic = def.bareGlyph ? `<span class="ml-ic" style="background:transparent;border:none">${PLANE_SVG('#7FCEF0')}</span>`
      : def.icon ? `<span class="ml-ic" style="background:${ICONS[def.icon].bg}">${ICONS[def.icon].svg}</span>`
      : def.line ? '<span class="ml-line"></span>'
      : def.hollow ? '<span class="ml-ic" style="background:transparent;border:1.5px solid #8fa8bf"></span>'
      : `<span class="ml-ic" style="background:${def.dot || '#4FA8D8'}"></span>`;
    return `<label class="ml-row${vis[def.key] ? '' : ' off'}"><input type="checkbox" data-key="${def.key}" ${vis[def.key] ? 'checked' : ''}>${ic}<span class="ml-name">${esc(def.name)}</span><span class="ml-zoom" data-zoomtag="${def.key}" hidden></span><span class="ml-count">${layerCount(def, s)}</span></label>`;
  };
  let html = '<div class="ml-head">ON THE MAP<span>Grouped for a person moving: what moves you, what\'s true on the ground, what\'s context.</span></div>';
  const ap = activePreset();
  html += `<div class="ml-presets" role="group" aria-label="Layer presets">${['essential', 'movement', 'all', 'none'].map(n => `<button type="button" class="ml-preset${ap === n ? ' on' : ''}" data-preset="${n}">${n[0].toUpperCase() + n.slice(1)}</button>`).join('')}</div>`;
  let lastGroup = '';
  for (const def of LAYER_DEFS) { if (def.group !== lastGroup) {
      if (lastGroup === 'GROUND TRUTH' && def.group !== 'GROUND TRUTH') html += sectorSectionHtml(s);
      html += `<div class="ml-group">${def.group}</div>`; lastGroup = def.group; } html += rowFor(def); }
  if (lastGroup === 'GROUND TRUTH') html += sectorSectionHtml(s);
  // ADVANCED — ALL LAYERS: every snapshot class the curated groups don't
  // already cover. Same row language, default OFF — nothing gets buried.
  // The section ALWAYS renders (Dec-28 rule: ADVANCED exists as the final
  // section — not only when non-empty; gate-prod fix lane 2026-12-31):
  // boards whose classes are all covered by the groups above (verified
  // live: Rotterdam 100, New York 25) get the header + the honest
  // all-covered state instead of a silently absent section.
  advDefsCache = computeAdvDefs(s);
  html += '<div class="ml-group">ADVANCED — ALL LAYERS</div>';
  if (advDefsCache.length) {
    for (const def of advDefsCache) {
      const on = !!advVis[def.key];
      html += `<label class="ml-row${on ? '' : ' off'}"><input type="checkbox" data-advkey="${esc(def.key)}" ${on ? 'checked' : ''}><span class="ml-ic" style="background:${ICONS[def.icon].bg}">${ICONS[def.icon].svg}</span><span class="ml-name">${esc(def.name)}</span><span class="ml-count">${def.count}</span></label>`;
    }
  } else {
    html += '<div class="ml-drawer-note">Every class on this board is in a group above — nothing left over.</div>';
  }
  html += '<div class="ml-foot">Icons are all one size — size means nothing — with ONE stated exception: power-plant pins step up by capacity class (large ≥500 MW, heavy ≥2 GW). Shape + color say what it is. Solid lines = egress routes, dotted = objective routes. Amber lines = the transmission grid (bright = ≥220 kV backbone). Click a cluster to expand it. Sector rows gate every facility in that sector, OSM and global catalog alike.</div>';
  html += '<div class="ml-foot">TERRAIN · Mapterhorn ground (per-source open licences) — full geometry &lt;3 km · simplified to 18 km · drape only beyond · true vertical scale. Imagery floor: Sentinel-2 (Copernicus) · NAIP (USGS, US only).</div>';
  /* TOOLS tail RETIRED (WIRING-MAP §7 RETIRE-FORM; gate-prod fix lane
     2026-12-31): the measure / markup / debrief-c DOOR buttons that used
     to render here duplicated the rail slots — measure + markup doors
     live in the TOOLS slot (rehome.js, real APIs: BoardMeasure.toggle /
     BoardMarkup.toggle / BoardPins), Debrief C's door is at the FEED
     foot. What stays below is CONTENT, not doors: the markup-visibility
     layer row, the YOUR PINS section (board-pins.js) and the Ground
     section (board-ground.js) — layer content with no other home. */
  html += `<label class="ml-row${vis.markup ? '' : ' off'}"><input type="checkbox" data-markupvis ${vis.markup ? 'checked' : ''}><span class="ml-ic" style="background:#FF7A29"></span><span class="ml-name">Markups on this board</span><span class="ml-count">${window.BoardMarkup ? BoardMarkup.count() : 0}</span></label>`;
  // YOUR PINS (2026-12-28): the operator's saved places — section markup +
  // wiring owned by board-pins.js; absent module = absent section.
  if (window.BoardPins) html += BoardPins.layerHtml();
  if (window.CIGround) html += CIGround.layerHtml();
  /* N9-C legend + N4-A door (R-C restoration, 2027-01-01): the marker
     legend rides the Layers panel (the pick's own placement), and the
     Light / time band opens from the row the N4-A frame shows here. */
  if (window.CIMarkers) html += CIMarkers.legendHtml();
  if (window.CITimeBand) html += `<label class="ml-row${CITimeBand.isOpen() ? '' : ' off'}"><input type="checkbox" data-timeband ${CITimeBand.isOpen() ? 'checked' : ''}><span class="ml-ic" style="background:#31435C"></span><span class="ml-name">Light / time band</span><span class="ml-count"></span></label>`;
  html += panelDoorsHtml();
  layerCtlEl.innerHTML = html;
  const mkVis = layerCtlEl.querySelector('input[data-markupvis]');
  if (mkVis) mkVis.onchange = () => { vis.markup = mkVis.checked; if (window.BoardMarkup) BoardMarkup.applyVisibility(); renderLayerControl(); };
  const tbRow = layerCtlEl.querySelector('input[data-timeband]');
  if (tbRow) tbRow.onchange = () => { if (window.CITimeBand) CITimeBand.toggle(tbRow.checked); renderLayerControl(); };
  if (window.BoardPins) BoardPins.wireLayer(layerCtlEl);
  if (window.CIGround) CIGround.wireLayer(layerCtlEl);
  for (const btn of layerCtlEl.querySelectorAll('button[data-preset]')) btn.onclick = () => { applyPreset(btn.dataset.preset); };
  for (const btn of layerCtlEl.querySelectorAll('button[data-door]')) btn.onclick = () => {
    const door = btn.dataset.door;
    if (door === 'routes') { if (window.CINav) CINav.openPanel('directions'); return; }
    if (door === 'plans') { PANEL_DOORS.open = PANEL_DOORS.open === 'plans' ? null : 'plans'; renderLayerControl(); return; }
    PANEL_DOORS.open = PANEL_DOORS.open === door ? null : door;
    if (PANEL_DOORS.open === door) loadDoorData(door);
    renderLayerControl();
  };
  doorDataKick();
  for (const input of layerCtlEl.querySelectorAll('input[data-key]')) input.onchange = async () => {
    vis[input.dataset.key] = input.checked;
    manualVis.add(input.dataset.key); // explicit intent beats floors/span gates (Note 3)
    if (input.dataset.key === 'radar' || input.dataset.key === 'satellite') { await applyRadar(); }
    if (input.dataset.key === 'usgs' && map && map.getLayer('usgs-topo'))
      map.setLayoutProperty('usgs-topo', 'visibility', vis.usgs ? 'visible' : 'none');
    if (input.dataset.key === 'hillshade' || input.dataset.key === 'terrain3d' || input.dataset.key === 'satfloor')
      applyTerrainStates();
    renderLayerControl(); renderMap();
  };
  for (const input of layerCtlEl.querySelectorAll('input[data-advkey]')) input.onchange = () => {
    advVis[input.dataset.advkey] = input.checked;
    manualVis.add('adv:' + input.dataset.advkey);
    renderLayerControl(); renderMap();
  };
  for (const input of layerCtlEl.querySelectorAll('input[data-sector]')) input.onchange = () => {
    sectorVis[input.dataset.sector] = input.checked;
    manualVis.add('sector:' + input.dataset.sector);
    renderLayerControl(); renderMap();
  };
  if (PANEL_DOORS.open === 'plans') renderRoutePanel();
  syncZoomTags();
}
/* Zoom-floor honesty tags (Note 3): a default-on layer hidden by its
 * ZOOM_MIN floor carries a visible "z12+" tag on its panel row — the
 * state is stated, never silent. An explicit toggle clears the tag
 * because manual intent overrides the floor. Patched in place on
 * zoomend so the panel never re-renders under the operator's cursor. */
function syncZoomTags() {
  if (!layerCtlEl || !map) return;
  const z = map.getZoom();
  for (const el of layerCtlEl.querySelectorAll('[data-zoomtag]')) {
    const key = el.dataset.zoomtag, floor = ZOOM_MIN[key];
    const gated = floor != null && vis[key] && !manualVis.has(key) && z < floor;
    el.hidden = !gated;
    if (gated) el.textContent = 'z' + floor + '+';
  }
}
/* ---------- WEATHER RADAR + SATELLITE — animated (RainViewer) ----------
   The old applyRadar drew ONE static latest frame with no timestamp. This
   is the full engine: RainViewer keyless API, radar past (8) + nowcast (3)
   frames and infrared satellite frames (6), animated by swapping the
   raster source's tile URL on a tick, both layers stacked (satellite under
   radar) below the radius ring and every CI overlay. The chip at top-center
   always names the frame on screen ("RADAR · 08:10 UTC") with play/pause.
   FALLBACK: RainViewer unreachable → Iowa State IEM NEXRAD WMS composite
   (keyless, CONUS, static) and the chip SAYS "IEM FALLBACK". Both dead →
   chip says unavailable; nothing is faked. Same engine as the globe's
   globe-radar.js. Frame list refreshes every 10 min while enabled. */
const RV_IEM_WMS = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi?service=WMS&request=GetMap&layers=nexrad-n0r-900913&styles=&format=image%2Fpng&transparent=true&version=1.1.1&width=256&height=256&srs=EPSG%3A3857&bbox={bbox-epsg-3857}';
const rv = { frames: [], satFrames: [], idx: 0, satIdx: 0, playing: true, timer: null, source: 'none', lastFetch: 0 };
function rvTile(f, kind) { return rv.host + f.path + (kind === 'sat' ? '/256/{z}/{x}/{y}/0/0_0.png' : '/256/{z}/{x}/{y}/2/1_1.png'); }
function rvTime(unix) { const d = new Date(unix * 1000); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC'; }
function removeRvLayers() {
  if (!map) return;
  for (const id of ['ci-radar', 'ci-sat']) {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  }
}
function stopRv() { if (rv.timer) { clearInterval(rv.timer); rv.timer = null; } }
function paintRvChip() {
  /* D-1 FAULT ISOLATION (UI-3, 2026-12-31 — the Dec-30 demo failure):
     the radar chip is a decorative readout riding the board load path.
     EVERY part of its paint is wrapped: a throw anywhere in here (null
     target, a frame index out of range after a refetch shrank the
     frame list, a markup variant from mixed asset versions) degrades
     the chip silently and can NEVER take down board load. Do not add
     unguarded DOM or frame access to this function. */
  try {
  const chip = $('rv-chip'); if (!chip) return;
  if (!vis.radar && !vis.satellite) { chip.hidden = true; return; }
  /* Every element write here is guarded (2026-12-30 hardening): this chip
     is a decorative readout — if any part of its markup is absent (mixed
     asset versions, a markup variant), the chip degrades silently instead
     of throwing inside the board load path and killing the whole board. */
  const lbl = $('rv-label');
  if (lbl) {
    if (rv.source === 'iem') lbl.textContent = 'RADAR · NEXRAD COMPOSITE (IEM FALLBACK) · LIVE MOSAIC';
    else if (rv.source === 'rainviewer') {
      const parts = [];
      if (vis.radar && rv.frames.length && rv.frames[rv.idx]) { const nowcFrom = rv.frames.length - rv.nowcastCount; parts.push((rv.idx >= nowcFrom && rv.nowcastCount ? 'RADAR FORECAST · ' : 'RADAR · ') + rvTime(rv.frames[rv.idx].time)); }
      if (vis.satellite && rv.satFrames.length && rv.satFrames[rv.satIdx]) parts.push('SAT IR · ' + rvTime(rv.satFrames[rv.satIdx].time));
      lbl.textContent = parts.join('  +  ') || 'RADAR · LOADING…';
    } else lbl.textContent = 'RADAR UNAVAILABLE FROM THIS NETWORK';
  }
  const play = $('rv-play');
  if (play) play.textContent = rv.playing ? '❚❚' : '▶';
  chip.hidden = false;
  } catch (e) { console.warn('rv-chip paint failed (isolated, non-fatal):', e); }
}
function rvTick() {
  try { // D-1: the 800 ms tick must never throw into the board's timers
  if (!rv.playing || rv.source !== 'rainviewer' || !map) return;
  if (vis.radar && rv.frames.length) { rv.idx = (rv.idx + 1) % rv.frames.length; const s = map.getSource('ci-radar'); if (s && s.setTiles) s.setTiles([rvTile(rv.frames[rv.idx], 'radar')]); }
  if (vis.satellite && rv.satFrames.length) { rv.satIdx = (rv.satIdx + 1) % rv.satFrames.length; const s = map.getSource('ci-sat'); if (s && s.setTiles) s.setTiles([rvTile(rv.satFrames[rv.satIdx], 'sat')]); }
  paintRvChip();
  } catch (e) { console.warn('rv tick failed (isolated, non-fatal):', e); }
}
async function applyRadar() {
  if (!map) return;
  stopRv(); removeRvLayers();
  if (!vis.radar && !vis.satellite) { rv.source = 'none'; paintRvChip(); return; }
  const before = map.getLayer('ci-radius') ? 'ci-radius' : undefined; // below the CI overlays
  try {
    const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
    rv.host = j.host;
    const past = ((j.radar && j.radar.past) || []).slice(-8), nowc = ((j.radar && j.radar.nowcast) || []).slice(0, 3);
    rv.frames = past.concat(nowc); rv.nowcastCount = nowc.length;
    rv.satFrames = (((j.satellite || {}).infrared) || []).slice(-6);
    rv.source = 'rainviewer'; rv.lastFetch = Date.now();
    if (vis.satellite && rv.satFrames.length) {
      rv.satIdx = rv.satFrames.length - 1;
      map.addSource('ci-sat', { type: 'raster', tiles: [rvTile(rv.satFrames[rv.satIdx], 'sat')], tileSize: 256 });
      map.addLayer({ id: 'ci-sat', type: 'raster', source: 'ci-sat', paint: { 'raster-opacity': 0.45 } }, before);
    }
    if (vis.radar && rv.frames.length) {
      rv.idx = Math.max(0, rv.frames.length - nowc.length - 1); // newest OBSERVED frame
      map.addSource('ci-radar', { type: 'raster', tiles: [rvTile(rv.frames[rv.idx], 'radar')], tileSize: 256 });
      map.addLayer({ id: 'ci-radar', type: 'raster', source: 'ci-radar', paint: { 'raster-opacity': 0.55 } }, before);
    }
    rv.timer = setInterval(rvTick, 800);
  } catch (e) {
    try {
      map.addSource('ci-radar', { type: 'raster', tiles: [RV_IEM_WMS], tileSize: 256 });
      map.addLayer({ id: 'ci-radar', type: 'raster', source: 'ci-radar', paint: { 'raster-opacity': 0.55 } }, before);
      rv.source = 'iem';
    } catch (e2) { rv.source = 'none'; }
  }
  paintRvChip();
}
setInterval(() => { if (map && (vis.radar || vis.satellite) && Date.now() - rv.lastFetch > 10 * 60e3) { try { const pr = applyRadar(); if (pr && pr.catch) pr.catch(e => console.warn('radar refetch failed (isolated, non-fatal):', e)); } catch (e) { console.warn('radar refetch failed (isolated, non-fatal):', e); } } }, 60000);
{ const pb = $('rv-play'); if (pb) pb.onclick = () => { rv.playing = !rv.playing; paintRvChip(); }; }

/* ---------- MEASURE — click-to-measure on the board ----------
   Consumer-map simple: arm from the layer panel's TOOLS section (or
   BoardMeasure.toggle()), click the map to drop points, the bar under the
   topbar reads total + last leg + bearing. While armed, the tool owns map
   clicks (the route-line handler stands down — see ensureMap) so a click
   never both measures and selects. Esc clears; DONE disarms and clears. */
const measure = { active: false, pts: [], markers: [], wired: false };
function measureTotals() {
  let total = 0, last = null;
  for (let i = 1; i < measure.pts.length; i++) {
    const d = havKm([measure.pts[i - 1].lat, measure.pts[i - 1].lon], [measure.pts[i].lat, measure.pts[i].lon]);
    total += d; last = { km: d, brg: bearingDeg(measure.pts[i - 1], measure.pts[i]) };
  }
  return { total, last };
}
function bearingDeg(a, b) { const dLo = (b.lon - a.lon) * Math.PI / 180, la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
  const y = Math.sin(dLo) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLo);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
function fmtKm(km) { return km < 10 ? km.toFixed(2) + ' KM' : km < 100 ? km.toFixed(1) + ' KM' : Math.round(km) + ' KM'; }
function drawMeasure() {
  if (!map) return;
  for (const m of measure.markers) m.remove();
  measure.markers = [];
  let cum = 0;
  measure.pts.forEach((p, i) => {
    if (i > 0) cum += havKm([measure.pts[i - 1].lat, measure.pts[i - 1].lon], [p.lat, p.lon]);
    const el = document.createElement('div');
    el.className = 'measure-pt';
    el.innerHTML = `<span class="measure-dot"></span><span class="measure-lab">${i === 0 ? 'START' : fmtKm(cum)}</span>`;
    measure.markers.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map));
  });
  const data = { type: 'Feature', geometry: { type: 'LineString', coordinates: measure.pts.length > 1 ? measure.pts.map(p => [p.lon, p.lat]) : [] }, properties: {} };
  const src = map.getSource('measure-line');
  if (src) src.setData(data);
  else if (measure.pts.length > 1) {
    map.addSource('measure-line', { type: 'geojson', data });
    map.addLayer({ id: 'measure-line', type: 'line', source: 'measure-line',
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#34E0C8', 'line-width': 2, 'line-opacity': 0.9 } });
  }
  const bar = $('measure-bar');
  if (bar) {
    if (!measure.active && !measure.pts.length) bar.hidden = true;
    else {
      const t = measureTotals();
      const mt = $('measure-text');
      if (mt) mt.textContent = !measure.pts.length ? 'Click the map to drop points · Esc clears'
        : measure.pts.length === 1 ? '1 POINT · click to extend the line'
        : `TOTAL ${fmtKm(t.total)} · LAST LEG ${fmtKm(t.last.km)} · BRG ${String(Math.round(t.last.brg)).padStart(3, '0')}° · ${measure.pts.length} PTS`;
      bar.hidden = false;
    }
  }
}
function addMeasurePoint(lon, lat) { measure.pts.push({ lon, lat }); drawMeasure(); }
function clearMeasure() { measure.pts = []; drawMeasure(); }
function setMeasureActive(v) {
  measure.active = !!v;
  if (!measure.active) clearMeasure();
  if (map) map.getCanvas().style.cursor = measure.active ? 'crosshair' : '';
  drawMeasure();
}
function wireMeasure() {
  if (measure.wired || !map) return;
  measure.wired = true;
  map.on('click', e => { if (measure.active) addMeasurePoint(e.lngLat.lng, e.lngLat.lat); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && measure.pts.length) clearMeasure(); });
  const wire = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  wire('measure-undo', () => { measure.pts.pop(); drawMeasure(); });
  wire('measure-clear', clearMeasure);
  wire('measure-done', () => { setMeasureActive(false); renderLayerControl(); });
}
window.BoardMeasure = { toggle: () => { setMeasureActive(!measure.active); renderLayerControl(); },
  setActive: v => { setMeasureActive(v); renderLayerControl(); }, add: addMeasurePoint, clear: clearMeasure,
  stats: () => { const t = measureTotals(); return { active: measure.active, points: measure.pts.length, totalKm: t.total, lastLeg: t.last }; } };

/* UI elevation pass: durations read like a consumer directions summary. */
function fmtDur(min) {
  if (min == null || isNaN(min)) return '—';
  min = Math.round(min);
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60), m = min % 60;
  return m ? h + ' h ' + m + ' min' : h + ' h';
}
function selectRoute(id, fit) {
  selectedRoute = selectedRoute === id ? null : id;
  /* A selection made on the map (line or label click) opens the PLANS
     door so the plan card is actually seen — the old always-visible
     panel showed it in place; the drawer must not swallow it. */
  if (selectedRoute && PANEL_DOORS.open !== 'plans') { PANEL_DOORS.open = 'plans'; renderLayerControl(); }
  renderMap(); renderRoutePanel();
  if (selectedRoute && fit && routeBounds[selectedRoute]) ciFitBounds(routeBounds[selectedRoute],
    { padding: { left: 270, top: 100, right: 280, bottom: 255 } });
}
/* ---------- No-flicker swaps (the operator, Note 7 — feed/panel half, 2026-12-29) ----------
   The snapshot re-renders this page every 90 s and every pan/zoom re-scopes
   the feed + panel. Wholesale innerHTML replacement made unchanged content
   repaint (the vanish-reappear flicker). Rule: current content stays until
   the replacement is ready, and a section whose new HTML is identical to
   what's on screen is never touched. setHTML/setText return true only when
   the DOM actually changed. */
function setHTML(el, html) {
  if (!el) return false;
  if (el.__ciHtml === html) return false;
  el.__ciHtml = html; el.innerHTML = html; return true;
}
function setText(el, txt) {
  if (!el) return false;
  if (el.__ciText === txt) return false;
  el.__ciText = txt; el.textContent = txt; return true;
}

/* ---------- Local feed composition (the operator, Note 8, 2026-12-29) ----------
   The feed is what's HAPPENING: events, alerts, closures, movements,
   weather. Standing catalog inventories — shelters, parks/POI, cameras,
   trails, OSM facility/energy/grid inventories, evac-route geometry, tide
   tables — are map layers and panel data, NOT feed material; mixed into
   the stream they turned the feed into a directory (his scroll-through:
   "Ranger station · 49 km", "Visitor center", shelter, shelter…). The
   classes below never enter boardFeedBase. Everything else (nws-local,
   iem-lsr, road-events, fires, seismic, local wires, FEMA declarations,
   river gauges, marine + airfield weather, air picture, NHC) is an event
   or a live observation and stays. */
const FEED_STANDING_CLS = new Set(['shelters', 'osm-parks', 'osm-trails', 'fl511-cams', 'tides',
  'osm-infra', 'osm-energy', 'osm-grid', 'osm-pipelines', 'osm-rail', 'evac-routes', 'evac-zones']);

function renderRoutePanel() {
  const s = current, plans = (s.routePlans || []).slice();
  // EMERGENCY ORDERING: when any plan is knocked out — or an evacuation
  // product is live for this circle — the panel stops being a list and
  // becomes an answer: shelter first, then the ways out that still work,
  // then the watched ones, the dead ones last (still shown, still red).
  const evacLive = (s.localItems || []).some(i => i.cls === 'nws-local' && /evacuation/i.test(i.title + ' ' + (i.summary || '')));
  const emergency = evacLive || plans.some(p => p.status === 'INVALIDATED');
  if (emergency) {
    const rank = p => p.kind === 'shelter' && p.status !== 'INVALIDATED' ? 0
      : p.status === 'VIABLE' ? 1 : p.status === 'AT RISK' ? 2 : p.status === 'NOT COMPUTED' ? 3 : 4;
    plans.sort((a, b) => rank(a) - rank(b) || ((a.card && a.card.durationMin) || 1e9) - ((b.card && b.card.durationMin) || 1e9));
  }
  if (setHTML($('route-rows'), (emergency ? '<div class="emerg-head">EMERGENCY MOVEMENT — SHELTER + OPEN EGRESS FIRST</div>' : '') + (plans.map(p => `
    <div class="route-row${selectedRoute === p.id ? ' sel' : ''}${selectedRoute && selectedRoute !== p.id ? ' dim' : ''}" data-id="${esc(p.id)}"><span class="route-name">${esc(p.name)}<span class="route-meta">${p.card ? fmtDur(p.card.durationMin) + ' · ' + p.card.distanceKm + ' km · to ' + esc(p.to.label || '') : esc(p.to.label || '')}</span></span>
    <span class="route-chip ${esc(p.status.replace(/ /g, ''))}">${esc(p.status)}</span></div>`).join('') || '<div class="cost-note">No route plans defined for this board.</div>')))
    for (const row of document.querySelectorAll('.route-row')) row.onclick = () => selectRoute(row.dataset.id, true);
  const card = $('route-card');
  const p = plans.find(x => x.id === selectedRoute);
  if (!p) { setHTML(card, '<div class="cost-note">Routes are drawn on the map. Select one — here or by its line — for chokepoints, gauges, fuel and medical along it, and what knocks it out.</div>'); return; }
  if (!p.card) { setHTML(card, `<div class="rc-top"><span class="route-chip ${esc(p.status.replace(/ /g, ''))}">${esc(p.status)}</span></div><div class="rc-title">${esc(p.name)}</div><div class="rc-reason">${esc(p.statusReason || '')}</div>`); return; }
  const c = p.card;
  setHTML(card, `<div class="rc-top"><span class="route-chip ${esc(p.status.replace(/ /g, ''))}">${esc(p.status)}</span><span class="rc-pre">PRECOMPUTED ${new Date(c.computedAt).toLocaleDateString().toUpperCase()} · ${esc(String(c.engine).toUpperCase())}</span></div>
    <div class="rc-title">${esc(p.name)}</div>
    <div class="rc-big"><span class="rc-dur">${fmtDur(c.durationMin)}</span><span class="rc-dist">${c.distanceKm} km drive</span></div>
    ${p.statusReason ? `<div class="rc-reason">${esc(p.statusReason)}</div>` : ''}
    <div class="rc-facts">
      <div class="rc-fact"><span>Chokepoints · water crossings</span><p>${c.chokepoints.length ? c.chokepoints.map(x => esc(x.title)).join('; ') : 'None in OSM inventory within 400 m — white diamonds on the map'}</p></div>
      <div class="rc-fact"><span>Gauges watching this route</span><p>${c.gaugesOnRoute.length ? c.gaugesOnRoute.map(x => esc(x.title) + (x.stageFt != null ? ' — ' + x.stageFt.toFixed(2) + ' ft' + (x.floodStageFt != null ? ' (flood stage ' + x.floodStageFt + ' ft)' : '') : '')).join('; ') : 'None within 5 km'}</p></div>
      <div class="rc-fact"><span>Fuel along route</span><p>${c.fuelAlong.count} station(s) within 1.2 km${c.fuelAlong.nearest.length ? ' — ' + c.fuelAlong.nearest.map(esc).join('; ') : ''}</p>${c.fuelNote ? `<p class="rc-note">${esc(c.fuelNote)}</p>` : ''}</div>
      <div class="rc-fact"><span>Medical along route</span><p>${c.medicalAlong.length ? c.medicalAlong.map(esc).join('; ') : 'None within 2.5 km'}</p></div>
      ${c.contraflow ? `<div class="rc-fact"><span>Contraflow / shoulder-use plan</span><p>${esc(c.contraflow.corridor)} — ${esc(c.contraflow.plan)} (${esc(c.contraflow.source)}). ${esc(c.contraflow.activationNote || 'Activation is never inferred.')}</p></div>` : ''}
      ${c.shelter ? `<div class="rc-fact"><span>Shelter at the end of this route</span><p>${esc(c.shelter.name)} · capacity ${c.shelter.capacity != null ? Number(c.shelter.capacity).toLocaleString('en-US') + ' (published)' : 'not published'} · pets ${c.shelter.pets === true ? 'accepted (published)' : c.shelter.pets === false ? 'not accepted (published)' : 'policy not published'} · status ${esc(c.shelter.status || 'listed')}</p></div>` : ''}
    </div>
    ${c.segmentFlags && c.segmentFlags.length ? `<div class="rc-sec risk">Segment flags — live hazards on the line</div><ul>${c.segmentFlags.map(f => `<li><b>${esc(f.flag)}</b> at km ${f.atKm} — ${esc(f.reason)}</li>`).join('')}</ul>` : ''}
    <div class="rc-sec">What knocks it out</div>
    <ul>${c.invalidIf.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    ${p.risks && p.risks.length ? `<div class="rc-sec risk">Active risks</div><ul>${p.risks.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`);
}

/* EVACUATION block (density column): the board center's own zone, stated
   from the published polygon that contains it (snapshot.evacZone), plus
   the shelter picture. Absence is stated, never smoothed over. */
function renderEvacPanel(s) {
  const el = $('evac-rows'); if (!el) return;
  const rows = [];
  const z = s.evacZone;
  const hasZones = (s.classes || []).some(c => c.cls === 'evac-zones');
  if (z && z.zone) rows.push(`<div class="airspace-line lvl-advisory">Board center: <b>ZONE ${esc(z.zone)}</b>${z.county ? ' — ' + esc(z.county) + ' County' : ''}</div><div class="cost-note">Evacuation orders for this zone are issued by ${esc(z.issuer || (z.county ? z.county + ' County emergency management' : 'the county'))}. Zone read from the published polygon covering the center.</div>`);
  else if (hasZones) rows.push('<div class="cost-note">No published evacuation zone covers the board center.</div>');
  const shelters = (s.localItems || []).filter(i => i.cls === 'shelters');
  if (shelters.length) {
    const near = shelters.slice().sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9))[0];
    rows.push(`<div class="density-row"><span>Published shelters in circle</span><span class="mono">${shelters.length}</span></div><div class="cost-note">Nearest: ${esc(near.title)}${near.distanceKm != null ? ' · ' + near.distanceKm + ' km' : ''} — carried as the shelter objective in the route plans.</div>`);
  }
  const er = s.layers && s.layers['evac-routes'];
  if (er) rows.push(`<div class="density-row"><span>Official evac-route segments</span><span class="mono">${(er.features || []).length}</span></div>`);
  if (!rows.length) rows.push('<div class="cost-note">No evacuation data published for this board\'s area in open GIS — a named gap, not an estimate.</div>');
  setHTML(el, rows.join(''));
}

/* ---------- Viewport-aware local feed (the operator, 2026-12-29) ----------
   Same law as the home Intel feed, over the board's own items, and FULLY
   AUTOMATIC (the operator, Dec 29 evening — the FOLLOW MAP / BOARD toggle
   buttons were removed by his direct order; no manual mode switching,
   ever): the feed follows the map viewport (deep zoom = the 50-100 km
   bubble, mid zoom = the visible region, full zoom-out = the whole
   board). The one anchor: selecting a REGION at the top re-anchors the
   feed to that region — until the user's first direct map gesture
   (drag / wheel / touch-drag), which releases the anchor and the feed
   follows the viewport again. Scope math lives in feed-scope.js.
   Board items carry no watchlist/alert system, so nothing is exempt here —
   but location-less items get the same visible count + peek treatment.
   ORDER (digestibility, lane F1 2027-01-01): the partition law's
   exemption now runs on the board's own existing importance signal —
   severity. critical / high items are PINNED above the chronological
   stream (in-scope or not, location or not) and carry a visible PINNED
   tag; everything else keeps snapshot time order, and location-less
   non-exempt items keep the count + peek treatment. No new ranking is
   invented: severity is the signal the rows already render as chips,
   and time order inside each group is untouched. */
let boardFeedBase = [], boardFeedShown = [];
/* S-2 fallback state (Fix Lane 2, 2027-01-01 — Lane 1's diagnosis): a
   board whose snapshot carries NO local event items (New York's
   localItems is empty in the demo capture; Rotterdam's ~2,400 are all
   standing classes the feed excludes by design) would show a forever-
   empty LOCAL FEED. When the local base is empty, the column falls
   back to the wider /api/events stream — real events, scope-filtered
   by the same partition — and says so on the count line. The fallback
   never replaces a non-empty local base. */
let boardFeedFallback = null; /* null | 'events' */
let boardFeedFallbackFor = null; /* board id the fallback was fetched for */
let boardFeedFallbackPending = false;
async function loadFeedFallback(boardId){
  if (boardFeedFallbackPending) return;
  if (boardFeedFallbackFor === boardId && boardFeedFallback === 'events') return;
  boardFeedFallbackFor = boardId;
  boardFeedFallbackPending = true;
  try {
    const r = await fetch('/api/events');
    if (!r.ok) return;
    const j = await r.json();
    const evs = (j && (j.events || j.items)) || [];
    if (!current || !current.board || current.board.id !== boardId) return; /* switched away meanwhile */
    if (boardFeedBase.length) return; /* local base arrived meanwhile — it wins */
    const mapped = [];
    for (const ev of evs) {
      if (!ev || !ev.title) continue;
      mapped.push({ id: ev.id, cls: ev.domain || 'event', title: ev.title, summary: ev.summary || '',
        severity: ev.severity || 'info', time: ev.time, lat: ev.lat, lon: ev.lon, source: ev.source || '' });
    }
    if (!mapped.length) return;
    boardFeedBase = mapped;
    boardFeedFallback = 'events';
    renderLocalFeed(true);
  } catch { /* fallback failed — the honest empty message below stands */ }
  finally { boardFeedFallbackPending = false; }
}
try { localStorage.removeItem('ci-board-feed-mode'); } catch (_) {} /* the old persisted toggle mode is deleted, never read again */
const boardFeedScope = {
  regionReleased: false, /* true once a map gesture releases the region anchor */
  peekWire: false, scope: { mode: 'global' }, sig: 'global', places: null, timer: null,
};
/* Region anchor control (regions.js calls anchorRegion on enter). The
   feed defers to the region only while anchored. */
function regionFeedAnchored(){
  return !!(window.CIRegions && window.CIRegions.feedActive()) && !boardFeedScope.regionReleased;
}
function anchorRegionFeed(){
  boardFeedScope.regionReleased = false;
  updateBoardFeedChip(); renderLocalFeed(true);
}
function releaseRegionFeedAnchor(){
  if (!window.CIRegions || !window.CIRegions.feedActive() || boardFeedScope.regionReleased) return;
  boardFeedScope.regionReleased = true;
  syncBoardFeedScope();
  updateBoardFeedChip(); renderLocalFeed(true);
}
function boardViewport(){
  if (!map || !window.FeedScope) return null;
  try { const b = map.getBounds(); return FeedScope.viewportFromBounds(b.getWest(), b.getSouth(), b.getEast(), b.getNorth()); } catch (e) { return null; }
}
function syncBoardFeedScope(){
  const vp = boardViewport(); if (!vp) return;
  boardFeedScope.scope = FeedScope.computeScope(vp);
  boardFeedScope.sig = FeedScope.scopeSignature(boardFeedScope.scope);
}
function scheduleBoardFeedScope(){
  clearTimeout(boardFeedScope.timer);
  boardFeedScope.timer = setTimeout(() => {
    if (!window.FeedScope) return;
    const before = boardFeedScope.sig;
    syncBoardFeedScope();
    if (boardFeedScope.sig !== before) renderLocalFeed(true); else updateBoardFeedChip();
    schedulePanelView(); /* Note 10: the right panel re-scopes in the same move-end beat */
  }, 300);
}
function updateBoardFeedChip(){
  const chip = $('bf-scope-chip'); if (!chip) return;
  /* Pure label — it names the effective scope, it is not a control. */
  if (regionFeedAnchored()) { window.CIRegions.renderChip(); return; } /* region anchor owns the chip while it holds (Lane R) */
  if (!window.FeedScope || boardFeedScope.scope.mode === 'global'){ chip.textContent = 'Feed: Whole board'; return; }
  chip.textContent = 'Feed: ' + FeedScope.nameScope(boardFeedScope.scope, boardFeedScope.places);
}
function feedRowKey(it){ return it.id != null ? 'id:' + it.id : 't:' + (it.cls || '') + '|' + (it.title || '') + '|' + (it.time || ''); }
function feedRowHTML(it, pinned){
  return `<div class="feed-meta"><span class="feed-chip sev-${esc(it.severity)}">${esc(it.cls)}</span><span>${esc(ago(it.time))}</span>${it.distanceKm != null ? `<span>${it.distanceKm} km</span>` : ''}${pinned ? '<span class="feed-pin">PINNED · TOP SIGNAL</span>' : ''}</div>
      <div class="feed-title">${esc(it.title)}</div>
      <div class="feed-sub">${esc((it.summary || '').slice(0, 110))}</div>`;
}
/* Keyed reconciliation (Note 7): a row that survives a re-render keeps its
   DOM node — no repaint, no flicker; only new rows are built, only changed
   rows are re-filled, only departed rows are removed. Order is restored by
   moving the surviving nodes through one fragment append.
   Keys are NOT assumed unique: the server truncates some item ids (every
   wire story from one outlet shares an id), so existing children are kept
   as a per-key QUEUE — each render row consumes one queued node, and any
   node left unconsumed is removed. A reused node whose content differs is
   simply re-filled, so duplicates can never strand stale rows. */
function reconcileFeedRows(container, rows){
  if (!container) return;
  const byKey = new Map();
  for (const el of [...container.children]) {
    if (el.dataset && el.dataset.k != null) {
      if (!byKey.has(el.dataset.k)) byKey.set(el.dataset.k, []);
      byKey.get(el.dataset.k).push(el);
    }
  }
  const frag = document.createDocumentFragment();
  rows.forEach((r, i) => {
    const q = byKey.get(r.key);
    let el = q && q.length ? q.shift() : null;
    if (el) { if (el.__ciHtml !== r.html) { el.innerHTML = r.html; el.__ciHtml = r.html; } }
    else {
      el = document.createElement('div');
      el.className = 'feed-row'; el.dataset.k = r.key; el.innerHTML = r.html; el.__ciHtml = r.html;
    }
    el.dataset.i = i;
    frag.appendChild(el);
  });
  for (const q of byKey.values()) for (const el of q) el.remove(); /* unconsumed = departed */
  for (const el of [...container.children]) if (!el.dataset || el.dataset.k == null) el.remove(); /* legacy non-keyed children */
  container.appendChild(frag);
}
function renderLocalFeed(preserveScroll){
  if (regionFeedAnchored()) { window.CIRegions.renderFeed(); return; } /* region anchor owns the feed column while it holds (Lane R) */
  const col = $('feed-col'); const prev = preserveScroll && col ? col.scrollTop : null;
  const scope = boardFeedScope.scope;
  const items = boardFeedBase.map(it => ({ row: it, coords: it.lat != null && it.lon != null ? [{ lat: it.lat, lon: it.lon }] : [], exempt: it.severity === 'critical' || it.severity === 'high' }));
  let shownItems, wireItems = [], pinnedItems = [];
  if (!window.FeedScope || scope.mode === 'global') {
    pinnedItems = items.filter(x => x.exempt);
    shownItems = [...pinnedItems, ...items.filter(x => !x.exempt)];
  }
  else {
    const part = FeedScope.partitionItems(items, scope);
    pinnedItems = part.pinned;
    shownItems = [...part.pinned, ...part.main]; wireItems = part.wire;
  }
  const pinnedSet = new Set(pinnedItems.map(x => x.row));
  const wireBtn = $('bf-wire');
  if (wireBtn){
    if (scope.mode !== 'global' && wireItems.length){
      wireBtn.hidden = false;
      wireBtn.textContent = boardFeedScope.peekWire
        ? `· showing ${wireItems.length} item${wireItems.length === 1 ? '' : 's'} without location — tap to hide`
        : `· ${wireItems.length} item${wireItems.length === 1 ? '' : 's'} without location hidden — tap to peek`;
    } else wireBtn.hidden = true;
  }
  const renderList = (scope.mode !== 'global' && boardFeedScope.peekWire) ? [...shownItems, ...wireItems] : shownItems;
  boardFeedShown = renderList.map(x => x.row);
  setText($('feed-count'), String(shownItems.length));
  /* Feed freshness stamp (2026-12-31, S1 / RC-3): the feed column never
     showed the age of the board snapshot it renders. Stamp the snapshot's
     own asOf next to the count — the payload's real time, never "now". */
  {
    const fc = $('feed-count');
    if (fc && current && current.asOf) {
      const d = new Date(current.asOf);
      if (!isNaN(d)) {
        /* Idempotent (F1 QA, 2027-01-01): setText is change-guarded, so
           an unchanged count never resets this element and the stamp
           stacked once per render ("· DATA AS OF … · DATA AS OF …" in
           the F1 frame). Strip any prior stamp before appending. */
        fc.textContent = fc.textContent.replace(/ · DATA AS OF .*$/, '') +
          ' · DATA AS OF ' + d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).toUpperCase();
      }
    }
    /* S-2 fallback label (Fix Lane 2): when the rows below come from
       the wider event stream because the board's own feed was empty,
       the count line says so — never present another stream's rows as
       the board's local feed. Stripped and re-appended each render,
       same idempotence discipline as the stamp above. */
    if (fc && boardFeedFallback === 'events') {
      fc.textContent = fc.textContent.replace(/ · WIDER EVENT FEED.*$/, '') +
        ' · WIDER EVENT FEED — THIS BOARD\u2019S OWN FEED IS EMPTY IN THIS SNAPSHOT';
    }
  }
  /* Occurrence-suffixed keys: server ids are not unique (truncated wire
     ids repeat per outlet), so the Nth row sharing a base key gets #N —
     stable across renders while the item order is stable. */
  const keyCount = new Map();
  const rows = boardFeedShown.slice(0, 80).map(it => {
    const base = feedRowKey(it); const n = keyCount.get(base) || 0; keyCount.set(base, n + 1);
    return { key: base + '#' + n, html: feedRowHTML(it, pinnedSet.has(it)) };
  });
  if (!rows.length) {
    /* Honest empty states (Note 8): a quiet board says so; a quiet view
       says how much is happening elsewhere on the board. Never padded. */
    const msg = !boardFeedBase.length
      /* R1 (2027-01-01): scoped wording, same fix as alert-bar.js — this
         empty state is about the board's EVENT FEED, not source health;
         the top strip reports sources separately and the two must not
         read as contradicting each other.
         S-2 (Fix Lane 2): the message now also says WHY when the why is
         known — the board snapshot itself carries no local event items
         (and the wider-event fallback found nothing either). */
      ? 'No events in this board\u2019s feed right now — this board\u2019s snapshot carries no local event items.'
      : `Nothing happening in this view right now. ${boardFeedBase.length} event${boardFeedBase.length === 1 ? '' : 's'} elsewhere on this board. Zoom out or move the map. The feed follows it.`;
    rows.push({ key: '__empty__', html: `<div class="feed-title" style="color:var(--dim)">${msg}</div>` });
  }
  reconcileFeedRows($('feed-rows'), rows);
  if (prev != null && col) col.scrollTop = prev;
  updateBoardFeedChip();
}
(function initBoardFeedScope(){
  const w = $('bf-wire');
  if (w) w.addEventListener('click', () => { boardFeedScope.peekWire = !boardFeedScope.peekWire; renderLocalFeed(true); });
  /* Click-to-fly survives reconciliation: one delegated listener, rows
     carry their index into boardFeedShown (Note 8: the mechanic stays,
     attached to events). */
  const rowsEl = $('feed-rows');
  if (rowsEl) rowsEl.addEventListener('click', ev => {
    const row = ev.target.closest('.feed-row');
    if (!row || row.dataset.i == null || !map) return;
    const it = boardFeedShown[Number(row.dataset.i)];
    if (it && window.CIWatch) CIWatch.log(it.severity === 'critical' || it.severity === 'high' ? 'alert' : 'feed', {
      title: it.title || 'Feed item viewed',
      source: it.source || it.cls || '', note: 'VIEWED FROM FEED',
      lat: it.lat != null ? it.lat : null, lon: it.lon != null ? it.lon : null,
    });
    if (it && it.lat != null) {
      /* No-void jumps: while the feed is region-anchored its rows can sit
         continents from the camera — gate the flight like every other
         far jump. Viewport-scoped rows are near by construction and the
         gate's prefetch is a fast local no-op for them. */
      /* M3: the one eased helper — it hands far jumps to the jump gate
         itself and scales duration by distance (was: gated call with a
         fixed 700 ms for every distance). */
      ciFlyTo({ center: [it.lon, it.lat], zoom: Math.max(map.getZoom(), 9) });
    }
  });
  if (window.FeedScope) fetch('/assets/places-lite.json').then(r => r.json()).then(j => { boardFeedScope.places = j; updateBoardFeedChip(); }).catch(() => {});
  updateBoardFeedChip();
})();
window.__crucixBoardFeedScope = { state: boardFeedScope, refresh: scheduleBoardFeedScope, sync: syncBoardFeedScope, anchorRegion: anchorRegionFeed, releaseRegion: releaseRegionFeedAnchor, regionAnchored: regionFeedAnchored }; /* QA hook — no setMode: there is no mode anymore (the operator, Dec 29 evening) */
window.__crucixLayers = { vis, manualVis, ZOOM_MIN }; /* QA hook (Lane R): layer defaults + explicit-toggle state, asserted by the toggle proof pass */

/* ---------- Right panel follows the map (the operator, Note 10, 2026-12-29) ----------
   The density column describes the area being VIEWED, not only the board's
   home circle: on pan/zoom it re-derives for the view center + scope radius
   in the same move-end beat as the feed re-scope (scheduleBoardFeedScope
   calls schedulePanelView). Sections: SUN (view center, instant), AIRSPACE
   (/api/airspace/at at the view center), RADIO (/api/radio/near at the
   view center), TV (channels for the country under the view center —
   point-in-polygon over the same countries.geojson the server uses),
   EVAC/DENSITY view strip (snapshot items inside the live scope).
   Swap law (Note 7): a section keeps its current content until its
   replacement has actually arrived, then swaps only if changed — a failed
   or slow fetch never blanks a section. Board artifacts that cannot
   re-derive for an arbitrary view (precomputed route plans, sweep cost)
   stay board-scoped; their headers already say so. While the view refresh
   owns a section (panelView.active), renderAll's board-basis renderers
   stand down for it; a board switch re-derives it for the new board. */
const panelView = { active: false, boardId: null, sig: null, bcBoardSig: null, gen: 0 };
/* MEDIA six-grid (fidelity restoration R-B, ledger #10): the last
   in-view radio + TV lists rendered below, mirrored into the MEDIA
   panel's lead grid (#media-grid-mount) by broadcast.js — the grid and
   the lists are fed by the same records, so they can never disagree. */
const mediaGridState = { radio: [], tv: [] };
function updateMediaGrid() {
  const mount = $('media-grid-mount');
  if (mount && window.CIBroadcast && window.CIBroadcast.renderMediaGrid) {
    window.CIBroadcast.renderMediaGrid(mount, mediaGridState);
  }
}
/* When the panel changes hands (board switch), the
   board-basis renderers write some sections directly, bypassing the
   change-guards — clear the guards' memory so the next view-basis write
   is never wrongly skipped as "unchanged". */
function clearPanelViewCaches(){
  for (const id of ['sun-rows', 'airspace-rows']) { const el = $(id); if (el) el.__ciHtml = null; }
  for (const id of ['bc-board-radio', 'bc-board-tv']) { const el = $(id); if (el) el.__bcKey = null; }
}
let countriesGeoCache = null;
function loadCountriesGeo(){
  if (!countriesGeoCache) countriesGeoCache = fetch('/assets/countries.geojson').then(r => r.json()).then(j => {
    const feats = j.features || [];
    for (const f of feats) { /* bbox prefilter, computed once */
      let w = 180, s = 90, e = -180, n = -90;
      const walk = c => { if (typeof c[0] === 'number') { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; } else for (const x of c) walk(x); };
      if (f.geometry) walk(f.geometry.coordinates);
      f.__bb = [w, s, e, n];
    }
    return feats;
  }).catch(() => []);
  return countriesGeoCache;
}
function pipRing(lon, lat, ring){
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
/* Nearest-border distance (km, equirectangular approximation) from a
   point to a polygon ring segment — the P-4 fallback metric below. */
function distToSegKm(px, py, ax, ay, bx, by){
  const kx = 111.32 * Math.cos(py * Math.PI / 180), ky = 110.57;
  const X = v => v * kx, Y = v => v * ky;
  const dx = X(bx - ax), dy = Y(by - ay);
  const L2 = dx * dx + dy * dy;
  let t = L2 ? ((X(px - ax)) * dx + (Y(py - ay)) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const ex = X(px - ax) - t * dx, ey = Y(py - ay) - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
}
/* Nearest country whose border passes within maxKm of the point. */
function nearestCountry(features, lat, lon, maxKm){
  let best = null, bd = maxKm;
  for (const f of features) {
    const bb = f.__bb; if (bb && (lon < bb[0] - 2 || lon > bb[2] + 2 || lat < bb[1] - 2 || lat > bb[3] + 2)) continue;
    const g = f.geometry; if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) for (const ring of poly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const d = distToSegKm(lon, lat, ring[j][0], ring[j][1], ring[i][0], ring[i][1]);
        if (d < bd) { bd = d; best = f; }
      }
    }
  }
  return best ? ((best.properties && best.properties.name) || null) : null;
}
function countryAtPoint(features, lat, lon){
  for (const f of features) {
    const bb = f.__bb; if (bb && (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3])) continue;
    const g = f.geometry; if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      if (!poly.length || !pipRing(lon, lat, poly[0])) continue;
      let inHole = false;
      for (let h = 1; h < poly.length; h++) if (pipRing(lon, lat, poly[h])) { inHole = true; break; }
      if (!inHole) return (f.properties && f.properties.name) || null;
    }
  }
  /* Nearest-country fallback (Fix Lane 2, 2027-01-01 — Lane 1's P-4):
     countries.geojson is a SIMPLIFIED polygon set, and its US polygon
     does not contain the New York board centre (coastline detail was
     simplified away), so a pure point-in-polygon test resolved NYC to
     "no country" — and the TV surfaces read that as open water. When
     the strict test misses, the country whose border passes nearest
     the point wins, within a sane 150 km: a centre on a simplified-away
     coastline resolves to its real country, while genuinely open
     ocean (nothing within 150 km) still honestly returns null. */
  return nearestCountry(features, lat, lon, 150);
}
function viewScopeInfo(){
  if (!map) return null;
  const c = map.getCenter();
  const sc = boardFeedScope.scope;
  let radiusKm;
  if (sc && sc.mode === 'circle') radiusKm = sc.radiusKm;
  else if (sc && sc.mode === 'bbox') { const b = map.getBounds(); radiusKm = Math.round(FeedScope.haversineKm(b.getSouth(), b.getWest(), b.getNorth(), b.getEast()) / 2); }
  else radiusKm = current ? current.board.radiusKm : 500;
  return { lat: c.lat, lon: c.lng, radiusKm: Math.max(25, radiusKm || 25), scope: sc };
}
function schedulePanelView(){ refreshPanelForView(); }
function refreshPanelForView(){
  if (!map || !current) return;
  /* No modes anymore (the operator, Dec 29 evening): the panel always follows
     the view, exactly like the feed. There is no whole-board hand-back. */
  const v = viewScopeInfo(); if (!v) return;
  const sig = v.lat.toFixed(3) + '|' + v.lon.toFixed(3) + '|' + v.radiusKm + '|' + (current.board && current.board.id);
  if (sig === panelView.sig) { return; }
  panelView.sig = sig; panelView.active = true;
  const gen = ++panelView.gen;
  renderSunFor(v.lat, v.lon);
  refreshAirspaceForView(v, gen);
  refreshRadioForView(v, gen);
  refreshTvForView(v, gen);
}
function renderSunFor(lat, lon){
  const el = $('sun-rows'); if (!el) return;
  if (!window.CISolar) { setHTML(el, '<div class="cost-note">Sun times unavailable (solar math not loaded).</div>'); return; }
  const st = window.CISolar.sunTimes(lat, lon, new Date());
  if (st.polar) { setHTML(el, `<div class="cost-note">${st.polar === 'day' ? 'Polar day — the sun does not set today at this latitude.' : 'Polar night — the sun does not rise today at this latitude.'}</div>`); return; }
  const tf = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dl = Math.floor(st.dayLengthMin / 60) + ' h ' + String(st.dayLengthMin % 60).padStart(2, '0') + ' m';
  setHTML(el, `<div class="density-row"><span>Sunrise</span><span class="mono">${tf(st.sunrise)}</span></div>` +
    `<div class="density-row"><span>Sunset</span><span class="mono">${tf(st.sunset)}</span></div>` +
    `<div class="cost-note">Day length ${dl} · for the view center · computed (NOAA solar math), not fetched</div>`);
}
async function refreshAirspaceForView(v, gen){
  const el = $('airspace-rows'); if (!el) return;
  try {
    const at = await fetch(`/api/airspace/at?lat=${v.lat}&lon=${v.lon}&radiusKm=${Math.min(2000, Math.max(25, v.radiusKm))}`).then(r => r.json());
    if (gen !== panelView.gen) return; /* a newer view already owns the panel */
    const areas = at.areas || [], temps = at.temporary || [];
    if (!areas.length && !temps.length) { setHTML(el, '<div class="cost-note">No published airspace restrictions over the view center.</div>'); return; }
    setHTML(el, areas.map(a => `
        <div class="airspace-line lvl-${esc(a.level)}">Airspace above the view center: <b>${a.level === 'prohibited' ? 'PROHIBITED' : 'ADVISORY'}</b> — ${esc(a.country)}</div>
        <div class="cost-note">${esc((a.authorities || []).join(' · '))}${a.since ? ' · since ' + esc(a.sinceNote || a.since) : ''}</div>
        <div class="cost-note">${esc(a.reason || '')}</div>`).join('') +
      temps.map(t => `<div class="airspace-line lvl-temporary">Temporary restriction: ${esc(t.title || 'FAA TFR')}${t.notamEnd ? ' — until ' + esc(String(t.notamEnd).slice(0, 16).replace('T', ' ')) + ' UTC' : ''}</div>`).join(''));
  } catch { /* hold current content — a failed fetch never blanks the section */ }
}
function bcBoardRow(rec, meta, imgSrc, playLabel, onPlay){
  const row = document.createElement('div');
  row.className = 'bc-board-row';
  row.innerHTML = (imgSrc ? `<img src="${esc(imgSrc)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '') +
    `<span class="bc-board-main"><span class="bc-board-name">${esc(rec.name)}</span><br><span class="bc-board-meta">${esc(meta)}</span></span>`;
  if (rec.play === 'dead') {
    // Health-dead (lane M2): the row stays for the record but carries
    // NO play control — never a dead play button.
    const tag = document.createElement('span');
    tag.className = 'bc-board-dead'; tag.textContent = 'STREAM OFFLINE';
    row.appendChild(tag);
  } else {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'bc-board-play'; btn.textContent = playLabel;
    btn.addEventListener('click', onPlay);
    row.appendChild(btn);
  }
  return row;
}
function renderRadioBlock(el, radio, basis){
  if (!el) return;
  const stations = (radio && radio.stations) || [];
  const key = basis.kind + '|' + basis.radiusKm + '|' + (radio && radio.total) + '|' + stations.map(x => x.id).join(',');
  if (el.__bcKey === key) return; /* unchanged — keep DOM + listeners */
  mediaGridState.radio = stations; updateMediaGrid();
  el.__bcKey = key;
  if (!window.CIBroadcast) { el.innerHTML = '<div class="cost-note">Broadcast player not loaded.</div>'; return; }
  if (!stations.length) {
    el.innerHTML = `<div class="cost-note">No geo-located stations within ${basis.radiusKm} km${basis.kind === 'view' ? ' of the view center' : ''} in the current catalog.</div>`;
    return;
  }
  el.innerHTML = '';
  const scroll = document.createElement('div');
  scroll.className = 'bc-board-scroll';
  stations.forEach(st => {
    const meta = [st.state || st.country, st.language, st.bitrate ? st.bitrate + ' kbps' : '', st.distanceKm != null ? st.distanceKm + ' km' : ''].filter(Boolean).join(' · ');
    scroll.appendChild(bcBoardRow(st, meta, st.favicon, '▶ PLAY', () => window.CIBroadcast.playRadio(st, stations)));
  });
  el.appendChild(scroll);
  const note = document.createElement('div');
  note.className = 'cost-note';
  note.textContent = basis.kind === 'view'
    ? `${radio.total} geo-located station${radio.total === 1 ? '' : 's'} within ${basis.radiusKm} km of the view center (Radio Browser catalog) — showing ${stations.length} of ${radio.total}; the list above scrolls to the last one.`
    : `${radio.total} geo-located station${radio.total === 1 ? '' : 's'} within ${basis.radiusKm} km (Radio Browser catalog) — showing ${stations.length} of ${radio.total}; the list above scrolls to the last one. Stations without published coordinates are in the parent LISTEN search.`;
  el.appendChild(note);
}
function renderTvBlock(el, tv, basis){
  if (!el) return;
  const chans = (tv && tv.channels) || [];
  const key = basis.kind + '|' + (basis.country || '') + '|' + (tv && tv.total) + '|' + chans.map(x => x.name).join(',');
  if (el.__bcKey === key) return;
  el.__bcKey = key;
  mediaGridState.tv = chans; updateMediaGrid();
  if (!window.CIBroadcast) { el.innerHTML = '<div class="cost-note">Broadcast player not loaded.</div>'; return; }
  if (!basis.country) {
    el.innerHTML = '<div class="cost-note">No country under the view center — TV channels are catalogued by country, so open water has no channel list.</div>';
    return;
  }
  if (!chans.length) {
    el.innerHTML = `<div class="cost-note">No TV channels for ${esc(basis.country)} in the current catalog.</div>`;
    return;
  }
  el.innerHTML = '';
  const scroll = document.createElement('div');
  scroll.className = 'bc-board-scroll';
  chans.forEach(ch => {
    const meta = [ch.country, (ch.categories || []).slice(0, 3).join(' · '), ch.news ? 'NEWS' : ''].filter(Boolean).join(' · ');
    scroll.appendChild(bcBoardRow(ch, meta, ch.logo, '▶ WATCH', () => window.CIBroadcast.playTv(ch)));
  });
  el.appendChild(scroll);
  const note = document.createElement('div');
  note.className = 'cost-note';
  note.textContent = basis.kind === 'view'
    ? `${tv.total} channel${tv.total === 1 ? '' : 's'} for ${basis.country} in the TV catalog${tv.news ? ` · ${tv.news} news` : ''} (iptv-org) — showing ${chans.length} of ${tv.total}; the list above scrolls to the last one. Country matched at the view center (country geometry).`
    : `${tv.total} channel${tv.total === 1 ? '' : 's'} for ${basis.country} in the TV catalog${tv.news ? ` · ${tv.news} news` : ''} (iptv-org) — showing ${chans.length} of ${tv.total}; the list above scrolls to the last one. Country matched at the board center${basis.countryVia ? ' via ' + basis.countryVia : ''}.`;
  el.appendChild(note);
}
async function refreshRadioForView(v, gen){
  const el = $('bc-board-radio'); if (!el) return;
  // LISTEN radius floor 50 km (lane M2): a 25 km board circle starved
  // sparser regions (Rotterdam 44 stations at 25 km vs 89 at 50 km);
  // the floor widens the ear, not the board. Full result set, no
  // silent top-N: the block scrolls internally (bc-board-scroll).
  const km = Math.min(1000, Math.max(50, Math.round(v.radiusKm)));
  try {
    const j = await fetch(`/api/radio/near?lat=${v.lat}&lon=${v.lon}&km=${km}&limit=500`).then(r => r.json());
    if (gen !== panelView.gen) return;
    renderRadioBlock(el, { total: j.matched != null ? j.matched : (j.stations || []).length, stations: j.stations || [] }, { kind: 'view', radiusKm: km });
  } catch { /* hold current content */ }
}
async function refreshTvForView(v, gen){
  const el = $('bc-board-tv'); if (!el) return;
  try {
    const feats = await loadCountriesGeo();
    if (gen !== panelView.gen) return;
    if (!feats.length) return; /* geometry failed to load — hold current content rather than claim open water */
    const country = countryAtPoint(feats, v.lat, v.lon);
    if (!country) { renderTvBlock(el, null, { kind: 'view', country: null }); return; }
    const j = await fetch(`/api/tv?country=${encodeURIComponent(country)}&limit=2000`).then(r => r.json());
    if (gen !== panelView.gen) return;
    const recs = j.records || [];
    const channels = [...recs].sort((a, b) => ((b.news ? 1 : 0) - (a.news ? 1 : 0)) || String(a.name).localeCompare(String(b.name)));
    renderTvBlock(el, { total: j.matched != null ? j.matched : recs.length, news: recs.filter(r => r.news).length, channels }, { kind: 'view', country });
  } catch { /* hold current content */ }
}
/* The density strip that used to render here (in-view locally-native
   figures into #density-view) was REMOVED with the rest of the density
   display (the operator, 2026-12-29 — standing exclusion; see board.html).
   Its shelter figures survive in the EVACUATION section. */
window.__crucixPanelView = { state: panelView, refresh: refreshPanelForView }; /* QA hook */

async function renderAll() {
  const s = current, b = s.board;
  await ensureMap(b);
  // Note 10 ownership: a board switch hands the right panel back to the
  // board-basis renderers below; the view-basis refresh re-takes it on the
  // framed move-end that follows.
  if (panelView.boardId !== b.id) { panelView.boardId = b.id; panelView.active = false; panelView.sig = null; panelView.bcBoardSig = null; clearPanelViewCaches(); }
  // Board switch can cross a tileset boundary — repoint the base.
  try { const want = tilesetFor(b);
    const src = map.getSource('basemap');
    if (src && src.url !== want && src.setUrl) src.setUrl(want); } catch {}
  // Global infrastructure catalog for this board's circle (once per board).
  if (infraBoardKey !== b.id) { infraBoardKey = b.id; infraItems = []; fetchInfra(b); }
  if (sitesBoardKey !== b.id) { sitesBoardKey = b.id; sitesData = { ancient: [], military: [], science: [], bunkers: [], universities: [], wrecks: [], unesco: [], archaeology: [] }; fetchSites(b); }
  if (energyBoardKey !== b.id) { energyBoardKey = b.id; fetchEnergy(b); }
  if (humBoardKey !== b.id) { humBoardKey = b.id; humData = { camps: [] }; fetchHumanitarian(b); }
  if (lmBoardKey !== b.id) { lmBoardKey = b.id; lmData = { records: [] }; fetchLandmarks(b); }
  let framedNow = false;
  if (framedFor !== b.id) { // Frame once per board — re-renders must never yank the operator's view.
    ciFitBounds(boundsForRadius(b.center, b.radiusKm),
      { padding: { left: 270, top: 100, right: 280, bottom: 255 } });
    framedFor = b.id;
    framedNow = true;
    /* Board-switch re-anchor (Fix Lane 2, 2027-01-01 — audit S-3): the
       feed scope must follow the switch NOW, not whenever the framing
       flight happens to end. renderAll's scope sync below otherwise
       reads the camera's PRE-switch view (on a fresh board page, the
       map's opening centre at its default zoom), so the feed chip kept
       naming the old view's area and the panel/media signatures kept
       the old scope — in the audit they were still stale 14 s after
       the switch. Derive the scope from the board's own framed bounds
       (the view the camera is flying to), and re-run the move-end
       re-scope when the framing move actually ends, so every
       view-scoped surface (feed chip, feed list, panel view, media
       counts via their moveend listeners) re-anchors on the switch. */
    if (window.FeedScope) {
      const fb = boundsForRadius(b.center, b.radiusKm);
      boardFeedScope.scope = FeedScope.computeScope(FeedScope.viewportFromBounds(fb[0][0], fb[0][1], fb[1][0], fb[1][1]));
      boardFeedScope.sig = FeedScope.scopeSignature(boardFeedScope.scope);
    }
    if (map && map.once) map.once('moveend', () => { try { scheduleBoardFeedScope(); } catch {} });
  }
  renderMap();
  renderLayerControl();
  wireMeasure();
  // Sun line for the board center — same NOAA math as the globe terminator
  // (solar.js), displayed in the viewer's local time.
  const sunEl = $('sun-rows');
  if (sunEl && !panelView.active) {
    if (window.CISolar) {
      const st = window.CISolar.sunTimes(b.center.lat, b.center.lon, new Date());
      if (st.polar) sunEl.innerHTML = `<div class="cost-note">${st.polar === 'day' ? 'Polar day — the sun does not set today at this latitude.' : 'Polar night — the sun does not rise today at this latitude.'}</div>`;
      else {
        const tf = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        const dl = Math.floor(st.dayLengthMin / 60) + ' h ' + String(st.dayLengthMin % 60).padStart(2, '0') + ' m';
        sunEl.innerHTML = `<div class="density-row"><span>Sunrise</span><span class="mono">${tf(st.sunrise)}</span></div>` +
          `<div class="density-row"><span>Sunset</span><span class="mono">${tf(st.sunset)}</span></div>` +
          `<div class="cost-note">Day length ${dl} · times local to you · computed (NOAA solar math), not fetched</div>`;
      }
    } else sunEl.innerHTML = '<div class="cost-note">Sun times unavailable (solar math not loaded).</div>';
  }
  // LISTEN HERE / WATCH HERE (2026-12-28, broadcast merge): stations near
  // the board + TV channels for the board's country, from the snapshot's
  // broadcast payload (boards.js crops the parent radio/TV catalogs).
  // Playback goes through the shared broadcast players (broadcast.js) —
  // one stream at a time across the app.
  const bcR = $('bc-board-radio'), bcT = $('bc-board-tv');
  if (bcR && bcT && !panelView.active) {
    const bc = s.broadcast;
    const bcSig = bc ? ((bc.radio && bc.radio.stations) || []).map(x => x.id).join(',') + '|' + ((bc.tv && bc.tv.channels) || []).map(x => x.name).join(',') + '|' + (bc.country || '') : 'none';
    if (bc && bcSig === panelView.bcBoardSig) { /* broadcast picks unchanged — keep the existing DOM (no-flicker, Note 7) */ }
    else if (!bc) {
      mediaGridState.radio = []; mediaGridState.tv = [];
      setHTML(bcR, '<div class="cost-note">Broadcast payload unavailable in this snapshot.</div>');
      setHTML(bcT, '<div class="cost-note">Broadcast payload unavailable in this snapshot.</div>');
    } else {
      panelView.bcBoardSig = bcSig;
      const stations = (bc.radio && bc.radio.stations) || [];
      const bcKm = (bc.radio && bc.radio.radiusKm) || b.radiusKm;
      mediaGridState.radio = stations;
      if (window.CIBroadcast && stations.length) {
        bcR.innerHTML = '';
        const scroll = document.createElement('div');
        scroll.className = 'bc-board-scroll';
        stations.forEach(st => {
          const meta = [st.state || st.country, st.language, st.bitrate ? st.bitrate + ' kbps' : '', st.distanceKm != null ? st.distanceKm + ' km' : ''].filter(Boolean).join(' · ');
          scroll.appendChild(bcBoardRow(st, meta, st.favicon, '▶ PLAY', () => window.CIBroadcast.playRadio(st, stations)));
        });
        bcR.appendChild(scroll);
        const note = document.createElement('div');
        note.className = 'cost-note';
        note.textContent = `${bc.radio.total} geo-located station${bc.radio.total === 1 ? '' : 's'} within ${bcKm} km (Radio Browser catalog) — showing ${stations.length} of ${bc.radio.total}; the list above scrolls to the last one. Stations without published coordinates are in the parent LISTEN search.`;
        bcR.appendChild(note);
      } else {
        bcR.innerHTML = `<div class="cost-note">${window.CIBroadcast ? 'No geo-located stations within ' + bcKm + ' km in the current catalog.' : 'Broadcast player not loaded.'}</div>`;
      }
      const chans = (bc.tv && bc.tv.channels) || [];
      mediaGridState.tv = chans;
      if (window.CIBroadcast && chans.length) {
        bcT.innerHTML = '';
        const scroll = document.createElement('div');
        scroll.className = 'bc-board-scroll';
        chans.forEach(ch => {
          const meta = [ch.country, (ch.categories || []).slice(0, 3).join(' · '), ch.news ? 'NEWS' : ''].filter(Boolean).join(' · ');
          scroll.appendChild(bcBoardRow(ch, meta, ch.logo, '▶ WATCH', () => window.CIBroadcast.playTv(ch)));
        });
        bcT.appendChild(scroll);
        const note = document.createElement('div');
        note.className = 'cost-note';
        note.textContent = `${bc.tv.total} channel${bc.tv.total === 1 ? '' : 's'} for ${esc(bc.country || 'this country')} in the TV catalog${bc.tv.news ? ` · ${bc.tv.news} news` : ''} (iptv-org) — showing ${chans.length} of ${bc.tv.total}; the list above scrolls to the last one. Country matched at the board center${bc.countryVia ? ' via ' + esc(bc.countryVia) : ''}.`;
        bcT.appendChild(note);
      } else {
        bcT.innerHTML = `<div class="cost-note">${window.CIBroadcast ? 'No TV channels for ' + esc(bc.country || 'this board\u2019s country') + ' in the current catalog.' : 'Broadcast player not loaded.'}</div>`;
      }
    }
  }
  if (bcR && bcT && !panelView.active) updateMediaGrid();
  // Inbound effects strip: outside forces, mechanism stated, graded.
  const inb = s.inbound || [];
  $('inbound-wrap').hidden = !inb.length;
  setHTML($('inbound-cards'), inb.map(e => `
    <div class="inb-card sev-${esc(e.severity)}">
      <div class="inb-force">${esc(e.force.title)}</div>
      <div class="inb-mech">${esc(e.mechanism)}</div>
      <div class="inb-eff">→ ${esc(e.expectedEffect)}</div>
      <div class="inb-meta"><span>${esc(e.horizonText || '')}</span><span class="inb-grade">${esc(e.grades.label)} · ${esc(e.grades.confidence)}</span>${e.force.distanceKm != null ? `<span>${e.force.distanceKm} km out</span>` : ''}</div>
    </div>`).join(''));
  // Density accounting display REMOVED (the operator, 2026-12-29 — standing
  // exclusion): s.density is still computed and shipped; nothing in the
  // UI renders it anymore. Do not re-add a renderer for it.
  renderRoutePanel();
  renderEvacPanel(s);
  const cost = s.cost;
  setHTML($('cost-rows'), cost.localFetchers.map(f => `<div class="cost-row"><span>${esc(f.name)}</span><span class="mono">${Math.round(f.intervalMs / 60000)}m</span></div>`).join('') +
    `<div class="cost-row"><span>Total local poll load</span><span class="mono">${cost.pollsPerHour}/hr</span></div>` +
    `<div class="cost-note">Global filter: ${esc(cost.globalFilter.note)}</div>`);
  // Local feed: EVENTS ONLY (the operator, Note 8) — standing catalog classes
  // never enter the feed base (FEED_STANDING_CLS, above renderRoutePanel);
  // they stay on the map, in the legend counts and in the panels.
  // Rendering + viewport filtering live in renderLocalFeed() (feed-scope
  // section above); a board switch re-derives the scope from the new view.
  boardFeedBase = s.localItems.filter(it => !FEED_STANDING_CLS.has(it.cls));
  boardFeedFallback = null; /* S-2: a fresh board re-decides its fallback */
  if (!boardFeedBase.length) loadFeedFallback(b.id); /* async — re-renders when it lands */
  /* On a framing render the scope was already derived from the board's
     framed bounds above (Fix Lane 2, S-3) — a camera sync here would
     overwrite it with the pre-flight view and re-stale the chip. */
  if (!framedNow) syncBoardFeedScope();
  renderLocalFeed(false);
  // Airspace above this board (once per board): context line + tint.
  if (airspaceBoardKey !== b.id) { airspaceBoardKey = b.id; renderAirspace(b); }
}

/* ---------- AIRSPACE — standing restrictions over this board (2026-12-28) ----------
   The board's sky is part of its picture: if the board's center sits under
   a published prohibition or advisory (feeds/airspace.js, country
   granularity), the density column says so in one line — level, country,
   authority, since — and the country tint draws on the map at the same
   treatment as the globe. Temporary FAA restrictions near the board list
   and draw with their published geometry. An unreachable catalog reads
   "unknown", never "clear". */
let airspaceBoardKey = '';
async function renderAirspace(b) {
  const el = $('airspace-rows');
  try {
    const [at, gj] = await Promise.all([
      fetch(`/api/airspace/at?lat=${b.center.lat}&lon=${b.center.lon}&radiusKm=${b.radiusKm}`).then(r => r.json()),
      fetch('/assets/countries.geojson').then(r => r.json()),
    ]);
    const areas = at.areas || [];
    const temps = at.temporary || [];
    if (!areas.length && !temps.length) {
      if (!panelView.active) setHTML(el, '<div class="cost-note">No published airspace restrictions over this board.</div>');
    } else {
      if (!panelView.active) setHTML(el, areas.map(a => `
        <div class="airspace-line lvl-${esc(a.level)}">Airspace above this board: <b>${a.level === 'prohibited' ? 'PROHIBITED' : 'ADVISORY'}</b> — ${esc(a.country)}</div>
        <div class="cost-note">${esc((a.authorities || []).join(' · '))}${a.since ? ' · since ' + esc(a.sinceNote || a.since) : ''}</div>
        <div class="cost-note">${esc(a.reason || '')}</div>`).join('') +
        temps.map(t => `<div class="airspace-line lvl-temporary">Temporary restriction: ${esc(t.title || 'FAA TFR')}${t.notamEnd ? ' — until ' + esc(String(t.notamEnd).slice(0, 16).replace('T', ' ')) + ' UTC' : ''}</div>`).join(''));
    }
    if (el) el.dataset.done = '1';
    try {
      if (map) {
        const feats = [];
        for (const a of areas) {
          const f = (gj.features || []).find(x => x.properties.name === a.country);
          if (f) feats.push({ type: 'Feature', properties: { level: a.level }, geometry: f.geometry });
        }
        for (const t of temps) {
          if (t.geometry && t.geometry.kind === 'polygon') feats.push({ type: 'Feature', properties: { level: 'temporary' }, geometry: { type: 'Polygon', coordinates: t.geometry.rings } });
          else if (t.geometry && t.geometry.kind === 'circle') {
            const pts = []; const R = (t.geometry.radiusNm || 5) * 1.852;
            const dLat = R / 110.574, dLon = R / (111.320 * Math.cos(t.geometry.lat * Math.PI / 180));
            for (let i = 0; i <= 40; i++) { const th = i / 40 * 2 * Math.PI; pts.push([t.geometry.lon + dLon * Math.cos(th), t.geometry.lat + dLat * Math.sin(th)]); }
            feats.push({ type: 'Feature', properties: { level: 'temporary' }, geometry: { type: 'Polygon', coordinates: [pts] } });
          }
        }
        const fc = { type: 'FeatureCollection', features: feats };
        const src = map.getSource('airspace-tint');
        if (src) src.setData(fc);
        else if (feats.length) {
          map.addSource('airspace-tint', { type: 'geojson', data: fc });
          const before = map.getLayer('ci-radius') ? 'ci-radius' : undefined;
          map.addLayer({ id: 'airspace-tint-fill', type: 'fill', source: 'airspace-tint',
            paint: { 'fill-color': ['match', ['get', 'level'], 'prohibited', '#FF4030', 'advisory', '#FFB340', '#FF7A40'], 'fill-opacity': 0.13 } }, before);
          map.addLayer({ id: 'airspace-tint-line', type: 'line', source: 'airspace-tint',
            paint: { 'line-color': ['match', ['get', 'level'], 'prohibited', '#FF4030', 'advisory', '#FFB340', '#FF7A40'], 'line-opacity': 0.55, 'line-width': 1 } }, before);
        }
      }
    } catch (e) { console.error('airspace tint:', e); }
  } catch (e) {
    /* The panel half of this section retired with the BOARD DATA
       monolith (fidelity A6/A7/A8) — #airspace-rows no longer exists;
       the map tint above is the surviving surface, so a failed panel
       write is not an error anymore. */
    if (el) {
      el.innerHTML = '<div class="cost-note">Airspace catalog unreachable — restriction state unknown, not assumed clear.</div>';
      el.dataset.done = '1';
    }
  }
}

(async () => {
  await loadBoards();
  /* Lane P (2026-12-29): start the MAP (style + first tiles) NOW, in
     parallel with the board snapshot fetch — boot used to serialize them
     (snapshot first, map after), so the basemap could not begin painting
     until the largest JSON in the system had landed. The map needs only
     the board def (center/radius/tileset); data draws onto it when the
     snapshot arrives. */
  const def0 = boardDefs.find(b => b.id === boardId);
  if (def0 && def0.center) { try { ensureMap(def0); } catch (e) {} }
  if (boardDefs.length) { await load(); setInterval(load, 90000); }
})();
