/* FIRST RUN — pick B (fix pass I1, 2026-12-31)
 * The picked first-run surface never shipped (audit E row 19: MISSING).
 * Form B: one welcome plate on first visit — what this board is, pick a
 * region to start, and the privacy-honest line that NO home is preset
 * (finding 13: home ships empty; the visitor sets their own).
 * Shows once per browser (localStorage ci-firstrun-v1); START dismisses.
 */
(function () {
  'use strict';
  var KEY = 'ci-firstrun-v1';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  function build() {
    if (document.getElementById('ci-firstrun')) return;
    var ov = document.createElement('div');
    ov.id = 'ci-firstrun'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Welcome');
    ov.innerHTML =
      '<div class="fr-card">' +
      '<div class="fr-k">CENTRAL INTELLIGENCE</div>' +
      '<h2 class="fr-h">One live map. Every public signal on it.</h2>' +
      '<p class="fr-p">Layers, feeds, briefings, regions, alerts, tools and your team — ' +
      'all of it opens from the rail on the left. Regions are shortcuts that fly you somewhere; ' +
      'the map itself is one continuous map, and detail loads wherever you zoom.</p>' +
      '<p class="fr-p fr-home">No home is preset. Nothing about anyone is baked into this board — ' +
      'set your own home under SYSTEM → HOME whenever you want one.</p>' +
      '<div class="fr-row">' +
      '<button type="button" class="fr-start">START ON THE BOARD</button>' +
      '<button type="button" class="fr-regions">PICK A REGION FIRST</button>' +
      '</div>' +
      '<div class="fr-foot">This welcome shows once. Everything on the board works without it.</div>' +
      '</div>';
    document.body.appendChild(ov);
    function done() {
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      ov.remove();
    }
    ov.querySelector('.fr-start').addEventListener('click', done);
    ov.querySelector('.fr-regions').addEventListener('click', function () {
      done();
      /* REGIONS folded into FEED (lane F1, 2027-01-01): the region
         picker now lives at the top of the Feed panel — open FEED and
         show its region view. */
      if (window.CIRail) window.CIRail.open('feed');
      if (window.CIFeedRegions) window.CIFeedRegions.showRegionView();
      else if (window.CIRegions) window.CIRegions.togglePanel(true);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
