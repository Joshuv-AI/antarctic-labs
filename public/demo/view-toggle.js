/* VIEW TOGGLE — globe ⇄ flat board (the operator, 2026-12-29 evening).
   His gap, in his words: wired capabilities need a way to be reached —
   and the two map views had no toggle. The globe reached a board only
   through the BOARDS ▾ picker or the zoom-floor chip; the board reached
   the globe only through the header's PARENT · GLOBAL link (which drops
   your place) or a button buried inside the nav panel.

   This module adds ONE persistent flip button to BOTH surfaces, riding
   the existing handoff machinery both ways — no parallel mechanism:
   - Globe → board: window.CIGlobeImagery.handoff() (globe-imagery.js) —
     nearest board to the camera center, place carried via ?navto=.
   - Board → globe: the ci.nav.globeTarget localStorage payload that
     board-nav.js's Globe button already writes and nav-home.js already
     consumes on arrival (globe frames where the board was left).

   PLACEMENT — UI-1 (2026-12-31): the bottom-left view cluster's
   #ci-vt-slot on each surface (the globe ⇄ board flip is a view
   control, WIRING-MAP §0). Falls back to the right-edge map-controls
   cluster (#map-controls / #board-map-controls) if the slot is absent.
   The corners were audited first: on the board every corner is spoken
   for (top-right + bottom-right stack behind the data column, left
   corners carry the layers control and the feed tile — the same audit
   board-revamp.js documents), and on the globe the bottom-right carries
   the region/coordinate readout + attribution, the top corners the
   bars. The cluster is the design's own free corridor on both maps,
   sits at the same relative spot on each, and is never covered by
   tiles, the header, or the bottom legend strip. The button inherits
   each cluster's own button styling — no new chrome language.

   Removable: delete this file + the two <script> tags (index.html,
   board.html). */
(function () {
  'use strict';

  /* ---------------- globe surface (index.html) ---------------- */
  function buildGlobeButton() {
    var cluster = document.getElementById('ci-vt-slot') || document.getElementById('map-controls');
    if (!cluster || document.getElementById('vt-toggle')) return true;
    if (!document.getElementById('globe-view')) return true; // not the globe page
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'vt-toggle';
    b.textContent = 'BOARD'; b.className = 'ci-vc-btn';
    b.title = 'Flat board — switch to the flat map view';
    b.setAttribute('aria-label', 'Switch to the flat board map');
    b.addEventListener('click', function () {
      if (window.CIGlobeImagery && typeof window.CIGlobeImagery.handoff === 'function') {
        window.CIGlobeImagery.handoff();
        return;
      }
      location.href = 'board.html'; /* RELATIVE (M1, 2026-12-31): an origin-absolute '/board.html' escaped the demo's path and ejected visitors to the marketing site (audit A §8). Relative keeps the flip inside whatever path serves this surface — production root or /demo/. No id: board.js opens the first configured board, or states plainly that none exist (item 23) */
    });
    cluster.appendChild(b);
    return true;
  }

  /* ---------------- board surface (board.html) ---------------- */
  function boardMap() {
    if (window.__boardMap) return window.__boardMap;
    try { return (typeof map !== 'undefined') ? map : null; } catch (e) { return null; }
  }
  function buildBoardButton() {
    var cluster = document.getElementById('ci-vt-slot') || document.getElementById('board-map-controls');
    if (!cluster) return false; // slot is static HTML; fallback waits for board-revamp.js's cluster
    if (document.getElementById('vt-toggle')) return true;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'vt-toggle';
    b.textContent = 'GLOBE'; b.className = 'ci-vc-btn';
    b.title = 'Globe — switch to the globe view';
    b.setAttribute('aria-label', 'Switch to the globe view');
    b.addEventListener('click', function () {
      try {
        var m = boardMap();
        if (m && m.getCenter) {
          var c = m.getCenter();
          localStorage.setItem('ci.nav.globeTarget', JSON.stringify({
            lat: c.lat, lon: c.lng, zoom: m.getZoom ? m.getZoom() : 5, t: Date.now()
          }));
        }
      } catch (e) { /* carry-over is a courtesy — the flip itself must never fail */ }
      /* RELATIVE (M1, 2026-12-31 — finding 6): this was location.href='/',
         the ORIGIN root — in the demo that is the antarctic-labs.com
         marketing homepage, so the GLOBE button crashed the visitor out
         of the demo entirely. 'index.html' is the globe surface beside
         this page in every serving layout (production root and /demo/),
         so the flip now switches views in place. */
      /* MAP-WORLD M-7 ROOT CAUSE (2027-01-02): in the DEMO bundle the
         globe surface is NOT index.html — the bundle's index.html is
         the marketing landing page, and the globe page ships as
         canvas.html. The flip therefore landed the visitor on the
         landing page (which routes away), reading as a dead button.
         In demo mode the globe page is canvas.html; production keeps
         index.html, where the globe actually lives. */
      location.href = window.__CRUCIX_DEMO__ ? 'canvas.html' : 'index.html';
    });
    cluster.appendChild(b);
    return true;
  }

  if (document.getElementById('globe-view')) {
    if (!buildGlobeButton()) { /* static HTML — cannot happen, kept symmetric */ }
  } else {
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (buildBoardButton() || tries > 200) clearInterval(t);
    }, 300);
  }
})();
