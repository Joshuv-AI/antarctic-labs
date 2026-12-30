/* GLOBE EXCHANGES LAYER (2026-12-29, finalize package #2 item 2) —
   the world's major stock exchanges as markers on the CI globe. This
   layer lives on CI's own surface (the Terminal never gains a map —
   its half of the feature is the market-clock strip). Data:
   GET /api/exchanges (src/exchanges.js): registry coordinates + status
   computed from regular session hours in each exchange's IANA
   timezone. Open exchanges burn green, lunch breaks amber, closed
   markets stay on the globe dim — a closed market is labeled, never
   removed or made to look dead. Every marker is labeled (21 total —
   label scale is honest at this count). Status refreshes every
   minute; the layer is its own primitive collections, so app.js's
   entities.removeAll() never touches it. */
(function () {
  'use strict';
  var COL = { open: '#34E07A', lunch: '#E8B33C', closed: '#5B7A99' };
  var store = { viewer: null, built: false, points: null, labels: null, records: [], lastFetch: 0, panelObs: false };
  var on = false; /* CALM DEFAULT, like the other globe layers; saved exchLayers.v1 wins */
  try { var v = JSON.parse(localStorage.getItem('exchLayers.v1') || '{}'); if (typeof v.exchanges === 'boolean') on = v.exchanges; } catch (e) {}
  function saveOn() { try { localStorage.setItem('exchLayers.v1', JSON.stringify({ exchanges: on })); } catch (e) {} }
  var esc = window.GlobeKit.esc;

  function fetchStatus() {
    store.lastFetch = Date.now();
    return fetch('/api/exchanges').then(function (r) { return r.json(); }).then(function (j) {
      store.records = (j.exchanges || []).filter(function (x) { return x.lat != null && x.lon != null; });
      store.holidays = j.holidays || null;
      build();
      window.GlobeExchanges.ready = true;
      injectPanelSection(true);
    }).catch(function () { /* last-good stays */ });
  }

  function build() {
    var v = store.viewer, C = window.Cesium;
    if (!v || !C) return;
    if (store.points) { v.scene.primitives.remove(store.points); store.points = null; }
    if (store.labels) { v.scene.primitives.remove(store.labels); store.labels = null; }
    var pts = new C.PointPrimitiveCollection();
    var lbs = new C.LabelCollection();
    store.records.forEach(function (x, i) {
      var col = COL[x.state] || COL.closed;
      var pt = pts.add({
        position: C.Cartesian3.fromDegrees(x.lon, x.lat),
        color: C.Color.fromCssColorString(col),
        pixelSize: x.state === 'open' ? 10 : 8,
        outlineColor: C.Color.fromCssColorString('#050B16'),
        outlineWidth: 1,
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.15, 2.6e7, 0.75),
      });
      pt.id = { exchIdx: i };
      var lb = lbs.add({
        position: C.Cartesian3.fromDegrees(x.lon, x.lat),
        text: x.short + ' ' + x.localTime + ' ' + (x.state === 'open' ? 'OPEN' : x.state === 'lunch' ? 'LUNCH' : 'CLOSED'),
        font: '10px "Space Grotesk", sans-serif',
        fillColor: C.Color.fromCssColorString(x.state === 'open' ? '#B9F4D2' : '#C7D3E2'),
        outlineColor: C.Color.fromCssColorString('#050B16'), outlineWidth: 2,
        style: C.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new C.Cartesian2(0, -13),
        scaleByDistance: new C.NearFarScalar(1.5e6, 1.0, 2.6e7, 0.7),
      });
      lb.id = { exchIdx: i };
    });
    pts.show = on; lbs.show = on;
    store.points = pts; store.labels = lbs;
    v.scene.primitives.add(pts); v.scene.primitives.add(lbs);
    v.scene.requestRender();
  }

  /* ---------- selection card ---------- */
  function daysLabel(days) {
    var names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    if (days.join() === '1,2,3,4,5') return 'Mon–Fri';
    if (days.join() === '0,1,2,3,4') return 'Sun–Thu';
    return days.map(function (d) { return names[d]; }).join(' ');
  }
  function sessionText(x) {
    return x.sessions.map(function (s) {
      var t = daysLabel(s.days) + ' ' + s.open + '–' + s.close;
      if (s.breaks && s.breaks.length) t += ' (lunch ' + s.breaks.map(function (b) { return b.start + '–' + b.end; }).join(', ') + ')';
      return t;
    }).join(' · ');
  }
  function ensureCard() {
    var card = document.getElementById('exch-card');
    if (card) return card;
    card = document.createElement('div');
    card.id = 'exch-card'; card.hidden = true;
    card.innerHTML = '<button id="exch-card-x" aria-label="Close">×</button><div id="exch-card-body"></div>';
    document.body.appendChild(card);
    card.querySelector('#exch-card-x').addEventListener('click', function () { card.hidden = true; });
    return card;
  }
  function select(idx) {
    var x = store.records[idx];
    if (!x) return;
    var card = ensureCard(); card.hidden = false;
    var body = document.getElementById('exch-card-body');
    var nc = '';
    if (x.nextChange) {
      var when = new Date(x.nextChange.at);
      var loc = '—';
      try { loc = new Intl.DateTimeFormat('en-GB', { timeZone: x.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(when); } catch (e) {}
      var verb = { opens: 'Opens', closes: 'Closes', 'lunch-starts': 'Lunch starts', resumes: 'Resumes' }[x.nextChange.kind] || 'Changes';
      nc = verb + ' ' + loc + ' local (' + String(x.nextChange.at).slice(11, 16) + ' UTC)';
    }
    body.innerHTML =
      '<div class="ex-card-k">STOCK EXCHANGE</div>' +
      '<div class="ex-card-t">' + esc(x.name) + '</div>' +
      '<div class="ex-card-r">' + esc(x.city) + ', ' + esc(x.countryName) + ' · ' + esc(x.tz) + '</div>' +
      '<div class="ex-card-r">Local ' + esc(x.localTime) + ' · <span class="st-' + x.state + '">' + (x.state === 'open' ? 'OPEN' : x.state === 'lunch' ? 'LUNCH BREAK' : 'CLOSED') + '</span>' + (x.holiday ? ' · ' + esc(x.holiday) : '') + '</div>' +
      '<div class="ex-card-r">' + esc(sessionText(x)) + ' local</div>' +
      (nc ? '<div class="ex-card-r">' + esc(nc) + '</div>' : '') +
      (x.note ? '<div class="ex-card-r dim">' + esc(x.note) + '</div>' : '') +
      '<div class="ex-card-r dim">Status from published regular hours; holiday lists partial (see layer note). ' + x.lat.toFixed(3) + '°, ' + x.lon.toFixed(3) + '°</div>';
  }

  /* ---------- layers panel section ---------- */
  function panelHtml() {
    var nOpen = store.records.filter(function (x) { return x.state === 'open'; }).length;
    var nLunch = store.records.filter(function (x) { return x.state === 'lunch'; }).length;
    return '<div class="lp-sec">MARKETS</div>' +
      '<div class="lp-note">' + store.records.length + ' major exchanges, status computed from published regular hours in local time (' + nOpen + ' open, ' + nLunch + ' on lunch break now). Holiday lists are partial (encoded ' + (store.holidays ? esc(store.holidays.asOf) : '2026-12-29') + ') — an unlisted holiday is not reflected; a market is only shown closed for an encoded one.</div>' +
      '<label class="lp-row' + (on ? '' : ' off') + '"><input type="checkbox" data-exch-key="exchanges"' + (on ? ' checked' : '') + '><span><span class="ex-dot" style="background:' + COL.open + '"></span>Stock exchanges</span><span class="cnt">' + store.records.length + '</span></label>';
  }
  function injectPanelSection(force) {
    var body = document.getElementById('layers-body');
    if (!body) return;
    var sec = document.getElementById('exch-lp-sec');
    if (sec && !force) return;
    if (!sec) { sec = document.createElement('div'); sec.id = 'exch-lp-sec'; body.appendChild(sec); }
    sec.innerHTML = panelHtml();
  }
  function applyVisibility() {
    if (store.points) store.points.show = on;
    if (store.labels) store.labels.show = on;
    if (store.viewer) store.viewer.scene.requestRender();
  }
  function setOn(v) { on = !!v; saveOn(); applyVisibility(); injectPanelSection(true); }

  function attach(viewer) {
    if (!viewer || !window.Cesium) return;
    if (store.viewer !== viewer) { store.viewer = viewer; store.built = false; store.points = null; store.labels = null; }
    if (!store.built) {
      store.built = true;
      var handler = new window.Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
      handler.setInputAction(function (click) {
        var picked = viewer.scene.pick(click.position);
        if (picked && picked.id && typeof picked.id.exchIdx === 'number') select(picked.id.exchIdx);
      }, window.Cesium.ScreenSpaceEventType.LEFT_CLICK);
      fetchStatus();
      if (window.CIZoom) window.CIZoom.register('exchanges', applyVisibility);
      setInterval(function () { if (Date.now() - store.lastFetch > 60e3) { fetchStatus(); var c = document.getElementById('exch-card'); if (c && !c.hidden) { /* card re-renders on next pick; times in labels refresh via build() */ } } }, 30000);
      var lb = document.getElementById('layers-body');
      if (lb && !store.panelObs) {
        store.panelObs = true;
        new MutationObserver(function () { injectPanelSection(false); }).observe(lb, { childList: true });
        lb.addEventListener('change', function (e) {
          var cb = e.target;
          if (!cb || !cb.dataset || !cb.dataset.exchKey) return;
          setOn(cb.checked);
        });
        injectPanelSection(false);
      }
    }
  }

  window.GlobeExchanges = {
    attach: attach,
    ready: false,
    setOn: setOn,
    isOn: function () { return on; },
    select: select,
    stats: function () { return { total: store.records.length, open: store.records.filter(function (x) { return x.state === 'open'; }).length }; },
    _store: store,
  };
})();
