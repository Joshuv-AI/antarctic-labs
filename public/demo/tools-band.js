/* BAND CONDITIONS PANE (2026-12-30) — Tools suite, Signals group.
 * Form = Option C "The Clock" (the operator's pick, Dec 30): every
 * frequency of the selected station as a 24-hour lane coloured by
 * predicted quality, a NOW line at the current UTC time, and the
 * selected lane's plain-language read beneath.
 *
 * The model is src/tools/band-core.js (browser build:
 * tools-band-core.js → window.CIBand) and it runs ON THIS DEVICE —
 * the lanes are a documented terminator + Kp RULE MODEL, labelled
 * in the pane as a model estimate, never a measurement. The only
 * server inputs are the station directory (GET /api/tools/receiver,
 * the Receiver tool's shelf) and, when the integration pass has
 * mounted it, the live Kp (GET /api/tools/band/kp, from the SWPC
 * feed). No Kp → terminator only, and the pane says which it used.
 *
 * MOUNT: tools.js's select() map gains `band: paneBand` where
 * paneBand delegates to window.CIBandPane — see
 * ux-exploration-2026-12-29/wiring-band.md for the exact wiring.
 * This file touches no shared file.
 */
(function () {
  'use strict';

  /* Transmitter sites for the directory's channels. The directory
   * (src/tools/receiver-directory.js) names places but carries no
   * coordinates; these are the stations' documented transmitter
   * locations, keyed by channel id. A channel with no entry here is
   * not offered — real-or-absent. WWV·WWVH has two sites; the path
   * is scored to Fort Collins, the directory's primary listing, and
   * the pane says so. */
  var STATION_SITES = {
    '4xz': { lat: 32.794, lon: 34.990, label: 'Haifa, Israel' },
    wwv: { lat: 40.680, lon: -105.038, label: 'Fort Collins, Colorado', note: 'WWVH (Kauai, Hawaii) is the second site — this path is scored to Fort Collins.' },
    chu: { lat: 45.296, lon: -75.876, label: 'Ottawa, Canada' },
    volmet: { lat: 52.702, lon: -8.924, label: 'Shannon, Ireland' },
  };

  /* Quality ramp — the mock's glacier ramp, aurora only at BEST. */
  var QFILL = ['rgba(232,240,242,.05)', 'rgba(127,206,240,.16)', 'rgba(127,206,240,.36)', 'rgba(127,206,240,.60)', 'rgba(52,224,200,.88)'];
  var QTEXT = ['#54687c', '#9fc6dd', '#c4e4f5', '#eaf6ff', '#052e2b'];
  var LEVELS = ['CLOSED', 'POOR', 'FAIR', 'GOOD', 'BEST'];

  var st = { data: null, channelId: '4xz', freq: null, kp: undefined, from: null, fromSource: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt2(n) { return String(n).padStart(2, '0'); }
  function hhmmUtc(d) { return fmt2(d.getUTCHours()) + ':' + fmt2(d.getUTCMinutes()) + ' UTC'; }
  function bandClass(khz) { return khz <= 3200 ? 'LOW BAND' : khz <= 8000 ? 'NIGHT BAND' : 'DAY BAND'; }

  /* Listener position: the per-user home setting first
   * (window.CIHome — public builds seed NOTHING, so this is the
   * user's own setting or nothing), then the board's current view
   * centre. Never a silent built-in default. */
  function resolveListener() {
    if (window.CIHome && typeof window.CIHome.get === 'function') {
      var h = window.CIHome.get();
      if (h && isFinite(h.lat) && isFinite(h.lon)) {
        return { lat: h.lat, lon: h.lon, label: h.name || 'Home', source: 'YOUR HOME SETTING' };
      }
    }
    if (window.__boardMap && typeof window.__boardMap.getCenter === 'function') {
      try {
        var c = window.__boardMap.getCenter();
        if (c && isFinite(c.lat) && isFinite(c.lng)) {
          return { lat: c.lat, lon: c.lng, label: 'Board view centre', source: 'BOARD VIEW CENTRE' };
        }
      } catch (e) { /* fall through to manual entry */ }
    }
    return null;
  }

  function channel() {
    if (!st.data) return null;
    return st.data.channels.find(function (c) { return c.id === st.channelId; }) || st.data.channels[0];
  }
  function listenable() {
    if (!st.data) return [];
    return st.data.channels.filter(function (c) {
      return c.kind !== 'pointer' && c.freqsKhz && c.freqsKhz.length && STATION_SITES[c.id];
    });
  }

  function paneBand(pane) {
    if (!window.CIBand) {
      pane.innerHTML = '<div class="tools-plainline"><b>Band Conditions engine not loaded.</b><br>' +
        'The on-device model (tools-band-core.js) did not arrive with the page — the board is unaffected, and reloading the page retries.</div>';
      return;
    }
    if (!st.from) {
      var r = resolveListener();
      if (r) { st.from = { lat: r.lat, lon: r.lon, label: r.label }; st.fromSource = r.source; }
    }
    pane.innerHTML =
      '<p class="tools-note">Which of a station\'s frequencies will carry on the path from <b>where you are</b> to <b>where it transmits</b> — ' +
      'and when each one peaks. The read is a <b>rule model</b> built on the day/night terminator (plus the live Kp index when the feed has one): ' +
      'a model estimate, never a measurement.</p>' +
      '<div id="tbnd-body"><p class="tbnd-busy">Loading the station directory…</p></div>';
    var jobs = [];
    if (!st.data) {
      jobs.push(fetch('/api/tools/receiver').then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok) throw new Error('bad payload');
        st.data = j;
      }));
    }
    if (st.kp === undefined) {
      jobs.push(fetch('/api/tools/band/kp').then(function (r) {
        if (!r.ok) throw new Error('no kp endpoint');
        return r.json();
      }).then(function (j) {
        st.kp = (j && j.kp) ? j.kp : null;
      }).catch(function () { st.kp = null; }));
    }
    Promise.all(jobs).then(function () { render(pane); }).catch(function () {
      var b = pane.querySelector('#tbnd-body');
      if (b) b.innerHTML = '<div class="tbnd-err">The station directory did not answer. It is served by this app\'s own server — the board is unaffected, and reopening the tool retries.</div>';
    });
  }

  function render(pane) {
    var body = pane.querySelector('#tbnd-body');
    if (!body || !st.data) return;
    var chans = listenable();
    var ch = channel();
    if (!ch || chans.indexOf(ch) < 0) ch = chans[0];
    if (!ch) {
      body.innerHTML = '<div class="tbnd-err">No station in the directory has a known transmitter site in this build, so there is no path to score.</div>';
      return;
    }
    st.channelId = ch.id;
    if (st.freq == null || ch.freqsKhz.indexOf(st.freq) < 0) st.freq = ch.primaryKhz;
    var site = STATION_SITES[ch.id];

    var opts = chans.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === ch.id ? ' selected' : '') + '>' +
        esc(c.name) + ' · ' + esc(STATION_SITES[c.id].label) + '</option>';
    }).join('');
    var fromLat = st.from ? st.from.lat : '';
    var fromLon = st.from ? st.from.lon : '';

    body.innerHTML =
      '<div class="tbnd-setup">' +
        '<div class="tbnd-field"><label for="tbnd-station">STATION</label>' +
          '<select id="tbnd-station" class="tbnd-select">' + opts + '</select>' +
          '<div class="tbnd-sub">' + esc(ch.sub) + ' · ' + esc(ch.mode.toUpperCase()) + '</div></div>' +
        '<div class="tbnd-field"><label>LISTENER · <span id="tbnd-fromsrc">' + esc(st.fromSource || 'NOT SET') + '</span></label>' +
          '<div class="tbnd-coords">' +
            '<input id="tbnd-lat" class="tbnd-input" inputmode="decimal" placeholder="LAT" value="' + esc(fromLat) + '">' +
            '<input id="tbnd-lon" class="tbnd-input" inputmode="decimal" placeholder="LON" value="' + esc(fromLon) + '">' +
            '<button type="button" class="tools-btn" id="tbnd-go">SCORE THE PATH →</button>' +
          '</div>' +
          '<div class="tbnd-sub" id="tbnd-fromlabel">' + (st.from ? esc(st.from.label || '') : 'Set a home in the board settings, or type coordinates — the path is scored from here.') + '</div></div>' +
      '</div>' +
      (site.note ? '<p class="tbnd-note">' + esc(site.note) + '</p>' : '') +
      '<p class="tbnd-note">Numbers stations are schedule-driven — no fixed frequency to score; see the Receiver tool for their schedules.</p>' +
      '<div id="tbnd-result"></div>';

    body.querySelector('#tbnd-station').addEventListener('change', function (ev) {
      st.channelId = ev.target.value;
      st.freq = null;
      render(pane);
    });
    body.querySelector('#tbnd-go').addEventListener('click', function () {
      var la = parseFloat(body.querySelector('#tbnd-lat').value);
      var lo = parseFloat(body.querySelector('#tbnd-lon').value);
      if (isFinite(la) && isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
        st.from = { lat: la, lon: lo, label: 'Entered coordinates' };
        st.fromSource = 'ENTERED COORDS';
        var s = body.querySelector('#tbnd-fromsrc'); if (s) s.textContent = st.fromSource;
        var l = body.querySelector('#tbnd-fromlabel'); if (l) l.textContent = st.from.label;
      }
      st.kp = undefined; // re-ask the server for the live Kp on a fresh score
      fetch('/api/tools/band/kp').then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
        .then(function (j) { st.kp = (j && j.kp) ? j.kp : null; })
        .catch(function () { st.kp = null; })
        .then(function () { score(pane); });
    });
    score(pane);
  }

  function score(pane) {
    var out = pane.querySelector('#tbnd-result');
    if (!out) return;
    var ch = channel();
    var site = STATION_SITES[ch.id];
    if (!st.from) {
      out.innerHTML = '<div class="tbnd-err">No listener position yet. Set a home in the board settings, pan the board and reopen this tool, or type coordinates above — the path has to start somewhere real, and this tool does not invent one.</div>';
      return;
    }
    if (Math.abs(st.from.lat - site.lat) < 0.01 && Math.abs(st.from.lon - site.lon) < 0.01) {
      out.innerHTML = '<div class="tbnd-err">Listener and station are the same place — there is no path to score.</div>';
      return;
    }
    var now = new Date();
    var a = window.CIBand.assessPath({
      from: { lat: st.from.lat, lon: st.from.lon },
      to: { lat: site.lat, lon: site.lon },
      freqsKhz: ch.freqsKhz, date: now, now: now,
      kp: st.kp ? st.kp.value : null,
    });

    /* ---- path facts + inputs line ---- */
    var darkTxt = a.darknessNow >= 0.95 ? 'PATH FULLY DARK NOW' :
      a.darknessNow >= 0.6 ? 'MOST OF THE PATH IS DARK NOW' :
      a.darknessNow >= 0.35 ? 'PATH ABOUT HALF LIT NOW' :
      a.darknessNow > 0.05 ? 'MOST OF THE PATH IS IN DAYLIGHT NOW' : 'PATH FULLY LIT NOW';
    var kpTxt = a.inputs.kpUsed
      ? 'KP ' + a.inputs.kp + (a.inputs.kp <= 3 ? ' · QUIET' : a.inputs.kp <= 5 ? ' · UNSETTLED' : ' · STORMY') +
        ' (NOAA SWPC VIA THIS APP\'S FEED' + (st.kp && st.kp.time ? ', ' + esc(String(st.kp.time)) : '') + ')'
      : 'KP UNAVAILABLE — TERMINATOR ONLY';
    var sunTxt = '';
    if (window.CISolar && window.CISolar.sunTimes) {
      try {
        var tt = window.CISolar.sunTimes(site.lat, site.lon, now);
        var ft = window.CISolar.sunTimes(st.from.lat, st.from.lon, now);
        var bits = [];
        if (tt.sunrise) bits.push(esc(site.label.split(',')[0].toUpperCase()) + ' SUNRISE ' + hhmmUtc(tt.sunrise));
        if (tt.sunset) bits.push(esc(site.label.split(',')[0].toUpperCase()) + ' SUNSET ' + hhmmUtc(tt.sunset));
        if (ft.sunset) bits.push('YOUR SUNSET ' + hhmmUtc(ft.sunset));
        if (ft.sunrise) bits.push('YOUR SUNRISE ' + hhmmUtc(ft.sunrise));
        if (bits.length) sunTxt = '<div class="tbnd-facts">' + bits.join(' · ') + '</div>';
      } catch (e) { /* sun times are garnish; the lanes are the meal */ }
    }

    /* ---- the clock lanes ---- */
    var nowFrac = (now.getUTCHours() * 60 + now.getUTCMinutes()) / 1440;
    var axis = '<div class="tbnd-axis"><div class="tbnd-lanelab"></div><div class="tbnd-cells tbnd-axis-cells">';
    for (var h = 0; h < 24; h++) axis += '<div class="tbnd-ax">' + (h % 3 === 0 ? fmt2(h) : '') + '</div>';
    axis += '</div><div class="tbnd-nowtag" style="left:calc(132px + (100% - 132px) * ' + nowFrac + ')">NOW ' + hhmmUtc(now) + '</div></div>';

    var lanes = ch.freqsKhz.map(function (f) {
      var cells = '';
      for (var i = 0; i < 24; i++) {
        var lv = a.displayHours[i].levels[f];
        cells += '<div class="tbnd-cell" style="background:' + QFILL[lv] + ';color:' + QTEXT[lv] + '">' +
          (i === now.getUTCHours() ? '<span>' + LEVELS[lv] + '</span>' : '') + '</div>';
      }
      return '<button type="button" class="tbnd-lane' + (f === st.freq ? ' sel' : '') + '" data-freq="' + f + '">' +
        '<span class="tbnd-lanelab"><span class="tbnd-freq">' + f + ' KHZ</span>' +
        '<span class="tbnd-class">' + bandClass(f) + ' · NOW ' + LEVELS[a.displayHours[now.getUTCHours()].levels[f]] + '</span></span>' +
        '<span class="tbnd-cells">' + cells + '</span></button>';
    }).join('');

    /* ---- the read for the selected lane ---- */
    var rd = a.freqs[st.freq];
    var chips = '';
    if (rd.bestWindow) chips += '<span class="tbnd-chip">BEST WINDOW ' + window.CIBand.fmtHour(rd.bestWindow.start) + ' – ' + window.CIBand.fmtHour(rd.bestWindow.end) + '</span>';
    if (rd.fadeWindow) chips += '<span class="tbnd-chip">FADES ' + window.CIBand.fmtHour(rd.fadeWindow.start) + ' – ' + window.CIBand.fmtHour(rd.fadeWindow.end) + '</span>';
    if (rd.reopenHour != null) chips += '<span class="tbnd-chip">REOPENS ' + window.CIBand.fmtHour(rd.reopenHour) + '</span>';

    out.innerHTML =
      '<div class="tbnd-facts"><b>' + esc(st.from.label || 'Listener') + ' → ' + esc(ch.name) + ' · ' + esc(site.label) + '</b> · ' +
        a.distanceKm.toLocaleString('en-US') + ' KM · ' + a.hops + (a.hops === 1 ? ' HOP' : ' HOPS') + ' · ' + darkTxt + '</div>' +
      sunTxt +
      '<div class="tbnd-clock">' + axis +
        '<div class="tbnd-lanes">' + lanes +
          '<div class="tbnd-nowline" style="left:calc(132px + (100% - 132px) * ' + nowFrac + ')"></div>' +
        '</div>' +
      '</div>' +
      '<div class="tbnd-qlegend">' +
        LEVELS.map(function (l, i) { return '<span class="tbnd-qsw" style="background:' + QFILL[i] + '"></span>' + l; }).join(' ') +
        '<span class="tbnd-qnote">Shading = predicted copy quality for this path, this date — a model estimate, not a measurement.</span>' +
      '</div>' +
      '<div class="tbnd-read"><div class="tbnd-read-head">' + st.freq + ' KHZ — THE READ · <span class="tbnd-nowlv">' + rd.nowLevelName + ' NOW</span></div>' +
        '<p>' + esc(rd.summary) + '</p>' +
        (chips ? '<div class="tbnd-chips">' + chips + '</div>' : '') +
      '</div>' +
      '<p class="tbnd-note">INPUTS: TERMINATOR MATH (COMPUTED ON THIS DEVICE) · ' + kpTxt + '. ' +
      'The model is a published-rules estimate (path darkness by band, Kp against high-latitude paths) — not a VOACAP forecast and not a reception report. ' +
      'F10.7 / sunspot numbers are not used: the feed does not carry them.</p>' +
      '<p class="tbnd-note">ENHANCED · OFF — there is no AI tier for this tool; the rule model above is the whole answer, with or without a model connected.</p>';

    out.querySelectorAll('.tbnd-lane').forEach(function (b) {
      b.addEventListener('click', function () {
        st.freq = Number(b.getAttribute('data-freq'));
        score(pane);
      });
    });
  }

  window.CIBandPane = paneBand;
})();
