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
// fake live embed. S5 pulse cards follow the published-pulse pattern
// with an as-of label and a named unavailable state where no public
// endpoint exists on this static site yet. No number is rendered
// that did not come from the approved copy deck; no synthetic or
// placeholder data is ever drawn.

import { useEffect, useState } from "react";

const PULSE_AS_OF = "Published pulse · Dec 28, 2026";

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
      body: "Conflicts, vessels, aircraft, fires, outages, cameras, and infrastructure render as the page loads — on a globe you can spin, and on local boards you can drop anywhere on Earth. Nothing to configure first. This preview is the real system, showing a live snapshot. Open the full demo and it is yours to drive.",
      frameLabel: "Central Intelligence — the real system · Screenshot",
      tileHeader: "Dashboard snapshot — open the live map",
      img: "/home-ci-preview.jpg",
      imgAlt:
        "Screenshot of the real Central Intelligence system: the global situational map with event clusters, the intel feed, live sources, and the signal index.",
      caption:
        "Screenshot of the real system — a published snapshot, Dec 28, 2026. The demo is the live system.",
      bigLine:
        "Built to be used in the field, day to day, in transit — not just at a desk.",
      chips: ["Globe view", "Local boards", "Layers", "Time scrubber"],
      cta: "Open the full demo →",
    },
    what: {
      heading: "What is Central Intelligence?",
      body: "Central Intelligence is a free, live intelligence dashboard that streams 626 news and OSINT feeds from dozens of attributed sources onto one live map — a globe for the whole picture, and dense local boards for wherever you actually are. It fuses geopolitics, movement, infrastructure, weather, energy, and cyber signals, and correlates them so converging events surface before the headlines do. Every figure is sourced. Every score shows its working.",
      audience:
        "Best for analysts, journalists, operators, researchers, and anyone who needs to know what is happening around them — at home, or on the move.",
    },
    routes: [
      {
        tag: "Near me",
        title: "What is happening around this place?",
        body: "Drop a board on any point. Roads, cameras, outages, gauges, shelters, and live movement — resolved for the ground you are standing on.",
      },
      {
        tag: "Bearing in",
        title: "What is heading toward this place?",
        body: "Forces, weather, and disruptions 100 to 1,500 km out, with the mechanism and the time horizon — before they land inside your circle.",
      },
      {
        tag: "Changed",
        title: "What changed since yesterday?",
        body: "A fused, scored feed that surfaces wars, politics, and real movement first — deduplicated, threaded by story, with the noise rationed out.",
      },
    ],
    pulseIntro:
      "Four of the signals Central Intelligence watches around the clock, published as a live pulse.",
    pulse: [
      {
        title: "Instability index",
        body: "Ranked countries by fused-story heat, posture, and alert pressure. Every score breaks down into the components behind it.",
        state:
          "Live list unavailable on this page right now — the ranked list publishes in the demo.",
      },
      {
        title: "Maritime chokepoints",
        body: "13 scored. Disruption shown live. Crossings appear only where a real vessel layer covers the water. No coverage, no invented count.",
        state:
          "Live scores unavailable on this page right now — Hormuz, Bab el-Mandeb, Suez, and Bosporus publish in the demo.",
      },
      {
        title: "Energy complex",
        body: "Storage, stocks, refinery utilization, pipelines, and interconnectors — the physical side of price.",
        state:
          "Live values unavailable on this page right now — each value publishes in the demo with its source and date.",
      },
      {
        title: "Alerts",
        body: "Convergence and high-score stories that cleared the alert gate — score 70 and above, deduplicated by story.",
        state:
          "Latest alerts unavailable on this page right now — the alert lane publishes in the demo.",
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
          kicker: "Place + radius + inbound",
          headline: "Any point on Earth becomes a board.",
          signals: [
            ["CENTER", "Drop a board on any center point. It resolves its own local sources for that ground."],
            ["RADIUS", "A 100 km working circle, as dense as the parent globe — not a zoomed-out crop of it."],
            ["INBOUND", "Everything 100 to 1,500 km out that bears on the circle, tracked as its own layer."],
            ["DEBRIEF", "One tap returns the place brief: what is active, what changed, what to watch."],
          ],
          line: "Global tools stop at the country. Field work happens inside 100 km.",
          chips: ["Daughter boards", "Location debrief", "Pin Anything", "Field planner"],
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
    minutes: [
      ["0:00", "The map is already moving", "Conflicts, vessels, flights, fires, and outages render as the page loads. Nothing to configure first."],
      ["0:40", "Click any place", "A full debrief opens: what is active there, what changed, the signals on the map, and the sources behind each one. One click opens all of it."],
      ["2:00", "Drop a board where you are", "Any center, 100 km radius. Local roads, cameras, gauges, outages, and movement resolve for that ground — plus everything bearing in on it."],
      ["3:30", "Ask the agent", "The agent operates the system for you: refreshes a source, stages the article, the clip, and the data in conversation, and rebuilds the board around your question."],
      ["5:00", "You have seen maybe a tenth of it", "Most layers surface as the world moves: satellite passes, camera feeds, wanted and humanitarian layers, shipwrecks, heritage sites, trails. Open the layers panel — or just ask."],
    ],
    counts: [
      ["Live source adapters", "44"],
      ["News & OSINT feeds, live", "626"],
      ["Feeds catalogued", "1,333"],
      ["Public cameras", "26,869"],
      ["Infrastructure points", "66,101"],
      ["Entities resolved", "93,440"],
      ["Ports mapped", "14,807"],
      ["Airports mapped", "5,287"],
      ["Universities mapped", "13,921"],
      ["Landmarks mapped", "13,370"],
      ["Power plants", "34,936"],
      ["Subsea cables", "735"],
      ["Chokepoints scored", "13"],
      ["Satellites tracked", "96"],
      ["Ground stations", "4,653"],
      ["Spaceports", "25"],
      ["Airspace areas", "19"],
      ["Wanted entries, with last known country", "770"],
      ["Graded forecast outcomes", "2,354"],
      ["System forecasts, live now", "7"],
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
        title: "Daughter boards & field tools",
        items: [
          "Any center + 100 km radius, anywhere on Earth — the board builds itself from local sources",
          "Base truth is the road network; live road state, water on routes, and camera coverage sit on top of it",
          "Field planner, geo-anchored markup, and Pin Anything — pins survive a restart",
          "Location debrief covers 80 km plus state and country context; weather surfaces only when it is severe",
        ],
      },
      {
        title: "Forecasts, predictions & learning",
        items: [
          "System forecasts carry a probability, a documented basis, a falsifier, and a hard horizon date",
          "Platform odds from prediction markets are a reference column — never blended with the system call",
          "The divergence between the call and the market is itself the readable signal",
          "Source reliability is learned from graded outcomes, per source and per domain — not set once by hand",
        ],
      },
      {
        title: "Movement, cameras & space",
        items: [
          "Military and civil aircraft from three independent sources, merged and deduplicated",
          "Baltic vessel traffic live today; chokepoint crossings shown only where a real vessel layer covers the water",
          "Transit and rail in one model, live and scheduled clearly labeled apart",
          "26,869 public cameras across 17 networks, zoom-gated so the map stays readable — click for a preview card",
        ],
      },
      {
        title: "The wider world",
        items: [
          "Humanitarian, displacement, and relief layers alongside the conflict picture",
          "Worldwide most-wanted, with last known country",
          "Heritage sites, archaeology, shipwrecks, trails, and parks — the ground has a history, and it is on the map",
          "A 259-country factbook wired into place briefs, not bolted on beside them",
        ],
      },
    ],
    agent: {
      eyebrow: "For operators & agents",
      heading: "The agent does not assist the system. The agent operates it.",
      body: "Most dashboards give you a copilot that points at buttons. Central Intelligence is run by its agent: it refreshes sources on demand, queries the fused store, stages articles, video, and data in the conversation, mutates watchlists, boards, and configuration — every change logged and reversible — while you watch, or while you talk. No account. No cloud copy of what you looked at. It runs on your hardware, with your model.",
      example: [
        "> What is converging on Sanford in the next 48 hours?",
        "— Inbound layer: two systems inside 500 km, mechanisms and horizons attached.",
        "— Board refreshed: roads, cameras, outages, movement.",
        "— Three stories cleared the alert gate. Brief staged below.",
      ],
      bullets: [
        "Agent-operated boards, watchlists, trackers, and posture — by conversation",
        "Deep dives on demand, beyond the standing collection, with no preset limits",
        "Every mutation logged; every board reproducible from its definition",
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
        "Breaking alert pipeline & watchlists",
      ],
      proItems: [
        "Agent operation — the agent runs the system with you, in conversation",
        "Unlimited daughter boards + inbound-effects layer",
        "Forecasts, predictions desk, and scheduled digests",
        "Full Energy Complex + priority refresh across sources",
        "2 desktop keys — Windows & macOS",
      ],
      under:
        "Pro pays for the feeds and the compute. The map stays free because a map everyone can check is worth more than a map nobody can.",
    },
    faqIntro:
      "Twelve straight answers on price, data, alerts, and access. The short version: the dashboard costs $0, needs no account, and the desktop app runs on your own machine.",
    faqs: [
      ["Is Central Intelligence really free?", "Yes. The live map costs $0 with no signup and no trial clock: the full globe, local boards, place debriefs, breaking alerts, and monitoring surfaces. Pro adds the decision layer — agent operation, unlimited boards, forecasts and digests, and the full energy panel. No ads. On the desktop app, no account means there is no user data to sell."],
      ["What is a global intelligence dashboard?", "A single live view that fuses signals most tools keep separate: conflict events, ship and aircraft tracking, shipping chokepoints, satellites, subsea cables, pipelines, cameras, and cyber threats — on one real-time map, with scoring and briefs on top. Central Intelligence is a free one — that also works at street level."],
      ["Where does the data come from?", "From dozens of attributed public sources, named on every panel: GDELT for conflict and headlines, USGS and EMSC for seismic, NASA FIRMS for fires, OpenSky and ADS-B sources for aircraft, Digitraffic for Baltic vessels, CISA for known exploited vulnerabilities, IODA for outages, OFAC for sanctions — plus 626 curated news feeds in 14 packs. Every panel cites its sources and timestamps inline."],
      ["Can I watch chokepoints like Hormuz or Bab el-Mandeb in real time?", "You can watch all 13 scored chokepoints, with disruption scores built from warnings, incidents, and war-zone status. Vessel crossings are shown only where a real vessel layer covers that water today — currently the Baltic — and the panel says so plainly where coverage does not exist yet. A score never invents a ship count."],
      ["How is this different from a conflict map?", "Conflict is one layer. Central Intelligence fuses conflict with movement, infrastructure, cameras, markets context, and cyber — then scores the convergence: instability, posture, corroborated alerts, and daily briefs. And it goes the other direction too: down to a 100 km board around any place you name."],
      ["Why should I trust an alert?", "Because an alert has to clear a fixed gate. It fires on fused stories scoring 70 or above, deduplicated by story so the same event cannot spam you twice, with surge detection per source on top. Every alert links the evidence it fired on — corroborators, sources, and timeline — so you can check it in one click."],
      ["Can I use it in the field, or only at a desk?", "It was built for the field first. Daughter boards, the field planner, markup, pins, and location debriefs exist for someone who is moving: what is around you, what is bearing in, what changed while you traveled. The desktop app is the full system; the web demo runs anywhere a browser does."],
      ["What is a daughter board?", "A complete local board scoped to any center point and a 100 km radius — roads, cameras, river gauges, outages, fuel, medical, shelter, and live movement for that ground, plus an inbound layer for everything outside the circle that affects it. The parent stays global. The board is yours."],
      ["Do I need an account?", "No. The dashboard works instantly with no signup. An account only matters when you upgrade to Pro or want your boards and settings to follow you across devices."],
      ["Does it work on my computer?", "Yes — native desktop apps for Windows and macOS, plus the web demo in any modern browser. The desktop app is a standalone, finished application: install it, open it, and the system is live. Pro includes two desktop keys."],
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
        ["100+", "Years of filing history, searchable"],
        ["626", "Feeds in the shared news wire"],
      ],
    },
    preview: {
      eyebrow: "The terminal is the product",
      heading: "Charts, positioning, and filings — on one screen, already populated.",
      body: "Quotes, candles, options chains with real Greeks, the Treasury curve, and a news wire that is already scored for relevance — rendered as the page loads. This preview is the real terminal, showing a live snapshot: the watchlist, the chart, the stress strip, and the market-moving wire. Open the full demo and build your own desk.",
      frameLabel: "Finance Terminal — the real system · Screenshot",
      tileHeader: "Terminal snapshot — open the live terminal",
      img: "/home-terminal-preview.jpg",
      imgAlt:
        "Screenshot of the real Finance Terminal: the markets desk with watchlist, chart, options, market news, scorecard, and backtest panels.",
      caption:
        "Screenshot of the real system — a published snapshot, Dec 28, 2026. The demo is the live system.",
      bigLine:
        "A preparation machine: positioning, structure, and filings — the work that happens before the open.",
      chips: ["Charts", "Scorecard", "Options", "Yield curve"],
      cta: "Open the full demo →",
    },
    what: {
      heading: "What is the Finance Terminal?",
      body: "The Finance Terminal is a free markets workstation that puts price, positioning, and primary sources on one desk: full charting with indicators, an 11-signal scorecard for any symbol, options chains with implied volatility and Greeks, the official Treasury yield curve, and the filings, insider, and positioning data most terminals charge extra for — SEC EDGAR, CFTC positioning, FINRA short data — built in from free public sources, and labeled honestly. It shares one news wire with Central Intelligence, so the headline arrives with its source grade attached.",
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
        title: "Stress strip",
        body: "VIX, oil, gold, Bitcoin, and the dollar — the five gauges that price the world's mood.",
        state:
          "Live values unavailable on this page right now — the five gauges publish in the demo, shared from the intelligence wire.",
      },
      {
        title: "World indices",
        body: "15 indices across the Americas, Europe, and Asia-Pacific.",
        state:
          "Live list unavailable on this page right now — index, level, and change publish in the demo, each labeled with its delay.",
      },
      {
        title: "Yield curve",
        body: "The official Treasury par curve, straight from the source.",
        state:
          "Live curve unavailable on this page right now — 3M through 30Y publishes in the demo, dated.",
      },
      {
        title: "Market-moving wire",
        body: "Headlines that cleared the relevance bar — scored, deduplicated by story, source-graded.",
        state:
          "Latest items unavailable on this page right now — the shared wire's economic lane publishes in the demo.",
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
            ["BACKTEST", "A moving-average cross engine that fills at the next bar's open, with fees and slippage charged — no same-bar fantasies."],
          ],
          line: "A signal you cannot inspect is a tip. Every score here shows what it is made of.",
          chips: ["Charting", "11-signal scorecard", "Options Greeks", "Honest backtest"],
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
    minutes: [
      ["0:00", "The desk is already populated", "Watchlist, indices, stress strip, curve, and wire render as the page loads. Nothing to configure first."],
      ["0:40", "Click any symbol", "The full picture opens: chart with indicators, the 11-signal scorecard with its working shown, the options chain, and the filing and insider history for that name."],
      ["2:00", "Check the positioning", "COT, shorts, fails, and holders for the market you are in. Crowded, stretched, or quiet — measured, not guessed."],
      ["3:30", "Ask the agent", "The same agent that runs the intelligence system runs this desk: pull the filing, stage the story behind the move, rebuild the watchlist around your question."],
      ["5:00", "You have seen maybe a tenth of it", "Calendars, auctions, congressional trades, the predictions desk, the paper portfolio — the preparation layer surfaces as your session deepens. It is all in the one application."],
    ],
    counts: [
      ["World indices", "15"],
      ["Signals per scorecard", "11"],
      ["Options data", "IV + 4 Greeks + real OI, ~15-min delayed"],
      ["Filing history", "Full-text, every filing since 2001"],
      ["Insider filings", "Form 4, as filed"],
      ["Positioning", "CFTC COT, semiweekly"],
      ["Short data", "Daily volume + twice-monthly interest"],
      ["Yield curve", "Official Treasury, daily"],
      ["News wire", "626 feeds, relevance-scored"],
      ["Chokepoints scored", "13"],
      ["Energy plants mapped", "34,936"],
      ["Paper portfolio", "Local, unlimited"],
      ["Calendars", "Earnings · Dividends · Splits · IPOs · Auctions"],
    ],
    depth: [
      {
        title: "Charting & the scorecard",
        items: [
          "Lightweight, fast charting with SMA, RSI, and MACD computed locally — plus a real-time websocket lane for crypto",
          "The scorecard's 11 signals split across trend, momentum, value, and positioning — each verdict carries its basis, and insufficient data renders as NO DATA, never as a guessed neutral",
          "Backtests fill at the next bar's open with fees and slippage applied, and the benchmark is computed the same honest way",
        ],
      },
      {
        title: "Options & structure",
        items: [
          "Full Cboe delayed chains: every strike, IV, delta, gamma, theta, vega, and real open interest",
          "Put/call ratios from the exchange's own statistics — parity as a number, labeled with its date",
          "What free data cannot do is stated on the desk itself: no real-time tape, no per-print classification, no live sweep detection — structure and preparation, not trade triggers",
        ],
      },
      {
        title: "Filings, insiders & holders",
        items: [
          "EDGAR submissions, XBRL fundamentals, and full-text search across two decades of filings",
          "Keyword-in-filings alerts: the phrase you care about, flagged the day it is filed",
          "13F changes and congressional trades, each dated by filing — the age of the data is part of the data",
        ],
      },
      {
        title: "Rates, calendars & auctions",
        items: [
          "Treasury daily par yields, auction results with bid-to-cover, and the federal funding backdrop",
          "Earnings, dividend, split, and IPO calendars from exchange data",
          "A real economic calendar: agency release schedules for the date, official sources for the actual — the only honest way to build one for free",
        ],
      },
      {
        title: "The intelligence connection",
        items: [
          "The news wire is shared with Central Intelligence: one wire, relevance-scored and source-graded once, read by both systems",
          "Country risk, chokepoints, sanctions, outages, and energy panels arrive from the intelligence side as shared reads — the terminal never re-fetches what the other system already polls",
          "The predictions desk shows the system call next to platform odds, separately labeled — divergence is the signal, blending is forbidden",
        ],
      },
    ],
    agent: {
      eyebrow: "For operators & agents",
      heading: "One agent. Both systems. It runs the desk.",
      body: "The Finance Terminal and Central Intelligence are two faces of one system, separated by one switch — because prices belong on the desk and off the intelligence map, and context belongs on both. The agent works across the switch for you: it pulls the filing behind the headline, stages the chokepoint score next to the instrument it moves, and grades its own forecasts partly on whether the market actually moved — recorded as evidence, never rendered as a tip.",
      example: [
        "> Why is crude moving this morning?",
        "— Chokepoint desk: Hormuz disruption score up, incidents attached.",
        "— Energy desk: storage and refinery picture, dated.",
        "— Wire: three stories cleared the bar. The filing and the headline, staged below.",
      ],
      bullets: [
        "Shared wire, shared risk panels, shared forecasts — one system, two desks",
        "Every imported headline arrives with its source reliability grade attached",
        "System probabilities are intelligence forecasts with falsifiers — never trading signals, and labeled as such wherever they appear",
        "Local-first desktop app: your watchlist and paper portfolio never leave your machine",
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
      ],
      proItems: [
        "11-signal scorecard, full detail, every symbol",
        "Options chains with Greeks + positioning pack (COT / shorts / FTD)",
        "Filings, insider, 13F, and congressional desks + keyword alerts",
        "Predictions desk + world-risk panels (chokepoints, country risk, energy)",
        "2 desktop keys — Windows & macOS. One Pro covers both products: Central Intelligence and the Finance Terminal.",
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
      ["How does the backtest work?", "A moving-average cross strategy, filled at the open of the bar after the signal — never on the signal bar itself — with fees and slippage charged on every side, against a buy-and-hold benchmark computed the same way. It was verified against hand-computed results before it shipped. It teaches structure; it does not promise returns."],
      ["Why are filings and insiders built in?", "Because they are the primary source, they are public, and they are the data paid terminals most reliably resell. Full-text filing search since 2001, Form 4 insider transactions as filed, 13F holders, and congressional trades — built into the desk at no extra tier, each dated by its filing."],
      ["What is the connection to Central Intelligence?", "One system, two desks, one switch. The terminal shares the intelligence system's news wire, country-risk, chokepoint, sanctions, energy, and forecast layers as read-only context — and keeps prices strictly on the terminal side of the switch, where they belong. One Pro subscription covers both."],
      ["Do I need an account?", "No. The terminal works instantly with no signup. An account only matters when you upgrade to Pro or want your watchlists to follow you across devices."],
      ["Does it work on my computer?", "Yes — native desktop apps for Windows and macOS, plus the web demo in any modern browser. The desktop app is a standalone, finished application. Pro includes two desktop keys, and one Pro covers both products."],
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
              <a className="hp-btn hp-btn-primary" href="#demo">
                {h.primaryCta}
              </a>
              <a className="hp-btn" href="#download">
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
            href="#demo"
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
        <h2 className="hp-h2">What are you trying to find out?</h2>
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
        <p className="hp-asof">{PULSE_AS_OF}</p>
        <div className="hp-pulse-grid">
          {data.pulse.map((card) => (
            <article className="hp-card" key={card.title}>
              <h3 className="hp-h3">{card.title}</h3>
              <p>{card.body}</p>
              <p className="hp-pulse-state">{card.state}</p>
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

      {/* S7 · Zero to oriented */}
      <section className="section reveal hp-section">
        <span className="section-index">ZERO TO ORIENTED</span>
        <h2 className="hp-h2">What happens in your first five minutes?</h2>
        <p className="body-copy hp-lede">
          No tour, no empty states, no signup wall. This is what actually happens in the first five minutes.
        </p>
        <ol className="hp-timeline">
          {data.minutes.map(([time, title, body]) => (
            <li key={time}>
              <span className="hp-time">{time}</span>
              <div>
                <h3 className="hp-h3">{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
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
            <a className="hp-btn" href="#demo">Launch the demo</a>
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
            <a className="hp-btn hp-btn-primary" href="#pricing">See Pro →</a>
          </article>
        </div>
        <p className="body-copy">{data.pricing.under}</p>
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
        <div className="hp-ctas">
          <a className="hp-btn hp-btn-primary" href="#demo">
            Launch the demo — Free
          </a>
          <a className="hp-btn" href="#pricing">
            Or see Pro plans →
          </a>
        </div>
      </section>

    </>
  );
}
