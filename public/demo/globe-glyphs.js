/* GLOBE GLYPHS — the ONE icon language for the Cesium globe (Lane 6 icon
   audit, 2026-12-28). The boards (board.js ICONS) draw glyph chips: a
   rounded square in the layer color with a white/dark glyph inside, from a
   24x24 path vocabulary. This module carries THE SAME vocabulary to the
   globe as SVG data-URI billboard images, so a layer reads identically on
   both surfaces. Path data is copied from board.js ICONS / PLANE_SVG /
   SHIP_SVG / TRAIN_SVG / BOLT_SVG — never a foreign icon set, never emoji.

   Two forms:
   - chip(icon): the board pin itself (rounded-square bg + glyph), for
     catalog layers whose counts are small enough for billboards
     (landmarks famous tier, ranked universities, wanted markers, camps,
     energy plants, pins, spaceports).
   - bare(name): a single-color WHITE glyph with no chip, tinted per
     record via the billboard's `color` — for movement (plane / ship /
     train) and satellites, exactly like the boards' bare movement glyphs.
   Dense point catalogs (sites / bunkers / military bulk, ground stations,
   cable landings) stay PointPrimitive dots BY DESIGN: at 40k-100k records
   a dot is the honest mark; their labeled tiers carry the names. */
(function () {
  'use strict';

  /* Board ICONS inners (24x24, glyph content only; bg applied as chip). */
  var CHIP_DEFS = {
    crater:   { bg: '#8A6D3B', inner: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="#fff" stroke-width="2.4"/><circle cx="12" cy="12" r="3.2" fill="#fff"/>' },
    falls:    { bg: '#2471A3', inner: '<path fill="#fff" d="M4 3h16v2.6H4zM6.6 5.6h2.6v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4H8.4c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6h.7zm4.4 0h2.6v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4h-3.3c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6H11zm4.4 0H18v8.6c0 1.2.5 1.9 1.3 2.7.8.7 1.2 1.4 1.2 2.4h-3.3c0-1-.4-1.7-1.2-2.4-.9-.8-1.3-1.6-1.3-2.7V5.6h.4zM3.4 20.4h17.2v1.8H3.4z"/>' },
    cavearch: { bg: '#6D4C41', inner: '<path fill="#fff" d="M3 21V11.2A9 8.4 0 0 1 21 11.2V21h-5.2v-5.2a3.8 3.4 0 0 0-7.6 0V21z"/>' },
    volcano:  { bg: '#922B21', inner: '<path fill="#fff" d="M2.5 21 9.3 9.5h5.4L21.5 21z"/><path fill="#922B21" d="M10.1 11.3 12 7.9l1.9 3.4-1.9 1.5z"/><circle cx="12" cy="4.4" r="1.7" fill="#fff"/>' },
    peak:     { bg: '#6E7F8D', inner: '<path fill="#fff" d="M2 20.5 9.2 5.8l4.1 7.4 2.4-3.9L22 20.5z"/><path fill="#6E7F8D" d="M9.2 5.8 7.6 9l1.6 1.2L10.8 9z"/>' },
    canyon:   { bg: '#A04000', inner: '<path fill="#fff" d="M2 3h6.6L10.2 9 11 21H2zM22 3h-6.6L13.8 9 13 21h9z"/>' },
    drop:     { bg: '#2E7FC2', inner: '<path fill="#fff" d="M12 2.9s6.6 7.1 6.6 11.6a6.6 6.6 0 1 1-13.2 0C5.4 10 12 2.9 12 2.9z"/>' },
    spring:   { bg: '#117A65', inner: '<path d="M7 20.5c0-3.2 2.2-4.3 2.2-7M12 20.5c0-3.8 2.4-5 2.4-8.2M17 20.5c0-3.2 2.2-4.3 2.2-7" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/><path fill="#fff" d="M3.6 21h16.8v1.6H3.6z"/>' },
    glacier:  { bg: '#2E5FA3', inner: '<path fill="#fff" d="M1.8 19.5 8 5.8l3.1 5.2 2.4-3.6 8.7 12.1z"/><path fill="#2E5FA3" d="M8 5.8 6.7 8.6l1.7 1.4 1.7-1.5z"/>' },
    dam:      { bg: '#3D7EA6', inner: '<path fill="#fff" d="M8 3h8l1.5 18h-11z"/><path d="M1.8 7.5c1.8-1.5 3.6-1.5 5.4 0M1.8 12c1.8-1.5 3.6-1.5 5.4 0M16.8 7.5c1.8-1.5 3.6-1.5 5.4 0M16.8 12c1.8-1.5 3.6-1.5 5.4 0" stroke="#fff" fill="none" stroke-width="1.6"/>' },
    bridge:   { bg: '#5B6B7C', inner: '<path d="M2.5 19h19M4.5 19a7.5 6.5 0 0 1 15 0M12 12.5V19M7.2 15 12 19l4.8-4" fill="none" stroke="#fff" stroke-width="1.8"/>' },
    tunnel:   { bg: '#4A235A', inner: '<path fill="#fff" d="M3 21V12.2a9 9 0 0 1 18 0V21h-4.2v-7.8a4.8 4.8 0 0 0-9.6 0V21z"/>' },
    lockgate: { bg: '#0E6251', inner: '<path fill="#fff" d="M3.6 3h2.6v18H3.6zM17.8 3h2.6v18h-2.6zM6.2 8.2 11.4 12l-5.2 3.8zM17.8 8.2 12.6 12l5.2 3.8z"/>' },
    spire:    { bg: '#9A7D0A', inner: '<path fill="#fff" d="M11.2 1.4h1.6l.8 3.4h1.6v16.7H8.8V4.8h1.6zM10.6 8.4h2.8M10.6 11.8h2.8M10.6 15.2h2.8" stroke="#9A7D0A" stroke-width=".9"/>' },
    pick:     { bg: '#616A6B', inner: '<path fill="#fff" d="M12.9 2.4c4 .6 7.2 2.8 9.2 6.2l-1.4 1.1c-1.6-2.7-4-4.5-7-5.1l-.9 2 1.9 12.8-2.4.4L10.4 7.3l-1-.5C7 8.1 5.1 10.4 4.2 13.2L2.6 12.6C3.7 8.9 6.1 5.9 9.6 4.2l.9-2z"/>' },
    light:    { bg: '#B03A2E', inner: '<path fill="#fff" d="M10.1 9h3.8l.9 12H9.2zM9 5.4h6V9H9zM12 1.8l1 2.3h-2zM4.8 5 2.2 3.7l.7-1.5 2.6 1.3zM19.2 5l2.6-1.3-.7-1.5-2.6 1.3z"/>' },
    column:   { bg: '#8C6D1F', inner: '<path fill="#fff" d="M4 3.4h16v2.4H4zM6.2 7.9h2.4v9.5H6.2zM10.8 7.9h2.4v9.5h-2.4zM15.4 7.9h2.4v9.5h-2.4zM4 19.5h16v2.4H4z"/>' },
    temple:   { bg: '#5D4037', inner: '<path fill="#fff" d="M12 1.6 13.1 4h-2.2zM12 4.6a6.4 6.4 0 0 1 6.4 6.4v.9H5.6V11A6.4 6.4 0 0 1 12 4.6zM4 13.4h16v1.7H4zM5.6 16.4h2.5v4.9H5.6zM10.75 16.4h2.5v4.9h-2.5zM15.9 16.4h2.5v4.9h-2.5z"/>' },
    grave:    { bg: '#4D5656', inner: '<path fill="#fff" d="M12 2.8a7.2 7.2 0 0 1 7.2 7.2v11.2H4.8V10A7.2 7.2 0 0 1 12 2.8zm-1.1 3.4v3H8.5v2.2h2.4V16h2.2v-4.6h2.4V9.2h-2.4v-3z"/>' },
    whs:      { bg: '#D8C690', inner: '<path fill="#3A2E00" d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z"/>' },
    flag:     { bg: '#BFE9FF', inner: '<path fill="#0B2A3F" d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z"/>' },
    border:   { bg: '#935116', inner: '<path fill="#fff" d="M4 21.2V4.6A1.6 1.6 0 0 1 5.6 3h.8A1.6 1.6 0 0 1 8 4.6v16.6zm12 0V4.6A1.6 1.6 0 0 1 17.6 3h.8A1.6 1.6 0 0 1 20 4.6v16.6zM8 8.4h8v2.7H8z"/>' },
    signpost: { bg: '#7C5C2E', inner: '<path fill="#fff" d="M11 2h2v20h-2z"/><path fill="#fff" d="M13 3.8 20.5 6.3 13 8.8zM11 9.8 3.5 12.3 11 14.8z"/>' },
    mortarGold: { bg: '#E8B33C', inner: '<path fill="#2A2100" d="M12 3.5 1.5 9 12 14.5 21 10.1V15h2V9L12 3.5zM5.8 12.7v4.1c0 1.8 2.8 3.2 6.2 3.2s6.2-1.4 6.2-3.2v-4.1l-6.2 3.1-6.2-3.1z"/>' },
    camp:     { bg: '#C75146', inner: '<path fill="#fff" d="M12 3.4 1.8 21h20.4z"/><path fill="#C75146" d="M12 11.4 7.4 21h9.2z"/><path fill="#fff" d="M12 3.4v4.4M12 5.2l5.2 1.4-5.2 1.8z"/>' },
    star:     { bg: '#FF5340', inner: '<path fill="#fff" d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/>' },
    camera:   { bg: '#7A6FD0', inner: '<rect x="2.5" y="6.5" width="19" height="12.5" rx="2" fill="#fff"/><path d="M9 6.5 10.8 3.5h2.4L15 6.5z" fill="#fff"/><circle cx="12" cy="12.7" r="3.4" fill="#7A6FD0"/>' },
    tower:    { bg: '#8E44AD', inner: '<path fill="#fff" d="M12 7.5 15.5 22h-2.2L12 16.8 10.7 22H8.5z"/><circle cx="12" cy="5.6" r="1.6" fill="#fff"/><path d="M7.4 3.4a6.8 6.8 0 0 0 0 5.4M16.6 3.4a6.8 6.8 0 0 1 0 5.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>' },
    /* Icon audit completion (2026-12-28): glyphs added for the sites
       catalog's small named classes. atom is board.js ICONS.atom verbatim
       (the boards' science mark). rocket's inner is BARE.rocket on the
       spaceport orange — ONE rocket mark for spaceports on every surface
       (globe-space ports + science-catalog spaceports). waves is board.js
       ICONS.waves verbatim (underwater classes; same mark as board tides). */
    atom:     { bg: '#E8B33C', inner: '<circle cx="12" cy="12" r="1.9" fill="#2A2100"/><g fill="none" stroke="#2A2100" stroke-width="1.5"><ellipse cx="12" cy="12" rx="9.5" ry="3.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)"/></g>' },
    biohazard: { bg: '#C2255C', inner: '<circle cx="12" cy="12" r="1.7" fill="#fff"/><circle cx="12" cy="12" r="8" fill="none" stroke="#fff" stroke-width="2.2" stroke-dasharray="13.6 3.17" transform="rotate(-90 12 12)"/><circle cx="12" cy="12" r="4.9" fill="none" stroke="#fff" stroke-width="1.8" stroke-dasharray="8.2 2.06" transform="rotate(30 12 12)"/><path d="M12 12 12 7.2M12 12 7.8 14.4M12 12 16.2 14.4" stroke="#fff" stroke-width="1.6"/>' },
    sun:      { bg: '#F2C230', inner: '<circle cx="12" cy="12" r="4.1" fill="#2A2100"/><path d="M12 2.4v3.1M12 18.5v3.1M2.4 12h3.1M18.5 12h3.1M5.1 5.1l2.2 2.2M16.7 16.7l2.2 2.2M18.9 5.1l-2.2 2.2M7.3 16.7l-2.2 2.2" stroke="#2A2100" stroke-width="1.9" stroke-linecap="round"/>' },
    rocket:   { bg: '#FF9A3C', inner: '<path fill="#fff" d="M12 1.5c2.3 2.4 3.5 5.8 3.5 9.6L12 17l-3.5-3.9C8.5 7.3 9.7 3.9 12 1.5z"/><path fill="#fff" d="M8.5 13.2 5.6 18.4l3.2-1zM15.5 13.2l2.9 5.2-3.2-1z"/><path fill="#fff" d="M10.6 18.2h2.8L12 22.5z"/><circle cx="12" cy="8.6" r="1.7" fill="#000" fill-opacity=".35"/>' },
    pyramid:  { bg: '#B7791F', inner: '<path fill="#fff" d="M12 3.5 21.5 20.5h-19z"/><path fill="#B7791F" fill-opacity=".45" d="M12 3.5 21.5 20.5H12z"/>' },
    geoglyph: { bg: '#0F766E', inner: '<path d="M11.4 12.9 L11.0 13.0 L10.5 13.0 L10.0 12.9 L9.6 12.6 L9.2 12.3 L8.8 11.7 L8.6 11.1 L8.4 10.4 L8.5 9.6 L8.7 8.8 L9.1 8.0 L9.6 7.3 L10.3 6.6 L11.2 6.1 L12.3 5.7 L13.4 5.5 L14.6 5.5 L15.9 5.7 L17.1 6.2 L18.3 6.9 L19.4 7.9 L20.3 9.1 L21.0 10.5 L21.5 12.1 L21.7 13.7 L21.6 15.5 L21.2 17.2" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>' },
    waves:    { bg: '#2E7FC2', inner: '<path d="M2.5 8.5c3-3.2 6-3.2 9.5 0s6.5 3.2 10 0M2.5 15.5c3-3.2 6-3.2 9.5 0s6.5 3.2 10 0" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/>' },
    dish:     { bg: '#2471A3', inner: '<path d="M4.6 6.2a11.5 11.5 0 0 0 12.9 12.9" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round"/><path d="M10.2 13.2 17.8 5.6" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="18.6" cy="4.8" r="1.6" fill="#fff"/><path fill="#fff" d="M9.8 15.6 7.2 21.5h2.7l1.1-3.2 1.1 3.2h2.7l-2.6-5.9z"/>' },
  };
  var BOLT_INNER = '<path fill="#14100A" d="M7 2v11h3v9l7-12h-4l4-8z"/>';

  /* Bare white glyphs — tint via billboard color. plane/ship/train paths
     are board.js PLANE_SVG / SHIP_SVG / TRAIN_SVG with fill swapped to
     white; satellite + rocket are drawn in the same flat 24x24 language
     (no board counterpart existed — the globe is their home surface). */
  var BARE = {
    plane: '<path fill="#fff" d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>',
    ship: '<path fill="#fff" d="M12 1.2 15.9 6.8 15 21.6h-6L8.1 6.8Z"/><rect x="10" y="9.8" width="4" height="3.6" fill="#000" fill-opacity=".35"/>',
    train: '<path fill="#fff" d="M5.5 2.5h13a1 1 0 0 1 1 1V15a3.5 3.5 0 0 1-3.5 3.5c-.5 0-.9-.1-1.4-.3L16.8 21a.9.9 0 0 1-1.3 1.2L12 19.6l-3.5 2.6A.9.9 0 0 1 7.2 21l2.2-2.8c-.5.2-.9.3-1.4.3A3.5 3.5 0 0 1 4.5 15V3.5a1 1 0 0 1 1-1zm1 2.5v5h11v-5h-11zM8.3 15.9a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zm7.4 0a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z"/>',
    satellite: '<rect x="10.1" y="8.6" width="3.8" height="6.8" rx="1" fill="#fff"/><rect x="1.4" y="10.1" width="7.2" height="3.8" fill="#fff"/><rect x="15.4" y="10.1" width="7.2" height="3.8" fill="#fff"/><path d="M12 15.4 10.1 19h3.8z" fill="#fff"/><circle cx="12" cy="11.6" r="1.1" fill="#000" fill-opacity=".35"/>',
    rocket: '<path fill="#fff" d="M12 1.5c2.3 2.4 3.5 5.8 3.5 9.6L12 17l-3.5-3.9C8.5 7.3 9.7 3.9 12 1.5z"/><path fill="#fff" d="M8.5 13.2 5.6 18.4l3.2-1zM15.5 13.2l2.9 5.2-3.2-1z"/><path fill="#fff" d="M10.6 18.2h2.8L12 22.5z"/><circle cx="12" cy="8.6" r="1.7" fill="#000" fill-opacity=".35"/>',
  };

  /* EVERY svg root below carries explicit width="24" height="24" — REQUIRED,
     do not strip: an SVG with only a viewBox has no intrinsic size, and
     Chrome refuses it as a WebGL texture, so Cesium billboards render as
     solid black squares (proven in the QA harness, Dec 28 swarm pass: the
     same URIs decode perfectly in a 2D canvas but come out black as
     billboard textures without the attributes). */
  function uri(svg) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }
  var cache = {};
  function chip(icon) {
    if (cache['chip:' + icon]) return cache['chip:' + icon];
    var d = CHIP_DEFS[icon]; if (!d) return null;
    return (cache['chip:' + icon] = uri('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" rx="5.5" fill="' + d.bg + '"/>' + d.inner + '</svg>'));
  }
  function chipBg(bg, inner) {
    var k = 'bg:' + bg + ':' + inner.length;
    if (cache[k]) return cache[k];
    return (cache[k] = uri('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" rx="5.5" fill="' + bg + '"/>' + inner + '</svg>'));
  }
  function boltOn(fuelColor) { return chipBg(fuelColor, BOLT_INNER); }
  function bare(name) {
    if (cache['bare:' + name]) return cache['bare:' + name];
    var g = BARE[name]; if (!g) return null;
    return (cache['bare:' + name] = uri('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' + g + '</svg>'));
  }
  function ring(color) {
    var k = 'ring:' + color;
    if (cache[k]) return cache[k];
    return (cache[k] = uri('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.2" fill="none" stroke="' + color + '" stroke-width="1.7" stroke-dasharray="3.6 2.7"/></svg>'));
  }
  /* Pin-style chip from a caller-supplied glyph body (globe-pins GLYPHS):
     color chip + already-templated glyph content. */
  function customChip(bg, inner) { return chipBg(bg, inner); }

  window.GlobeGlyphs = { chip: chip, boltOn: boltOn, bare: bare, ring: ring, customChip: customChip, CHIP_DEFS: CHIP_DEFS, BARE: BARE };
})();
