// UNDER THE HOOD — the layered C→A→B surface (2026-12-30, the operator's decision:
// the layered form over Hood B outright).
//
//   Layer C — ALWAYS-ON, IN THE PANELS (this file, on board.html):
//     · a PARTIAL strip under the header naming what is degraded and what it
//       does to the board, with a WHICH SOURCE? door to the page;
//     · a freshness badge on every layer row whose source provenance is
//       certain (LIVE / age / STALE / DOWN / NEEDS KEY, in the row itself);
//     · a source-state box inside the single-source panels (radio / TV lists)
//       when their source is delayed or down — last-known count, age, and
//       SHOW LAST KNOWN / HIDE in place;
//     · a quiet SOURCES & HEALTH door at the foot of the layers panel.
//   Layer A — THE PAGE (hood.html): plain-language health. One verdict line,
//     sources grouped LIVE NOW / DELAYED / DOWN / NOT FETCHED / TURNED OFF /
//     NOT CHECKED YET, and a plain sentence on what each problem does.
//   Layer B — OPERATOR VIEW (same page, toggle): every adapter a row —
//     status, last success, records, the raw note in red mono — a UTC sweep
//     line, EXPORT LOG, and per-source RETRY via /api/control/refresh.
//
// Data: GET /api/health (+ GET /api/ingestion, best-effort, for mechanism
// text). Latency is NOT measured per source in this system, so the operator
// table's latency column stays "—" rather than inventing numbers. Nothing
// here is estimated: a source is live, delayed, down, gated, off, or not
// yet checked — and it says which.
(function () {
  'use strict';

  /* ---------------- shared: data, classification, wording ---------------- */
  var DESC = {
    acled: ['conflict events, worldwide', 'conflict events'],
    adsb_civ: ['civil aircraft positions, Central Florida', 'civil aircraft positions'],
    adsb_mil: ['military aircraft positions', 'military aircraft positions'],
    airplanes_live: ['aircraft positions, merged feeds', 'aircraft positions'],
    airspace: ['airspace closures and FAA restrictions', 'airspace restrictions'],
    ais: ['ship positions, worldwide', 'ship positions'],
    ais_digitraffic: ['ship positions, Baltic', 'Baltic ship positions'],
    analysis: ['analysis pieces from research institutes', 'analysis pieces'],
    cables: ['submarine cable routes and landings', 'cable routes'],
    cameras: ['public road and civic cameras', 'camera listings'],
    cisa_kev: ['known exploited vulnerabilities', 'vulnerability entries'],
    eia: ['US energy data', 'energy figures'],
    emsc: ['earthquakes (EMSC)', 'earthquake reports'],
    eonet: ['natural events (NASA)', 'natural-event reports'],
    firms: ['fire detections from satellite', 'fire detections'],
    gdacs: ['disaster alerts, worldwide', 'disaster alerts'],
    gdelt: ['news events, worldwide', 'event reports'],
    gdelt_doc: ['news headlines', 'headlines'],
    gvp_weekly: ['volcano reports', 'volcano reports'],
    humanitarian: ['refugee camps and displacement figures', 'camp listings and displacement figures'],
    infra: ['airports, ports and infrastructure', 'infrastructure listings'],
    internet: ['internet health by country', 'country internet-health states'],
    ioda: ['internet outages', 'outage signals'],
    jtwc: ['tropical cyclones, Pacific and Indian oceans', 'cyclone reports'],
    landmarks: ['landmarks and places of note', 'landmark listings'],
    launch_library: ['rocket launches', 'launch listings'],
    nhc: ['tropical storms, Atlantic and East Pacific', 'storm reports'],
    nws: ['weather warnings and alerts, US', 'weather warnings'],
    ofac: ['US sanctions lists', 'sanctions listings'],
    opensky: ['aircraft positions, worldwide', 'aircraft positions'],
    polymarket: ['prediction-market prices', 'market signals'],
    radio: ['live radio stations, worldwide', 'radio station listings'],
    rail: ['rail and metro stations', 'station listings'],
    reliefweb: ['disaster and relief reports', 'relief reports'],
    sites: ['historic, military and scientific sites', 'site listings'],
    space: ['satellites, ground stations, spaceports', 'orbital listings'],
    swpc: ['space weather', 'space-weather reports'],
    trains: ['live train positions', 'train positions'],
    transit: ['transit stops and stations', 'transit stop listings'],
    tv: ['live TV channels, worldwide', 'TV channel listings'],
    universities: ['universities and colleges', 'university listings'],
    urlhaus: ['malicious URLs (threat feed)', 'threat entries'],
    usgs: ['earthquakes, worldwide', 'earthquake reports'],
    usni_fleet: ['reported naval positions', 'reported naval positions'],
    wanted: ['most-wanted lists', 'most-wanted listings'],
    watched: ['official preparedness pages', 'preparedness-page changes'],
    wfigs: ['wildfire perimeters, US', 'wildfire perimeters'],
    who_don: ['disease outbreak news', 'outbreak reports'],
    wires: ['news wires', 'news stories'],
    wxpoly: ['severe-weather warning areas', 'warning areas'],
    yahoo_stress: ['market stress indicators', 'market stress figures']
  };
  function plainOf(id) { return (DESC[id] || [null, null])[0]; }
  function feedsOf(id) { return (DESC[id] || [null, 'its data'])[1]; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tsOf(v) { if (v == null) return null; if (typeof v === 'number') return v; var t = Date.parse(v); return isNaN(t) ? null : t; }
  function fmtAge(ms) {
    if (ms == null || ms < 0) return '—';
    var s = Math.round(ms / 1000);
    if (s < 60) return s + ' S';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' MIN';
    var h = Math.round(m / 60);
    if (h < 48) return h + ' H';
    return Math.round(h / 24) + ' D';
  }
  function fmtClockUTC(ts) {
    if (!ts) return '—';
    var d = new Date(ts), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' UTC';
  }
  function fmtNum(n) { return n == null ? '—' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function cadence(ms) {
    if (!ms) return 'POLL';
    if (ms < 90e3) return Math.round(ms / 1e3) + ' S POLL';
    if (ms < 90 * 60e3) return Math.round(ms / 60e3) + ' MIN POLL';
    if (ms < 36e5 * 20) return (Math.round(ms / 36e5 * 10) / 10) + ' H POLL';
    if (ms < 6048e5) return 'DAILY';
    return 'WEEKLY';
  }
  // State model — one honest word per source:
  // live / delayed / down / gated (needs setup) / off (disabled) / waiting.
  function classify(s, now) {
    var lastOk = tsOf(s.lastOk), age = lastOk ? now - lastOk : null;
    if (s.status === 'disabled') return { state: 'off', age: age };
    if (s.status === 'gated') return { state: 'gated', age: age };
    if (s.status === 'error') return { state: 'down', age: age };
    if (s.status === 'stale') return { state: 'delayed', age: age };
    if (s.status === 'ok') {
      if (age != null && s.intervalMs && age > 2 * s.intervalMs) return { state: 'delayed', age: age };
      return { state: 'live', age: age };
    }
    return { state: 'waiting', age: age };
  }
  var STATE_WORD = { live: 'LIVE', delayed: 'DELAYED', down: 'DOWN', gated: 'NOT FETCHED', off: 'TURNED OFF', waiting: 'NOT CHECKED' };
  var STATE_CHIP = { live: 'ok', delayed: 'late', down: 'down', gated: 'gate', off: 'off', waiting: 'wait' };
  function summarize(sources, now) {
    var by = { live: [], delayed: [], down: [], gated: [], off: [], waiting: [] };
    (sources || []).forEach(function (s) { var c = classify(s, now); c.src = s; by[c.state].push(c); });
    return by;
  }
  function effectSentence(c) {
    var s = c.src, feeds = feedsOf(s.id);
    if (c.state === 'delayed') return cap(feeds) + ' still show, with their age stamped on them wherever they appear. Nothing from this source pretends to be live.';
    if (c.state === 'down') {
      if (c.age != null) return cap(feeds) + ' are paused at their last known values from ' + fmtAge(c.age).toLowerCase() + ' ago and labeled as such. They are not guessed and not hidden.';
      return cap(feeds) + ' have not reported yet, so nothing from this source is on the board. The gap is labeled, never filled in.';
    }
    if (c.state === 'gated') return s.note ? String(s.note) : 'This source needs setup before it can be fetched. Until then the board does without it and says so.';
    if (c.state === 'off') return 'Turned off in settings. It is not fetched, and the board does not use it.';
    if (c.state === 'waiting') return 'Not checked yet — the first sweep has not reached this source since the system started.';
    return '';
  }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  var healthCache = null, ingestionCache = null, lastFetchAt = 0;
  function fetchHealth() {
    var h = fetch('/api/health').then(function (r) { return r.json(); });
    var i = fetch('/api/ingestion').then(function (r) { return r.json(); }).catch(function () { return null; });
    return Promise.all([h, i]).then(function (res) {
      healthCache = res[0]; ingestionCache = res[1]; lastFetchAt = Date.now();
      return healthCache;
    });
  }
  function mechOf(id) {
    if (!ingestionCache || !ingestionCache.sources) return null;
    for (var k = 0; k < ingestionCache.sources.length; k++) if (ingestionCache.sources[k].id === id) return ingestionCache.sources[k];
    return null;
  }

  /* ---------------- Layer C — the board ---------------- */
  var LAYER_SOURCES = {
    aircraft: ['adsb_civ', 'airplanes_live', 'opensky'],
    milair: ['adsb_mil', 'airplanes_live'],
    vessels: ['ais', 'ais_digitraffic'], vessels_naval: ['ais', 'ais_digitraffic'],
    vessels_cargo: ['ais', 'ais_digitraffic'], vessels_tanker: ['ais', 'ais_digitraffic'],
    vessels_passenger: ['ais', 'ais_digitraffic'], vessels_fishing: ['ais', 'ais_digitraffic'],
    vessels_pleasure: ['ais', 'ais_digitraffic'], vessels_other: ['ais', 'ais_digitraffic'],
    reported: ['usni_fleet'], livetrains: ['trains'], transit: ['transit'], cameras: ['cameras'],
    fireperims: ['wfigs'], fires: ['wfigs', 'firms'], alerts: ['nws'],
    wxpoly: ['wxpoly'], wxoutlook: ['wxpoly'], seismic: ['usgs', 'emsc'],
    cables: ['cables'], cableroutes: ['cables'], universities: ['universities']
  };
  function layerSourceIds(key) {
    if (LAYER_SOURCES[key]) return LAYER_SOURCES[key];
    if (key.indexOf('lm_') === 0) return ['landmarks'];
    if (key.indexOf('arch_') === 0) return ['sites'];
    if (['ancient', 'military', 'milclosed', 'science', 'bunkers', 'bunkersgone', 'doomsday', 'wrecks', 'unesco'].indexOf(key) >= 0) return ['sites'];
    return null;
  }
  var RANK = { down: 5, delayed: 4, gated: 3, off: 2, waiting: 1, live: 0 };
  function badgeFor(ids, now) {
    if (!healthCache) return null;
    var worst = null;
    ids.forEach(function (id) {
      var s = null;
      (healthCache.sources || []).forEach(function (x) { if (x.id === id) s = x; });
      if (!s) return;
      var c = classify(s, now);
      if (!worst || RANK[c.state] > RANK[worst.state]) worst = c;
    });
    if (!worst) return null;
    if (worst.state === 'live') return { cls: 'ok', text: worst.age != null && worst.age >= 120e3 ? fmtAge(worst.age) : 'LIVE' };
    if (worst.state === 'delayed') return { cls: 'late', text: 'STALE' + (worst.age != null ? ' ' + fmtAge(worst.age) : '') };
    if (worst.state === 'down') return { cls: 'down', text: 'DOWN' + (worst.age != null ? ' ' + fmtAge(worst.age) : '') };
    if (worst.state === 'gated') return { cls: 'gate', text: 'NEEDS KEY' };
    if (worst.state === 'off') return { cls: 'off', text: 'OFF' };
    return { cls: 'wait', text: 'WAITING' };
  }

  var stripEl = null, stripDismissedSig = null;
  function stripSignature(by) {
    return by.down.map(function (c) { return c.src.id; }).join(',') + '|' +
           by.delayed.map(function (c) { return c.src.id; }).join(',') + '|' +
           by.gated.map(function (c) { return c.src.id; }).join(',');
  }
  function renderStrip() {
    if (!stripEl || !healthCache || !healthCache.lastSweep) { if (stripEl) stripEl.className = ''; return; }
    var now = Date.now(), by = summarize(healthCache.sources, now);
    var total = (healthCache.sources || []).length;
    var problems = by.down.length + by.delayed.length + by.gated.length;
    if (!problems || stripSignature(by) === stripDismissedSig) { stripEl.className = ''; return; }
    var chip, sentence;
    if (by.down.length) {
      chip = '<span class="hood-sev hi">DOWN</span>';
      var first = by.down[0];
      sentence = '<b>' + by.down.length + ' of ' + total + ' sources ' + (by.down.length === 1 ? 'is' : 'are') + ' down</b> <span class="dim">— ' +
        esc(effectSentence(first)) + (by.delayed.length ? ' ' + by.delayed.length + ' more ' + (by.delayed.length === 1 ? 'is' : 'are') + ' delayed.' : '') + '</span>';
    } else if (by.delayed.length) {
      chip = '<span class="hood-sev md">PARTIAL</span>';
      sentence = '<b>' + by.delayed.length + ' of ' + total + ' sources ' + (by.delayed.length === 1 ? 'is' : 'are') + ' delayed</b> <span class="dim">— ' +
        esc(effectSentence(by.delayed[0])) + '</span>';
    } else {
      chip = '<span class="hood-sev md">SETUP</span>';
      sentence = '<b>' + by.gated.length + ' of ' + total + ' sources ' + (by.gated.length === 1 ? 'is' : 'are') + ' not fetched</b> <span class="dim">— ' +
        esc(effectSentence(by.gated[0])) + '</span>';
    }
    /* As-of (fix lane 1, T-5): the banner's counts are the last sweep's —
       the strip now says when that sweep ran, from the health payload's
       own lastSweep, so a snapshot's numbers never read as live. */
    var sweepNote = '';
    var sweepD = new Date(healthCache.lastSweep);
    if (!isNaN(sweepD)) sweepNote = ' <span class="dim">· AS OF ' + esc(sweepD.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).toUpperCase()) + '</span>';
    stripEl.innerHTML = chip + '<span class="hood-strip-text">' + sentence + sweepNote + '</span>' +
      '<a class="hood-door-link" href="/hood.html">WHICH SOURCE? →</a>' +
      '<button type="button" class="hood-x" aria-label="Dismiss until the set of problem sources changes">✕</button>';
    stripEl.className = 'show' + (by.down.length ? ' has-down' : '');
    stripEl.querySelector('.hood-x').onclick = function () { stripDismissedSig = stripSignature(by); stripEl.className = ''; };
    placeStrip();
  }
  function placeStrip() {
    if (!stripEl) return;
    var tb = document.getElementById('topbar');
    var top = tb ? tb.getBoundingClientRect().bottom : 0;
    /* R1 (2027-01-01): the N11-A night-mode pill (#ci-night-top — fixed,
       top:10px, horizontally centered, z-index 1300) floats in the same
       band this strip takes. The strip used to slide UNDER it, so banner
       text ran behind the pill and part of the sentence was unreadable
       (the operator's live-demo screenshot, 2026-12-31). The strip now clears
       whichever hangs lower: the (dissolved/hidden) topbar or the pill.
       The pill stays in the top bar per the N11-A pick; the strip moves. */
    var nt = document.getElementById('ci-night-top');
    if (nt) top = Math.max(top, nt.getBoundingClientRect().bottom);
    stripEl.style.top = Math.round(top + 6) + 'px';
  }

  function applyBadges() {
    if (!healthCache) return;
    var now = Date.now();
    var rows = document.querySelectorAll('.map-layers label.ml-row input[data-key]');
    rows.forEach(function (inp) {
      var ids = layerSourceIds(inp.getAttribute('data-key'));
      var label = inp.closest('label');
      if (!ids || !label) return;
      var b = badgeFor(ids, now);
      var badge = label.querySelector('.hood-fresh');
      if (!b) { if (badge) badge.remove(); return; }
      if (!badge) {
        badge = document.createElement('span');
        var count = label.querySelector('.ml-count');
        if (count) label.insertBefore(badge, count); else label.appendChild(badge);
      }
      badge.className = 'hood-fresh ' + b.cls;
      badge.textContent = b.text;
    });
    applyDoor(now);
  }
  function applyDoor(now) {
    var panel = document.querySelector('.map-layers');
    if (!panel || !healthCache) return;
    var by = summarize(healthCache.sources, now);
    var worst = by.down.length ? 'down' : (by.delayed.length || by.gated.length) ? 'late' : 'ok';
    var txt = by.down.length ? by.down.length + ' DOWN' : by.delayed.length ? by.delayed.length + ' DELAYED' : 'ALL LIVE';
    var door = panel.querySelector('#hood-door');
    if (!door) {
      door = document.createElement('div');
      door.id = 'hood-door'; door.className = 'hood-door';
      panel.appendChild(door);
    }
    door.innerHTML = '<span class="hood-dot ' + worst + '"></span><a href="/hood.html">SOURCES &amp; HEALTH →</a><span class="hood-door-state">' + txt + '</span>';
  }

  var panelState = { radio: { hidden: false }, tv: { hidden: false } };
  function applyPanelBoxes() {
    if (!healthCache) return;
    var now = Date.now();
    [['bc-board-radio', 'radio', 'stations', 'Radio'], ['bc-board-tv', 'tv', 'channels', 'TV']].forEach(function (cfg) {
      var el = document.getElementById(cfg[0]);
      if (!el) return;
      var s = null;
      (healthCache.sources || []).forEach(function (x) { if (x.id === cfg[1]) s = x; });
      var box = el.querySelector('.hood-statebox');
      if (!s) { if (box) box.remove(); return; }
      var c = classify(s, now);
      if (c.state !== 'down' && c.state !== 'delayed') {
        if (box) { box.remove(); setSiblingsHidden(el, null, false); }
        panelState[cfg[1]].hidden = false;
        panelState[cfg[1]].touched = false;
        return;
      }
      var st = panelState[cfg[1]];
      if (!box) {
        box = document.createElement('div');
        box.className = 'hood-statebox';
        el.insertBefore(box, el.firstChild);
      }
      box.className = 'hood-statebox' + (c.state === 'down' ? ' is-down' : '');
      box.innerHTML =
        '<div class="hood-sb-head"><span class="hstat ' + STATE_CHIP[c.state] + '">' + (c.state === 'down' ? 'SOURCE DOWN' : 'SOURCE DELAYED') + '</span></div>' +
        '<div class="hood-sb-text">' + esc(effectSentence({ state: c.state, age: c.age, src: s })) + '</div>' +
        '<div class="hood-sb-kv"><span>Last known ' + cfg[2] + '</span><b>' + fmtNum(s.items) + (c.age != null ? ' · AS OF ' + fmtAge(c.age) + ' AGO' : '') + '</b></div>' +
        '<div class="hood-sb-btns"><button type="button" class="hood-btn" data-act="toggle">' + (st.hidden ? 'SHOW LAST KNOWN' : 'HIDE ' + cfg[3]) + '</button></div>';
      if (c.state === 'down' && !st.touched) st.hidden = true;
      box.querySelector('[data-act="toggle"]').onclick = function () {
        st.hidden = !st.hidden; st.touched = true;
        setSiblingsHidden(el, box, st.hidden);
        this.textContent = st.hidden ? 'SHOW LAST KNOWN' : 'HIDE ' + cfg[3];
      };
      setSiblingsHidden(el, box, st.hidden);
    });
  }
  function setSiblingsHidden(container, except, hidden) {
    Array.prototype.forEach.call(container.children, function (ch) {
      if (ch !== except) ch.style.display = hidden ? 'none' : '';
    });
  }

  function initBoard() {
    stripEl = document.createElement('div');
    stripEl.id = 'hood-strip';
    document.body.appendChild(stripEl);
    var refresh = function () {
      fetchHealth().then(function () { renderStrip(); applyBadges(); applyPanelBoxes(); }).catch(function () { /* health unreachable — strip stays as-is; the page says why */ });
    };
    setTimeout(refresh, 2500);
    setInterval(refresh, 60e3);
    setInterval(function () { renderStrip(); applyBadges(); }, 30e3);
    window.addEventListener('resize', placeStrip);
    var tb = document.getElementById('topbar');
    if (tb && window.ResizeObserver) new ResizeObserver(placeStrip).observe(tb);
    // R1: same treatment for the night pill — re-place when it resizes,
    // and if rail.js has not built it yet, the moment it appears.
    var ntb = document.getElementById('ci-night-top');
    if (ntb && window.ResizeObserver) new ResizeObserver(placeStrip).observe(ntb);
    else if (!ntb && window.MutationObserver) {
      var ntObs = new MutationObserver(function () {
        var el = document.getElementById('ci-night-top');
        if (!el) return;
        ntObs.disconnect();
        if (window.ResizeObserver) new ResizeObserver(placeStrip).observe(el);
        placeStrip();
      });
      ntObs.observe(document.body, { childList: true, subtree: true });
    }
    // board.js re-renders the layers panel wholesale on every snapshot, and
    // broadcast.js re-renders the radio/TV lists — re-apply after renders
    // that touch those containers only (the map mutates constantly and is
    // none of this layer's business).
    var pending = null;
    var obs = new MutationObserver(function (muts) {
      var relevant = false;
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (t && t.closest && (t.closest('.map-layers') || t.closest('#media-col') || t.closest('#density-col'))) { relevant = true; break; }
      }
      if (!relevant || pending) return;
      pending = setTimeout(function () { pending = null; applyBadges(); applyPanelBoxes(); }, 350);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  /* ---------------- Layers A + B — the page ---------------- */
  function ageTextA(c, mech) {
    if (c.state === 'live') {
      if (mech && /stream/i.test(mech.mechanism || '')) return 'STREAMING';
      if (c.age == null) return '—';
      if (c.age < 60e3) return 'JUST NOW';
      return fmtAge(c.age) + ' AGO';
    }
    if (c.state === 'delayed') return 'STALE ' + (c.age != null ? fmtAge(c.age) : '—');
    if (c.state === 'down') return c.age != null ? 'DOWN ' + fmtAge(c.age) : 'NEVER REPORTED';
    if (c.state === 'waiting') return 'NOT CHECKED YET';
    return '—';
  }
  function renderA(by, total) {
    var live = by.live.length, delayed = by.delayed.length, down = by.down.length;
    var gated = by.gated.length, off = by.off.length, waiting = by.waiting.length;
    var dotCls = down ? 'down' : (delayed || gated) ? 'late' : 'ok';
    var verdict, sub;
    if (!down && !delayed && !gated && !off && !waiting) {
      verdict = 'Everything is reporting';
      sub = 'All ' + total + ' sources are live.';
    } else if (down + delayed <= 3 && live >= total - 3) {
      verdict = 'Almost everything is reporting';
      sub = live + ' of ' + total + ' sources are live.';
    } else {
      verdict = 'Several sources need attention';
      sub = live + ' of ' + total + ' sources are live.';
    }
    var bits = [];
    if (delayed) bits.push(delayed + ' delayed');
    if (down) bits.push(down + ' down');
    if (gated) bits.push(gated + ' not fetched');
    if (off) bits.push(off + ' turned off');
    if (waiting) bits.push(waiting + ' not checked yet');
    if (bits.length) sub += ' ' + cap(bits.join(', ')) + ' — each is named below, and the board labels anything it feeds.';
    var h = '<div class="hood-verdict"><span class="hood-vdot ' + dotCls + '"></span><div><div class="hood-vt">' +
      esc(verdict) + '</div><div class="hood-vs">' + esc(sub) + '</div></div></div>';
    function groupA(title, cls, list, showEffects, capN) {
      if (!list.length) return '';
      var out = '<div class="hood-group ' + cls + '">' + title + ' — ' + list.length + (list.length === 1 ? ' source' : ' sources') + '</div>';
      var shown = capN ? list.slice(0, capN) : list;
      shown.forEach(function (c) {
        var mech = mechOf(c.src.id);
        var plain = plainOf(c.src.id);
        out += '<div class="hood-kv"><span class="hood-src-name">' + esc(c.src.name || c.src.id) +
          (plain ? ' <span class="hood-src-sub">· ' + esc(plain) + '</span>' : '') +
          '</span><span class="hood-src-right"><b class="hood-age">' + esc(ageTextA(c, mech)) + '</b>' +
          '<span class="hstat ' + STATE_CHIP[c.state] + '">' + STATE_WORD[c.state] + '</span></span></div>';
        if (showEffects) out += '<div class="hood-effect">' + esc(effectSentence(c)) + '</div>';
      });
      if (capN && list.length > capN) {
        out += '<button type="button" class="hood-more" id="hood-more-live">+ ' + (list.length - capN) + ' MORE, ALL LIVE · SHOW →</button>';
      }
      return out;
    }
    h += groupA('Live now', 'g-live', by.live, false, pageState.liveExpanded ? 0 : 5);
    h += groupA('Delayed', 'g-delayed', by.delayed, true, 0);
    h += groupA('Down', 'g-down', by.down, true, 0);
    h += groupA('Not fetched — needs setup', '', by.gated, true, 0);
    h += groupA('Turned off', '', by.off, true, 0);
    h += groupA('Not checked yet', '', by.waiting, true, 0);
    h += '<div class="hood-foot">EACH SOURCE IS RE-CHECKED ON ITS OWN SCHEDULE — THE OPERATOR VIEW SHOWS EVERY ONE.<br>' +
      'A SOURCE IS LIVE, DELAYED, OR DOWN, AND IT SAYS WHICH. THIS PAGE RE-READS THE SYSTEM EVERY 30 SECONDS.</div>';
    return h;
  }
  function renderB(by, total) {
    var all = [];
    ['down', 'delayed', 'gated', 'off', 'waiting', 'live'].forEach(function (k) { by[k].forEach(function (c) { all.push(c); }); });
    var totalRecords = 0;
    all.forEach(function (c) { totalRecords += c.src.items || 0; });
    var sweepTs = tsOf(healthCache.lastSweep);
    var storeState = healthCache.boot ? healthCache.boot.storeState : null;
    var storeTxt = storeState === 'live' ? 'STORE LIVE' : storeState === 'last-good' ? 'STORE HOLDING LAST-GOOD DATA' : storeState === 'empty' ? 'STORE EMPTY' : '';
    var h = '<div class="hood-sweep">' +
      '<span class="hstat ok">' + by.live.length + ' LIVE</span>' +
      '<span class="hstat late">' + by.delayed.length + ' DELAYED</span>' +
      '<span class="hstat down">' + by.down.length + ' DOWN</span>' +
      (by.gated.length ? '<span class="hstat gate">' + by.gated.length + ' NOT FETCHED</span>' : '') +
      (by.waiting.length ? '<span class="hstat wait">' + by.waiting.length + ' NOT CHECKED</span>' : '') +
      (by.off.length ? '<span class="hstat off">' + by.off.length + ' TURNED OFF</span>' : '') +
      '<span class="hood-sweepline">' + (sweepTs ? 'SWEEP ' + fmtClockUTC(sweepTs) + ' COMPLETED' : 'NO SWEEP RECORDED YET') +
      ' · ' + fmtNum(totalRecords) + ' RECORDS ON LAST FETCH · ' + total + ' SOURCES' + (storeTxt ? ' · ' + storeTxt : '') + '</span></div>';
    h += '<div style="overflow-x:auto"><table class="hood-ops"><tr><th style="width:250px">SOURCE / ADAPTER</th><th style="width:110px">STATUS</th><th>LAST SUCCESS</th><th>LATENCY</th><th>RECORDS</th><th>DETAIL</th><th></th></tr>';
    all.forEach(function (c) {
      var s = c.src, mech = mechOf(s.id);
      var sub = s.id + ' · ' + cadence(mech ? mech.intervalMs : s.intervalMs) + (mech && mech.intervalSource === 'config' ? ' (CONFIG)' : '');
      var last = c.state === 'live' && mech && /stream/i.test(mech.mechanism || '') ? 'STREAMING'
        : c.age != null ? fmtAge(c.age) + ' AGO' : '—';
      var detail = s.note ? esc(s.note) : '—';
      var isErr = c.state === 'down' || c.state === 'delayed' || c.state === 'gated';
      h += '<tr class="' + (c.state === 'down' ? 'downrow' : '') + '">' +
        '<td><div class="hood-ad-name">' + esc(s.name || s.id) + '</div><div class="hood-ad-sub">' + esc(sub) + '</div></td>' +
        '<td><span class="hstat ' + STATE_CHIP[c.state] + '">' + STATE_WORD[c.state] + '</span></td>' +
        '<td class="m">' + last + '</td><td class="m">—</td>' +
        '<td class="m">' + fmtNum(s.items) + '</td>' +
        '<td class="hood-detail' + (isErr && s.note ? ' err' : '') + '">' + detail + '</td>' +
        '<td>' + (c.state === 'down' || c.state === 'delayed' ? '<button type="button" class="hood-btn" data-retry="' + esc(s.id) + '">RETRY</button>' : '') + '</td></tr>';
    });
    h += '</table></div>';
    h += '<div class="hood-ops-foot"><span class="hood-ops-note">' + total + ' OF ' + total + ' SHOWN · AUTO-REFRESH 30 S · LATENCY IS NOT MEASURED PER SOURCE — THE COLUMN STAYS EMPTY RATHER THAN GUESSED</span>' +
      '<span class="hood-btns"><button type="button" class="hood-btn" id="hood-export">EXPORT LOG</button>' +
      (by.down.length ? '<button type="button" class="hood-btn" id="hood-retry-down">RETRY DOWN SOURCES</button>' : '') + '</span></div>';
    return h;
  }
  function retrySources(ids, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'RETRYING…'; }
    return fetch('/api/control/refresh', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources: ids, reason: 'hood operator retry' })
    }).then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function () { return new Promise(function (res) { setTimeout(res, 1200); }); })
      .then(function () { return refreshPage(); })
      .catch(function () { return refreshPage(); })
      .then(function () { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'RETRY'; } });
  }
  var pageState = { operator: false, liveExpanded: false };
  function refreshPage() {
    return fetchHealth().then(function () {
      var now = Date.now();
      var by = summarize(healthCache.sources, now);
      var total = (healthCache.sources || []).length;
      var aEl = document.getElementById('hood-a'), bEl = document.getElementById('hood-b');
      if (aEl) {
        aEl.innerHTML = renderA(by, total);
        var more = document.getElementById('hood-more-live');
        if (more) more.onclick = function () { pageState.liveExpanded = true; refreshPage(); };
      }
      if (bEl) {
        bEl.innerHTML = renderB(by, total);
        bEl.querySelectorAll('[data-retry]').forEach(function (btn) {
          btn.onclick = function () { retrySources([btn.getAttribute('data-retry')], btn); };
        });
        var exp = document.getElementById('hood-export');
        if (exp) exp.onclick = exportLog;
        var rd = document.getElementById('hood-retry-down');
        if (rd) rd.onclick = function () { retrySources(by.down.map(function (c) { return c.src.id; }), rd); };
      }
    }).catch(function (e) {
      var aEl = document.getElementById('hood-a');
      if (aEl && !healthCache) aEl.innerHTML = '<div class="hood-fail">The health check did not answer (' + esc(e.message) + '). The system may be restarting — this page keeps retrying every 30 seconds.</div>';
    });
  }
  function exportLog() {
    var payload = { exportedAt: new Date().toISOString(), health: healthCache, ingestion: ingestionCache };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'hood-log-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function initPage() {
    var tile = document.getElementById('hood-tile');
    var toggle = document.getElementById('hood-op-toggle');
    var aEl = document.getElementById('hood-a'), bEl = document.getElementById('hood-b');
    if (toggle) toggle.onclick = function () {
      pageState.operator = !pageState.operator;
      toggle.setAttribute('aria-checked', pageState.operator ? 'true' : 'false');
      if (tile) tile.className = 'hood-tile' + (pageState.operator ? ' wide' : '');
      if (aEl) aEl.hidden = pageState.operator;
      if (bEl) bEl.hidden = !pageState.operator;
    };
    refreshPage();
    setInterval(refreshPage, 30e3);
    var checked = document.getElementById('hood-checked');
    setInterval(function () {
      if (!checked) return;
      if (!lastFetchAt) { checked.textContent = 'CHECKING…'; return; }
      var s = Math.max(0, Math.round((Date.now() - lastFetchAt) / 1000));
      checked.textContent = 'CHECKED ' + (s < 2 ? 'JUST NOW' : s + ' S AGO');
    }, 1000);
  }

  /* ---------------- boot ---------------- */
  if (document.getElementById('hood-a')) initPage();
  else if (document.getElementById('map')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initBoard);
    else initBoard();
  }
})();
