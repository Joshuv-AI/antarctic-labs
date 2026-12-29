// ============================================================================
// DOC PAGES — the footer-linked page system (2026-12-29, pass 4)
// ----------------------------------------------------------------------------
// Two independent page sets sharing one docs-style shell:
//   Central Intelligence: /about /sources /docs /terms /privacy
//   Finance Terminal:     /terminal/about /terminal/sources /terminal/docs
//                         /terminal/terms /terminal/privacy
// The sets never link to each other. Each set's sidebar carries only its
// own pages. The shell: logo + wordmark at top, grouped nav with the
// active page as a filled pill, sub-item anchors for the long pages,
// GitHub at the bottom; on mobile the sidebar collapses to a top bar
// with a slide-over drawer. The site dock and background are untouched —
// this sidebar is the pages' own in-page navigation.
// Copy: CI set written from the verified system record (homepage copy
// deck 2026-12-28 + CI build data); terminal set from
// terminal-pages-copy-deck-2026-12-29.md verbatim.
// ============================================================================
import { useEffect, useState } from "react";

const GITHUB_URL = "https://github.com/Joshuv-AI/antarctic-labs";
const DISCLAIMER =
  "For informational purposes only. Nothing on this page or in these products is financial, investment, legal, security, or safety advice. Verify what you see, and consult a qualified professional before decisions where an error could cause loss or harm.";

// ---------------------------------------------------------------------------
// Brand mark — the lab's globe-and-pulse mark, drawn inline so the pages
// carry the same mark as the footer and the brand header rows.
// ---------------------------------------------------------------------------
export function LogoMark({ size = 34 }) {
  return (
    <svg
      className="dp-logo"
      width={size}
      height={size}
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
  );
}

// ---------------------------------------------------------------------------
// Sidebar configuration — one per set, no cross-links by construction.
// ---------------------------------------------------------------------------
const CI_NAV = [
  {
    group: "Product",
    items: [
      { label: "Dashboard", href: "/#demo" },
      { label: "About", href: "/about", page: "about" },
    ],
  },
  {
    group: "Reference",
    items: [
      {
        label: "Sources",
        href: "/sources",
        page: "sources",
        subs: [
          ["Sources", "#feeds"],
          ["Countries & coverage", "#countries"],
          ["Chokepoints", "#chokepoints"],
          ["Crises & situation", "#situation"],
          ["Tools", "#tools"],
        ],
      },
      {
        label: "Docs",
        href: "/docs",
        page: "docs",
        subs: [
          ["Introduction", "#introduction"],
          ["Getting started", "#getting-started"],
          ["The two views", "#two-views"],
          ["Free vs Pro", "#free-vs-pro"],
          ["Data & freshness", "#data-freshness"],
        ],
      },
    ],
  },
  {
    group: "Legal",
    items: [
      { label: "Terms", href: "/terms", page: "terms" },
      { label: "Privacy", href: "/privacy", page: "privacy" },
    ],
  },
];

const TERM_NAV = [
  {
    group: "Product",
    items: [
      { label: "Dashboard", href: "/?view=terminal#demo" },
      { label: "About", href: "/terminal/about", page: "about" },
    ],
  },
  {
    group: "Reference",
    items: [
      {
        label: "Sources",
        href: "/terminal/sources",
        page: "sources",
        subs: [
          ["Market data", "#market-data"],
          ["Options", "#options"],
          ["Rates", "#rates"],
          ["Filings & insiders", "#filings"],
          ["Positioning", "#positioning"],
          ["Calendars & macro", "#calendars"],
          ["News wire", "#news-wire"],
        ],
      },
      {
        label: "Docs",
        href: "/terminal/docs",
        page: "docs",
        subs: [
          ["Introduction", "#introduction"],
          ["Getting started", "#getting-started"],
          ["The five views", "#five-views"],
          ["Paper trading", "#paper-trading"],
          ["Backtesting", "#backtesting"],
          ["Data & freshness", "#data-freshness"],
          ["Free vs Pro", "#free-vs-pro"],
        ],
      },
    ],
  },
  {
    group: "Legal",
    items: [
      { label: "Terms", href: "/terminal/terms", page: "terms" },
      { label: "Privacy", href: "/terminal/privacy", page: "privacy" },
    ],
  },
];

function goTo(go, href) {
  if (!go || !href.startsWith("/") || href.includes("#")) return false;
  go(href);
  return true;
}

function NavItem({ go, item, active, onNavigate }) {
  const isActive = item.page && item.page === active;
  return (
    <li className="dp-nav-item">
      <a
        href={item.href}
        className={isActive ? "dp-nav-link is-active" : "dp-nav-link"}
        aria-current={isActive ? "page" : undefined}
        onClick={(e) => {
          if (goTo(go, item.href)) e.preventDefault();
          onNavigate && onNavigate();
        }}
      >
        {item.label}
      </a>
      {isActive && item.subs && (
        <ul className="dp-subnav">
          {item.subs.map(([label, hash]) => (
            <li key={hash}>
              <a className="dp-sub-link" href={hash}>
                {label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// The shared shell.
// ---------------------------------------------------------------------------
function DocShell({ go, nav, active, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);
  return (
    <div className="dp-shell">
      <div className="dp-topbar">
        <span className="dp-topbar-brand">
          <LogoMark size={26} />
          <span>ANTARCTIC LABS</span>
        </span>
        <button
          type="button"
          className="dp-menu-btn"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          Pages
        </button>
      </div>
      {open && (
        <div
          className="dp-scrim"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={open ? "dp-side is-open" : "dp-side"}>
        <div className="dp-side-brand">
          <LogoMark size={30} />
          <span>ANTARCTIC LABS</span>
        </div>
        <nav className="dp-nav" aria-label="Product pages">
          {nav.map((section) => (
            <div className="dp-nav-group" key={section.group}>
              <p className="dp-nav-group-label">{section.group}</p>
              <ul className="dp-nav-list">
                {section.items.map((item) => (
                  <NavItem
                    key={item.label}
                    go={go}
                    item={item}
                    active={active}
                    onNavigate={() => setOpen(false)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="dp-side-foot">
          <a
            className="dp-nav-link"
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
          >
            GitHub ↗
          </a>
        </div>
      </aside>
      <main className="dp-main" id="main-content">
        {children}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page furniture — the composed elements the reference pages are built
// from, in our styling: brand header rows, window cards with stat
// strips and footnote rows, big stat grids, eyebrows, note rows.
// ---------------------------------------------------------------------------
function BrandHeader({ tagline, ctaHref, ctaLabel }) {
  return (
    <div className="dp-brandheader">
      <span className="dp-brandheader-id">
        <LogoMark size={40} />
        <span className="dp-brandheader-text">
          <strong>ANTARCTIC LABS</strong>
          <span>{tagline}</span>
        </span>
      </span>
      <a className="dp-launch-btn" href={ctaHref}>
        {ctaLabel} →
      </a>
    </div>
  );
}

function OrbitVisual({ labels }) {
  const nodes = [
    [28, 38],
    [62, 30],
    [53, 47],
    [70, 55],
    [42, 62],
  ];
  return (
    <svg
      className="dp-orbit"
      viewBox="0 0 100 80"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern id="dp-grid" width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M10 0 H0 V10" fill="none" stroke="rgba(134,185,200,.13)" strokeWidth="0.4" />
        </pattern>
      </defs>
      <rect width="100" height="80" fill="url(#dp-grid)" />
      <ellipse cx="50" cy="42" rx="42" ry="17" fill="none" stroke="rgba(134,185,200,.4)" strokeWidth="0.5" transform="rotate(-14 50 42)" />
      <ellipse cx="50" cy="42" rx="42" ry="17" fill="none" stroke="rgba(134,185,200,.28)" strokeWidth="0.5" transform="rotate(16 50 42)" />
      <path d="M20 58 A38 20 -14 0 1 62 22" fill="none" stroke="rgba(134,185,200,.65)" strokeWidth="0.6" />
      {nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="3.4" fill="rgba(134,185,200,.18)" />
          <circle cx={x} cy={y} r="1.5" fill="#9fd8e8" />
          {labels && labels[i] && (
            <text x={x + 4.6} y={y + 1.2} className="dp-orbit-label">
              {labels[i]}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function WindowCard({ filename, status, labels, stats, footnote }) {
  return (
    <figure className="dp-window">
      <div className="dp-window-bar">
        <span className="dp-dots" aria-hidden="true">
          <i className="dp-dot dp-dot-r" />
          <i className="dp-dot dp-dot-y" />
          <i className="dp-dot dp-dot-g" />
        </span>
        <span className="dp-window-name">{filename}</span>
        <span className="dp-window-status">{status}</span>
      </div>
      <OrbitVisual labels={labels} />
      {stats && (
        <div className="dp-strip">
          {stats.map(([num, label]) => (
            <div className="dp-strip-cell" key={label}>
              <strong>{num}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
      {footnote && (
        <p className="dp-footnote">
          <span className="dp-footnote-dot" aria-hidden="true" />
          {footnote}
        </p>
      )}
    </figure>
  );
}

function StatGrid({ cells }) {
  return (
    <div className="dp-statgrid">
      {cells.map(([num, label]) => (
        <div className="dp-statgrid-cell" key={label}>
          <strong>{num}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

function Eyebrow({ children }) {
  return <p className="dp-eyebrow">{children}</p>;
}

function SectionHead({ eyebrow, title, id }) {
  return (
    <div className="dp-section-head" id={id}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="dp-h2">{title}</h2>
    </div>
  );
}

function Disclaimer() {
  return <p className="dp-disclaimer">{DISCLAIMER}</p>;
}

function PageLink({ go, href, children }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (goTo(go, href)) e.preventDefault();
      }}
    >
      {children}
    </a>
  );
}

// ===========================================================================
// CENTRAL INTELLIGENCE SET
// ===========================================================================

const CI_COVERAGE = [
  [
    "Geopolitics and conflict",
    "A posture assessment for 186 countries and an instability score with a published formula, computed from a fused event store — conflict, unrest, force movements, and official statements, each graded with its corroboration shown.",
  ],
  [
    "Movement",
    "Civil and military aircraft merged from three independent sources and deduplicated, Baltic vessel traffic, transit and rail in one model with live and scheduled traffic labeled apart, and 13 maritime chokepoints under continuous scoring.",
  ],
  [
    "Infrastructure",
    "66,101 infrastructure points on the map: 735 subsea cables, pipelines, 34,936 power plants, ports, airports, and the grids that connect them — so a disruption can be read against what it actually runs through.",
  ],
  [
    "Cameras and the ground",
    "26,869 public cameras across 17 networks, zoom-gated so the map stays readable, and daughter boards: a complete local picture built around any point on Earth at a 100 km radius — roads, gauges, outages, fuel, medical, shelter.",
  ],
  [
    "Space",
    "96 tracked satellites, 4,653 ground stations, and 25 spaceports, with airspace areas and the orbital layer carried on the same globe as everything else.",
  ],
  [
    "Energy, hazards, and cyber",
    "The energy complex — plants, pipelines, storage, and flows — beside seismic and fire lanes, severe-weather surfacing only when it is severe, internet outage detection, and the known-exploited-vulnerability catalog.",
  ],
];

const CI_PRINCIPLES = [
  [
    "Published methodology, not a black box.",
    "The instability score's formula, weights, and bands are published in full on the Sources page. A score you cannot recompute is a score you are asked to take on faith; these you can check.",
  ],
  [
    "Sources named on every panel.",
    "Every panel cites the sources behind it and timestamps its readings inline. Where a lane is down, the panel names it down — an unavailable state is printed, never smoothed over with a plausible number.",
  ],
  [
    "Convergence over noise.",
    "An alert has to clear a fixed gate: fused stories scoring 70 or above, deduplicated by story so one event cannot fire twice, with surge detection per source on top. Every alert links the evidence it fired on.",
  ],
  [
    "Forecasts with a record.",
    "System forecasts carry a probability, a documented basis, a falsifier, and a hard horizon date — and the ledger grades them: 2,354 outcomes scored so far, with source reliability learned per source and per domain from the results.",
  ],
  [
    "Agent-operated, not agent-assisted.",
    "The system is run by its agent: it refreshes sources on demand, queries the fused store, stages evidence in conversation, and mutates watchlists, boards, and configuration — every change logged, every change reversible. It runs on your hardware, with your model.",
  ],
];

export function CIAbout({ go }) {
  return (
    <DocShell go={go} nav={CI_NAV} active="about">
      <BrandHeader tagline="GLOBAL INTELLIGENCE" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <Eyebrow>The lab</Eyebrow>
      <h1 className="dp-h1">
        Antarctic Labs builds live intelligence systems — and trades on
        infrastructure it owns.
      </h1>
      <p className="dp-lede">
        Antarctic Labs is a proprietary trading and computing firm. Its
        public products are Central Intelligence — a free, live intelligence
        dashboard that fuses 626 news and OSINT feeds from dozens of
        attributed sources onto one map — and the Finance Terminal, a free
        markets workstation built on public data. The lab also keeps the
        Tower of Babel, a preservation library of 2,557,923 works, free to
        read. We trade our own capital on infrastructure we own. We do not
        build for clients, and we do not sell services.
      </p>

      <SectionHead eyebrow="Coverage" title="What it covers" />
      <p className="dp-body">
        Most intelligence tools show one slice of reality: a conflict map, a
        ship tracker, a market terminal, a weather feed. Central
        Intelligence puts the slices on one surface so they can explain each
        other.
      </p>
      {CI_COVERAGE.map(([title, body]) => (
        <div className="dp-block" key={title}>
          <h3 className="dp-h3">{title}</h3>
          <p className="dp-body">{body}</p>
        </div>
      ))}
      <p className="dp-body">
        On the map itself these render as toggleable layers over a real
        globe and dense local boards — conflicts, military activity,
        aircraft, vessels, satellites, cameras, fires, outages, cables,
        pipelines, and infrastructure, down to street level wherever you
        drop a board.
      </p>

      <SectionHead eyebrow="Method" title="How it works" />
      <p className="dp-body">
        Central Intelligence has no newsroom and no human editors. It leans
        on method.
      </p>
      <ul className="dp-bullets">
        {CI_PRINCIPLES.map(([lead, body]) => (
          <li key={lead}>
            <strong>{lead}</strong> {body}
          </li>
        ))}
      </ul>

      <SectionHead eyebrow="Products" title="Two products, one switch" />
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>What it is</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Central Intelligence</td>
              <td>
                The live world picture: geopolitics, movement,
                infrastructure, cameras, and cyber on one map, with scoring
                and briefs on top.
              </td>
            </tr>
            <tr>
              <td>Finance Terminal</td>
              <td>
                The markets workstation: full charting, an 11-signal
                scorecard, options with Greeks, the Treasury curve, and the
                SEC, CFTC, and FINRA desks — reached from the same homepage
                switch.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="dp-body">It runs wherever you work:</p>
      <ul className="dp-bullets">
        <li>
          <strong>Web</strong> — the live demo runs in any modern browser,
          free, with no signup.
        </li>
        <li>
          <strong>Desktop</strong> — a standalone, finished application for
          Windows and macOS. Install it, open it, and the system is live —
          local-first, no account required for the free system.
        </li>
        <li>
          <strong>In the field</strong> — daughter boards, the field
          planner, markup, pins, and location debriefs are built for
          someone who is moving, not just someone at a desk.
        </li>
      </ul>

      <WindowCard
        filename="system.snapshot"
        status="SNAPSHOT"
        stats={[
          ["44", "Source adapters"],
          ["626", "Live feeds"],
          ["14", "Feed packs"],
        ]}
        footnote="Counts read from the running system's own catalogs, December 28, 2026."
      />
      <StatGrid
        cells={[
          ["44", "Source adapters"],
          ["626", "News & OSINT feeds"],
          ["26,869", "Public cameras"],
          ["66,101", "Infrastructure points"],
        ]}
      />

      <SectionHead eyebrow="Access" title="Free is the observatory. Pro is the operations room." />
      <p className="dp-body">
        The dashboard is free — the full globe, the boards, every layer
        except the gated decision layer. No signup, no trial clock. Pro, at
        $20 a month, adds the operator:
      </p>
      <ul className="dp-bullets">
        <li>Agent operation — the agent runs the system with you, in conversation</li>
        <li>Unlimited daughter boards, plus the inbound-effects layer</li>
        <li>Forecasts, the predictions desk, and scheduled digests</li>
        <li>The full Energy Complex, and priority refresh across sources</li>
        <li>Two desktop keys — Windows and macOS</li>
      </ul>
      <p className="dp-body">
        One Pro subscription covers both products. Pro pays for the feeds
        and the compute; the map stays free because a map everyone can check
        is worth more than a map nobody can.
      </p>

      <SectionHead eyebrow="Origin" title="Origin" />
      <p className="dp-body">
        Antarctic Labs began in October 2026, as a proprietary trading and
        computing firm working from one position: own the hardware, own the
        systems, and let the results decide what grows. Central Intelligence
        and the Finance Terminal are the systems the firm built for its own
        work — watching the world its capital moves through, and the
        markets it moves through it in — released as public products, with
        the map free.
      </p>

      <SectionHead eyebrow="Mission" title="Mission" />
      <p className="dp-body">
        A clear picture of the world should not be a luxury good, priced
        for governments and funds and out of everyone else's reach. The
        goal is a credible, live picture of the world that anyone with a
        browser can open — with every figure sourced, every score showing
        its working, and nothing behind the map hidden from the people
        reading it.
      </p>

      <SectionHead eyebrow="People" title="Who builds it" />
      <p className="dp-body">
        Antarctic Labs is built and run by Joshua Almodovar, its founder —
        operations, logistics, and accounting, and the direction of the
        firm. Andrew Owens leads engineering and systems: the trading
        algorithms developed in-house, the server build, and the systems the
        firm runs on. Jay is the firm's partner on the ground in the
        Philippines — location, infrastructure sourcing, and compliance —
        where the firm is establishing a commercial office and a small data
        center around machines it owns and operates.
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table dp-facts">
          <tbody>
            <tr>
              <th scope="row">Structure</th>
              <td>Private partnership</td>
            </tr>
            <tr>
              <th scope="row">Bases</th>
              <td>United States · Philippines</td>
            </tr>
            <tr>
              <th scope="row">Client work</th>
              <td>None</td>
            </tr>
            <tr>
              <th scope="row">Founded</th>
              <td>October 2026</td>
            </tr>
          </tbody>
        </table>
      </div>

      <SectionHead eyebrow="Explore" title="Explore" />
      <ul className="dp-bullets">
        <li>
          <a href="/#demo">Dashboard</a> — the live demo
        </li>
        <li>
          <PageLink go={go} href="/sources">Sources</PageLink> — every source
          behind the map, named
        </li>
        <li>
          <PageLink go={go} href="/docs">Docs</PageLink> — how the system is
          organized and how fresh its data is
        </li>
        <li>
          <PageLink go={go} href="/tower-of-babel">Tower of Babel</PageLink>{" "}
          — the preservation library
        </li>
        <li>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>{" "}
          — the lab's repositories
        </li>
      </ul>
      <Disclaimer />
    </DocShell>
  );
}

const CI_PACKS = [
  ["Europe", 271, 108],
  ["Africa", 202, 47],
  ["Asia", 179, 54],
  ["Latin America", 152, 33],
  ["Economics", 146, 126],
  ["Middle East", 102, 42],
  ["Intelligence", 94, 73],
  ["Tech", 53, 47],
  ["Tier 1 wires", 45, 33],
  ["United States", 37, 26],
  ["Science", 23, 19],
  ["Cyber", 20, 15],
  ["Health", 6, 1],
  ["Maritime", 3, 2],
];

const CI_ADAPTERS = [
  ["GDELT", "Conflict events and the global headline stream — the raw material of the event store."],
  ["USGS & EMSC", "Seismic reporting from the two public earthquake catalogs, cross-checked against each other."],
  ["NASA FIRMS", "Satellite fire detections, rendered as a map lane beside the news that explains them."],
  ["OpenSky & ADS-B sources", "Civil and military aircraft — three independent sources merged and deduplicated into one air picture."],
  ["Digitraffic", "Baltic vessel traffic, live — the water where a real public vessel layer exists today."],
  ["CISA", "The known-exploited-vulnerabilities catalog: the cyber lane's backbone."],
  ["IODA", "Internet outage detection — where the network itself goes dark, and when."],
  ["OFAC", "Sanctions designations, straight from the issuing authority."],
  ["Space catalogs", "Satellite, ground-station, and spaceport catalogs behind the orbital layer."],
  ["Infrastructure catalogs", "Ports, airports, power plants, cables, and pipelines — the 66,101-point physical layer."],
  ["Weather services", "Severe weather only. Ordinary weather never floods the feed; what surfaces can hurt someone."],
  ["Prediction markets", "Platform odds carried as a reference column beside the system's own forecasts — never blended into the call."],
];

const CI_CHOKEPOINTS = [
  ["Strait of Hormuz", "Iran · Oman · United Arab Emirates", "Only sea outlet of the Persian Gulf; roughly a fifth of global petroleum liquids transit it."],
  ["Bab el-Mandeb", "Yemen · Djibouti · Eritrea", "Gate between the Red Sea and the Gulf of Aden; the southern entrance to the Suez route."],
  ["Suez Canal", "Egypt", "Artificial waterway linking the Mediterranean and Red Sea; the watch circle covers both entrances, Port Said to Suez."],
  ["Malacca Strait", "Malaysia · Indonesia · Singapore · Thailand", "Main artery between the Indian Ocean and East Asia; among the busiest shipping lanes on earth."],
  ["Singapore Strait", "Singapore · Indonesia · Malaysia", "Eastern terminus of the Malacca route, fronting the world's second-busiest port."],
  ["Bosphorus", "Turkey", "Black Sea's only exit to the Mediterranean; governed by the Montreux Convention."],
  ["Danish Straits", "Denmark · Sweden · Germany", "Great Belt / Oresund / Fehmarn system: the Baltic Sea's only deep-water outlet to the North Sea."],
  ["Strait of Gibraltar", "Spain · Morocco · United Kingdom", "Atlantic entrance to the Mediterranean; 14 km wide at its narrowest."],
  ["Dover Strait", "United Kingdom · France", "Busiest section of the English Channel; the narrow crossing between England and France."],
  ["Taiwan Strait", "China · Taiwan", "Median-line waterway between mainland China and Taiwan; heavy container traffic to East Asian ports."],
  ["Luzon Strait", "Taiwan · Philippines", "Bashi Channel corridor between Taiwan and Luzon; alternative Pacific entry to the South China Sea."],
  ["Kerch Strait", "Ukraine · Russia", "Link between the Black Sea and the Sea of Azov, spanned by the Crimean Bridge."],
  ["Panama Canal", "Panama", "Lock canal joining the Atlantic and Pacific across the Isthmus of Panama; draft limits vary with Gatun Lake levels."],
];

const CI_TOOLS = [
  ["Daughter boards", "A complete local board scoped to any center point and a 100 km radius — roads, cameras, river gauges, outages, fuel, medical, shelter, and live movement for that ground. The parent stays global; the board is yours."],
  ["Inbound effects", "The layer outside the circle: forces, weather, and disruptions 100 to 1,500 km out that will reach the board, each with its mechanism and time horizon — read before they land inside it."],
  ["Pin Anything", "Drop a pin on anything — a place, a facility, a crossing — and it stays: pins survive a restart and anchor debriefs, markup, and watch items to the ground they belong to."],
  ["Field planner", "Route and area planning on the live board: geo-anchored markup drawn over the same roads, cameras, and movement the board is already showing."],
  ["Location debrief", "One call for any point: an 80 km picture plus state and country context — what is there, what is moving, what changed — with weather included only when it is severe."],
  ["Time scrubber", "Drag the day back and forth. The map and the panels re-read the store at the hour you stop on, so a situation can be reviewed as it developed, not just as it stands."],
  ["Layers panel", "Every layer toggles independently, on the globe and on boards alike — nothing is buried, and nothing you turned off comes back on its own."],
  ["Advanced search", "Search across stories, places, facilities, and catalogs at once; a result on the page highlights on the map, and a point on the map opens its record."],
];

export function CISources({ go }) {
  return (
    <DocShell go={go} nav={CI_NAV} active="sources">
      <Eyebrow>Live source inventory</Eyebrow>
      <h1 className="dp-h1">Every source behind the map, named.</h1>
      <p className="dp-lede">
        The map is only as useful as the signals behind it. Central
        Intelligence combines 44 source adapters and 626 live news and OSINT
        feeds — 1,333 catalogued — spanning conflict, movement,
        infrastructure, space, energy, hazards, and cyber. This page is the
        full inventory: the feeds, the countries, the chokepoints, the
        situation picture, and the tools, in one place.
      </p>
      <div className="dp-chips">
        <span>Adapter-checked</span>
        <span>Source-attributed</span>
        <span>Snapshot-dated</span>
      </div>
      <p className="dp-meta">
        Inventory snapshot · December 28, 2026 · 626 feeds live of 1,333
        catalogued
      </p>
      <BrandHeader tagline="GLOBAL INTELLIGENCE" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <WindowCard
        filename="feed_graph.snapshot"
        status="SNAPSHOT"
        stats={[
          ["44", "Source adapters"],
          ["626", "Live feeds"],
          ["14", "Feed packs"],
        ]}
        footnote="Counts are read from the feed catalog the system actually runs — if a source is not listed here, the system is not using it."
      />
      <StatGrid
        cells={[
          ["44", "Source adapters"],
          ["626", "News & OSINT feeds"],
          ["26,869", "Public cameras"],
          ["66,101", "Infrastructure points"],
        ]}
      />

      <div id="feeds">
        <SectionHead eyebrow="Coverage architecture" title="Fourteen packs. One operating picture." />
        <p className="dp-body">
          The news wire is organized into fourteen packs — by region, and by
          the kind of attention the feed deserves. Every feed in the catalog
          carries a tier, a class, and a language, and every story it
          produces carries a grade with the working shown: corroborators,
          cluster, connections, timeline.
        </p>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                <th>Pack</th>
                <th>Catalogued</th>
                <th>Live</th>
              </tr>
            </thead>
            <tbody>
              {CI_PACKS.map(([name, cat, live]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{cat}</td>
                  <td>{live}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <strong>All packs</strong>
                </td>
                <td>
                  <strong>1,333</strong>
                </td>
                <td>
                  <strong>626</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="dp-body">
          "Live" means enabled and reporting in the December 28, 2026
          snapshot; "catalogued" is every feed in the registry, including
          packs kept in reserve. Freshness is honest per source: every feed
          reports fresh, stale, gated, or down — by name.
        </p>
        <p className="dp-body">
          Alongside the wire, 44 adapters pull the structured world. The
          principal ones:
        </p>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <tbody>
              {CI_ADAPTERS.map(([name, what]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <SectionHead eyebrow="Trust through traceability" title="The count follows the catalog." />
      <p className="dp-body">
        This inventory is reconciled against the catalogs the running
        system reads — the feed registry, the adapter list, the
        infrastructure and entity catalogs. Adding or removing a source
        changes this page, because the numbers here are counted from those
        files, not written for them.
      </p>
      <p className="dp-body">
        A listing confirms the system uses the source and keeps its
        attribution attached to everything it produces. Every panel in the
        product cites its sources and timestamps inline, so any figure on
        the map can be walked back to the feed, the adapter, and the moment
        it arrived.
      </p>

      <div id="countries">
        <SectionHead eyebrow="Countries & coverage" title="A posture for 186 countries, with the working shown." />
        <p className="dp-body">
          The posture layer watches 186 countries on a rolling seven-day
          window. For each one it fuses conflict points (severity weighted
          by source credibility), 24-hour conflict tempo, internal-unrest
          points, economic-stress points, and two count lanes: reported
          force movements and official statements.
        </p>
        <p className="dp-body">
          The instability score turns that evidence into one number from 0
          to 100. Each input is normalized on a saturating curve, and the
          six signals combine as a noisy-OR — independent evidence streams
          compound, but the total saturates and can never exceed 100.
          Conflict dominates (weight .97); unrest is second (.60); tempo
          (.40), force movements (.35), and economic stress (.30) support;
          official statements only nudge (.20). The score is then floored by
          the country's assessed posture status — at war 85, regional war
          80, civil war 75, involved-limited 55, internal unrest 45, heating
          up 35, stable 0 — so the published bands always hold for the
          assessment itself: critical at 85 and above, high at 65, elevated
          at 45, moderate at 25, low from 1.
        </p>
        <p className="dp-body">
          The formula is monotonic: more reporting of any kind never lowers
          a country's score on its own. And a country with no reporting is
          not ranked at all — it reads as tracked, none above threshold,
          never as missing data dressed up as calm.
        </p>
        <div className="dp-chips">
          <span>186 countries tracked</span>
          <span>7-day rolling window</span>
          <span>0–100 published formula</span>
        </div>
      </div>

      <div id="chokepoints">
        <SectionHead eyebrow="Chokepoints" title="Thirteen straits, scored — never declared." />
        <p className="dp-body">
          Thirteen maritime chokepoints carry disruption scores built from
          navigational warnings, reported incidents, and war-zone status. A
          score is a pressure signal, not a declaration that a waterway is
          open or closed. Vessel crossings are drawn only where a real
          vessel layer covers the water — today, the Baltic — and the panel
          says so plainly where coverage does not exist yet. A score never
          invents a ship count.
        </p>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                <th>Chokepoint</th>
                <th>Looks over</th>
                <th>Why it is tracked</th>
              </tr>
            </thead>
            <tbody>
              {CI_CHOKEPOINTS.map(([name, over, note]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{over}</td>
                  <td>{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div id="situation">
        <SectionHead eyebrow="Crises & situation" title="How the situation picture is assembled." />
        <p className="dp-body">
          The situation picture is a fused store, not a pile of tabs. In the
          December 28, 2026 snapshot the store holds 1,342 events, each one
          merged from its reporting, deduplicated, and graded — with the
          corroborators, the cluster it belongs to, and its timeline kept
          attached, so any event can be audited back to the reports that
          built it.
        </p>
        <p className="dp-body">
          Around the store sit the catalogs that give events their context:
          93,440 resolved entities — among them 770 most-wanted entries with
          last known country, 13,921 universities, 14,807 ports, 5,287
          airports, and 25,000 military bases — plus a region-level
          armed-group presence panel covering 92 groups (presence by region,
          never zones or lines), 76 humanitarian camps, and UNHCR country
          data for 114 countries.
        </p>
        <p className="dp-body">
          On top of the store, the forecasts desk keeps the system's own
          calls on the record: seven live forecasts with horizons from
          January 26 to March 27, 2027, each carrying a probability, a
          documented basis, a falsifier, and a hard date. The ledger behind
          them holds 2,354 graded outcomes — the evidence the system's
          source weighting learns from, per source and per domain.
        </p>
      </div>

      <div id="tools">
        <SectionHead eyebrow="Tools" title="Tools that answer one question each." />
        <p className="dp-body">
          Each tool in the product asks one narrow question — what is around
          this place, what is bearing in on it, what changed — and answers
          it from the fused store, with its sources attached.
        </p>
        {CI_TOOLS.map(([name, what]) => (
          <div className="dp-block" key={name}>
            <h3 className="dp-h3">{name}</h3>
            <p className="dp-body">{what}</p>
          </div>
        ))}
      </div>

      <div className="dp-cta">
        <Eyebrow>From source to signal</Eyebrow>
        <h2 className="dp-h2">Now watch them converge.</h2>
        <p className="dp-body">
          Open the demo to follow the sources above as one live operating
          picture.
        </p>
        <a className="dp-launch-btn" href="/#demo">
          Launch the demo →
        </a>
      </div>
      <Disclaimer />
    </DocShell>
  );
}

export function CIDocs({ go }) {
  return (
    <DocShell go={go} nav={CI_NAV} active="docs">
      <div id="introduction">
        <Eyebrow>Getting started</Eyebrow>
        <h1 className="dp-h1">Central Intelligence, documented.</h1>
        <p className="dp-lede">
          Central Intelligence is a free, live intelligence dashboard: 626
          news and OSINT feeds from dozens of attributed sources, fused onto
          one map — a globe for the whole picture, and dense local boards
          for wherever you actually are — with scoring, briefs, and an agent
          that operates the system on top.
        </p>
        <figure className="dp-figure">
          <img
            src="/home-ci-preview.jpg"
            alt="Central Intelligence — the globe view"
            loading="lazy"
          />
          <figcaption>
            The live system: globe view, published snapshot.
          </figcaption>
        </figure>
        <h2 className="dp-h2">What you can do</h2>
        <ul className="dp-bullets">
          <li>
            <strong>Read the world on one map</strong> — conflicts, vessels,
            aircraft, fires, outages, cameras, and infrastructure as
            toggleable layers on a globe you can spin.
          </li>
          <li>
            <strong>Drop a board anywhere</strong> — a daughter board builds
            a complete local picture around any point at a 100 km radius,
            with an inbound layer for everything outside the circle that
            affects it.
          </li>
          <li>
            <strong>Debrief any place</strong> — an 80 km picture plus state
            and country context in one call: what is there, what is moving,
            what changed.
          </li>
          <li>
            <strong>Trust the alerts</strong> — a breaking alert fires only
            when a fused story clears a fixed gate at 70 or above, and every
            alert links the evidence it fired on.
          </li>
          <li>
            <strong>Grade the forecasts</strong> — system forecasts carry a
            probability, a basis, a falsifier, and a horizon, and the ledger
            publishes how they resolved.
          </li>
          <li>
            <strong>Let the agent drive</strong> — ask about a place, a
            country, or a story, and the agent refreshes the right sources,
            queries the fused store, and stages the evidence in conversation.
          </li>
        </ul>
      </div>

      <div id="getting-started">
        <SectionHead eyebrow="Start here" title="Getting started" />
        <p className="dp-body">
          Open the demo. There is nothing to install for the web version, no
          signup, and no trial clock — the map is the product, and it loads
          with the signals already moving. The desktop app is the full
          system as a standalone application for Windows and macOS.
        </p>
        <p className="dp-body">
          Your first five minutes — no tour, no empty states, no signup wall:
        </p>
        <ul className="dp-bullets">
          <li>
            <strong>0:00 — The map is already moving.</strong> Conflicts,
            vessels, flights, fires, and outages render as the page loads.
            Nothing to configure first.
          </li>
          <li>
            <strong>0:40 — Click any place.</strong> A full debrief opens:
            what is active there, what changed, the signals on the map, and
            the sources behind each one.
          </li>
          <li>
            <strong>2:00 — Drop a board where you are.</strong> Any center,
            100 km radius. Local roads, cameras, gauges, outages, and
            movement resolve for that ground — plus everything bearing in on
            it.
          </li>
          <li>
            <strong>3:30 — Ask the agent.</strong> The agent operates the
            system for you: refreshes a source, stages the article, the clip,
            and the data in conversation, and rebuilds the board around your
            question.
          </li>
          <li>
            <strong>5:00 — You have seen maybe a tenth of it.</strong> Most
            layers surface as the world moves: satellite passes, camera
            feeds, wanted and humanitarian layers, shipwrecks, heritage
            sites, trails. Open the layers panel — or just ask.
          </li>
        </ul>
      </div>

      <div id="two-views">
        <SectionHead eyebrow="The map" title="The two views" />
        <p className="dp-body">
          The system has two ways of looking at the same store. The globe is
          the whole picture: every layer, every region, scored and briefed.
          A local board is the same data at street level, scoped to a center
          and a radius, built from the sources that cover that ground. The
          parent stays global; the board is yours — and the inbound layer
          keeps the two connected, carrying what is outside the circle that
          will reach inside it.
        </p>
        <div className="dp-table-wrap">
          <table className="dp-table">
            <thead>
              <tr>
                <th>Surface</th>
                <th>What it is</th>
                <th>Start here</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Web demo</td>
                <td>The live system in any modern browser, free, no signup</td>
                <td>
                  <a href="/#demo">Launch the demo</a>
                </td>
              </tr>
              <tr>
                <td>Desktop app</td>
                <td>
                  The full system as a standalone application — Windows and
                  macOS, local-first, agent included
                </td>
                <td>
                  <a href="/#download">Download</a>
                </td>
              </tr>
              <tr>
                <td>Documentation</td>
                <td>These pages: the system, its sources, and its terms</td>
                <td>
                  <PageLink go={go} href="/sources">Sources</PageLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="dp-body">
          The homepage switch at the top of the home page flips the whole
          page between this system and the lab's markets workstation; each
          product keeps its own pages, linked from its own footer.
        </p>
      </div>

      <div id="free-vs-pro">
        <SectionHead eyebrow="Access" title="Free vs Pro" />
        <p className="dp-body">
          <strong>Free — $0.</strong> The free tier is a full product, not a
          trial: the full globe and local boards, all map layers except the
          Pro decision layer, place debriefs, instability scores,
          chokepoints, the breaking-alert pipeline, and watchlists. No
          signup, no trial clock, no ads.
        </p>
        <p className="dp-body">
          <strong>Pro — $20 / month.</strong> Pro adds the decision layer:
          agent operation, unlimited daughter boards with the inbound-effects
          layer, forecasts and the predictions desk, scheduled digests, the
          full Energy Complex, priority refresh across sources, and two
          desktop keys. One Pro subscription covers both of the lab's
          products.
        </p>
      </div>

      <div id="data-freshness">
        <SectionHead eyebrow="Honesty" title="Data & freshness" />
        <p className="dp-body">
          The public web pages serve published snapshots of the system,
          dated where they appear — this site's own inventory snapshot is
          December 28, 2026. The desktop app runs the live system locally.
          In both, the rule is the same: no synthetic data is ever rendered.
        </p>
        <ul className="dp-bullets">
          <li>
            Every source reports its own state — fresh, stale, gated, or
            down — by name.
          </li>
          <li>
            A lane with no coverage says so on its face; a score never
            invents a ship count, a camera, or an event.
          </li>
          <li>
            Every panel cites its sources and timestamps inline, so a
            reading can always be walked back to where it came from and
            when.
          </li>
        </ul>
        <h2 className="dp-h2">Quick links</h2>
        <ul className="dp-bullets">
          <li>
            <strong>New here?</strong> Getting started, above.
          </li>
          <li>
            <strong>Want the numbers behind the map?</strong>{" "}
            <PageLink go={go} href="/sources">Sources</PageLink> — the full
            inventory.
          </li>
          <li>
            <strong>Who builds this?</strong>{" "}
            <PageLink go={go} href="/about">About</PageLink> — the lab, the
            method, the people.
          </li>
          <li>
            <strong>Building on it?</strong>{" "}
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>{" "}
            — the lab's repositories.
          </li>
        </ul>
        <h2 className="dp-h2">Common questions</h2>
        <div className="dp-block">
          <h3 className="dp-h3">Is Central Intelligence really free?</h3>
          <p className="dp-body">
            Yes. The live map costs $0 with no signup and no trial clock.
            Pro adds the decision layer. No ads — and on the desktop app, no
            account means there is no user data to sell.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">Do I need an account?</h3>
          <p className="dp-body">
            No. The dashboard works instantly with no signup. An account
            only matters when you upgrade to Pro or want your boards and
            settings to follow you across devices.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">Is my activity tracked?</h3>
          <p className="dp-body">
            On the desktop app, no. It runs locally, with no telemetry and
            no account required for the free system, and no cloud copy of
            what you looked at. The public web demo serves published
            snapshots — it does not build a profile of its visitors.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">Where does the data come from?</h3>
          <p className="dp-body">
            From dozens of attributed public sources, named on every panel —
            the full inventory, with the methodology, is on the{" "}
            <PageLink go={go} href="/sources">Sources</PageLink> page.
          </p>
        </div>
      </div>
      <Disclaimer />
    </DocShell>
  );
}

export function CITerms({ go }) {
  return (
    <DocShell go={go} nav={CI_NAV} active="terms">
      <Eyebrow>Central Intelligence — Terms</Eyebrow>
      <h1 className="dp-h1">Terms of use</h1>
      <p className="dp-meta">Last updated: December 29, 2026</p>
      <p className="dp-body">
        These terms govern your use of Central Intelligence — the dashboard,
        the desktop application, and the public pages at antarctic-labs.com
        — operated by Antarctic Labs. They are written in plain language.
        This page is not legal advice.
      </p>

      <h2 className="dp-h2">Accepting these terms</h2>
      <p className="dp-body">
        You accept these terms by opening the dashboard, launching the
        desktop application, or subscribing to Pro. If you do not agree, do
        not use the service. If you accept on behalf of an organization, you
        confirm you are authorized to bind it, and "you" then means that
        organization.
      </p>

      <h2 className="dp-h2">The service</h2>
      <p className="dp-body">
        Central Intelligence aggregates and presents live global
        intelligence from many public and open sources, with automated
        analysis layered on top. The basic dashboard is available without an
        account. Additional features are available on the Pro plan. We may
        change, suspend, or discontinue any part of the service at any time;
        features labeled beta, preview, or experimental may change or be
        withdrawn without notice.
      </p>

      <h2 className="dp-h2">Free access</h2>
      <p className="dp-body">
        The free dashboard and these public pages are provided as-is and
        as-available, without warranty or any service commitment, and may be
        modified, limited, or withdrawn at any time. The billing and refund
        terms below apply only to the paid plan.
      </p>

      <h2 className="dp-h2">Pro subscriptions and billing</h2>
      <p className="dp-body">
        Pro is a monthly subscription at $20 a month, sold and processed
        through Stripe, which handles your payment details — your full card
        number is entered with and held by Stripe, and never reaches our
        servers. Subscriptions renew automatically until you cancel. Cancel
        at any time: cancellation stops future renewals, and your access
        continues to the end of the period already paid for. If a payment
        fails, we will tell you and retry before the subscription lapses
        back to the free tier. Fees are non-refundable except where we
        discontinue a paid feature or where consumer-protection law requires
        otherwise. Price changes take effect at your next renewal, with
        notice given on this page and in the product beforehand.
      </p>

      <h2 className="dp-h2">Acceptable use</h2>
      <p className="dp-body">You agree not to:</p>
      <ul className="dp-bullets">
        <li>use the service unlawfully, or to harm, harass, surveil, or endanger any person;</li>
        <li>
          use the service in a high-risk system — one where failure or
          inaccuracy could result in death, serious injury, or severe
          physical or environmental damage;
        </li>
        <li>circumvent plan limits, access controls, or the gated decision layer;</li>
        <li>scrape or redistribute the service's fused data as a standalone database or feed;</li>
        <li>disrupt, overload, or attempt to gain unauthorized access to the service or its infrastructure;</li>
        <li>misrepresent affiliation with or endorsement by Antarctic Labs.</li>
      </ul>
      <p className="dp-body">
        Nothing here prohibits lawful journalism, academic research, or
        regulatory compliance work using the public information the service
        surfaces.
      </p>

      <h2 className="dp-h2">Intelligence disclaimer</h2>
      <p className="dp-body">
        <strong>Read this carefully.</strong> The service aggregates data
        from third-party and open sources and generates automated analysis.
        That information is provided as-is and as-available, without
        warranty of accuracy, completeness, or timeliness; it may be
        delayed, incomplete, wrong, or misattributed, and may reflect the
        errors of its underlying sources; and it is not professional advice
        — not financial, investment, legal, security, medical, or safety
        advice.{" "}
        <strong>
          Do not rely on the service for decisions where errors could cause
          loss or harm — including trading, travel, security, or life-safety
          decisions — without independently verifying the information.
        </strong>{" "}
        Scores and forecasts are probabilistic and can be confidently wrong.
        You are responsible for how you use the information.
      </p>

      <h2 className="dp-h2">Third-party sources</h2>
      <p className="dp-body">
        The data on the map belongs to the sources that publish it; the
        service keeps their attribution attached and names them on every
        panel, and the full inventory is on the{" "}
        <PageLink go={go} href="/sources">Sources</PageLink> page. Links to
        outside sites are not under our control, and we are not responsible
        for their content or practices.
      </p>

      <h2 className="dp-h2">The rest of this site</h2>
      <p className="dp-body">
        The Tower of Babel library is a separate Antarctic Labs project on
        this domain. Its works are public-domain or openly licensed texts;
        rights are stated per work, and{" "}
        <PageLink go={go} href="/rights-and-sources">
          Rights &amp; Sources
        </PageLink>{" "}
        explains how they are decided and recorded. The site's own writing,
        catalog data, and software are the lab's work; ask before
        republishing them wholesale.
      </p>

      <h2 className="dp-h2">Disclaimer of warranties</h2>
      <p className="dp-body">
        To the maximum extent permitted by law, the service is provided
        as-is and as-available without warranties of any kind, express or
        implied, including merchantability, fitness for a particular
        purpose, non-infringement, and uninterrupted or error-free
        operation.
      </p>

      <h2 className="dp-h2">Limitation of liability</h2>
      <p className="dp-body">
        To the maximum extent permitted by law, Antarctic Labs will not be
        liable for indirect, incidental, special, consequential, or punitive
        damages, or for loss of profits, data, or goodwill, arising from the
        service. Our total liability for all claims in aggregate will not
        exceed the greater of the fees you paid for the service in the
        twelve months before the claim, or USD 100. Nothing here limits
        liability that cannot be limited under the law that applies to you.
      </p>

      <h2 className="dp-h2">Changes to these terms</h2>
      <p className="dp-body">
        These terms may be updated as the service changes; the current
        version always lives at this URL, and the date at the top changes
        with it. Material changes will be noted in the product before they
        take effect for Pro subscribers.
      </p>

      <h2 className="dp-h2">Governing law</h2>
      <p className="dp-body">
        These terms are governed by the laws of the State of Florida, in the
        United States, where Antarctic Labs operates.
      </p>

      <h2 className="dp-h2">Contact</h2>
      <p className="dp-body">
        Questions about these terms:{" "}
        <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a>.
      </p>
    </DocShell>
  );
}

export function CIPrivacy({ go }) {
  return (
    <DocShell go={go} nav={CI_NAV} active="privacy">
      <Eyebrow>Central Intelligence — Privacy</Eyebrow>
      <h1 className="dp-h1">Privacy policy</h1>
      <p className="dp-meta">Last updated: December 29, 2026</p>
      <p className="dp-body">
        This policy explains how Antarctic Labs handles information when you
        use Central Intelligence and this website. It is written in plain
        language and is not legal advice.
      </p>

      <h2 className="dp-h2">The short version</h2>
      <ul className="dp-bullets">
        <li>The free dashboard works without an account and without signup.</li>
        <li>We do not sell your personal data.</li>
        <li>Your preferences and boards live in your browser or in the desktop app, on your device.</li>
        <li>
          Pro payments are processed by Stripe — your full card number never
          touches our servers.
        </li>
      </ul>

      <h2 className="dp-h2">Information we collect</h2>
      <p className="dp-body">
        <strong>Account information.</strong> The free tier has no account.
        If you subscribe to Pro, we hold the email address attached to your
        subscription and your plan state, so the subscription can be
        managed.
      </p>
      <p className="dp-body">
        <strong>Payment information.</strong> Subscriptions are processed by
        Stripe. Your full card details are entered with and held by Stripe;
        Antarctic Labs never receives or stores your full card number. We
        receive limited billing metadata — plan, status, and the card's last
        four digits — needed to run the subscription.
      </p>
      <p className="dp-body">
        <strong>Usage and diagnostics.</strong> This website uses PostHog
        for privacy-oriented, anonymous visitor analytics — page views and
        an anonymous identifier kept between visits — and our host,
        Cloudflare, keeps standard server and request logs (IP address,
        user agent, request metadata) for security and reliability. The
        Tower of Babel library pages show advertising served by Google
        AdSense, which uses cookies as described below; the dashboard pages
        carry no advertising.
      </p>
      <p className="dp-body">
        <strong>Preferences.</strong> Settings such as your homepage view
        choice, watchlists, and board definitions are stored in your
        browser's local storage or in the desktop app on your device — not
        on our servers.
      </p>
      <p className="dp-body">
        <strong>The desktop app.</strong> The desktop application runs
        locally, with no telemetry and no account required for the free
        system. There is no cloud copy of what you looked at.
      </p>
      <p className="dp-body">
        <strong>Cookies.</strong> Essential storage keeps the site working
        and remembers preferences on this device. Analytics storage is the
        anonymous PostHog identifier described above. On the library pages
        only, Google AdSense advertising cookies apply: you may opt out of
        personalized advertising at{" "}
        <a href="https://adssettings.google.com" target="_blank" rel="noreferrer">
          Google Ads Settings
        </a>{" "}
        and{" "}
        <a href="https://www.aboutads.info" target="_blank" rel="noreferrer">
          aboutads.info
        </a>
        , and you can refuse or delete cookies in your browser at any time,
        though some features may work less well without them.
      </p>

      <h2 className="dp-h2">How we use information</h2>
      <p className="dp-body">
        To operate and secure the service, process subscriptions, understand
        anonymous traffic patterns well enough to keep the site fast and
        reliable, and answer you when you write to us. That is the whole
        list.
      </p>

      <h2 className="dp-h2">Processors</h2>
      <p className="dp-body">
        A small set of providers processes data on our behalf to run the
        service: Cloudflare (hosting and content delivery — request
        metadata), PostHog (anonymous website analytics — page views and an
        anonymous identifier), Stripe (Pro payments — the billing details
        you give it; we receive plan, status, and last four digits), and
        Google (AdSense advertising on the library pages only). We share
        nothing beyond what each needs to do its job, and we sell nothing
        to anyone.
      </p>

      <h2 className="dp-h2">Data retention</h2>
      <p className="dp-body">
        Subscription records are kept while the subscription is active and
        as long afterward as tax and accounting rules require. Server logs
        are retained on a rolling, limited basis. Preferences stored on your
        device stay until you clear them.
      </p>

      <h2 className="dp-h2">Your rights</h2>
      <p className="dp-body">
        Depending on where you live — including under the EU/UK GDPR and the
        California CCPA/CPRA — you may have the right to access, correct,
        export, or delete your personal data, and to object to or restrict
        certain processing. If we hold personal information about you — in
        practice, the email address attached to a Pro subscription — write
        to{" "}
        <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a>{" "}
        and we will act on it. Anonymous analytics identifiers are not tied
        to anyone's identity and cannot be looked up or deleted per person.
        You also have the right to complain to your local data protection
        authority.
      </p>

      <h2 className="dp-h2">Changes</h2>
      <p className="dp-body">
        This policy may be updated as the service changes; the date at the
        top will change with it, and material changes will be noted in the
        product before they take effect.
      </p>
    </DocShell>
  );
}

// ===========================================================================
// FINANCE TERMINAL SET — copy from terminal-pages-copy-deck-2026-12-29.md
// ===========================================================================

const TERM_VIEWS = [
  [
    "MARKETS",
    "the home desk. Watchlist, chart with indicators, an 11-signal scorecard, the options desk, the Treasury yield curve, world indices, and the news wire — on one screen.",
  ],
  [
    "CALENDAR",
    "what happens next: earnings, dividends, splits, IPOs, and the macro week ahead, with the next major release always in view.",
  ],
  [
    "STRATEGY",
    "backtesting with honest fills. Rules are tested against history the way a fill would actually happen — at the next bar's open, with costs taken out.",
  ],
  [
    "BOTS",
    "the Paper Lab. Automated strategies run against live-priced paper accounts. Paper only: live trading is locked, by design.",
  ],
  [
    "JOURNAL",
    "the record. Paper trades, notes, and reviews, kept next to the data that produced them.",
  ],
];

export function TermAbout({ go }) {
  return (
    <DocShell go={go} nav={TERM_NAV} active="about">
      <BrandHeader
        tagline="FINANCE TERMINAL"
        ctaHref="/?view=terminal#demo"
        ctaLabel="Launch the demo"
      />
      <Eyebrow>Finance Terminal</Eyebrow>
      <h1 className="dp-h1">The market, with its paperwork attached.</h1>
      <p className="dp-lede">
        Finance Terminal is Antarctic Labs' markets workspace: quotes,
        charts, options, filings, positioning, and the macro calendar in one
        terminal — built on public data, labeled honestly, and free to open.
      </p>

      <SectionHead eyebrow="The product" title="What it is" />
      <p className="dp-body">
        Finance Terminal is not a brokerage. You cannot buy or sell anything
        in it, and it never touches an exchange order book. It is an
        intelligence workspace for the part of trading that happens before a
        decision: reading the tape, checking who is positioned where,
        reading what a company actually filed, and knowing what prints next
        on the calendar.
      </p>
      <p className="dp-body">Five views, one desk:</p>
      <ul className="dp-bullets">
        {TERM_VIEWS.map(([name, body]) => (
          <li key={name}>
            <strong>{name}</strong> — {body}
          </li>
        ))}
      </ul>

      <SectionHead eyebrow="Data" title="Built on public data" />
      <p className="dp-body">
        Almost everything a retail terminal charges for at the data layer is
        sitting in free, public sources — exchange-published delayed quotes,
        the SEC's own filing system, the Treasury's own yield files, the
        CFTC's own positioning reports. Finance Terminal is wired to those
        primary sources directly, and every panel names its source and its
        delay. Where a number is delayed, the page says delayed. Where a
        source is unreachable, the panel says so instead of drawing
        something plausible.
      </p>

      <WindowCard
        filename="terminal.snapshot"
        status="SNAPSHOT"
        stats={[
          ["21", "Data routes"],
          ["15", "World indices"],
          ["11", "Scorecard signals"],
        ]}
        footnote="Counts read from the terminal's own route table and view files."
      />
      <StatGrid
        cells={[
          ["5", "Views"],
          ["21", "Data routes"],
          ["15", "World indices"],
          ["11", "Scorecard signals"],
        ]}
      />

      <SectionHead eyebrow="Access" title="Free and Pro" />
      <p className="dp-body">
        The terminal is free to open — no signup, no account. Pro ($20/mo)
        unlocks the deeper desks: the full scorecard and options views, the
        complete filings and positioning history, and the strategy tooling.
        Free is the desk. Pro is the research department behind it.
      </p>
      <p className="dp-body">
        <strong>Delayed data, zero delay in honesty.</strong>
      </p>
      <Disclaimer />
    </DocShell>
  );
}

const TERM_MARKET = [
  [
    "US equities & indices — Yahoo chart API",
    "Quotes, candle history, and the 15 world indices. An unofficial public endpoint; prices are exchange-delayed (typically ~15 minutes) and the terminal labels them as such. The same endpoint family already feeds the market stress strip (VIX, oil, gold, bitcoin, the dollar index).",
  ],
  [
    "Crypto — Kraken, Coinbase Exchange, Binance Vision",
    "Public exchange APIs, keyless and official. The one genuinely real-time class in the terminal; a live websocket lane (Binance) feeds crypto charts.",
  ],
  [
    "Forex — Frankfurter (ECB and central-bank reference rates)",
    "Daily reference rates, not interbank streaming quotes — the terminal presents them as reference rates, because that is what they are. No lawful free real-time FX feed exists, and we do not pretend otherwise.",
  ],
];

export function TermSources({ go }) {
  return (
    <DocShell go={go} nav={TERM_NAV} active="sources">
      <Eyebrow>Finance Terminal — Sources</Eyebrow>
      <h1 className="dp-h1">Where every number comes from.</h1>
      <p className="dp-lede">
        Every panel in Finance Terminal is fed by a named public source.
        This page is the full inventory: what each source is, what it feeds,
        and how old the data can be before we stop calling it current.
      </p>
      <div className="dp-chips">
        <span>Route-checked</span>
        <span>Source-attributed</span>
        <span>Delay-labeled</span>
      </div>
      <p className="dp-meta">
        Inventory reconciled with the routes the terminal actually calls
      </p>
      <BrandHeader
        tagline="FINANCE TERMINAL"
        ctaHref="/?view=terminal#demo"
        ctaLabel="Launch the demo"
      />
      <WindowCard
        filename="market_graph.snapshot"
        status="SNAPSHOT"
        labels={["VIX", "OIL", "GOLD", "BTC", "DXY"]}
        stats={[
          ["21", "Data routes"],
          ["9", "Primary source systems"],
          ["0", "Paid data feeds"],
        ]}
        footnote="Inventory reconciled with the routes the terminal actually calls — if a source is not listed here, the terminal is not using it."
      />
      <StatGrid
        cells={[
          ["21", "Data routes"],
          ["15", "World indices"],
          ["13", "Calendar & macro routes"],
          ["~15 MIN", "Options delay — labeled, always"],
        ]}
      />

      <div id="market-data">
        <SectionHead eyebrow="Feeds" title="Market data" />
        {TERM_MARKET.map(([name, body]) => (
          <div className="dp-block" key={name}>
            <h3 className="dp-h3">{name}</h3>
            <p className="dp-body">{body}</p>
          </div>
        ))}
      </div>

      <div id="options">
        <SectionHead eyebrow="Feeds" title="Options" />
        <div className="dp-block">
          <h3 className="dp-h3">Cboe delayed chains</h3>
          <p className="dp-body">
            Full option chains with implied volatility, delta/gamma/theta/
            vega, and real open interest, published by the exchange on a
            ~15-minute delay; open interest is end-of-day. This is delayed
            data and the options desk says so on its face. There is no
            real-time OPRA tape in this terminal, at any price tier —
            per-print flow classification, sweep detection, and streaming
            greeks are paid-tape products and are not simulated here.
          </p>
        </div>
      </div>

      <div id="rates">
        <SectionHead eyebrow="Feeds" title="Rates" />
        <div className="dp-block">
          <h3 className="dp-h3">US Treasury — daily par yield curve</h3>
          <p className="dp-body">
            From the Treasury's own published files: the curve the terminal
            draws is the government's own numbers.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">TreasuryDirect & the FiscalData API</h3>
          <p className="dp-body">
            Auction results and issuance and demand data (bid-to-cover
            included).
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">FRED (Federal Reserve Bank of St. Louis)</h3>
          <p className="dp-body">
            The fredgraph series feed for rate history and macro series; the
            cleanest public backbone in finance data.
          </p>
        </div>
      </div>

      <div id="filings">
        <SectionHead eyebrow="Feeds" title="Filings & insiders" />
        <div className="dp-block">
          <h3 className="dp-h3">SEC EDGAR — the full stack</h3>
          <p className="dp-body">
            Company submissions, XBRL fundamentals (revenue growth, net
            margin feed the scorecard), full-text filing search back to
            2001, Form 4 insider transactions, 13F datasets. Keyless and
            public; EDGAR asks only for a declared user-agent and a
            fair-access rate (≤10 requests/second), and the terminal stays
            well inside both. Filings appear minutes after a company files
            them — the same data paid terminals resell.
          </p>
        </div>
      </div>

      <div id="positioning">
        <SectionHead eyebrow="Feeds" title="Positioning" />
        <div className="dp-block">
          <h3 className="dp-h3">CFTC Commitments of Traders</h3>
          <p className="dp-body">
            Disaggregated futures positioning (managed money, swap dealers,
            producers) by market. Cadence note: as of December 16, 2026 the
            COT publishes semiweekly — Monday positions on Wednesday,
            Wednesday positions on Friday, 3:30 PM ET. Most terminals still
            describe it as weekly; this page won't.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">FINRA short stack</h3>
          <p className="dp-body">
            Daily Reg SHO short-volume files and twice-monthly short
            interest. The terminal never labels short volume as short
            interest; FINRA itself warns they are different numbers, and the
            panels keep them apart.
          </p>
        </div>
      </div>

      <div id="calendars">
        <SectionHead eyebrow="Feeds" title="Calendars & macro" />
        <div className="dp-block">
          <h3 className="dp-h3">Nasdaq calendar APIs</h3>
          <p className="dp-body">
            Earnings (with EPS forecasts), dividends, splits, IPOs. An
            undocumented website API under personal-use terms; labeled as
            such here because provenance is part of the product.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">Forex Factory / FairEconomy macro feed</h3>
          <p className="dp-body">
            The week-ahead macro spine: central-bank decisions, CPI,
            payrolls, with the forecast column. The forecast column is the
            one unofficial input in the calendar; official release dates and
            actuals come from the agencies and FRED.
          </p>
        </div>
      </div>

      <div id="news-wire">
        <SectionHead eyebrow="Feeds" title="News wire" />
        <div className="dp-block">
          <h3 className="dp-h3">The wire</h3>
          <p className="dp-body">
            Headline tape from keyless RSS (CNBC, MarketWatch, Nasdaq,
            Benzinga among them), the GlobeNewswire releases firehose, and
            primary sources with zero lag at origin: Federal Reserve and SEC
            press feeds, and market-moving EDGAR filings (8-K, Form 4,
            13D/G) as they land. Per-symbol wires ride Seeking Alpha and
            Yahoo ticker feeds. In the terminal, the wire is scored and
            sorted next to the chart it is likely to move.
          </p>
        </div>
      </div>

      <div id="freshness">
        <SectionHead eyebrow="Rules" title="Freshness rules" />
        <p className="dp-body">Applies to every source above:</p>
        <ul className="dp-bullets">
          <li>
            Every route answers inside a hard deadline. If a source misses
            it, the terminal serves the last good payload{" "}
            <strong>labeled STALE with its age</strong>, or a named error if
            there is nothing good to serve.
          </li>
          <li>
            A panel never draws a synthetic series, a placeholder price, or
            a smoothed-over gap. No data is a state the interface says out
            loud.
          </li>
        </ul>
      </div>
      <Disclaimer />
    </DocShell>
  );
}

export function TermDocs({ go }) {
  return (
    <DocShell go={go} nav={TERM_NAV} active="docs">
      <div id="introduction">
        <Eyebrow>Finance Terminal — Docs</Eyebrow>
        <h1 className="dp-h1">Documentation</h1>
        <p className="dp-lede">
          How the terminal is organized, how to work each view, and exactly
          how fresh every number on the screen is.
        </p>
        <p className="dp-body">
          Finance Terminal is a markets workspace built on public data:
          quotes and candles, options chains, the Treasury curve, SEC
          filings, CFTC positioning, and the macro calendar — arranged as
          five views over one data layer, with the delay of every feed
          printed next to it.
        </p>
        <figure className="dp-figure">
          <img
            src="/home-terminal-preview.jpg"
            alt="Finance Terminal — the markets desk"
            loading="lazy"
          />
          <figcaption>
            The terminal: markets view, published snapshot.
          </figcaption>
        </figure>
      </div>

      <div id="getting-started">
        <SectionHead eyebrow="Start here" title="Getting started" />
        <ol className="dp-bullets dp-ol">
          <li>
            Open the demo — no signup, no account, nothing to install for the
            web version.
          </li>
          <li>
            Start in <strong>MARKETS</strong>: pick a symbol from the
            watchlist, read the chart, then the scorecard.
          </li>
          <li>
            Check <strong>CALENDAR</strong> before you form a view — earnings
            and macro prints move more charts than opinions do.
          </li>
          <li>
            Test any rule you believe in <strong>STRATEGY</strong> before you
            trust it, and let <strong>BOTS</strong> run it on paper before it
            matters.
          </li>
        </ol>
      </div>

      <div id="five-views">
        <SectionHead eyebrow="The desk" title="The five views" />
        <div className="dp-block">
          <h3 className="dp-h3">MARKETS</h3>
          <p className="dp-body">
            Watchlist (the terminal keeps its own), chart (candles with SMA
            20/50/200, RSI, MACD computed in your browser), the{" "}
            <strong>11-signal scorecard</strong> (each signal votes bullish,
            bearish, neutral — or NO DATA when its inputs don't exist; two
            analyst-consensus signals stay NO DATA until a keyless consensus
            source exists, and the scorecard says so rather than guessing),
            the <strong>options desk</strong> (nearest expiry, calls/puts,
            IV, Greeks, open interest — ~15-minute delayed), the{" "}
            <strong>Treasury yield curve</strong>,{" "}
            <strong>15 world indices</strong>, and the{" "}
            <strong>news wire</strong> (the shared intelligence wire, plus a
            per-symbol tab).
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">CALENDAR</h3>
          <p className="dp-body">
            Earnings, dividends, splits, and IPOs by date; the macro week and
            the next release, from the Forex Factory spine with official
            actuals.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">STRATEGY</h3>
          <p className="dp-body">
            The backtester. Moving-average crossover rules over up to ten
            years of daily bars. Fills happen at the{" "}
            <strong>open of the bar after the signal</strong> — never on the
            signal bar — and 0.1% combined fee and slippage comes out of
            every side. If a strategy only works with same-bar fills and no
            costs, it doesn't work, and this backtester will be the one to
            tell you.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">BOTS</h3>
          <p className="dp-body">
            The Paper Lab: automated strategies running on paper accounts
            priced from the same delayed feeds as the rest of the terminal.{" "}
            <strong>Live trading is locked.</strong> There is no switch to
            find; the lock is the feature.
          </p>
        </div>
        <div className="dp-block">
          <h3 className="dp-h3">JOURNAL</h3>
          <p className="dp-body">
            Paper trades and notes, reviewable against the scorecard,
            filings, and calendar state at the time — the record that turns
            activity into evidence.
          </p>
        </div>
      </div>

      <div id="paper-trading">
        <SectionHead eyebrow="Simulation" title="Paper trading" />
        <p className="dp-body">
          Paper accounts use simulated money only. No real funds are
          deposited, held, or at risk, and no order from the Paper Lab ever
          reaches an exchange. Paper prices inherit the terminal's delays
          (~15 minutes on equities and options), so paper results are
          evidence about a strategy's logic — not a promise about live
          execution.
        </p>
      </div>

      <div id="backtesting">
        <SectionHead eyebrow="Simulation" title="Backtesting" />
        <p className="dp-body">
          Backtest results are historical simulations over delayed/end-of-day
          data with the fill and cost rules stated above. Past simulated
          performance does not predict future returns, and a backtest cannot
          model slippage shocks, halts, or liquidity gaps. The STRATEGY view
          exists to kill bad ideas cheaply, not to certify good ones.
        </p>
      </div>

      <div id="data-freshness">
        <SectionHead eyebrow="Honesty" title="Data & freshness" />
        <ul className="dp-bullets">
          <li>Equities and indices: exchange-delayed, typically ~15 minutes.</li>
          <li>Options: ~15-minute delayed; open interest is end-of-day.</li>
          <li>Crypto: real-time public exchange feeds.</li>
          <li>Rates: official daily files (Treasury, FRED).</li>
          <li>Filings: minutes after filing (EDGAR).</li>
          <li>Positioning: COT semiweekly (see Sources); short interest twice-monthly.</li>
          <li>
            Any panel can show <strong>STALE · SERVING LAST GOOD</strong> —
            that label means the source missed its deadline and you are
            looking at the last verified payload, with its age. An error
            state names the source that failed. Nothing in the terminal is
            ever silently old.
          </li>
        </ul>
      </div>

      <div id="free-vs-pro">
        <SectionHead eyebrow="Access" title="Free vs Pro" />
        <p className="dp-body">
          Free: the full MARKETS desk, the calendar, and the wire — no
          signup. Pro ($20/mo): the complete scorecard and options desks,
          full filings/positioning history, and the strategy tooling. Prices
          and delays are identical across tiers — Pro buys depth, never
          fresher data, because the data's delay belongs to the source, not
          the paywall.
        </p>
        <h2 className="dp-h2">Quick links</h2>
        <ul className="dp-bullets">
          <li>
            <strong>New here?</strong> Getting started, above.
          </li>
          <li>
            <strong>Want to know where a number came from?</strong>{" "}
            <PageLink go={go} href="/terminal/sources">Sources</PageLink>.
          </li>
          <li>
            <strong>Paper or live?</strong> Paper. Always. See Paper trading,
            above.
          </li>
          <li>
            <strong>Is this financial advice?</strong> No — see{" "}
            <PageLink go={go} href="/terminal/terms">Terms</PageLink>.
          </li>
        </ul>
      </div>
      <Disclaimer />
    </DocShell>
  );
}

export function TermTerms({ go }) {
  return (
    <DocShell go={go} nav={TERM_NAV} active="terms">
      <Eyebrow>Finance Terminal — Terms</Eyebrow>
      <h1 className="dp-h1">Terms of use</h1>
      <p className="dp-meta">Last updated: December 29, 2026</p>
      <p className="dp-body">
        Plain language, headed sections. These terms cover the Finance
        Terminal product, operated by Antarctic Labs.
      </p>

      <h2 className="dp-h2">What the terminal is</h2>
      <p className="dp-body">
        Finance Terminal is an information and analysis tool. It is not a
        brokerage, an exchange, an investment adviser, or a bank. No account
        with Antarctic Labs holds money, securities, or crypto assets, and
        no feature of the terminal places, routes, or executes orders.
      </p>

      <h2 className="dp-h2">Not investment advice</h2>
      <p className="dp-body">
        Everything the terminal displays — quotes, scorecards, backtests,
        positioning, filings summaries, calendar data — is general market
        information, not a recommendation to buy, sell, or hold any security
        or asset, and not personalized investment, legal, or tax advice.
        Decisions you make with this information are yours. Consult a
        licensed professional for advice about your situation.
      </p>

      <h2 className="dp-h2">Data: delayed, sourced, as-is</h2>
      <p className="dp-body">
        Market data comes from the public sources listed on the Sources
        page, with the delays stated there (equities and options typically
        ~15 minutes delayed; open interest end-of-day; reference FX is a
        daily rate). Data is provided as-is, without warranty of accuracy,
        completeness, or timeliness. Sources can be wrong, late, or
        unavailable; the terminal labels stale and unavailable states, but
        labeling is not a guarantee. Do not use this terminal as the sole
        basis for time-sensitive trading decisions.
      </p>

      <h2 className="dp-h2">Paper trading</h2>
      <p className="dp-body">
        The Paper Lab (BOTS view) and the paper portfolio are simulations
        using simulated funds and delayed prices. Paper results do not
        reflect real execution, liquidity, fees charged by any broker, or
        market impact, and are not a promise of live results. Live trading is
        not offered and is locked in the product.
      </p>

      <h2 className="dp-h2">Backtesting</h2>
      <p className="dp-body">
        Backtests are hypothetical historical simulations subject to the
        fill and cost rules stated in the Docs. Hypothetical performance has
        inherent limitations: it is prepared with the benefit of hindsight,
        does not involve financial risk, and cannot account for all market
        factors. It does not represent actual trading and may not be relied
        on as an indication of future results.
      </p>

      <h2 className="dp-h2">Pro subscriptions</h2>
      <p className="dp-body">
        Pro is a monthly subscription billed through Stripe. Antarctic Labs
        never receives or stores your full card number. Cancellation stops
        the next renewal; access continues to the end of the paid period.
        Prices may change with notice on this page and in the product before
        your next renewal.
      </p>

      <h2 className="dp-h2">Acceptable use</h2>
      <p className="dp-body">
        Do not scrape the terminal at rates that degrade it for others,
        misrepresent its delayed data as real-time data to third parties, or
        use it to violate the terms of the upstream public sources it draws
        on (including SEC fair-access rules).
      </p>

      <h2 className="dp-h2">Liability</h2>
      <p className="dp-body">
        To the maximum extent permitted by law, Antarctic Labs' liability
        arising from use of the terminal is limited to the amount you paid
        in the twelve months before the claim. The terminal is provided "as
        is" and "as available."
      </p>

      <h2 className="dp-h2">Changes</h2>
      <p className="dp-body">
        These terms may be updated; the current version always lives at this
        URL, and material changes will be noted in the product before they
        take effect.
      </p>
    </DocShell>
  );
}

export function TermPrivacy({ go }) {
  return (
    <DocShell go={go} nav={TERM_NAV} active="privacy">
      <Eyebrow>Finance Terminal — Privacy</Eyebrow>
      <h1 className="dp-h1">Privacy policy</h1>
      <p className="dp-meta">Last updated: December 29, 2026</p>
      <p className="dp-body">
        The short version: the terminal is local-first, the free tier has no
        accounts, and we do not sell personal data. The long version is
        below, in the same order of importance.
      </p>

      <h2 className="dp-h2">What we collect</h2>
      <ul className="dp-bullets">
        <li>
          <strong>Free tier:</strong> no account, no signup. Your watchlist,
          paper accounts, journal entries, and settings live in the product's
          local store on your device.
        </li>
        <li>
          <strong>Pro tier:</strong> an email address for your subscription
          and receipts. Payment is processed by Stripe; your card details go
          to Stripe and never touch our servers.
        </li>
        <li>
          <strong>Basic operational logs:</strong> the site keeps standard
          server logs (pages and data routes requested, timestamps, error
          states) to keep the service running and honest about its own
          uptime.
        </li>
      </ul>

      <h2 className="dp-h2">What we do not do</h2>
      <ul className="dp-bullets">
        <li>
          We do not sell personal data. We do not rent it, trade it, or share
          it with data brokers.
        </li>
        <li>
          We do not track your trades, paper or otherwise, for anyone else.
          Your journal is yours.
        </li>
        <li>We do not run third-party advertising trackers in the terminal.</li>
      </ul>

      <h2 className="dp-h2">Your data, your device</h2>
      <p className="dp-body">
        Because the terminal's working data (watchlists, paper portfolios,
        journal) is stored locally, uninstalling or clearing the product
        removes it. Subscription records (email, billing status, invoices)
        are retained as long as tax and accounting rules require, and no
        longer.
      </p>

      <h2 className="dp-h2">Upstream sources</h2>
      <p className="dp-body">
        When the terminal fetches public data (SEC EDGAR, CFTC, Treasury,
        exchanges), those requests go to public endpoints for public files.
        EDGAR asks every client to declare a user-agent with a contact; that
        contact string is ours, not yours — your identity is not sent to data
        sources.
      </p>

      <h2 className="dp-h2">Cookies</h2>
      <p className="dp-body">
        The site uses only the cookies it needs to function (session and
        preference state). No advertising cookies.
      </p>

      <h2 className="dp-h2">Changes and contact</h2>
      <p className="dp-body">
        Material changes to this policy will be noted in the product before
        they take effect. Questions about privacy reach us through the
        GitHub repository linked in the sidebar.
      </p>
    </DocShell>
  );
}
