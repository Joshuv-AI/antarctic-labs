/* Crucix — TIME SCRUBBER / ARCHIVE REPLAY (globe-replay.js)
   A capability, not a layer: scrub the globe back to any moment the
   retention archive covers and see the event picture as of then.
   Data: GET /api/replay/range (coverage + hourly density) and
   GET /api/replay?at=<ms> (snapshot-shaped, consumed by the normal
   render pipeline through window.__crucixAcceptSnapshot).

   State discipline:
   - LIVE is the default and the resting state. Entering replay sets
     window.__crucixReplayActive, which (a) swaps the header badge to
     "◉ REPLAY · <when>" in the alert-adjacent amber, (b) shows a
     persistent corner ribbon, (c) makes acceptSnapshot stash live
     snapshots instead of rendering them (app.js hook), so the live
     picture is restored instantly on exit.
   - Replay is READ-ONLY: this module only ever issues GETs. While it is
     active the TODAY panels keep showing live data under a printed
     "NOT IN REPLAY" note (their endpoints are live-only), the ticker is
     hidden (it composes live market/stress facts), and the reference
     catalog layers (space/sites/cables/energy/wanted/rail) keep their
     present-day catalogs — they are catalogs, not live state.
   - The scrubber never offers times outside [range.from, range.to]. */
(function () {
  'use strict';
  var R = {
    active: false, playing: false, at: null, range: null,
    speed: 3600e3, // 1 hour of archive per second of play
    timer: null, fetchSeq: 0, debounce: null, lastLive: null,
    els: {},
  };
  window.__crucixReplayActive = false;
  window.__crucixReplayLabel = '';

  function fmtWhen(ms) {
    var d = new Date(ms);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase() +
      ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function fmtDay(ms) {
    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  }
  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  /* ---------------- chrome ---------------- */
  function buildUI() {
    // open button in the bottom-right layer switch group
    var switches = document.getElementById('layer-switches');
    if (switches) {
      var open = el('button', 'layer-btn', switches, 'REPLAY');
      open.type = 'button'; open.id = 'replay-open'; open.setAttribute('aria-pressed', 'false');
      open.title = 'Scrub the archive — see the world as it was';
      open.addEventListener('click', function () { R.active ? exit() : enter(R.range ? R.range.to : null); });
      R.els.open = open;
    }
    // persistent ribbon (top-center) — visible whenever replay is active
    var ribbon = el('div', 'replay-ribbon', document.body);
    ribbon.id = 'replay-ribbon'; ribbon.hidden = true;
    el('span', 'rr-dot', ribbon, '◉');
    R.els.ribbonWhen = el('span', 'rr-when', ribbon, 'REPLAY');
    var rBtn = el('button', 'rp-btn rp-live-btn', ribbon, 'RETURN TO LIVE');
    rBtn.type = 'button'; rBtn.addEventListener('click', exit);
    R.els.ribbon = ribbon;
    // bottom timeline bar
    var bar = el('div', 'replay-bar', document.body);
    bar.id = 'replay-bar'; bar.hidden = true;
    var play = el('button', 'rp-btn rp-play', bar, '▶');
    play.type = 'button'; play.id = 'rp-play'; play.title = 'Play / pause replay';
    play.addEventListener('click', togglePlay);
    R.els.play = play;
    var speed = el('select', 'rp-speed', bar);
    speed.id = 'rp-speed'; speed.title = 'Playback speed';
    [[900000, '15M / S'], [3600000, '1H / S'], [14400000, '4H / S'], [86400000, '24H / S']].forEach(function (o) {
      var op = el('option', null, speed, o[1]); op.value = o[0]; if (o[0] === R.speed) op.selected = true;
    });
    speed.addEventListener('change', function () { R.speed = Number(speed.value); });
    var trackWrap = el('div', 'rp-track-wrap', bar);
    R.els.canvas = el('canvas', 'rp-density', trackWrap);
    R.els.canvas.id = 'rp-density';
    var readouts = el('div', 'rp-readouts', bar);
    R.els.when = el('div', 'rp-when mono', readouts, '—');
    R.els.count = el('div', 'rp-count mono', readouts, '');
    R.els.rangeLabel = el('div', 'rp-range mono', readouts, '');
    var live = el('button', 'rp-btn rp-live-btn', bar, '● LIVE');
    live.type = 'button'; live.addEventListener('click', exit);
    R.els.bar = bar;
    bindTrack();
    window.addEventListener('resize', drawTrack);
  }
  function bindTrack() {
    var cv = R.els.canvas, dragging = false;
    function posToTime(clientX) {
      var r = cv.getBoundingClientRect();
      var f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      return Math.round(R.range.from + f * (R.range.to - R.range.from));
    }
    cv.addEventListener('pointerdown', function (e) { if (!R.range) return; dragging = true; cv.setPointerCapture(e.pointerId); setAt(posToTime(e.clientX), true); });
    cv.addEventListener('pointermove', function (e) { if (dragging) setAt(posToTime(e.clientX), true); });
    cv.addEventListener('pointerup', function () { dragging = false; setAt(R.at, false); });
  }
  function drawTrack() {
    var cv = R.els.canvas; if (!cv || !R.range) return;
    var w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    var dpr = window.devicePixelRatio || 1;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var buckets = R.range.buckets || [], max = 1;
    buckets.forEach(function (b) { if (b.count > max) max = b.count; });
    var span = R.range.to - R.range.from;
    ctx.fillStyle = 'rgba(127,206,240,.55)';
    buckets.forEach(function (b) {
      var x = ((b.t - R.range.from) / span) * w;
      var bw = Math.max(1, (3600e3 / span) * w - 0.5);
      var bh = Math.max(1, (b.count / max) * (h - 8));
      ctx.fillRect(x, h - bh, bw, bh);
    });
    if (R.at != null) {
      var px = ((R.at - R.range.from) / span) * w;
      ctx.fillStyle = '#ff9a3c'; ctx.fillRect(px - 1, 0, 2, h);
      ctx.beginPath(); ctx.moveTo(px - 4, 0); ctx.lineTo(px + 4, 0); ctx.lineTo(px, 5); ctx.closePath(); ctx.fill();
    }
  }

  /* ---------------- data ---------------- */
  function loadRange() {
    return fetch('/api/replay/range', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      R.range = j;
      if (R.els.rangeLabel && j.from) {
        R.els.rangeLabel.textContent = 'ARCHIVE · ' + fmtDay(j.from) + ' → ' + fmtDay(j.to) + ' · ' +
          (j.totalRecords || 0).toLocaleString('en-US') + ' RECORDS';
        R.els.rangeLabel.title = j.fidelity || '';
      }
      drawTrack();
      return j;
    }).catch(function () { return null; });
  }
  function renderAt(at) {
    var seq = ++R.fetchSeq;
    fetch('/api/replay?at=' + at, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (snap) {
      if (seq !== R.fetchSeq || !R.active) return;
      if (window.__crucixAcceptSnapshot) window.__crucixAcceptSnapshot(snap);
      var m = (snap.meta && snap.meta.replay) || {};
      R.els.count.textContent = (snap.events ? snap.events.length : 0) + ' EVENTS · ' +
        ((snap.meta && snap.meta.eventsMapped) || 0) + ' MAPPED · ' + ((snap.alerts || []).length) + ' ALERTS' +
        (m.truncated ? ' · TOP 1,500 OF ' + (m.windowTotal || 0).toLocaleString('en-US') : '');
    }).catch(function () { /* keep last frame; readout already states the time */ });
  }

  /* ---------------- state ---------------- */
  function setAt(at, scrubbing) {
    if (!R.range || at == null) return;
    R.at = Math.min(R.range.to, Math.max(R.range.from, at));
    var label = fmtWhen(R.at);
    window.__crucixReplayLabel = label;
    R.els.when.textContent = label;
    R.els.ribbonWhen.textContent = 'REPLAY — VIEWING THE PAST · ' + label + ' · NOT LIVE';
    drawTrack();
    if (scrubbing) {
      clearTimeout(R.debounce);
      R.debounce = setTimeout(function () { renderAt(R.at); }, 140);
    } else renderAt(R.at);
  }
  function enter(at) {
    if (!R.range) { loadRange().then(function () { if (R.range && R.range.from) enter(at); }); return; }
    R.active = true;
    window.__crucixReplayActive = true;
    document.body.classList.add('replay-on');
    R.els.bar.hidden = false; R.els.ribbon.hidden = false;
    R.els.open.classList.add('active'); R.els.open.setAttribute('aria-pressed', 'true');
    drawTrack();
    setAt(at != null ? at : R.range.to, false);
  }
  function exit() {
    pause();
    R.active = false;
    window.__crucixReplayActive = false;
    window.__crucixReplayLabel = '';
    document.body.classList.remove('replay-on');
    R.els.bar.hidden = true; R.els.ribbon.hidden = true;
    R.els.open.classList.remove('active'); R.els.open.setAttribute('aria-pressed', 'false');
    if (R.lastLive && window.__crucixAcceptSnapshot) window.__crucixAcceptSnapshot(R.lastLive);
    else if (window.__crucixFetchSnapshot) window.__crucixFetchSnapshot();
  }
  function togglePlay() { R.playing ? pause() : play(); }
  function play() {
    if (!R.active) enter(R.range ? R.range.from : null);
    R.playing = true; R.els.play.textContent = '⏸';
    R.timer = setInterval(function () {
      var next = R.at + R.speed;
      if (next >= R.range.to) { setAt(R.range.to, false); pause(); return; }
      setAt(next, false);
    }, 1000);
  }
  function pause() {
    R.playing = false;
    if (R.els.play) R.els.play.textContent = '▶';
    if (R.timer) { clearInterval(R.timer); R.timer = null; }
  }

  window.CrucixReplay = {
    enter: enter, exit: exit, setAt: function (at) { if (!R.active) enter(at); else setAt(at, false); },
    noteLive: function (snap) { R.lastLive = snap; },
    get active() { return R.active; },
    get at() { return R.at; },
    get range() { return R.range; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { buildUI(); loadRange(); });
  else { buildUI(); loadRange(); }
})();
