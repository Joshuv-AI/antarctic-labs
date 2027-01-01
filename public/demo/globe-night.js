/* GLOBE NIGHT MODES (fix pass I2, 2026-12-31 — globe parity with M1's
 * board fix, NOCTVRN pick N11-A).
 *
 * The globe surface (index.html) carried the same dead controls M1 fixed
 * on the board: DAY / RED / WP / P43 buttons whose state rail.js owns
 * (html[data-night-mode] + localStorage + the 'ci:night-mode' event) but
 * nothing on this surface consumed — the buttons lit up and the product
 * did not change. This module is the globe-side consumer, mirroring
 * board.js's board-side one:
 *   · injects board-night.css (the ONE night stylesheet — its rules key
 *     both #map .maplibregl-canvas and #globe-view canvas, so the two
 *     surfaces can never drift apart);
 *   · creates #ci-night-veil, the full-viewport blend veil the CSS keys
 *     off the same attribute. Created EAGERLY (board.js creates it on
 *     the first event): rail.js restores a saved mode silently at boot,
 *     so a visitor who left RED on reloads already skinned.
 * The switcher itself lives in the top-bar pill on this surface too —
 * rail.js relocates the cluster's Night mode group into #ci-night-top
 * on every surface that carries the cluster, index.html included.
 */
(function () {
  'use strict';
  if (!document.querySelector('link[href="board-night.css"]')) {
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'board-night.css';
    document.head.appendChild(l);
  }
  function veil() {
    var v = document.getElementById('ci-night-veil');
    if (!v) {
      v = document.createElement('div');
      v.id = 'ci-night-veil'; v.setAttribute('aria-hidden', 'true');
      document.body.appendChild(v);
    }
  }
  if (document.body) veil();
  document.addEventListener('ci:night-mode', veil);
})();
