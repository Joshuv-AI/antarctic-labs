/* LEFT SLOT (integration pass, 2026-12-30) — the item-29 panels all
 * dock in the same left slot (left:312px, top:84px, beside the layer
 * selectors): the mesh panel, the regions picker, the draw-region
 * panel, the alerts panel and the Debrief C panel. Only one may be
 * open at a time. Each panel's open path calls CILeftSlot.claim(its
 * name); claim closes every OTHER panel through its own public close
 * handle. Close paths never claim, and every close handle here is
 * idempotent, so this cannot recurse. Removable: delete this file +
 * its board.html tag + the five claim() call sites. */
(function () {
  'use strict';
  var CLOSERS = {
    mesh: function () { if (window.MeshPanel) window.MeshPanel.toggle(false); },
    regions: function () { if (window.CIRegions) window.CIRegions.togglePanel(false); },
    draw: function () { if (window.CIDrawRegion) window.CIDrawRegion.setArmed(false); },
    alerts: function () { if (window.CIAlertsPanel) window.CIAlertsPanel.setOpen(false); },
    debrief: function () { if (window.CIDebriefC) window.CIDebriefC.close(); },
  };
  window.CILeftSlot = {
    claim: function (name) {
      Object.keys(CLOSERS).forEach(function (k) {
        if (k !== name) { try { CLOSERS[k](); } catch (e) { /* a missing panel is already closed */ } }
      });
    },
  };
})();
