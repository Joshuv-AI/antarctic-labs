// Server-rendered static pages for the site's main routes.
//
// Served by functions/_middleware.js to crawler and reviewer user
// agents only (the same BOT_UA gate as the entry pages in
// functions/tower-of-babel/library/[id].js); human visitors always get
// the React SPA untouched.
//
// Why this exists (2026-11-03, AdSense fix): on 2026-11-02 Google
// rejected antarctic-labs.com for AdSense with "Google-served ads on
// screens without publisher-content" and "Low value content". Every
// route served the same 11 KB app shell — a branded loading screen and
// 39 words — to any reader that does not run the app, and the ad
// review crawlers (AdsBot, Mediapartners-Google) were not on the
// entry pages' crawler list at all. These pages mirror the app pages'
// real copy (sources: src/content/site.js, operator.js, government.js,
// tower-of-babel.js, tower-api.js, faq.js, and the Privacy page in
// src/pages.jsx) so a non-JS reader sees the same substance a visitor
// gets. Keep the copy in sync when the sources change.

import { curationStreamHtml } from "./curation.js";

const SITE = "https://antarctic-labs.com";
const ADS_SCRIPT =
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9404729840269984" crossorigin="anonymous"></script>';

const NAV = `<header>
<nav>
<a href="/">Antarctic Labs</a> ·
<a href="/tower-of-babel">Tower of Babel</a> ·
<a href="/tower-of-babel/library">Library</a> ·
<a href="/about">About</a> ·
<a href="/contact">Contact</a> ·
<a href="/privacy">Privacy Policy</a>
</nav>
</header>`;

const FOOT = `<footer>
<p><a href="/">Antarctic Labs</a> · <a href="/tower-of-babel">Tower of Babel</a> · <a href="/tower-of-babel/library">Library</a> · <a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/government-contracting">Government Contracting</a> · <a href="/tower-of-babel/donate">Donate</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a> · <a href="/rights-and-sources">Rights &amp; Sources</a></p>
<p>© 2026 Antarctic Labs. All rights reserved.</p>
</footer>`;

// 404 footer (2026-12-29): the not-found page carries the homepage's
// footer construction (pass 4) — centered mark + wordmark, product link
// row, copyright line, divider, legal row — with the Central
// Intelligence link set. Dashboard points at the demo itself (/demo/):
// the homepage footer's #demo anchor does not exist on this page.
const FOOT404 = `<footer style="text-align: center; margin-top: 3rem;">
<div>
<svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
<circle cx="24" cy="24" r="21" stroke="#0f5d75" stroke-width="1.6" opacity="0.9" />
<ellipse cx="24" cy="24" rx="21" ry="8.5" stroke="#0f5d75" stroke-width="1" opacity="0.55" />
<ellipse cx="24" cy="24" rx="8.5" ry="21" stroke="#0f5d75" stroke-width="1" opacity="0.55" />
<path d="M7 26 L17 26 L20.5 19 L25 31 L28.5 24.5 L31 26 L41 26" stroke="#0f5d75" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
</svg>
<div style="letter-spacing: 0.18em; font-size: 0.85rem; margin-top: 0.35rem;">ANTARCTIC LABS</div>
</div>
<nav aria-label="Product pages" style="margin-top: 1rem;">
<a href="/demo/">Dashboard</a> · <a href="/about">About</a> · <a href="/sources">Sources</a> · <a href="/docs">Docs</a> · <a href="https://github.com/Joshuv-AI/antarctic-labs">GitHub</a> · <a href="/contact">Contact</a>
</nav>
<p>© 2026 Antarctic Labs · Built by Joshua Almodovar</p>
<hr />
<p><a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
</footer>`;

// Footer self-link rule (Joshua 2026-11-20): the footer never links to
// the page you are already on. On the four trust pages the static footer
// omits the current page's own trust link and keeps the other three;
// every other page keeps the full FOOT above, unchanged. (The 404 page
// uses FOOT404 below: its path is never one of the four.)
const TRUST_PATHS = ["/contact", "/privacy", "/terms", "/rights-and-sources"];
const TRUST_LABELS = {
  "/contact": "Contact",
  "/privacy": "Privacy Policy",
  "/terms": "Terms",
  "/rights-and-sources": "Rights &amp; Sources",
};
// Canonical product footer (2026-12-30, page-set merge): the merged
// product pages (and the homepage) carry the homepage footer — mark,
// wordmark, Dashboard / About / Sources / Docs / GitHub, copyright
// line, divider, Terms / Privacy — with the current page's own link
// omitted, homepage included (its own link is Dashboard). Dashboard
// points at /demo/ here for the same reason as FOOT404: these static
// documents have no #demo anchor of their own.
const PRODUCT_PATHS = ["/", "/about", "/sources", "/docs", "/terms", "/privacy"];
const PRODUCT_OMIT = {
  "/": "/#demo",
  "/about": "/about",
  "/sources": "/sources",
  "/docs": "/docs",
  "/terms": "/terms",
  "/privacy": "/privacy",
};
function footProduct(path) {
  const omit = PRODUCT_OMIT[path];
  const links = [
    ["/demo/", "Dashboard"],
    ["/about", "About"],
    ["/sources", "Sources"],
    ["/docs", "Docs"],
    ["https://github.com/Joshuv-AI/antarctic-labs", "GitHub"],
    ["/contact", "Contact"],
  ]
    .filter(([href]) => href !== omit && !(path === "/" && href === "/demo/"))
    .map(([href, label]) => `<a href="${href}">${label}</a>`)
    .join(" · ");
  const legal = [
    ["/terms", "Terms"],
    ["/privacy", "Privacy"],
  ]
    .filter(([href]) => href !== omit)
    .map(([href, label]) => `<a href="${href}">${label}</a>`)
    .join(" · ");
  return `<footer style="text-align: center; margin-top: 3rem;">
<div>
<svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
<circle cx="24" cy="24" r="21" stroke="#0f5d75" stroke-width="1.6" opacity="0.9" />
<ellipse cx="24" cy="24" rx="21" ry="8.5" stroke="#0f5d75" stroke-width="1" opacity="0.55" />
<ellipse cx="24" cy="24" rx="8.5" ry="21" stroke="#0f5d75" stroke-width="1" opacity="0.55" />
<path d="M7 26 L17 26 L20.5 19 L25 31 L28.5 24.5 L31 26 L41 26" stroke="#0f5d75" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
</svg>
<div style="letter-spacing: 0.18em; font-size: 0.85rem; margin-top: 0.35rem;">ANTARCTIC LABS</div>
</div>
<nav aria-label="Product pages" style="margin-top: 1rem;">
${links}
</nav>
<p>© 2026 Antarctic Labs · Built by Joshua Almodovar</p>
<hr />
<p>${legal}</p>
</footer>`;
}

function footFor(path) {
  if (PRODUCT_PATHS.includes(path)) return footProduct(path);
  if (!TRUST_PATHS.includes(path)) return FOOT;
  const anchor = `<a href="${path}">${TRUST_LABELS[path]}</a>`;
  return FOOT.replace(` · ${anchor}`, "").replace(`${anchor} · `, "");
}

// FAQ JSON-LD parity (2026-11-11 discoverability fix): the app's API
// page emits a FAQPage node (src/seo.js faqsForPath) and renders the
// questions visibly, but this static render historically carried no
// FAQPage node at all — and did not even carry the questions. The Q&A
// below is copied VERBATIM from src/content/tower-api.js (apiPage.faqs);
// keep the copy in sync when the source changes.
// (The library page's QUESTIONS section was removed 2026-11-12 on
// Joshua's order — that Q&A lives on the Privacy Policy page now — so
// the library static render carries no FAQ and no FAQPage node.)
// Homepage FAQ (2026-12-28 homepage pivot): the app homepage
// renders the 12-question Central Intelligence FAQ (homeFaqs in
// src/content/faq.js) and emits its FAQPage node, so this static
// homepage carries HOME_FAQS below, copied verbatim from the same
// source — keep in sync.
const API_FAQS = [
  {
    q: "Is there a free API for Project Gutenberg texts?",
    a: "Project Gutenberg itself has no official API; that gap is why third-party services like Gutendex exist, and Gutendex serves metadata only. The Tower of Babel takes the other approach: a free, keyless catalog over 2,557,924 works — Gutenberg-sourced public domain works included — serving the full text of each work whose text is present as a plain .txt file, not just metadata. Confirm with a request before assuming text exists.",
  },
  {
    q: "How can my AI agent access public domain books?",
    a: "Download https://antarctic-labs.com/catalog.json, filter the records by title, collection, creator, or rights_status, then GET the download_url of each work you want. The texts are plain UTF-8 .txt at predictable URLs shaped like /tower-of-babel/<artifact_id>.txt. No key, no sign-up, no published rate limit. Confirm each URL returns 200 before treating the text as present — download_status is not perfectly current, so the HTTP response is the reliable signal. Index what you need, and re-fetch the catalog on a schedule for new holdings.",
  },
  {
    q: "Does the API return full text or just metadata?",
    a: "Full text, where present. The catalog record is metadata; the download_url on a record with a live text file points to the complete work as a plain text file — the deliberate difference from metadata-only book APIs, which tell you a book exists but make you find the text elsewhere. Availability varies per record, so confirm with the HTTP response.",
  },
  {
    q: "Do I need an API key? Are there rate limits?",
    a: "Not for the catalog itself: no key, no account, no published rate limit on the static surface — static files on CDN-backed hosting. The keyed API v1 is separate: a free key by email at 50 requests/day, Pro at 500/day, and Commercial unlimited. Reasonable behavior still applies on the keyless surface: download the catalog once and cache it, fetch only the texts you need, and do not hammer the host with parallel thousands-wide crawls.",
  },
  {
    q: "Can I use these texts commercially, including for training data?",
    a: "It depends on the record. Each catalog entry carries rights_status and license fields; most readable works are public domain, which permits commercial use and training. Read those two fields on every record you use. The site makes no blanket grant beyond what each record's stated rights allow, and it offers no legal advice on edge cases.",
  },
  {
    q: "Is there a search endpoint or an MCP server?",
    a: "Both. Search is API v1's GET /api/v1/search: keyless cursor pagination over the catalog, or — with a free or paid key — ranked results that count against the key's daily limit. An MCP server is live at https://antarctic-labs.com/mcp with four read-only tools (search_works, get_work, list_collection, list_group) over the same catalog, no key required. The keyless pattern — download catalog.json once, filter and search it locally — remains the primary surface.",
  },
  {
    q: "How fresh is the catalog? How do I stay current?",
    a: "The catalog grows daily as new holdings are added. There is no changelog feed; re-fetch catalog.json on a schedule (weekly is reasonable) and diff artifact_id values against your local copy. Artifact IDs are not reused, so a text URL that returned 200 keeps returning the same text, and new records appear as additions.",
  },
];

// Homepage FAQ (2026-12-28 homepage pivot): copied VERBATIM from
// src/content/faq.js (homeFaqs) — the 12 Central Intelligence
// questions the app homepage renders in its FAQ accordion and emits
// as FAQPage JSON-LD. Keep in sync with that source.
const HOME_FAQS = [
  {
    q: "Is Central Intelligence really free?",
    a: "Yes. The live map costs $0 with no signup and no trial clock: the full globe, local boards, place debriefs, breaking alerts, and monitoring surfaces. Pro adds the decision layer — agent operation, delivered alerts, unlimited boards, forecasts and digests, the full energy panel, and the full agent interface. No ads. On the desktop app, no account means there is no user data to sell.",
  },
  {
    q: "What is a global intelligence dashboard?",
    a: "A single live view that fuses signals most tools keep separate: conflict events, ship and aircraft tracking, shipping chokepoints, satellites, subsea cables, pipelines, cameras, and cyber threats — on one real-time map, with scoring and briefs on top. Central Intelligence is a free one — that also works at street level.",
  },
  {
    q: "Where does the data come from?",
    a: "From dozens of attributed public sources, named on every panel: GDELT for conflict and headlines, USGS and EMSC for seismic, NASA FIRMS for fires, OpenSky and ADS-B sources for aircraft, Digitraffic for Baltic vessels, CISA for known exploited vulnerabilities, IODA for outages, OFAC for sanctions — plus 626 curated news feeds in 14 packs. Every panel cites its sources and timestamps inline.",
  },
  {
    q: "Can I watch chokepoints like Hormuz or Bab el-Mandeb in real time?",
    a: "You can watch all 13 scored chokepoints, with disruption scores built from warnings, incidents, and war-zone status. Vessel crossings are shown only where a real vessel layer covers that water today — currently the Baltic — and the panel says so plainly where coverage does not exist yet. A score never invents a ship count.",
  },
  {
    q: "How is this different from a conflict map?",
    a: "Conflict is one layer. Central Intelligence fuses conflict with movement, infrastructure, cameras, markets context, and cyber — then scores the convergence: instability, posture, corroborated alerts, and daily briefs. And it goes the other direction too: down to a 100 km board around any place you name.",
  },
  {
    q: "Why should I trust an alert?",
    a: "Because an alert has to clear a fixed gate. It fires on fused stories scoring 70 or above, deduplicated by story so the same event cannot spam you twice, with surge detection per source on top. Every alert links the evidence it fired on — corroborators, sources, and timeline — so you can check it in one click.",
  },
  {
    q: "Can I use it in the field, or only at a desk?",
    a: "It was built for the field first. Daughter boards, the field planner, markup, pins, and location debriefs exist for someone who is moving: what is around you, what is bearing in, what changed while you traveled. The desktop app is the full system; the web demo runs anywhere a browser does.",
  },
  {
    q: "What is a daughter board?",
    a: "A complete local board scoped to any center point and a 100 km radius — roads, cameras, river gauges, outages, fuel, medical, shelter, and live movement for that ground, plus an inbound layer for everything outside the circle that affects it. The parent stays global. The board is yours.",
  },
  {
    q: "Do I need an account?",
    a: "No. The dashboard works instantly with no signup. An account only matters when you upgrade to Pro or want your boards and settings to follow you across devices.",
  },
  {
    q: "Does it work on my computer?",
    a: "The desktop app is Windows, plus the web demo in any modern browser. The desktop app is a standalone, finished application: install it, open it, and the system is live. Pro includes two desktop keys (Windows).",
  },
  {
    q: "What does the agent actually do?",
    a: "It operates the system. Ask it about a place, a country, or a story and it refreshes the right sources, queries the fused store, stages the evidence in conversation, and rebuilds boards around your question. It can change watchlists, trackers, and board definitions — every change logged, every change reversible. The same 140 actions are published to your own agent over MCP — 67 read-only tools free, the full set on Pro — and chat runs on your own model key, which never leaves your machine. You talk. It drives.",
  },
  {
    q: "Is my activity tracked?",
    a: "On the desktop app, no. It runs locally, with no telemetry and no account required for the free system, and no cloud copy of what you looked at. The public web demo serves published snapshots — it does not build a profile of its visitors.",
  },
];

function faqPageNode(faqs) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

// Google Preferred Sources deeplink (2026-11-11): the plain-link form
// only — Google's JS button form loads publisher.js sitewide and is
// deliberately not used. The feature is per-user personalization
// (readers who pick a source see it surfaced more in their own AI
// Overviews / AI Mode); the copy makes no ranking claim.
const PREFERRED_SOURCE_LINE = `<p><a href="https://www.google.com/preferences/source?q=antarctic-labs.com" target="_blank" rel="noopener">Add Antarctic Labs as a preferred source on Google</a></p>`;

// Visible FAQ block, mirroring the app API page's Questions section
// shape (h2 + h3/p pairs), generated from the same verbatim data as
// the FAQPage JSON-LD so the two can never drift apart.
function faqSection(faqs) {
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  return (
    `<h2>Questions</h2>\n` +
    faqs.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join("\n")
  );
}

function doc({ path, title, description, body, faq, canonicalOverride }) {
  const canonical = canonicalOverride
    ? SITE + canonicalOverride
    : SITE + (path === "/" ? "/" : path);
  const graph = [
    {
      "@type": "Organization",
      name: "Antarctic Labs",
      url: "https://antarctic-labs.com/",
      email: "hello@antarctic-labs.com",
    },
    {
      "@type": "WebSite",
      name: "Antarctic Labs",
      url: "https://antarctic-labs.com/",
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate:
            "https://antarctic-labs.com/tower-of-babel/library?q={search_term_string}",
        },
        "query-input": "required name=search_term_string",
      },
    },
  ];
  if (faq) graph.push(faqPageNode(faq));
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
    /</g,
    "\\u003c"
  );
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title}</title>
<meta name="description" content="${description}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="canonical" href="${canonical}" />
<link rel="alternate" type="application/rss+xml" title="Tower of Babel — From the Stacks" href="/feed.xml" />
<link rel="alternate" type="application/atom+xml" title="Tower of Babel — From the Stacks" href="/atom.xml" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:url" content="${canonical}" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<script type="application/ld+json">
${jsonLd}
</script>
${ADS_SCRIPT}
<style>
body { font-family: Georgia, "Times New Roman", serif; max-width: 760px; margin: 2rem auto; padding: 0 1rem; line-height: 1.65; color: #191919; }
.home-faq-static > summary { font-size: 1.3rem; font-weight: 700; cursor: pointer; padding: .5rem 0; }
h1 { line-height: 1.15; } h2 { margin-top: 2rem; }
nav a, footer a { color: #0f5d75; }
table { border-collapse: collapse; } th, td { text-align: left; padding: .3rem .8rem .3rem 0; vertical-align: top; }
</style>
</head>
<body>
${NAV}
<main>
${body}
</main>
${footFor(path)}
</body>
</html>
`;
}

const PAGES = {
  "/": {
    path: "/",
    title: "Central Intelligence — Free Live Intelligence Dashboard | ANTARCTIC LABS",
    description:
      "A free live intelligence dashboard: 626 OSINT feeds, 26,869 public cameras, and 66,101 infrastructure points fused on one live map. Free — no signup.",
    faq: HOME_FAQS,
    body: `<h1>Real-time intelligence, built for the field</h1>
<p>By the time it is news, you already knew. Free · No signup · Loads in seconds.</p>
<p>Central Intelligence is a free, live intelligence dashboard that streams 626 news and OSINT feeds from dozens of attributed sources onto one live map — a globe for the whole picture, and dense local boards for wherever you actually are. It fuses geopolitics, movement, infrastructure, weather, energy, and cyber signals, and correlates them so converging events surface before the headlines do. Every figure is sourced. Every score shows its working. Best for analysts, journalists, operators, researchers, and anyone who needs to know what is happening around them — at home, or on the move. Built to be used in the field, day to day, in transit — not just at a desk.</p>
<h2>The system in numbers</h2>
<p>44 live source adapters · 626 news &amp; OSINT feeds, live · 1,333 feeds catalogued · 26,869 public cameras · 66,101 infrastructure points · 93,440 entities resolved · 14,807 ports · 5,287 airports · 34,936 power plants · 735 subsea cables · 13 chokepoints scored · 29 curated regions · 10,150 TV channels · 39,505 radio stations · 96 satellites tracked · 4,653 ground stations · 2,354 graded forecast outcomes · 7 system forecasts live now.</p>
<h2>Two products, one switch</h2>
<p>The homepage toggles between Central Intelligence and the Finance Terminal — a free markets workstation with full charting, an 11-signal scorecard, options chains with Greeks, the official Treasury yield curve, and SEC EDGAR, CFTC, and FINRA desks built in. One Pro subscription covers both products.</p>
<h2>Access</h2>
<p>Free is the observatory. Pro is the operations room.</p>
<p>The dashboard is free — the full globe, the boards, every layer except the gated decision layer. No signup, no trial clock. Pro adds the operator.</p>
<p><strong>Free plan — $0.</strong> The free tier is a full product, not a trial.</p>
<ul>
<li>Full globe + local boards</li>
<li>All map layers except the Pro decision layer</li>
<li>Place debriefs, instability scores, chokepoints, cables</li>
<li>Region alerts on the dashboard — watch any region free</li>
<li>67 read-only agent tools over MCP — and every table exports as CSV or JSON</li>
</ul>
<p><a href="/demo/">Launch the demo</a></p>
<p><strong>Pro plan — $20 / month.</strong> Act on live signals:</p>
<ul>
<li>Agent operation — the agent runs the system with you, in conversation</li>
<li>Delivered region alerts — push and webhook, not just on-screen</li>
<li>Full agent access — all 140 actions over MCP</li>
<li>Unlimited daughter boards + inbound-effects layer</li>
<li>Forecasts, predictions desk, scheduled digests, and the full Energy Complex</li>
<li>2 desktop keys (Windows)</li>
</ul>
<p><a href="https://buy.stripe.com/14A14m9pBfOA2VI7UG4gg00">Get Pro — $20/month</a></p>
<p>$20/month through Stripe. Renews until you cancel — cancel anytime and Pro runs to the end of the paid period. Fees already paid aren't refunded except where the law requires it.</p>
<p>Your two desktop keys are emailed to the address you check out with.</p>
<p>Pro pays for the feeds and the compute. The map stays free because a map everyone can check is worth more than a map nobody can.</p>
<p>Questions before you buy? <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a></p>
<p>For informational purposes only. Nothing on this page or in these products is financial, investment, legal, security, or safety advice. Verify what you see, and consult a qualified professional before decisions where an error could cause loss or harm.</p>

<details class="home-faq-static">
<summary>Questions, answered</summary>
${faqSection(HOME_FAQS)}
</details>`,
  },

  "/download": {
    path: "/download",
    title: "Download — Antarctic Labs Desktop | ANTARCTIC LABS",
    description:
      "Download the Antarctic Labs desktop app for Windows: Central Intelligence and the Finance Terminal in one free, local-first install. Version 1.1.0, with the published SHA-256.",
    body: `<h1>Take it with you.</h1>
<p>The full system as a standalone Windows app — Central Intelligence and the Finance Terminal in one download. Local-first: no account for the free tier, and your data stays on your machine.</p>
<h2>The file</h2>
<p>Antarctic Labs Desktop, version 1.1.0 — released December 31, 2026. One zip for Windows, 382,593,621 bytes (382.6 MB). Free — the same free tier as the web demo.</p>
<p><a href="https://downloads.antarctic-labs.com/agent-dashboard-v1.1.0.zip">Download for Windows — Free</a></p>
<p>SHA-256: f0580eb7ffa1de25348a5cde11c4cc633934e54fc94c3a0a5e02d35a3ffc15d0 — the same hash printed in the app's update manifest. If the file you downloaded hashes to anything else, it is not the file we published.</p>
<h2>What's inside</h2>
<p>Everything the web demo shows, running on your own machine: the full intelligence board — live map, regions, alerts, the 20-tool suite — and the Finance Terminal, strategy workshop included. The agent interface is built in: 144 actions over MCP, bring your own key — the app runs on your model, never on ours. The runtime is bundled in the zip; there is nothing else to install.</p>
<h2>Install</h2>
<p>Unzip the file anywhere, open the folder, and run Start-AgentDashboard.bat. The app starts quietly in its own window — no console, no setup wizard. To remove it, delete the folder. A compiled installer (Inno Setup) is in preparation; this release ships as the portable zip.</p>
<p>One honest note: this build is not code-signed yet, so Windows SmartScreen will warn the first time you run it. The warning is about the missing signature, not the contents — the SHA-256 above is how you verify the file itself. Signing arrives before public sales begin; until then, the hash is the proof.</p>
<h2>Pro</h2>
<p>Pro is $20/month and includes two desktop keys — activate a copy from the GET PRO panel inside the app. Already bought Pro? <a href="/pro/claim">Claim your key</a>. What the systems do is written up in the <a href="/docs">Docs</a>. Questions before you buy? <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a></p>
<p><a href="https://buy.stripe.com/14A14m9pBfOA2VI7UG4gg00">Get Pro — $20/month</a></p>`,
  },

  "/about": {
    path: "/about",
    title: "About — Central Intelligence | ANTARCTIC LABS",
    description:
      "About Antarctic Labs and Central Intelligence: a free live intelligence dashboard fusing 626 OSINT feeds, 26,869 public cameras, and 66,101 infrastructure points on one map — the lab, the method, and the people.",
    body: `<h1>Antarctic Labs builds live intelligence systems — and trades on infrastructure it owns.</h1>
<p>Antarctic Labs is a proprietary trading and computing firm. Its public products are Central Intelligence — a free, live intelligence dashboard that fuses 626 news and OSINT feeds from dozens of attributed sources onto one map — and the Finance Terminal, a free markets workstation built on public data. The lab also keeps the Tower of Babel, a preservation library of 2,557,924 works, free to read. We trade our own capital on infrastructure we own. We do not build for clients, and we do not sell services.</p>
<h2>What it covers</h2>
<p>Most intelligence tools show one slice of reality: a conflict map, a ship tracker, a market terminal, a weather feed. Central Intelligence puts the slices on one surface so they can explain each other.</p>
<h3>Geopolitics and conflict</h3>
<p>A posture assessment for 186 countries and an instability score with a published formula, computed from a fused event store — conflict, unrest, force movements, and official statements, each graded with its corroboration shown.</p>
<h3>Regions</h3>
<p>The map is organized into 29 curated geopolitical regions, each with a live pulse in the picker and a page of its own — reporting volume, instability, and posture computed from the same fused store. You can draw and name your own region and have it watched the same way; daughter boards are the street-level tier underneath.</p>
<h3>Movement</h3>
<p>Civil and military aircraft merged from three independent sources and deduplicated, Baltic vessel traffic, transit and rail in one model with live and scheduled traffic labeled apart, and 13 maritime chokepoints under continuous scoring.</p>
<h3>Infrastructure</h3>
<p>66,101 infrastructure points on the map: 735 subsea cables, pipelines, 34,936 power plants, ports, airports, and the grids that connect them — so a disruption can be read against what it actually runs through.</p>
<h3>Cameras and the ground</h3>
<p>26,869 public cameras across 17 networks, zoom-gated so the map stays readable, and daughter boards: a complete local picture built around any point on Earth at a 100 km radius — roads, gauges, outages, fuel, medical, shelter.</p>
<h3>Live media</h3>
<p>10,150 television channels and 39,505 radio stations carried on the same map, following the part of the world you are looking at — the local word from the place itself, beside the data about it. Catalog counts, dated on the Sources page; a listing never promises a stream plays.</p>
<h3>Space</h3>
<p>96 tracked satellites, 4,653 ground stations, and 25 spaceports, with airspace areas and the orbital layer carried on the same globe as everything else.</p>
<h3>Energy, hazards, and cyber</h3>
<p>The energy complex — plants, pipelines, storage, and flows — beside seismic and fire lanes, severe-weather surfacing only when it is severe, internet outage detection, and the known-exploited-vulnerability catalog.</p>
<h2>How it works</h2>
<p>Central Intelligence has no newsroom and no human editors. It leans on method.</p>
<ul>
<li><strong>Published methodology, not a black box.</strong> The instability score's formula, weights, and bands are published in full on the Sources page.</li>
<li><strong>Sources named on every panel.</strong> Every panel cites the sources behind it and timestamps its readings inline. Where a lane is down, the panel names it down.</li>
<li><strong>Convergence over noise.</strong> An alert has to clear a fixed gate: fused stories scoring 70 or above, deduplicated by story, with surge detection per source on top. Every alert links the evidence it fired on.</li>
<li><strong>Forecasts with a record.</strong> System forecasts carry a probability, a documented basis, a falsifier, and a hard horizon date — and the ledger grades them: 2,354 outcomes scored so far.</li>
<li><strong>Agent-operated, and open to your agent.</strong> The system is run by its agent: it refreshes sources on demand, queries the fused store, stages evidence in conversation, and mutates watchlists, boards, and configuration — every change logged, every change reversible. The same registry — 140 actions — is published to your own agent over MCP: 67 read-only tools on the free tier, the full set on Pro, every token revocable and every action audit-logged. Chat runs bring-your-own-key: your model, on your machine, and our servers never see your keys.</li>
</ul>
<h2>Two products, one switch</h2>
<table>
<tr><th>Product</th><th>What it is</th></tr>
<tr><td>Central Intelligence</td><td>The live world picture: geopolitics, movement, infrastructure, cameras, and cyber on one map, with scoring and briefs on top.</td></tr>
<tr><td>Finance Terminal</td><td>The markets workstation: full charting, an 11-signal scorecard, options with Greeks, the Treasury curve, the strategy workshop, Paper Lab v2, and the SEC, CFTC, and FINRA desks — reached from the same homepage switch. The two systems share one watchlist, merged country pages, a 21-exchange market clock, and a command bar.</td></tr>
</table>
<p>It runs wherever you work: the web demo in any modern browser, free with no signup — the same system, read-only, refreshed through the day; a standalone desktop application for Windows; and in the field, through daughter boards, the field planner, markup, pins, and location debriefs.</p>
<p>44 source adapters · 626 news &amp; OSINT feeds · 26,869 public cameras · 66,101 infrastructure points · 29 curated regions · 49,655 TV &amp; radio stations. Counts read from the running system's own catalogs, December 30, 2026.</p>
<h2>Free is the observatory. Pro is the operations room.</h2>
<p>The dashboard is free — the full globe, the boards, every layer except the gated decision layer. No signup, no trial clock. Pro, at $20 a month, adds agent operation, delivered region alerts (push and webhook), full agent access — all 140 actions over MCP, where free includes 67 read-only tools — unlimited daughter boards with the inbound-effects layer, forecasts and the predictions desk, scheduled digests, the full Energy Complex, priority refresh across sources, and two desktop keys (Windows). One Pro subscription covers both products.</p>
<h2>Origin</h2>
<p>Antarctic Labs began in October 2026, as a proprietary trading and computing firm working from one position: own the hardware, own the systems, and let the results decide what grows. Central Intelligence and the Finance Terminal are the systems the firm built for its own work — watching the world its capital moves through, and the markets it moves through it in — released as public products, with the map free.</p>
<h2>Mission</h2>
<p>A clear picture of the world should not be a luxury good, priced for governments and funds and out of everyone else's reach. The goal is a credible, live picture of the world that anyone with a browser can open — with every figure sourced, every score showing its working, and nothing behind the map hidden from the people reading it.</p>
<h2>Who builds it</h2>
<p>Antarctic Labs is built and run by Joshua Almodovar, its founder — operations, logistics, and accounting, and the direction of the firm. Andrew Owens leads engineering and systems: the trading algorithms developed in-house, the server build, and the systems the firm runs on.</p>
<table>
<tr><th scope="row">Structure</th><td>Private partnership</td></tr>
<tr><th scope="row">Base</th><td>United States</td></tr>
<tr><th scope="row">Client work</th><td>None</td></tr>
<tr><th scope="row">Founded</th><td>October 2026</td></tr>
</table>
`
  },

  "/government-contracting": {
    path: "/government-contracting",
    title: "Small Business Government Contracting | ANTARCTIC LABS",
    description:
      "Antarctic Labs is developing toward public-sector work: AI analyst workflows, data systems, and automation for primes — pilots, SBIR/STTR, and teaming.",
    body: `<h1>Where we're heading.</h1>
<p>Antarctic Labs is an independent technology lab building operational AI, automation, and data systems for commercial clients today. Government contracting is where this practice is heading — subcontract partnerships, phased R&amp;D programs, and competitive prototypes with defense and public-sector teams.</p>
<h2>A technical specialist developing toward public service.</h2>
<p>Primes don't need another generalist. They need small technical specialists who can prove a capability against a real operational problem — analyst workflows, data at scale, geospatial fusion, automation that removes real bottlenecks. That is what Antarctic Labs builds.</p>
<p>This practice is emerging. The technical foundation is being laid now through commercial delivery — working systems, documented methods, demonstrated prototypes. Registrations, phased R&amp;D programs, and prime partnerships are the next phase, pursued deliberately and stated honestly.</p>
<h2>Where we fit today</h2>
<p>Narrow technical lanes, each grounded in systems already built and operating for commercial clients — the expansions from here are prototypes, not promises.</p>
<h3>Analyst workflows</h3>
<p>AI systems that work through operational problems: triage, extraction, and summarization that cut hours of manual review.</p>
<h3>Data at scale</h3>
<p>Ingestion, cleaning, and structuring that turn scattered or unstructured material into usable datasets and archives.</p>
<h3>Geospatial fusion</h3>
<p>Live data fusion and visualization for a clear operational picture — built and running today.</p>
<h3>Workflow automation</h3>
<p>Browser automation and operational pipelines that remove repetitive work from real processes.</p>
<h3>Secure software</h3>
<p>Web applications and internal tools — designed, built, tested, and documented.</p>
<h3>Rapid prototypes</h3>
<p>Small, sharply-scoped unclassified builds that prove a capability before anyone commits to more.</p>
<h2>How we'll engage</h2>
<h3>Prototype pilots</h3>
<p>Sharply-scoped demonstrations against a real operational problem — the fastest way to prove fit.</p>
<h3>SBIR / STTR &amp; OTA</h3>
<p>Phased R&amp;D topics and rapid-prototype programs built for nontraditional vendors — the designed on-ramp for an emerging practice.</p>
<h3>Subcontract teaming</h3>
<p>Technical execution under an experienced prime: a specialist partner for AI, automation, and data systems.</p>
<p>Status note: Antarctic Labs does not currently hold government contracts, registrations, certifications, security clearances, or past performance as a government vendor. The technical work described on this page is real; the public-sector practice is under active development.</p>`,
  },
};

PAGES["/privacy"] = {
  path: "/privacy",
  title: "Privacy Policy — Central Intelligence | ANTARCTIC LABS",
  description:
    "Privacy Policy for Central Intelligence and antarctic-labs.com: no account on the free tier, no sale of personal data, preferences stored on your device, and Pro payments processed by Stripe.",
  body: `<h1>Privacy policy</h1>
<p>Last updated: December 30, 2026. This policy explains how Antarctic Labs handles information when you use Central Intelligence, the Finance Terminal, and this website. It is written in plain language and is not legal advice.</p>
<h2>The short version</h2>
<ul>
<li>The free dashboard works without an account and without signup.</li>
<li>We do not sell your personal data.</li>
<li>Your preferences and boards live in your browser or in the desktop app, on your device.</li>
<li>Pro payments are processed by Stripe — your full card number never touches our servers.</li>
</ul>
<h2>Information we collect</h2>
<p><strong>Account information.</strong> The free tier has no account. If you subscribe to Pro, we hold the email address attached to your subscription and your plan state, so the subscription can be managed.</p>
<p><strong>Payment information.</strong> Subscriptions are processed by Stripe. Your full card details are entered with and held by Stripe; Antarctic Labs never receives or stores your full card number. We receive limited billing metadata — plan, status, and the card's last four digits — needed to run the subscription.</p>
<p><strong>Usage and diagnostics.</strong> This website uses PostHog for privacy-oriented, anonymous visitor analytics — page views and an anonymous identifier kept between visits — and our host, Cloudflare, keeps standard server and request logs (IP address, user agent, request metadata) for security and reliability. The Tower of Babel library pages show advertising served by Google AdSense, which uses cookies as described below; the dashboard pages carry no advertising.</p>
<p><strong>Preferences.</strong> Settings such as your homepage view choice, watchlists, and board definitions are stored in your browser's local storage or in the desktop app on your device — not on our servers.</p>
<p><strong>The desktop app.</strong> The desktop application runs locally, with no telemetry and no account required for the free system. There is no cloud copy of what you looked at.</p>
<p><strong>Bring-your-own-key.</strong> Agent chat and agent operation support bring-your-own-key model access: you supply your own model provider key, it is stored and used on your machine, and requests go from your machine to your provider. Our servers never receive, transmit, log, or store your provider keys.</p>
<p><strong>Agent-interface tokens.</strong> Tokens for the programmatic agent interface are credentials we issue: they are stored hashed, shown once at issue, and revocable by you at any time from within the app. We never share them.</p>
<p><strong>Cookies.</strong> Essential storage keeps the site working and remembers preferences on this device. Analytics storage is the anonymous PostHog identifier described above. On the library pages only, Google AdSense advertising cookies apply: you may opt out of personalized advertising at <a href="https://adssettings.google.com">Google Ads Settings</a> and <a href="https://www.aboutads.info">aboutads.info</a>, and you can refuse or delete cookies in your browser at any time, though some features may work less well without them.</p>
<h2>How we use information</h2>
<p>To operate and secure the service, process subscriptions, understand anonymous traffic patterns well enough to keep the site fast and reliable, and answer you when you write to us. That is the whole list.</p>
<h2>Processors</h2>
<p>A small set of providers processes data on our behalf to run the service: Cloudflare (hosting and content delivery — request metadata), PostHog (anonymous website analytics — page views and an anonymous identifier), Stripe (Pro payments — the billing details you give it; we receive plan, status, and last four digits), and Google (AdSense advertising on the library pages only). We share nothing beyond what each needs to do its job, and we sell nothing to anyone.</p>
<h2>Data retention</h2>
<p>Subscription records are kept while the subscription is active and as long afterward as tax and accounting rules require. Server logs are retained on a rolling, limited basis. Preferences stored on your device stay until you clear them.</p>
<h2>Your rights</h2>
<p>Depending on where you live — including under the EU/UK GDPR and the California CCPA/CPRA — you may have the right to access, correct, export, or delete your personal data, and to object to or restrict certain processing. If we hold personal information about you — in practice, the email address attached to a Pro subscription — write to <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a> and we will act on it. Anonymous analytics identifiers are not tied to anyone's identity and cannot be looked up or deleted per person. You also have the right to complain to your local data protection authority.</p>
<h2>Changes</h2>
<p>This policy may be updated as the service changes; the date at the top will change with it, and material changes will be noted in the product before they take effect.</p>`,
};


PAGES["/contact"] = {
  path: "/contact",
  title: "Contact | ANTARCTIC LABS",
  description:
    "Contact Antarctic Labs: one email address for the lab, the Tower of Babel library, corrections and rights questions.",
  body: `<h1>Contact</h1>
<p>One address reaches the lab:</p>
<p><a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a></p>
<h2>Product support</h2>
<p>Questions about Central Intelligence, the Finance Terminal, Pro billing, or your desktop keys — write to <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a> and a human will answer.</p>
<h2>Library</h2>
<p>For a work you would like to see in the library, the <a href="/tower-of-babel/library/suggest">suggestion form</a> is faster. For API keys and tiers, see <a href="/tower-of-babel/library/research">API access</a>. Corrections to a catalog record and rights questions are covered in <a href="/rights-and-sources">Rights &amp; Sources</a> — email the address above with the work's title or link.</p>`,
};

PAGES["/pro/claim"] = {
  path: "/pro/claim",
  title: "Claim Your Pro Key | ANTARCTIC LABS",
  description:
    "Claim a Central Intelligence / Finance Terminal Pro key: prove the purchase with your checkout email and Stripe session id and leave with a working key.",
  body: `<h1>Claim your Pro key</h1>
<p>Paid for Pro? Your key was emailed to you. If it never arrived — or you lost it — prove the purchase on this page and leave with a working key.</p>
<h2>What you need</h2>
<p>The email address you used at checkout and the session id from your Stripe receipt (it starts with cs_). Both are required — an email alone is never enough. The claim form runs in the interactive site; if it is unavailable, write to <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a> with your session id.</p>
<h2>How claiming works</h2>
<p>Each claim revokes the previous key for the purchase and issues a new one, shown once. Treat the key like a password: anyone holding it can use your Pro access. To redeem: open the app, go to agent access, and choose “Redeem a Pro key”. For the MCP server, set the key as CRUCIX_AGENT_TOKEN in your MCP config.</p>`,
};

PAGES["/terms"] = {
  path: "/terms",
  title: "Terms of Use — Central Intelligence | ANTARCTIC LABS",
  description:
    "Terms of use for Central Intelligence and antarctic-labs.com: free access as-is, Pro subscriptions billed through Stripe, acceptable use, and the intelligence disclaimer.",
  body: `<h1>Terms of use</h1>
<p>Last updated: December 30, 2026. These terms govern your use of Central Intelligence and the Finance Terminal — the dashboard, the desktop application, the terminal, and the public pages at antarctic-labs.com — operated by Antarctic Labs. They are written in plain language. This page is not legal advice.</p>
<h2>Accepting these terms</h2>
<p>You accept these terms by opening the dashboard, launching the desktop application, or subscribing to Pro. If you do not agree, do not use the service. If you accept on behalf of an organization, you confirm you are authorized to bind it, and "you" then means that organization.</p>
<h2>The service</h2>
<p>Central Intelligence aggregates and presents live global intelligence from many public and open sources, with automated analysis layered on top. The basic dashboard is available without an account. Additional features are available on the Pro plan. We may change, suspend, or discontinue any part of the service at any time; features labeled beta, preview, or experimental may change or be withdrawn without notice.</p>
<h2>Free access</h2>
<p>The free dashboard and these public pages are provided as-is and as-available, without warranty or any service commitment, and may be modified, limited, or withdrawn at any time. The billing and refund terms below apply only to the paid plan.</p>
<h2>Pro subscriptions and billing</h2>
<p>Pro is a monthly subscription at $20 a month, sold and processed through Stripe, which handles your payment details — your full card number is entered with and held by Stripe, and never reaches our servers. Subscriptions renew automatically until you cancel. Cancel at any time: cancellation stops future renewals, and your access continues to the end of the period already paid for. If a payment fails, we will tell you and retry before the subscription lapses back to the free tier. Fees are non-refundable except where we discontinue a paid feature or where consumer-protection law requires otherwise. Price changes take effect at your next renewal, with notice given on this page and in the product beforehand.</p>
<h2>Advertising</h2>
<p>Some pages carry advertising served by Google AdSense. Advertisements are provided by Google and its partners; their presence is not an endorsement of any advertiser by Antarctic Labs.</p>
<h2>Acceptable use</h2>
<p>You agree not to: use the service unlawfully, or to harm, harass, surveil, or endanger any person; use the service in a high-risk system — one where failure or inaccuracy could result in death, serious injury, or severe physical or environmental damage; circumvent plan limits, access controls, or the gated decision layer; scrape or redistribute the service's fused data as a standalone database or feed; disrupt, overload, or attempt to gain unauthorized access to the service or its infrastructure; or misrepresent affiliation with or endorsement by Antarctic Labs. Nothing here prohibits lawful journalism, academic research, or regulatory compliance work using the public information the service surfaces.</p>
<h2>Intelligence disclaimer</h2>
<p><strong>Read this carefully.</strong> The service aggregates data from third-party and open sources and generates automated analysis. That information is provided as-is and as-available, without warranty of accuracy, completeness, or timeliness; it may be delayed, incomplete, wrong, or misattributed, and may reflect the errors of its underlying sources; and it is not professional advice — not financial, investment, legal, security, medical, or safety advice. <strong>Do not rely on the service for decisions where errors could cause loss or harm — including trading, travel, security, or life-safety decisions — without independently verifying the information.</strong> Scores and forecasts are probabilistic and can be confidently wrong. You are responsible for how you use the information.</p>
<h2>Agent interface and programmatic access</h2>
<p>The service publishes a programmatic agent interface (MCP), accessed by token. A token is a credential: keep yours confidential; you are responsible for everything done with it. Tier gates and rate limits apply — read-only tools on the free tier, the full action registry on Pro. Acceptable use: call the interface for your own analysis and operation of your own boards, watchlists, and alerts. You may not resell or redistribute the service's fused data as a standalone feed, use tokens to circumvent plan limits, or use the interface to disrupt the service. You may revoke any of your tokens at any time from within the app; revocation is immediate. We may revoke or suspend a token used in breach of these terms, with the action and its reason recorded in the audit log your account can read. Bring-your-own-key model access uses your own provider key, supplied and used on your machine; we never receive it. The Finance Terminal is covered by these terms as well: it is not a brokerage, places no orders, and all of its trading is paper trading; backtest results are historical simulations, not a promise of future performance.</p>
<h2>Third-party sources</h2>
<p>The data on the map belongs to the sources that publish it; the service keeps their attribution attached and names them on every panel, and the full inventory is on the <a href="/sources">Sources</a> page. Links to outside sites are not under our control, and we are not responsible for their content or practices.</p>
<h2>The rest of this site</h2>
<p>The Tower of Babel library is a separate Antarctic Labs project on this domain. Its works are public-domain or openly licensed texts; rights are stated per work, and <a href="/rights-and-sources">Rights &amp; Sources</a> explains how they are decided and recorded. The site's own writing, catalog data, and software are the lab's work; ask before republishing them wholesale.</p>
<h2>Disclaimer of warranties</h2>
<p>To the maximum extent permitted by law, the service is provided as-is and as-available without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, non-infringement, and uninterrupted or error-free operation.</p>
<h2>Limitation of liability</h2>
<p>To the maximum extent permitted by law, Antarctic Labs will not be liable for indirect, incidental, special, consequential, or punitive damages, or for loss of profits, data, or goodwill, arising from the service. Our total liability for all claims in aggregate will not exceed the greater of the fees you paid for the service in the twelve months before the claim, or USD 100. Nothing here limits liability that cannot be limited under the law that applies to you.</p>
<h2>Changes to these terms</h2>
<p>These terms may be updated as the service changes; the current version always lives at this URL, and the date at the top changes with it. Material changes will be noted in the product before they take effect for Pro subscribers.</p>
<h2>Governing law</h2>
<p>These terms are governed by the laws of the State of Florida, in the United States, where Antarctic Labs operates.</p>
<h2>Contact</h2>
<p>Questions about these terms: <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a>.</p>`,
};


PAGES["/rights-and-sources"] = {
  path: "/rights-and-sources",
  title: "Rights & Sources | ANTARCTIC LABS",
  description:
    "How the Tower of Babel library clears rights and sources its texts: public-domain and openly licensed works only, per-record rights, corrections and takedown.",
  body: `<h1>Rights &amp; Sources</h1>
<p>Last updated: November 18, 2026. This page states how the Tower of Babel library decides what it may hold, where its texts come from, and what happens when something is wrong.</p>
<h2>What the library holds</h2>
<p>Only public-domain and openly licensed works. A work whose rights cannot be established does not enter the catalog. Rights are recorded per work, not per site: every catalog record carries a rights status and a license field, shown on the work's own page, and those two fields state what a reader may do with that work. Most readable works in the library are public domain.</p>
<h2>Where the texts come from</h2>
<p>Texts are taken from the open sources that publish them for exactly this purpose, and each record names its source and links to it: Project Gutenberg and the open book collections for books and sacred texts; arXiv, PubMed Central, PLOS and other open journals for papers; the official publishers of United States law — the United States Code and the Federal Register — for the Law collection; the CIA's reading room, the Foreign Relations of the United States series, FBI releases and the National Security Archive for declassified documents; and the reference publishers whose dictionaries and encyclopedias have entered the public domain.</p>
<h2>How a work gets in</h2>
<p>Three gates, in order. First, rights: the work is public domain or openly licensed, and the basis is recorded on its record. Second, text: a clean, complete full text must be obtainable — a catalog entry is published only once its text is hosted, never as a metadata-only placeholder. Third, verification: the text is checked against its source, and the record is built from the work itself — title, creator, year, collection, and provenance.</p>
<h2>Corrections</h2>
<p>Errors survive any process at this scale, so corrections are a standing program, not an afterthought: the whole library has been through a reader's-eye legibility comb-through, and mislabelled, broken or wrongly attributed works are repaired or removed outright when found. To report one, use the <a href="/tower-of-babel/library/suggest">suggestion form</a> or the <a href="/contact">Contact page</a>, with the work's title or link and what is wrong; verified reports are corrected in the catalog and the record updated.</p>
<h2>Takedown</h2>
<p>If you hold rights in a work the catalog lists as public domain or openly licensed, write through the <a href="/contact">Contact page</a> with the work and the basis of the claim. The work is taken down while the claim is reviewed, and removed for good if the claim holds.</p>`,
};

PAGES["/tower-of-babel"] = {
  path: "/tower-of-babel",
  title: "Free Online Library | Tower of Babel",
  description:
    "A free, searchable online library: 2,557,924 books, sacred texts, declassified documents, papers, and transcripts preserved in clean, readable text.",
  body: `<h1>Tower of Babel</h1>
<p>Tower of Babel is a library and archival project from Antarctic Labs — 2,557,924 books, documents, transcripts, and texts in one organized, searchable collection. Individual resources appear here once finalized.</p>
<p><a href="/tower-of-babel/library">Enter the Library</a> — the full catalog, searchable.</p>
<h2>What the library is</h2>
<p>The Tower of Babel preserves the written record of humanity and makes it free to read. Its holdings are public-domain and openly licensed works, gathered from the great open sources — Project Gutenberg, open scholarly journals, official legal publishers, and government declassification releases — verified against their sources, and preserved as clean, searchable plain text. A work enters the catalog only when its full text is in hand: the library publishes no metadata-only placeholders, and every record states its own rights status and license (see <a href="/rights-and-sources">Rights &amp; Sources</a>).</p>
<p>The library is curated, not just accumulated. Works are organised into seven collections and hundreds of hand-built reading collections and shelves; classification and repair passes run continuously, and land as dated entries in the curation stream below. Readers get a book-style reader with listening, highlights and citations in five styles; researchers get a public API and a standard OAI-PMH scholarly feed.</p>
<h2>The collections</h2>
<ul>
<li><a href="/tower-of-babel/library">Books</a> — 81,631 works of classic literature, philosophy, and foundational documents</li>
<li>Sacred Texts — the scriptures and sacred writings of every tradition, shelved within <a href="/tower-of-babel/library">Books</a></li>
<li><a href="/tower-of-babel/library">Papers</a> — 1,130,210 scientific and scholarly papers</li>
<li><a href="/tower-of-babel/library">Declassified</a> — 26,294 government documents released into the public record</li>
<li><a href="/tower-of-babel/library">Law</a> — 1,277,197 statutes, codes, and legal texts</li>
<li><a href="/tower-of-babel/library">Reference</a> — 41,137 encyclopedias, dictionaries, and reference works</li>
<li><a href="/tower-of-babel/library">Documents</a> — 363 foundational and historical documents</li>
<li><a href="/tower-of-babel/library">Podcasts</a> — 1,091 long-form conversation transcripts</li>
</ul>
<p><a href="/tower-of-babel/library">All collections — browse the library</a></p>
<p><a href="/tower-of-babel/library">Browse the library</a> · <a href="/tower-of-babel/library/suggest">Suggest an entry</a> · <a href="/tower-of-babel/api">API for agents</a> · <a href="/tower-of-babel/donate">Support the Tower</a></p>
${curationStreamHtml(esc)}
${PREFERRED_SOURCE_LINE}`,
};

PAGES["/tower-of-babel/library"] = {
  path: "/tower-of-babel/library",
  title: "Free Classic Books Online | Tower of Babel Library",
  description:
    "Read free classic books online: search 2,557,924 books, documents, and texts in the Tower of Babel's free library catalog. No sign-up.",
  body: `<h1>The Library</h1>
<p>The catalog of collected books, documents, research, references, and other material. Individual resources appear here once finalized.</p>
<p>The catalog holds 2,557,924 works and grows daily: books of classic literature, philosophy, and the sacred texts of every religion and tradition; declassified government documents released to the public; scientific papers; reference works; foundational political documents; and long-form podcast transcripts. Every work is preserved as clean, searchable plain text where the text is present, and every record carries its own rights status and license.</p>
<h2>Start reading</h2>
<ul>
<li><a href="/tower-of-babel/library/shakespeare-hamlet-1603">Hamlet — William Shakespeare</a></li>
<li><a href="/tower-of-babel/library/holy-bible-king-james-version">The Holy Bible — King James Version</a></li>
<li><a href="/tower-of-babel/library/darwin-origin-of-species-1st-ed-1859">On the Origin of Species — Charles Darwin</a></li>
</ul>
<h2>The collections</h2>
<ul>
<li><a href="/tower-of-babel/library">Law</a> — 1,277,197 works</li>
<li><a href="/tower-of-babel/library">Papers</a> — 1,130,210 works</li>
<li><a href="/tower-of-babel/library">Books</a> — 81,631 works</li>
<li><a href="/tower-of-babel/library">Reference</a> — 41,138 works</li>
<li><a href="/tower-of-babel/library">Declassified</a> — 26,294 works</li>
<li><a href="/tower-of-babel/library">Podcasts</a> — 1,091 works</li>
<li><a href="/tower-of-babel/library">Documents</a> — 363 works</li>
</ul>
<p><a href="/tower-of-babel/library">All collections — browse the library</a> · <a href="/tower-of-babel/library">Authors</a> · <a href="/text-of-the-day">Text of the Day</a></p>
<p><a href="/tower-of-babel/library/suggest">Suggest an entry</a> · <a href="/tower-of-babel/library/research">API access and keys</a></p>`,
};

PAGES["/tower-of-babel/api"] = {
  path: "/tower-of-babel/api",
  title: "Free Books API for AI Agents | Tower of Babel",
  faq: API_FAQS,
  description:
    "Free books API for AI agents: machine-readable catalog of 2,557,924 works (books, sacred texts, declassified documents, papers, transcripts) with plain-text .txt downloads where text is present. No key, no sign-up.",
  body: `<h1>Free books API for AI agents</h1>
<p>A free books API that gives AI agents machine-readable access to 2,557,924 public works: books, the sacred texts of every tradition, declassified documents, scientific papers, reference works, and transcripts. A machine-readable catalog, predictable text URLs, no key, no sign-up. Fetch the catalog, filter the records, pull the full text of whichever works have text available, confirmed with a plain HTTP request.</p>
<p>The Tower of Babel API is a static, keyless data surface: a JSON catalog of every holding plus direct plain-text downloads at predictable URLs. It is not a query service. There is no search endpoint, no authentication, and no published rate limit. An agent downloads the catalog once, filters it locally by title, collection, creator, or rights status, then fetches only the texts it needs. The full text is served where present, not just metadata, which is what separates it from metadata-only book APIs.</p>
<h2>What you get</h2>
<p>Two things. First, the catalog: a complete JSON record for every holding — title, creator, year, collection, description, source, rights status, license, and the download URL where text is present — served merged at /catalog.json and in shards under /catalog-shards/ for incremental fetching, with a lightweight index at /catalog-index.json for fast listing. Second, the texts themselves: clean UTF-8 .txt files served from predictable URLs under /tower-of-babel/. Together they form a complete static API. Download the catalog, filter it, fetch texts. No key to request, no account to create, no usage tier to watch. No uptime SLA is offered; it is free infrastructure, maintained as a public resource.</p>
<h2>Catalog record schema</h2>
<p>Every record carries the same fields. artifact_id is the identifier, used in the text URL and in the work's library page at /tower-of-babel/library/&lt;artifact_id&gt;. title, creator, and year identify the work. collection names the part of the library it belongs to — books, sacred texts, declassified documents, papers, reference, documents, or podcasts. description is a short summary. source names where the text came from, and source_url links to the origin when one exists. rights_status and license state the usage rights per record; most readable works are public domain. download_status is AVAILABLE or unavailable, and download_url gives the text path, following the pattern /tower-of-babel/&lt;artifact_id&gt;.txt. format is TXT and file_size reports the text size. Important: download_status is not perfectly current, so agents should treat download_url as a candidate and confirm with an HTTP request: a 200 response means the text is there. The site itself only renders access buttons for records whose files exist, so a 200 on download_url is the reliable signal.</p>
<h2>How an agent uses it</h2>
<p>The fetch pattern is three steps. One: GET https://antarctic-labs.com/catalog.json (or the shards under /catalog-shards/) and parse the records. Two: filter locally. Find works by title substring, collection, creator, year range, or rights_status. There is no server-side search, so filtering happens in the agent's own code after the download. Three: GET the download_url for each selected record and read the plain text. For retrieval-augmented generation, the practical setup is to ingest the catalog once, embed or index the texts the agent needs, and re-fetch the catalog on a schedule to pick up new holdings — the library grows daily. Because text URLs are addressed by artifact_id, a URL that returns 200 keeps returning the same text, so cached texts stay valid. Agents should handle non-200 responses gracefully rather than assuming every catalogued work has a downloadable file.</p>
<h2>Corpus composition</h2>
<p>The catalog holds 2,557,924 works. The book collection covers classic literature, philosophy, and foundational political documents: the public domain canon, preserved as clean text. The sacred collection holds the scriptures and sacred writings of every religion and tradition, without favoritism. Declassified holds government documents released into the public record. Papers and reference hold scientific papers and reference works at scale, and podcasts holds long-form conversation transcripts, useful as contemporary spoken-language corpora. The mix is the point: most free book APIs serve fiction and poetry metadata. This corpus adds primary-source government documents, the world's sacred texts, and a large research literature, in full text, in one schema, at one base URL.</p>
<h2>Licensing and limits</h2>
<p>Rights are per record, not per site. Each catalog entry carries rights_status and license fields; the readable collection centers on public domain works and documents released to the public. Agents building datasets or products on the corpus should read those two fields on every record they use rather than assuming uniform rights. The static catalog surface described above needs no API key, no authentication, and has no published rate limit. Alongside it, a keyed API (v1, below) is rolling out for server-side search, full-text delivery, and bulk snapshots at published daily limits — the key is free at the first tier and the static surface stays keyless either way. The catalog is a snapshot that grows as holdings are added, so agents should re-fetch it periodically instead of treating a local copy as permanent. No uptime SLA is offered. It is free infrastructure, maintained as a public resource.</p>
<h2>Harvest with OAI-PMH</h2>
<p>Libraries and harvesters can take the catalog through the OAI-PMH 2.0 endpoint at https://antarctic-labs.com/oai — it supports the standard verbs: Identify, ListMetadataFormats, ListSets, ListIdentifiers, ListRecords, and GetRecord, with metadata in oai_dc (Dublin Core). Sets are the catalog's collections, and identifiers take the form oai:antarctic-labs.com:&lt;artifact_id&gt;.</p>
<h2>API v1 — keys, search, and full text</h2>
<p>API v1 is the keyed companion to the static surface above, at https://antarctic-labs.com/api/v1. It exists for one reason: convenience at scale — server-side search, full-text delivery, and bulk snapshot packages, at published daily limits, with a commercial-use licence on the paid tiers. The texts themselves stay free on this site either way; a key buys the maintained pipe, the throughput, and someone standing behind it, never access. Daily limits: free key 50 requests/day, Pro 500, Commercial unlimited. Keys are delivered by email and shown only there; only a hash of each key is stored. See <a href="/tower-of-babel/library/research">API access</a> for the tiers and to request a free key. No uptime SLA is offered on any tier.</p>
${faqSection(API_FAQS)}
${PREFERRED_SOURCE_LINE}`,
};

PAGES["/tower-of-babel/library/research"] = {
  path: "/tower-of-babel/library/research",
  title: "API Access | Tower of Babel",
  description:
    "Get a Tower of Babel API key: a free key by email, paid tiers above it — server-side search, full-text delivery, and bulk snapshots of the library.",
  body: `<h1>API access</h1>
<p>Get a Tower of Babel API key: a free key by email, paid tiers above it — server-side search, full-text delivery, and bulk snapshots of the library of 2,557,924 works. The texts themselves stay free on this site either way; a key buys the maintained pipe, the throughput, and someone standing behind it, never access.</p>
<h2>Tiers</h2>
<h3>Keyless catalog — Free</h3>
<p>No published limit. The static surface documented on the <a href="/tower-of-babel/api">API page</a>: the full catalog JSON, shards, and predictable .txt URLs. No key, no sign-up. Unchanged — this is the discovery layer and it stays open.</p>
<h3>Free key — Free</h3>
<p>50 requests/day. A key by email for API v1: catalog search and metadata for your own projects. Non-commercial use. The key is shown only in the email that delivers it.</p>
<p>Enter your email on this page in the app and a free key is sent to it — shown only in that email, stored here only as a hash. Asking for a new key revokes the previous free key for that address.</p>
<h3>Pro — $19/mo ($190/yr)</h3>
<p>500 requests/day. API v1 with full-text delivery and a commercial-use licence for a single project — the maintained pipe, not the scrape.</p>
<h3>Commercial — $149/mo ($1,490/yr)</h3>
<p>Unlimited requests/day. Everything in Pro at commercial scale: bulk snapshot packages and a licence covering multiple projects.</p>
<p>Billing is managed through Stripe — the receipt for any payment includes a manage-billing link. Refunds: cancel within 7 days of a charge and that charge is refunded in full — email us from the address on the subscription and we will process it; the API key stays active until the end of the paid period unless you ask us to revoke it sooner.</p>
${PREFERRED_SOURCE_LINE}`,
};

PAGES["/tower-of-babel/library/suggest"] = {
  path: "/tower-of-babel/library/suggest",
  title: "Suggest a Book for the Free Online Library | Tower of Babel",
  description:
    "Suggest a book, document, or text for the Tower of Babel free online library. Every suggestion is reviewed; accepted works are preserved in clean text.",
  body: `<h1>Suggest an entry</h1>
<p>Know something that belongs in the Tower? Send it our way — a title and a type are all it takes. Every suggestion gets reviewed for the catalog.</p>
<p>The form asks for: the type of media (books, declassified, law, documents, papers, podcasts, or reference), the title of the work, whether it is a single work, part of a series, or has multiple editions, the author or creator if known, the date published if known, where to find it, and anything else that explains why it belongs in the Tower.</p>
<p>Suggestions are reviewed against the library's rules: the work must be public domain or openly licensed, and a clean full text must be obtainable — a catalog entry is only published once its text is hosted. Accepted works are preserved in clean, searchable text and join the catalog of 2,557,924 works.</p>
<p><a href="/tower-of-babel/library">Back to the library</a></p>`,
};

PAGES["/tower-of-babel/donate"] = {
  path: "/tower-of-babel/donate",
  title: "Donate to the Free Online Library | Tower of Babel",
  description:
    "Support the Tower of Babel free online library: one-time or monthly contributions keep 2,557,924 books and texts free for everyone — no paywalls.",
  body: `<h1>A Message From the Team Behind the Tower of Babel</h1>
<p>The Tower is free to read, forever. It stays that way because readers who can afford to help, do.</p>
<p>Dear Tower of Babel Patron,</p>
<p>The Tower of Babel, a project of Antarctic Labs, preserves the written record of humankind and makes essential texts from every culture, religion, and era free to everyone, everywhere. It already holds 2,557,924 works — books, sacred texts, declassified documents, papers, and transcripts — and grows every day.</p>
<p>The goal is simple to say and enormous to do: every work that matters, within everyone's reach. It takes servers, storage, bandwidth, years of steady preservation work — and readers like you.</p>
<p>The Tower is free to read, and reader support is what keeps it that way.</p>
<p>If you enjoy wandering our virtual stacks, please consider supporting the Tower today. Most readers never give, so every one-time or monthly contribution carries real weight.</p>
<p>Thank you for reading with us.</p>
<p>Joshua Almodovar<br />Founder, Antarctic Labs</p>
<p>One-time or monthly contributions of $5, $10, $25, $50, $100, $500, $1,000, or a custom amount are accepted through Stripe; Bitcoin and Ethereum options are shown on this page in the app.</p>
<p>You'll receive an email receipt for your records. One honest note: Antarctic Labs is not a registered charity, so contributions are not tax-deductible. Every dollar goes directly to the servers, storage, and preservation work that keep the library online and growing.</p>
<p>No advertising is shown on this page.</p>`,
};

// Full HTML document for a main route, or null when the path is not a
// server-rendered main route.

// Page-set merge (2026-12-30): the Terminal doc set was deleted
// into the single merged set below (/about /sources /docs /terms
// /privacy). The old /terminal/* URLs 301 to the merged pages
// in functions/_middleware.js (LEGACY_REDIRECTS), so no static
// renders exist for them. Copy mirrors src/docpages.jsx; keep
// in sync.
PAGES["/sources"] = {
  path: "/sources",
  title: "Sources — Every Source Behind the Map | ANTARCTIC LABS",
  description:
    "The full Central Intelligence source inventory: 44 adapters, 626 live feeds in 14 packs, posture coverage for 186 countries, 13 scored chokepoints, and the tools.",
  body: `<h1>Every source behind the map, named.</h1>
<p>The map is only as useful as the signals behind it. Central Intelligence combines 44 source adapters and 626 live news and OSINT feeds — 1,333 catalogued — spanning conflict, movement, infrastructure, space, energy, hazards, and cyber. Inventory snapshot · December 30, 2026 · feed counts from the December 28, 2026 census · 626 feeds live of 1,333 catalogued. Counts are read from the catalogs the system actually runs; this page inventories the feed packs, the principal adapters, and the catalog classes behind the map's layers.</p>
<p>44 source adapters · 626 live feeds · 14 feed packs · 26,869 public cameras · 66,101 infrastructure points.</p>
<h2>Fourteen packs. One operating picture.</h2>
<p>The news wire is organized into fourteen packs — by region, and by the kind of attention the feed deserves. Every feed in the catalog carries a tier, a class, and a language, and every story it produces carries a grade with the working shown: corroborators, cluster, connections, timeline.</p>
<table>
<tr><th>Pack</th><th>Catalogued</th><th>Live</th></tr>
<tr><td>Europe</td><td>271</td><td>108</td></tr>
<tr><td>Africa</td><td>202</td><td>47</td></tr>
<tr><td>Asia</td><td>179</td><td>54</td></tr>
<tr><td>Latin America</td><td>152</td><td>33</td></tr>
<tr><td>Economics</td><td>146</td><td>126</td></tr>
<tr><td>Middle East</td><td>102</td><td>42</td></tr>
<tr><td>Intelligence</td><td>94</td><td>73</td></tr>
<tr><td>Tech</td><td>53</td><td>47</td></tr>
<tr><td>Tier 1 wires</td><td>45</td><td>33</td></tr>
<tr><td>United States</td><td>37</td><td>26</td></tr>
<tr><td>Science</td><td>23</td><td>19</td></tr>
<tr><td>Cyber</td><td>20</td><td>15</td></tr>
<tr><td>Health</td><td>6</td><td>1</td></tr>
<tr><td>Maritime</td><td>3</td><td>2</td></tr>
<tr><td><strong>All packs</strong></td><td><strong>1,333</strong></td><td><strong>626</strong></td></tr>
</table>
<p>"Live" means enabled and reporting in the December 28, 2026 snapshot; "catalogued" is every feed in the registry, including packs kept in reserve. Freshness is honest per source: every feed reports fresh, stale, gated, or down — by name.</p>
<p>Alongside the wire, 44 adapters pull the structured world. The principal ones: GDELT (conflict events and the global headline stream); USGS &amp; EMSC (seismic reporting, cross-checked); NASA FIRMS (satellite fire detections); OpenSky &amp; ADS-B sources (aircraft — three independent sources merged and deduplicated); Digitraffic (Baltic vessel traffic, live); CISA (the known-exploited-vulnerabilities catalog); IODA (internet outage detection); OFAC (sanctions designations); space catalogs (satellites, ground stations, spaceports); infrastructure catalogs (ports, airports, power plants, cables, pipelines); weather services (severe weather only); prediction markets (platform odds as a reference column — never blended into the system's own forecasts).</p>
<h2>The count follows the catalog.</h2>
<p>This inventory is reconciled against the catalogs the running system reads — the feed registry, the adapter list, the infrastructure and entity catalogs. Adding or removing a source changes this page, because the numbers here are counted from those files, not written for them. A listing confirms the system uses the source and keeps its attribution attached to everything it produces. Every panel in the product cites its sources and timestamps inline.</p>
<h2>A posture for 186 countries, with the working shown.</h2>
<p>The posture layer watches 186 countries on a rolling seven-day window. For each one it fuses conflict points (severity weighted by source credibility), 24-hour conflict tempo, internal-unrest points, economic-stress points, and two count lanes: reported force movements and official statements.</p>
<p>The instability score turns that evidence into one number from 0 to 100. Each input is normalized on a saturating curve, and the six signals combine as a noisy-OR — independent evidence streams compound, but the total saturates and can never exceed 100. Conflict dominates (weight .97); unrest is second (.60); tempo (.40), force movements (.35), and economic stress (.30) support; official statements only nudge (.20). The score is then floored by the country's assessed posture status — at war 85, regional war 80, civil war 75, involved-limited 55, internal unrest 45, heating up 35, stable 0 — so the published bands always hold for the assessment itself: critical at 85 and above, high at 65, elevated at 45, moderate at 25, low from 1.</p>
<p>The formula is monotonic: more reporting of any kind never lowers a country's score on its own. And a country with no reporting is not ranked at all — it reads as tracked, none above threshold, never as missing data dressed up as calm.</p>
<h2>Thirteen straits, scored — never declared.</h2>
<p>Thirteen maritime chokepoints carry disruption scores built from navigational warnings, reported incidents, and war-zone status. A score is a pressure signal, not a declaration that a waterway is open or closed. Vessel crossings are drawn only where a real vessel layer covers the water — today, the Baltic — and the panel says so plainly where coverage does not exist yet. A score never invents a ship count.</p>
<table>
<tr><th>Chokepoint</th><th>Looks over</th><th>Why it is tracked</th></tr>
<tr><td>Strait of Hormuz</td><td>Iran · Oman · United Arab Emirates</td><td>Only sea outlet of the Persian Gulf; roughly a fifth of global petroleum liquids transit it.</td></tr>
<tr><td>Bab el-Mandeb</td><td>Yemen · Djibouti · Eritrea</td><td>Gate between the Red Sea and the Gulf of Aden; the southern entrance to the Suez route.</td></tr>
<tr><td>Suez Canal</td><td>Egypt</td><td>Artificial waterway linking the Mediterranean and Red Sea; the watch circle covers both entrances, Port Said to Suez.</td></tr>
<tr><td>Malacca Strait</td><td>Malaysia · Indonesia · Singapore · Thailand</td><td>Main artery between the Indian Ocean and East Asia; among the busiest shipping lanes on earth.</td></tr>
<tr><td>Singapore Strait</td><td>Singapore · Indonesia · Malaysia</td><td>Eastern terminus of the Malacca route, fronting the world's second-busiest port.</td></tr>
<tr><td>Bosphorus</td><td>Turkey</td><td>Black Sea's only exit to the Mediterranean; governed by the Montreux Convention.</td></tr>
<tr><td>Danish Straits</td><td>Denmark · Sweden · Germany</td><td>Great Belt / Oresund / Fehmarn system: the Baltic Sea's only deep-water outlet to the North Sea.</td></tr>
<tr><td>Strait of Gibraltar</td><td>Spain · Morocco · United Kingdom</td><td>Atlantic entrance to the Mediterranean; 14 km wide at its narrowest.</td></tr>
<tr><td>Dover Strait</td><td>United Kingdom · France</td><td>Busiest section of the English Channel; the narrow crossing between England and France.</td></tr>
<tr><td>Taiwan Strait</td><td>China · Taiwan</td><td>Median-line waterway between mainland China and Taiwan; heavy container traffic to East Asian ports.</td></tr>
<tr><td>Luzon Strait</td><td>Taiwan · Philippines</td><td>Bashi Channel corridor between Taiwan and Luzon; alternative Pacific entry to the South China Sea.</td></tr>
<tr><td>Kerch Strait</td><td>Ukraine · Russia</td><td>Link between the Black Sea and the Sea of Azov, spanned by the Crimean Bridge.</td></tr>
<tr><td>Panama Canal</td><td>Panama</td><td>Lock canal joining the Atlantic and Pacific across the Isthmus of Panama; draft limits vary with Gatun Lake levels.</td></tr>
</table>
<h2>How the situation picture is assembled.</h2>
<p>The situation picture is a fused store, not a pile of tabs. In the December 28, 2026 snapshot the store holds 1,342 events, each one merged from its reporting, deduplicated, and graded — with the corroborators, the cluster it belongs to, and its timeline kept attached, so any event can be audited back to the reports that built it.</p>
<p>Around the store sit the catalogs that give events their context: 93,440 resolved entities — among them 770 most-wanted entries, 51 of them with a known country, 13,921 universities, 14,807 ports, 5,287 airports, 25,000 military bases, and 39,701 landmarks — plus a region-level armed-group presence panel covering 92 groups (presence by region, never zones or lines), 102 humanitarian camps, and UNHCR country data for 114 countries.</p>
<p>On top of the store, the forecasts desk keeps the system's own calls on the record: seven live forecasts with horizons from January 26 to March 27, 2027, each carrying a probability, a documented basis, a falsifier, and a hard date. The ledger behind them holds 2,354 graded outcomes — the evidence the system's source weighting learns from, per source and per domain.</p>
<h2>Regions, media, and movement data.</h2>
<p>Above the country layer sit the 29 curated regions. A region's pulse — reporting volume, instability, posture — is computed from the same fused store, rolled up over the region's own boundary rather than averaged from country scores; custom regions drawn by a user are computed the same way. The media layer carries 10,150 television channels and 39,505 radio stations, catalogued in the December 28, 2026 build census: a catalog entry is a listing, not a promise a stream plays, and playability is labeled on the panel. Road speeds come from measurement where a public measured feed exists — the Netherlands' national feed contributes 12,399 measured-flow segments, live — and fall back to labeled free-flow estimates where none does. Transit runs on GTFS schedules with real-time overlays where agencies publish them: departures are labeled LIVE only where a real-time feed is proven (LYNX, in Orlando) and SCHED where the times are the published schedule (SunRail among them). Transit is information only — the system never sells or books a ticket.</p>
<h2>Board tools that answer one question each.</h2>
<h3>Daughter boards</h3>
<p>A complete local board scoped to any center point and a 100 km radius — roads, cameras, river gauges, outages, fuel, medical, shelter, and live movement for that ground. The parent stays global; the board is yours.</p>
<h3>Inbound effects</h3>
<p>The layer outside the circle: forces, weather, and disruptions 100 to 1,500 km out that will reach the board, each with its mechanism and time horizon — read before they land inside it.</p>
<h3>Pin Anything</h3>
<p>Drop a pin on anything — a place, a facility, a crossing — and it stays: pins survive a restart and anchor debriefs, markup, and watch items to the ground they belong to.</p>
<h3>Field planner</h3>
<p>Route and area planning on the live board: geo-anchored markup drawn over the same roads, cameras, and movement the board is already showing.</p>
<h3>Location debrief</h3>
<p>One call for any point: an 80 km picture plus state and country context — what is there, what is moving, what changed — with weather included only when it is severe.</p>
<h3>Time scrubber</h3>
<p>Drag the day back and forth. The map and the panels re-read the store at the hour you stop on, so a situation can be reviewed as it developed, not just as it stands.</p>
<h3>Layers panel</h3>
<p>Every layer toggles independently, on the globe and on boards alike — nothing is buried, and nothing you turned off comes back on its own.</p>
<h3>Advanced search</h3>
<p>Search across stories, places, facilities, and catalogs at once; a result on the page highlights on the map, and a point on the map opens its record.</p>
<h2>Now watch them converge.</h2>
<p>Open the demo to follow the sources above as one live operating picture.</p>
`
};

PAGES["/docs"] = {
  path: "/docs",
  title: "Docs — Central Intelligence | ANTARCTIC LABS",
  description:
    "Central Intelligence documentation: getting started with the free demo, the globe and local-board views, Free vs Pro, and how fresh the data is.",
  body: `<h1>Central Intelligence, documented.</h1>
<p>Central Intelligence is a free, live intelligence dashboard: 626 news and OSINT feeds from dozens of attributed sources, fused onto one map — a globe for the whole picture, and dense local boards for wherever you actually are — with scoring, briefs, and an agent that operates the system on top.</p>
<h2>What you can do</h2>
<ul>
<li><strong>Read the world on one map</strong> — conflicts, vessels, aircraft, fires, outages, cameras, and infrastructure as toggleable layers on a globe you can spin.</li>
<li><strong>Drop a board anywhere</strong> — a daughter board builds a complete local picture around any point at a 100 km radius, with an inbound layer for everything outside the circle that affects it.</li>
<li><strong>Debrief any place</strong> — an 80 km picture plus state and country context in one call: what is there, what is moving, what changed.</li>
<li><strong>Trust the alerts</strong> — a breaking alert fires only when a fused story clears a fixed gate at 70 or above, and every alert links the evidence it fired on.</li>
<li><strong>Grade the forecasts</strong> — system forecasts carry a probability, a basis, a falsifier, and a horizon, and the ledger publishes how they resolved.</li>
<li><strong>Let the agent drive</strong> — ask about a place, a country, or a story, and the agent refreshes the right sources, queries the fused store, and stages the evidence in conversation.</li>
</ul>
<h2>Getting started</h2>
<p>Open the demo. There is nothing to install for the web version, no signup, and no trial clock — the map is the product, and it loads with the signals already moving. The desktop app is the full system as a standalone application for Windows.</p>
<ul>
<li><strong>0:00 — The map is already moving.</strong> Conflicts, vessels, flights, fires, and outages render as the page loads. Nothing to configure first.</li>
<li><strong>0:40 — Click any place.</strong> A full debrief opens: what is active there, what changed, the signals on the map, and the sources behind each one.</li>
<li><strong>2:00 — Drop a board where you are.</strong> Any center, 100 km radius. Local roads, cameras, gauges, outages, and movement resolve for that ground — plus everything bearing in on it.</li>
<li><strong>3:30 — Ask the agent.</strong> The agent operates the system for you: refreshes a source, stages the article, the clip, and the data in conversation, and rebuilds the board around your question.</li>
<li><strong>5:00 — You have seen maybe a tenth of it.</strong> Most layers surface as the world moves: satellite passes, camera feeds, wanted and humanitarian layers, shipwrecks, heritage sites, trails. Open the layers panel — or just ask.</li>
</ul>
<h2>The two views</h2>
<p>The system has two ways of looking at the same store. The globe is the whole picture: every layer, every region, scored and briefed. A local board is the same data at street level, scoped to a center and a radius, built from the sources that cover that ground. The parent stays global; the board is yours — and the inbound layer keeps the two connected, carrying what is outside the circle that will reach inside it.</p>
<table>
<tr><th>Surface</th><th>What it is</th><th>Start here</th></tr>
<tr><td>Web demo</td><td>The real interface in any modern browser, free, no signup — read-only, running on the public feed, refreshed through the day</td><td><a href="/#demo">Launch the demo</a></td></tr>
<tr><td>Desktop app</td><td>The full system as a standalone application — Windows, local-first, agent included</td><td><a href="/#download">Download</a></td></tr>
<tr><td>Documentation</td><td>These pages: the system, its sources, and its terms</td><td><a href="/sources">Sources</a></td></tr>
</table>
<p>The homepage switch at the top of the home page flips the whole page between this system and the lab's markets workstation. Both products share one set of pages — About, Sources, Docs, Terms, and Privacy, each covering both systems — linked from the footer on every page.</p>
<h2>Regions</h2>
<p>Regions are the primary way in: 29 curated geopolitical regions, each with a live pulse in the picker and a page of its own, and the viewport intel feed follows the map — what matters in the part of the world on screen leads, with critical items pinned. Draw your own boundary and the system watches it the same way, as a custom region. Navigation is built into the map: worldwide place search, multi-stop routes with alternates and turn-by-turn maneuvers, and a SAFE route option that scores the hazards on each alternative and says what it could not account for. A further option, SAFEST, is in build — its first slice scores known cameras per alternative — and is not offered until it ships.</p>
<h2>The agent interface</h2>
<p>The system publishes its action registry — 140 actions — as an MCP server any compatible agent can connect to. The free tier exposes 67 read-only tools; Pro unlocks the full registry, including state-changing actions, each one audit-logged, with destructive actions gated behind a preview and a confirmation. Tokens are issued per agent and revocable at any time, effective immediately. Chat runs bring-your-own-key: your provider key is used from your machine and never transits or rests on our servers.</p>
<h2>Delivered alerts</h2>
<p>Every alert clears the same gate first: fused stories scoring 70 or above, deduplicated by story, with the evidence linked. On the free tier alerts are visible on the dashboard and on region pages. Pro delivers them — push and webhook delivery for region alerts and watchlist events. The gate does not change with the tier; only the delivery does.</p>
<h2>Free vs Pro</h2>
<p><strong>Free — $0.</strong> The free tier is a full product, not a trial: the full globe and local boards, all map layers except the Pro decision layer, place debriefs, instability scores, chokepoints, the breaking-alert pipeline, and watchlists. No signup, no trial clock, no ads.</p>
<p><strong>Pro — $20 / month.</strong> Pro adds the decision layer: agent operation, delivered region alerts (push and webhook), the full 140-action agent interface, unlimited daughter boards with the inbound-effects layer, forecasts and the predictions desk, scheduled digests, the full Energy Complex, priority refresh across sources, and two desktop keys (Windows). One Pro subscription covers both of the lab's products.</p>
<p><a href="https://buy.stripe.com/14A14m9pBfOA2VI7UG4gg00">Get Pro — $20/month</a></p>
<h2>Data &amp; freshness</h2>
<p>The browser demo runs the real interface read-only on the public feed, refreshed through the day; the desktop app runs the full system locally. Catalog counts are dated where they appear — this site's own inventory snapshot is December 30, 2026. In both, the rule is the same: no synthetic data is ever rendered.</p>
<ul>
<li>Every source reports its own state — fresh, stale, gated, or down — by name.</li>
<li>A lane with no coverage says so on its face; a score never invents a ship count, a camera, or an event.</li>
<li>Every panel cites its sources and timestamps inline, so a reading can always be walked back to where it came from and when.</li>
</ul>
<h2>Common questions</h2>
<h3>Is Central Intelligence really free?</h3>
<p>Yes. The live map costs $0 with no signup and no trial clock. Pro adds the decision layer. No ads — and on the desktop app, no account means there is no user data to sell.</p>
<h3>Do I need an account?</h3>
<p>No. The dashboard works instantly with no signup. An account only matters when you upgrade to Pro or want your boards and settings to follow you across devices.</p>
<h3>Is my activity tracked?</h3>
<p>On the desktop app, no. It runs locally, with no telemetry and no account required for the free system, and no cloud copy of what you looked at. The public web demo serves published snapshots — it does not build a profile of its visitors.</p>
<h3>Where does the data come from?</h3>
<p>From dozens of attributed public sources, named on every panel — the full inventory, with the methodology, is on the <a href="/sources">Sources</a> page.</p>
`
};


// Finance Terminal mirror (PQ-SEO-3): /?view=terminal is the terminal's
// own indexable surface — distinct title, description and a
// self-referencing canonical — while the CI view at / keeps its meta
// unchanged. The middleware passes the view through (see _middleware.js).
const TERMINAL_PAGE = {
  path: "/",
  canonicalOverride: "/?view=terminal",
  title: "Finance Terminal — Free Live Markets Terminal | ANTARCTIC LABS",
  description:
    "A free live markets terminal: live markets, 57 indicators, backtesting with Monte Carlo and walk-forward analysis, paper trading only, and smart-money data. Free — no signup.",
  body: `<h1>Finance Terminal</h1>
<p>A free live markets terminal — live markets, 57 indicators, backtesting with Monte Carlo and walk-forward analysis, paper trading only, and smart-money data. Free · No signup.</p>
<p>The terminal shares one homepage with Central Intelligence: open <a href="/?view=terminal">the terminal view</a> to work the markets side — quotes and candles, options chains with real Greeks, the Treasury curve, full-text filing search since 2001, and a strategy workshop whose backtests are reviewed like real ones. Live trading is structurally locked; the lock is the feature. One Pro subscription ($20/month) covers both the terminal and the intelligence board.</p>
<p><a href="/">Central Intelligence</a> · <a href="/demo/">Live demo</a> · <a href="/docs">Docs</a> · <a href="/sources">Sources</a></p>`,
};

export function staticPageFor(path, view) {
  if (path === "/" && view === "terminal") return doc(TERMINAL_PAGE);
  const page = PAGES[path];
  return page ? doc(page) : null;
}

// Content-bearing 404 for paths that match nothing — a real error page
// with real navigation, never an empty screen, and no ad code.
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function notFoundPage(path) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Page Not Found | ANTARCTIC LABS</title>
<meta name="robots" content="noindex, follow" />
<style>
body { font-family: Georgia, "Times New Roman", serif; max-width: 760px; margin: 2rem auto; padding: 0 1rem; line-height: 1.65; color: #191919; }
nav a, footer a { color: #0f5d75; }
</style>
</head>
<body>
${NAV}
<main>
<h1>Page not found</h1>
<p>The page at ${SITE}${esc(path)} does not exist. It may have been moved, or the address may be mistyped.</p>
<p>From here you can go to the <a href="/">Antarctic Labs home page</a>, browse the <a href="/tower-of-babel/library">Tower of Babel library</a> of 2,557,924 free works, read <a href="/about">about the firm</a>, or email <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a> if you were expecting something here.</p>
</main>
${FOOT404}
</body>
</html>
`;
}
