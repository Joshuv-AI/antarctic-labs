/* GLOBE SITES LAYER — additive module for the Cesium parent globe.
   Standing catalogs from feeds/sites.js — ancient/megalithic sites,
   military installations, major scientific structures, bunkers/missile
   sites, shipwrecks, UNESCO cultural/mixed World Heritage — as static point
   primitives on the globe (own collections, so app.js's
   entities.removeAll() never touches them; app.js calls
   GlobeSites.attach(cesiumViewer) beside GlobeSpace.attach).
   Layer toggles are appended into the globe's layers panel (#layers-body)
   by a MutationObserver, since the panel re-renders on every snapshot.
   Honesty rules: status text is only ever what a source stated (the
   catalog enforces it); when a catalog exceeds the fetch cap the panel
   note says "first N of M" — never a silent truncation. Famous/seed
   records carry text labels; the rest are points (40k labeled points
   would bury the globe). */
(function () {
  'use strict';
  var ANCIENT = [
    { key: 'stone-circle', label: 'Stone circles', color: '#E8B33C', size: 6, def: false },
    { key: 'temple', label: 'Temples', color: '#F0C060', size: 6, def: false },
    { key: 'passage-tomb', label: 'Passage tombs', color: '#D98E4A', size: 5, def: false },
    { key: 'dolmen-menhir', label: 'Dolmens / menhirs', color: '#C89B5A', size: 5, def: false },
    { key: 'pyramid', label: 'Pyramids', color: '#FF9A3C', size: 6, def: false },
    { key: 'mound', label: 'Mounds / earthworks', color: '#A98A5B', size: 5, def: false },
    { key: 'geoglyph', label: 'Geoglyphs', color: '#34E0C8', size: 6, def: false },
    { key: 'underwater', label: 'Underwater structures', color: '#4FA8D8', size: 6, def: false },
    { key: 'other', label: 'Other archaeological sites', color: 'rgba(200,180,150,.5)', size: 4, def: false },
  ];
  var SCIENCE = [
    { key: 'accelerator', label: 'Accelerators / colliders', color: '#E8B33C', size: 7, def: false },
    { key: 'fusion', label: 'Fusion / plasma', color: '#FF6B4A', size: 7, def: false },
    { key: 'light-source', label: 'Light sources', color: '#7FCEF0', size: 6, def: false },
    { key: 'neutron-source', label: 'Neutron sources', color: '#4FA8D8', size: 6, def: false }, /* icon audit: was #7FCEF0, identical to light-source — two classes, one indistinguishable mark; deepened to the palette's mid-blue so the classes separate */
    { key: 'telescope', label: 'Observatories / telescopes', color: '#BFE9FF', size: 6, def: false },
    { key: 'detector', label: 'Detectors / underground labs', color: '#34E0C8', size: 6, def: false },
    { key: 'lab', label: 'Labs — high containment', color: '#C2255C', size: 7, def: false },
    { key: 'research-station', label: 'Research stations', color: '#F4D58A', size: 6, def: false },
    { key: 'spaceport', label: 'Spaceports', color: '#FF9A3C', size: 6, def: false },
    { key: 'other', label: 'Other scientific structures', color: 'rgba(232,240,242,.5)', size: 4, def: false },
  ];
  var BUNKERS = [
    { key: 'silo', label: 'Missile silos', color: '#E4572E', size: 7, def: false },
    { key: 'launch', label: 'Launch complexes / missile sites', color: '#FF9A3C', size: 7, def: false },
    { key: 'bunker', label: 'Bunkers', color: '#9AA578', size: 5, def: false },
    { key: 'underground', label: 'Underground facilities', color: '#7FCEF0', size: 6, def: false },
    { key: 'doomsday-commercial', label: 'Doomsday — commercial', color: '#F4D58A', size: 7, def: false },
    { key: 'other', label: 'Other bunker / underground sites', color: 'rgba(154,165,120,.5)', size: 4, def: false },
  ];
  var ARCH = [
    { key: 'rock-art', label: 'Rock art & cave art', color: '#D98E4A', size: 5, def: false },
    { key: 'pyramid-deep', label: 'Pyramids — full fields', color: '#FF9A3C', size: 6, def: false },
    { key: 'observatory', label: 'Ancient observatories', color: '#7FCEF0', size: 6, def: false },
    { key: 'underwater-ancient', label: 'Sunken ancient sites (published)', color: '#4FA8D8', size: 6, def: false },
    { key: 'battlefield', label: 'Historic battlefields', color: '#C8553D', size: 6, def: false },
    { key: 'ghost-town', label: 'Ghost towns (heritage class)', color: '#9AA5B1', size: 5, def: false },
    { key: 'ancient-road', label: 'Ancient roads & routes', color: '#C89B5A', size: 5, def: false },
    { key: 'necropolis', label: 'Necropolises & burial landscapes', color: '#A98A5B', size: 5, def: false },
    { key: 'wonder-oldest', label: 'Wonders & oldest (reference)', color: '#F4D58A', size: 6, def: false },
    { key: 'fortress-castle', label: 'Fortresses & castles (heritage)', color: '#B8C4D4', size: 5, def: false },
  ];
  var ARCH_CLS_LABEL = { 'rock-art': 'Rock art / cave art', 'pyramid-deep': 'Pyramid', observatory: 'Ancient observatory', 'underwater-ancient': 'Sunken ancient site', battlefield: 'Historic battlefield', 'ghost-town': 'Ghost town / abandoned settlement', 'ancient-road': 'Ancient road / route', necropolis: 'Necropolis / burial landscape', 'wonder-oldest': 'Wonder / oldest structure (reference)', 'fortress-castle': 'Fortress / castle (heritage tier)' };
  var ANCIENT_CLS_LABEL = { 'stone-circle': 'Stone circle', pyramid: 'Pyramid', geoglyph: 'Geoglyph', temple: 'Temple', mound: 'Mound / earthwork', 'dolmen-menhir': 'Dolmen / menhir', 'passage-tomb': 'Passage tomb', underwater: 'Underwater structure', other: 'Archaeological site' };
  var BUNKER_CLS_LABEL = { bunker: 'Bunker', silo: 'Missile silo', launch: 'Launch complex / missile site', underground: 'Underground facility', 'doomsday-commercial': 'Doomsday — commercial', other: 'Bunker / underground site' };
  var MIL_TYPE_LABEL = { 'air-base': 'Air base', 'naval-base': 'Naval base', 'army-post': 'Army post', 'range-training': 'Range / training area', 'radar-comms': 'Radar / comms', other: 'Military installation' };
  var SCIENCE_CLS_LABEL = { accelerator: 'Accelerator / collider', fusion: 'Fusion / plasma', 'light-source': 'Light source', 'neutron-source': 'Neutron source', telescope: 'Observatory / telescope', detector: 'Detector / underground lab', lab: 'High-containment laboratory', 'research-station': 'Research station', spaceport: 'Spaceport', other: 'Scientific structure' };
  var FETCH_CAP = 60000;
  var store = { viewer: null, built: false, cats: {}, points: {}, chips: {}, labels: {}, lines: {}, data: { ancient: [], military: [], science: [], bunkers: [], wrecks: [], unesco: [], archaeology: [] }, lastFetch: 0 };
  /* Icon audit completion (2026-12-28): SMALL, NAMED, COUNTABLE classes
     (catalog count ≤ ~250, own toggle) render as GlobeGlyphs chip
     billboards — the same icon language as the boards — instead of dots.
     Counts from the catalogs (data/*.json, mirrored by the API counts):
     science accelerator 68 / fusion 24 / light-source 0* / neutron-source
     0* / detector 25 / spaceport 92 (*class exists, no records in the
     current catalog build — chipped by class so records land as chips);
     ancient pyramid 3 / temple 8 / geoglyph 102 / underwater 1;
     archaeology pyramid-deep 15 / observatory 7 / underwater-ancient 4 /
     wonder-oldest 17. EVERYTHING else stays PointPrimitive dots BY
     DESIGN: bulk classes (mound 79,638 · bunker 101,350 · telescope
     3,111 · military · wrecks · UNESCO buckets · …) — at those counts a
     dot is the honest mark. Science 'other' (17) also stays a dot: a
     catch-all bucket has no honest glyph. Unifications: spaceport →
     'rocket' chip, the SAME mark as globe-space spaceports; pyramid-deep
     → 'pyramid', same as ancient pyramid; underwater-ancient → 'waves',
     same as ancient underwater (and board tides). */
  var CHIP_FOR = {
    'a:pyramid': 'pyramid', 'a:temple': 'temple', 'a:geoglyph': 'geoglyph', 'a:underwater': 'waves',
    's:accelerator': 'atom', 's:fusion': 'atom', 's:light-source': 'sun', 's:neutron-source': 'atom', 's:detector': 'atom', 's:spaceport': 'rocket', 's:lab': 'biohazard',
    'x:pyramid-deep': 'pyramid', 'x:observatory': 'dish', 'x:underwater-ancient': 'waves', 'x:wonder-oldest': 'whs',
  };
  var CHIP_PX = 24;
  var on = {};
  try { on = JSON.parse(localStorage.getItem('sitesLayers.v1') || '{}'); } catch (e) { on = {}; }
  ANCIENT.forEach(function (c) { if (typeof on['a:' + c.key] !== 'boolean') on['a:' + c.key] = c.def; });
  SCIENCE.forEach(function (c) { if (typeof on['s:' + c.key] !== 'boolean') on['s:' + c.key] = c.def; });
  BUNKERS.forEach(function (c) { if (typeof on['b:' + c.key] !== 'boolean') on['b:' + c.key] = c.def; });
  if (typeof on['m:open'] !== 'boolean') on['m:open'] = false;
  if (typeof on['m:closed'] !== 'boolean') on['m:closed'] = false;
  if (typeof on['w:all'] !== 'boolean') on['w:all'] = false;
  if (typeof on['u:cultural'] !== 'boolean') on['u:cultural'] = false;
  if (typeof on['u:mixed'] !== 'boolean') on['u:mixed'] = false;
  if (typeof on['u:danger'] !== 'boolean') on['u:danger'] = false;
  ARCH.forEach(function (c) { if (typeof on['x:' + c.key] !== 'boolean') on['x:' + c.key] = c.def; });
  function saveOn() { try { localStorage.setItem('sitesLayers.v1', JSON.stringify(on)); } catch (e) {} }
  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  /* ---------- data ---------- */
  function fetchCat(ep, kind) {
    return fetch('/api/' + ep + '?limit=' + FETCH_CAP).then(function (r) { return r.json(); }).then(function (j) {
      store.cats[kind] = j;
      store.data[kind] = (j.sites || []).filter(function (r) { return r.lat != null && r.lon != null; });
    }).catch(function () { /* last-good stays */ });
  }
  function fetchAll() {
    store.lastFetch = Date.now();
    Promise.all([fetchCat('ancient', 'ancient'), fetchCat('military', 'military'), fetchCat('science', 'science'), fetchCat('bunkers', 'bunkers'), fetchCat('wrecks', 'wrecks'), fetchCat('unesco', 'unesco'), fetchCat('archaeology', 'archaeology')]).then(function () {
      buildAll();
      window.GlobeSites.ready = true;
      injectPanelSection(true);
    });
  }

  function buildBucket(bucketKey, recs, color, size) {
    var v = store.viewer, C = window.Cesium;
    if (store.points[bucketKey]) { v.scene.primitives.remove(store.points[bucketKey]); store.points[bucketKey] = null; }
    var coll = new C.PointPrimitiveCollection();
    recs.forEach(function (r, i) {
      var pt = coll.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        color: C.Color.fromCssColorString(color),
        pixelSize: size,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 0.6,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.1, 2.6e7, 0.7),
      });
      pt.id = { siteKind: r._kind, idx: r._idx };
    });
    store.points[bucketKey] = coll;
    v.scene.primitives.add(coll);
    return coll;
  }
  function buildChipBucket(bucketKey, recs, glyph) {
    var v = store.viewer, C = window.Cesium;
    if (store.chips[bucketKey]) { v.scene.primitives.remove(store.chips[bucketKey]); store.chips[bucketKey] = null; }
    var coll = new C.BillboardCollection();
    recs.forEach(function (r) {
      var bb = coll.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        image: window.GlobeGlyphs.chip(glyph),
        width: CHIP_PX, height: CHIP_PX,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.1, 2.6e7, 0.7),
      });
      bb.id = { siteKind: r._kind, idx: r._idx };
    });
    store.chips[bucketKey] = coll;
    v.scene.primitives.add(coll);
    return coll;
  }
  /* Chipped classes (CHIP_FOR) build billboards; all other classes build
     point buckets. Falls back to points if the glyph module or the glyph
     itself is missing — a class never renders as nothing. */
  function buildClass(bucketKey, recs, color, size) {
    var glyph = CHIP_FOR[bucketKey];
    if (glyph && window.GlobeGlyphs && window.GlobeGlyphs.chip(glyph)) return buildChipBucket(bucketKey, recs, glyph);
    return buildBucket(bucketKey, recs, color, size);
  }
  function buildLabels(kind, recs, color) {
    var v = store.viewer, C = window.Cesium;
    if (store.labels[kind]) { v.scene.primitives.remove(store.labels[kind]); store.labels[kind] = null; }
    var coll = new C.LabelCollection();
    recs.filter(function (r) { return r.label; }).forEach(function (r) {
      var lb = coll.add({
        position: C.Cartesian3.fromDegrees(r.lon, r.lat),
        text: r.name, font: '11px "Space Grotesk", sans-serif',
        fillColor: C.Color.fromCssColorString(color),
        outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -12),
      });
      lb.id = { siteKind: r._kind, idx: r._idx };
    });
    store.labels[kind] = coll;
    v.scene.primitives.add(coll);
    return coll;
  }
  function buildLines(bucketKey, recs, color) {
    var v = store.viewer, C = window.Cesium;
    if (store.lines[bucketKey]) { v.scene.primitives.remove(store.lines[bucketKey]); store.lines[bucketKey] = null; }
    var coll = new C.PolylineCollection();
    recs.forEach(function (r) {
      var flat = [];
      r.line.forEach(function (p) { flat.push(p[1], p[0]); });
      coll.add({
        positions: C.Cartesian3.fromDegreesArray(flat),
        width: 1.6,
        material: C.Material.fromType('Color', { color: C.Color.fromCssColorString(color).withAlpha(0.75) }),
      });
    });
    store.lines[bucketKey] = coll;
    v.scene.primitives.add(coll);
    return coll;
  }
  function tag(kind) { store.data[kind].forEach(function (r, i) { r._kind = kind; r._idx = i; }); }
  function buildAll() {
    if (!store.viewer || !window.Cesium) return;
    tag('ancient'); tag('military'); tag('science'); tag('bunkers'); tag('wrecks'); tag('unesco'); tag('archaeology');
    ANCIENT.forEach(function (c) {
      var coll = buildClass('a:' + c.key, store.data.ancient.filter(function (r) { return r.cls === c.key; }), c.color, c.size);
      coll.show = on['a:' + c.key];
    });
    var aLabels = buildLabels('ancient', store.data.ancient, '#F4D58A');
    aLabels.show = ANCIENT.some(function (c) { return on['a:' + c.key]; });
    var open = buildBucket('m:open', store.data.military.filter(function (r) { return r.status !== 'decommissioned'; }), '#B8C4D4', 5);
    open.show = on['m:open'];
    var closed = buildBucket('m:closed', store.data.military.filter(function (r) { return r.status === 'decommissioned'; }), '#8A8A8A', 5);
    closed.show = on['m:closed'];
    SCIENCE.forEach(function (c) {
      var coll = buildClass('s:' + c.key, store.data.science.filter(function (r) { return r.cls === c.key; }), c.color, c.size);
      coll.show = on['s:' + c.key];
    });
    var sLabels = buildLabels('science', store.data.science, '#F4D58A');
    sLabels.show = SCIENCE.some(function (c) { return on['s:' + c.key]; });
    BUNKERS.forEach(function (c) {
      var coll = buildBucket('b:' + c.key, store.data.bunkers.filter(function (r) { return r.cls === c.key; }), c.color, c.size);
      coll.show = on['b:' + c.key];
    });
    var bLabels = buildLabels('bunkers', store.data.bunkers, '#F4D58A');
    bLabels.show = BUNKERS.some(function (c) { return on['b:' + c.key]; });
    var wAll = buildBucket('w:all', store.data.wrecks, '#6FB3D8', 5);
    wAll.show = on['w:all'];
    var wLabels = buildLabels('wrecks', store.data.wrecks, '#BFE3F5');
    wLabels.show = on['w:all'];
    var uCul = buildBucket('u:cultural', store.data.unesco.filter(function (r) { return r.cls === 'cultural' && !r.danger; }), '#F0C060', 6);
    uCul.show = on['u:cultural'];
    var uMix = buildBucket('u:mixed', store.data.unesco.filter(function (r) { return r.cls === 'mixed' && !r.danger; }), '#B8D94A', 6);
    uMix.show = on['u:mixed'];
    var uDan = buildBucket('u:danger', store.data.unesco.filter(function (r) { return r.danger; }), '#E4572E', 7);
    uDan.show = on['u:danger'];
    var uLabels = buildLabels('unesco', store.data.unesco, '#FFD9A0');
    uLabels.show = on['u:danger'];
    ARCH.forEach(function (c) {
      var coll = buildClass('x:' + c.key, store.data.archaeology.filter(function (r) { return r.cls === c.key; }), c.color, c.size);
      coll.show = on['x:' + c.key];
    });
    var roadLines = buildLines('x:roads', store.data.archaeology.filter(function (r) { return r.cls === 'ancient-road' && r.line && r.line.length > 1; }), '#C89B5A');
    roadLines.show = on['x:ancient-road'];
    var xLabels = buildLabels('archaeology', store.data.archaeology, '#F4D58A');
    xLabels.show = ARCH.some(function (c) { return on['x:' + c.key]; });
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function ensureCard() {
    var card = document.getElementById('sites-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'sites-card'; card.hidden = true;
    card.innerHTML = '<button id="sites-card-x" aria-label="Close">×</button><div id="sites-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#sites-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idObj) {
    if (!idObj || !idObj.siteKind) return;
    var r = (store.data[idObj.siteKind] || [])[idObj.idx];
    if (!r) return;
    var body = document.getElementById('sites-card-body');
    ensureCard().hidden = false;
    if (!body) body = document.getElementById('sites-card-body');
    var rows = '';
    if (idObj.siteKind === 'ancient') {
      rows = '<div class="st-card-k">ANCIENT SITE · ' + esc((ANCIENT_CLS_LABEL[r.cls] || r.cls || '').toUpperCase()) + '</div>' +
        (r.culture ? '<div class="st-card-r">' + esc(r.culture) + '</div>' : '');
    } else if (idObj.siteKind === 'bunkers') {
      rows = '<div class="st-card-k">BUNKERS & MISSILE SITES · ' + esc((BUNKER_CLS_LABEL[r.cls] || r.cls || '').toUpperCase()) + '</div>' +
        '<div class="st-card-r">Status: ' + esc(r.status || 'unknown') + (r.statusSrc ? ' (' + esc(r.statusSrc) + ')' : '') + '</div>' +
        (r.alsoMilitary ? '<div class="st-card-r">Also a military installation (' + esc(r.alsoMilitary) + ')</div>' : '') +
        (r.operator ? '<div class="st-card-r">Operator: ' + esc(r.operator) + '</div>' : '') +
        (r.cls === 'doomsday-commercial' && r.facilityType ? '<div class="st-card-r">Type: ' + esc(({ 'converted-silo': 'Converted silo', 'purpose-built': 'Purpose-built', 'former-government': 'Former government' })[r.facilityType] || r.facilityType) + '</div>' : '') +
        (r.cls === 'doomsday-commercial' && r.place ? '<div class="st-card-r">' + esc(r.place) + '</div>' : '') +
        (r.cls === 'doomsday-commercial' && r.precisionNote ? '<div class="st-card-r">Location precision: ' + esc(r.precision || '') + ' — ' + esc(r.precisionNote) + '</div>' : '') +
        (r.cls === 'doomsday-commercial' && r.sourceUrl ? '<div class="st-card-r"><a href="' + esc(r.sourceUrl) + '" target="_blank" rel="noopener">Source ↗</a></div>' : '');
    } else if (idObj.siteKind === 'wrecks') {
      rows = '<div class="st-card-k">SHIPWRECK' + (r.type && r.type !== 'vessel' ? ' · ' + esc(String(r.type).toUpperCase()) : '') + '</div>' +
        (r.sunkYear ? '<div class="st-card-r">Sunk ' + r.sunkYear + '</div>' : '') +
        (r.cause ? '<div class="st-card-r">Cause: ' + esc(r.cause) + ' (as published)</div>' : '') +
        (r.depthM != null ? '<div class="st-card-r">Depth ' + r.depthM + ' m</div>' : '') +
        (r.waters ? '<div class="st-card-r">' + esc(r.waters) + '</div>' : '') +
        (r.approx ? '<div class="st-card-r">Position as published (approximate)</div>' : '');
    } else if (idObj.siteKind === 'unesco') {
      rows = '<div class="st-card-k">UNESCO WORLD HERITAGE · ' + (r.kind === 'mixed' ? 'MIXED (CULTURAL + NATURAL)' : 'CULTURAL') + '</div>' +
        (r.year ? '<div class="st-card-r">Inscribed ' + r.year + '</div>' : '') +
        (r.criteria ? '<div class="st-card-r">Criteria ' + esc(r.criteria) + '</div>' : '') +
        (r.danger ? '<div class="st-card-r">ON THE LIST OF WORLD HERITAGE IN DANGER (UNESCO)</div>' : '');
    } else if (idObj.siteKind === 'archaeology') {
      rows = '<div class="st-card-k">ARCHAEOLOGY · ' + esc((ARCH_CLS_LABEL[r.cls] || r.cls || '').toUpperCase()) + '</div>' +
        (r.tier === 'reference' ? '<div class="st-card-r">Reference tier — labeled set</div>' : '') +
        (r.cls === 'underwater-ancient' ? '<div class="st-card-r">Location as published</div>' : '') +
        (r.cls === 'fortress-castle' && r.heritage ? '<div class="st-card-r">Heritage-registered</div>' : '') +
        (r.status ? '<div class="st-card-r">Status: ' + esc(r.status) + (r.statusSrc ? ' (' + esc(r.statusSrc) + ')' : '') + '</div>' : '') +
        (r.culture ? '<div class="st-card-r">' + esc(r.culture) + '</div>' : '');
    } else if (idObj.siteKind === 'military') {
      rows = '<div class="st-card-k">MILITARY · ' + esc((MIL_TYPE_LABEL[r.type] || r.type || '').toUpperCase()) + '</div>' +
        '<div class="st-card-r">Status: ' + esc(r.status || 'unknown') + (r.statusSrc ? ' (' + esc(r.statusSrc) + ')' : '') + '</div>' +
        (r.operator ? '<div class="st-card-r">Operator: ' + esc(r.operator) + '</div>' : '');
    } else {
      rows = '<div class="st-card-k">SCIENCE · ' + esc((SCIENCE_CLS_LABEL[r.cls] || r.cls || '').toUpperCase()) + '</div>' +
        '<div class="st-card-r">Status: ' + esc(r.status || 'unknown') + (r.statusSrc ? ' (' + esc(r.statusSrc) + ')' : '') + '</div>' +
        (r.operator ? '<div class="st-card-r">Operator: ' + esc(r.operator) + '</div>' : '') +
        (r.cls === 'lab' && r.bsl ? '<div class="st-card-r">' + esc(r.bsl) + (r.bslAlt ? ' · also stated ' + esc(r.bslAlt) : '') + (r.bslSrc ? ' — ' + esc(r.bslSrc) : '') + '</div>' : '') +
        (r.cls === 'lab' && r.opType ? '<div class="st-card-r">Operator type: ' + esc(r.opType) + '</div>' : '') +
        (r.cls === 'lab' && r.city ? '<div class="st-card-r">' + esc(r.city) + '</div>' : '') +
        (r.cls === 'lab' && r.url ? '<div class="st-card-r"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">Source ↗</a></div>' : '');
    }
    body.innerHTML = rows +
      '<div class="st-card-t">' + esc(r.name) + '</div>' +
      (r.country ? '<div class="st-card-r">' + esc(r.country) + '</div>' : '') +
      (r.desc ? '<div class="st-card-r">' + esc(r.desc) + '</div>' : '') +
      '<div class="st-card-r dim">' + r.lat.toFixed(3) + '°, ' + r.lon.toFixed(3) + '° · source ' + esc(r.src || '') + '</div>';
  }

  /* ---------- layers panel section ---------- */
  function catNote(kind) {
    var j = store.cats[kind];
    if (!j) return 'loading…';
    var shown = (j.sites || []).length, total = j.total || 0;
    return total > shown ? 'first ' + shown.toLocaleString() + ' of ' + total.toLocaleString() : total.toLocaleString() + ' sites';
  }
  function panelHtml() {
    var a = store.cats.ancient, m = store.cats.military, s = store.cats.science;
    var h = '<div class="lp-sec">SITES</div>';
    h += '<div class="lp-note">Ancient · ' + catNote('ancient') + ' — status/period only where a source states it</div>';
    ANCIENT.forEach(function (c) {
      var n = a && a.counts ? (a.counts[c.key] || 0) : 0;
      h += '<label class="lp-row' + (on['a:' + c.key] ? '' : ' off') + '"><input type="checkbox" data-sites-key="a:' + c.key + '"' + (on['a:' + c.key] ? ' checked' : '') + '><span><span class="st-dot" style="background:' + c.color + '"></span>' + c.label + '</span><span class="cnt">' + n + '</span></label>';
    });
    var mOpen = m ? (m.total || 0) - ((m.byStatus || {}).decommissioned || 0) : 0;
    var mClosed = m && m.byStatus ? (m.byStatus.decommissioned || 0) : 0;
    h += '<div class="lp-note">Military · ' + catNote('military') + ' — decommissioned only where a source states it (dissolved date / disused tagging)</div>';
    h += '<label class="lp-row' + (on['m:open'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="m:open"' + (on['m:open'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#B8C4D4"></span>Installations & zones</span><span class="cnt">' + mOpen + '</span></label>';
    h += '<label class="lp-row' + (on['m:closed'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="m:closed"' + (on['m:closed'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#8A8A8A"></span>Decommissioned</span><span class="cnt">' + mClosed + '</span></label>';
    h += '<div class="lp-note">Scientific structures · ' + catNote('science') + '</div>';
    SCIENCE.forEach(function (c) {
      var n = s && s.counts ? (s.counts[c.key] || 0) : 0;
      h += '<label class="lp-row' + (on['s:' + c.key] ? '' : ' off') + '"><input type="checkbox" data-sites-key="s:' + c.key + '"' + (on['s:' + c.key] ? ' checked' : '') + '><span><span class="st-dot" style="background:' + c.color + '"></span>' + c.label + '</span><span class="cnt">' + n + '</span></label>';
    });
    var bk = store.cats.bunkers;
    h += '<div class="lp-note">Bunkers & missile sites · ' + catNote('bunkers') + ' — status (active / decommissioned / abandoned / museum) only where a source states it. Albania: ~173k real bunkers; the map carries the OSM-mapped subset as a representative density.</div>';
    BUNKERS.forEach(function (c) {
      var n = bk && bk.counts ? (bk.counts[c.key] || 0) : 0;
      h += '<label class="lp-row' + (on['b:' + c.key] ? '' : ' off') + '"><input type="checkbox" data-sites-key="b:' + c.key + '"' + (on['b:' + c.key] ? ' checked' : '') + '><span><span class="st-dot" style="background:' + c.color + '"></span>' + c.label + '</span><span class="cnt">' + n + '</span></label>';
    });
    var wk = store.cats.wrecks;
    h += '<div class="lp-note">Shipwrecks · ' + catNote('wrecks') + ' — positions as published by the register (approximate where the register says so); cause/depth only where published</div>';
    h += '<label class="lp-row' + (on['w:all'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="w:all"' + (on['w:all'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#6FB3D8"></span>Shipwrecks (famous tier labeled)</span><span class="cnt">' + (wk ? (wk.total || 0) : 0) + '</span></label>';
    var un = store.cats.unesco;
    var unC = un && un.counts ? un.counts : {};
    h += '<div class="lp-note">UNESCO World Heritage · ' + catNote('unesco') + ' — cultural + mixed properties (pure-natural sites ride the parks layer); danger accent = UNESCO\'s published danger list</div>';
    h += '<label class="lp-row' + (on['u:cultural'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="u:cultural"' + (on['u:cultural'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#F0C060"></span>Cultural sites</span><span class="cnt">' + (unC.cultural || 0) + '</span></label>';
    h += '<label class="lp-row' + (on['u:mixed'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="u:mixed"' + (on['u:mixed'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#B8D94A"></span>Mixed sites (cultural + natural)</span><span class="cnt">' + (unC.mixed || 0) + '</span></label>';
    h += '<label class="lp-row' + (on['u:danger'] ? '' : ' off') + '"><input type="checkbox" data-sites-key="u:danger"' + (on['u:danger'] ? ' checked' : '') + '><span><span class="st-dot" style="background:#E4572E"></span>In danger (UNESCO list)</span><span class="cnt">' + (unC.danger || 0) + '</span></label>';
    var ar = store.cats.archaeology;
    var arC = ar && ar.counts ? ar.counts : {};
    h += '<div class="lp-note">Archaeology (deep) · ' + catNote('archaeology') + ' — depth classes on the ancient pipeline; sites already in the ancient catalog are counted there, never duplicated here. Sunken sites carry published locations only; ghost towns are the heritage/tourism class only.</div>';
    ARCH.forEach(function (c) {
      var n = arC[c.key] || 0;
      h += '<label class="lp-row' + (on['x:' + c.key] ? '' : ' off') + '"><input type="checkbox" data-sites-key="x:' + c.key + '"' + (on['x:' + c.key] ? ' checked' : '') + '><span><span class="st-dot" style="background:' + c.color + '"></span>' + c.label + '</span><span class="cnt">' + n + '</span></label>';
    });
    return h;
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('sites-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'sites-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  /* Zoom gating (the operator item 15): bulk catalogs (ancient 107k, military
     107k, bunkers 101k, archaeology 81k) render as individual points only
     from REGION band down (B3, camera < 800 km) — at continent zoom they
     were the frame-145 mush. Small named classes keep their icon chips one
     band earlier (B2): they are few, recognizable, and are the layer's
     "top tier" at region scale. Science's whole catalog is small (3.9k),
     so its dots also start at B2. Labels ride their points' band. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  function applyVisibility() {
    var zB2 = zg('B2'), zB3 = zg('B3');
    Object.keys(store.chips).forEach(function (k) { if (store.chips[k]) store.chips[k].show = !!on[k] && zB2; });
    ANCIENT.forEach(function (c) { if (store.points['a:' + c.key]) store.points['a:' + c.key].show = on['a:' + c.key] && zB3; });
    SCIENCE.forEach(function (c) { if (store.points['s:' + c.key]) store.points['s:' + c.key].show = on['s:' + c.key] && zB2; });
    if (store.points['m:open']) store.points['m:open'].show = on['m:open'] && zB3;
    if (store.points['m:closed']) store.points['m:closed'].show = on['m:closed'] && zB3;
    if (store.labels.ancient) store.labels.ancient.show = ANCIENT.some(function (c) { return on['a:' + c.key]; }) && zB3;
    if (store.labels.science) store.labels.science.show = SCIENCE.some(function (c) { return on['s:' + c.key]; }) && zB2;
    BUNKERS.forEach(function (c) { if (store.points['b:' + c.key]) store.points['b:' + c.key].show = on['b:' + c.key] && zB3; });
    if (store.labels.bunkers) store.labels.bunkers.show = BUNKERS.some(function (c) { return on['b:' + c.key]; }) && zB3;
    if (store.points['w:all']) store.points['w:all'].show = on['w:all'] && zB2;
    if (store.labels.wrecks) store.labels.wrecks.show = on['w:all'] && zB2;
    if (store.points['u:cultural']) store.points['u:cultural'].show = on['u:cultural'] && zB2;
    if (store.points['u:mixed']) store.points['u:mixed'].show = on['u:mixed'] && zB2;
    if (store.points['u:danger']) store.points['u:danger'].show = on['u:danger'] && zB2;
    if (store.labels.unesco) store.labels.unesco.show = on['u:danger'] && zB2;
    ARCH.forEach(function (c) { if (store.points['x:' + c.key]) store.points['x:' + c.key].show = on['x:' + c.key] && zB3; });
    if (store.lines['x:roads']) store.lines['x:roads'].show = on['x:ancient-road'] && zB2;
    if (store.labels.archaeology) store.labels.archaeology.show = ARCH.some(function (c) { return on['x:' + c.key]; }) && zB3;
    if (store.viewer) store.viewer.scene.requestRender();
  }

  /* ---------- attach ---------- */
  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) {
      store.viewer = viewer; store.built = false;
      store.points = {}; store.chips = {}; store.labels = {}; store.lines = {};
    }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.siteKind) select(picked.id);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchAll();
      if (window.CIZoom) window.CIZoom.register('sites', applyVisibility);
      setInterval(function () { if (Date.now() - store.lastFetch > 30 * 60e3) fetchAll(); }, 60000);
      var lb = document.getElementById('layers-body');
      if (lb && !store._panelObs) {
        store._panelObs = new MutationObserver(function () { injectPanelSection(false); });
        store._panelObs.observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.sitesKey) return;
          on[cb.dataset.sitesKey] = cb.checked; saveOn(); applyVisibility();
          injectPanelSection(true);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeSites = {
    attach: attach,
    ready: false,
    stats: function () {
      return { ancient: store.data.ancient.length, military: store.data.military.length, science: store.data.science.length, bunkers: store.data.bunkers.length, wrecks: store.data.wrecks.length, unesco: store.data.unesco.length, archaeology: store.data.archaeology.length,
        totals: { ancient: store.cats.ancient ? store.cats.ancient.total : 0, military: store.cats.military ? store.cats.military.total : 0, science: store.cats.science ? store.cats.science.total : 0, bunkers: store.cats.bunkers ? store.cats.bunkers.total : 0, wrecks: store.cats.wrecks ? store.cats.wrecks.total : 0, unesco: store.cats.unesco ? store.cats.unesco.total : 0, archaeology: store.cats.archaeology ? store.cats.archaeology.total : 0 } };
    },
    _store: store,
  };
})();
