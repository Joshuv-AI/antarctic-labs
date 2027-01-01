/* VIEWSHED PLATE (R-C restoration, 2027-01-01 — NOCTVRN pick N5-A,
   fidelity ledger F41).
   The pick: seen ground filled, unseen left dark, a plate carrying
   "VIEWSHED · <place> — NN% SEEN of the N km disc", radius toggles
   1 / 3 / 5 KM, eye toggles STANDING 1.7 M / PRONE 0.4 M, and an
   estimate label naming the raster and the method.

   Everything drawn here comes from a REAL computation:
   POST /api/terrain/viewshed runs radial line-of-sight over the
   Mapterhorn DEM store (src/navterrain.js viewshed(): 256 azimuths,
   ~15 m steps, standard-refraction curvature drop, area-weighted
   SEEN %). This module renders the returned radial polygon as the
   filled shed and the disc-minus-shed as the dark remainder. When the
   DEM store has no tile for the point, the server answers 404 and the
   plate says exactly that — no decorative disc is ever drawn. (In the
   static demo bundle there is no terrain store at all; the plate
   states that instead of pretending.)

   The pick's estimate line claims "terrain + buildings + woods" from
   a 3 m raster; ours is terrain only from the Mapterhorn DEM
   (Copernicus GLO-30 / national LiDAR postings) and the label below
   says so — the one deliberate wording difference from the frame,
   made because the frame's claim would be false here.

   Opened from the dial's VIEWSHED sector (point + marker rings) and
   BoardPins' marker actions. Removable: delete this file +
   board-viewshed.css + the loader lines in board.html. */
(function () {
  'use strict';

  var plate = null, openState = null, obsMarker = null, seq = 0;

  function $(sel) { return plate && plate.querySelector(sel); }
  function fmtCoord(lat, lon) {
    return Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S') + ' · ' +
      Math.abs(lon).toFixed(4) + '° ' + (lon >= 0 ? 'E' : 'W');
  }
  function destPt(lat, lon, distM, brgDeg) {
    var d = distM / 6371008.8, br = brgDeg * Math.PI / 180, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
    var lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [lo2 * 180 / Math.PI, la2 * 180 / Math.PI];
  }
  function discRing(lat, lon, radiusM) {
    var ring = [];
    for (var i = 0; i <= 128; i++) ring.push(destPt(lat, lon, radiusM, i / 128 * 360));
    return ring;
  }

  function buildPlate() {
    plate = document.createElement('div');
    plate.id = 'ci-viewshed-plate';
    plate.setAttribute('role', 'dialog');
    plate.setAttribute('aria-label', 'Viewshed');
    plate.innerHTML =
      '<div class="cvp-head"><span class="cvp-title">VIEWSHED</span>' +
      '<button type="button" class="cvp-x" aria-label="Close viewshed">✕</button></div>' +
      '<div class="cvp-where"></div>' +
      '<div class="cvp-seen"><span class="cvp-pct">—</span><span class="cvp-seenword">SEEN</span></div>' +
      '<div class="cvp-of"></div>' +
      '<div class="cvp-toggles">' +
      '<div class="cvp-group" role="group" aria-label="Radius">' +
      [1, 3, 5].map(function (km) { return '<button type="button" data-radius="' + km * 1000 + '">' + km + ' KM</button>'; }).join('') +
      '</div>' +
      '<div class="cvp-group" role="group" aria-label="Eye height">' +
      '<button type="button" data-eye="1.7">STANDING 1.7 M</button>' +
      '<button type="button" data-eye="0.4">PRONE 0.4 M</button>' +
      '</div></div>' +
      '<div class="cvp-note"></div>' +
      '<div class="cvp-est">ESTIMATE · MAPTERHORN DEM (COPERNICUS GLO-30 / NATIONAL LIDAR) · RADIAL LINE-OF-SIGHT, 256 AZIMUTHS · REFRACTION STANDARD · TERRAIN ONLY — NO BUILDINGS OR WOODS</div>';
    plate.hidden = true;
    document.body.appendChild(plate);
    plate.querySelector('.cvp-x').onclick = close;
    plate.querySelectorAll('[data-radius]').forEach(function (b) {
      b.onclick = function () { if (openState) { openState.radiusM = Number(b.dataset.radius); compute(); } };
    });
    plate.querySelectorAll('[data-eye]').forEach(function (b) {
      b.onclick = function () { if (openState) { openState.eyeM = Number(b.dataset.eye); compute(); } };
    });
  }
  function paintToggles() {
    if (!plate || !openState) return;
    plate.querySelectorAll('[data-radius]').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.radius) === openState.radiusM); });
    plate.querySelectorAll('[data-eye]').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.eye) === openState.eyeM); });
  }

  function drawLayers(data) {
    var map = window.__boardMap;
    if (!map) return;
    var shed = data.polygon.slice();
    if (shed.length && (shed[0][0] !== shed[shed.length - 1][0] || shed[0][1] !== shed[shed.length - 1][1])) shed.push(shed[0]);
    var fc = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'dark' }, geometry: { type: 'Polygon', coordinates: [discRing(data.lat, data.lon, data.radiusM), shed] } },
        { type: 'Feature', properties: { kind: 'shed' }, geometry: { type: 'Polygon', coordinates: [shed] } },
      ],
    };
    if (map.getSource('ci-viewshed')) map.getSource('ci-viewshed').setData(fc);
    else {
      map.addSource('ci-viewshed', { type: 'geojson', data: fc });
      map.addLayer({ id: 'ci-viewshed-dark', type: 'fill', source: 'ci-viewshed', filter: ['==', ['get', 'kind'], 'dark'], paint: { 'fill-color': '#02070c', 'fill-opacity': 0.52 } });
      map.addLayer({ id: 'ci-viewshed-fill', type: 'fill', source: 'ci-viewshed', filter: ['==', ['get', 'kind'], 'shed'], paint: { 'fill-color': '#17b6a4', 'fill-opacity': 0.34 } });
      map.addLayer({ id: 'ci-viewshed-edge', type: 'line', source: 'ci-viewshed', filter: ['==', ['get', 'kind'], 'shed'], paint: { 'line-color': '#2ee6a8', 'line-width': 1.4, 'line-dasharray': [3, 2], 'line-opacity': 0.9 } });
    }
    if (obsMarker) { try { obsMarker.remove(); } catch (e) {} obsMarker = null; }
    var el = document.createElement('div');
    el.className = 'cvp-obs';
    el.innerHTML = '<span class="cvp-obs-dot"></span><span class="cvp-obs-label">OBSERVER</span>';
    obsMarker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([data.lon, data.lat]).addTo(map);
  }
  function clearLayers() {
    var map = window.__boardMap;
    if (map) {
      ['ci-viewshed-dark', 'ci-viewshed-fill', 'ci-viewshed-edge'].forEach(function (id) { if (map.getLayer(id)) map.removeLayer(id); });
      if (map.getSource('ci-viewshed')) map.removeSource('ci-viewshed');
    }
    if (obsMarker) { try { obsMarker.remove(); } catch (e) {} obsMarker = null; }
  }

  function compute() {
    if (!openState) return;
    var my = ++seq;
    paintToggles();
    $('.cvp-pct').textContent = '…';
    $('.cvp-of').textContent = 'computing line-of-sight over the DEM…';
    $('.cvp-note').textContent = '';
    if (window.__terrainDemoOff) {
      $('.cvp-pct').textContent = '—';
      $('.cvp-of').textContent = 'No terrain store ships in the demo build — the viewshed is computed from the DEM, never drawn decoratively, so there is nothing honest to show here. On the server build this plate computes for real.';
      return;
    }
    fetch('/api/terrain/viewshed', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: openState.lat, lon: openState.lon, radiusM: openState.radiusM, eyeM: openState.eyeM }),
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      if (my !== seq || !openState) return;
      if (!res.ok || !res.j.found) {
        $('.cvp-pct').textContent = '—';
        $('.cvp-of').textContent = 'No terrain data for this point in the DEM store — no shed is drawn, because a viewshed here is computed or it is nothing.';
        clearLayers();
        return;
      }
      var d = res.j;
      drawLayers(d);
      $('.cvp-pct').textContent = (d.seenPct == null ? '—' : Math.round(d.seenPct) + '%');
      $('.cvp-of').textContent = 'of the ' + (d.radiusM / 1000) + ' km disc, from this point · observer ground ' +
        (d.observerEle != null ? Math.round(d.observerEle) + ' m' : '—') + ' · eye ' + d.eyeM + ' m';
      $('.cvp-note').textContent = d.coveragePct < 100 ?
        'DEM coverage ' + Math.round(d.coveragePct) + '% of this disc — SEEN % is over the covered ground only; the rest is unknown, not unseen.' : '';
    }).catch(function () {
      if (my !== seq || !openState) return;
      $('.cvp-pct').textContent = '—';
      $('.cvp-of').textContent = 'The terrain service did not answer — no shed is drawn. A viewshed here is computed or it is nothing.';
      clearLayers();
    });
  }

  function openAt(lat, lon) {
    if (!plate) buildPlate();
    openState = { lat: lat, lon: lon, radiusM: 5000, eyeM: 1.7 };
    plate.hidden = false;
    $('.cvp-where').textContent = fmtCoord(lat, lon);
    compute();
    if (window.CIRail && CIRail.esc) CIRail.esc.push('ci-viewshed', close);
  }
  function close() {
    openState = null;
    seq++;
    if (plate) plate.hidden = true;
    clearLayers();
    if (window.CIRail && CIRail.esc) CIRail.esc.clear('ci-viewshed');
  }

  window.CIViewshed = {
    openAt: openAt,
    close: close,
    state: function () { return openState ? { open: true, lat: openState.lat, lon: openState.lon, radiusM: openState.radiusM, eyeM: openState.eyeM } : { open: false }; },
  };
})();
