/* GLOBE RADIO LAYER (2026-12-28)
   Live radio stations from the Radio Browser catalog (GET /api/radio?geo=1)
   on the Cesium globe — the Radio Garden interaction: spin the globe,
   click a place, hear it. Only the catalog's GEO-LOCATED subset can be
   dotted (records whose source entry carries coordinates); the rest of
   the catalog is searchable in the LISTEN panel and is never placed by
   guesswork. Coverage is stated in the layers panel, from the catalog
   itself.

   Rendering discipline mirrors the universities/cameras layers: stations
   aggregate into ~2° grid cells (one point per cell, sized by station
   count, dense cells labeled), so the layer stays readable at globe
   distance and honest at street distance — a cell point means "stations
   around here", and clicking it lists the actual stations.
   Removable with broadcast.js (playback) — this file only renders. */
(function () {
  'use strict';
  var CELL = 2; // degrees
  var cells = {};       // key -> {lat, lon, n, stations:[top 60 by votes], label}
  var cellList = [];
  var recordsCache = null; // fetched geo records — attach() can run more than
                           // once (the app re-inits the globe on refresh);
                           // rebuilds come from this cache synchronously so
                           // a slow re-fetch can never blank the layer
  var prims = null, labels = null, pickHandler = null, renderFn = null;
  var viewerRef = null;
  var on = false; /* CALM DEFAULT (Dec 28, the operator 1:14 PM): radio is a catalog layer, OFF at first boot; saved ci.radio wins */
  try { var savedRadio = localStorage.getItem('ci.radio'); if (savedRadio !== null) on = savedRadio !== 'off'; } catch (e) { /* private mode */ }

  var esc = window.GlobeKit.esc; /* canonical copy lives in globe-kit.js */

  function buildCells(records) {
    // Build into temp structures and swap at the end — a rebuild never
    // leaves the layer empty while it runs.
    var nc = {}, nl = [];
    records.forEach(function (r) {
      if (r.lat == null || r.lon == null) return;
      var key = Math.floor(r.lat / CELL) + ':' + Math.floor(r.lon / CELL);
      var c = nc[key];
      if (!c) { c = nc[key] = { lat: 0, lon: 0, n: 0, stations: [] }; nl.push(c); }
      c.n++; c.lat += r.lat; c.lon += r.lon; c.stations.push(r);
    });
    nl.forEach(function (c) {
      c.lat /= c.n; c.lon /= c.n;
      c.stations.sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); });
      var top = c.stations[0] || {};
      c.label = (top.state || top.country || 'Stations') + (c.n > 1 ? ' · ' + c.n : '');
      c.stations = c.stations.slice(0, 60);
    });
    nl.sort(function (a, b) { return b.n - a.n; });
    cells = nc; cellList = nl;
  }

  function render() {
    if (!viewerRef || !window.Cesium) return;
    var C = window.Cesium;
    if (prims) { try { viewerRef.scene.primitives.remove(prims); } catch (e) { /* gone */ } prims = null; }
    if (labels) { try { viewerRef.scene.primitives.remove(labels); } catch (e) { /* gone */ } labels = null; }
    if (!on || !cellList.length) return;
    /* Icon audit (Lane 6): cells render as the broadcast-tower chip
       (GlobeGlyphs 'tower' = board.js 'tower' comms glyph) sized by
       station count — radio places read as broadcast places, in the
       one icon language, not anonymous amber dots. The cell's count
       stays in its label. Point fallback if glyphs are missing. */
    var G = window.GlobeGlyphs;
    prims = G ? new C.BillboardCollection() : new C.PointPrimitiveCollection();
    labels = new C.LabelCollection();
    var amber = C.Color.fromCssColorString('#ffb35c');
    cellList.forEach(function (c) {
      var sz = Math.min(24, 13 + 3.4 * Math.log10(c.n + 1));
      var p = G ? prims.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        image: G.chip('tower'), width: sz, height: sz,
      }) : prims.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        color: amber, outlineColor: C.Color.BLACK, outlineWidth: 1.5,
        pixelSize: Math.min(13, 4.5 + 3.2 * Math.log10(c.n + 1)),
      });
      p.__radioCell = c;
    });
    // Labels: densest cells only, decluttered by angular separation that
    // tightens as the camera descends (same discipline as app.js labels).
    var camH = viewerRef.camera.positionCartographic.height;
    var minSep = camH > 6000000 ? 0.16 : camH > 2500000 ? 0.08 : camH > 900000 ? 0.035 : 0.012;
    var placed = [];
    var maxLabels = camH > 6000000 ? 10 : camH > 2500000 ? 16 : 26;
    for (var i = 0; i < cellList.length && placed.length < maxLabels; i++) {
      var c = cellList[i];
      var ok = true;
      for (var j = 0; j < placed.length; j++) {
        var dLat = (c.lat - placed[j].lat) * Math.PI / 180, dLon = (c.lon - placed[j].lon) * Math.PI / 180;
        if (Math.sqrt(dLat * dLat + dLon * dLon) < minSep) { ok = false; break; }
      }
      if (!ok) continue;
      placed.push(c);
      labels.add({
        position: C.Cartesian3.fromDegrees(c.lon, c.lat),
        text: c.label,
        font: '11px system-ui, sans-serif',
        fillColor: C.Color.fromCssColorString('#ffd9a0'),
        outlineColor: C.Color.BLACK, outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -13),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        translucencyByDistance: new C.NearFarScalar(400000, 1.0, 9000000, 0.15),
      });
    }
    viewerRef.scene.primitives.add(prims);
    viewerRef.scene.primitives.add(labels);
  }

  function attach(viewer) {
    viewerRef = viewer;
    if (pickHandler) { try { pickHandler.destroy(); } catch (e) { /* gone */ } }
    pickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    pickHandler.setInputAction(function (m) {
      if (!on) return;
      var picked = viewer.scene.pick(m.position);
      var cell = picked && picked.primitive && picked.primitive.__radioCell;
      if (!cell) return;
      if (window.CIBroadcast) {
        window.CIBroadcast.openRadioList({
          title: 'LISTEN — ' + (cell.label || 'STATIONS').toUpperCase(),
          stations: cell.stations,
          note: cell.n + ' working station' + (cell.n === 1 ? '' : 's') + ' geo-located in this area' + (cell.n > cell.stations.length ? ' — top ' + cell.stations.length + ' by listener votes shown' : '') + '. Click one to play it.',
          footer: 'Source: Radio Browser community database (working stations only). The full catalog — including stations without published coordinates — is in the top-bar LISTEN search.',
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    if (renderFn) viewer.scene.postRender.removeEventListener(renderFn);
    var lastH = 0;
    renderFn = function () {
      var h = viewer.camera.positionCartographic.height;
      if (Math.abs(h - lastH) / Math.max(1, lastH) > 0.45) { lastH = h; render(); }
    };
    viewer.scene.postRender.addEventListener(renderFn);
    if (recordsCache) { buildCells(recordsCache); render(); }
    fetch('/api/radio?geo=1&limit=60000').then(function (r) { return r.json(); }).then(function (d) {
      recordsCache = d.records || [];
      buildCells(recordsCache);
      render();
      var cnt = document.getElementById('lp-radio-count');
      if (cnt) cnt.textContent = cellList.length ? (d.geoTotal || 0).toLocaleString() + ' geo-located · ' + cellList.length.toLocaleString() + ' places' : 'catalog empty';
    }).catch(function () { /* catalog not landed yet — layer stays as-is, summary line says so */ });
    fetch('/api/radio/summary').then(function (r) { return r.json(); }).then(function (s) {
      var el = document.getElementById('lp-radio-note');
      if (el && s && s.total) {
        var pct = s.total ? Math.round(1000 * (s.geoTotal || 0) / s.total) / 10 : 0;
        el.textContent = 'Radio Browser: ' + s.total.toLocaleString() + ' working stations; ' + (s.geoTotal || 0).toLocaleString() + ' (' + pct + '%) carry coordinates and are dotted here. The rest are in LISTEN search — never placed by guesswork.';
      }
    }).catch(function () { /* keep the static note */ });
  }

  function setOn(v) {
    on = !!v;
    try { localStorage.setItem('ci.radio', on ? 'on' : 'off'); } catch (e) { /* noop */ }
    render();
  }

  // Self-heal: if a scene/viewer rebuild dropped the primitives while the
  // cells live in memory, put them back — checked cheaply every 25 s.
  setInterval(function () {
    if (viewerRef && on && cellList.length && !prims) render();
  }, 25000);

  /* Layers-panel section — injected when app.js builds #layers-body
     (same MutationObserver pattern as the universities section). */
  function sectionHtml() {
    return '<div class="lp-sec" id="radio-lp-sec">' +
      '<div class="lp-h">LISTEN — LIVE RADIO</div>' +
      '<label class="lp-row"><input type="checkbox" id="lp-radio"' + (on ? ' checked' : '') + '> Radio stations <span class="lp-count" id="lp-radio-count"></span></label>' +
      '<div class="lp-note" id="lp-radio-note">Radio Browser community database — working stations only; the geo-located subset is dotted, everything is searchable in LISTEN.</div>' +
      '<label class="lp-row"><button type="button" class="lp-mini-btn" id="lp-watch-open">WATCH — live TV channels</button></label>' +
      '<div class="lp-note">TV channels are watched, not dotted: a channel\'s country is real, a street address would be invented. WATCH opens the channel panel.</div>' +
      '</div>';
  }
  function injectSection() {
    var body = document.getElementById('layers-body');
    if (!body || document.getElementById('radio-lp-sec')) return;
    var div = document.createElement('div');
    div.innerHTML = sectionHtml();
    body.appendChild(div.firstChild);
    var cb = document.getElementById('lp-radio');
    if (cb) cb.addEventListener('change', function () { setOn(cb.checked); });
    var wb = document.getElementById('lp-watch-open');
    if (wb) wb.addEventListener('click', function () { if (window.CIBroadcast) window.CIBroadcast.openWatch(); });
  }
  var obs = new MutationObserver(injectSection);
  if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  injectSection();

  window.GlobeRadio = { attach: attach, setOn: setOn, isOn: function () { return on; }, _cells: function () { return cellList; } };
})();
