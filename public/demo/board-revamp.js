/* Central Intelligence — daughter-board revamp glue (Dec 28, 2026).
   Adds a floating zoom / reset / fullscreen cluster on the board map's
   right-center edge, wired to board.js's MapLibre instance.
   Why custom buttons instead of MapLibre controls: the board's corner
   containers are all spoken for — bottom-right stacks up behind the
   density card (a FullscreenControl added there rendered in the DOM but
   sat occluded behind the card, proven by frame 155 + DOM probe), the
   top-right belongs to the density card, the left corners to the legend
   control and the local-feed card. A fixed cluster in the free corridor
   between the legend and the density card is the honest placement. */
(function () {
  'use strict';
  var tries = 0, built = false;
  var t = setInterval(function () {
    tries++;
    var m = null;
    try { m = (typeof map !== 'undefined') ? map : null; } catch (e) {}
    if (m && m.zoomIn && !built) {
      built = true;
      clearInterval(t);
      var box = document.createElement('div');
      box.id = 'board-map-controls';
      box.innerHTML =
        '<button type="button" id="bmc-in" title="Zoom in" aria-label="Zoom in">+</button>' +
        '<button type="button" id="bmc-out" title="Zoom out" aria-label="Zoom out">&minus;</button>' +
        '<button type="button" id="bmc-full" title="Fullscreen" aria-label="Fullscreen">&#x26F6;</button>';
      /* UI-1 (2026-12-31): no inline style block — #board-map-controls is
         styled by rail.css in the shared chrome language (right edge,
         vertically centred, same cluster as the home surface). */
      document.body.appendChild(box);
      document.getElementById('bmc-in').addEventListener('click', function () { m.zoomIn(); });
      document.getElementById('bmc-out').addEventListener('click', function () { m.zoomOut(); });
      document.getElementById('bmc-full').addEventListener('click', function () {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen();
      });
    } else if (tries > 160) clearInterval(t);
  }, 300);
})();
