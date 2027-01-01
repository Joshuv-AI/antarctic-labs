/* MEDIA IN VIEW + REGION AT RISK TILES (fidelity audit A6/A7/A8,
 * 2026-12-29 — Lane: right-side reconciliation). Board client for the
 * two floating tiles that replaced the retired BOARD DATA monolith
 * (#density-col). Mounts on board.html only. Removable: delete this
 * file + media-risk-tiles.css + the board.html mounts + the two adopt
 * lines in tiles.js + the CIBoardTiles calls in regions.js, and
 * restore the monolith aside in board.html.
 *
 * WHAT LIVES WHERE (the migration map):
 *   - MEDIA IN VIEW (#media-col): the monolith's LISTEN HERE radio and
 *     WATCH HERE TV lists moved here bodily — same #bc-board-radio /
 *     #bc-board-tv containers, rendered by board.js's broadcast blocks
 *     (board-basis from the snapshot, view-basis via its panelView
 *     refresh) exactly as before. This module adds the tile's glance
 *     header: live catalog counts for the CURRENT VIEW (cameras in the
 *     view bbox, radio stations near the view center, TV channels for
 *     the country under the view center, transit agencies in the bbox),
 *     fetched from the same public catalog endpoints the lists use.
 *   - REGION AT RISK (#risk-col): the always-visible risk glance from
 *     the operator's Option 3 pick — instability score + band, top driver,
 *     chokepoints inside, active alerts, and the held-reason when a
 *     score cannot be shown — for the region in view (the entered
 *     region wins; otherwise the curated region whose MEMBER LIST
 *     claims the country under the view center — bbox candidates
 *     verified against the region pages, since membership is by
 *     country, not bbox; otherwise the highest-pulse region, labeled
 *     as not-in-view). Data: window.CIRegions' own /api/regions
 *     pulses + the /api/regions/<id> page payload — the same sources
 *     the region picker and region column read. Nothing invented.
 *
 * NAMED, NOT DROPPED — monolith sections that belong to NEITHER tile
 * (removed from the board UI with the monolith; their data pipelines
 * are untouched and their board.js renderers stand down null-safe):
 *   - AIRSPACE ABOVE THIS BOARD (#airspace-rows): the panel line is
 *     gone; the airspace country TINT still draws on the map from
 *     renderAirspace, and /api/airspace/at still answers.
 *   - EVACUATION (#evac-rows): zone + shelter picture; the shelter
 *     items still render on the map and in route-plan data.
 *   - SUN — BOARD CENTER (#sun-rows): sunrise/sunset for the center.
 *   - ROUTE PLANS (#route-rows / #route-card): the precomputed plan
 *     list + card; the plans still draw ON the map (renderMap), and
 *     directions live in board-nav. The panel was the only selector.
 *   - SWEEP COST (#cost-rows): local-fetcher poll accounting.
 *
 * REGION MODE: while a region is entered, regions.js calls
 * CIBoardTiles.setRegionMode(true) and the region column owns the
 * right side — both tile shells hide (the monolith yielded the same
 * way); setRegionMode(false) restores them on exit.
 *
 * Swap law (Note 7) applies to this module's own fetches: a section
 * keeps its last good content until its replacement arrives; a failed
 * fetch never blanks a count or the risk body.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtN = n => n == null ? '—' : Number(n).toLocaleString('en-US');
  function havKm(lat1, lon1, lat2, lon2) {
    const R = 6371, dLa = (lat2 - lat1) * Math.PI / 180;
    let dLo = (lon2 - lon1) * Math.PI / 180;
    const la1 = lat1 * Math.PI / 180, la2 = lat2 * Math.PI / 180;
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  async function getJson(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ' -> ' + r.status);
    return r.json();
  }

  /* ---------- view scope (mirrors board.js viewScopeInfo) ---------- */
  function viewScope() {
    const map = window.__boardMap; if (!map) return null;
    const c = map.getCenter();
    const st = window.__crucixBoardFeedScope && window.__crucixBoardFeedScope.state;
    const sc = st && st.scope;
    let radiusKm;
    if (sc && sc.mode === 'circle' && sc.radiusKm) radiusKm = sc.radiusKm;
    else { const b = map.getBounds(); radiusKm = Math.round(havKm(b.getSouth(), b.getWest(), b.getNorth(), b.getEast()) / 2); }
    return { lat: c.lat, lon: c.lng, radiusKm: Math.max(25, radiusKm || 25) };
  }

  /* ---------- country at view center (board.js's pip, mirrored) --- */
  let countriesGeoCache = null;
  function loadCountriesGeo() {
    if (!countriesGeoCache) countriesGeoCache = fetch('/assets/countries.geojson').then(r => r.json()).then(j => {
      const feats = j.features || [];
      for (const f of feats) {
        let w = 180, s = 90, e = -180, n = -90;
        const walk = cc => { if (typeof cc[0] === 'number') { if (cc[0] < w) w = cc[0]; if (cc[0] > e) e = cc[0]; if (cc[1] < s) s = cc[1]; if (cc[1] > n) n = cc[1]; } else for (const x of cc) walk(x); };
        if (f.geometry) walk(f.geometry.coordinates);
        f.__bb = [w, s, e, n];
      }
      return feats;
    }).catch(() => []);
    return countriesGeoCache;
  }
  function pipRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  /* Nearest-border distance (km, equirectangular approximation) —
     mirror of board.js's P-4 fallback metric; keep the two in step.
     NB: named nearestCountryBorder, NOT nearestCountry — the risk
     tile below already owns a nearestCountry(features, v) in this
     scope, and the later declaration would override this one. */
  function distToSegKm(px, py, ax, ay, bx, by) {
    const kx = 111.32 * Math.cos(py * Math.PI / 180), ky = 110.57;
    const dx = (bx - ax) * kx, dy = (by - ay) * ky;
    const L2 = dx * dx + dy * dy;
    let t = L2 ? (((px - ax) * kx) * dx + ((py - ay) * ky) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const ex = (px - ax) * kx - t * dx, ey = (py - ay) * ky - t * dy;
    return Math.sqrt(ex * ex + ey * ey);
  }
  function nearestCountryBorder(features, lat, lon, maxKm) {
    let best = null, bd = maxKm;
    for (const f of features) {
      const bb = f.__bb; if (bb && (lon < bb[0] - 2 || lon > bb[2] + 2 || lat < bb[1] - 2 || lat > bb[3] + 2)) continue;
      const g = f.geometry; if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) for (const ring of poly) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const d = distToSegKm(lon, lat, ring[j][0], ring[j][1], ring[i][0], ring[i][1]);
          if (d < bd) { bd = d; best = f; }
        }
      }
    }
    return best ? ((best.properties && best.properties.name) || null) : null;
  }
  function countryAtPoint(features, lat, lon) {
    for (const f of features) {
      const bb = f.__bb; if (bb && (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3])) continue;
      const g = f.geometry; if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) {
        if (!poly.length || !pipRing(lon, lat, poly[0])) continue;
        let inHole = false;
        for (let h = 1; h < poly.length; h++) if (pipRing(lon, lat, poly[h])) { inHole = true; break; }
        if (!inHole) return (f.properties && f.properties.name) || null;
      }
    }
    /* Nearest-country fallback (Fix Lane 2, 2027-01-01 — Lane 1's P-4,
       mirrored from board.js): the simplified US polygon in
       countries.geojson does not contain the NYC board centre, so the
       MEDIA tile's TV line read "no country under the view center" at
       New York. A strict-test miss now resolves to the country whose
       border passes nearest, within 150 km; true open water (nothing
       that near) still returns null and reads as water, honestly. */
    return nearestCountryBorder(features, lat, lon, 150);
  }

  /* ================= MEDIA IN VIEW — counts header ================= */
  const media = { sig: null, gen: 0, counts: null };
  function renderMediaCounts() {
    const el = $('media-counts'); if (!el || !media.counts) return;
    const c = media.counts;
    const rows = [
      '<div class="density-row"><span>Cameras in view</span><span class="mono">' + fmtN(c.cameras) + '</span></div>',
      '<div class="density-row"><span>Radio stations</span><span class="mono">' + fmtN(c.radio) + '</span></div>',
      '<div class="density-row"><span>TV channels</span><span class="mono">' + fmtN(c.tv) + '</span></div>',
      '<div class="density-row"><span>Transit departures</span><span class="mono">' + (c.agencies && c.agencies.length ? esc(c.agencies.join(' · ')) : '—') + '</span></div>',
    ];
    /* TV country has THREE states, kept distinct (data honesty): a
       verified country, verified open water (geometry loaded, no
       country under the center), and not-yet-determined (geometry or
       catalog unreachable). Only the second may say "no country". */
    /* HonestStates A (R-B, ledger #20): one inline line — the three TV
       country states stay distinct (verified country / verified open
       water / not yet determined), stated in the same single line. */
    const tvBit = c.country ? ' \u00b7 TV for ' + esc(c.country)
      : c.countryState === 'water' ? ' \u00b7 TV: no country under the view center'
      : ' \u00b7 TV country not yet determined';
    const note = 'Counts for this view: cameras inside it \u00b7 radio within ' + c.km + ' km of center' +
      tvBit + (c.stops != null ? ' \u00b7 ' + fmtN(c.stops) + ' transit stops' : '') + '.';
    el.innerHTML = rows.join('') + '<div class="cost-note">' + note + '</div>';
  }
  async function refreshMedia() {
    if (regionMode) return;
    const v = viewScope(); if (!v) return;
    const map = window.__boardMap; const b = map.getBounds();
    const sig = v.lat.toFixed(3) + '|' + v.lon.toFixed(3) + '|' + v.radiusKm + '|' +
      b.getWest().toFixed(2) + ',' + b.getSouth().toFixed(2) + ',' + b.getEast().toFixed(2) + ',' + b.getNorth().toFixed(2);
    if (sig === media.sig) return;
    media.sig = sig;
    const gen = ++media.gen;
    const km = Math.min(1000, Math.max(5, Math.round(v.radiusKm)));
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(',');
    const next = Object.assign({}, media.counts || { cameras: null, radio: null, tv: null, agencies: null, stops: null, country: null, countryState: 'unknown', km });
    next.km = km;
    let hits = 0; /* swap law with a retry edge: a cycle in which NOTHING
      landed (server storm, boot race) must not pin the signature — the
      next sync tick retries instead of showing "—" until the view moves. */
    const jobs = [
      getJson('/api/cameras?bbox=' + bbox + '&limit=1').then(j => { hits++; next.cameras = j.matched != null ? j.matched : null; }).catch(() => {}),
      getJson('/api/radio/near?lat=' + v.lat + '&lon=' + v.lon + '&km=' + km + '&limit=1').then(j => { hits++; next.radio = j.matched != null ? j.matched : (j.stations || []).length; }).catch(() => {}),
      (async () => {
        const feats = await loadCountriesGeo();
        if (!feats.length) return; /* geometry failed — country stays 'unknown', never claimed as open water */
        const country = countryAtPoint(feats, v.lat, v.lon);
        hits++;
        next.country = country;
        next.countryState = country ? 'ok' : 'water';
        if (!country) { next.tv = null; return; }
        const j = await getJson('/api/tv?country=' + encodeURIComponent(country) + '&limit=1');
        next.tv = j.matched != null ? j.matched : (j.records || []).length;
      })().catch(() => {}),
      getJson('/api/transit-stops?bbox=' + bbox + '&limit=4000').then(j => {
        hits++;
        next.stops = j.matched != null ? j.matched : null;
        const names = [];
        for (const s of (j.stops || [])) {
          const n = s.networkName || s.network;
          if (n && !names.includes(n)) names.push(n);
          if (names.length >= 4) break;
        }
        next.agencies = names;
      }).catch(() => {}),
    ];
    await Promise.all(jobs);
    if (gen !== media.gen) return;
    if (!hits && !media.counts) media.sig = null; /* total failure on a cold tile: unpin so the tick retries */
    media.counts = next;
    renderMediaCounts();
  }

  /* ================= REGION AT RISK ================= */
  const risk = { pick: null, pickSig: null, pages: {} };
  function bboxCandidates(v) {
    const R = window.CIRegions;
    if (!R || !R.state || !(R.state.regions || []).length) return null;
    const regs = R.state.regions;
    if (R.state.active) {
      const r = regs.find(x => x.id === R.state.active.id);
      if (r) return { active: { region: r, basis: 'entered' }, inside: [] };
    }
    const area = r => Math.max(0, (r.bbox.e - r.bbox.w)) * Math.max(0, (r.bbox.n - r.bbox.s));
    const inside = regs.filter(r => r.bbox && v.lon >= r.bbox.w && v.lon <= r.bbox.e && v.lat >= r.bbox.s && v.lat <= r.bbox.n)
      .sort((a, b2) => area(a) - area(b2));
    return { active: null, inside };
  }
  function pickRegionSync(v) {
    const c = bboxCandidates(v);
    if (!c) return null;
    if (c.active) return c.active;
    if (c.inside.length) return { region: c.inside.find(x => x.kind === 'region') || c.inside[0], basis: 'view' };
    const regs = window.CIRegions.state.regions;
    const hot = regs.filter(r => r.pulse && r.pulse.score != null).slice().sort((a, b2) => b2.pulse.score - a.pulse.score)[0];
    return hot ? { region: hot, basis: 'hottest' } : null;
  }
  /* Region membership is by COUNTRY, not by bbox — the Caribbean's
     bbox reaches Florida, but the United States is not a member, and
     the tile must name the same region the feed names (North America
     for a Florida board). So a bbox pick is verified against the
     region page's member list whenever the view country is known;
     among the regions whose members include it, the one whose
     centre is nearest the view centre wins. The search is
     NOT limited to the bbox candidates: North America's bbox is
     derived from member centroids (src/regions.js bboxFor) and ends
     at −91°, east of Florida, so North America never appears in the
     bbox candidate list for a home-area view at all — limiting the
     search to those candidates ratified the wrong Caribbean pick.
     If no member list claims the country by name, a geometric
     centre-point test runs over the bbox candidates (spellings can
     split across the geojson / registry boundary beyond the alias
     table). Only when both fail does the smallest-bbox pick stand.
     Names are normalized across the geojson / registry spelling
     split ("United States of America" vs "United States"). */
  const NAME_ALIAS = { 'united states of america': 'united states' };
  function normName(s) {
    const n = String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    return NAME_ALIAS[n] || n;
  }
  async function getRegionPage(id) {
    const hit = risk.pages[id];
    if (hit && Date.now() - hit.at < 120000) return hit.page;
    try {
      const page = await getJson('/api/regions/' + encodeURIComponent(id));
      if (page && page.found) { risk.pages[id] = { page, at: Date.now() }; return page; }
    } catch (e) { /* hold the last cached page — absence is honest, a blank is not */ }
    return hit ? hit.page : null;
  }
  /* Geometric centre-point test: does the view centre fall inside
     any of the candidate's member countries (by polygon, not by
     name)? Independent of the country-name derivation above, so a
     spelling split on the view country's name cannot defeat it. */
  function centreInMembers(features, v, members) {
    const names = new Set((members || []).map(normName));
    if (!names.size) return false;
    for (const f of features) {
      if (!f.properties || !names.has(normName(f.properties.name))) continue;
      if (countryAtPoint([f], v.lat, v.lon)) return true;
    }
    return false;
  }
  /* Water centre: a coastal board's default framing can sit over
     open water (the home board centres offshore of Cape
     Canaveral), where the centre point names no country and the
     member verification below cannot run — the smallest-bbox sync
     pick then stood unverified, which kept the Caribbean on a
     Florida board even after the member search was fixed (caught
     in the R7 verification frames, 2026-12-30). Fall back to the
     NEAREST country whose bounding box comes within the view
     radius (ties go to the smaller, more specific bbox) and verify
     against its member claims instead. Open-ocean views with no
     country in reach keep the sync pick, honestly unverified. */
  function nearestCountry(features, v) {
    let best = null, bestDist = Infinity, bestArea = Infinity;
    for (const f of features) {
      const bb = f.__bb; if (!bb) continue;
      const clat = Math.max(bb[1], Math.min(bb[3], v.lat));
      const clon = Math.max(bb[0], Math.min(bb[2], v.lon));
      const d = havKm(v.lat, v.lon, clat, clon);
      const area = Math.max(0, bb[2] - bb[0]) * Math.max(0, bb[3] - bb[1]);
      if (d < bestDist - 1e-9 || (Math.abs(d - bestDist) <= 1e-9 && area < bestArea)) {
        best = f; bestDist = d; bestArea = area;
      }
    }
    if (!best || bestDist > Math.max(250, v.radiusKm || 0)) return null;
    return (best.properties && best.properties.name) || null;
  }
  async function verifyPick(v, syncPick) {
    if (!syncPick || syncPick.basis !== 'view') return syncPick;
    const feats = await loadCountriesGeo();
    if (!feats.length) return syncPick; /* cannot verify — the bbox pick stands, unverified */
    const country = countryAtPoint(feats, v.lat, v.lon) || nearestCountry(feats, v);
    if (!country) return syncPick;
    const want = normName(country);
    const c = bboxCandidates(v);
    if (!c) return syncPick;
    const regs = (window.CIRegions && window.CIRegions.state && window.CIRegions.state.regions) || [];
    const memberNames = async cand => {
      const page = await getRegionPage(cand.id);
      return (page && page.region && page.region.members) || [];
    };
    /* 1) Member-verify by name: bbox candidates first (existing
       behavior), then EVERY other region — the region that claims
       the view country may not be a bbox candidate at all (North
       America for a Florida view; see the note above). Membership
       alone does not disambiguate: the Arctic Council list also
       names the United States, so among ALL claiming regions the
       winner is the one whose centre is nearest the view centre
       (North America ~2,500 km from the home area; the Arctic ~6,800 km)
       — the geographically specific claimant, not the first in
       registry order. */
    const ordered = [...c.inside.slice(0, 3), ...regs.filter(r => !c.inside.includes(r))];
    const claimants = [];
    for (const cand of ordered) {
      const members = await memberNames(cand);
      if (members.some(m => normName(m) === want)) claimants.push(cand);
    }
    if (claimants.length) {
      const dist = r => (r.center && r.center.lat != null) ? havKm(v.lat, v.lon, r.center.lat, r.center.lon) : Infinity;
      claimants.sort((a, b2) => dist(a) - dist(b2));
      return { region: claimants[0], basis: 'view' };
    }
    /* 2) Bbox-CENTRE point test over the bbox candidates: the view
       centre inside a candidate's member country (polygon test)
       claims that candidate even when the name check split. */
    for (const cand of c.inside) {
      const members = await memberNames(cand);
      if (centreInMembers(feats, v, members)) return { region: cand, basis: 'view' };
    }
    return syncPick; /* no region claims this country — keep the smallest-bbox pick */
  }
  function renderRisk() {
    const el = $('risk-body'); if (!el) return;
    const v = viewScope(); if (!v) return;
    const pick = risk.pick || pickRegionSync(v);
    if (!pick) {
      el.innerHTML = '<div class="cost-note">No region pulse yet — the curated regions have not loaded.</div>';
      return;
    }
    const r = pick.region, p = r.pulse || {};
    const pageHit = risk.pages[r.id];
    const page = pageHit ? pageHit.page : null;
    let h = '<div class="risk-name">' + esc(r.name) + '</div>' +
      '<div class="risk-kind">' + esc((r.kind || 'region').toUpperCase()) + ' · ' + (r.members != null ? r.members + ' COUNTRIES' : '') +
      (pick.basis === 'entered' ? ' · ENTERED ABOVE' : pick.basis === 'view' ? ' · REGION IN VIEW' : ' · NOT IN VIEW — HIGHEST PULSE') + '</div>';
    if (p.score == null) {
      h += '<div class="risk-score-row"><span class="risk-score none">no signal</span></div>' +
        '<div class="risk-held">Pulse held — no member country of this region has a posture reading yet, so there is no score to show. Absent, not zero.</div>';
    } else {
      h += '<div class="risk-score-row"><span class="risk-score ' + esc(p.band || 'none') + '">' + p.score + '</span>' +
        '<span class="risk-band">' + esc((p.band || '').toUpperCase()) + ' · / 100' + (p.status ? '<br>worst posture: ' + esc(p.status) : '') + '</span></div>';
    }
    if (p.topSignal && p.topSignal.title) {
      h += '<div class="risk-sec">Top driver</div><div class="risk-signal">' +
        (p.topSignal.score != null ? '<span class="risk-sscore">' + Math.round(p.topSignal.score) + '</span>' : '') +
        esc(p.topSignal.title) + '</div>';
    }
    const chokes = page && page.chokepoints ? page.chokepoints.length : null;
    const alerts = page && page.alerts ? page.alerts.length : null;
    h += '<div class="density-row"><span>Chokepoints inside</span><span class="mono">' + fmtN(chokes) + '</span></div>' +
      '<div class="density-row"><span>Active region alerts</span><span class="mono">' + fmtN(alerts) + '</span></div>';
    if (p.asOf) {
      const ageH = (Date.now() - Date.parse(p.asOf)) / 3600e3;
      h += '<div class="cost-note">Pulse as of ' + esc(String(p.asOf).slice(0, 16).replace('T', ' ')) + ' · posture store rollup.</div>';
      if (ageH > 24) h += '<div class="risk-held">Held — the posture store last computed over a day ago; treat this score as stale until it recomputes.</div>';
    }
    if (el.__riskHtml !== h) { el.__riskHtml = h; el.innerHTML = h; }
  }
  async function refreshRisk() {
    if (regionMode) return;
    const v = viewScope(); if (!v) return;
    const syncPick = pickRegionSync(v);
    if (syncPick && (!risk.pick || risk.pick.region.id !== syncPick.region.id || risk.pick.basis !== syncPick.basis)) {
      risk.pick = syncPick;
    }
    renderRisk(); /* never wait on the network to show the last good pick */
    const verified = await verifyPick(v, risk.pick);
    /* A verify that resolved after the view moved belongs to the old
       view — applying it would resurrect the previous (possibly
       wrong) region over the current pick. Drop stale verifies. */
    const now = viewScope();
    const stale = !now || Math.abs(now.lat - v.lat) > 0.001 || Math.abs(now.lon - v.lon) > 0.001;
    if (!stale && verified && risk.pick && verified.region.id !== risk.pick.region.id) risk.pick = verified;
    if (risk.pick) await getRegionPage(risk.pick.region.id); /* extras: chokepoints + alerts for the tile */
    renderRisk();
  }

  /* ================= region mode (regions.js hook) ================= */
  let regionMode = false;
  function setRegionMode(on) {
    regionMode = !!on;
    for (const id of ['tile-board-media', 'tile-board-risk']) {
      const sh = $(id); if (sh) sh.style.display = on ? 'none' : '';
    }
    /* tiles.js re-runs its layout on window resize — use its own path
       so the surviving tiles reflow into the freed (or re-taken) side. */
    window.dispatchEvent(new Event('resize'));
    if (!on) { media.sig = null; refreshMedia(); refreshRisk(); }
  }

  /* ================= boot + cadence ================= */
  function refreshAll() { refreshMedia(); refreshRisk(); }
  function boot() {
    const map = window.__boardMap;
    if (!map) { setTimeout(boot, 400); return; }
    let deb = null;
    map.on('moveend', () => { clearTimeout(deb); deb = setTimeout(refreshAll, 500); });
    refreshAll();
    /* Light sync tick: signatures inside the refreshes make this cheap —
       it exists so board switches and the regions module's own 120 s
       pulse refresh reach the tiles without a map gesture. */
    setInterval(refreshAll, 15000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CIBoardTiles = { setRegionMode, refresh: refreshAll };
})();
