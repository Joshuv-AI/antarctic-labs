/* GLOBE MOVEMENT — air / sea / rail movement glyphs for the Cesium parent
   globe (Lane 6 icon audit, 2026-12-28). Closes the globe's biggest
   coverage gap: app.js drew aircraft as bare 5px dots (military and civil
   the SAME sky color) and did not draw vessels, USNI reported positions,
   or trains at all, while the boards render all of them in the movement
   icon contract language. This module renders the canonical snapshot
   layers (snap.layers.aircraft / civilAircraft / vessels /
   vesselsReported / trains) with that exact contract:

   - Aircraft: ONE plane glyph (GlobeGlyphs.bare('plane') = board
     PLANE_SVG), three sizes by `size` — heavy 22 / large 16 / light 11 px.
     Military = signal orange #FF7A29, civil = sky #7FCEF0. Rotated to
     `track` (billboard rotation is CCW-positive; the board's CSS rotation
     is CW-positive, so the sign flips — same final orientation).
   - Vessels: ONE ship glyph (board SHIP_SVG), colored by `typeClass`
     (naval #FF5340, cargo #8FA8BF, tanker #B48CE8, passenger #3ED6B5,
     fishing #7BC96F, pleasure #F2E38A, other #9AA7B4), rotated to
     heading (fallback cog).
   - Reported (USNI): gold #D8C690 ship at 55% opacity + dashed ring
     billboard — visibly NOT live, same as the boards.
   - Trains: ONE train glyph (board TRAIN_SVG) in #D8B45A, unrotated,
     same as the boards' live-train pins.
   - Staleness is rendered, never hidden: fix age > 15 min draws at 40%
     opacity; core already prunes air > 45 min / sea > 60 min.

   Own BillboardCollections — app.js's entities.removeAll() never touches
   them; app.js skips its old aircraft dot block when this module exists
   and calls GlobeMovement.attach beside the other globe modules.
   Toggles: aircraft / civil follow the main layers-panel rows (app.js
   data-kind="layer" checkboxes — read live from the DOM so Lane 5's
   panel stays the single owner); vessels / reported / trains get rows
   in this module's own panel section (data-gmv-key), default ON,
   persisted in localStorage 'gmvLayers.v1'. */
(function () {
  'use strict';
  var MIL_COLOR = '#FF7A29', CIV_COLOR = '#7FCEF0', TRAIN_COLOR = '#D8B45A', REP_COLOR = '#D8C690';
  var AIR_PX = { heavy: 22, large: 16, light: 11 };
  var VESSEL_COLORS = { naval: '#FF5340', cargo: '#8FA8BF', tanker: '#B48CE8', passenger: '#3ED6B5', fishing: '#7BC96F', pleasure: '#F2E38A', other: '#9AA7B4' };
  var store = { viewer: null, built: false, colls: {}, snap: null, lastFetch: 0, panelObs: false };
  var on = { vessels: true, reported: true, trains: true };
  try { var v = JSON.parse(localStorage.getItem('gmvLayers.v1') || '{}'); ['vessels', 'reported', 'trains'].forEach(function (k) { if (typeof v[k] === 'boolean') on[k] = v[k]; }); } catch (e) {}
  function saveOn() { try { localStorage.setItem('gmvLayers.v1', JSON.stringify(on)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function panelOn(key) {
    var cb = document.querySelector('#layers-body input[data-kind="layer"][data-key="' + key + '"]');
    return cb ? cb.checked : true;
  }
  /* Zoom gating (the operator item 15): military aircraft are a core layer —
     always. Civil aircraft are dense and secondary → REGION band (B2).
     Live AIS vessels → CONTINENT band (B1). Live trains → B2. Reported
     (USNI) positions are not named in the policy and stay as they were
     (toggle-only). Stale/ghost alpha handling is untouched. */
  function zg(b) { return !window.CIZoom || window.CIZoom.atLeast(b); }
  function staleAlpha(seen, now) {
    if (!seen) return 1;
    var age = now - seen;
    return age > 15 * 60e3 ? 0.4 : 1;
  }

  function fetchSnap() {
    store.lastFetch = Date.now();
    return fetch('/api/snapshot', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var s = j && (j.snapshot || j);
      if (s && (s.layers || s.events)) { store.snap = s; build(); injectPanelSection(true); }
      window.GlobeMovement.ready = true;
    }).catch(function () { /* last-good stays */ });
  }

  function clearColls() {
    var v = store.viewer;
    Object.keys(store.colls).forEach(function (k) { if (store.colls[k] && v) v.scene.primitives.remove(store.colls[k]); });
    store.colls = {};
  }
  function build() {
    var v = store.viewer, C = window.Cesium, G = window.GlobeGlyphs;
    if (!v || !C || !G || !store.snap) return;
    clearColls();
    var L = store.snap.layers || {}, now = Date.now();
    var mk = function (key) { var c = new C.BillboardCollection(); store.colls[key] = c; v.scene.primitives.add(c); return c; };
    /* aircraft — mil + civil, contract glyphs */
    var air = mk('air');
    var addAir = function (p, mil) {
      if (p.lat == null || p.lon == null) return;
      var px = AIR_PX[p.size] || AIR_PX.large;
      var bb = air.add({
        position: C.Cartesian3.fromDegrees(p.lon, p.lat, (p.alt || 0) * 0.3048),
        image: G.bare('plane'), width: px, height: px,
        color: C.Color.fromCssColorString(mil ? MIL_COLOR : CIV_COLOR).withAlpha(staleAlpha(p.seen, now)),
        rotation: -C.Math.toRadians(p.track || 0),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      });
      bb.id = { gmvKind: mil ? 'mil' : 'civ', hex: p.hex || null, callsign: p.callsign || null };
    };
    if (panelOn('aircraft')) (L.aircraft || []).forEach(function (p) { addAir(p, true); });
    if (panelOn('civilAircraft') && zg('B2')) (L.civilAircraft || []).forEach(function (p) { addAir(p, false); });
    /* vessels — live AIS by class */
    if (on.vessels && zg('B1')) {
      var sea = mk('sea');
      (L.vessels || []).forEach(function (p) {
        if (p.lat == null || p.lon == null) return;
        var col = VESSEL_COLORS[p.typeClass || 'other'] || VESSEL_COLORS.other;
        var bb = sea.add({
          position: C.Cartesian3.fromDegrees(p.lon, p.lat),
          image: G.bare('ship'), width: 17, height: 17,
          color: C.Color.fromCssColorString(col).withAlpha(staleAlpha(p.seen, now)),
          rotation: -C.Math.toRadians(p.heading != null ? p.heading : (p.cog || 0)),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
        bb.id = { gmvKind: 'vessel', mmsi: p.mmsi || null, name: p.name || null, typeClass: p.typeClass || 'other' };
      });
    }
    /* reported naval — gold, 55%, dashed ring, never live */
    if (on.reported) {
      var rep = mk('rep');
      (L.vesselsReported || []).forEach(function (p) {
        if (p.lat == null || p.lon == null) return;
        var ring = rep.add({ position: C.Cartesian3.fromDegrees(p.lon, p.lat), image: G.ring(REP_COLOR), width: 27, height: 27, color: C.Color.WHITE.withAlpha(0.85), disableDepthTestDistance: Number.POSITIVE_INFINITY });
        ring.id = { gmvKind: 'reported', name: p.name || null };
        var bb = rep.add({
          position: C.Cartesian3.fromDegrees(p.lon, p.lat),
          image: G.bare('ship'), width: 19, height: 19,
          color: C.Color.fromCssColorString(REP_COLOR).withAlpha(0.55),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
        bb.id = { gmvKind: 'reported', name: p.name || null, asOf: p.asOf || null };
      });
    }
    /* trains — one glyph, gold, unrotated (board treatment) */
    if (on.trains && zg('B2')) {
      var rail = mk('rail');
      (L.trains || []).forEach(function (p) {
        if (p.lat == null || p.lon == null) return;
        var bb = rail.add({
          position: C.Cartesian3.fromDegrees(p.lon, p.lat),
          image: G.bare('train'), width: 17, height: 17,
          color: C.Color.fromCssColorString(TRAIN_COLOR).withAlpha(staleAlpha(p.seen, now)),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
        bb.id = { gmvKind: 'train', name: p.name || p.title || null };
      });
    }
    v.scene.requestRender();
  }

  /* ---------- layers panel section ---------- */
  function counts() {
    var L = (store.snap && store.snap.layers) || {};
    return { vessels: (L.vessels || []).length, reported: (L.vesselsReported || []).length, trains: (L.trains || []).length };
  }
  function panelHtml() {
    var n = counts();
    var row = function (key, label, color, cnt) {
      return '<label class="lp-row' + (on[key] ? '' : ' off') + '"><input type="checkbox" data-gmv-key="' + key + '"' + (on[key] ? ' checked' : '') + '><span><span class="gmv-dot" style="background:' + color + '"></span>' + label + '</span><span class="cnt">' + cnt + '</span></label>';
    };
    return '<div class="lp-sec">MOVEMENT — SEA &amp; RAIL</div>' +
      row('vessels', 'Vessels — live AIS', '#8FA8BF', n.vessels) +
      row('reported', 'Naval — reported (USNI)', REP_COLOR, n.reported) +
      row('trains', 'Trains — live', TRAIN_COLOR, n.trains) +
      '<div class="lp-note">Aircraft (mil + civil) are toggled by the MAP LAYERS rows above. Ship color = vessel class; reported positions are gold at 55% with a dashed ring — never live AIS.</div>';
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('gmv-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'gmv-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  function applyVisibility() { build(); }

  /* ---------- selection card (GAP-1, flow audit Dec 28) ----------
     Movement billboards always carried pick ids, but no handler was
     registered — clicks were silently dead, unlike every other globe
     module. This wires the same pick → card pattern: LEFT_CLICK picks
     the billboard, the record is re-found in the live snapshot layers,
     and a card in the shared wd-card language shows its facts. */
  function ensureCard() {
    var card = document.getElementById('gmv-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'gmv-card'; card.hidden = true;
    card.innerHTML = '<button id="gmv-card-x" aria-label="Close">×</button><div id="gmv-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#gmv-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function findRec(idObj) {
    var L = (store.snap && store.snap.layers) || {};
    if (idObj.gmvKind === 'mil' || idObj.gmvKind === 'civ') {
      var arr = (idObj.gmvKind === 'mil' ? L.aircraft : L.civilAircraft) || [];
      return arr.filter(function (p) {
        return (idObj.hex && p.hex === idObj.hex) || (idObj.callsign && p.callsign === idObj.callsign);
      })[0] || null;
    }
    if (idObj.gmvKind === 'vessel') return (L.vessels || []).filter(function (p) { return p.mmsi === idObj.mmsi; })[0] || null;
    if (idObj.gmvKind === 'reported') return (L.vesselsReported || []).filter(function (p) { return p.name === idObj.name; })[0] || null;
    if (idObj.gmvKind === 'train') return (L.trains || []).filter(function (p) { return (p.name || p.title) === idObj.name; })[0] || null;
    return null;
  }
  function row(k, v) { return v == null || v === '' ? '' : '<div class="wd-card-r">' + k + ' ' + esc(v) + '</div>'; }
  function select(idObj) {
    if (!idObj || !idObj.gmvKind) return;
    var p = findRec(idObj);
    var card = ensureCard(); card.hidden = false;
    var body = document.getElementById('gmv-card-body');
    if (!p) {
      body.innerHTML = '<div class="wd-card-k">MOVEMENT</div><div class="wd-card-t">Track ended</div>' +
        '<div class="wd-card-r">This contact has left the live snapshot since it was drawn.</div>';
      return;
    }
    if (idObj.gmvKind === 'mil' || idObj.gmvKind === 'civ') {
      body.innerHTML =
        '<div class="wd-card-k">' + (idObj.gmvKind === 'mil' ? 'MILITARY AIRCRAFT — LIVE' : 'CIVIL AIRCRAFT — LIVE') + '</div>' +
        '<div class="wd-card-t">' + esc(p.callsign || p.hex || 'Unknown') + '</div>' +
        row('TYPE', p.type) + row('ALT', p.alt != null ? Number(p.alt).toLocaleString('en-US') + ' FT' : null) +
        row('SPEED', p.gs != null ? p.gs + ' KT' : null) + row('HEADING', p.track != null ? p.track + '°' : null) +
        row('SOURCE', p.src);
    } else if (idObj.gmvKind === 'vessel') {
      body.innerHTML =
        '<div class="wd-card-k">VESSEL — LIVE AIS</div>' +
        '<div class="wd-card-t">' + esc(p.name || ('MMSI ' + (p.mmsi || '—'))) + '</div>' +
        row('CLASS', p.typeClass) + row('COURSE', p.cog != null ? Math.round(p.cog) + '°' : null) +
        row('SPEED', p.sog != null ? p.sog + ' KT' : null) + row('MMSI', p.mmsi);
    } else if (idObj.gmvKind === 'reported') {
      body.innerHTML =
        '<div class="wd-card-k">NAVAL — REPORTED POSITION (USNI)</div>' +
        '<div class="wd-card-t">' + esc(p.name || 'Reported vessel') + '</div>' +
        '<div class="wd-card-r">Reported position — not live AIS. Shown at the place and date the source article states.</div>' +
        row('AS OF', p.asOf);
    } else if (idObj.gmvKind === 'train') {
      body.innerHTML =
        '<div class="wd-card-k">TRAIN — LIVE</div>' +
        '<div class="wd-card-t">' + esc(p.name || p.title || 'Train') + '</div>' +
        row('SPEED', p.speedKmh != null ? p.speedKmh + ' KM/H' : null) +
        row('STATUS', p.status) + row('SOURCE', p.src);
    }
  }

  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.colls = {}; }
    if (!store.built) {
      store.built = true;
      if (window.CIZoom) window.CIZoom.register('movement', applyVisibility);
      var pickHandler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      pickHandler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && picked.id.gmvKind) select(picked.id);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchSnap();
      setInterval(function () { if (Date.now() - store.lastFetch > 45e3) fetchSnap(); }, 20000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset) return;
          if (cb.dataset.gmvKey) { on[cb.dataset.gmvKey] = cb.checked; saveOn(); applyVisibility(); injectPanelSection(true); }
          else if (cb.dataset.kind === 'layer' && (cb.dataset.key === 'aircraft' || cb.dataset.key === 'civilAircraft')) applyVisibility();
        });
        injectPanelSection(false);
      }
    } else if (store.snap) build();
  }

  window.GlobeMovement = {
    attach: attach,
    ready: false,
    stats: function () { var n = counts(); var L = (store.snap && store.snap.layers) || {}; return { mil: (L.aircraft || []).length, civ: (L.civilAircraft || []).length, vessels: n.vessels, reported: n.reported, trains: n.trains }; },
    _store: store,
  };
})();
