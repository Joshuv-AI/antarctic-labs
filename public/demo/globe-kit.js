/* GLOBE KIT — ONE canonical copy of the client helpers that were
   copy-pasted across the globe layer modules (refactor 2026-12-28,
   census §3). Loaded by index.html BEFORE every globe module
   (globe-glyphs.js is the first). Each globe-*.js aliases the helpers
   it uses from window.GlobeKit and carries NO local duplicate.

   Contents are ONLY the helpers whose per-file copies were verified
   functionally identical across every consumer:
   - esc: identical in 17 of 18 globe modules (the function-expression
     and arrow spellings are the same function). The ONE exception is
     globe-movement.js, whose esc regex character class also matches a
     backslash — a real behavioral divergence — so globe-movement.js
     KEEPS its local copy (named divergence, do not "fix" silently).
   The layer-skeleton names the census counted (attach,
   injectPanelSection, panelHtml, saveOn, applyVisibility, ensureCard,
   select, fetchCatalog, paintPanel) are NOT shared code: every copy
   closes over its own layer's store / `on` state / localStorage key /
   panel section id and returns layer-specific HTML — 13–19 distinct
   bodies per name, zero identical pairs. They stay per-module by
   design; extracting them would change behavior.

   NOTE: this file must never declare a top-level `esc` (or var/let/
   const/function with that name): app.js already owns a top-level
   lexical `const esc`, and a second lexical declaration would be a
   SyntaxError for the whole script. The IIFE + window.GlobeKit shape
   is load-bearing. */
(function () {
  'use strict';
  window.GlobeKit = {
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    /* Shared chrome tokens (UI-3 globe chrome convergence, 2026-12-31):
       the values the board chrome already uses — Osiris-family navy
       panel, aurora accent, quiet label text. Globe modules that draw
       CHROME (chips, badges, status text) read colours from here
       instead of inventing per-module hexes; data colours on the globe
       itself are untouched. New chrome in globe modules must use these. */
    chrome: {
      panelBg: 'rgba(10,17,26,0.96)',
      panelBorder: 'rgba(87,230,201,0.35)',
      accent: '#57e6c9',
      text: '#dbe7f3',
      muted: '#7d93a8',
      font: 'system-ui,-apple-system,"Segoe UI",sans-serif',
    },
  };
})();
