// ============================================================================
// HOMEPAGE — Central Intelligence ⇄ Finance Terminal (2026-12-28 rebuild)
// ============================================================================
//
// Joshua's Dec 28, 2026 homepage pivot: the old library homepage content
// is stripped whole and replaced with a two-product homepage that mirrors
// the approved copy deck (~/workspace/research_notes/
// homepage-copy-deck-2026-12-28.md) section for section — S1 hero through
// S13 closer, in both toggle states, from ONE component tree driven by a
// `view` prop. The homepage background, the dock, and the scroll
// foundation (including the .env-arrival runway and the GSAP arrival
// choreography in Home, which targets .hero / .hero-copy / .hero-orb)
// are untouched: this file renders content only, inside the hero
// structure those hooks expect.
//
// Toggle: a compact sticky mini-flip at the very top of the page
// (pass 2, Joshua Dec 28: "way way smaller" — icon + short label,
// ~32px tall). State resolves from ?view=terminal, then localStorage,
// then Central Intelligence; flipping it rewrites the URL
// (replaceState, shareable) and localStorage.
//
// Live data honesty: the S2 preview is a framed tile carrying a REAL
// screenshot of the actual system (pass 2 — the launch-tile pattern:
// a miniature of the product, the whole tile clicks through to the
// demo), captioned as a screenshot / published snapshot — never a
// fake live embed. S5 pulse cards paint from the published snapshot,
// then swap atomically to the read-only public feed when a complete
// feed arrives (mapFeedPulse, below). No number is rendered that was
// not verified against the system record; no synthetic or placeholder
// data is ever drawn.
//
// Revamp (2026-12-30): the page sells the shipped system — regions,
// the agent interface (MCP, 140 actions, BYOK), the strategy
// workshop, the crossover surfaces, live TV & radio — framed through
// commuting, disaster readiness, safety, and staying connected.
// The gap assessment's overstatements are fixed (filings since 2001,
// honest demo framing, wanted counts, no macOS parity claim), and
// the resource pages were merged into one set the same night: the
// footer below points at that single set and omits the homepage's
// own Dashboard link, per the site-wide footer rule.

import { useEffect, useState } from "react";

const PULSE_AS_OF = "Published pulse · Dec 29, 2026 · store as of 6:50 PM ET";

/* S5 live pulse — the baked CI cards in VIEWS are the first paint and
   the permanent fallback. After paint, this page polls the same
   read-only public feed the demo uses (fixed contract:
   { generatedAt, storeStamp, pulse: { topSignals[], instability,
   chokepoints[], disruptedCount }, alerts[] }) and swaps the CI
   cards in place when a complete, valid feed arrives. The swap is one
   atomic state set built entirely from the new feed — no partial
   update, no flicker — and any failure (offline, malformed, a missing
   field) leaves the baked snapshot exactly as published. */
const FEED_URL = "https://raw.githubusercontent.com/Joshuv-AI/antarctic-labs/feed/public-feed.json";
// Pro checkout (buyer-journey F-1, 2026-12-30): the Stripe payment link
// for Antarctic Labs Pro. Its checkout carries metadata
// product=crucix-pro and redirects after payment to /pro/claim.
const PRO_PAYMENT_LINK = "https://buy.stripe.com/14A14m9pBfOA2VI7UG4gg00";

function feedTimeET(v) {
  try {
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    return d.toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch (e) {
    return String(v);
  }
}
function feedItem(s) {
  if (!s || typeof s !== "object") return null;
  const title = s.title || s.headline;
  const source = s.source || s.domain;
  if (typeof title !== "string" || typeof source !== "string") return null;
  return {
    title,
    source,
    place: typeof s.place === "string" ? s.place : "",
    age: typeof s.age === "string" ? s.age : "",
  };
}
function feedRow(r) {
  if (!r || typeof r !== "object") return null;
  const label = r.label || r.country || r.name;
  const score =
    typeof r.score === "number" ? r.score : typeof r.events24h === "number" ? r.events24h : typeof r.events === "number" ? r.events : typeof r.count === "number" ? r.count : null;
  if (typeof label !== "string" || score === null) return null;
  return { label, score, trend: typeof r.trend === "string" ? r.trend : "—" };
}
function feedCompositeTop(inst) {
  const ct = inst && inst.compositeTop;
  const list = Array.isArray(ct) ? ct : ct && typeof ct === "object" ? [ct] : [];
  return list
    .map((r) => {
      if (!r || typeof r !== "object" || typeof r.score !== "number") return null;
      const country = r.country || r.label || r.name;
      return typeof country === "string" ? { country, score: r.score } : null;
    })
    .filter((x) => x && x.score > 0)
    .sort((a, b) => b.score - a.score);
}
/* Returns { cards, asOf } built wholly from the feed, or null if the
   feed is missing anything a card needs — all four cards swap together
   or not at all. */
function mapFeedPulse(feed) {
  try {
    if (!feed || typeof feed !== "object" || !feed.pulse) return null;
    const pulse = feed.pulse;
    const baked = {};
    VIEWS.ci.pulse.forEach((c) => {
      baked[c.title] = c;
    });
    if (!Array.isArray(pulse.topSignals)) return null;
    const sigItems = pulse.topSignals.map(feedItem).filter(Boolean).slice(0, 4);
    if (!sigItems.length) return null;
    const inst = pulse.instability;
    if (!inst || !Array.isArray(inst.reporting)) return null;
    const repRows = inst.reporting.map(feedRow).filter(Boolean).slice(0, 4);
    if (!repRows.length) return null;
    const withRep = typeof inst.countriesWithReporting === "number" ? inst.countriesWithReporting : repRows.length;
    const tracked = typeof inst.countriesTracked === "number" ? inst.countriesTracked : "—";
    let instSummary = `${withRep} of ${tracked} countries have any reporting in this snapshot — ranked here by reported events in the last 24 hours.`;
    const comp = feedCompositeTop(inst);
    if (comp.length === 1) instSummary += ` One country registers on the fused index: ${comp[0].country}, at ${comp[0].score} of 100.`;
    else if (comp.length > 1)
      instSummary += ` ${comp.length} countries register on the fused index; highest: ${comp[0].country}, at ${comp[0].score} of 100.`;
    else instSummary += " No country currently registers on the fused index.";
    const instNote =
      "Bars show raw 24-hour reporting volume — the material the index fuses. The fused composite itself (0–100, from 6 signals per country: conflict, unrest, tempo, force movements, economic stress, official statements) is published with this feed. The full ranked list publishes in the demo the moment a country clears the threshold.";
    if (!Array.isArray(pulse.chokepoints)) return null;
    const chokeRows = pulse.chokepoints.map(feedRow).filter(Boolean).slice(0, 4);
    if (!chokeRows.length) return null;
    const chokeTotal = typeof pulse.chokepointsTotal === "number" ? pulse.chokepointsTotal : 13;
    const disrupted = typeof pulse.disruptedCount === "number" ? pulse.disruptedCount : 0;
    const chokeSummary = disrupted === 0 ? `0 of ${chokeTotal} disrupted — every strait on watch` : `${disrupted} of ${chokeTotal} disrupted`;
    const chokeNote =
      "Disruption scores computed by the chokepoints panel over the current store: warnings, shipping disruptions, and 7-day incident volume in radius. Crossings appear only where a real vessel layer covers the water — no coverage, no invented count.";
    const rawAlerts = Array.isArray(pulse.alerts) ? pulse.alerts : feed.alerts;
    if (!Array.isArray(rawAlerts)) return null;
    const alertItems = rawAlerts.map(feedItem).filter(Boolean).slice(0, 4);
    const gate = typeof pulse.alertGate === "number" ? pulse.alertGate : 70;
    const highest = typeof pulse.highestScore === "number" ? pulse.highestScore : null;
    const watchItems = Array.isArray(pulse.alertWatch)
      ? pulse.alertWatch.map(feedItem).filter(Boolean).slice(0, 4)
      : [];
    const alertsCard = alertItems.length
      ? {
          ...baked["Alerts"],
          kind: "signals",
          items: alertItems,
          note: `Stories that cleared the alert gate — score ${gate} and above, deduplicated by story — in the latest published feed.`,
        }
      : watchItems.length
        ? {
            ...baked["Alerts"],
            kind: "signals",
            items: watchItems,
            note: `No story has cleared the ${gate} gate in this feed yet${highest !== null ? ` — the highest current signal scores ${highest}` : ""}. These are the closest signals to the gate, live from the same feed; the lane promotes a story the moment it clears ${gate}.`,
          }
        : {
            ...baked["Alerts"],
            kind: "state",
            state:
              "No story has cleared the gate in the latest published feed — the gate is 70. The lane publishes in the demo the moment a story clears 70.",
          };
    /* Card 2 is the regional pulse when the feed carries it (v2):
       29 curated regions scored live — dense every cycle, unlike the
       instability reporting list, which can sit near-empty for days.
       The instability mapping below remains the fallback for a v1
       feed. */
    let secondCard;
    if (Array.isArray(pulse.regions) && pulse.regions.length) {
      const regionRows = pulse.regions.map(feedRow).filter(Boolean).slice(0, 6);
      if (!regionRows.length) return null;
      const total = typeof pulse.regionsTotal === "number" ? pulse.regionsTotal : regionRows.length;
      const hot = typeof pulse.regionsHot === "number" ? pulse.regionsHot : regionRows.filter((r) => r.score >= 50).length;
      secondCard = {
        icon: "shield",
        title: "Regional pulse",
        kind: "bars",
        summary: `${total} regions scored from the live store — ${hot} at elevated or above right now.`,
        rows: regionRows,
        note: "Each region's pulse fuses its stories, events, and posture in the live store, scored 0–100. The full region pages — pulse, top signals, and what changed — are in the demo.",
      };
    } else {
      secondCard = { ...baked["Instability index"], summary: instSummary, rows: repRows, note: instNote };
    }
    const cards = [
      { ...baked["Top signals"], items: sigItems },
      secondCard,
      { ...baked["Maritime chokepoints"], summary: chokeSummary, rows: chokeRows, note: chokeNote },
      alertsCard,
    ];
    const asOf =
      "Live pulse · feed " +
      feedTimeET(feed.generatedAt) +
      (feed.storeStamp ? " · store as of " + feedTimeET(feed.storeStamp) : "");
    return { cards, asOf };
  } catch (e) {
    return null;
  }
}


/* Terminal live pulse (feed v2): the same published feed carries a
   terminal section — stress gauges, world indices, the Treasury curve,
   and the market-moving wire, all read from the terminal's own live
   endpoints by the publisher. Returns { cards, asOf } or null; any
   gap leaves the baked snapshot cards in place. */
function mapFeedTerminal(feed) {
  try {
    const t = feed && feed.terminal;
    if (!t || typeof t !== "object") return null;
    const baked = {};
    VIEWS.terminal.pulse.forEach((c) => {
      baked[c.title] = c;
    });
    const stressRow = (r) => {
      if (!r || typeof r.label !== "string" || typeof r.value !== "string") return null;
      return {
        label: r.label,
        value: r.value,
        change: typeof r.change === "string" ? r.change : "",
        up: r.up !== false,
      };
    };
    if (!Array.isArray(t.stress) || !Array.isArray(t.indices) || !Array.isArray(t.curve)) return null;
    const stressRows = t.stress.map(stressRow).filter(Boolean);
    const indexRows = t.indices.map(stressRow).filter(Boolean);
    const curveRows = t.curve.map(stressRow).filter(Boolean);
    if (!stressRows.length || !indexRows.length || !curveRows.length) return null;
    const wireItems = Array.isArray(t.wire) ? t.wire.map(feedItem).filter(Boolean).slice(0, 4) : [];
    // The wire is intermittent by nature (the market lane can be
    // quiet for hours); an empty wire must not hold the other three
    // live cards hostage. When the feed carries no market items, the
    // wire card keeps its baked snapshot — whose note dates it as a
    // snapshot — while stress, indices and curve still swap live.
    const delayNote = "Delayed data is labeled with its delay, everywhere it appears.";
    const cards = [
      {
        ...baked["Stress strip"],
        rows: stressRows,
        note: "The five gauges that price the world's mood — live from the terminal's quote lane (Yahoo Finance, delayed ~15 min). " + delayNote,
      },
      {
        ...baked["World indices"],
        rows: indexRows,
        note:
          "The biggest movers among 15 world indices right now — live from the terminal's indices lane (Yahoo Finance, delayed ~15 min; daily bars end-of-day). " +
          delayNote,
      },
      {
        ...baked["Yield curve"],
        rows: curveRows,
        note: `The official Treasury par curve${t.curveAsOf ? ", dated " + t.curveAsOf : ""}, straight from the source — published daily by the Treasury, so the curve is dated, not live.`,
      },
      wireItems.length
        ? {
            ...baked["Market-moving wire"],
            items: wireItems,
            note: "The terminal's market wire — the shared feed filtered to market-moving stories (markets, the Fed, inflation, earnings, energy, crypto), scored and deduplicated by story: the same lane the terminal's own news desk reads.",
          }
        : baked["Market-moving wire"],
    ];
    const asOf =
      "Live pulse · feed " +
      feedTimeET(feed.generatedAt) +
      (feed.storeStamp ? " · store as of " + feedTimeET(feed.storeStamp) : "");
    return { cards, asOf };
  } catch (e) {
    return null;
  }
}

// Pass 3 (Joshua Dec 29): line icons for the S5 indicator cards and the
// S6b feature tiles — inline SVG, stroke style, decorative only.
const HP_ICON_PATHS = {
  signals: (<><path d="M4 5h13v13a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2z" /><path d="M17 9h2.2A.8.8 0 0 1 20 9.8V17a2 2 0 0 1-2 2" /><path d="M7.5 9h6M7.5 12.5h6M7.5 16h3.5" /></>),
  shield: (<><path d="M12 3l7 2.8v5.4c0 4.4-2.9 7.7-7 9.8-4.1-2.1-7-5.4-7-9.8V5.8z" /><path d="M12 8v4.2M12 15.4h.01" /></>),
  anchor: (<><circle cx="12" cy="5" r="2.6" /><path d="M12 7.6V21M5 12.5H2.5a9.5 9.5 0 0 0 19 0H19M7.5 21h9" /></>),
  bell: (<><path d="M18 8.5a6 6 0 1 0-12 0c0 6.5-2.7 7.8-2.7 7.8h17.4S18 15 18 8.5" /><path d="M10.4 20a1.9 1.9 0 0 0 3.2 0" /></>),
  gauge: (<><path d="M4.5 19a9 9 0 1 1 15 0" /><path d="M12 14l4.2-4.7" /><circle cx="12" cy="14" r="1.1" /></>),
  chart: (<><path d="M3.5 3.5V20.5h17" /><path d="M7.5 15l3.8-4.8 3 2.8 4.7-6.2" /></>),
  curve: (<><path d="M3.5 3.5V20.5h17" /><path d="M7 17.5c2.8 0 4-1.2 5.8-3.8 1.6-2.3 3-3.4 5.2-3.7" /></>),
  radio: (<><circle cx="12" cy="12" r="1.8" /><path d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.6 18.4a9.6 9.6 0 0 1 0-12.8M18.4 5.6a9.6 9.6 0 0 1 0 12.8" /></>),
  target: (<><circle cx="12" cy="12" r="8.6" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1" /></>),
  inbound: (<><path d="M4 4l5.5 5.5M20 4l-5.5 5.5M4 20l5.5-5.5M20 20l-5.5-5.5" /><path d="M4 9.5V4h5.5M14.5 4H20v5.5M20 14.5v5.5h-5.5M9.5 20H4v-5.5" /></>),
  camera: (<><path d="M22 18.5a1.8 1.8 0 0 1-1.8 1.8H3.8A1.8 1.8 0 0 1 2 18.5v-11A1.8 1.8 0 0 1 3.8 5.7h3.6l1.9-3h5.4l1.9 3h3.6A1.8 1.8 0 0 1 22 7.5z" /><circle cx="12" cy="13" r="3.8" /></>),
  orbit: (<><circle cx="12" cy="12" r="3.2" /><path d="M20.4 8.2c1.1.6 1.6 1.3 1.6 2.1 0 2.6-4.5 4.7-10 4.7S2 13 2 10.3c0-.8.5-1.5 1.6-2.1" /><path d="M19.5 4.8l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" /></>),
  plug: (<><path d="M9 6.5V3M15 6.5V3M6.5 6.5h11V11a5.5 5.5 0 0 1-11 0z" /><path d="M12 16.5V21" /></>),
  badge: (<><circle cx="12" cy="12" r="8.8" /><path d="M8.4 12.6l2.5 2.5 4.7-5.6" /></>),
  checks: (<><path d="M10 6h10.5M10 12h10.5M10 18h10.5" /><path d="M3.2 6.2l1.1 1.1 2-2.2M3.2 12.2l1.1 1.1 2-2.2M3.2 18.2l1.1 1.1 2-2.2" /></>),
  layers: (<><path d="M12 3l9.2 4.8L12 12.6 2.8 7.8z" /><path d="M3.4 12.6L12 17l8.6-4.4M3.4 16.8L12 21.2l8.6-4.4" /></>),
  file: (<><path d="M13.5 3H6.2A1.9 1.9 0 0 0 4.3 4.9v14.2A1.9 1.9 0 0 0 6.2 21h11.6a1.9 1.9 0 0 0 1.9-1.9V9.2z" /><path d="M13.5 3v6.2h6.2M8.8 13.2h6.4M8.8 16.8h6.4" /></>),
  bars: (<><path d="M6 20.2v-5.8M12 20.2V6M18 20.2v-8.6" /><path d="M3 20.2h18" /></>),
  landmark: (<><path d="M3 21h18" /><path d="M5.5 21v-9.5M9.8 21v-9.5M14.2 21v-9.5M18.5 21v-9.5" /><path d="M2.5 11.5L12 3.5l9.5 8z" /></>),
};

function HpIcon({ name }) {
  return (
    <svg
      className="hp-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {HP_ICON_PATHS[name] || HP_ICON_PATHS.signals}
    </svg>
  );
}

const VIEWS = {
  ci: {
    id: "ci",
    hero: {
      eyebrow: "Free live intelligence dashboard · Live now",
      titleLines: ["Real-time intelligence,", "built for the field."],
      sub: "By the time it is news, you already knew.",
      micro: "Free · No signup · Loads in seconds",
      primaryCta: "Launch the live demo",
      secondaryCta: "Download for desktop — Free",
      stats: [
        ["44", "Source adapters"],
        ["626", "News & OSINT feeds"],
        ["26,869", "Public cameras"],
        ["66,101", "Infrastructure points"],
      ],
    },
    preview: {
      eyebrow: "The map is the product",
      heading: "One live map. Every signal that matters, already moving.",
      body: "Conflicts, vessels, aircraft, fires, outages, cameras, and infrastructure render as the page loads — on a globe you can spin, inside 29 curated regions, and on local boards dropped anywhere on Earth. Nothing to configure first. This preview is a published snapshot of the real system; the demo opens the same system in your browser — snapshot first, then a read-only live feed refreshes it through the day. Nothing you do in it is saved.",
      frameLabel: "Central Intelligence — published snapshot · Screenshot",
      tileHeader: "Dashboard snapshot — open the live map",
      img: "/home-ci-preview.jpg",
      imgAlt:
        "Screenshot of the real Central Intelligence system: the global situational map with event clusters, the intel feed, live sources, and the signal index.",
      caption:
        "Screenshot of the real system — a published snapshot, Dec 29, 2026. The demo is the same system in your browser: read-only, refreshed through the day.",
      bigLine:
        "Built to be used in the field, day to day, in transit — not just at a desk.",
      chips: ["Regions", "Local boards", "Live TV & radio", "Time scrubber"],
      cta: "Open the full demo →",
    },
    what: {
      heading: "What is Central Intelligence?",
      body: "Central Intelligence is a free, live intelligence dashboard that streams 626 news and OSINT feeds from dozens of attributed sources onto one live map — organized into 29 curated regions with a live pulse, so you start from the part of the world you care about and drill down to a street. It fuses geopolitics, movement, infrastructure, weather, energy, and cyber signals, and correlates them so converging events surface before the headlines do. Every figure is sourced. Every score shows its working.",
      audience:
        "Built for the day in front of you: the commute, the trip, storm season, the family asking if everyone is okay — and for the analysts, journalists, and operators who track places for a living.",
    },
    routes: [
      {
        tag: "The commute",
        title: "What is on my way?",
        body: "Roads, hazards, incidents, and transit departures for the route you are actually taking — plus a safer-route option that scores what is happening on each alternative and says why it picked the one it did.",
      },
      {
        tag: "Before it lands",
        title: "What is heading toward this place?",
        body: "Storms, fires, outages, and disruptions 100 to 1,500 km out, with the mechanism and the time horizon — the readiness view: what to watch and what to prepare, before it is inside your circle.",
      },
      {
        tag: "People & places",
        title: "Is everyone okay over there?",
        body: "Watch the places that matter — home, family, the office, the road between them — in one view. Alerts are visible free; on Pro they are delivered to you, so the news reaches you instead of waiting for you to check.",
      },
    ],
    pulseIntro:
      "Four of the signals Central Intelligence watches around the clock, published as a live pulse.",
    pulse: [
      {
        icon: "signals",
        title: "Top signals",
        kind: "signals",
        items: [
          { title: "Flood Warning — Jones, NC; Lenoir, NC", source: "National Weather Service", place: "Jones, NC; Lenoir, NC", age: "6h" },
          { title: "Flood Warning — Culpeper, VA; Fauquier, VA", source: "National Weather Service", place: "Culpeper, VA; Fauquier, VA", age: "6h" },
          { title: "Flood Warning — Baker, FL; Nassau, FL +1 more areas", source: "National Weather Service", place: "Baker, FL; Nassau, FL; Charlton, GA", age: "6h" },
          { title: "Heavy Freezing Spray Warning — Bristol Bay from Port Heiden to Cape Chichagof out to 15 NM", source: "National Weather Service", place: "Bristol Bay from Port Heiden to Cape Chichagof out to 15 NM", age: "8h" },
        ],
        note: "The highest-scored stories in the fused store when this pulse was published — headline, source, and age exactly as the store carries them.",
      },
      {
        icon: "shield",
        title: "Instability index",
        kind: "bars",
        summary:
          "4 of 190 countries have any reporting in this snapshot — ranked here by reported events in the last 24 hours. One country registers on the fused index: Cuba, at 24 of 100, inside the low band and below the moderate line.",
        rows: [
          { label: "Cuba", score: 3, trend: "—" },
          { label: "Mexico", score: 2, trend: "—" },
          { label: "Poland", score: 1, trend: "—" },
          { label: "United States", score: 1, trend: "—" },
        ],
        note: "Bars show raw 24-hour reporting volume — the material the index fuses. The fused composite itself (0–100, from 6 signals per country: conflict, unrest, tempo, force movements, economic stress, official statements) scores Cuba 24 and every other country 0; the only nonzero inputs anywhere in the store are Cuba's 3 conflict points and their 24-hour tempo. The full ranked list publishes in the demo the moment a country clears the threshold.",
      },
      {
        icon: "anchor",
        title: "Maritime chokepoints",
        kind: "bars",
        summary: "0 of 13 disrupted — every strait on watch",
        rows: [
          { label: "Bab el-Mandeb", score: 20, trend: "—" },
          { label: "Bosphorus", score: 20, trend: "—" },
          { label: "Danish Straits", score: 20, trend: "—" },
          { label: "Dover Strait", score: 20, trend: "—" },
        ],
        note: "Disruption scores computed by the chokepoints panel over the current store: every strait sits at 20 on 7-day incident volume alone (Kerch Strait 845 incidents, Dover Strait 756, Strait of Gibraltar 707) with zero current warnings and zero shipping disruptions in radius. Crossings appear only where a real vessel layer covers the water — no coverage, no invented count.",
      },
      {
        icon: "bell",
        title: "Alerts",
        kind: "state",
        body: "Convergence and high-score stories that cleared the alert gate — score 70 and above, deduplicated by story.",
        state:
          "No story has cleared the gate in this snapshot — the gate is 70 and the highest fused story sits at 68. Closest to it: Flood Warning — Jones, NC; Lenoir, NC (68), Flood Warning — Culpeper, VA; Fauquier, VA (67), and Flood Warning — Baker, FL; Nassau, FL (66), all National Weather Service. The lane publishes in the demo the moment a story clears 70.",
      },
    ],
    pulseFootnote:
      "Enable JavaScript to refresh — the published pulse remains available without it.",
    correlation: {
      heading: "How does Central Intelligence correlate signals?",
      intro:
        "It puts every layer on one surface so geopolitics, movement, infrastructure, markets, weather, and cyber can explain each other. Anyone can collect feeds. Seeing them move together — on the globe, and at street level — is the difference.",
      cards: [
        {
          kicker: "Geopolitics + movement + ground truth",
          headline: "The story has a map. The map has your street.",
          signals: [
            ["RISK", "Country risk, sanctions, escalation, official alerts, and news velocity show where pressure is rising."],
            ["MOVEMENT", "Ships, flights, trains, and transit show whether that pressure can actually move."],
            ["GROUND", "Roads, cameras, gauges, and infrastructure inventory show what is true on the ground, right now."],
            ["EFFECT", "Inbound forces are tracked to the circle they will land in, with mechanism and horizon."],
          ],
          line: "The edge is seeing pressure, path, and ground truth together — before it becomes a consensus note.",
          chips: ["Country risk", "Sanctions", "Live movement", "Local boards"],
        },
        {
          kicker: "Regions + pulse + your own ground",
          headline: "Start from a region. Drill to a street.",
          signals: [
            ["REGION", "29 curated geopolitical regions, each with a live pulse in the picker and a page of its own — a watch list with a shape, not a pile of boards."],
            ["PULSE", "Every region carries its reporting volume, instability, and posture, computed from the same fused store. Nothing is separately sourced."],
            ["YOURS", "Draw and name your own region — a county, a corridor, a coastline — and the system watches it like a curated one."],
            ["STREET", "Under each region, daughter boards resolve any point at a 100 km radius, and the inbound layer tracks what is bearing in on it."],
          ],
          line: "Global tools stop at the country. Life happens inside a region, on a street.",
          chips: ["29 regions", "Live pulse", "Region pages", "Custom regions"],
        },
        {
          kicker: "Forecasts + grading + learning",
          headline: "Calls you can check.",
          signals: [
            ["CALL", "Dated forecasts with a number, a basis, and a falsifier. No vibes, no retroactive edits."],
            ["MARKET", "Platform odds shown next to the call — separately labeled, never blended into it."],
            ["GRADE", "Every call is graded at its horizon: caught, partial, or missed. The grade is kept."],
            ["LEARN", "Grades re-weight the sources. Reliable sources rise. Loud sources that miss, fall."],
          ],
          line: "A forecast nobody grades is marketing. Ours keep score — 2,354 outcomes graded and counting.",
          chips: ["System forecasts", "Prediction ledger", "Source reliability", "Learning layer"],
        },
        {
          kicker: "Infrastructure + cables + cameras",
          headline: "The break becomes a cascade — visibly.",
          signals: [
            ["CABLE", "735 subsea cables, landing points, pipelines, and chokepoints, mapped together."],
            ["OUTAGE", "Internet outage signals by country show whether a physical fault is becoming a digital one."],
            ["CAMERA", "26,869 public cameras. Click one and see the place, not just a dot for it."],
            ["PLANT", "34,936 power plants, interconnectors, and grids show who loses power, and who loses fallback, first."],
          ],
          line: "Damage matters when redundancy, routes, and exposure line up on the same screen.",
          chips: ["Subsea cables", "Outages", "Live cameras", "Power infrastructure"],
        },
      ],
      bridge:
        "Not a list of feeds. A correlation surface: when three systems move together, the map makes it visible ↓",
    },
    counts: [
      ["Live source adapters", "44"],
      ["News & OSINT feeds, live", "626"],
      ["Feeds catalogued", "1,333"],
      ["Public cameras", "26,869"],
      ["Television channels", "10,150"],
      ["Radio stations", "39,505"],
      ["Infrastructure points", "66,101"],
      ["Entities resolved", "93,440"],
      ["Ports mapped", "14,807"],
      ["Airports mapped", "5,287"],
      ["Universities mapped", "13,921"],
      ["Landmarks mapped", "39,701"],
      ["Power plants", "34,936"],
      ["Subsea cables", "735"],
      ["Chokepoints scored", "13"],
      ["Curated regions", "29"],
      ["Satellites tracked", "96"],
      ["Ground stations", "4,653"],
      ["Most-wanted records", "770 · 51 with a known country"],
      ["Graded forecast outcomes", "2,354"],
      ["System forecasts, live now", "7"],
    ],
    tiles: [
      {
        icon: "layers",
        title: "Regions, not random boards",
        body: "29 curated regions — each with a live pulse, a page of its own, and alerts delivered on Pro. Draw and name your own and it is watched the same way. Daughter boards are the street-level tier underneath.",
      },
      {
        icon: "radio",
        title: "TV & radio, live on the map",
        body: "10,150 television channels and 39,505 radio stations that follow the part of the map you are looking at — the local word, from the place itself, beside the data about it.",
      },
      {
        icon: "camera",
        title: "Public cameras",
        body: "26,869 public cameras across 17 networks, zoom-gated so the map stays readable — click one and see the place, not just a dot for it.",
      },
      {
        icon: "inbound",
        title: "One system, two desks",
        body: "The intelligence board and the Finance Terminal share one watchlist, merged country pages, a market clock covering 21 exchanges, a ⌘K command bar, and layouts you can share. Watch a country, get its markets; watch a ticker, light up its country.",
      },
      {
        icon: "target",
        title: "Never a blank map",
        body: "Zoom to street detail anywhere on Earth without entering a board first — and a jump never lands on void: a world basemap sits under every board, and the view holds until the destination can paint.",
      },
      {
        icon: "badge",
        title: "Forecasts you can grade",
        body: "Dated forecasts with a probability, a documented basis, a falsifier, and a hard horizon date. Every call is graded at its horizon — 2,354 outcomes and counting.",
      },
    ],
    depth: [
      {
        title: "Layers & sources",
        items: [
          "14 feed packs: wires, US, Europe, Africa, Asia, Latin America, Middle East, economics, intelligence, tech, science, cyber, health, maritime",
          "Every feed carries a tier, a class, and a language — and every event carries a grade with the working shown: corroborators, cluster, connections, timeline",
          "Conflict, seismic, fire, weather, space weather, disease, and relief lanes run alongside the news wire, not underneath it",
          "Freshness is honest: every source reports fresh, stale, gated, or down — by name",
        ],
      },
      {
        title: "Regions, boards & field tools",
        items: [
          "29 curated regions with a live pulse and a page each; draw and name your own region and it is watched like a curated one",
          "Navigation that reads the board: worldwide search, multi-stop routes with alternates and maneuvers, and a safer-route option that scores hazards on each alternative. A SAFEST option is in build — it scores known cameras and sightlines too, and states plainly what it could not avoid",
          "Field planner, geo-anchored markup, and Pin Anything — pins survive a restart",
          "Location debrief covers 80 km plus state and country context; weather surfaces only when it is severe",
        ],
      },
      {
        title: "Forecasts, predictions & learning",
        items: [
          "Platform odds from prediction markets are a reference column — never blended with the system call",
          "The divergence between the call and the market is itself the readable signal",
        ],
      },
      {
        title: "Movement, cameras & space",
        items: [
          "Baltic vessel traffic live today; chokepoint crossings shown only where a real vessel layer covers the water",
          "Transit and rail in one model, live and scheduled clearly labeled apart — stop-level departures are live where a real-time feed covers the network (Orlando's LYNX today) and read as scheduled everywhere else",
          "An off-grid mesh layer (LoRa) is built and simulation-tested: plain-language messages become placed reports other nodes confirm or deny, and signed sweeps can refresh an offline board. Physical-radio proof is still owed, and the product says so",
        ],
      },
      {
        title: "The wider world",
        items: [
          "Humanitarian, displacement, and relief layers alongside the conflict picture",
          "Worldwide most-wanted: 770 records from eight agency lists — 51 carry a last known country",
          "102 humanitarian camps and 39,701 landmarks sit in the same catalogs as the conflict picture",
          "Heritage sites, archaeology, shipwrecks, trails, and parks — the ground has a history, and it is on the map",
          "A 259-country factbook wired into place briefs, not bolted on beside them",
        ],
      },
    ],
    agent: {
      eyebrow: "For operators & agents",
      heading: "The agent operates it. Your agent can too.",
      body: "Most dashboards give you a copilot that points at buttons. Central Intelligence is run by its agent: it refreshes sources on demand, queries the fused store, stages articles, video, and data in the conversation, and mutates watchlists, boards, and configuration — every change logged and reversible — while you watch, or while you talk. And the same system is open to your own agent: 140 actions in one registry, published as an MCP server. Bring your own key and the chat runs on your model, on your machine — our servers never see your keys.",
      example: [
        "> What is converging on Sanford in the next 48 hours?",
        "— Inbound layer: two systems inside 500 km, mechanisms and horizons attached.",
        "— Board refreshed: roads, cameras, outages, movement.",
      ],
      bullets: [
        "140 actions in one registry — the same actions drive the interface, the built-in agent, and your agent over MCP",
        "Free: 67 read-only MCP tools. Pro: the full action set",
        "Bring your own key: your model, your machine — keys never leave it, and inference costs us nothing to pass on",
        "Destructive actions preview first and ask; every token is revocable and every action audit-logged",
        "Local-first: zero telemetry, no account required for the free system",
      ],
    },
    pricing: {
      heading: "Free is the observatory. Pro is the operations room.",
      intro:
        "The dashboard is free — the full globe, the boards, every layer except the gated decision layer. No signup, no trial clock. Pro adds the operator.",
      freeItems: [
        "Full globe + local boards",
        "All map layers except the Pro decision layer",
        "Place debriefs, instability scores, chokepoints, cables",
        "Region alerts on the dashboard — watch any region free",
        "67 read-only agent tools over MCP — and every table exports as CSV or JSON",
      ],
      proItems: [
        "Agent operation — the agent runs the system with you, in conversation",
        "Delivered region alerts — push and webhook, not just on-screen",
        "Full agent access — all 140 actions over MCP",
        "Unlimited daughter boards + inbound-effects layer",
        "Forecasts, predictions desk, scheduled digests, and the full Energy Complex",
        "2 desktop keys (Windows)",
      ],
      under:
        "Pro pays for the feeds and the compute. The map stays free because a map everyone can check is worth more than a map nobody can.",
    },
    faqIntro:
      "Twelve straight answers on price, data, alerts, and access. The short version: the dashboard costs $0, needs no account, and the desktop app runs on your own machine.",
    faqs: [
      ["Is Central Intelligence really free?", "Yes. The live map costs $0 with no signup and no trial clock: the full globe, local boards, place debriefs, breaking alerts, and monitoring surfaces. Pro adds the decision layer — agent operation, delivered alerts, unlimited boards, forecasts and digests, and the full energy panel. No ads. On the desktop app, no account means there is no user data to sell."],
      ["What is a global intelligence dashboard?", "A single live view that fuses signals most tools keep separate: conflict events, ship and aircraft tracking, shipping chokepoints, satellites, subsea cables, pipelines, cameras, and cyber threats — on one real-time map, with scoring and briefs on top. Central Intelligence is a free one — that also works at street level."],
      ["Where does the data come from?", "From dozens of attributed public sources, named on every panel: GDELT for conflict and headlines, USGS and EMSC for seismic, NASA FIRMS for fires, OpenSky and ADS-B sources for aircraft, Digitraffic for Baltic vessels, CISA for known exploited vulnerabilities, IODA for outages, OFAC for sanctions — plus 626 curated news feeds in 14 packs. Every panel cites its sources and timestamps inline."],
      ["Can I watch chokepoints like Hormuz or Bab el-Mandeb in real time?", "You can watch all 13 scored chokepoints, with disruption scores built from warnings, incidents, and war-zone status. Vessel crossings are shown only where a real vessel layer covers that water today — currently the Baltic — and the panel says so plainly where coverage does not exist yet. A score never invents a ship count."],
      ["Can my own AI agent use it?", "Yes — that is what the registry is for. The system publishes 140 actions through an MCP server: connect your own agent or model and it can drive the board, the watchlists, and the terminal on your keys and your tokens, which never pass through our servers. The free tier includes 67 read-only tools; Pro unlocks the full set. Chat inside the desktop app is bring-your-own-key too — your key stays on your machine."],
      ["Why should I trust an alert?", "Because an alert has to clear a fixed gate. It fires on fused stories scoring 70 or above, deduplicated by story so the same event cannot spam you twice, with surge detection per source on top. Every alert links the evidence it fired on — corroborators, sources, and timeline — so you can check it in one click."],
      ["Can I use it in the field, or only at a desk?", "It was built for the field first. Daughter boards, the field planner, markup, pins, and location debriefs exist for someone who is moving: what is around you, what is bearing in, what changed while you traveled. The desktop app is the full system; the web demo runs anywhere a browser does."],
      ["What is a region?", "The primary way the map is organized: 29 curated geopolitical regions, each with a live pulse in the picker and a page of its own — reporting volume, instability, and posture computed from the same fused store. Draw and name your own region and it is watched the same way. Under a region, daughter boards are the street-level tier: a complete local board around any point at a 100 km radius."],
      ["Do I need an account?", "No. The dashboard works instantly with no signup. An account only matters when you upgrade to Pro or want your boards and settings to follow you across devices."],
      ["Does it work on my computer?", "Yes — a native desktop app for Windows, plus the web demo in any modern browser. The desktop app is a standalone, finished application: install it, open it, and the system is live. Pro includes two desktop keys."],
      ["What does the agent actually do?", "It operates the system. Ask it about a place, a country, or a story and it refreshes the right sources, queries the fused store, stages the evidence in conversation, and rebuilds boards around your question. It can change watchlists, trackers, and board definitions — every change logged, every change reversible. You talk. It drives."],
      ["Is my activity tracked?", "On the desktop app, no. It runs locally, with no telemetry and no account required for the free system, and no cloud copy of what you looked at. The public web demo serves published snapshots — it does not build a profile of its visitors."],
    ],
    closer: {
      heading: "The map does not wait for you.",
      body: "While you read this page it kept moving: straits, hotspots, cameras, curated feeds. One of them is tomorrow's front page.",
    },
  },

  terminal: {
    id: "terminal",
    hero: {
      eyebrow: "Free live markets terminal · Live now",
      titleLines: ["Real-time markets,", "with the world attached."],
      sub: "The move has a reason. See both at once.",
      micro: "Free · No signup · Loads in seconds",
      primaryCta: "Launch the live demo",
      secondaryCta: "Download for desktop — Free",
      stats: [
        ["15", "World indices, live"],
        ["11", "Signals in every scorecard"],
        ["2001", "SEC filings searchable since"],
        ["626", "Feeds in the shared news wire"],
      ],
    },
    preview: {
      eyebrow: "The terminal is the product",
      heading: "Charts, positioning, and filings — on one screen, already populated.",
      body: "Quotes, candles, options chains with real Greeks, the Treasury curve, and a news wire that is already scored for relevance — rendered as the page loads. This preview is a published snapshot of the real terminal: the watchlist, the chart, the stress strip, and the market-moving wire. The demo opens the same terminal in your browser — snapshot first, then a read-only live feed. Nothing you do in it is saved.",
      frameLabel: "Finance Terminal — published snapshot · Screenshot",
      tileHeader: "Terminal snapshot — open the live terminal",
      img: "/home-terminal-preview.jpg",
      imgAlt:
        "Screenshot of the real Finance Terminal: the markets desk with watchlist, chart, options, market news, scorecard, and backtest panels.",
      caption:
        "Screenshot of the real system — a published snapshot, Dec 29, 2026. The demo is the same system in your browser: read-only.",
      bigLine:
        "A preparation machine: positioning, structure, and filings — the work that happens before the open.",
      chips: ["Charts", "Scorecard", "Options", "Yield curve"],
      cta: "Open the full demo →",
    },
    what: {
      heading: "What is the Finance Terminal?",
      body: "The Finance Terminal is a free markets workstation that puts price, positioning, and primary sources on one desk: full charting with indicators, an 11-signal scorecard for any symbol, options chains with implied volatility and Greeks, the official Treasury yield curve, and the filings, insider, and positioning data — SEC EDGAR, CFTC positioning, FINRA short data — built in from free public sources, and labeled honestly. It shares one news wire with Central Intelligence, so the headline arrives with its source grade attached.",
      audience:
        "Best for traders, investors, and builders who prepare properly: structure and positioning first, price in context, sources always visible.",
    },
    routes: [
      {
        tag: "The symbol",
        title: "What is the full picture on this name?",
        body: "Chart, scorecard, options structure, filings, and insider activity — one symbol, every desk, no tab hunting.",
      },
      {
        tag: "The positioning",
        title: "Who is positioned where, and how crowded is it?",
        body: "Managed-money positioning, short volume and short interest, fails-to-deliver, and 13F holders — the extremes are the signal.",
      },
      {
        tag: "The world",
        title: "What in the world moves this market today?",
        body: "Chokepoint disruption, country risk, sanctions, outages, and energy fundamentals — the geopolitical premium, made numeric, next to the instruments it moves.",
      },
    ],
    pulseIntro:
      "Four of the desks the terminal watches around the clock, published as a live pulse.",
    pulse: [
      {
        icon: "gauge",
        title: "Stress strip",
        kind: "stress",
        rows: [
          { label: "VIX", value: "18.43", change: "+19.44%", up: true },
          { label: "Oil", value: "80.98", change: "+1.36%", up: true },
          { label: "Gold", value: "3,590", change: "−0.36%", up: false },
          { label: "Bitcoin", value: "49,232", change: "−0.01%", up: false },
          { label: "Dollar (DXY)", value: "107.44", change: "+0.98%", up: true },
        ],
        note: "The five gauges that price the world's mood — read from the terminal's quote lane (Yahoo Finance, delayed ~15 min) at publication, Dec 31, 2026. The live pulse replaces this snapshot the moment the feed lands.",
      },
      {
        icon: "chart",
        title: "World indices",
        kind: "stress",
        rows: [
          { label: "DAX", value: "26,585", change: "+3.09%", up: true },
          { label: "Russell 2000", value: "2,610", change: "−2.94%", up: false },
          { label: "Nasdaq Composite", value: "24,392", change: "−2.55%", up: false },
          { label: "Euro Stoxx 50", value: "6,301", change: "+2.07%", up: true },
          { label: "S&P 500", value: "7,241", change: "−1.86%", up: false },
          { label: "Shanghai Composite", value: "3,611", change: "+1.50%", up: true },
        ],
        note: "Snapshot · Dec 31, 2026. The biggest movers among 15 world indices in the terminal's indices lane at publication (Yahoo Finance, delayed ~15 min; daily bars end-of-day). The live pulse replaces this snapshot the moment the feed lands.",
      },
      {
        icon: "curve",
        title: "Yield curve",
        kind: "stress",
        rows: [
          { label: "3M", value: "4.46", change: "+0 bp", up: true },
          { label: "6M", value: "4.66", change: "+4 bp", up: true },
          { label: "1Y", value: "4.82", change: "+8 bp", up: true },
          { label: "2Y", value: "4.98", change: "+15 bp", up: true },
          { label: "5Y", value: "5.04", change: "+17 bp", up: true },
          { label: "7Y", value: "5.12", change: "+17 bp", up: true },
          { label: "10Y", value: "5.21", change: "+15 bp", up: true },
          { label: "20Y", value: "5.62", change: "+12 bp", up: true },
          { label: "30Y", value: "5.59", change: "+12 bp", up: true },
        ],
        note: "Snapshot · Dec 31, 2026. Treasury par yields for Dec 31, 2026 from the U.S. Treasury's official daily curve, with the one-day move in basis points. The Treasury publishes with a lag, so the curve is dated, not live.",
      },
      {
        icon: "radio",
        title: "Market-moving wire",
        kind: "signals",
        items: [
          { title: "Prediction shift: Will Bitcoin reach $85,000 by December 31, 2026?", source: "polymarket", age: "25m" },
          { title: "Prediction shift: Israel x Iran ceasefire continues through January 31, 2027?", source: "polymarket", age: "25m" },
        ],
        note: "Snapshot · Dec 31, 2026 — the market lane's latest published shifts at publication: prediction-market moves the shared wire scored highest in its economic lane. The live pulse replaces this snapshot the moment the feed lands.",
      },
    ],
    pulseFootnote:
      "Enable JavaScript to refresh — the published pulse remains available without it. Delayed data is labeled with its delay, everywhere it appears.",
    correlation: {
      heading: "How does the Finance Terminal connect the desks?",
      intro:
        "It puts price, positioning, filings, and world risk on one surface so each one can explain the others. Anyone can draw a chart. Seeing why the chart moved — and who was positioned for it — is the difference.",
      cards: [
        {
          kicker: "Price + indicators + scorecard",
          headline: "The chart is the start, not the answer.",
          signals: [
            ["PRICE", "Full candles with SMA 20/50/200, RSI, and MACD computed in the terminal, plus a live crypto lane."],
            ["SCORECARD", "11 signals per symbol — trend, momentum, fundamentals, positioning — each with its basis shown, and NO DATA where the data is not there."],
            ["OPTIONS", "Full chains with IV, delta, gamma, theta, vega, and real open interest, about 15 minutes delayed and labeled as such."],
            ["WORKSHOP", "57 indicators, backtest v2 with run history and side-by-side compare, Monte Carlo and walk-forward validation, and strategy imports — fills still at the next bar's open, with fees and slippage charged."],
          ],
          line: "A signal you cannot inspect is a tip. Every score here shows what it is made of.",
          chips: ["Charting", "11-signal scorecard", "Options Greeks", "Strategy workshop"],
        },
        {
          kicker: "Filings + insiders + holders",
          headline: "The primary source is the product.",
          signals: [
            ["FILINGS", "Every SEC filing since 2001, full-text searchable, with an 8-K tape as it lands."],
            ["INSIDERS", "Form 4 transactions in the open — purchases, sales, and clusters, from the filing itself."],
            ["HOLDERS", "13F positions: who holds it, who added, who left — stale by construction, and labeled with its age."],
            ["CONGRESS", "Reported congressional trades, from maintained public datasets, dated by filing."],
          ],
          line: "Paid terminals resell this data. It was always public — it just was not built into the desk.",
          chips: ["EDGAR full-text", "Insider tape", "13F tracker", "Filing alerts"],
        },
        {
          kicker: "Positioning + shorts + flow structure",
          headline: "Crowded is a condition. Measure it.",
          signals: [
            ["COT", "CFTC positioning, semiweekly on the new cadence — managed money and leveraged funds, by market."],
            ["SHORTS", "Daily short volume and twice-monthly true short interest, kept as the two different things they are."],
            ["FAILS", "Fails-to-deliver: settlement stress, in the open, security by security."],
            ["STRUCTURE", "Put/call ratios and options walls from delayed chains — structure yes, per-print classification never claimed."],
          ],
          line: "This desk tells you how the market is positioned. It never dresses delayed data as a live tape.",
          chips: ["COT positioning", "Short interest", "FTD", "Put/call"],
        },
        {
          kicker: "World risk + energy + the wire",
          headline: "Markets move on the world. Price the world in.",
          signals: [
            ["RISK", "Country instability, posture direction, and sanctions standing — from fused evidence, not a vendor's black box."],
            ["CHOKEPOINT", "13 scored shipping chokepoints. A disruption score moving is market-moving information a chart alone does not give."],
            ["ENERGY", "Inventories, storage, refinery utilization, pipelines, and interconnectors — the fundamentals strip under the energy charts."],
            ["WIRE", "One relevance-scored news wire, shared with the intelligence system, source grades attached."],
          ],
          line: "The headline, the strait, and the spread — visible together, before the move is consensus.",
          chips: ["Country risk", "Chokepoints", "Energy fundamentals", "Scored wire"],
        },
      ],
      bridge:
        "Not a chart with a news box. A desk where price, positioning, filings, and the world explain each other ↓",
    },
    counts: [
      ["World indices", "15"],
      ["Signals per scorecard", "11"],
      ["Strategy indicators", "57"],
      ["Options data", "IV + 4 Greeks + real OI, ~15-min delayed"],
      ["Filing history", "Full-text, every filing since 2001"],
      ["Insider filings", "Form 4, as filed"],
      ["Positioning", "CFTC COT, semiweekly"],
      ["Short data", "Daily volume + twice-monthly interest"],
      ["Yield curve", "Official Treasury, daily"],
      ["News wire", "626 feeds, relevance-scored"],
      ["Chokepoints scored", "13"],
      ["Energy plants mapped", "34,936"],
      ["Paper trading", "Paper Lab v2 — live trading locked"],
      ["Market clock", "21 exchanges, worldwide"],
      ["Exports", "CSV / JSON, every table"],
      ["Calendars", "Earnings · Dividends · Splits · IPOs · Auctions"],
    ],
    tiles: [
      {
        icon: "chart",
        title: "Strategy workshop",
        body: "57 indicators and a backtest engine that grew up: backtest v2 with run history, side-by-side compare and Condense, Monte Carlo and walk-forward validation, and strategy imports in multiple formats. Fills at the next bar's open, fees and slippage charged — the honesty did not change; the depth did.",
      },
      {
        icon: "target",
        title: "Smart money, explained",
        body: "Insider Form 4 filings, congressional trades, and 13F holdings composed into one desk — and alerts that explain themselves: not a bare price cross, but an unusual insider buying cluster, three officers buying in a week, with the filings attached.",
      },
      {
        icon: "checks",
        title: "11-signal scorecard",
        body: "Eleven checks on any symbol — trend, momentum, value, and positioning — each rendered as a verdict with its basis shown. Where the inputs are not there, the signal reports NO DATA.",
      },
      {
        icon: "layers",
        title: "Options with Greeks",
        body: "Full Cboe delayed chains: every strike, IV, delta, gamma, theta, vega, and real open interest — about 15 minutes delayed, and labeled as such.",
      },
      {
        icon: "badge",
        title: "Paper Lab v2",
        body: "Paper trading with deployments, guardrails, and analytics: strategies run against live-priced paper accounts and are reviewed like real ones. Live trading is structurally locked — the lock is the feature.",
      },
      {
        icon: "inbound",
        title: "One system, two desks",
        body: "The terminal and the intelligence board share one watchlist, merged country pages, a market clock covering 21 exchanges, a ⌘K command bar, and layouts you can share. The headline, the strait, and the spread — one tap apart, in both directions.",
      },
    ],
    depth: [
      {
        title: "Charting & the scorecard",
        items: [
          "Lightweight, fast charting with SMA, RSI, and MACD computed locally — plus a real-time websocket lane for crypto",
          "The strategy workshop around the chart: 57 indicators, backtest v2 with run history, compare and Condense, Monte Carlo and walk-forward runs, and multi-format imports",
          "Backtests fill at the next bar's open with fees and slippage applied, and the benchmark is computed the same honest way",
          "Every table, backtest, and journal entry exports as CSV or JSON — your work leaves with you",
        ],
      },
      {
        title: "Options & structure",
        items: [
          "Put/call ratios from the exchange's own statistics — parity as a number, labeled with its date",
          "What free data cannot do is stated on the desk itself: no real-time tape, no per-print classification, no live sweep detection — structure and preparation, not trade triggers",
        ],
      },
      {
        title: "Rates, calendars & auctions",
        items: [
          "Earnings, dividend, split, and IPO calendars from exchange data",
          "A real economic calendar: agency release schedules for the date, official sources for the actual — the only honest way to build one for free",
        ],
      },
      {
        title: "The intelligence connection",
        items: [
          "Country risk, chokepoints, sanctions, outages, and energy panels arrive from the intelligence side as shared reads — the terminal never re-fetches what the other system already polls",
          "The predictions desk shows the system call next to platform odds, separately labeled — divergence is the signal, blending is forbidden",
          "One watchlist across both systems, merged country pages, a 21-exchange market clock, and a ⌘K command bar — the join is a set of surfaces, not a slogan",
        ],
      },
    ],
    agent: {
      eyebrow: "For operators & agents",
      heading: "One agent. Both systems. It runs the desk.",
      body: "The Finance Terminal and Central Intelligence are two faces of one system, separated by one switch — because prices belong on the desk and off the intelligence map, and context belongs on both. The agent works across the switch for you: it pulls the filing behind the headline, stages the chokepoint score next to the instrument it moves, and grades its own forecasts partly on whether the market actually moved — recorded as evidence, never rendered as a tip. The registry behind it — 140 actions — is published over MCP, so your own agent can work the same desk on your own keys.",
      example: [
        "> Why is crude moving this morning?",
        "— Chokepoint desk: Hormuz disruption score up, incidents attached.",
        "— Wire: three stories cleared the bar. The filing and the headline, staged below.",
      ],
      bullets: [
        "Shared wire, shared risk panels, shared forecasts — one system, two desks",
        "Every imported headline arrives with its source reliability grade attached",
        "System probabilities are intelligence forecasts with falsifiers — never trading signals, and labeled as such wherever they appear",
        "Local-first desktop app: your watchlist and paper portfolio never leave your machine",
        "The same 140-action registry is open to your own agent over MCP — 67 read-only tools free, the full set on Pro",
        "Bring your own key: chat runs on your model, on your machine — our servers never see your keys",
      ],
    },
    pricing: {
      heading: "Free is the chart. Pro is the whole desk.",
      intro:
        "The terminal is free — charting, indices, the curve, and the wire, with no signup and no trial clock. Pro unlocks the desks that take work to build.",
      freeItems: [
        "Full charting + indicators + live crypto lane",
        "World indices, stress strip, Treasury yield curve",
        "Relevance-scored news wire",
        "Watchlist + paper portfolio",
        "Exports: every table, backtest, and journal entry as CSV or JSON",
      ],
      proItems: [
        "11-signal scorecard, full detail, every symbol",
        "Options chains with Greeks + positioning pack (COT / shorts / FTD)",
        "Filings, insider, 13F, and congressional desks + keyword alerts",
        "Predictions desk + world-risk panels (chokepoints, country risk, energy)",
        "Full agent access over MCP — all 140 actions (free tier: 67 read-only tools)",
        "2 desktop keys (Windows). One Pro covers both products: Central Intelligence and the Finance Terminal.",
      ],
      under:
        "One subscription, both systems, one switch. $20 covers the pair — because they were always one product.",
    },
    faqIntro:
      "Twelve straight answers on price, data, delays, and access. The short version: the terminal costs $0, needs no account, and labels every delay it carries.",
    faqs: [
      ["Is the Finance Terminal really free?", "Yes. Charting, indices, the yield curve, the stress strip, and the news wire cost $0 with no signup and no trial clock. Pro adds the scorecard in full, options and positioning desks, the filings and insider desks, and the world-risk panels. No ads, and the desktop app keeps your watchlist and portfolio on your own machine."],
      ["Where does the market data come from?", "From named public sources, labeled on every panel: exchange delayed chains for options, the Treasury's own publications for yields and auctions, the SEC for filings and fundamentals, the CFTC for positioning, FINRA for short data, and established public quote routes for indices and candles. Every panel names its source. Every delay is printed next to the number it applies to."],
      ["Is the data real-time?", "Some of it is, and it says which. Crypto streams in real time over websocket. Options run about 15 minutes delayed, with open interest as of the prior close. Yields, positioning, and short data are daily or slower by nature. The terminal's rule is simple: delayed data is labeled delayed, everywhere, and nothing delayed is ever dressed as live."],
      ["What can free data not do?", "It cannot give you the real-time options tape, per-print trade classification, live sweep or block detection, or real-time dark-pool prints. Those are licensed products, and any terminal claiming them for free is mislabeling something. This terminal is a context and preparation machine — positioning, structure, filings, and extremes — and it says so on the desk."],
      ["What is the 11-signal scorecard?", "Eleven checks on any symbol — trend, momentum, fundamentals, and positioning — each rendered as a verdict with its basis shown. Where the inputs are not there, the signal reports NO DATA instead of inventing a neutral. It is an inspection tool, not a tip sheet, and it never reduces to a buy or sell button."],
      ["How does the backtest work?", "In the STRATEGY workshop: 57 indicators to build from, backtest v2 with run history and side-by-side compare, Monte Carlo and walk-forward validation, and imports in multiple formats. The fill rules did not soften — signals fill at the open of the bar after the signal, never on the signal bar itself, with fees and slippage charged on every side, against a buy-and-hold benchmark computed the same way. It teaches structure; it does not promise returns."],
      ["Why are filings and insiders built in?", "Because they are the primary source, they are public, and they are the data paid terminals most reliably resell. Full-text filing search since 2001, Form 4 insider transactions as filed, 13F holders, and congressional trades — built into the desk at no extra tier, each dated by its filing."],
      ["What is the connection to Central Intelligence?", "One system, two desks, one switch — and the join has surfaces, not just a slogan: one watchlist shared by both, merged country pages that carry a country's risk and its markets together, a market clock covering 21 exchanges, a ⌘K command bar that drives both, and layouts you can share. The terminal reads the intelligence system's wire, country-risk, chokepoint, sanctions, energy, and forecast layers as context — and keeps prices strictly on the terminal side of the switch, where they belong. One Pro subscription covers both."],
      ["Can my own AI agent drive it?", "Yes. The terminal and the intelligence board share one registry of 140 actions, published over MCP: your agent can pull filings, work the watchlist, run the workshop, and stage evidence — on your keys and your tokens, which never pass through our servers. Free includes 67 read-only tools; Pro unlocks the full set, and destructive actions preview and confirm before they run."],
      ["Does it work on my computer?", "Yes — a native desktop app for Windows, plus the web demo in any modern browser. The desktop app is a standalone, finished application. Pro includes two desktop keys, and one Pro covers both products."],
      ["Is this financial advice?", "No. The terminal is an informational and preparation tool. Its forecasts are graded intelligence calls with stated falsifiers, not trading signals; its scorecard shows its working, not a recommendation. Verify what you see, and consult a qualified professional before decisions where an error could cause loss."],
      ["Is my activity tracked?", "On the desktop app, no. Watchlists and the paper portfolio are local, there is no telemetry, and no account is required for the free system. The public web demo serves published snapshots — it does not build a profile of its visitors."],
    ],
    closer: {
      heading: "The market does not wait for you.",
      body: "While you read this page it kept moving: indices, straits, filings, positioning. One of them is tomorrow's open.",
    },
  },
};

const DISCLAIMER =
  "For informational purposes only. Nothing on this page or in these products is financial, investment, legal, security, or safety advice. Verify what you see, and consult a qualified professional before decisions where an error could cause loss or harm.";

function initialView() {
  try {
    const q = new URLSearchParams(window.location.search).get("view");
    if (q === "terminal" || q === "ci") return q;
    const saved = window.localStorage.getItem("al-home-view");
    if (saved === "terminal" || saved === "ci") return saved;
  } catch (e) {}
  return "ci";
}

export default function Homepage() {
  const [view, setView] = useState(initialView);
  const data = VIEWS[view];
  const demoHref = view === "terminal" ? "/demo/terminal.html" : "/demo/";

  /* Live pulse: baked cards paint first; a complete feed swaps them
     atomically (see mapFeedPulse / mapFeedTerminal). First pull ~1.5 s
     after mount — after first paint — then every 5 minutes (the
     publisher runs every 10). */
  const [livePulse, setLivePulse] = useState(null);
  const [liveTerm, setLiveTerm] = useState(null);
  useEffect(() => {
    let stop = false;
    let lastGen = null;
    const pull = () => {
      fetch(FEED_URL, { cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw new Error("feed " + r.status);
          return r.json();
        })
        .then((feed) => {
          if (stop || !feed || String(feed.generatedAt) === lastGen) return;
          lastGen = String(feed.generatedAt);
          const mapped = mapFeedPulse(feed);
          if (mapped) setLivePulse(mapped);
          const mappedTerm = mapFeedTerminal(feed);
          if (mappedTerm) setLiveTerm(mappedTerm);
        })
        .catch(() => {});
    };
    const t = setTimeout(pull, 1500);
    const iv = setInterval(pull, 5 * 60 * 1000);
    return () => {
      stop = true;
      clearTimeout(t);
      clearInterval(iv);
    };
  }, []);
  const pulseLive = view === "ci" ? !!livePulse : !!liveTerm;
  const pulseCards =
    view === "ci"
      ? livePulse
        ? livePulse.cards
        : data.pulse
      : liveTerm
        ? liveTerm.cards
        : data.pulse;
  const pulseAsOf = pulseLive
    ? view === "ci"
      ? livePulse.asOf
      : liveTerm.asOf
    : PULSE_AS_OF;

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (view === "terminal") url.searchParams.set("view", "terminal");
      else url.searchParams.delete("view");
      window.history.replaceState(null, "", url.toString());
      window.localStorage.setItem("al-home-view", view);
    } catch (e) {}
  }, [view]);

  const h = data.hero;
  const p = data.preview;

  return (
    <>
      {/* S1 · Hero — keeps the .hero / .hero-orb / .hero-copy structure
          the arrival choreography in Home animates. The toggle sits at
          the very top of the hero and sticks while the page scrolls. */}
      <section id="home" className="hero section">
        <div className="hero-orb" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hp-toggle-wrap">
            <div className="hp-toggle" role="tablist" aria-label="Choose a product">
              <button
                type="button"
                role="tab"
                aria-selected={view === "ci"}
                aria-label="Central Intelligence"
                className={view === "ci" ? "hp-toggle-btn is-active" : "hp-toggle-btn"}
                onClick={() => setView("ci")}
              >
                <svg className="hp-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <ellipse cx="12" cy="12" rx="4" ry="9" />
                  <path d="M3 12h18" />
                </svg>
                Intel
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === "terminal"}
                aria-label="Finance Terminal"
                className={view === "terminal" ? "hp-toggle-btn is-active" : "hp-toggle-btn"}
                onClick={() => setView("terminal")}
              >
                <svg className="hp-toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M7 4v3M7 15v3M17 6v2M17 14v4" />
                  <rect x="5" y="7" width="4" height="8" rx="0.5" />
                  <rect x="15" y="8" width="4" height="6" rx="0.5" />
                </svg>
                Terminal
              </button>
            </div>
          </div>
          <p className="hp-eyebrow">{h.eyebrow}</p>
          <h1>
            {h.titleLines.map((line, idx) => (
              <span key={line}>
                {idx > 0 ? " " : null}
                <span className="hero-line-wrap">
                  <span className="hero-line">{line}</span>
                </span>
              </span>
            ))}
          </h1>
          <div className="hero-bottom">
            <p className="hp-sub">{h.sub}</p>
            <p className="hp-micro">{h.micro}</p>
            <div className="hp-ctas">
              <a className="hp-btn hp-btn-primary" href={demoHref}>
                {h.primaryCta}
              </a>
              <a className="hp-btn" href="/download">
                {h.secondaryCta}
              </a>
            </div>
          </div>
          {/* Preview tile (pass 2, reference-matched): a rounded card
              whose header row — green live dot + snapshot line — sits
              above a divider, with the real system screenshot filling
              the rest of the tile. The whole tile is the demo launch. */}
          <a
            className="hp-preview"
            href={demoHref}
            aria-label={p.frameLabel + ". " + p.tileHeader + "."}
          >
            <span className="hp-preview-bar">
              <span className="hp-live-dot" aria-hidden="true" />
              <span className="hp-preview-label">{p.tileHeader}</span>
            </span>
            <img
              className="hp-preview-img"
              src={p.img}
              alt={p.imgAlt}
              loading="lazy"
            />
          </a>
          <p className="hp-preview-caption">{p.caption}</p>
          <p className="hp-bigline">{p.bigLine}</p>
          <div className="hp-chips">
            {p.chips.map((chip) => (
              <span className="hp-chip" key={chip}>{chip}</span>
            ))}
          </div>
          {/* Stat card (pass 2, reference-matched): one bordered
              rounded card split 2x2, directly under the tile. */}
          <div className="hp-stats" aria-label="In numbers">
            {h.stats.map(([value, label]) => (
              <div className="home-stat" key={label}>
                <b>{value}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* S2 · The product, in words (tile + stats live in the hero) */}
      <section id="demo" className="section reveal hp-section">
        <span className="section-index">{p.eyebrow.toUpperCase()}</span>
        <h2 className="hp-h2">{p.heading}</h2>
        <p className="body-copy hp-lede">{p.body}</p>
      </section>

      {/* S3 · What is it? */}
      <section className="section reveal hp-section">
        <h2 className="hp-h2">{data.what.heading}</h2>
        <p className="body-copy hp-lede">{data.what.body}</p>
        <p className="body-copy">{data.what.audience}</p>
      </section>

      {/* S4 · Start with the question */}
      <section className="section reveal hp-section">
        <span className="section-index">START WITH THE QUESTION</span>
        <h2 className="hp-h2">Start with the job in front of you.</h2>
        <p className="body-copy hp-lede">
          Choose whichever of the three routes matches the job in front of you. Each one opens a source-backed view, not an empty dashboard.
        </p>
        <div className="hp-cards3">
          {data.routes.map((r) => (
            <article className="hp-card" key={r.tag}>
              <span className="hp-card-tag">{r.tag}</span>
              <h3 className="hp-h3">{r.title}</h3>
              <p>{r.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* S5 · Live right now — published pulse */}
      <section className="section reveal hp-section">
        <span className="section-index">LIVE RIGHT NOW</span>
        <h2 className="hp-h2">What is this page showing right now?</h2>
        <p className="body-copy hp-lede">{data.pulseIntro}</p>
        <p className="hp-asof">{pulseAsOf}</p>
        <div className="hp-pulse-grid">
          {pulseCards.map((card) => (
            <article className="hp-card hp-ind" key={card.title}>
              <header className="hp-ind-head">
                <span className="hp-ind-name">
                  <HpIcon name={card.icon} />
                  <span>{card.title}</span>
                </span>
                <span className="hp-ind-chip">
                  <span className="hp-live-dot" aria-hidden="true" />
                  {pulseLive ? "Live feed" : "Snapshot"}
                </span>
              </header>
              {card.kind === "signals" && (
                <>
                  <ul className="hp-ind-items">
                    {card.items.map((item) => (
                      <li key={item.title}>
                        <p className="hp-ind-title">{item.title}</p>
                        <p className="hp-ind-meta">
                          {item.source}
                          {item.place ? ` · ${item.place}` : ""} · {item.age}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <p className="hp-ind-note">{card.note}</p>
                </>
              )}
              {card.kind === "bars" && (
                <>
                  <p className="hp-ind-summary">{card.summary}</p>
                  <ul className="hp-ind-bars">
                    {card.rows.map((row) => (
                      <li key={row.label}>
                        <span className="hp-ind-bar-label">{row.label}</span>
                        <span className="hp-ind-track" aria-hidden="true">
                          <span className="hp-ind-fill" style={{ width: `${row.score}%` }} />
                        </span>
                        <span className="hp-ind-score">{row.score}</span>
                        <span className="hp-ind-trend" aria-hidden="true">{row.trend}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="hp-ind-note">{card.note}</p>
                </>
              )}
              {card.kind === "stress" && (
                <>
                  <ul className="hp-ind-stress">
                    {card.rows.map((row) => (
                      <li key={row.label}>
                        <span className="hp-ind-bar-label">{row.label}</span>
                        <span className="hp-ind-stress-value">{row.value}</span>
                        <span className={row.up ? "hp-ind-chg is-up" : "hp-ind-chg is-down"}>
                          {row.change ? `${row.up ? "▲" : "▼"} ${row.change}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="hp-ind-note">{card.note}</p>
                </>
              )}
              {card.kind === "state" && (
                <>
                  <p>{card.body}</p>
                  <p className="hp-pulse-state">{card.state}</p>
                  {card.footer && <p className="hp-ind-note">{card.footer}</p>}
                </>
              )}
            </article>
          ))}
        </div>
        <p className="hp-footnote">{data.pulseFootnote}</p>
      </section>

      {/* S6 · Correlation engine */}
      <section className="section reveal hp-section">
        <span className="section-index">CORRELATION ENGINE</span>
        <h2 className="hp-h2">{data.correlation.heading}</h2>
        <p className="body-copy hp-lede">{data.correlation.intro}</p>
        <div className="hp-corr-grid">
          {data.correlation.cards.map((card) => (
            <article className="hp-card hp-corr-card" key={card.kicker}>
              <span className="hp-card-tag">{card.kicker}</span>
              <h3 className="hp-h3">{card.headline}</h3>
              <p className="hp-signals-label">Signals fused</p>
              <dl className="hp-signals">
                {card.signals.map(([name, text]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
              <p className="hp-corr-line">
                <span>Correlation</span>
                {card.line}
              </p>
              <div className="hp-chips">
                {card.chips.map((chip) => (
                  <span className="hp-chip" key={chip}>{chip}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
        <p className="hp-bridge">{data.correlation.bridge}</p>
      </section>

      {/* S6b · Feature tiles (pass 3) — icon tiles in the reference
          pattern: line icon, bold title, concrete capability text.
          Copy compressed from the approved deck (S9 drawers). */}
      <section className="section reveal hp-section">
        <span className="section-index">INSIDE THE SYSTEM</span>
        <h2 className="hp-h2">
          {view === "ci" ? "The systems under the surface." : "The desks under the chart."}
        </h2>
        <div className="hp-tile-grid">
          {data.tiles.map((tile) => (
            <article className="hp-card hp-tile" key={tile.title}>
              <HpIcon name={tile.icon} />
              <h3 className="hp-h3">{tile.title}</h3>
              <p>{tile.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* S8 · Under the hood */}
      <section className="section reveal hp-section">
        <span className="section-index">UNDER THE HOOD</span>
        <h2 className="hp-h2">How deep is the data model?</h2>
        <p className="body-copy hp-lede">
          {view === "ci"
            ? "Every count below is live in the dashboard today — not a roadmap."
            : "Every count below is live in the terminal today — not a roadmap. Where data is delayed, the delay is the count's label, not its footnote."}
        </p>
        <dl className="hp-counts">
          {data.counts.slice(0, 4).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="hp-counts-inline">
          {data.counts.slice(4).map(([label, value]) => (
            <span key={label}>
              {label}, <b>{value}</b>
            </span>
          ))}
        </p>
        <p className="body-copy">
          {view === "ci"
            ? "Do not take the numbers on faith — open the app and count. Sources are cited on every panel."
            : "Do not take the numbers on faith — open the app and count. Sources and delays are labeled on every panel."}
        </p>
      </section>

      {/* S9 · Depth accordions */}
      <section className="section reveal hp-section">
        <span className="section-index">GO DEEPER</span>
        <h2 className="hp-h2">Everything else, when you want it.</h2>
        <p className="body-copy hp-lede">
          Five drawers. Open the one you need — the page stays short until you ask it not to.
        </p>
        <div className="faq-list">
          {data.depth.map((d, i) => (
            <details className="faq-row" key={d.title} name="hp-depth">
              <summary>
                <span className="faq-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="faq-q">{d.title}</span>
                <span className="faq-plus" aria-hidden="true">+</span>
              </summary>
              <div className="faq-answer">
                <ul className="hp-bullets">
                  {d.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* S10 · For operators & agents */}
      <section className="section reveal hp-section">
        <span className="section-index">{data.agent.eyebrow.toUpperCase()}</span>
        <h2 className="hp-h2">{data.agent.heading}</h2>
        <p className="body-copy hp-lede">{data.agent.body}</p>
        <div className="hp-example" aria-label="Example conversation">
          {data.agent.example.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <ul className="hp-bullets">
          {data.agent.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </section>

      {/* S11 · Access / Pricing */}
      <section id="pricing" className="section reveal hp-section">
        <span id="download" className="hp-anchor" aria-hidden="true" />
        <span className="section-index">ACCESS</span>
        <h2 className="hp-h2">{data.pricing.heading}</h2>
        <p className="body-copy hp-lede">{data.pricing.intro}</p>
        <div className="hp-price-grid">
          <article className="hp-card hp-price-card">
            <h3 className="hp-h3">Free plan</h3>
            <p className="hp-price">$0</p>
            <p>The free tier is a full product, not a trial.</p>
            <ul className="hp-bullets">
              {data.pricing.freeItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <a className="hp-btn" href={demoHref}>Launch the demo</a>
          </article>
          <article className="hp-card hp-price-card hp-price-pro">
            <h3 className="hp-h3">Pro plan</h3>
            <p className="hp-price">
              $20 <span>/ month</span>
            </p>
            <p>{view === "ci" ? "Act on live signals:" : "Prepare like a professional:"}</p>
            <ul className="hp-bullets">
              {data.pricing.proItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <a className="hp-btn hp-btn-primary" href={PRO_PAYMENT_LINK}>Get Pro — $20/month</a>
            <p className="hp-price-note">
              $20/month through Stripe. Renews until you cancel — cancel
              anytime and Pro runs to the end of the paid period. Fees
              already paid aren't refunded except where the law requires
              it.
            </p>
            <p className="hp-price-note">
              Your two desktop keys are emailed to the address you check
              out with.
            </p>
          </article>
        </div>
        <p className="body-copy">{data.pricing.under}</p>
        <p className="body-copy">
          Questions before you buy?{" "}
          <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a>
        </p>
        <p className="hp-pricing-disclaimer">{DISCLAIMER}</p>
      </section>

      {/* S12 · FAQ accordion */}
      <section className="section reveal faq-section hp-section" aria-label="Questions, answered">
        <span className="section-index">NO CATCH</span>
        <h2 className="hp-h2">Common questions, straight answers.</h2>
        <p className="body-copy hp-lede">{data.faqIntro}</p>
        <div className="faq-list">
          {data.faqs.map(([q, a], i) => (
            <details className="faq-row" key={q} name="hp-faq">
              <summary>
                <span className="faq-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <span className="faq-q">{q}</span>
                <span className="faq-plus" aria-hidden="true">+</span>
              </summary>
              <div className="faq-answer">
                <p className="body-copy">{a}</p>
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* S13 · Closer */}
      <section className="section reveal hp-section hp-closer">
        <h2 className="hp-h2">{data.closer.heading}</h2>
        <p className="body-copy hp-lede">{data.closer.body}</p>
        <SignupForm />
        <div className="hp-ctas">
          <a className="hp-btn hp-btn-primary" href={demoHref}>
            Launch the demo — Free
          </a>
          <a className="hp-btn" href={PRO_PAYMENT_LINK}>
            Get Pro — $20/month
          </a>
        </div>
      </section>

      <SiteFooter />

    </>
  );
}

// ---------------------------------------------------------------------------
// Email capture (buyer-journey F-4) — one line + one field in the closer.
// Posts to the /api/homepage-subscribe Pages Function, which forwards each signup
// to hello@antarctic-labs.com (the inbox is the v1 list). The `website`
// field is a honeypot: real visitors never see or fill it.
// ---------------------------------------------------------------------------
function SignupForm() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done) {
    return <p className="body-copy hp-signup-done">You're on the list.</p>;
  }
  return (
    <div className="hp-signup">
      <p className="body-copy">
        Not ready yet? One email when something ships — launches, graded
        forecasts, new regions. No spam, unsubscribe anytime.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            const r = await fetch("/api/homepage-subscribe", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ email, website }),
            });
            if (r.ok) setDone(true);
          } catch {
            /* leave the form in place so the visitor can retry */
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          aria-label="Email address"
        />
        <input
          type="text"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", opacity: 0 }}
        />
        <button type="submit" className="hp-btn" disabled={busy}>
          Keep me posted
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Site footer (2026-12-29, pass 4; merged set 2026-12-30) — the
// canonical site footer. Construction: centered logo mark + wordmark,
// centered link rows, copyright line, divider, legal row. It points
// at the single merged resource set (/about, /sources, /docs,
// /terms, /privacy) that covers both systems, and the same footer
// replicates on every page it links to. Footer rule (Joshua,
// 2026-12-30): a page never links to itself in its own footer — the
// homepage is the Dashboard, so Dashboard is omitted here; each
// resource page omits its own link in its copy of this footer. The
// mark is drawn inline here (not imported from docpages.jsx) so the
// lazy doc-pages chunk stays lazy.
// ---------------------------------------------------------------------------
function SiteFooter() {
  return (
    <footer className="hp-footer">
      <div className="hp-footer-brand">
        <svg
          className="hp-footer-mark"
          width="46"
          height="46"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="24" cy="24" r="21" stroke="var(--cyan)" strokeWidth="1.6" opacity="0.9" />
          <ellipse cx="24" cy="24" rx="21" ry="8.5" stroke="var(--cyan)" strokeWidth="1" opacity="0.55" />
          <ellipse cx="24" cy="24" rx="8.5" ry="21" stroke="var(--cyan)" strokeWidth="1" opacity="0.55" />
          <path
            d="M7 26 L17 26 L20.5 19 L25 31 L28.5 24.5 L31 26 L41 26"
            stroke="var(--ice)"
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <span className="hp-footer-name">ANTARCTIC LABS</span>
      </div>
      <nav className="hp-footer-links" aria-label="Product pages">
        <a href="/about">About</a>
        <a href="/sources">Sources</a>
        <a href="/docs">Docs</a>
        <a
          href="https://github.com/Joshuv-AI/antarctic-labs"
          target="_blank"
          rel="noreferrer"
        >
          GitHub
        </a>
        <a href="/contact">Contact</a>
      </nav>
      <p className="hp-footer-copy">
        © 2026 Antarctic Labs · Built by Joshua Almodovar
      </p>
      <div className="hp-footer-legal">
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
      </div>
    </footer>
  );
}
