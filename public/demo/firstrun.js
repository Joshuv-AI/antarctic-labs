/* FIRST RUN — Entry B (fidelity restoration R-B, ledger #19)
 * The pick's only mocked B form is Entry B (ux-exploration-2026-12-29
 * entry-b-upgrade.png / improved-entry-b.png): a centered surface over
 * the dimmed board — Free $0 vs Pro $20/mo in TWO COLUMNS, "Not now —
 * back to the board" at equal dignity with the Pro door, and no card
 * required to look. The welcome plate that shipped in fix pass I1 was
 * a different surface; this restores the B form as the first-run
 * surface. Column contents are the tiers as they actually are (the
 * license surface's own words, license-ui.js): Free = the board, the
 * map and the data, every region, cameras/TV/radio in view, the 20
 * base tools, alerts read on the board; Pro = delivered alerts, the
 * full agent registry (144 actions; Free gets 71 read-only), agent
 * write actions. Nothing invented.
 * The privacy line is law from the Dec-31 walkthrough and stays
 * verbatim. The region-first door remains as the secondary action.
 * Shows once per browser (localStorage ci-firstrun-v1).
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
      '<p class="fr-p">The board stays exactly as free as it is now. Pro adds the two things the free board can\u2019t do: ' +
      '<strong>tell you</strong> when a region moves, and act through the agent.</p>' +
      '<div class="fr-cols">' +
      '<div class="fr-col fr-free">' +
      '<div class="fr-col-k">FREE \u2014 NO ACCOUNT</div>' +
      '<div class="fr-price">$0</div>' +
      '<ul class="fr-list">' +
      '<li>The full live board \u2014 the map and the data</li>' +
      '<li>Every region, viewable</li>' +
      '<li>Cameras, TV &amp; radio in view</li>' +
      '<li>The 20 base tools</li>' +
      '<li>Alerts, read on the board</li>' +
      '</ul></div>' +
      '<div class="fr-col fr-pro">' +
      '<div class="fr-col-k">PRO</div>' +
      '<div class="fr-price">$20<span class="fr-per">/mo</span></div>' +
      '<ul class="fr-list">' +
      '<li><strong>Delivered alerts</strong> \u2014 push &amp; email the moment a region crosses your line</li>' +
      '<li><strong>The full agent registry</strong> \u2014 144 actions (Free gets 71, read-only)</li>' +
      '<li><strong>Agent write actions</strong> \u2014 strategy, paper trading, imports, journal</li>' +
      '<li>Everything in Free, unchanged</li>' +
      '</ul></div>' +
      '</div>' +
      '<p class="fr-p fr-home">No home is preset. Nothing about anyone is baked into this board \u2014 ' +
      'set your own home under SYSTEM \u2192 HOME whenever you want one.</p>' +
      '<div class="fr-row">' +
      '<button type="button" class="fr-pro-btn">START PRO</button>' +
      '<button type="button" class="fr-notnow">NOT NOW \u2014 BACK TO THE BOARD</button>' +
      '<span class="fr-nocard">NO CARD TO LOOK</span>' +
      '</div>' +
      '<div class="fr-row fr-row-2">' +
      '<button type="button" class="fr-regions">PICK A REGION FIRST</button>' +
      '<span class="fr-foot">This welcome shows once. Everything on the board works without it.</span>' +
      '</div>' +
      '</div>';
    document.body.appendChild(ov);
    function done() {
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      ov.remove();
    }
    ov.querySelector('.fr-notnow').addEventListener('click', done);
    ov.querySelector('.fr-pro-btn').addEventListener('click', function () {
      done();
      /* The Pro door is the license surface's own panel (claim +
         activation) — the same one the rail's PRO action opens. */
      if (window.CILicense && typeof window.CILicense.open === 'function') window.CILicense.open();
    });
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
