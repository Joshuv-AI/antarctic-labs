/* BASEMAP STYLE GALLERY (R-C restoration, 2027-01-01 — NOCTVRN pick
   N10-B, fidelity ledger F46).
   The pick: a "BASEMAP STYLE" card whose thumbnails show THIS AREA in
   each style — pick from pictures, not names. The shipped board had
   only MAP | SAT text buttons; the gallery door had been deleted by M1
   as a fake promise. This module makes the promise real:

   · Every thumbnail is a REAL render of the current map centre at the
     current zoom, produced by a throwaway offscreen MapLibre map
     (preserveDrawingBuffer) running the actual style variant, then
     captured from its canvas. Nothing is a stock image or a gradient.
   · Styles are only what the data honestly supports:
       SHEET   — the Protomaps vector sheet, as shipped.
       TERRAIN — the same sheet + Mapterhorn hillshade (DEM in the
                 style). In the demo bundle there is no DEM (board.js
                 strips it, __terrainDemoOff) — the TERRAIN thumb then
                 renders the sheet and the card says so.
       TOPO    — hillshade + the USGS topo raster the board already
                 carries (/tiles/usgs, US coverage). Outside the US the
                 topo tiles are absent and the render is the hillshade
                 sheet — the description line states this; the thumb is
                 whatever truly renders, never a fabricated topo sheet.
       SAT     — the EOX Sentinel-2 cloudless floor the board's SAT
                 button already raises.
   · A style whose render fails or times out gets an explicit
     UNAVAILABLE thumb — never a placeholder picture.
   · Picking a card applies through board.js's __ciApplyBasemapStyle,
     the same vis flags the Layers panel drives, so the three controls
     can never disagree.

   Opened from the STYLE button in the bottom-left view cluster
   (board.html). Removable: delete this file + board-styles.css + the
   button + the loader lines in board.html. */
(function () {
  'use strict';

  var STYLES = [
    { id: 'sheet',   name: 'SHEET',   desc: 'The plain vector sheet — fastest, no relief, no imagery.' },
    { id: 'terrain', name: 'TERRAIN', desc: 'Hillshade from the Mapterhorn DEM — the same ground with its relief lit. No imagery cost; works offline inside packs.' },
    { id: 'topo',    name: 'TOPO',    desc: 'USGS topo sheets over the hillshade sheet. US coverage only — outside the US the topo sheet is absent and the hillshade sheet is what renders.' },
    { id: 'sat',     name: 'SAT',     desc: 'Sentinel-2 cloudless imagery (EOX) — real photography of this area, composited cloud-free.' },
  ];
  var card = null, open = false, rendering = false, thumbs = {};

  function liveMap() { return window.__boardMap || null; }
  function selectedId() { return window.__ciBasemapStyle || 'terrain'; }

  function buildCard() {
    card = document.createElement('div');
    card.id = 'ci-style-gallery';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Basemap style');
    var h = '<div class="csg-head"><span class="csg-title">BASEMAP STYLE</span>' +
      '<button type="button" class="csg-x" aria-label="Close style gallery">✕</button></div>' +
      '<div class="csg-sub">Pick from pictures, not names · the gallery shows this area in every style</div>' +
      '<div class="csg-grid">';
    STYLES.forEach(function (s) {
      h += '<button type="button" class="csg-thumb" data-style="' + s.id + '">' +
        '<span class="csg-imgwrap"><span class="csg-state">RENDERING…</span></span>' +
        '<span class="csg-name">' + s.name + '</span></button>';
    });
    h += '</div><div class="csg-desc"></div>';
    if (window.__terrainDemoOff) h += '<div class="csg-note">DEMO BUILD — no terrain store ships with it, so TERRAIN and TOPO render the sheet here; on the server build they render real hillshade.</div>';
    card.innerHTML = h;
    card.hidden = true;
    document.body.appendChild(card);
    card.querySelector('.csg-x').onclick = close;
    card.querySelectorAll('.csg-thumb').forEach(function (b) {
      b.onclick = function () { apply(b.dataset.style); };
    });
    paintSelection();
  }
  function paintSelection() {
    if (!card) return;
    var sel = selectedId();
    card.querySelectorAll('.csg-thumb').forEach(function (b) {
      b.classList.toggle('on', b.dataset.style === sel);
    });
    var s = STYLES.find(function (x) { return x.id === sel; });
    var d = card.querySelector('.csg-desc');
    if (d && s) d.innerHTML = '<b>' + s.name + '</b> · ' + s.desc;
  }
  function apply(id) {
    if (window.__ciApplyBasemapStyle) window.__ciApplyBasemapStyle(id);
    paintSelection();
  }

  function variantStyle(base, id) {
    var style = JSON.parse(JSON.stringify(base));
    if (window.__terrainDemoOff && style.sources && style.sources['mapterhorn-dem']) {
      delete style.sources['mapterhorn-dem'];
      style.layers = style.layers.filter(function (l) { return l.source !== 'mapterhorn-dem'; });
    }
    var hill = style.layers.find(function (l) { return l.id === 'ci-hillshade'; });
    if (hill) { hill.layout = hill.layout || {}; hill.layout.visibility = (id === 'terrain' || id === 'topo') ? 'visible' : 'none'; }
    if (id === 'topo') {
      style.sources['usgs-topo'] = { type: 'raster', tiles: ['/tiles/usgs/{z}/{x}/{y}.png'], tileSize: 256, attribution: 'USGS The National Map' };
      style.layers.push({ id: 'usgs-topo', type: 'raster', source: 'usgs-topo', paint: { 'raster-opacity': 0.85 } });
    }
    if (id === 'sat') {
      style.sources['ci-satfloor'] = { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, attribution: 'Sentinel-2 cloudless © EOX' };
      style.layers.push({ id: 'ci-satfloor', type: 'raster', source: 'ci-satfloor', paint: { 'raster-opacity': 1 } });
    }
    return style;
  }

  function renderThumb(base, s, done) {
    var wrap = card.querySelector('.csg-thumb[data-style="' + s.id + '"] .csg-imgwrap');
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:232px;height:150px;';
    document.body.appendChild(host);
    var m = null, finished = false;
    var timer = setTimeout(function () { finish(null, 'timed out'); }, 9000);
    function finish(url, err) {
      if (finished) return; finished = true;
      clearTimeout(timer);
      try { if (m) m.remove(); } catch (e) {}
      try { host.remove(); } catch (e) {}
      if (url) {
        wrap.innerHTML = '';
        var img = document.createElement('img');
        img.src = url; img.alt = s.name + ' style at the current map centre';
        wrap.appendChild(img);
        thumbs[s.id] = url;
      } else {
        wrap.innerHTML = '<span class="csg-state bad">UNAVAILABLE — ' + (err || 'render failed') + '</span>';
      }
      done();
    }
    try {
      var lm = liveMap();
      m = new maplibregl.Map({
        container: host,
        style: variantStyle(base, s.id),
        center: lm ? lm.getCenter() : [0, 20],
        zoom: lm ? Math.min(15, Math.max(2, lm.getZoom())) : 5,
        interactive: false, attributionControl: false, fadeDuration: 0,
        preserveDrawingBuffer: true,
      });
      // A raster variant whose tile service errored on EVERY fetch must
      // not present the empty underlay as its picture — that would be a
      // fabricated thumbnail. Track the variant source's tile events;
      // errors with zero loaded tiles downgrade to UNAVAILABLE.
      var srcId = s.id === 'topo' ? 'usgs-topo' : (s.id === 'sat' ? 'ci-satfloor' : null);
      var srcData = 0, srcErr = 0;
      if (srcId) {
        m.on('data', function (e) { if (e.sourceId === srcId && e.tile) srcData++; });
        m.on('error', function (e) { if (e && e.sourceId === srcId) srcErr++; });
      }
      var idleTimer = null;
      m.on('idle', function () {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
          if (srcId && srcErr > 0 && srcData === 0) {
            finish(null, 'imagery tiles unreachable from this network — the style exists, its tile service did not answer');
            return;
          }
          try { finish(m.getCanvas().toDataURL('image/png')); }
          catch (e) { finish(null, 'canvas capture blocked'); }
        }, 350);
      });
    } catch (e) { finish(null, e.message); }
  }

  function renderAll() {
    if (rendering) return;
    var lm = liveMap();
    if (!lm) return;
    rendering = true;
    fetch('/assets/ci-style.json').then(function (r) { return r.json(); }).then(function (base) {
      if (window.__tilesetActive) base.sources.basemap.url = window.__tilesetActive;
      var i = 0;
      (function next() {
        if (i >= STYLES.length) { rendering = false; return; }
        renderThumb(base, STYLES[i++], next);
      })();
    }).catch(function () {
      rendering = false;
      card.querySelectorAll('.csg-state').forEach(function (n) { n.textContent = 'UNAVAILABLE — style sheet failed to load'; n.classList.add('bad'); });
    });
  }

  function openCard() {
    if (!card) buildCard();
    card.hidden = false;
    open = true;
    paintSelection();
    renderAll(); // fresh pictures of THIS area, every open
    if (window.CIRail && CIRail.esc) CIRail.esc.push('ci-styles', close);
  }
  function close() {
    if (!open) return;
    open = false;
    if (card) card.hidden = true;
    if (window.CIRail && CIRail.esc) CIRail.esc.clear('ci-styles');
  }
  function toggle() { open ? close() : openCard(); }

  function wire() {
    var btn = document.getElementById('ci-style-gallery-btn');
    if (btn) btn.addEventListener('click', toggle);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  window.CIStyles = { open: openCard, close: close, toggle: toggle, state: function () { return { open: open, thumbs: Object.keys(thumbs) }; } };
})();
