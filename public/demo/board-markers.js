/* MARKERS · RING + LETTER (R-C restoration, 2027-01-01 — NOCTVRN pick
   N9-C, fidelity ledger F45).
   The pick: "Our shipped pin becomes a ring · ring colour =
   affiliation · the letter = the kind", caption under each marker
   reading "KIND · AFFILIATION", and the legend rides the Layers panel.
   Before this lane the board spoke glyph icons (board.js pinMarker)
   and teardrop chips (board-pins.js) — no ring, no letter, no caption,
   no legend anywhere.

   This module is the ONE marker language for the pin system:
     · board.js pinMarker (every place/landmark/item single pin),
     · board-pins.js user pins (affiliation FRIEND — they are the
       operator's own; kind from the pin's chosen icon),
     · the Layers-panel legend (legendHtml, wired in renderLayerControl).
   Kind letters follow the pick's set where the board has that kind
   (R RV · H HAZARD · L LANDMARK/LZ · M MED · O OBJECTIVE/OBSERVE ·
   C CAMERA/CHECKPOINT); board classes the pick never contemplated
   (fuel, power, transit…) carry their own single letters, all listed
   in the legend — the form is the pick's, the alphabet is the board's
   real one, and the legend is where a reader learns it.

   NOT converted, deliberately: AGGREGATE markers. Cluster badges
   (board.js clusterMarker — "6 STOPS", camera clusters, pin clusters)
   summarise N unlike things at one cell; a single kind letter on an
   aggregate would be a false statement about its contents. They keep
   the count form and are named as the aggregate system in the legend
   footer. Mesh node dots (board-mesh.js) are a GeoJSON circle layer
   with text chips, not DOM pins, and render only when a mesh node is
   present; they are outside the pin system this pick governs. */
(function () {
  'use strict';

  var AFF = {
    friend:  { name: 'FRIEND',  color: '#7FCEF0' },
    hostile: { name: 'HOSTILE', color: '#FF3B30' },
    neutral: { name: 'NEUTRAL', color: '#7BC96F' },
    unknown: { name: 'UNKNOWN', color: '#E8B33C' },
  };
  // Board item icon -> [letter, KIND, affiliation]
  var ICON_KIND = {
    hospital: ['M', 'MED', 'friend'], pharmacy: ['M', 'MED', 'friend'], shelter: ['M', 'MED', 'friend'],
    warn: ['H', 'HAZARD', 'hostile'], warnRed: ['H', 'HAZARD', 'hostile'], flame: ['H', 'HAZARD', 'hostile'],
    biohazard: ['H', 'HAZARD', 'hostile'], atom: ['H', 'HAZARD', 'hostile'], noentry: ['H', 'HAZARD', 'hostile'],
    bell: ['H', 'HAZARD', 'hostile'],
    camp: ['R', 'RV', 'friend'], tent: ['R', 'RV', 'friend'], hut: ['R', 'RV', 'friend'],
    flag: ['O', 'OBJECTIVE', 'friend'],
    camera: ['C', 'CAMERA', 'neutral'],
    eye: ['O', 'OBSERVE', 'neutral'], tower: ['O', 'OBSERVE', 'neutral'], hub: ['O', 'OBSERVE', 'neutral'], cable: ['O', 'OBSERVE', 'neutral'],
    stone: ['L', 'LANDMARK', 'neutral'], whs: ['L', 'LANDMARK', 'neutral'], whsC: ['L', 'LANDMARK', 'neutral'],
    peak: ['L', 'LANDMARK', 'neutral'], tree: ['L', 'LANDMARK', 'neutral'], signpost: ['L', 'LANDMARK', 'neutral'],
    fuel: ['F', 'FUEL', 'neutral'],
    bolt: ['P', 'POWER', 'neutral'], pylon: ['P', 'POWER', 'neutral'],
    gauge: ['W', 'WATER', 'neutral'], waves: ['W', 'WATER', 'neutral'], dam: ['W', 'WATER', 'neutral'], drop: ['W', 'WATER', 'neutral'], wdrop: ['W', 'WATER', 'neutral'],
    anchor: ['N', 'PORT', 'neutral'], port: ['N', 'PORT', 'neutral'], ship: ['N', 'PORT', 'neutral'],
    plane: ['A', 'AIRFIELD', 'neutral'],
    bus: ['T', 'TRANSIT', 'neutral'], train: ['T', 'TRANSIT', 'neutral'], bike: ['T', 'TRANSIT', 'neutral'],
    bridge: ['G', 'BRIDGE', 'neutral'],
    parking: ['K', 'PARKING', 'neutral'],
    info: ['I', 'INFO', 'neutral'],
    mortar: ['S', 'SCHOOL', 'neutral'], shield: ['S', 'SECURITY', 'neutral'],
    milbase: ['B', 'BASE', 'neutral'], bunker: ['B', 'BASE', 'neutral'],
    generic: ['?', 'UNKNOWN', 'unknown'],
  };
  // User-pin icon -> [letter, KIND] (affiliation is always FRIEND: own pins)
  var PIN_KIND = {
    pin: ['P', 'POINT'], star: ['O', 'OBJECTIVE'], flag: ['C', 'CHECKPOINT'], home: ['R', 'RV'],
    warn: ['H', 'HAZARD'], camera: ['O', 'OBSERVE'], cross: ['M', 'MED'], anchor: ['N', 'PORT'],
    tent: ['R', 'RV'], dot: ['P', 'POINT'],
  };

  function kindForIcon(icon) {
    var k = ICON_KIND[icon] || ICON_KIND.generic;
    return { letter: k[0], kind: k[1], aff: k[2] };
  }
  function kindForPin(icon) {
    var k = PIN_KIND[icon] || PIN_KIND.pin;
    return { letter: k[0], kind: k[1], aff: 'friend' };
  }
  function ringHtml(spec, size, caption) {
    var aff = AFF[spec.aff] || AFF.unknown;
    var s = size || 26;
    var dash = spec.aff === 'unknown' ? ' dashed' : '';
    return '<div class="ci-ring' + dash + '" style="width:' + s + 'px;height:' + s + 'px;border-color:' + aff.color + ';color:' + aff.color + '">' +
      '<span class="ci-ring-letter">' + spec.letter + '</span></div>' +
      (caption ? '<div class="ci-ring-cap" style="color:' + aff.color + '">' + spec.kind + ' · ' + aff.name + '</div>' : '');
  }
  function legendHtml() {
    var kinds = [['R', 'RV'], ['H', 'HAZARD'], ['L', 'LANDMARK'], ['M', 'MED'], ['O', 'OBJECTIVE · OBSERVE'], ['C', 'CAMERA · CHECKPOINT'],
      ['F', 'FUEL'], ['P', 'POWER · POINT'], ['W', 'WATER'], ['N', 'PORT'], ['A', 'AIRFIELD'], ['T', 'TRANSIT'], ['G', 'BRIDGE'],
      ['K', 'PARKING'], ['I', 'INFO'], ['S', 'SCHOOL · SECURITY'], ['B', 'BASE'], ['?', 'UNKNOWN']];
    var h = '<div class="ml-group">MARKERS · RING + LETTER</div>';
    h += '<div class="ci-legend-aff">' + Object.keys(AFF).map(function (k) {
      return '<span class="ci-legend-affitem"><span class="ci-ring mini" style="border-color:' + AFF[k].color + ';color:' + AFF[k].color + '"></span>' + AFF[k].name + '</span>';
    }).join('') + '</div>';
    h += '<div class="ci-legend-kinds">' + kinds.map(function (k) {
      return '<span class="ci-legend-kind"><b>' + k[0] + '</b> ' + k[1] + '</span>';
    }).join('') + '</div>';
    h += '<div class="ml-drawer-note">Ring colour = affiliation, letter = kind, caption under every pin. Count badges (e.g. “6 STOPS”) are aggregates of unlike things and keep the count form — a single letter on them would be a false claim.</div>';
    return h;
  }

  window.CIMarkers = {
    AFF: AFF,
    kindForIcon: kindForIcon,
    kindForPin: kindForPin,
    ringHtml: ringHtml,
    legendHtml: legendHtml,
  };
})();
