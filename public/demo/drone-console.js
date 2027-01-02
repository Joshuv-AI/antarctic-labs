'use strict';
/* DRONE CONSOLE (Phase 0, 2026-12-31) — entered from the board.
   VERDICT ROUND (2027-01-02, lane DRONE-OVERLAY, D-1..D-9): the
   console is now an OVERLAY — the board map never leaves. The
   console's private map is gone; panels float over the LIVE board
   map, drone positions are pinpoints on that map, and opening the
   console auto-frames the detected drones (CIFly, the board's own
   camera helper). MISSIONS + AIRSPACE + PAYLOAD are ONE tiles
   surface (the OPS tab); FLEET is carried over exactly as picked.
   Close removes every marker/layer the console added, restoring
   the board exactly. Locked picks DD1-A fleet-first home, DD2-A
   video-hero aircraft view, DD3-B split planning with blocked START +
   reason, DD4-C verdict-first airspace, DD5-B mosaic + C right rail,
   DD6-A raised-mode control dock.
   The fleet on screen is REAL ArduPilot SITL telemetry over MAVLink
   via the server (src/routes-drones.js -> scripts/drones/bridge.py).
   Nothing here invents telemetry; every number renders from the API,
   and absent data renders as an honest empty state.
   Lynx seams (drone live-feed spec SS3.2): feeds are FeedView objects
   (media layer + RESERVED overlay canvas + detection state slot);
   detection models come from assets/drone-model-manifest.json, never
   hardcoded; frameClock joins video frames to telemetry stamps. */
(function () {
  var S = {
    open: false, tab: 'fleet', sel: null, fleet: null, status: null,
    plan: null, log: [], map: null, markers: {}, layers: {},
    control: {}, staged: {}, holdTimers: {}, manifest: null,
    planAlt: 45, timers: [], framed: false,
    formSize: null, formAlt: null, formMapref: null
  };
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function api(path, body, timeoutMs) {
    var opt = body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {};
    /* FIX-3 (2027-01-02): optional timeout. Without one, a fetch whose
       completion is starved/dropped left callers pending forever with
       no rejection to handle — the airspace verdict's eternal spinner. */
    if (timeoutMs) {
      var ctl = new AbortController();
      opt.signal = ctl.signal;
      setTimeout(function () { ctl.abort(); }, timeoutMs);
    }
    return fetch(path, opt).then(function (r) { return r.json().catch(function () { return { error: 'bad response ' + r.status }; }); });
  }
  function sel() { return (S.fleet || []).find(function (a) { return a.id === S.sel; }) || null; }
  function regOf(id) { return ((S.status && S.status.register) || []).find(function (r) { return r.id === id; }) || {}; }

  /* ---- FeedView: the feed abstraction (Lynx SS3.2.1/2/3/4/5) ----
     A feed is a stage: media layer, reserved overlay canvas sized to
     the DISPLAYED video rect (the camview letterbox contract), chrome.
     attachVideo(videoEl) in the video phase paints into the media
     layer; sampleFrame() is the clean-origin grab hook; frameStamp()
     returns the shared-clock stamp {videoTs, state_time, position,
     altRel, attitude, gimbal} joined from the aircraft's frameClock. */
  function FeedView(el, feed, aircraft) {
    this.el = el; this.feed = feed; this.aircraft = aircraft;
    this.overlay = el.querySelector('.dc-feed-overlay');
    this.video = null;
    this.detection = { detectOn: false, modelState: (feed.detection && feed.detection.state) || 'not-installed',
      threshold: null, countsByClass: {}, tracks: [] };
  }
  FeedView.prototype.displayedRect = function () {
    var r = this.el.getBoundingClientRect();
    if (!this.video || !this.video.videoWidth) return { x: 0, y: 0, w: r.width, h: r.height };
    var va = this.video.videoWidth / this.video.videoHeight, ca = r.width / r.height, w, h;
    if (va > ca) { w = r.width; h = w / va; } else { h = r.height; w = h * va; }
    return { x: (r.width - w) / 2, y: (r.height - h) / 2, w: w, h: h };
  };
  FeedView.prototype.syncOverlay = function () {
    var d = this.displayedRect();
    this.overlay.style.left = d.x + 'px'; this.overlay.style.top = d.y + 'px';
    this.overlay.width = Math.max(1, Math.round(d.w)); this.overlay.height = Math.max(1, Math.round(d.h));
  };
  FeedView.prototype.sampleFrame = function () {
    if (!this.video || !this.video.videoWidth) return null;
    var c = document.createElement('canvas'); c.width = this.video.videoWidth; c.height = this.video.videoHeight;
    c.getContext('2d').drawImage(this.video, 0, 0);
    return { canvas: c, stamp: this.frameStamp() };
  };
  FeedView.prototype.frameStamp = function () {
    var fc = (this.aircraft && this.aircraft.frameClock) || {};
    return { videoTs: this.video ? this.video.currentTime : null, state_time: fc.state_time || null,
      receiveMs: fc.receiveMs || null, position: fc.position || null, altRel: fc.altRel,
      attitude: fc.attitude || null, gimbal: fc.gimbal || null };
  };

  function feedHtml(feed, big) {
    var nofeed = feed.state === 'none';
    if (!big) {
      return '<div class="dc-feed" data-feed="' + esc(feed.id) + '">' +
        '<div class="dc-feed-media"></div>' +
        (nofeed ? '<div class="dc-feed-nofeed"><div class="t">NO LIVE FEED</div><div class="s">' + esc(feed.note || '') + '</div></div>' : '') +
        '<canvas class="dc-feed-overlay" width="16" height="9"></canvas>' +
        '<span class="dc-feed-chip">SIM FEED</span></div>';
    }
    /* DD2-A video-hero form (restore RD, 2027-01-01): the feed owns the
       panel — large stage, crosshair + gimbal chrome, CAM 1 / CAM 2
       THERMAL switch. In SIM state the stage carries the SIM SOURCE
       state in the hero's form, never a small dashed box. The thermal
       switch is present but states its own absence honestly. */
    return '<div class="dc-feed dc-hero" data-feed="' + esc(feed.id) + '">' +
      '<div class="dc-feed-media"></div>' +
      (nofeed ? '<div class="dc-feed-nofeed"><div class="t">SIM SOURCE — NO LIVE FEED</div><div class="s">' + esc(feed.note || '') +
        '<br>Detection overlay is reserved over this stage — no detection model is installed in this build.</div></div>' : '') +
      '<canvas class="dc-feed-overlay" width="16" height="9"></canvas>' +
      '<span class="dc-crosshair" aria-hidden="true"></span>' +
      '<span class="dc-feed-chip">SIM SOURCE</span>' +
      '<span class="dc-hero-rec">● REC · SIM</span>' +
      '<span class="dc-hero-gimbal">GIMBAL — NO SOURCE</span>' +
      '<span class="dc-camswitch"><span class="on">CAM 1</span><span title="No thermal source in this build">CAM 2 · THERMAL — NONE</span></span></div>';
  }
  /* DD2-A flight strip: the sortie's own numbers, read from the
     aircraft record — dashes where the aircraft reports nothing. */
  function flightStripHtml(a) {
    var leg = a.mission && a.mission.total ? ('LEG ' + ((a.mission.current || 0) + 1) + ' / ' + a.mission.total) : 'LEG —';
    var pts = a.trackPoints != null ? a.trackPoints : ((a.track || []).length || '—');
    return '<div class="dc-flightstrip"><span>' + leg + '</span><span>TRACK ' + pts + ' PTS</span><span>MODE ' +
      esc(a.mode || '—') + '</span><span>' + (a.armed ? 'ARMED · SIM' : 'NOT ARMED') + '</span></div>';
  }

  /* ---------- shell ---------- */
  function build() {
    if ($('drone-console')) return;
    var sec = document.createElement('section');
    sec.id = 'drone-console'; sec.hidden = true;
    sec.innerHTML =
      '<div id="dc-top">' +
        '<button class="dc-back" id="dc-back">← BOARD</button>' +
        '<div class="brand"><span class="mark"><img src="assets/brand/mark-mono.svg" alt="Antarctic Labs"></span><span><span class="bt">ANTARCTIC LABS</span><br><span class="bs">DRONE CONSOLE</span></span></div>' +
        '<div class="dc-tabs" id="dc-tabs">' +
          '<button data-tab="fleet" class="on">FLEET</button><button data-tab="ops">MISSIONS · AIRSPACE · PAYLOAD</button></div>' +
        '<span class="dc-simchip" id="dc-simchip">SIM FLEET</span>' +
        '<span class="dc-ctrlpill" id="dc-ctrlpill"><span class="cdot"></span>MONITOR ONLY</span>' +
        '<button class="dc-x" id="dc-close" aria-label="Close drone console">✕</button>' +
      '</div>' +
      '<div class="dc-panel dc-left" id="dc-left"></div>' +
      '<div class="dc-panel dc-right" id="dc-right"></div>' +
      '<div class="dc-failstrip" id="dc-failstrip"></div>';
    document.body.appendChild(sec);
    $('dc-close').addEventListener('click', close);
    $('dc-back').addEventListener('click', close);
    $('dc-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tab]'); if (!b) return;
      S.tab = b.dataset.tab;
      Array.prototype.forEach.call($('dc-tabs').children, function (x) { x.classList.toggle('on', x === b); });
      render();
    });
    document.addEventListener('keydown', function (e) { if (S.open && e.key === 'Escape') close(); });
  }

  /* ---------- board-map integration (D-1/D-2/D-3) ----------
     The console no longer owns a map. It borrows the board's live
     map (window.__boardMap, the handle board.js publishes) and adds
     namespaced dc-* sources/layers + pinpoint markers to it; close
     removes them all, so the board is restored exactly. Auto-frame
     reuses the board's own camera helper (window.CIFly — the same
     helper board.js's ciFitBounds wraps). */
  function boardMap() {
    var m = window.__boardMap;
    return (m && typeof m.addSource === 'function') ? m : null;
  }
  function addBoardLayers(m) {
    if (m.getSource('dc-track')) return;
    m.addSource('dc-track', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({ id: 'dc-track-line', type: 'line', source: 'dc-track',
      paint: { 'line-color': '#34E0C8', 'line-width': 2.5, 'line-opacity': 0.9 } });
    m.addSource('dc-plan', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({ id: 'dc-plan-line', type: 'line', source: 'dc-plan',
      paint: { 'line-color': '#E8B33C', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.95 },
      filter: ['==', ['get', 'kind'], 'line'] });
    m.addLayer({ id: 'dc-plan-pts', type: 'circle', source: 'dc-plan',
      paint: { 'circle-radius': 5, 'circle-color': '#E8B33C', 'circle-stroke-color': '#04070D', 'circle-stroke-width': 1.5 },
      filter: ['==', ['get', 'kind'], 'pt'] });
    m.addSource('dc-mosaic', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({ id: 'dc-mosaic-fill', type: 'fill', source: 'dc-mosaic',
      paint: { 'fill-color': '#57a773', 'fill-opacity': 0.45 } });
  }
  function ensureBoardLayers() {
    var m = boardMap();
    if (!m) { S.map = null; return false; }
    S.map = m;
    if (m.getSource('dc-track')) return true;
    if (m.loaded() || (m.isStyleLoaded && m.isStyleLoaded())) { try { addBoardLayers(m); } catch (e) {} }
    else m.once('load', function () { if (S.open) { try { addBoardLayers(m); } catch (e) {} syncMap(); } });
    return !!m.getSource('dc-track');
  }
  function frameDrones() {
    /* D-3: once per open, when at least one aircraft reports a real
       position, move the board map to frame them all. No positions
       reported -> no move and no pinpoints: the console never
       invents a position to frame. */
    if (S.framed) return;
    var m = boardMap(); if (!m) return;
    var pts = (S.fleet || []).filter(function (a) { return a.position; })
      .map(function (a) { return [a.position.lon, a.position.lat]; });
    if (!pts.length) return;
    S.framed = true;
    var pad = { top: 76, bottom: 76, left: 384, right: 428 };
    if (pts.length === 1) {
      if (window.CIFly) window.CIFly.to(m, { center: pts[0], zoom: 14.5 });
      else m.flyTo({ center: pts[0], zoom: 14.5 });
      return;
    }
    var b = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach(function (p) { b.extend(p); });
    if (window.CIFly) window.CIFly.fit(m, b, { padding: pad, maxZoom: 15 });
    else m.fitBounds(b, { padding: pad, maxZoom: 15 });
  }
  function teardownBoard() {
    Object.keys(S.markers).forEach(function (k) { try { S.markers[k].remove(); } catch (e) {} });
    S.markers = {};
    var m = boardMap();
    if (m) {
      ['dc-track-line', 'dc-plan-line', 'dc-plan-pts', 'dc-mosaic-fill'].forEach(function (id) {
        try { if (m.getLayer(id)) m.removeLayer(id); } catch (e) {}
      });
      ['dc-track', 'dc-plan', 'dc-mosaic'].forEach(function (id) {
        try { if (m.getSource(id)) m.removeSource(id); } catch (e) {}
      });
    }
    S.map = null; S.framed = false;
  }

  function syncMap() {
    if (!ensureBoardLayers()) return;
    var feats = [], planFeats = [], mosaic = [];
    (S.fleet || []).forEach(function (a) {
      var el = S.markers[a.id];
      /* D-2: a pinpoint exists ONLY where the aircraft reports a
         real position. No position -> no marker (the old private
         map parked markers at its default centre; on the shared
         board map that would paint a fake drone position). */
      if (!el && a.position) {
        var d = document.createElement('div'); d.className = 'dc-marker';
        d.innerHTML = '<span class="ring"><i></i></span><span class="lbl"></span>';
        S.markers[a.id] = new maplibregl.Marker({ element: d }).setLngLat([a.position.lon, a.position.lat]).addTo(S.map);
        el = S.markers[a.id];
      }
      if (el && !a.position) { try { el.remove(); } catch (e) {} delete S.markers[a.id]; el = null; }
      if (el && a.position) {
        el.setLngLat([a.position.lon, a.position.lat]);
        el.getElement().querySelector('.lbl').innerHTML =
          esc(a.id) + ' <span class="sim">SIM</span>' + (a.armed ? ' · ARMED' : '');
      }
      if (a.id === S.sel && a.track && a.track.length > 1) {
        feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString',
          coordinates: a.track.map(function (p) { return [p.lon, p.lat]; }) } });
      }
      // Intended trajectory (swarm seam): fresh intent draws solid;
      // stale intent is UNKNOWN — grey dashed, never interpolated.
      var traj = a.trajectory && a.trajectory.current;
      if (a.id === S.sel && traj && a.trajectory.fresh && traj.segments) {
        traj.segments.forEach(function (sg) {
          planFeats.push({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString',
            coordinates: [[sg.from.lon, sg.from.lat], [sg.to.lon, sg.to.lat]] } });
        });
      }
      if (S.tab === 'ops' && a.id === S.sel && a.coverage) {
        a.coverage.cells.forEach(function (c) {
          var h = 0.00045;
          mosaic.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon',
            coordinates: [[[c.lon - h, c.lat - h], [c.lon + h, c.lat - h], [c.lon + h, c.lat + h], [c.lon - h, c.lat + h], [c.lon - h, c.lat - h]]] } });
        });
      }
    });
    if (S.plan) {
      S.plan.items.forEach(function (p) {
        planFeats.push({ type: 'Feature', properties: { kind: 'pt' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
      });
      for (var i = 0; i + 1 < S.plan.items.length; i++) {
        planFeats.push({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString',
          coordinates: [[S.plan.items[i].lon, S.plan.items[i].lat], [S.plan.items[i + 1].lon, S.plan.items[i + 1].lat]] } });
      }
    }
    S.map.getSource('dc-track').setData({ type: 'FeatureCollection', features: feats });
    S.map.getSource('dc-plan').setData({ type: 'FeatureCollection', features: planFeats });
    S.map.getSource('dc-mosaic').setData({ type: 'FeatureCollection', features: mosaic });
    frameDrones();
  }

  /* ---------- shared bits ---------- */
  function stChip(a) {
    /* Maintenance is a REGISTER record (operator-set) — it is true
       whether or not the bridge is up, and DD1-A's register shows it
       as the aircraft's status word (DR-3 MILAN). It therefore outranks
       the connection state; connection still shows in the counts. */
    if (a && regOf(a.id).maintenance) return '<span class="dc-st warn">MAINTENANCE</span>';
    if (!a || !a.connected) return '<span class="dc-st off">OFFLINE</span>';
    if (a.armed) return '<span class="dc-st bad">ARMED · SIM</span>';
    return '<span class="dc-st ok">READY · SIM</span>';
  }
  function battHtml(a) {
    var b = a && a.battery;
    if (!b || b.remainingPct == null) return '<span class="dim">—</span>';
    var cls = b.remainingPct <= 25 ? 'bad' : (b.remainingPct <= 50 ? 'warn' : 'ok');
    return '<span class="' + (cls === 'ok' ? '' : cls) + '">' + Math.round(b.remainingPct) + '%</span>' +
      ' <span class="dim">' + (b.voltage != null ? b.voltage.toFixed(1) + ' V' : '') + '</span>';
  }
  function failWords(a) {
    var f = (a && a.failsafes && a.failsafes.params) || {};
    function thr(v) { return v == null ? '—' : (v === 0 ? 'DISABLED' : (v === 1 ? 'RTL' : (v === 2 ? 'CONTINUE MISSION' : 'LAND'))); }
    function gcs(v) { return v == null ? '—' : (v === 0 ? 'DISABLED' : (v === 1 ? 'RTL' : 'CONTINUE')); }
    function batt(v) { return v == null ? '—' : ({ 0: 'WARN ONLY', 1: 'LAND', 2: 'RTL', 3: 'SMART RTL', 4: 'SMART RTL / LAND', 5: 'TERMINATE' }[v] || ('ACT ' + v)); }
    function fence(v) { return v == null ? '—' : ({ 0: 'REPORT ONLY', 1: 'RTL OR LAND', 2: 'ALWAYS LAND', 3: 'SMART RTL', 4: 'BRAKE OR LAND' }[v] || ('ACT ' + v)); }
    return { link: 'LINK LOSS → ' + gcs(f.FS_GCS_ENABLE), thr: 'RC LOSS → ' + thr(f.FS_THR_ENABLE),
      batt: 'LOW BATT → ' + batt(f.BATT_FS_LOW_ACT), fence: f.FENCE_ENABLE ? ('FENCE ' + (f.FENCE_RADIUS || '?') + ' m · ' + fence(f.FENCE_ACTION)) : 'FENCE OFF' };
  }
  function renderFailstrip() {
    var a = sel(), el = $('dc-failstrip');
    if (!a) { el.innerHTML = 'FAILSAFES — no aircraft selected'; return; }
    var w = failWords(a);
    el.innerHTML = 'FAILSAFES READ BACK FROM <b>' + esc(a.id) + '</b> · ' + w.link + ' · ' + w.thr + ' · ' + w.batt + ' · ' + w.fence +
      ' · <b>never set silently — shown as the aircraft reports them</b>';
  }
  function renderStrip() {
    var n = (S.fleet || []).filter(function (a) { return a.connected; }).length;
    $('dc-simchip').textContent = 'SIM FLEET · PX4 + ARDUPILOT SITL · ' + n + ' OF ' + (S.fleet || []).length + ' CONNECTED';
    var anyCtrl = Object.keys(S.control).some(function (k) { return S.control[k]; });
    var pill = $('dc-ctrlpill');
    pill.classList.toggle('live', anyCtrl);
    pill.innerHTML = '<span class="cdot"></span>' + (anyCtrl ? 'CONTROL LIVE — SIM' : 'MONITOR ONLY');
  }

  /* ---------- FLEET (DD1-A home + DD2-A detail + DD6-A dock) ---------- */
  function renderFleet() {
    var L = $('dc-left'), R = $('dc-right');
    var fleet = S.fleet || [];
    var connected = fleet.filter(function (a) { return a.connected; }).length;
    var armed = fleet.filter(function (a) { return a.armed; }).length;
    var flying = fleet.filter(function (a) { return a.armed && a.mode === 'AUTO'; }).length;
    var h = '<div class="dc-p-head">FLEET — SIMULATOR AIRCRAFT <span class="sub">MAVLINK · LIVE</span></div>' +
      '<div class="dc-statgrid">' +
      '<div class="dc-sg"><div class="sv">' + fleet.length + '</div><div class="sl">REGISTERED</div></div>' +
      '<div class="dc-sg"><div class="sv ' + (connected ? 'ok' : 'bad') + '">' + connected + '</div><div class="sl">CONNECTED</div></div>' +
      '<div class="dc-sg"><div class="sv">' + flying + '</div><div class="sl">ON MISSION</div></div>' +
      '<div class="dc-sg"><div class="sv ' + (armed ? 'warn' : '') + '">' + armed + '</div><div class="sl">ARMED</div></div></div>';
    if (!fleet.length || !connected) {
      h += '<div class="dc-honest">NO AIRCRAFT CONNECTED — the simulator bridge is ' +
        (S.status && S.status.bridge && S.status.bridge.online ? 'starting the fleet' : 'offline') +
        '. The console shows the register only; nothing here is simulated telemetry.</div>';
    }
    h += '<div class="dc-micro" style="margin:12px 0 4px">REGISTER — TAP A ROW TO OPEN THE AIRCRAFT</div>';
    fleet.forEach(function (a) {
      var reg = regOf(a.id);
      h += '<button class="dc-drow' + (a.id === S.sel ? ' sel' : '') + '" data-sel="' + esc(a.id) + '">' +
        '<span><span class="dn">' + esc(a.id) + ' · ' + esc(a.name) + '</span> <span class="dc-st sim">SIM</span><br>' +
        '<span class="dd">' + esc(reg.stack || 'ArduPilot SITL') + ' · ' + esc(a.mode || '—') +
        (a.position ? ' · ' + a.position.altRel.toFixed(0) + ' m AGL' : ' · no position yet') + '</span></span>' +
        '<span class="dv"><span class="v">' + battHtml(a) + '</span><br><span class="l">BATTERY</span><br>' + stChip(a) + '</span></button>';
    });
    h += '<div class="dc-micro" style="margin:12px 0 4px">COMMAND LOG — AIRCRAFT ACKS, NOT CLICKS</div><div class="dc-log">' +
      (S.log.slice(-9).reverse().map(function (e) {
        return esc(new Date(e.t || Date.now()).toLocaleTimeString()) + ' <b>' + esc(e.aircraft || '') + '</b> ' +
          esc(e.kind || '') + (e.type ? ' · ' + esc(e.type) : '') + (e.ack ? ' → ACK ' + esc(e.ack) : '');
      }).join('<br>') || 'no commands yet') + '</div>';
    L.innerHTML = h;
    Array.prototype.forEach.call(L.querySelectorAll('[data-sel]'), function (b) {
      b.addEventListener('click', function () { S.sel = b.dataset.sel; render(); });
    });

    var a = sel();
    if (!a) { R.innerHTML = '<div class="dc-p-head">AIRCRAFT</div>' +
      '<div class="dc-honest">NO AIRCRAFT CONNECTED — connect an aircraft, select one from the register, or register a simulator aircraft to fly it here.</div>' +
      '<div style="margin-top:10px">' + feedHtml({ id: 'main', state: 'none', note: 'No feed — nothing is connected.' }, true) + '</div>' +
      '<div class="dc-statgrid" style="margin-top:10px"><div class="dc-sg"><div class="sv">—</div><div class="sl">ALT AGL</div></div><div class="dc-sg"><div class="sv">—</div><div class="sl">GROUND SPEED</div></div><div class="dc-sg"><div class="sv">—</div><div class="sl">HEADING</div></div><div class="dc-sg"><div class="sv">—</div><div class="sl">GPS SATS</div></div></div>' +
      '<div class="dc-fld"><span class="fl">MODE</span><span class="fv">—</span><span class="fs">MAVLINK</span></div>' +
      '<div class="dc-fld"><span class="fl">BATTERY</span><span class="fv">—</span><span class="fs">NO AIRCRAFT</span></div>'; return; }
    var reg = regOf(a.id);
    var feed = (a.feeds && a.feeds[0]) || { id: 'main', state: 'none', note: 'No feed record' };
    var h2 = '<div class="dc-p-head">' + esc(a.id) + ' · ' + esc(a.name) + ' <span class="dc-st sim">SIM</span> ' + stChip(a) + '</div>' +
      '<div style="margin-top:10px">' + feedHtml(feed, true) + flightStripHtml(a) + '</div>' +
      '<div class="dc-statgrid">' +
      '<div class="dc-sg"><div class="sv">' + (a.position ? a.position.altRel.toFixed(0) : '—') + '<small> m</small></div><div class="sl">ALT AGL</div></div>' +
      '<div class="dc-sg"><div class="sv">' + (a.velocity ? Math.hypot(a.velocity.vx, a.velocity.vy).toFixed(1) : '—') + '<small> m/s</small></div><div class="sl">GROUND SPEED</div></div>' +
      '<div class="dc-sg"><div class="sv">' + (a.heading != null ? ((a.heading % 360 + 360) % 360).toFixed(0) + '°' : '—') + '</div><div class="sl">HEADING</div></div>' +
      '<div class="dc-sg"><div class="sv">' + (a.gps ? a.gps.sats : '—') + '</div><div class="sl">GPS SATS</div></div></div>' +
      '<div class="dc-fld"><span class="fl">MODE</span><span class="fv">' + esc(a.mode || '—') + '</span><span class="fs">MAVLINK</span></div>' +
      '<div class="dc-fld"><span class="fl">POSITION SRC</span><span class="fv">' + esc(a.positionSource ? a.positionSource.source : '—') +
      ' <span class="dim">(GPS primary' + (a.positionSource && a.positionSource.accuracyM != null ? ' · ±' + a.positionSource.accuracyM.toFixed(1) + ' m' : '') + ')</span></span><span class="fs">STACK</span></div>' +
      '<div class="dc-fld"><span class="fl">CLOCK</span><span class="fv">' + esc(a.clock ? a.clock.time_source : '—') +
      ' <span class="dim">offset ' + (a.clock && a.clock.clock_offset_ms != null ? a.clock.clock_offset_ms + ' ms' : 'unmeasured') +
      ' · uncertainty ' + (a.clock && a.clock.clock_uncertainty_ms != null ? '±' + a.clock.clock_uncertainty_ms + ' ms' : '—') + '</span></span><span class="fs">FLEET CLOCK</span></div>' +
      '<div class="dc-fld"><span class="fl">INTENT</span><span class="fv">' +
      (a.trajectory && a.trajectory.current ? (a.trajectory.fresh ? 'trajectory v' + a.trajectory.current.version + ' · ' + esc(a.trajectory.current.state) : '<span style="color:var(--amber)">UNKNOWN — intent stale, not interpolated</span>') : '—') +
      '</span><span class="fs">SWARM SEAM</span></div>' +
      '<div class="dc-fld"><span class="fl">MISSION</span><span class="fv">' + esc(a.mission ? a.mission.state : '—') +
      (a.mission && a.mission.total ? ' · leg ' + ((a.mission.current || 0) + 1) + ' of ' + a.mission.total : '') + '</span><span class="fs">ACK-GATED</span></div>' +
      (reg.maintenance ? '<div class="dc-honest">REGISTER: ' + esc(reg.maintenanceNote || 'maintenance') + ' — flight commands are held for this aircraft. Telemetry still flows.</div>' : '') +
      controlDockHtml(a);
    R.innerHTML = h2;
    wireDock(a);
    var stage = R.querySelector('.dc-feed');
    if (stage) { S.feedView = new FeedView(stage, feed, a); S.feedView.syncOverlay(); }
  }

  /* ---------- DD6-A control dock ---------- */
  function controlDockHtml(a) {
    var ctrl = !!S.control[a.id];
    var staged = S.staged[a.id];
    var h = '<div class="dc-dock"><div class="dc-p-head" style="font-size:10.5px">CONTROL — ' + esc(a.id) +
      ' <span class="dc-st ' + (ctrl ? 'ok' : 'off') + '">' + (ctrl ? 'CONTROL LIVE · SIM' : 'MONITOR ONLY') + '</span></div>';
    if (!ctrl) {
      h += '<p style="font-size:11.5px;color:var(--dim);line-height:1.55;margin:8px 0">The console is monitor-only. Taking control is a raised mode: hold the button; the strip flips and command controls appear. Simulator aircraft only — no real aircraft can be controlled from this build.</p>' +
        '<button class="dc-btn gold" data-hold="grant" data-ac="' + esc(a.id) + '">HOLD TO TAKE CONTROL</button>';
    } else {
      h += '<div class="dc-holdwrap" style="margin-top:10px">' +
        '<svg class="dc-ring" viewBox="0 0 56 56"><circle class="bgc" cx="28" cy="28" r="24" fill="none" stroke-width="5"/>' +
        '<circle class="fgc" data-ring="' + esc(a.id) + '" cx="28" cy="28" r="24" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="150.8" stroke-dashoffset="150.8"/></svg>' +
        '<span><button class="dc-btn" data-hold="arm" data-ac="' + esc(a.id) + '"' + (a.armed ? ' disabled' : '') + '>' +
        (a.armed ? 'ARMED — AIRCRAFT REPORTS ARMED' : 'HOLD TO ARM') + '</button>' +
        '<div style="font-family:var(--mono);font-size:9px;color:var(--faint);margin-top:5px;line-height:1.5">Hold until the ring closes. Nothing is sent<br>before the ring completes — the aircraft ACK decides.</div></span></div>' +
        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
        '<button class="dc-btn ghost" data-cmd="pause" data-ac="' + esc(a.id) + '">PAUSE</button>' +
        '<button class="dc-btn ghost" data-cmd="rtl" data-ac="' + esc(a.id) + '">RETURN HOME</button>' +
        '<button class="dc-btn ghost" data-cmd="land" data-ac="' + esc(a.id) + '">LAND</button>' +
        '<button class="dc-btn ghost" data-cmd="release" data-ac="' + esc(a.id) + '">RELEASE CONTROL</button></div>';
      if (staged) {
        h += '<div class="dc-honest blue" style="margin-top:10px">STAGED: <b>' + esc(staged.action.toUpperCase()) + '</b> for ' + esc(a.id) +
          ' — two-step command. Confirm sends it; the result shown is the aircraft\u2019s ACK.' +
          '<div style="margin-top:7px;display:flex;gap:8px"><button class="dc-btn" data-confirm="' + esc(a.id) + '">CONFIRM — SEND</button>' +
          '<button class="dc-btn ghost" data-discard="' + esc(a.id) + '">DISCARD</button></div></div>';
      }
      h += '<div class="dc-kill"><div class="kt">MOTOR STOP — FENCED · SIMULATOR ONLY IN PHASE 0</div>' +
        '<p>Force-disarm. On a real aircraft this drops it. Fenced apart from every other control: type STOP, then hold. Exists against simulators only in this build.</p>' +
        '<span style="display:flex;gap:8px;align-items:center"><input data-killinput="' + esc(a.id) + '" placeholder="STOP" maxlength="4">' +
        '<button class="dc-btn red" data-hold="motorstop" data-ac="' + esc(a.id) + '">HOLD 3S — MOTOR STOP</button></span></div>';
    }
    return h + '</div>';
  }
  function holdable(btn, ms, ringEl, done) {
    var t0 = null, raf = null;
    function step() {
      var p = Math.min(1, (Date.now() - t0) / ms);
      if (ringEl) ringEl.style.strokeDashoffset = String(150.8 * (1 - p));
      if (p >= 1) { cleanup(); done(); return; }
      raf = requestAnimationFrame(step);
    }
    function cleanup() { if (raf) cancelAnimationFrame(raf); if (ringEl) ringEl.style.strokeDashoffset = '150.8'; }
    btn.addEventListener('pointerdown', function (e) { e.preventDefault(); t0 = Date.now(); step(); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { btn.addEventListener(ev, cleanup); });
  }
  /* Command plumbing against the real API: stage -> {command:{cid}},
     confirm -> {command:{state, ack:{resultName, accepted}}}. The
     result surfaced is always the aircraft's ACK record. */
  function stageCmd(id, type) {
    return api('/api/drones/aircraft/' + id + '/command', { type: type }).then(function (r) {
      if (r.command && r.command.cid) { S.staged[id] = { action: type, cid: r.command.cid }; return r.command; }
      pushLog(id, 'command-' + type, 'NOT STAGED', r.error || '');
      return null;
    });
  }
  function confirmStaged(id) {
    var st = S.staged[id]; if (!st) return Promise.resolve(null);
    delete S.staged[id];
    return api('/api/drones/aircraft/' + id + '/command/' + st.cid + '/confirm', {}).then(function (r) {
      var c = r.command || {};
      pushLog(id, 'command-' + st.action, c.state === 'acked' ? 'ACKED' : 'FAILED',
        (c.ack && c.ack.resultName) || r.error || '');
      return c;
    });
  }
  function discardStaged(id) {
    var st = S.staged[id]; delete S.staged[id];
    if (st) return api('/api/drones/aircraft/' + id + '/command/' + st.cid + '/discard', {});
    return Promise.resolve(null);
  }
  function wireStageButtons(root) {
    var cf = root.querySelector('[data-confirm]');
    if (cf) cf.addEventListener('click', function () { confirmStaged(cf.dataset.confirm).then(function () { refresh(true); }); });
    var dc = root.querySelector('[data-discard]');
    if (dc) dc.addEventListener('click', function () { discardStaged(dc.dataset.discard).then(function () { refresh(true); }); });
  }
  function wireDock(a) {
    var R = $('dc-right');
    Array.prototype.forEach.call(R.querySelectorAll('[data-hold]'), function (btn) {
      var kind = btn.dataset.hold, id = btn.dataset.ac;
      var ring = R.querySelector('[data-ring="' + id + '"]');
      var ms = kind === 'motorstop' ? 3000 : (kind === 'arm' ? 1200 : 900);
      holdable(btn, ms, kind === 'arm' ? ring : null, function () {
        if (kind === 'grant') {
          api('/api/drones/aircraft/' + id + '/control', { action: 'grant' }).then(function (r) {
            if (r.control && r.control.granted) S.control[id] = true;
            refresh(true);
          });
        } else if (kind === 'arm') {
          stageCmd(id, 'arm').then(function (c) {
            if (!c) { refresh(true); return; }
            return confirmStaged(id);
          }).then(function () { refresh(true); });
        } else if (kind === 'motorstop') {
          var inp = R.querySelector('[data-killinput="' + id + '"]');
          api('/api/drones/aircraft/' + id + '/motorstop', { typeText: inp ? inp.value : '' }).then(function (r) {
            pushLog(id, 'motor-stop', r.ok ? 'ACKED' : 'REFUSED', (r.ack && r.ack.resultName) || r.error || '');
            refresh(true);
          });
        }
      });
    });
    Array.prototype.forEach.call(R.querySelectorAll('[data-cmd]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.dataset.ac, action = btn.dataset.cmd;
        if (action === 'release') {
          api('/api/drones/aircraft/' + id + '/control', { action: 'release' }).then(function () {
            S.control[id] = false; delete S.staged[id]; refresh(true);
          });
          return;
        }
        stageCmd(id, action).then(function () { refresh(true); });
      });
    });
    wireStageButtons(R);
  }
  function pushLog(id, kind, type, ack) {
    S.log.push({ t: Date.now(), aircraft: id, kind: kind, type: type || '', ack: ack || '' });
  }

  /* ---------- MISSIONS (DD3-B split planning) ---------- */
  function genPlan(a) {
    // Deterministic survey block around the aircraft's home, from the
    // form values. Planning is console-side; the aircraft only ever
    // sees it after an explicit UPLOAD (ACK-gated).
    var size = parseFloat(($('dc-p-size') || {}).value) || 240;
    var alt = parseFloat(($('dc-p-alt') || {}).value) || 45;
    var home = a.home || (a.position ? { lat: a.position.lat, lon: a.position.lon } : null);
    if (!home) return null;
    var dLat = size / 111320, dLon = size / (111320 * Math.cos(home.lat * Math.PI / 180));
    var pts = [
      { lat: home.lat - dLat / 2, lon: home.lon - dLon / 2 },
      { lat: home.lat - dLat / 2, lon: home.lon + dLon / 2 },
      { lat: home.lat + dLat / 2, lon: home.lon + dLon / 2 },
      { lat: home.lat + dLat / 2, lon: home.lon - dLon / 2 }
    ];
    return { aircraft: a.id, alt: alt, size: size, items: pts.map(function (p) { return { lat: +p.lat.toFixed(7), lon: +p.lon.toFixed(7), alt: alt, action: 'waypoint' }; }),
      mapped_area_refs: [] };
  }
  function renderMissions(L, R) {
    var a = sel();
    if (!a) { L.innerHTML = '<div class="dc-p-head">MISSION — PLAN</div>' +
      '<div class="dc-honest">NO AIRCRAFT CONNECTED — connect or register an aircraft before planning. The planner below is shown in full; START stays blocked until an aircraft accepts a plan.</div>' +
      '<label class="dc-lab">SURVEY BLOCK SIZE (M)</label><input class="dc-inp wide" type="number" value="240" disabled>' +
      '<label class="dc-lab">SURVEY ALTITUDE (M AGL)</label><input class="dc-inp wide" type="number" value="45" disabled>' +
      '<div style="margin-top:11px;display:flex;gap:8px;flex-wrap:wrap"><button class="dc-btn ghost" disabled>GENERATE BLOCK</button><button class="dc-btn" disabled>START — BLOCKED: NO AIRCRAFT</button></div>' +
      '<div class="dc-micro" style="margin:12px 0 4px">PLANNED LEGS</div><div style="font-size:12px;color:var(--dim)">None — no plan exists without an aircraft.</div>';
      R.innerHTML = '<div class="dc-p-head">MISSION STATE</div><div class="dc-fld"><span class="fl">STATE</span><span class="fv">NO AIRCRAFT</span><span class="fs">—</span></div><div class="dc-fld"><span class="fl">UPLOADED ITEMS</span><span class="fv">0</span><span class="fs">READ BACK</span></div>'; return; }
    var m = a.mission || { state: 'none', uploadedItems: null };
    var plan = S.plan && S.plan.aircraft === a.id ? S.plan : null;
    L.innerHTML = '<div class="dc-p-head">MISSION — PLAN <span class="sub">' + esc(a.id) + ' · SIM</span></div>' +
      '<label class="dc-lab">SURVEY BLOCK SIZE (M)</label><input class="dc-inp wide" id="dc-p-size" type="number" value="' + esc(S.formSize || 240) + '" min="60" max="700">' +
      '<label class="dc-lab">SURVEY ALTITUDE (M AGL)</label><input class="dc-inp wide" id="dc-p-alt" type="number" value="' + esc(S.formAlt || 45) + '" min="10" max="110">' +
      '<label class="dc-lab">MAPPED AREA REF (SCAN-PACK VERSION — VPS SEAM)</label><input class="dc-inp wide" id="dc-p-mapref" type="text" value="' + esc(S.formMapref || '') + '" placeholder="none — no scan pack for this area yet">' +
      '<div style="margin-top:11px;display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="dc-btn ghost" id="dc-gen">GENERATE BLOCK</button>' +
      '<button class="dc-btn" id="dc-upload"' + (plan ? '' : ' disabled') + '>UPLOAD TO ' + esc(a.id) + '</button></div>' +
      (plan ? '<div class="dc-micro" style="margin:12px 0 4px">PLAN — DD3-B CARD</div>' +
        '<div class="dc-fld"><span class="fl">BLOCK</span><span class="fv">' + (plan.size || 240) + ' m square · ' +
          (plan.items.length) + ' corner legs</span><span class="fs">PLAN</span></div>' +
        '<div class="dc-fld"><span class="fl">ALTITUDE</span><span class="fv">' + plan.alt + ' m AGL</span><span class="fs">PLAN</span></div>' +
        '<div class="dc-fld"><span class="fl">GSD (PLANNED)</span><span class="fv">≈ ' + (plan.alt * 0.03).toFixed(1) +
          ' cm/px <span class="dim">— plan figure from the stated camera assumption (1-inch 20 MP class, ~8.8 mm); the aircraft confirms nothing about it</span></span><span class="fs">PLAN</span></div>' +
        '<div class="dc-fld"><span class="fl">LEGS</span><span class="fv">' + plan.items.length + ' waypoints · lawnmower block, corners first</span><span class="fs">PLAN</span></div>' +
        '<div class="dc-micro" style="margin:12px 0 4px">PLANNED LEGS — NOT ON THE AIRCRAFT UNTIL UPLOADED</div>' +
        plan.items.map(function (p, i) {
          return '<div class="dc-fld"><span class="fl">LEG ' + (i + 1) + '</span><span class="fv">' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) +
            ' <span class="dim">@ ' + p.alt + ' m</span></span></div>';
        }).join('') : '<div class="dc-honest blue">No plan yet. Generate a block, review the legs on the map (gold dashed), then upload. Upload is ACK-gated: the aircraft must accept every item.</div>') +
      '<div class="dc-micro" style="margin:12px 0 4px">ON THE AIRCRAFT — READ BACK</div>' +
      (m.uploadedItems ? m.uploadedItems.map(function (p, i) {
        return '<div class="dc-fld"><span class="fl">ITEM ' + i + '</span><span class="fv">' + esc(p.action) +
          (p.lat != null ? ' <span class="dim">' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + ' @ ' + p.alt + ' m</span>' : '') + '</span></div>';
      }).join('') : '<div style="font-size:12px;color:var(--dim)">Nothing uploaded.</div>');
    $('dc-gen').addEventListener('click', function () {
      var mr = ($('dc-p-mapref') || {}).value;
      S.plan = genPlan(a);
      if (S.plan && mr) S.plan.mapped_area_refs = [mr];
      render();
    });
    var up = $('dc-upload');
    if (up) up.addEventListener('click', function () {
      api('/api/drones/aircraft/' + a.id + '/mission', { items: plan.items, mapped_area_refs: plan.mapped_area_refs }).then(function (r) {
        pushLog(a.id, 'mission-upload', r.ok ? 'ACCEPTED' : 'REJECTED',
          r.ok ? ('aircraft count ' + (r.aircraftCount != null ? r.aircraftCount : '?') + ' of ' + (r.items != null ? r.items : '?')) : (r.error || ''));
        refresh(true);
      });
    });
    // Right: execution — DD3-B: START always visible, blocked WITH its
    // reasons. The reasons are computed SERVER-side from live aircraft
    // state (fleet payload blockReasons) — one source of truth.
    var reasons = a.blockReasons || [];
    var canStart = reasons.length === 0;
    var staged = S.staged[a.id];
    /* DD3-B checklist rows (restore RD): the pick's named checks —
       airspace / failsafe / fence / wind / pad — each in its honest
       state from the aircraft's own readback. A check with no source
       in this build says so; it never shows green on nothing. */
    var fp = (a.failsafes && a.failsafes.params) || {};
    var fsRead = !!(a.failsafes && a.failsafes.readbackComplete);
    var checklist =
      chk('AIRSPACE — ' + (a.connected ? 'verdict lives on the AIRSPACE tab (basis: this aircraft)' : 'NO VERDICT — NO AIRCRAFT CONNECTED'), a.connected, !a.connected) +
      chk('FAILSAFE READBACK — ' + (fsRead ? 'read back from the aircraft' : 'NOT READ BACK FROM THE AIRCRAFT'), fsRead, false) +
      chk('FENCE — ' + (fp.FENCE_ENABLE != null ? failWords(a).fence : 'NOT READ BACK'), fp.FENCE_ENABLE != null, fp.FENCE_ENABLE == null) +
      chk('WIND — NO WIND SOURCE IN THIS BUILD — check is unmade, not passed', false, true) +
      chk('PAD / HOME — ' + (a.home || a.position ? 'home position reported by the aircraft' : 'NO HOME POSITION REPORTED'), !!(a.home || a.position), false);
    R.innerHTML = '<div class="dc-p-head">EXECUTION — ' + esc(a.id) + ' <span class="dc-st sim">SIM</span></div>' +
      '<div class="dc-micro" style="margin:10px 0 4px">PRE-FLIGHT CHECKLIST — DD3-B</div>' + checklist +
      '<div class="dc-micro" style="margin:10px 0 4px">BLOCK REASONS — SERVER-CHECKED AGAINST LIVE STATE</div>' +
      (canStart
        ? chk('All pre-flight checks pass — mission verified on the aircraft, failsafes read back, control granted', true)
        : reasons.map(function (r) { return chk(r, false); }).join('')) +
      '<button class="dc-btn" id="dc-start" style="margin-top:12px;width:100%;justify-content:center"' + (canStart ? '' : ' disabled') + '>START MISSION</button>' +
      (canStart ? '<div class="dc-honest blue">START stages the AUTO-mode command; confirm sends it and the aircraft\u2019s ACK decides. Arming afterwards (FLEET dock, hold-to-arm) begins the mission — START deliberately comes first so the aircraft is never armed waiting on a mode change.</div>'
        : '<div class="dc-honest">START IS BLOCKED — ' + esc(reasons[0] || 'pre-flight incomplete') + (reasons.length > 1 ? ' (+' + (reasons.length - 1) + ' more above)' : '') + '. The button stays visible with its reasons (DD3-B); nothing is hidden or faked.</div>') +
      (staged ? '<div class="dc-honest blue" style="margin-top:10px">STAGED: <b>' + esc(staged.action.toUpperCase()) + '</b> — two-step command.' +
        '<div style="margin-top:7px;display:flex;gap:8px"><button class="dc-btn" data-confirm="' + esc(a.id) + '">CONFIRM — SEND</button>' +
        '<button class="dc-btn ghost" data-discard="' + esc(a.id) + '">DISCARD</button></div></div>' : '') +
      '<div class="dc-fld" style="margin-top:8px"><span class="fl">MISSION STATE</span><span class="fv">' + esc(m.state) +
      (m.total ? ' <span class="dim">· leg ' + ((m.current || 0) + 1) + ' of ' + m.total + '</span>' : '') + '</span><span class="fs">READ BACK</span></div>' +
      '<div class="dc-fld"><span class="fl">MODE</span><span class="fv">' + esc(a.mode || '—') + (a.armed ? ' <span class="dim">· ARMED</span>' : '') + '</span><span class="fs">MAVLINK</span></div>' +
      '<div class="dc-fld"><span class="fl">INTENT</span><span class="fv">' +
      (a.trajectory && a.trajectory.current ? (a.trajectory.fresh ? 'v' + a.trajectory.current.version + ' · ' + esc(a.trajectory.current.state) + ' · ' + a.trajectory.current.segments.length + ' segment(s)' : '<span style="color:var(--amber)">UNKNOWN — stale</span>') : '—') +
      '</span><span class="fs">SWARM SEAM</span></div>';
    var st = $('dc-start');
    if (st && canStart) st.addEventListener('click', function () {
      stageCmd(a.id, 'start-mission').then(function () { refresh(true); });
    });
    wireStageButtons(R);
  }
  function chk(label, on, wait) {
    return '<div class="dc-chk ' + (on ? 'on' : (wait ? 'wait' : '')) + '"><span class="box">' + (on ? '✓' : '') + '</span>' + esc(label) + '</div>';
  }

  /* ---------- AIRSPACE (DD4-C verdict-first) ---------- */
  function renderAirspace(L, R) {
    var a = sel();
    var alt = S.planAlt;
    /* Fix pass I2: the 1.5 s refresh re-renders this tab, and the old
       code reset the verdict to "Reading the verdict…" on every cycle —
       on a loaded box the refetch starves and the panel sits in the
       loading line more often than not. The last verdict for the same
       ceiling now stays on screen while the refresh lands; the loading
       line shows only when no verdict for this ceiling exists yet. */
    var cachedEnt = (S.airVerdict && S.airVerdict.alt === alt) ? S.airVerdict : null;
    var cached = cachedEnt ? cachedEnt.html : null;
    L.innerHTML = '<div class="dc-p-head">AIRSPACE — VERDICT FIRST</div>' +
      '<label class="dc-lab">PLANNED CEILING (M AGL)</label><input class="dc-inp wide" id="dc-a-alt" type="number" value="' + alt + '" min="10" max="400">' +
      '<div id="dc-verdict" style="margin-top:12px">' + (cached || '<p style="color:var(--dim);font-size:12px">Reading the verdict…</p>') + '</div>';
    $('dc-a-alt').addEventListener('change', function () { S.planAlt = parseFloat(this.value) || 45; render(); });
    /* FIX-3 (2027-01-02): the old code issued a NEW airspace fetch on
       every 1.5 s refresh render, with no in-flight dedupe, no timeout
       and no .catch. On a loaded box each fetch's completion callback
       is starved for seconds by the board's main thread (measured:
       14 ms on the wire, ~2 s to resolve in-page, tile paint later
       still), the re-render kept resetting the tile to the loading
       line, and a dropped/rejected fetch spun it forever. Now: one
       fetch in flight per ceiling, a verdict (or failure) for a
       ceiling is reused for 15 s, the fetch times out at 8 s, and a
       failure paints an honest reason instead of the spinner. */
    var stale = !cachedEnt || (Date.now() - (cachedEnt.at || 0) > 15000);
    var inFlight = S.airFetch && S.airFetch.alt === alt;
    if (stale && !inFlight) {
    S.airFetch = { alt: alt };
    api('/api/drones/airspace?alt=' + encodeURIComponent(alt), null, 8000).then(function (r) {
      S.airFetch = null;
      if (S.tab !== 'ops') return;
      var el = $('dc-verdict'); if (!el) return;
      var v = r.verdict || {};
      var html;
      if (r.error || !v.word) { html = '<div class="dc-honest">Verdict unavailable — ' + esc(r.error || 'no verdict') + '. No aircraft is connected, so there is no basis aircraft to read a verdict against.</div>' +
        chk('Fence readbacks — no aircraft', false, true) + chk('120 m ceiling — standing limit', true, false) + chk('Local airspace dataset — not loaded in this build', false, true); }
      else {
      var col = v.answer === 'YES' ? 'var(--aurora)' : (v.answer === 'NO' ? '#ff7b7b' : 'var(--amber)');
      html = '<div style="border:1px solid ' + col + ';border-radius:12px;padding:13px 14px;background:rgba(232,240,242,.03)">' +
        '<div style="font-family:var(--mono);font-size:10px;letter-spacing:.2em;color:var(--faint)">VERDICT — BASIS AIRCRAFT ' + esc(r.basis || '—') + '</div>' +
        '<div style="font-size:17px;font-weight:800;letter-spacing:.04em;color:' + col + ';margin-top:3px">' + esc(v.word) + '</div></div>' +
        (v.conditions || []).map(function (c, i) {
          var last = i === v.conditions.length - 1;
          return '<div class="dc-fld"><span class="fl">' + (last ? 'STANDING LINE' : 'CONDITION') + '</span><span class="fv">' + esc(c) + '</span></div>';
        }).join('') +
        '<div class="dc-honest blue">Named gap: no sourced local airspace dataset (controlled-airspace volumes) is loaded in this build, so no airspace geometry is drawn. The verdict covers only what it lists — fence readbacks and the 120 m ceiling.</div>';
      }
      S.airVerdict = { alt: alt, html: html, at: Date.now() };
      el.innerHTML = html;
    }).catch(function (e) {
      /* FIX-3: a rejected/timed-out verdict fetch paints an honest,
         specific failure (cached like a verdict, retried after 15 s)
         instead of leaving the eternal spinner. */
      S.airFetch = null;
      var reason = (e && e.name === 'AbortError') ? 'the airspace check timed out after 8 s' : ('the airspace check failed (' + ((e && e.message) || e || 'network error') + ')');
      var html = '<div class="dc-honest">Verdict unavailable — ' + esc(reason) + '. The server did not return a verdict for ceiling ' + esc(alt) + ' m; this tile retries on a later refresh rather than guessing.</div>' +
        chk('Fence readbacks — not read (check failed)', false, true) + chk('120 m ceiling — standing limit', true, false) + chk('Local airspace dataset — not loaded in this build', false, true);
      S.airVerdict = { alt: alt, html: html, at: Date.now(), fail: true };
      if (S.tab !== 'ops') return;
      var el = $('dc-verdict'); if (el) el.innerHTML = html;
    });
    }
    var fleet = S.fleet || [];
    R.innerHTML = '<div class="dc-p-head">VOLUMES IN FORCE — READ BACK</div>' +
      (fleet.map(function (x) {
        var w = failWords(x);
        return '<div class="dc-fld"><span class="fl">' + esc(x.id) + '</span><span class="fv">' + w.fence +
          ' <span class="dim">· ceiling 120 m</span></span><span class="fs">' + (x.connected ? 'READ BACK' : 'OFFLINE') + '</span></div>';
      }).join('') || '<p style="color:var(--dim);font-size:12px">No aircraft.</p>') +
      '<div class="dc-micro" style="margin:12px 0 4px">AUTHORISATION LOG</div>' +
      '<div style="font-size:12px;color:var(--dim);line-height:1.6">No authorisation requests exist yet — simulator aircraft need none. When a real operation needs one, the console hands off to the official channel and records the outcome here. It never grants.</div>';
  }

  /* ---------- PAYLOAD (DD5-B+C, un-swapped restore RD 2027-01-01) ----------
     Pick layout: LEFT = live feed + capture filmstrip; RIGHT =
     assembling orthomosaic with TRUE COLOUR / VEGETATION INDEX toggle
     + stitch progress + output row. DD5-C folds in on the right rail
     under the mosaic: thermal second feed + gimbal/camera controls.
     The mosaic still fills ONLY from the aircraft's real flown track;
     the toggle restyles the same real cells, it invents no coverage. */
  function filmstripHtml(a) {
    var track = a.track || [];
    if (!track.length) {
      return '<div class="dc-filmstrip"><span class="dc-film-empty">FILMSTRIP — NO FRAMES CAPTURED (no flown track)</span></div>';
    }
    var cells = '';
    var step = Math.max(1, Math.floor(track.length / 12));
    for (var i = 0; i < track.length && i / step < 12; i += step) {
      var p = track[i];
      cells += '<span class="dc-film-cell" title="' + (p.lat != null ? p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) : '') + '">F' + (Math.floor(i / step) + 1) + '</span>';
    }
    return '<div class="dc-micro" style="margin:10px 0 4px">FILMSTRIP — CAPTURED ALONG THE FLOWN TRACK</div><div class="dc-filmstrip">' + cells + '</div>';
  }
  function renderPayload(L, R) {
    var a = sel();
    var view = S.payloadView || 'colour';
    if (!a) { var g0 = ''; for (var gi = 0; gi < 140; gi++) g0 += '<i></i>';
      L.innerHTML = '<div class="dc-p-head">PAYLOAD — FEED</div>' +
      '<div class="dc-honest">NO AIRCRAFT CONNECTED — the feed and filmstrip fill only from an aircraft that has actually flown. Connect or register an aircraft to start.</div>' +
      '<div class="dc-filmstrip"><span class="dc-film-empty">FILMSTRIP — NO FRAMES CAPTURED</span></div>';
      R.innerHTML = '<div class="dc-p-head">PAYLOAD — ORTHOMOSAIC · ASSEMBLING</div>' +
      '<div class="dc-statgrid"><div class="dc-sg"><div class="sv">0.00<small> ha</small></div><div class="sl">COVERED — FLOWN ONLY</div></div><div class="dc-sg"><div class="sv">0</div><div class="sl">TRACK POINTS</div></div><div class="dc-sg"><div class="sv">0</div><div class="sl">CELLS · 25 M</div></div></div>' +
      '<div class="dc-mosaic" style="grid-template-columns:repeat(14,1fr);margin-top:10px">' + g0 + '</div>' +
      '<div class="dc-fld"><span class="fl">MAIN FEED</span><span class="fv">NONE</span><span class="fs">NO AIRCRAFT</span></div><div class="dc-fld"><span class="fl">THERMAL</span><span class="fv">NONE</span><span class="fs">NO AIRCRAFT</span></div>'; return; }
    var cov = a.coverage || { cells: [], covered: 0, cellM: 25 };
    var cellM = cov.cellM || 25, cols = 14, rows = 10, grid = '';
    var covered = {};
    cov.cells.forEach(function (c) {
      var gx = c.cx + Math.floor(cols / 2), gy = Math.floor(rows / 2) - c.cy;
      if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) covered[gy * cols + gx] = 1;
    });
    var coveredInGrid = Object.keys(covered).length;
    for (var i = 0; i < cols * rows; i++) grid += '<i class="' + (covered[i] ? ('cov' + (view === 'veg' ? ' veg' : '')) : '') + '"></i>';
    var areaHa = cov.covered * cellM * cellM / 10000;
    var pct = Math.round(100 * coveredInGrid / (cols * rows));
    var feed = (a.feeds && a.feeds[0]) || { id: 'main', state: 'none', note: '' };
    L.innerHTML = '<div class="dc-p-head">PAYLOAD — FEED <span class="sub">' + esc(a.id) + ' · SIM</span></div>' +
      '<div style="margin-top:10px">' + feedHtml(feed, true) + '</div>' + filmstripHtml(a) +
      '<div class="dc-honest blue">The feed stage is the SIM source in hero form. The filmstrip fills only along ground this aircraft has actually flown — unflown ground captures nothing.</div>';
    var models = (S.manifest && S.manifest.models) || [];
    R.innerHTML = '<div class="dc-p-head">PAYLOAD — ORTHOMOSAIC · ASSEMBLING</div>' +
      '<div class="dc-viewtoggle" role="group" aria-label="Mosaic view">' +
      '<button data-view="colour" class="' + (view === 'colour' ? 'on' : '') + '">TRUE COLOUR</button>' +
      '<button data-view="veg" class="' + (view === 'veg' ? 'on' : '') + '">VEGETATION INDEX</button></div>' +
      '<div class="dc-statgrid"><div class="dc-sg"><div class="sv">' + areaHa.toFixed(2) + '<small> ha</small></div><div class="sl">COVERED — FLOWN ONLY</div></div>' +
      '<div class="dc-sg"><div class="sv">' + (a.trackPoints || (a.track || []).length || 0) + '</div><div class="sl">TRACK POINTS</div></div>' +
      '<div class="dc-sg"><div class="sv">' + cov.covered + '</div><div class="sl">CELLS · ' + cellM + ' M</div></div></div>' +
      '<div class="dc-mosaic" style="grid-template-columns:repeat(' + cols + ',1fr);margin-top:10px">' + grid + '</div>' +
      '<div class="dc-progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="dc-fld"><span class="fl">STITCH</span><span class="fv">' + pct + '% of the displayed grid window covered</span><span class="fs">' + (view === 'veg' ? 'VEGETATION INDEX' : 'TRUE COLOUR') + '</span></div>' +
      '<div class="dc-fld"><span class="fl">OUTPUT</span><span class="fv">' + areaHa.toFixed(2) + ' ha orthomosaic · ' + cov.covered + ' cells</span><span class="fs">FLOWN ONLY</span></div>' +
      '<div class="dc-honest blue">The mosaic fills only where this aircraft has actually flown (its real track, ' + cellM + ' m cells). Planned-but-unflown ground stays empty — coverage is never painted ahead of flight. The view toggle restyles the same real cells; it adds no coverage.</div>' +
      '<div class="dc-micro" style="margin:12px 0 5px">THERMAL — SECOND FEED (DD5-C)</div>' +
      '<div class="dc-feed"><div class="dc-feed-nofeed"><div class="t">NO THERMAL SOURCE</div><div class="s">No thermal feed exists for simulator aircraft in this build. The slot is real; the feed is not invented.</div></div>' +
      '<canvas class="dc-feed-overlay" width="16" height="9"></canvas><span class="dc-feed-chip">SIM FEED</span></div>' +
      '<div class="dc-micro" style="margin:12px 0 4px">GIMBAL / CAMERA CONTROLS (DD5-C)</div>' +
      '<div style="font-size:12px;color:var(--dim);line-height:1.6">No gimbal source in this build — controls stay absent rather than decorative. When a gimbal reports over MAVLink, its controls mount here and ride this rail.</div>' +
      '<div class="dc-micro" style="margin:12px 0 4px">FLAG QUEUE — DETECTION (LYNX SEAM)</div>' +
      '<div class="dc-honest">NO FLAGS — detection is NOT INSTALLED in this build (simulator only). Model manifest: ' +
      (models.length ? models.length + ' model(s) listed' : 'no model listed') +
      '. When the video phase installs a model, detections land here as flags for a human — detection never moves the aircraft.</div>' +
      '<div class="dc-micro" style="margin:12px 0 4px">FRAME CLOCK — SHARED WITH TELEMETRY</div>' +
      '<div class="dc-fld"><span class="fl">LAST STAMP</span><span class="fv">' +
      (a.frameClock && a.frameClock.state_time ? new Date(a.frameClock.state_time).toLocaleTimeString() + ' <span class="dim">fleet clock · pos ' +
        (a.frameClock.position ? a.frameClock.position.lat.toFixed(5) + ', ' + a.frameClock.position.lon.toFixed(5) : '—') + ' · AGL ' +
        (a.frameClock.altRel != null ? a.frameClock.altRel.toFixed(1) + ' m' : '—') + ' · gimbal —</span>' : 'no telemetry stamp yet') +
      '</span><span class="fs">JOIN KEY</span></div>';
    Array.prototype.forEach.call(R.querySelectorAll('[data-view]'), function (b) {
      b.addEventListener('click', function () { S.payloadView = b.dataset.view; render(); });
    });
    var stage = L.querySelector('.dc-feed');
    if (stage) { S.feedView = new FeedView(stage, feed, a); S.feedView.syncOverlay(); }
  }

  /* ---------- OPS — the combined surface (D-5/D-6/D-7/D-8) ----------
     MISSIONS + AIRSPACE + PAYLOAD on ONE surface, tiles style: the
     left column carries the PLAN tile and the PAYLOAD FEED tile
     (DD5-B: feed left), the right column carries EXECUTION, the
     AIRSPACE tile and the ORTHOMOSAIC tile with its DD5-C rail
     (DD5 un-swapped: mosaic/thermal/gimbal stay on the right).
     Every control from the three old tabs renders here — the three
     renderers are unchanged inside; only their targets moved from
     full panels to tiles. Nothing was removed. */
  function captureForm() {
    var g = function (id) { var e = $(id); return e ? e.value : null; };
    var sz = g('dc-p-size'), al = g('dc-p-alt'), mr = g('dc-p-mapref'), ce = g('dc-a-alt');
    if (sz != null && sz !== '') S.formSize = sz;
    if (al != null && al !== '') S.formAlt = al;
    if (mr != null) S.formMapref = mr;
    if (ce != null && ce !== '') S.planAlt = parseFloat(ce) || S.planAlt;
  }
  function renderOps() {
    var L = $('dc-left'), R = $('dc-right');
    L.innerHTML =
      '<div class="dc-tile" id="dc-tile-mission"></div>' +
      '<div class="dc-tile" id="dc-tile-feed"></div>';
    R.innerHTML =
      '<div class="dc-tile" id="dc-tile-exec"></div>' +
      '<div class="dc-tile" id="dc-tile-air"></div>' +
      '<div class="dc-tile" id="dc-tile-mosaic"></div>';
    $('dc-tile-air').innerHTML = '<div id="dc-air-verdict"></div><div id="dc-air-volumes"></div>';
    renderMissions($('dc-tile-mission'), $('dc-tile-exec'));
    renderAirspace($('dc-air-verdict'), $('dc-air-volumes'));
    renderPayload($('dc-tile-feed'), $('dc-tile-mosaic'));
  }

  /* ---------- render / refresh ---------- */
  function render() {
    if (!S.open) return;
    captureForm();
    renderStrip(); renderFailstrip();
    if (S.tab === 'fleet') renderFleet();
    else renderOps();
    syncMap();
  }
  function refresh(rerender) {
    return Promise.all([api('/api/drones/fleet'), api('/api/drones/status'), api('/api/drones/log')]).then(function (rs) {
      if (rs[0] && rs[0].aircraft) {
        S.fleet = rs[0].aircraft;
        if (!S.sel && S.fleet.length) S.sel = S.fleet[0].id;
        S.fleet.forEach(function (a) { S.control[a.id] = !!(a.control && a.control.granted); });
      }
      if (rs[1] && !rs[1].error) S.status = rs[1];
      if (rs[2] && rs[2].events) S.log = rs[2].events;
      if (rerender) render();
    }).catch(function () {});
  }
  function open() {
    build();
    $('drone-console').hidden = false; S.open = true;
    document.body.classList.add('dc-open');
    S.framed = false;
    ensureBoardLayers();
    if (!S.manifest) fetch('/assets/drone-model-manifest.json').then(function (r) { return r.json(); })
      .then(function (m) { S.manifest = m; }).catch(function () { S.manifest = { models: [] }; });
    refresh(true);
    S.timers.push(setInterval(function () { refresh(true); }, 1500));
    S.timers.push(setInterval(function () { refresh(false); }, 15000));
  }
  function close() {
    $('drone-console').hidden = true; S.open = false;
    document.body.classList.remove('dc-open');
    S.timers.forEach(clearInterval); S.timers = [];
    teardownBoard();
  }
  window.DroneConsole = { open: open, close: close };
  function wireBtn() {
    var b = $('btn-drones');
    if (b && !b.dataset.dcWired) { b.dataset.dcWired = '1'; b.addEventListener('click', open); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireBtn);
  else wireBtn();
  // The board re-renders its header on some paths, which would orphan
  // a directly-wired listener — delegate from the document as well.
  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'btn-drones' && !S.open) open();
  });
})();
