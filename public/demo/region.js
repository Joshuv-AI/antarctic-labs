/* REGION PAGE — Region C panel-grid form (2026-12-29 re-form, audit
 * item C6). One region = one page: a grid of equal panels (Pulse / Top
 * Stories / Sub-Areas / Cameras & Media / Chokepoint / Forecasts &
 * Watch / Brief / Sources, plus the Local Boards and Watchlist panels
 * the page has always carried), every panel with the same OPEN ON MAP
 * door. The payload is GET /api/regions/<id>, unchanged — this file is
 * form only: every panel renders only what the store actually carries,
 * and a panel the store cannot fill says so instead of dressing up a
 * zero (Cameras & Media and the chokepoint telemetry rows are the two
 * honest absences — see the report).
 *
 * The doors point at board.html?region=<id>; the board's regions
 * client enters the region when that parameter is present.
 *
 * Alerts: the list is visible to everyone (dashboard rule). The
 * subscribe form posts to /api/regions/<id>/alerts/subscribe — the
 * server answers 403 TIER_PRO_REQUIRED for free/anonymous callers and
 * this page prints that refusal plainly; a Pro caller gets 201 and the
 * delivery log entry appears under the form. Gate behavior unchanged.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const qs = new URLSearchParams(location.search);
  const regionId = qs.get('r') || '';

  /* Score bands mirror src/regions.js bandFor — display only. */
  function bandFor(score) {
    if (score == null) return 'none';
    if (score >= 85) return 'critical';
    if (score >= 65) return 'high';
    if (score >= 45) return 'elevated';
    if (score >= 25) return 'moderate';
    if (score >= 1) return 'low';
    return 'none';
  }
  function fmtDay(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso).slice(0, 10);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  function fmtStamp(iso) { return iso ? String(iso).slice(0, 16).replace('T', ' ') : ''; }
  function ago(iso) {
    const t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (mins < 60) return mins + ' MIN AGO';
    const hrs = Math.round(mins / 60);
    if (hrs < 48) return hrs + ' H AGO';
    return Math.round(hrs / 24) + ' D AGO';
  }
  function kv(k, v, cls, wrap) {
    return '<div class="rg-kv"><span class="k">' + esc(k) + '</span><span class="v ' + esc(cls || '') + (wrap ? ' wrap' : '') + '">' + esc(v) + '</span></div>';
  }

  async function load() {
    if (!regionId) { $('rg-sub').textContent = 'no region selected — open one from the board\u2019s REGIONS picker'; return; }
    let page;
    try {
      const r = await fetch('/api/regions/' + encodeURIComponent(regionId));
      page = await r.json();
    } catch (e) { $('rg-sub').textContent = 'region data unavailable: ' + e.message; return; }
    if (!page.found) { $('rg-sub').textContent = 'no such region: ' + regionId; return; }

    const rg = page.region;
    document.title = rg.name + ' — Central Intelligence';
    $('rg-title').textContent = rg.name;
    $('rg-sub').textContent = (rg.kind || 'region') + ' · ' + rg.members.length + ' member countries · ' + rg.rule;

    const p = page.pulse || {};
    $('rg-inst').innerHTML = p.score == null
      ? 'INSTABILITY <b class="none">—</b> · NO SIGNAL'
      : 'INSTABILITY <b class="' + esc(p.band || 'none') + '">' + p.score + '</b> / 100 · ' + esc((p.band || '').toUpperCase()) +
        (p.asOf ? ' · AS OF ' + esc(fmtDay(p.asOf)) : '');

    const door = 'board.html?region=' + encodeURIComponent(rg.id);
    document.querySelectorAll('[data-door]').forEach(a => { a.href = door; });

    /* ---- PULSE ---- */
    const countries = page.countries || [];
    const events7d = countries.reduce((a, c) => a + (c.events7d || 0), 0);
    let pulse = '';
    if (p.topSignal) pulse += kv('Top signal', p.topSignal.title, '', true);
    else pulse += kv('Top signal', p.score == null ? 'No member country is scoring' : 'No scored story in the last 72 hours', 'none');
    if (p.status) pulse += kv('Worst posture', p.status + (p.band ? ' · ' + p.band : ''), p.band);
    pulse += countries.length ? kv('Events, last 7 d', String(events7d)) : kv('Events, last 7 d', 'no member reporting', 'none');
    pulse += kv('Forecasts dated', page.upcoming && page.upcoming.length
      ? page.upcoming.length + ' · to ' + fmtDay(page.upcoming[page.upcoming.length - 1].time) : '0');
    pulse += kv('Countries tracked', rg.members.length + ' · ' + (p.countriesReporting || 0) + ' reporting');
    $('rg-pulse').innerHTML = pulse;

    /* ---- TOP STORIES ---- */
    $('rg-stories').innerHTML = page.topStories && page.topStories.length
      ? page.topStories.slice(0, 5).map(s =>
          '<div class="rg-story"><div class="rg-story-line">' +
          '<span class="rg-sev ' + bandFor(s.score) + '">' + (s.score != null ? Math.round(s.score) : '—') + '</span>' +
          '<span class="rg-story-title">' + esc(s.title) + '</span></div>' +
          '<div class="rg-smeta">' + esc(s.domain || '') + (s.time ? ' · ' + esc(ago(s.time)) : '') + '</div></div>').join('')
      : '<div class="rg-empty">No scored stories in this region in the last 72 hours.</div>';

    /* ---- SUB-AREAS (member countries ranked) ---- */
    $('rg-countries').innerHTML = countries.length
      ? countries.map(c =>
          '<div class="rg-crow"><span class="rg-cname">' + esc(c.name) + '</span>' +
          '<span class="rg-cevents">' + (c.events7d || 0) + ' ev / 7d</span>' +
          '<span class="rg-cscore ' + esc(c.band || 'none') + '">' + (c.score == null ? '—' : c.score) + '</span>' +
          '<span class="rg-cstat ' + esc(c.band || 'none') + '">' + esc(c.status || '') + '</span></div>').join('')
      : '<div class="rg-empty">No member country carries a posture score in the current store.</div>';

    /* ---- CAMERAS & MEDIA — the store carries no per-region media
     * counts; the panel says so rather than inventing C's numbers. ---- */
    $('rg-media').innerHTML =
      kv('Live cameras in region', 'not carried by the store', 'none') +
      kv('TV / radio in region', 'not carried by the store', 'none') +
      '<div class="rg-note-line" style="margin-top:8px">Camera and broadcast counts are not broken down by region yet. Media inside this region rides the board\u2019s camera and broadcast layers — the door above opens it on the map.</div>';

    /* ---- CHOKEPOINTS ---- */
    const chokes = page.chokepoints || [];
    if (chokes.length === 1) $('rg-choke-title').textContent = 'CHOKEPOINT — ' + chokes[0].name.toUpperCase();
    $('rg-chokes').innerHTML = chokes.length
      ? chokes.map(c => kv(c.name, c.radiusKm ? 'tracked · radius ' + c.radiusKm + ' km' : 'tracked')).join('') +
        '<div class="rg-note-line" style="margin-top:8px">Transit telemetry — transits today, holding, next convoy — is not carried by the store; this panel tracks positions only.</div>'
      : '<div class="rg-empty">No tracked chokepoint sits inside this region.</div>';

    /* ---- FORECASTS & WATCH ---- */
    let watch = '';
    watch += kv('Dated events ahead', page.upcoming && page.upcoming.length ? String(page.upcoming.length) : '0');
    watch += kv('Region posture', p.status ? p.status + (p.band ? ' · ' + p.band : '') : '—', p.band);
    watch += kv('Region alerts to you', page.alerts && page.alerts.length ? page.alerts.length + ' active — visible free' : 'none active — visible free', 'free');
    watch += kv('Alert delivery (push / email)', 'PRO', 'gold');
    if (page.upcoming && page.upcoming.length) {
      watch += '<div class="rg-group">' + page.upcoming.slice(0, 4).map(u =>
        '<div class="rg-story"><div class="rg-story-title">' + esc(u.title || '') + '</div>' +
        '<div class="rg-smeta">' + esc(fmtStamp(u.time)) + (u.country ? ' · ' + esc(u.country) : '') + (u.source ? ' · ' + esc(u.source) : '') + '</div></div>').join('') + '</div>';
    } else {
      watch += '<div class="rg-group"><div class="rg-empty">No scheduled events naming this region\u2019s countries in the current store.</div></div>';
    }
    $('rg-watch-rows').innerHTML = watch;

    const alerts = page.alerts || [];
    $('rg-alerts').innerHTML = alerts.length
      ? alerts.map(a =>
          '<div class="rg-alert"><div class="rg-alert-line"><span class="rg-akind">' + esc(a.kind) + '</span>' +
          '<span class="rg-alert-title">' + esc(a.title) + '</span></div>' +
          '<div class="rg-smeta">' + (a.country ? esc(a.country) + ' · ' : '') + (a.score != null ? 'score ' + Math.round(a.score) + ' · ' : '') + esc(fmtStamp(a.time)) + '</div></div>').join('')
      : '<div class="rg-empty">No active region alerts — nothing at story score 70+ in 72 hours and no member posture escalation in 48 hours.</div>';

    /* ---- BRIEF — composed from the same payload, windows stated ---- */
    const lines = [];
    if (p.topSignal) lines.push('<b>Top signal:</b> ' + esc(p.topSignal.title) +
      (p.topSignal.score != null ? ' — scored ' + Math.round(p.topSignal.score) : '') +
      (p.topSignal.time ? ' · ' + esc(ago(p.topSignal.time).toLowerCase()) : '') + '.');
    if (countries.length) {
      const c0 = countries[0];
      lines.push('<b>' + esc(c0.name) + ':</b> hottest member — posture ' + esc(c0.status || '—') + ' at ' +
        (c0.score == null ? '—' : c0.score) + ', with ' + (c0.events7d || 0) + ' events in the last 7 days.');
    }
    if (page.topStories && page.topStories.length) lines.push('<b>Stories:</b> ' + page.topStories.length +
      ' scored in the last 72 hours, led by \u201C' + esc(page.topStories[0].title) + '.\u201D');
    if (chokes.length) lines.push('<b>Chokepoints:</b> ' + chokes.map(c => esc(c.name)).join(', ') + ' tracked inside the region.');
    if (page.upcoming && page.upcoming.length) lines.push('<b>Ahead:</b> next dated event — ' + esc(page.upcoming[0].title || '') +
      ' (' + esc(fmtDay(page.upcoming[0].time)) + ').');
    $('rg-brief').innerHTML = lines.length
      ? lines.map(l => '<p class="rg-brief-line">' + l + '</p>').join('')
      : '<div class="rg-empty">Nothing scored in this region in the last 72 hours. The brief is empty because the store is — not because the region is calm.</div>';

    /* ---- SOURCES IN THIS REGION ---- */
    let src = kv('Member countries reporting', (p.countriesReporting || 0) + ' of ' + rg.members.length);
    src += kv('Stories ranked / 72 h', page.topStories ? String(page.topStories.length) : '0');
    src += kv('Alerts active', page.alerts ? String(page.alerts.length) : '0');
    src += kv('Local boards inside', page.localBoards ? String(page.localBoards.length) : '0');
    const notes = (page.availability && page.availability.notes) || [];
    src += '<div class="rg-group">' + (notes.length
      ? notes.map(n => '<div class="rg-note-line">' + esc(n) + '</div>').join('')
      : '<div class="rg-note-line">All sections above carry live store data.</div>') + '</div>';
    if (p.method) src += '<div class="rg-method">How the score is made — ' + esc(p.method) + '</div>';
    $('rg-sources').innerHTML = src;

    /* ---- LOCAL BOARDS ---- */
    $('rg-boards').innerHTML = page.localBoards && page.localBoards.length
      ? '<div class="rg-chiprow">' + page.localBoards.map(b => '<a class="rg-tag link" href="board.html?id=' + encodeURIComponent(b.id) + '">' + esc(b.name) + '</a>').join('') + '</div>'
      : '<div class="rg-empty">No local board sits inside this region yet — zoom and search reach the street level anywhere.</div>';

    /* ---- WATCHLIST ---- */
    $('rg-watch').innerHTML = page.watchlist && page.watchlist.length
      ? '<div class="rg-chiprow">' + page.watchlist.map(w => '<span class="rg-tag">' + esc(w) + '</span>').join('') + '</div>'
      : '<div class="rg-empty">Nothing from your watchlist falls in this region.</div>';

    $('rg-subscribe').onclick = subscribe;
  }

  async function subscribe() {
    const url = $('rg-webhook').value.trim();
    const msg = $('rg-sub-msg');
    msg.className = 'rg-sub-msg';
    if (!url) { msg.textContent = 'Enter the webhook URL alerts should be delivered to.'; return; }
    let res, out;
    try {
      res = await fetch('/api/regions/' + encodeURIComponent(regionId) + '/alerts/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ webhookUrl: url }),
      });
      out = await res.json();
    } catch (e) { msg.textContent = 'Subscribe failed: ' + e.message; return; }
    if (res.status === 403 && out.error === 'TIER_PRO_REQUIRED') {
      msg.className = 'rg-sub-msg pro';
      msg.textContent = 'PRO REQUIRED — delivered region alerts are a Pro feature. You are browsing as ' + (out.tier || 'free') +
        ', so nothing was subscribed. The alerts above stay visible here for everyone.';
      return;
    }
    if (!res.ok) { msg.textContent = 'Subscribe refused: ' + (out.error || res.status); return; }
    msg.className = 'rg-sub-msg ok';
    const d = out.firstDelivery && out.firstDelivery.delivered != null ? ' First delivery pass: ' + out.firstDelivery.delivered + ' alert(s) sent.' : '';
    msg.textContent = 'Subscribed (' + (out.already ? 'already active' : 'active') + ').' + d;
  }

  load();
})();
