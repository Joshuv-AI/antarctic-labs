/* LIGHT / TIME BAND (R-C restoration, 2027-01-01 — NOCTVRN pick N4-A,
   fidelity ledger F40).
   The pick: a bottom band — "LIGHT · TONIGHT", a light-source chip
   (MOON % · ALT/AZ · CLOUD %), a gradient strip of the night with a
   DRAGGABLE cursor, event ticks under it (SUNSET · EENT · TRUE DARK ·
   MOONSET), a NOW button — and dragging the cursor re-lights the
   scene. Nothing of it existed; the nearest relative was the Sun &
   Darkness tool's static per-place pane.

   Built from the astronomy the product already computes:
   CISunCore (tools-sun.js — dayEvents / nightReport / moonIllumination
   / moonCoords / moonTimesForUtcDay) supplies every event on the band.
   Sun + moon ALT/AZ at the cursor use the same SunCalc-family math
   tools-sun.js itself uses (its moonAlt is not exported, so the
   alt/az pair is computed here from the exported moonCoords; the sun
   pair uses the identical solar-coords algorithm). CLOUD is the one
   field with no on-device source: it is read live from Open-Meteo's
   hourly cloud_cover for the map centre (the board already talks to
   live weather services), and when that read fails the chip prints
   "CLOUD — NO FEED" rather than inventing a number.

   Times are MEAN SOLAR TIME AT THE MAP CENTRE (longitude-derived —
   the band is about the place on screen, not the viewer's clock) and
   are labelled as such. Display format is 12-hour, per the operator's
   standing rule, where the mock frame used 24-hour.

   Re-lighting: a pointer-events-none veil (#ci-light-veil) inside the
   map container, black at an opacity driven by the sun's altitude at
   the cursor instant (0 above the horizon → 0.58 at astronomical
   dark), eased back by moonlight when the moon is up and lit. It is a
   sibling of board-night.css's WP/P43 veil, not a replacement: night
   MODES re-skin the chrome; this veil re-lights the scene at a chosen
   hour. Closing the band removes the veil.

   Opened from the Layers panel's "Light / time band" row (board.js
   renderLayerControl). Removable: delete this file +
   board-timeband.css + the row in board.js + the loader lines in
   board.html. */
(function () {
  'use strict';

  var band = null, open = false, following = true, followTimer = null;
  var view = null; // {lat, lon, offsetMin, axisStart, axisEnd, cursor, ev, rep, cloud:Map}
  var DTR = Math.PI / 180;

  /* --- SunCalc-family positions (parity with tools-sun.js) --- */
  function sunPos(date, lat, lon) {
    var d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
    var M = DTR * (357.5291 + 0.98560028 * d);
    var L = M + DTR * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + DTR * 102.9372 + Math.PI;
    var dec = Math.asin(Math.sin(L) * Math.sin(DTR * 23.4397));
    var ra = Math.atan2(Math.sin(L) * Math.cos(DTR * 23.4397), Math.cos(L));
    return altAz(ra, dec, d, lat, lon);
  }
  function moonPos(date, lat, lon) {
    if (!window.CISunCore) return null;
    var d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
    var m = CISunCore.moonCoords(d);
    return altAz(m.ra, m.dec, d, lat, lon);
  }
  function altAz(ra, dec, d, lat, lon) {
    var lw = DTR * -lon, phi = DTR * lat;
    var H = DTR * (280.16 + 360.9856235 * d) - lw - ra;
    var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    return { alt: alt / DTR, az: (az / DTR + 180 + 360) % 360 };
  }

  function darkness(sunAlt, moonAlt, moonFrac) {
    var base;
    if (sunAlt >= 0) base = 0;
    else if (sunAlt <= -18) base = 0.58;
    else base = 0.58 * (-sunAlt / 18);
    if (moonAlt > 0 && moonFrac > 0) base -= Math.min(0.14, moonFrac * Math.sin(moonAlt * DTR) * 0.16);
    return Math.max(0, Math.min(0.62, base));
  }
  function stripColor(sunAlt) {
    if (sunAlt >= 6) return '#79b8d8';
    if (sunAlt >= 0) return '#c97e35';
    if (sunAlt >= -6) return '#3d5a80';
    if (sunAlt >= -12) return '#1a2c47';
    if (sunAlt >= -18) return '#0a1524';
    return '#04070d';
  }

  function frameParts(ms, offsetMin) {
    var t = new Date(ms + offsetMin * 60000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), hh: t.getUTCHours() };
  }
  function fmt(ms) { return window.CISunCore ? CISunCore.fmtTime(new Date(ms), view ? view.offsetMin : 0) : ''; }
  function fmtClock(ms) {
    var t = new Date(ms + (view ? view.offsetMin : 0) * 60000);
    var h = t.getUTCHours(), min = t.getUTCMinutes();
    var ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    return h + ':' + (min < 10 ? '0' : '') + min + ' ' + ap;
  }

  function compute() {
    var map = window.__boardMap;
    if (!map || !window.CISunCore) return;
    var c = map.getCenter();
    var lat = c.lat, lon = c.lng;
    var offsetMin = Math.round(lon * 4);
    var now = Date.now();
    var fp = frameParts(now, offsetMin);
    // "Tonight" = the night belonging to the current frame evening:
    // before noon solar time, the night that began yesterday evening.
    var day = fp.hh < 12 ? CISunCore.prevDate(fp.y, fp.m, fp.d) : { y: fp.y, m: fp.m, d: fp.d };
    var ev = CISunCore.dayEvents(lat, lon, day.y, day.m, day.d);
    var nx = CISunCore.nextDate(day.y, day.m, day.d);
    var evN = CISunCore.dayEvents(lat, lon, nx.y, nx.m, nx.d);
    var rep = CISunCore.nightReport(lat, lon, day.y, day.m, day.d);
    var axisStart, axisEnd;
    if (ev.sunset && evN.sunrise) {
      axisStart = ev.sunset.valueOf() - 90 * 60000;
      axisEnd = evN.sunrise.valueOf() + 90 * 60000;
    } else {
      axisStart = Date.UTC(day.y, day.m, day.d, 15) - offsetMin * 60000;
      axisEnd = axisStart + 14 * 3600000;
    }
    view = {
      lat: lat, lon: lon, offsetMin: offsetMin, ev: ev, evN: evN, rep: rep,
      axisStart: axisStart, axisEnd: axisEnd,
      cursor: Math.max(axisStart, Math.min(axisEnd, now)),
      cloud: view && view.cloud && Math.abs(view.lat - lat) < 0.05 && Math.abs(view.lon - lon) < 0.05 ? view.cloud : null,
    };
    fetchCloud();
    paint();
  }

  function fetchCloud() {
    if (!view || view.cloud) return;
    view.cloud = new Map();
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + view.lat.toFixed(4) + '&longitude=' + view.lon.toFixed(4) +
      '&hourly=cloud_cover&forecast_days=3&timezone=UTC';
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (!view || !j.hourly || !j.hourly.time) return;
      for (var i = 0; i < j.hourly.time.length; i++) {
        view.cloud.set(Date.parse(j.hourly.time[i] + 'Z'), j.hourly.cloud_cover[i]);
      }
      paintChip();
    }).catch(function () { if (view) view.cloudFailed = true; paintChip(); });
  }
  function cloudAt(ms) {
    if (!view || !view.cloud || !view.cloud.size) return null;
    var hour = Math.floor(ms / 3600000) * 3600000;
    return view.cloud.has(hour) ? view.cloud.get(hour) : null;
  }

  function build() {
    band = document.createElement('div');
    band.id = 'ci-timeband';
    band.setAttribute('role', 'dialog');
    band.setAttribute('aria-label', 'Light and time band');
    band.innerHTML =
      '<div class="ctb-top"><span class="ctb-title">LIGHT · TONIGHT</span>' +
      '<span class="ctb-chip"></span>' +
      '<span class="ctb-where"></span>' +
      '<button type="button" class="ctb-now">NOW</button>' +
      '<button type="button" class="ctb-x" aria-label="Close time band">✕</button></div>' +
      '<div class="ctb-strip"><div class="ctb-cursor"><span class="ctb-curtime"></span></div></div>' +
      '<div class="ctb-ticks"></div>' +
      '<div class="ctb-frame">Mean solar time at the map centre · drag the cursor — the scene re-lights</div>';
    band.hidden = true;
    document.body.appendChild(band);
    band.querySelector('.ctb-x').onclick = function () { toggle(false); if (window.CIRail) CIRail.open('layers'); };
    band.querySelector('.ctb-now').onclick = function () { following = true; if (view) { view.cursor = Math.max(view.axisStart, Math.min(view.axisEnd, Date.now())); paint(); } };
    wireDrag();
  }

  function veilEl() {
    var map = window.__boardMap;
    if (!map) return null;
    var host = map.getContainer();
    var v = host.querySelector('#ci-light-veil');
    if (!v) {
      v = document.createElement('div');
      v.id = 'ci-light-veil';
      v.setAttribute('aria-hidden', 'true');
      host.appendChild(v);
    }
    return v;
  }
  function applyLight() {
    if (!view) return;
    var t = new Date(view.cursor);
    var sp = sunPos(t, view.lat, view.lon);
    var mp = moonPos(t, view.lat, view.lon);
    var ill = window.CISunCore ? CISunCore.moonIllumination(t) : { fraction: 0 };
    var v = veilEl();
    if (v) v.style.opacity = darkness(sp.alt, mp ? mp.alt : -90, ill.fraction).toFixed(3);
  }

  function paintChip() {
    if (!band || !view) return;
    var t = new Date(view.cursor);
    var mp = moonPos(t, view.lat, view.lon);
    var ill = CISunCore.moonIllumination(t);
    var cloud = cloudAt(view.cursor);
    var chip = '☾ MOON ' + Math.round(ill.fraction * 100) + '%';
    if (mp) chip += mp.alt > 0 ? ' · ALT ' + Math.round(mp.alt) + '° AZ ' + Math.round(mp.az) + '°' : ' · BELOW HORIZON';
    chip += ' · CLOUD ' + (cloud != null ? cloud + '%' : (view.cloudFailed ? '— NO FEED' : '…'));
    band.querySelector('.ctb-chip').textContent = chip;
  }

  function paint() {
    if (!band || !view) return;
    var strip = band.querySelector('.ctb-strip');
    // Gradient from sampled sun altitude across the axis.
    var stops = [], N = 48;
    for (var i = 0; i <= N; i++) {
      var ms = view.axisStart + (view.axisEnd - view.axisStart) * i / N;
      stops.push(stripColor(sunPos(new Date(ms), view.lat, view.lon).alt) + ' ' + (i / N * 100).toFixed(1) + '%');
    }
    strip.style.background = 'linear-gradient(90deg,' + stops.join(',') + ')';
    // Ticks.
    var ev = view.ev, rep = view.rep, ticks = [];
    function tick(ms, label) { if (ms != null && ms >= view.axisStart && ms <= view.axisEnd) ticks.push({ x: (ms - view.axisStart) / (view.axisEnd - view.axisStart) * 100, label: label }); }
    tick(ev.sunset && ev.sunset.valueOf(), 'SUNSET ' + fmt(ev.sunset && ev.sunset.valueOf()));
    tick(ev.nauticalDusk && ev.nauticalDusk.valueOf(), 'EENT ' + fmt(ev.nauticalDusk && ev.nauticalDusk.valueOf()));
    if (rep.darkStart && rep.darkEnd) tick(rep.darkStart.valueOf(), 'TRUE DARK ' + fmt(rep.darkStart.valueOf()) + '–' + fmt(rep.darkEnd.valueOf()));
    var moonset = ev.moonset && ev.moonset > (ev.sunset || 0) ? ev.moonset : view.evN.moonset;
    tick(moonset && moonset.valueOf(), 'MOONSET ' + fmt(moonset && moonset.valueOf()));
    tick(view.evN.sunrise && view.evN.sunrise.valueOf(), 'SUNRISE ' + fmt(view.evN.sunrise && view.evN.sunrise.valueOf()));
    // Evening events cluster (sunset → EENT → true dark can be ~30 min
    // apart on a ~17 h axis ≈ 3% of the band — narrower than a label):
    // labels stack into as many rows as they need (max 3) so all of
    // them print; a label is dropped only if all 3 rows collide at
    // its position.
    var kept = [];
    ticks.forEach(function (t) {
      for (var row = 0; row < 3; row++) {
        if (!kept.some(function (k) { return k.row === row && Math.abs(k.x - t.x) < 11; })) {
          kept.push({ x: t.x, label: t.label, row: row });
          return;
        }
      }
    });
    var rows = kept.reduce(function (a, k) { return Math.max(a, k.row + 1); }, 1);
    var startLab = kept.length && kept[0].x < 12 ? '' :
      '<span class="ctb-tick" style="left:0%">' + fmtClock(view.axisStart) + '</span>';
    var endLab = kept.length && kept[kept.length - 1].x > 88 ? '' :
      '<span class="ctb-tick end" style="left:100%">' + fmtClock(view.axisEnd) + '</span>';
    var ticksEl = band.querySelector('.ctb-ticks');
    ticksEl.style.height = (rows * 14) + 'px';
    ticksEl.innerHTML =
      startLab +
      kept.map(function (t) { return '<span class="ctb-tick" style="left:' + t.x.toFixed(1) + '%;top:' + (t.row * 14) + 'px">' + t.label + '</span>'; }).join('') +
      endLab;
    band.querySelector('.ctb-where').textContent = '';
    paintCursor();
    paintChip();
    applyLight();
  }
  function paintCursor() {
    if (!band || !view) return;
    var cur = band.querySelector('.ctb-cursor');
    var x = (view.cursor - view.axisStart) / (view.axisEnd - view.axisStart) * 100;
    cur.style.left = x + '%';
    cur.querySelector('.ctb-curtime').textContent = fmtClock(view.cursor);
    band.querySelector('.ctb-now').classList.toggle('on', following);
  }

  function wireDrag() {
    var strip = band.querySelector('.ctb-strip');
    var dragging = false;
    function setFromEvent(e) {
      var r = strip.getBoundingClientRect();
      var f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      view.cursor = view.axisStart + f * (view.axisEnd - view.axisStart);
      following = Math.abs(view.cursor - Date.now()) < 60000;
      paintCursor(); paintChip(); applyLight();
    }
    strip.addEventListener('pointerdown', function (e) { dragging = true; strip.setPointerCapture(e.pointerId); setFromEvent(e); });
    strip.addEventListener('pointermove', function (e) { if (dragging) setFromEvent(e); });
    strip.addEventListener('pointerup', function () { dragging = false; });
    strip.addEventListener('pointercancel', function () { dragging = false; });
  }

  var moveTimer = null;
  function onMapMove() {
    if (!open) return;
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(compute, 450);
  }

  function toggle(v) {
    var want = v != null ? !!v : !open;
    if (want === open) return;
    open = want;
    if (!band) build();
    band.hidden = !open;
    var map = window.__boardMap;
    if (open) {
      compute();
      if (map) map.on('moveend', onMapMove);
      if (followTimer) clearInterval(followTimer);
      followTimer = setInterval(function () { if (open && following) { compute(); } }, 60000);
      if (window.CIRail && CIRail.esc) CIRail.esc.push('ci-timeband', function () { toggle(false); });
    } else {
      if (map) map.off('moveend', onMapMove);
      if (followTimer) { clearInterval(followTimer); followTimer = null; }
      var veil = document.querySelector('#ci-light-veil');
      if (veil) veil.remove();
      if (window.CIRail && CIRail.esc) CIRail.esc.clear('ci-timeband');
    }
  }

  window.CITimeBand = {
    open: function () { toggle(true); },
    close: function () { toggle(false); },
    toggle: toggle,
    isOpen: function () { return open; },
    state: function () { return { open: open, following: following, cursor: view ? new Date(view.cursor).toISOString() : null }; },
  };
})();
