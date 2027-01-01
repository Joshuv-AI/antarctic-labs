/* NAVIGATION — HOME SURFACE (2026-12-29). The home surface is the globe
   (Dec 28 law): navigation itself lives on the flat board. This module
   gives the home search bar its PLACES + NEARBY groups (stacked above the
   existing Intel results from revamp.js — that renderer is untouched),
   a place card with our intel extras, and the two-way view handoff:
   Directions carries the place to the nearest board's nav panel; a
   board's "Globe" control stores its center and this module frames the
   globe there on arrival. Removal: delete this file + the two tags in
   index.html. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hav = (aLat, aLon, bLat, bLon) => { const R = 6371, d = Math.PI / 180, dLa = (bLat - aLat) * d, dLo = (bLon - aLon) * d; const h = Math.sin(dLa / 2) ** 2 + Math.cos(aLat * d) * Math.cos(bLat * d) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const fmtDist = km => km == null ? '—' : km < 1 ? Math.round(km * 1000) + ' m' : km < 10 ? km.toFixed(1) + ' km' : Math.round(km) + ' km';
  const fmtAge = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
  const CAT_WORDS = ['gas station', 'fuel', 'charging station', 'ev charging', 'hospital', 'pharmacy', 'hotel', 'motel', 'restaurant', 'cafe', 'coffee', 'supermarket', 'grocery', 'bank', 'atm', 'police', 'parking', 'airport', 'train station', 'bus station', 'shelter'];
  let seq = 0, places = [];
  /* M3 (UI-3, 2026-12-31): the ONE eased fly-to helper (flyto.js) also
     scales this surface's globe flights — index.html is another lane's
     file, so the module loads from here and every use falls back to the
     previous instant framing when it has not arrived yet. */
  (function loadFly() { const sc = document.createElement('script'); sc.src = 'flyto.js'; sc.async = true; document.head.appendChild(sc); })();
  function flyGlobeTo(lon, lat, altM, fromLat, fromLon) {
    try {
      const v = (typeof cesiumViewer !== 'undefined') ? cesiumViewer : null;
      if (v && window.Cesium && window.CIFly) {
        const km = hav(fromLat, fromLon, lat, lon);
        v.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, altM), duration: Math.max(0.6, CIFly.durationForKm(km) / 1000) });
        return;
      }
    } catch (e) { /* fall through to the framing hook */ }
    try { if (window.__crucixGlobeCam) window.__crucixGlobeCam(lon, lat, altM); } catch (e) {}
  }

  function anchor() {
    try {
      const vp = window.__crucixFeedScope && window.__crucixFeedScope.viewport();
      if (vp && vp.centerLat != null) return { lat: vp.centerLat, lon: vp.centerLon, label: 'the area on screen' };
    } catch (e) {}
    /* Fallback anchor (item 23): the user's home when one is set, else a
       neutral world center — never a shipped-in home town. */
    const h = (window.CIHome && CIHome.get()) || null;
    if (h) return { lat: h.lat, lon: h.lon, label: 'home' };
    return { lat: 20, lon: 0, label: 'the world view (no home set)' };
  }
  function ensureBox() {
    let box = $('#nav-results');
    if (!box) {
      const wrap = $('#search-wrap'), sr = $('#search-results');
      if (!wrap || !sr) return null;
      box = document.createElement('div'); box.id = 'nav-results'; box.hidden = true;
      wrap.insertBefore(box, sr);
    }
    return box;
  }
  function ensureCard() {
    let c = $('#nav-card-home');
    if (!c) { c = document.createElement('section'); c.id = 'nav-card-home'; c.hidden = true; document.body.appendChild(c); }
    return c;
  }
  function isCategory(q) { const s = ' ' + q.toLowerCase().trim() + ' '; return CAT_WORDS.some(w => s.includes(' ' + w + ' ') || s.trim() === w); }

  async function run(qRaw) {
    const q = (qRaw || '').trim();
    const box = ensureBox(); if (!box) return;
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    const my = ++seq, a = anchor();
    try {
      let html = '';
      if (isCategory(q)) {
        const j = await fetch('/api/nav/nearby?cat=' + encodeURIComponent(q) + '&lat=' + a.lat + '&lon=' + a.lon + '&radiusKm=15&limit=8').then(r => r.json());
        places = (j && j.results) || [];
        html = '<div class="sr-head">' + esc(q.toUpperCase()) + ' NEAR ' + esc(a.label.toUpperCase()) + '</div>' +
          (j && j.error ? '<div class="sr-empty">' + esc(j.error) + '</div>' : places.length ? places.map(rowHtml).join('') : '<div class="sr-empty">None within 15 km in OSM or our catalogs.</div>');
      } else {
        const j = await fetch('/api/nav/suggest?q=' + encodeURIComponent(q) + '&lat=' + a.lat + '&lon=' + a.lon + '&limit=6').then(r => r.json());
        places = (j && j.results) || [];
        html = '<div class="sr-head">PLACES · © OpenStreetMap contributors</div>' +
          ((j && j.error) ? '<div class="sr-empty">Place search unavailable (' + esc(j.error) + '); Intel results below still work.</div>'
            : places.length ? places.map(rowHtml).join('') : '<div class="sr-empty">No places matched.</div>');
      }
      if (my !== seq) return;
      box.innerHTML = html; box.hidden = false;
      box.querySelectorAll('[data-nplace]').forEach(b => b.onclick = () => openPlace(places[+b.dataset.nplace]));
    } catch (e) { if (my === seq) { box.innerHTML = '<div class="sr-empty">Place search unavailable.</div>'; box.hidden = false; } }
  }
  function rowHtml(pl, i) {
    return '<button type="button" class="sr-row" data-nplace="' + i + '"><span class="sr-name">' + esc(pl.name) + '</span>' +
      '<span class="sr-kind">' + esc(pl.category || pl.source || '') + (pl.distanceKm != null ? ' · ' + fmtDist(pl.distanceKm) : '') + '</span></button>';
  }
  async function openPlace(pl) {
    if (!pl) return;
    const card = ensureCard();
    const a = anchor();
    flyGlobeTo(pl.lon, pl.lat, 260000, a.lat, a.lon);
    card.innerHTML =
      '<div class="nc-head"><div><div class="nc-name">' + esc(pl.name) + '</div><div class="nc-cat">' + esc(pl.category || pl.source || '') + '</div></div>' +
      '<button type="button" class="nav-x" style="margin-left:auto" id="nch-x" aria-label="Close card">×</button></div>' +
      '<div class="nc-body">' + (pl.addressLine ? '<div class="nc-addr">' + esc(pl.addressLine) + '</div>' : '') +
      '<div class="nc-addr">' + fmtDist(hav(a.lat, a.lon, pl.lat, pl.lon)) + ' from ' + esc(a.label) + '</div>' +
      '<div class="nc-actions"><button type="button" class="nav-btn primary" id="nch-dir">Directions — open on the map</button></div>' +
      '<div class="nc-note">Directions, routes and the safer-route layer live on the flat board map; this carries the place straight there.</div>' +
      '<div class="nc-intel" id="nch-intel"><h5>OUR INTEL NEAR HERE</h5><div class="nc-note">Loading…</div></div></div>';
    card.hidden = false;
    $('#nch-x').onclick = () => { card.hidden = true; };
    $('#nch-dir').onclick = async () => {
      let board = null, best = Infinity;
      try {
        const j = await fetch('/api/boards').then(r => r.json());
        for (const b of (j.boards || [])) { if (!b.center) continue; const d = hav(pl.lat, pl.lon, b.center.lat, b.center.lon); if (d < best) { best = d; board = b.id; } }
      } catch (e) {}
      if (!board) { const nb = card.querySelector('.nc-note'); if (nb) nb.textContent = 'No boards are configured on this install yet, so there is no board to carry this place to.'; return; }
      location.href = 'board.html?id=' + encodeURIComponent(board) + '&navto=' + pl.lat + ',' + pl.lon + /* relative (M1): origin-absolute escaped the demo path, same defect as view-toggle */
        '&name=' + encodeURIComponent(pl.name || '') + '&cat=' + encodeURIComponent(pl.category || '') + '&addr=' + encodeURIComponent(pl.addressLine || '');
    };
    try {
      const j = await fetch('/api/nav/place?lat=' + pl.lat + '&lon=' + pl.lon).then(r => r.json());
      const host = $('#nch-intel'); if (!host) return;
      let h = '<h5>OUR INTEL NEAR HERE</h5>';
      const re = j.recentEvents || {};
      h += '<div class="nc-note">' + (re.count72h != null ? re.count72h + ' events in the last 72 h within ' + (re.radiusKm || 25) + ' km' : 'No recent events on record near here') +
        (j.country ? ' · ' + esc(j.country.name || '') : '') + (j.posture ? ' · posture: <b>' + esc(j.posture.status || '') + '</b>' : '') + '</div>';
      for (const ev of (re.top || [])) h += '<div class="nc-ev"><span class="sev sev-' + esc(ev.severity || 'low') + '">' + esc((ev.severity || '').toUpperCase()) + '</span> ' + esc(ev.title || '') + ' <span style="color:var(--nav-dim)">' + fmtAge(ev.time) + ' · ' + esc(ev.source || '') + '</span></div>';
      host.innerHTML = h;
      const mh = document.createElement('div');
      host.appendChild(mh);
      if (window.CrossTile) CrossTile.mountMarkets(mh, { name: pl.name, lat: pl.lat, lon: pl.lon, country: (j.country && j.country.name) || '' });
    } catch (e) { const host = $('#nch-intel'); if (host) host.innerHTML = '<h5>OUR INTEL NEAR HERE</h5><div class="nc-note">Intel extras unavailable (network).</div>'; }
  }

  function boot() {
    const inp = $('#global-search');
    if (!inp) { setTimeout(boot, 400); return; }
    let timer = null;
    inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run(inp.value), 220); });
    inp.addEventListener('search', () => run(inp.value));
    /* board -> globe continuity: frame the globe where the board was left */
    try {
      const raw = localStorage.getItem('ci.nav.globeTarget');
      if (raw) {
        localStorage.removeItem('ci.nav.globeTarget');
        const t = JSON.parse(raw);
        if (t && Date.now() - t.t < 10 * 60e3) {
          const alt = Math.max(3000, 591657550 / Math.pow(2, t.zoom || 5));
          const a0 = anchor();
          setTimeout(() => { flyGlobeTo(t.lon, t.lat, alt, a0.lat, a0.lon); }, 1200);
        }
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.CINavHome = { openPlace, run };
})();
