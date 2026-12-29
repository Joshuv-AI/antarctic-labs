/* CALENDAR VIEW — terminal evolution, Wave 2 (2026-12-28).
   Registered on window.TERM_VIEWS.calendar for the integrator lane to
   wire into the shell's tab strip. Self-contained: renders into the
   element passed to mount(), fetches only through ctx.api().

   DATA CONTRACTS coded against:
   - GET /api/terminal/macro/week -> { events: [MacroEvent], feedAsOf,
     fetchedAt, stale, source: 'forexfactory',
     timezone: { mode, verdict, confidence, candidates } }
     MacroEvent (src/terminal/macro-calendar.js): { id, title, country,
     currency, impact: 'high'|'medium'|'low'|'holiday',
     timeKind: 'exact'|'allday'|'tentative', rawDate, rawTime,
     scheduledDate: 'YYYY-MM-DD', scheduledUtc (ISO | null),
     timezoneConfidence: 'verified'|'configured'|'unverified',
     forecast, previous (raw strings), forecastVal, previousVal,
     previousFirstSeen, actual, actualRaw, actualSource,
     surprise: { abs, score, direction: 'beat'|'miss'|'inline' } | null,
     source, sourceUrl }
     scheduledUtc is NULL for All Day / Tentative events and whenever
     the feed timezone is unverified — this view never invents a time:
     date-anchored events render their raw feed date/time strings, and
     an unverified timezone raises a visible warning banner.
     The alternate flat shape (surpriseScore / verdict on the event) is
     also tolerated by the normalizer below.
   - GET /api/terminal/macro/next -> { event } | MacroEvent | null
     (optional; the week payload is enough to compute the countdown —
     /next is preferred when it answers).
   - Corporate (src/terminal/calendars.js via routes-terminal.js):
     GET /api/terminal/calendar/earnings?date=YYYY-MM-DD
       -> [{ symbol, name, time: 'pre'|'post'|'during'|null,
             epsForecast, marketCap }]
     GET /api/terminal/calendar/dividends?date=YYYY-MM-DD
       -> [{ symbol, name, exDate, amount, payDate }]
     GET /api/terminal/calendar/splits?date=YYYY-MM-DD
       -> [{ symbol, name, ratio, executionDate }]
     GET /api/terminal/calendar/ipos?month=YYYY-MM
       -> [{ symbol, name, expectedDate, priceRange, sharesOffered,
             status }]   (filtered to the selected day client-side)
     Array-or-{rows|data} envelopes are both tolerated.

   HONEST STATES, all rendered, none hidden: loading · unreachable ·
   stale (last-good, labeled) · timezone-unverified (banner + raw feed
   times, countdown disabled) · empty. FF impact ratings are labeled
   "FF impact" everywhere they appear — they are Forex Factory's
   editorial rating, never rebranded as ours; surprise is ours/FRED's
   and is labeled by its actualSource when present. */
'use strict';

(function () {
  window.TERM_VIEWS = window.TERM_VIEWS || {};

  // ------------------------------------------------------------------
  // helpers
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtLocalTime(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtUtcTime(d) {
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + 'Z';
  }
  function dayKeyLocal(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtDayLabel(key, todayKey, tomorrowKey) {
    const d = new Date(key + 'T12:00:00');
    const wd = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()];
    const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
    let rel = '';
    if (key === todayKey) rel = ' · TODAY';
    else if (key === tomorrowKey) rel = ' · TOMORROW';
    return wd + ' ' + mon + ' ' + d.getDate() + rel;
  }
  function fmtNum(v) {
    if (v == null || v === '') return '—';
    if (typeof v === 'number') {
      if (!isFinite(v)) return '—';
      const a = Math.abs(v);
      if (a >= 1e12) return (v / 1e12).toFixed(2) + 'T';
      if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
      if (a >= 1e6) return (v / 1e6).toFixed(1) + 'M';
      if (a >= 1e3) return (v / 1e3).toFixed(1) + 'K';
      return String(v);
    }
    return String(v);
  }
  function fmtCountdown(ms) {
    if (ms == null || !isFinite(ms)) return '—';
    const past = ms < 0;
    let s = Math.floor(Math.abs(ms) / 1000);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    let out = '';
    if (d) out += d + 'd ';
    out += h + 'h ' + pad2(m) + 'm ' + pad2(s) + 's';
    return past ? out + ' AGO' : 'IN ' + out;
  }
  // ctx.api may resolve to parsed JSON or a fetch Response — tolerate both.
  async function apiJson(ctx, path) {
    const r = await ctx.api(path);
    if (r && typeof r.json === 'function') {
      if (r.ok === false) throw new Error('HTTP ' + r.status);
      return r.json();
    }
    return r;
  }
  function asArray(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.rows)) return payload.rows;
    if (payload && Array.isArray(payload.data)) return payload.data;
    if (payload && Array.isArray(payload.events)) return payload.events;
    return null;
  }
  // Terminal routes share one response envelope. A failure is
  // { error: 'upstream unreachable', stale: false } — surface that
  // route-provided reason, not a local shape guess. A stale success is
  // { stale: true, staleAgeMs, ...payload } and must still render its
  // payload; callers read the stale flag from the original payload.
  function envelopeError(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    if (typeof payload.error !== 'string' || !payload.error) return null;
    return payload.stale === true ? null : payload.error;
  }
  function payloadArray(payload) {
    var reason = envelopeError(payload);
    if (reason) throw new Error(reason);
    return asArray(payload);
  }

  // Normalize one macro event from either documented shape.
  function normEvent(ev) {
    if (!ev || typeof ev !== 'object') return null;
    const sur = (ev.surprise && typeof ev.surprise === 'object') ? ev.surprise : null;
    return {
      id: ev.id || (ev.title + '|' + (ev.scheduledDate || ev.rawDate || '')),
      title: ev.title || '(untitled event)',
      currency: (ev.currency || ev.country || '').toUpperCase(),
      impact: String(ev.impact || 'low').toLowerCase(),
      timeKind: ev.timeKind || (ev.scheduledUtc ? 'exact' : 'allday'),
      rawDate: ev.rawDate || ev.scheduledDate || '',
      rawTime: ev.rawTime || '',
      scheduledDate: ev.scheduledDate || null,
      when: ev.scheduledUtc ? new Date(ev.scheduledUtc) : null,
      tzConf: ev.timezoneConfidence || null,
      forecast: ev.forecast != null && ev.forecast !== '' ? String(ev.forecast) : null,
      previous: ev.previous != null && ev.previous !== '' ? String(ev.previous) : null,
      previousFirstSeen: ev.previousFirstSeen != null && ev.previousFirstSeen !== '' ? String(ev.previousFirstSeen) : null,
      actualRaw: ev.actualRaw != null && ev.actualRaw !== ''
        ? String(ev.actualRaw)
        : (ev.actual != null && ev.actual !== '' ? String(ev.actual) : null),
      actualSource: ev.actualSource || null,
      surpriseDir: (sur && sur.direction) || ev.verdict || null,
      surpriseAbs: sur ? sur.abs : null,
      surpriseScore: sur ? sur.score : (ev.surpriseScore != null ? ev.surpriseScore : null),
      sourceUrl: ev.sourceUrl || ev.url || null,
    };
  }

  var IMPACTS = [
    { id: 'high', label: 'HIGH' },
    { id: 'medium', label: 'MED' },
    { id: 'low', label: 'LOW' },
    { id: 'holiday', label: 'HOL' },
  ];
  var CURRENCIES = ['ALL', 'USD', 'EUR', 'GBP', 'JPY'];

  // ------------------------------------------------------------------
  // the view
  // ------------------------------------------------------------------
  window.TERM_VIEWS.calendar = {
    id: 'calendar',
    label: 'CALENDAR',

    mount: function (el, ctx) {
      var state = {
        dead: false,
        timer: null,
        currency: 'ALL',
        events: null,          // normalized events | null (not loaded)
        weekMeta: null,        // { feedAsOf, stale, timezone }
        weekError: null,
        nextEvent: null,       // normalized, for the countdown
        selectedDay: dayKeyLocal(new Date()),
        corp: { day: null, earnings: null, dividends: null, splits: null, ipos: null, errors: {}, stale: {}, staleAgeMs: {} },
        userEvents: null,      // imported user layer | null (not loaded)
        userEventsError: null,
        imp: null,             // import flow state
      };

      el.innerHTML =
        '<div class="cal-view">' +
          '<div class="cal-head">' +
            '<span class="cal-title">MACRO CALENDAR</span>' +
            '<span class="cal-legend">IMPACT: <b>FOREX FACTORY RATING</b> · TIMES LOCAL + UTC · ACTUALS VIA FRED WHERE MATCHED</span>' +
            '<span class="cal-chips" role="group" aria-label="Currency filter"></span>' +
            '<span class="cal-asof"></span>' +
          '</div>' +
          '<div class="cal-banners"></div>' +
          '<div class="cal-next"></div>' +
          '<div class="cal-week"></div>' +
          '<div class="cal-corp"></div>' +
          '<div class="cal-import"></div>' +
        '</div>';

      var chipsEl = el.querySelector('.cal-chips');
      var bannersEl = el.querySelector('.cal-banners');
      var nextEl = el.querySelector('.cal-next');
      var weekEl = el.querySelector('.cal-week');
      var corpEl = el.querySelector('.cal-corp');
      var importEl = el.querySelector('.cal-import');
      var asofEl = el.querySelector('.cal-asof');

      function renderChips() {
        chipsEl.innerHTML = CURRENCIES.map(function (c) {
          return '<button type="button" class="cal-chip' + (state.currency === c ? ' active' : '') +
            '" data-ccy="' + c + '">' + c + '</button>';
        }).join('');
        Array.prototype.forEach.call(chipsEl.querySelectorAll('.cal-chip'), function (b) {
          b.addEventListener('click', function () {
            state.currency = b.getAttribute('data-ccy');
            renderChips();
            renderWeek();
            renderNext();
          });
        });
      }

      function tzUnverified() {
        var tz = state.weekMeta && state.weekMeta.timezone;
        if (tz && tz.confidence === 'unverified') return true;
        if (state.events && state.events.some(function (e) { return e.tzConf === 'unverified'; })) return true;
        return false;
      }

      function renderBanners() {
        var out = '';
        if (state.weekMeta && state.weekMeta.stale) {
          out += '<div class="cal-banner cal-banner-stale">STALE — FEED UNREACHABLE, SHOWING LAST GOOD COPY' +
            (state.weekMeta.feedAsOf ? ' · AS OF ' + esc(fmtAsOf(state.weekMeta.feedAsOf)) : '') + '</div>';
        }
        var corpStale = state.corp && state.corp.stale
          ? Object.keys(state.corp.stale).filter(function (k) { return state.corp.stale[k]; }) : [];
        if (corpStale.length) {
          out += '<div class="cal-banner cal-banner-stale">STALE — CORPORATE CALENDARS SHOWING LAST GOOD COPY · ' +
            esc(corpStale.map(function (k) { return k.toUpperCase(); }).join(' · ')) + '</div>';
        }
        if (tzUnverified()) {
          out += '<div class="cal-banner cal-banner-tz">⚠ TIMEZONE UNVERIFIED — THE FEED PUBLISHES NO TIMEZONE AND THE CONVENTION CHECK HAS NOT CONFIRMED ONE. ' +
            'TIMES BELOW ARE SHOWN EXACTLY AS PUBLISHED (FEED WALL-CLOCK); DO NOT TREAT THEM AS LOCAL OR UTC. COUNTDOWN DISABLED.</div>';
        }
        bannersEl.innerHTML = out;
      }
      function fmtAsOf(v) {
        var d = new Date(v);
        if (isNaN(d.getTime())) return String(v);
        return d.toLocaleDateString() + ' ' + fmtLocalTime(d) + ' LOCAL';
      }

      // ---------- next-event countdown ----------
      function pickNext() {
        var now = Date.now();
        var unverified = tzUnverified();
        var pool = (state.events || []).filter(function (e) {
          return e.when && e.when.getTime() > now - 5 * 60e3 && e.timeKind === 'exact';
        });
        if (state.currency !== 'ALL') {
          pool = pool.filter(function (e) { return e.currency === state.currency; });
        }
        pool.sort(function (a, b) { return a.when - b.when; });
        var hi = pool.filter(function (e) { return e.impact === 'high'; });
        var pick = hi.length ? hi[0] : (pool.filter(function (e) { return e.impact === 'medium'; })[0] || null);
        if (state.nextEvent && state.nextEvent.when && state.nextEvent.when.getTime() > now - 5 * 60e3 &&
            (state.currency === 'ALL' || state.nextEvent.currency === state.currency) &&
            (state.nextEvent.impact === 'high' || !pick)) {
          pick = state.nextEvent;
        }
        return unverified ? null : pick;
      }
      function renderNext() {
        if (state.weekError) { nextEl.innerHTML = ''; return; }
        if (!state.events) {
          nextEl.innerHTML = '<div class="cal-next-card cal-next-dim">NEXT HIGH-IMPACT EVENT — LOADING…</div>';
          return;
        }
        if (tzUnverified()) {
          nextEl.innerHTML = '<div class="cal-next-card cal-next-dim">NEXT HIGH-IMPACT EVENT — COUNTDOWN DISABLED (TIMEZONE UNVERIFIED)</div>';
          return;
        }
        var pick = pickNext();
        if (!pick) {
          nextEl.innerHTML = '<div class="cal-next-card cal-next-dim">NEXT HIGH-IMPACT EVENT — NONE REMAINING THIS WEEK' +
            (state.currency !== 'ALL' ? ' FOR ' + esc(state.currency) : '') + '</div>';
          return;
        }
        var ms = pick.when.getTime() - Date.now();
        var releasing = ms <= 0;
        nextEl.innerHTML =
          '<div class="cal-next-card' + (releasing ? ' cal-next-live' : '') + '">' +
            '<span class="cal-next-k">' + (releasing ? 'RELEASE WINDOW' : 'NEXT HIGH-IMPACT') + '</span>' +
            '<span class="cal-next-title">' + esc(pick.title) + '</span>' +
            '<span class="cal-chip-ccy">' + esc(pick.currency) + '</span>' +
            impactChip(pick.impact) +
            '<span class="cal-next-when num">' + fmtLocalTime(pick.when) + ' LOCAL · ' + fmtUtcTime(pick.when) + '</span>' +
            '<span class="cal-next-cd num">' + (releasing ? 'RELEASING — ACTUAL PENDING' : fmtCountdown(ms)) + '</span>' +
            (pick.forecast ? '<span class="cal-next-fcst">FCST <b class="num">' + esc(pick.forecast) + '</b></span>' : '') +
          '</div>';
      }

      function impactChip(impact) {
        var meta = IMPACTS.filter(function (i) { return i.id === impact; })[0] || IMPACTS[2];
        return '<span class="cal-impact cal-impact-' + meta.id + '" title="FF impact: ' + meta.id + '">' +
          '<span class="cal-impact-dot"></span>' + meta.label + '</span>';
      }

      function surpriseBadge(e) {
        if (!e.actualRaw) return '<span class="dim">—</span>';
        if (!e.surpriseDir) return '<span class="dim" title="Released; not scored">RELEASED</span>';
        var dir = String(e.surpriseDir).toLowerCase();
        var cls = dir === 'beat' ? 'up' : dir === 'miss' ? 'down' : 'dim';
        var label = dir.toUpperCase();
        var extra = '';
        if (e.surpriseAbs != null && isFinite(Number(e.surpriseAbs))) {
          var a = Number(e.surpriseAbs);
          extra = ' ' + (a > 0 ? '+' : '') + (Math.round(a * 1000) / 1000);
        } else if (e.surpriseScore != null && isFinite(Number(e.surpriseScore))) {
          extra = ' z' + (Number(e.surpriseScore) > 0 ? '+' : '') + Number(e.surpriseScore).toFixed(1);
        }
        return '<span class="cal-surprise ' + cls + '">' + label + extra + '</span>';
      }

      // ---------- macro week ----------
      function renderWeek() {
        if (state.weekError) {
          weekEl.innerHTML =
            '<div class="cal-state"><div class="cal-state-t">MACRO CALENDAR UNREACHABLE</div>' +
            '<div class="cal-state-s">' + esc(state.weekError) + '<br>The /api/terminal/macro/week endpoint did not answer. ' +
            'The Forex Factory feed may be down or the route is not wired yet — nothing is shown rather than stale data dressed as live.</div></div>';
          return;
        }
        if (!state.events) {
          weekEl.innerHTML = '<div class="cal-state"><div class="cal-state-t">LOADING CALENDAR…</div>' +
            '<div class="cal-state-s">Fetching this week&rsquo;s macro events.</div></div>';
          return;
        }
        var unverified = tzUnverified();
        var evs = state.events;
        if (state.currency !== 'ALL') {
          evs = evs.filter(function (e) { return e.currency === state.currency; });
        }
        // imported user layer, grouped by day (all-day events key on
        // their stored UTC date; timed events on the local day)
        var userGroups = {};
        (state.userEvents || []).forEach(function (ue) {
          var key = ue.allDay ? String(ue.start || '').slice(0, 10) : dayKeyLocal(new Date(ue.start));
          if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
          if (!userGroups[key]) userGroups[key] = [];
          userGroups[key].push(ue);
        });
        var hasUser = Object.keys(userGroups).length > 0;
        if (!evs.length && !hasUser) {
          weekEl.innerHTML = '<div class="cal-state"><div class="cal-state-t">NO EVENTS</div>' +
            '<div class="cal-state-s">No macro events' + (state.currency !== 'ALL' ? ' for ' + esc(state.currency) : '') +
            ' in this week&rsquo;s feed.</div></div>';
          return;
        }
        // group by day: converted local day when we have an instant,
        // otherwise the feed's own wall-clock date.
        var groups = {};
        var order = [];
        evs.forEach(function (e) {
          var key = e.when ? dayKeyLocal(e.when) : (e.scheduledDate || 'undated');
          if (!groups[key]) { groups[key] = []; order.push(key); }
          groups[key].push(e);
        });
        Object.keys(userGroups).forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
        order.sort();
        var todayKey = dayKeyLocal(new Date());
        var tomorrowKey = dayKeyLocal(new Date(Date.now() + 86400e3));
        var html = '';
        order.forEach(function (key) {
          var rows = (groups[key] || []).slice().sort(function (a, b) {
            if (a.when && b.when) return a.when - b.when;
            if (a.when) return -1;
            if (b.when) return 1;
            return 0;
          });
          var urows = (userGroups[key] || []).slice().sort(function (a, b) {
            return String(a.start) < String(b.start) ? -1 : 1;
          });
          var noteBits = [];
          if (rows.length) noteBits.push(rows.length + ' EVENT' + (rows.length === 1 ? '' : 'S'));
          if (urows.length) noteBits.push(urows.length + ' IMPORTED');
          html += '<div class="cal-day' + (key === state.selectedDay ? ' cal-day-sel' : '') + '" data-daykey="' + esc(key) + '">' +
            '<button type="button" class="cal-day-head" data-day="' + esc(key) + '">' +
              '<span>' + esc(key === 'undated' ? 'UNDATED' : fmtDayLabel(key, todayKey, tomorrowKey)) + '</span>' +
              '<span class="cal-day-note">' + noteBits.join(' · ') + ' · CLICK FOR CORPORATE</span>' +
            '</button>';
          if (rows.length) {
          html += '<table class="tt cal-table"><thead><tr>' +
              '<th>TIME</th><th>CCY</th><th>FF IMPACT</th><th>EVENT</th>' +
              '<th>FCST</th><th>PREV</th><th>ACTUAL</th><th>SURPRISE</th>' +
            '</tr></thead><tbody>';
          rows.forEach(function (e) {
            var timeCell;
            if (e.when && !unverified) {
              timeCell = '<span class="num">' + fmtLocalTime(e.when) + '</span> <span class="dim num">' + fmtUtcTime(e.when) + '</span>';
            } else if (e.timeKind === 'allday') {
              timeCell = '<span class="dim">ALL DAY</span>';
            } else if (e.timeKind === 'tentative') {
              timeCell = '<span class="dim">TENTATIVE</span>';
            } else {
              // unverified timezone: show the feed's raw strings, labeled.
              timeCell = '<span class="num">' + esc(e.rawTime || '—') + '</span> <span class="dim">AS PUBLISHED</span>';
            }
            var revNote = (e.previousFirstSeen && e.previous && e.previousFirstSeen !== e.previous)
              ? ' <span class="cal-rev" title="Previous revised since first seen: was ' + esc(e.previousFirstSeen) + '">REV</span>' : '';
            var title = e.sourceUrl
              ? '<a class="cal-ev-link" href="' + esc(e.sourceUrl) + '" target="_blank" rel="noopener">' + esc(e.title) + '</a>'
              : esc(e.title);
            html += '<tr>' +
              '<td class="cal-td-time">' + timeCell + '</td>' +
              '<td><span class="cal-chip-ccy">' + esc(e.currency) + '</span></td>' +
              '<td>' + impactChip(e.impact) + '</td>' +
              '<td class="cal-td-title">' + title + '</td>' +
              '<td class="num">' + (e.forecast ? esc(e.forecast) : '<span class="dim">—</span>') + '</td>' +
              '<td class="num">' + (e.previous ? esc(e.previous) : '<span class="dim">—</span>') + revNote + '</td>' +
              '<td class="num">' + (e.actualRaw ? esc(e.actualRaw) +
                (e.actualSource ? ' <span class="dim cal-src">' + esc(String(e.actualSource).toUpperCase()) + '</span>' : '') : '<span class="dim">—</span>') + '</td>' +
              '<td>' + surpriseBadge(e) + '</td>' +
            '</tr>';
          });
          html += '</tbody></table>';
          }
          if (urows.length) {
            html += '<table class="tt cal-table cal-user-table"><thead><tr>' +
              '<th>TIME</th><th>YOUR EVENTS — IMPORTED</th><th>SOURCE</th><th></th>' +
            '</tr></thead><tbody>';
            urows.forEach(function (ue) {
              var when = new Date(ue.start);
              var timeCell = ue.allDay
                ? '<span class="dim">ALL DAY</span>'
                : '<span class="num">' + (isNaN(when.getTime()) ? '—' : fmtLocalTime(when)) + '</span>' +
                  (ue.tzNote === 'floating' ? ' <span class="dim">AS WRITTEN</span>' : '');
              var src = String(ue.source || '').toUpperCase() + (ue.sourceFile ? ' · ' + esc(ue.sourceFile) : '');
              html += '<tr>' +
                '<td class="cal-td-time">' + timeCell + '</td>' +
                '<td class="cal-td-title">' + esc(ue.title || '(untitled)') +
                  (ue.location ? ' <span class="dim">@ ' + esc(ue.location) + '</span>' : '') +
                  (ue.recurrenceParentUid ? ' <span class="dim">RECURRING</span>' : '') + '</td>' +
                '<td><span class="cal-uchip">' + src + '</span></td>' +
                '<td><button type="button" class="cal-uremove" data-uid="' + esc(ue.id) + '" title="Remove this imported event">REMOVE</button></td>' +
              '</tr>';
            });
            html += '</tbody></table>';
          }
          html += '</div>';
        });
        weekEl.innerHTML = html;
        Array.prototype.forEach.call(weekEl.querySelectorAll('.cal-day-head'), function (b) {
          b.addEventListener('click', function () {
            var d = b.getAttribute('data-day');
            if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
              state.selectedDay = d;
              renderWeek();
              loadCorporate();
            }
          });
        });
        Array.prototype.forEach.call(weekEl.querySelectorAll('.cal-uremove'), function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-uid');
            if (!id) return;
            b.disabled = true;
            ctx.api('/api/terminal/calendar/user-events/remove', { method: 'POST', body: { id: id } }).then(function () {
              if (state.dead) return;
              loadUserEvents();
            }).catch(function () {
              if (state.dead) return;
              b.disabled = false;
            });
          });
        });
      }

      // ---------- imported user layer ----------
      function loadUserEvents() {
        var from = new Date(Date.now() - 120 * 86400e3).toISOString();
        var to = new Date(Date.now() + 400 * 86400e3).toISOString();
        apiJson(ctx, '/api/terminal/calendar/user-events?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)).then(function (payload) {
          if (state.dead) return;
          var arr = payloadArray(payload);
          state.userEvents = arr || [];
          state.userEventsError = arr == null ? 'unexpected payload shape' : null;
          renderWeek();
        }).catch(function (e) {
          if (state.dead) return;
          state.userEvents = [];
          state.userEventsError = String((e && e.message) || e);
          renderWeek();
        });
      }

      // ---------- calendar import ----------
      var CAL_INFO_PANEL = {
        title: 'Importing into the calendar',
        intro: 'Drag a calendar export or a log file here (or click to browse). Your file stays on this machine — it is parsed locally and saved into the calendar\u2019s imported-events layer.',
        formats: [
          { name: 'iCalendar (.ics)', detail: 'The standard export from Apple Calendar, Google Calendar / Google Takeout, and Outlook. Events keep their timezones; all-day events and recurring events are supported — recurring events are expanded into individual instances for the window described below.' },
          { name: 'CSV / TSV exports', detail: 'Outlook\u2019s CSV export (Subject, Start Date, Start Time, \u2026), spreadsheet exports, and log CSVs. The file needs a header row and a timestamp column (or separate date + time columns). If we can\u2019t tell which column is which, you\u2019ll be asked to match them — we never guess.' },
          { name: 'JSON logs', detail: 'An array of objects (or an object with an events/logs array). Each record needs a timestamp under a recognizable key — ts, timestamp, time, date, datetime, created_at, or an epoch number — and text (title, message, event, \u2026) for the event title.' },
          { name: 'Plain-text logs (.txt / .log)', detail: 'One event per line that BEGINS with a timestamp: ISO 8601 (2026-12-28T23:15:00Z), 2026-12-28 23:15:00, syslog style (Dec 28 23:15:00), or an epoch number (seconds or milliseconds). The rest of the line becomes the event. Lines without a timestamp are folded into the previous event\u2019s notes.' },
        ],
        logLineNeeds: 'A log line needs exactly two things: a timestamp at the very start of the line, and the text of the event after it.',
        assumptions: [
          'Times with no timezone (floating times, most CSV exports, syslog lines) are imported exactly as written — the clock time you see in the file is the clock time on the calendar. They are never converted from a guessed timezone.',
          'Syslog lines have no year: the year is inferred as the most recent one that is not in the future, and the import preview tells you when this happened.',
          'Slash dates like 03/04/2026 are read as month/day/year unless a value in the same column proves day/month/year (a first number above 12); the preview says which was used.',
          'Recurring events (.ics RRULE) are expanded into individual instances from the first occurrence through the later of (the last event in the file, one year after the first occurrence), at most 1,000 instances per rule.',
        ],
        limits: 'Limits: 25 MB per file, up to 200,000 events per file.',
        afterImport: 'After import: you get a preview first — event count, date range, and every assumption or skip with its reason. Nothing is saved until you confirm. Imported events live in their own layer, labeled with the file they came from; they never mix into market or macro calendar data, and they can be removed from the calendar at any time. Importing the exact same file twice is detected — re-imports are offered as an explicit copy, never a silent duplicate.',
      };
      function buildImport() {
        var infoRows = CAL_INFO_PANEL.formats.map(function (f) {
          return '<div class="cal-info-row"><b>' + esc(f.name) + '</b><span>' + esc(f.detail) + '</span></div>';
        }).join('') +
          '<div class="cal-info-row"><b>Log lines</b><span>' + esc(CAL_INFO_PANEL.logLineNeeds) + '</span></div>' +
          CAL_INFO_PANEL.assumptions.map(function (a) {
            return '<div class="cal-info-row"><b>Assumption</b><span>' + esc(a) + '</span></div>';
          }).join('') +
          '<div class="cal-info-row"><b>Limits</b><span>' + esc(CAL_INFO_PANEL.limits) + '</span></div>' +
          '<div class="cal-info-row"><b>After import</b><span>' + esc(CAL_INFO_PANEL.afterImport) + '</span></div>';
        importEl.innerHTML =
          '<div class="cal-corp-head"><span class="cal-title">IMPORT YOUR EVENTS</span>' +
          '<span class="cal-legend">ICS · CSV · JSON · LOG — YOUR OWN LAYER, NEVER MIXED INTO MACRO DATA</span></div>' +
          '<details class="cal-info"><summary>' + esc(CAL_INFO_PANEL.title) + ' — what counts as a valid upload</summary>' +
          '<p>' + esc(CAL_INFO_PANEL.intro) + '</p>' + infoRows + '</details>' +
          '<div class="cal-drop" tabindex="0">DROP A FILE HERE OR CLICK TO BROWSE<input type="file" class="cal-file" hidden></div>' +
          '<div class="cal-imp-status"></div>' +
          '<div class="cal-imp-preview"></div>';
        var drop = importEl.querySelector('.cal-drop');
        var fileIn = importEl.querySelector('.cal-file');
        var statusEl = importEl.querySelector('.cal-imp-status');
        var prevEl = importEl.querySelector('.cal-imp-preview');
        drop.addEventListener('click', function () { fileIn.click(); });
        drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } });
        ['dragover', 'dragenter'].forEach(function (n) {
          drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); });
        });
        ['dragleave', 'drop'].forEach(function (n) {
          drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove('over'); });
        });
        drop.addEventListener('drop', function (e) {
          var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (f) readCalFile(f);
        });
        fileIn.addEventListener('change', function () {
          if (fileIn.files && fileIn.files[0]) readCalFile(fileIn.files[0]);
          fileIn.value = '';
        });
        function readCalFile(file) {
          statusEl.innerHTML = '<div class="cal-imp-note">READING ' + esc(file.name) + '…</div>';
          prevEl.innerHTML = '';
          var reader = new FileReader();
          reader.onload = function () {
            var b64 = String(reader.result || '').split(',')[1] || '';
            state.imp = { filename: file.name, dataBase64: b64, preview: null };
            ctx.api('/api/terminal/calendar/import/preview', { method: 'POST', body: { filename: file.name, dataBase64: b64 } }).then(function (p) {
              if (state.dead) return;
              if (p && p.error) throw new Error(typeof p.error === 'string' ? p.error : (p.error.message || p.error.code || 'preview failed'));
              state.imp.preview = p;
              renderCalPreview();
            }).catch(function (e) {
              if (state.dead) return;
              statusEl.innerHTML = '<div class="cal-imp-err">PREVIEW FAILED — ' + esc(String((e && e.message) || e)) + '</div>';
            });
          };
          reader.onerror = function () {
            statusEl.innerHTML = '<div class="cal-imp-err">COULD NOT READ THAT FILE IN THE BROWSER.</div>';
          };
          reader.readAsDataURL(file);
        }
        function renderCalPreview() {
          var p = state.imp && state.imp.preview;
          if (!p) { prevEl.innerHTML = ''; return; }
          statusEl.innerHTML = '';
          var s = p.summary || {};
          var html = '<div class="cal-imp-card">' +
            '<div class="cal-imp-line"><b>' + esc(state.imp.filename) + '</b> · FORMAT: ' + esc(String(p.format || '').toUpperCase()) +
            ' · STATUS: ' + esc(String(p.status || '').toUpperCase()) + '</div>' +
            '<div class="cal-imp-line">EVENTS: <b class="num">' + (s.count != null ? s.count : (p.eventsTotal != null ? p.eventsTotal : '—')) + '</b>' +
            (s.start ? ' · FROM ' + esc(String(s.start).slice(0, 16).replace('T', ' ')) : '') +
            (s.end ? ' · TO ' + esc(String(s.end).slice(0, 16).replace('T', ' ')) : '') +
            (s.allDayCount ? ' · ' + s.allDayCount + ' ALL-DAY' : '') +
            (s.recurringCount ? ' · ' + s.recurringCount + ' RECURRING' : '') + '</div>';
          (p.warnings || []).forEach(function (w) { html += '<div class="cal-imp-warn">⚠ ' + esc(w) + '</div>'; });
          (p.notes || []).forEach(function (n) { html += '<div class="cal-imp-note">' + esc(n) + '</div>'; });
          if (p.status === 'needs-mapping' && p.mappingProposal) {
            html += '<div class="cal-imp-map"><div class="cal-imp-line">MATCH THE COLUMNS — WE NEVER GUESS:</div>';
            Object.keys(p.mappingProposal.fields || {}).forEach(function (field) {
              var spec = p.mappingProposal.fields[field];
              var cands = (spec && spec.candidates) || (p.mappingProposal.headers || []);
              html += '<label class="cal-map-row"><span>' + esc(field.toUpperCase()) + '</span>' +
                '<select data-mapfield="' + esc(field) + '"><option value="">— pick a column —</option>' +
                cands.map(function (c) {
                  return '<option value="' + esc(c) + '"' + (spec && spec.column === c ? ' selected' : '') + '>' + esc(c) + '</option>';
                }).join('') + '</select></label>';
            });
            html += '</div>';
          }
          if (p.status === 'duplicate') {
            html += '<label class="cal-map-row"><input type="checkbox" class="cal-imp-dup"> IMPORT ANYWAY AS AN EXPLICIT COPY</label>';
          }
          if (p.status !== 'needs-mapping' || p.mappingProposal) {
            html += '<button type="button" class="cal-imp-commit">IMPORT ' + (s.count != null ? s.count : '') + ' EVENTS</button>';
          }
          html += '</div>';
          prevEl.innerHTML = html;
          var commitBtn = prevEl.querySelector('.cal-imp-commit');
          if (commitBtn) commitBtn.addEventListener('click', commitCalImport);
        }
        function commitCalImport() {
          var imp = state.imp;
          if (!imp || !imp.preview) return;
          var opts = {};
          if (imp.preview.status === 'needs-mapping') {
            var mapping = {};
            var ok = true;
            Array.prototype.forEach.call(prevEl.querySelectorAll('[data-mapfield]'), function (sel) {
              if (sel.value) mapping[sel.getAttribute('data-mapfield')] = sel.value; else ok = false;
            });
            if (!ok) {
              statusEl.innerHTML = '<div class="cal-imp-err">EVERY FIELD NEEDS A COLUMN BEFORE IMPORT.</div>';
              return;
            }
            opts.mapping = mapping;
          }
          var dupBox = prevEl.querySelector('.cal-imp-dup');
          if (dupBox && dupBox.checked) opts.allowDuplicate = true;
          ctx.api('/api/terminal/calendar/import/commit', { method: 'POST', body: { filename: imp.filename, dataBase64: imp.dataBase64, opts: opts } }).then(function (r) {
            if (state.dead) return;
            if (r && r.error) throw new Error(typeof r.error === 'string' ? r.error : (r.error.message || r.error.code || 'import failed'));
            var n = r && (r.imported != null ? r.imported : (r.count != null ? r.count : (Array.isArray(r.events) ? r.events.length : null)));
            statusEl.innerHTML = '<div class="cal-imp-ok">IMPORTED' + (n != null ? ' ' + n : '') + ' EVENTS FROM ' + esc(imp.filename) + ' — they are in the week grid above, labeled with their source.</div>';
            prevEl.innerHTML = '';
            state.imp = null;
            loadUserEvents();
          }).catch(function (e) {
            if (state.dead) return;
            statusEl.innerHTML = '<div class="cal-imp-err">IMPORT FAILED — ' + esc(String((e && e.message) || e)) + '</div>';
          });
        }
      }

      // ---------- corporate strip ----------
      function corpSection(title, bodyHtml) {
        return '<div class="cal-corp-block"><div class="cal-corp-h">' + title + '</div>' + bodyHtml + '</div>';
      }
      function corpState(kind, msg) {
        return '<div class="cal-corp-empty">' + esc(msg) + '</div>';
      }
      function renderCorporate() {
        var c = state.corp;
        var day = state.selectedDay;
        var head = '<div class="cal-corp-head"><span class="cal-title">CORPORATE</span>' +
          '<span class="cal-legend">' + esc(day) + ' · SOURCE: NASDAQ CALENDARS</span></div>';
        if (c.day !== day || (!c.earnings && !c.errors.earnings)) {
          corpEl.innerHTML = head + '<div class="cal-corp-empty">LOADING CORPORATE CALENDARS…</div>';
          return;
        }
        var html = head + '<div class="cal-corp-grid">';
        // earnings
        if (c.errors.earnings) html += corpSection('EARNINGS', corpState('e', 'UNREACHABLE — ' + c.errors.earnings));
        else if (!c.earnings) html += corpSection('EARNINGS', corpState('e', 'LOADING…'));
        else if (!c.earnings.length) html += corpSection('EARNINGS', corpState('e', 'NO EARNINGS THIS DAY'));
        else {
          var rows = c.earnings.map(function (r) {
            var when = r.time === 'pre' ? 'PRE' : r.time === 'post' ? 'POST' : r.time === 'during' ? 'DURING' : '—';
            return '<tr><td class="sym">' + esc(r.symbol) + '</td><td class="cal-corp-name">' + esc(r.name || '') + '</td>' +
              '<td>' + when + '</td><td class="num">' + (r.epsForecast != null ? Number(r.epsForecast).toFixed(2) : '—') + '</td>' +
              '<td class="num">' + fmtNum(r.marketCap) + '</td></tr>';
          }).join('');
          html += corpSection('EARNINGS', '<table class="tt"><thead><tr><th>SYM</th><th>NAME</th><th>WHEN</th><th>EPS FCST</th><th>MKT CAP</th></tr></thead><tbody>' + rows + '</tbody></table>');
        }
        // dividends
        if (c.errors.dividends) html += corpSection('DIVIDENDS · EX-DATE', corpState('d', 'UNREACHABLE — ' + c.errors.dividends));
        else if (!c.dividends) html += corpSection('DIVIDENDS · EX-DATE', corpState('d', 'LOADING…'));
        else if (!c.dividends.length) html += corpSection('DIVIDENDS · EX-DATE', corpState('d', 'NO EX-DIVIDENDS THIS DAY'));
        else {
          var drows = c.dividends.map(function (r) {
            return '<tr><td class="sym">' + esc(r.symbol) + '</td><td class="cal-corp-name">' + esc(r.name || '') + '</td>' +
              '<td class="num">' + (r.amount != null ? '$' + Number(r.amount).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0') : '—') + '</td>' +
              '<td class="num">' + esc(r.payDate || '—') + '</td></tr>';
          }).join('');
          html += corpSection('DIVIDENDS · EX-DATE', '<table class="tt"><thead><tr><th>SYM</th><th>NAME</th><th>AMOUNT</th><th>PAY DATE</th></tr></thead><tbody>' + drows + '</tbody></table>');
        }
        // splits
        if (c.errors.splits) html += corpSection('SPLITS', corpState('s', 'UNREACHABLE — ' + c.errors.splits));
        else if (!c.splits) html += corpSection('SPLITS', corpState('s', 'LOADING…'));
        else if (!c.splits.length) html += corpSection('SPLITS', corpState('s', 'NO SPLITS THIS DAY'));
        else {
          var srows = c.splits.map(function (r) {
            return '<tr><td class="sym">' + esc(r.symbol) + '</td><td class="cal-corp-name">' + esc(r.name || '') + '</td>' +
              '<td class="num">' + esc(r.ratio || '—') + '</td></tr>';
          }).join('');
          html += corpSection('SPLITS', '<table class="tt"><thead><tr><th>SYM</th><th>NAME</th><th>RATIO</th></tr></thead><tbody>' + srows + '</tbody></table>');
        }
        // ipos (month payload, filtered to the selected day)
        if (c.errors.ipos) html += corpSection('IPOs · EXPECTED THIS DAY', corpState('i', 'UNREACHABLE — ' + c.errors.ipos));
        else if (!c.ipos) html += corpSection('IPOs · EXPECTED THIS DAY', corpState('i', 'LOADING…'));
        else {
          var dayIpos = c.ipos.filter(function (r) { return r.expectedDate === day; });
          if (!dayIpos.length) html += corpSection('IPOs · EXPECTED THIS DAY', corpState('i', 'NO IPOs EXPECTED THIS DAY'));
          else {
            var irows = dayIpos.map(function (r) {
              return '<tr><td class="sym">' + esc(r.symbol || '—') + '</td><td class="cal-corp-name">' + esc(r.name || '') + '</td>' +
                '<td class="num">' + esc(r.priceRange || '—') + '</td><td>' + esc((r.status || '').toUpperCase()) + '</td></tr>';
            }).join('');
            html += corpSection('IPOs · EXPECTED THIS DAY', '<table class="tt"><thead><tr><th>SYM</th><th>NAME</th><th>PRICE RANGE</th><th>STATUS</th></tr></thead><tbody>' + irows + '</tbody></table>');
          }
        }
        html += '</div>';
        corpEl.innerHTML = html;
      }

      function loadCorporate() {
        var day = state.selectedDay;
        state.corp = { day: day, earnings: null, dividends: null, splits: null, ipos: null, errors: {}, stale: {}, staleAgeMs: {} };
        renderBanners();
        renderCorporate();
        var month = day.slice(0, 7);
        function settle(key, path, isIpos) {
          return apiJson(ctx, path).then(function (payload) {
            if (state.dead || state.corp.day !== day) return;
            var arr = payloadArray(payload);
            if (arr == null) throw new Error('unexpected payload shape');
            if (payload && payload.stale === true) {
              state.corp.stale[key] = true;
              state.corp.staleAgeMs[key] = payload.staleAgeMs;
            }
            state.corp[key] = arr;
          }).catch(function (e) {
            if (state.dead || state.corp.day !== day) return;
            state.corp.errors[key] = String((e && e.message) || e);
          }).then(function () {
            if (!state.dead && state.corp.day === day) {
              renderBanners();
              renderCorporate();
            }
          });
        }
        settle('earnings', '/api/terminal/calendar/earnings?date=' + day);
        settle('dividends', '/api/terminal/calendar/dividends?date=' + day);
        settle('splits', '/api/terminal/calendar/splits?date=' + day);
        settle('ipos', '/api/terminal/calendar/ipos?month=' + month);
      }

      // ---------- macro loads ----------
      function loadWeek() {
        apiJson(ctx, '/api/terminal/macro/week').then(function (payload) {
          if (state.dead) return;
          var arr = payloadArray(payload);
          if (arr == null) throw new Error('unexpected payload shape');
          state.events = arr.map(normEvent).filter(Boolean);
          state.weekMeta = {
            feedAsOf: payload && (payload.feedAsOf || payload.fetchedAt),
            stale: !!(payload && payload.stale),
            staleAgeMs: payload && payload.staleAgeMs,
            timezone: (payload && payload.timezone) || null,
          };
          if (state.weekMeta.feedAsOf) {
            asofEl.textContent = 'FEED AS OF ' + fmtAsOf(state.weekMeta.feedAsOf);
          }
          renderBanners();
          renderWeek();
          renderNext();
        }).catch(function (e) {
          if (state.dead) return;
          state.weekError = String((e && e.message) || e);
          renderBanners();
          renderWeek();
          renderNext();
        });
        // optional: /next may carry a fresher next-event than the week list
        apiJson(ctx, '/api/terminal/macro/next').then(function (payload) {
          if (state.dead || !payload || envelopeError(payload)) return;
          var ev = normEvent(payload.event || payload);
          if (ev && ev.when) { state.nextEvent = ev; renderNext(); }
        }).catch(function () { /* week payload is sufficient */ });
      }

      renderChips();
      renderBanners();
      renderWeek();
      renderNext();
      buildImport();
      loadWeek();
      loadCorporate();
      loadUserEvents();
      state.timer = setInterval(function () { if (!state.dead) renderNext(); }, 1000);

      this._calState = state;
    },

    unmount: function () {
      var s = this._calState;
      if (s) {
        s.dead = true;
        if (s.timer) clearInterval(s.timer);
        this._calState = null;
      }
    },
  };
})();
