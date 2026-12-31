// ============================================================================
// DOC PAGES — the footer-linked page system (2026-12-29, pass 4;
// MERGED into one set 2026-12-30 on Joshua's order)
// ----------------------------------------------------------------------------
// ONE page set covering both systems — Central Intelligence and the
// Finance Terminal together:
//   /about /sources /docs /terms /privacy
// The old duplicate Terminal set (/terminal/about, /terminal/sources,
// /terminal/docs, /terminal/terms, /terminal/privacy) is deleted;
// those URLs redirect to the merged pages (functions/_middleware.js
// LEGACY_REDIRECTS). The shell: logo + wordmark at top, grouped nav
// with the active page as a filled pill, sub-item anchors for the
// long pages, GitHub at the bottom; on mobile the sidebar collapses
// to a top bar with a slide-over drawer. The site dock and background
// are untouched — this sidebar is the pages' own in-page navigation.
//
// Every page carries the canonical site footer (the homepage footer:
// logo mark, ANTARCTIC LABS, Dashboard / About / Sources / Docs /
// GitHub, the copyright line, divider, Terms / Privacy) — with the
// site-wide omission rule applied: a page never links to itself in
// its own footer, so each page's copy omits its own link.
//
// Copy: written from the verified system record — homepage copy deck
// 2026-12-28, terminal pages deck 2026-12-29, and the 2026-12-30
// moat inventory + site gap assessment (overstatements fixed,
// counts re-dated, BUILDING capabilities framed as building).
// ============================================================================
import { useEffect, useState } from "react";

const GITHUB_URL = "https://github.com/Joshuv-AI/antarctic-labs";
// Pro checkout (buyer-journey F-1, 2026-12-30) — same Stripe payment
// link as the homepage pricing card.
const PRO_PAYMENT_LINK = "https://buy.stripe.com/14A14m9pBfOA2VI7UG4gg00";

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
// The canonical site footer — identical on the homepage and on every
// page it links to. `omit` names the current page ("about", "sources",
// "docs", "terms", "privacy"); that page's own link is left out.
// ---------------------------------------------------------------------------
function FooterLink({ go, href, children }) {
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

export function SiteFooter({ omit = null, go = null }) {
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
        <a href="/#demo">Dashboard</a>
        {omit !== "about" && <FooterLink go={go} href="/about">About</FooterLink>}
        {omit !== "sources" && <FooterLink go={go} href="/sources">Sources</FooterLink>}
        {omit !== "docs" && <FooterLink go={go} href="/docs">Docs</FooterLink>}
        <a href={GITHUB_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
        <FooterLink go={go} href="/contact">Contact</FooterLink>
      </nav>
      <p className="hp-footer-copy">
        © 2026 Antarctic Labs · Built by Joshua Almodovar
      </p>
      <div className="hp-footer-legal">
        {omit !== "terms" && <FooterLink go={go} href="/terms">Terms</FooterLink>}
        {omit !== "privacy" && <FooterLink go={go} href="/privacy">Privacy</FooterLink>}
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// Sidebar configuration — one merged set.
// ---------------------------------------------------------------------------
const NAV = [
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
          ["Feeds & adapters", "#feeds"],
          ["Countries & coverage", "#countries"],
          ["Chokepoints", "#chokepoints"],
          ["Crises & situation", "#situation"],
          ["Media & movement data", "#media"],
          ["Board tools", "#board-tools"],
          ["Market data", "#market-data"],
          ["Options", "#options"],
          ["Rates", "#rates"],
          ["Filings & insiders", "#filings"],
          ["Positioning", "#positioning"],
          ["Calendars & macro", "#calendars"],
          ["News wire", "#news-wire"],
          ["Freshness rules", "#freshness"],
        ],
      },
      {
        label: "Docs",
        href: "/docs",
        page: "docs",
        subs: [
          ["Introduction", "#introduction"],
          ["Getting started", "#getting-started"],
          ["Regions & views", "#regions-views"],
          ["Navigation & routes", "#navigation"],
          ["The five views", "#five-views"],
          ["Strategy workshop", "#strategy"],
          ["Paper trading", "#paper-trading"],
          ["Agent interface", "#agent-interface"],
          ["Delivered alerts", "#delivered-alerts"],
          ["Data & freshness", "#data-freshness"],
          ["Free vs Pro", "#free-vs-pro"],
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

function goTo(go, href) {
  if (!go || !href.startsWith("/") || href.includes("#")) return false;
  go(href);
  return true;
}

// Section jumps from the sidebar (2026-12-30 fix): the sub-items used
// to be plain "#hash" anchors with no handler — on mobile the drawer
// stayed open over the page so a tap only highlighted the item, and
// from any other page the sub-items were not rendered at all. Now the
// sub-lists render under their parent on every page, and a sub click
// closes the drawer, then either scrolls to the section on this page
// or navigates to the section's page and scrolls there once it mounts
// (pendingAnchor, consumed by DocShell's effect below).
let pendingAnchor = null;

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function NavItem({ go, item, active, onNavigate, activeSub, onSubNav }) {
  const isActive = item.page && item.page === active;
  const goToSub = (e, hash) => {
    e.preventDefault();
    const id = hash.slice(1);
    if (isActive) {
      scrollToSection(id);
    } else if (go) {
      pendingAnchor = id;
      go(item.href);
    }
    if (onSubNav) onSubNav(hash);
    onNavigate && onNavigate();
  };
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
      {item.subs && (
        <ul className="dp-subnav">
          {item.subs.map(([label, hash]) => (
            <li key={hash}>
              <a
                className={activeSub === hash ? "dp-sub-link is-active" : "dp-sub-link"}
                aria-current={activeSub === hash ? "true" : undefined}
                href={item.href + hash}
                onClick={(e) => goToSub(e, hash)}
              >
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
// The shared shell — sidebar + page, then the canonical footer with
// the current page's own link omitted.
// ---------------------------------------------------------------------------
function DocShell({ go, active, children }) {
  // Subsection highlighting (2026-12-30, Joshua): the sidebar's active
  // state tracks the exact subsection in view, not just the page. A
  // scrollspy over the current page's sub-sections keeps the highlight
  // on the section the reader is actually looking at; a sub click sets
  // it immediately and the spy keeps it honest as the scroll lands.
  const [activeSub, setActiveSub] = useState(null);
  useEffect(() => {
    const item = NAV.flatMap((g) => g.items).find((i) => i.page === active);
    const hashes = item && item.subs ? item.subs.map(([, h]) => h) : [];
    if (!hashes.length) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      let current = null;
      for (const h of hashes) {
        const el = document.getElementById(h.slice(1));
        if (el && el.getBoundingClientRect().top <= 140) current = h;
      }
      setActiveSub(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [active]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);
  // Land on the section a sidebar sub-item asked for (pendingAnchor,
  // set by NavItem just before navigating here). Retried across a few
  // frames while the page settles; a target that does not exist on
  // this page is dropped, never left pending.
  useEffect(() => {
    if (!pendingAnchor) return undefined;
    const id = pendingAnchor;
    pendingAnchor = null;
    let tries = 0;
    let raf = 0;
    const attempt = () => {
      if (document.getElementById(id)) {
        scrollToSection(id);
        return;
      }
      if (tries++ < 30) raf = requestAnimationFrame(attempt);
    };
    raf = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return (
    <>
      <div className={open ? "dp-shell dp-menu-open" : "dp-shell"}>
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
            {NAV.map((section) => (
              <div className="dp-nav-group" key={section.group}>
                <p className="dp-nav-group-label">{section.group}</p>
                <ul className="dp-nav-list">
                  {section.items.map((item) => (
                    <NavItem
                      key={item.label}
                      go={go}
                      item={item}
                      active={active}
                      activeSub={activeSub}
                      onSubNav={setActiveSub}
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
      <SiteFooter omit={active} go={go} />
    </>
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
// ABOUT — the lab, both systems, the method
// ===========================================================================

const COVERAGE = [
  [
    "Geopolitics and conflict",
    "A posture assessment for 186 countries and an instability score with a published formula, computed from a fused event store — conflict, unrest, force movements, and official statements, each graded with its corroboration shown.",
  ],
  [
    "Regions",
    "The map is organized into 29 curated geopolitical regions, each with a live pulse in the picker and a page of its own — reporting volume, instability, and posture computed from the same fused store. You can draw and name your own region and have it watched the same way; daughter boards are the street-level tier underneath.",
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
    "Live media",
    "10,150 television channels and 39,505 radio stations carried on the same map, following the part of the world you are looking at — the local word from the place itself, beside the data about it. Catalog counts, dated on the Sources page; a listing never promises a stream plays.",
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

const PRINCIPLES = [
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
    "Agent-operated, and open to your agent.",
    "The system is run by its agent: it refreshes sources on demand, queries the fused store, stages evidence in conversation, and mutates watchlists, boards, and configuration — every change logged, every change reversible. The same registry — 140 actions — is published to your own agent over MCP: 67 read-only tools on the free tier, the full set on Pro, every token revocable and every action audit-logged. Chat runs bring-your-own-key: your model, on your machine, and our servers never see your keys.",
  ],
];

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
    "the strategy workshop: 57 indicators, backtest v2 with run history and side-by-side compare, Monte Carlo and walk-forward validation, and multi-format imports — with honest fills: the next bar's open, costs taken out.",
  ],
  [
    "BOTS",
    "the Paper Lab v2: automated strategies running against live-priced paper accounts, with deployments, guardrails, and analytics. Paper only: live trading is locked, by design.",
  ],
  [
    "JOURNAL",
    "the record. Paper trades, notes, and reviews, kept next to the data that produced them — and everything in it exports as CSV or JSON.",
  ],
];

export function CIAbout({ go }) {
  return (
    <DocShell go={go} active="about">
      <BrandHeader tagline="INTELLIGENCE · MARKETS · ONE SYSTEM" ctaHref="/#demo" ctaLabel="Launch the demo" />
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
      {COVERAGE.map(([title, body]) => (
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
        drop a board. Zoom to any detail, anywhere: a world basemap sits
        under every board, and a jump never lands on a blank map.
      </p>

      <SectionHead eyebrow="Method" title="How it works" />
      <p className="dp-body">
        Central Intelligence has no newsroom and no human editors. It leans
        on method.
      </p>
      <ul className="dp-bullets">
        {PRINCIPLES.map(([lead, body]) => (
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
                The live world picture: regions, geopolitics, movement,
                infrastructure, cameras, live media, and cyber on one map,
                with scoring and briefs on top.
              </td>
            </tr>
            <tr>
              <td>Finance Terminal</td>
              <td>
                The markets workstation: full charting, an 11-signal
                scorecard, options with Greeks, the Treasury curve, the
                strategy workshop, Paper Lab v2, and the SEC, CFTC, and
                FINRA desks — reached from the same homepage switch.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="dp-body">It runs wherever you work:</p>
      <ul className="dp-bullets">
        <li>
          <strong>Web</strong> — the demo runs in any modern browser, free,
          with no signup: the same system, read-only, refreshed through the
          day.
        </li>
        <li>
          <strong>Desktop</strong> — a standalone, finished application for
          Windows. Install it, open it, and the system is live — local-first,
          no account required for the free system.
        </li>
        <li>
          <strong>In the field</strong> — daughter boards, the field
          planner, markup, pins, and location debriefs are built for
          someone who is moving, not just someone at a desk.
        </li>
      </ul>

      <SectionHead eyebrow="The markets desk" title="The market, with its paperwork attached" />
      <p className="dp-body">
        The Finance Terminal is not a brokerage. You cannot buy or sell
        anything in it, and it never touches an exchange order book. It is
        an intelligence workspace for the part of trading that happens
        before a decision: reading the tape, checking who is positioned
        where, reading what a company actually filed, and knowing what
        prints next on the calendar. Its smart-money desk composes insider
        Form 4 filings, congressional trades, and 13F holdings into one
        view — and its alerts explain themselves, naming the cluster and
        the filings behind the call instead of reporting a bare price
        cross.
      </p>
      <p className="dp-body">Five views, one desk:</p>
      <ul className="dp-bullets">
        {TERM_VIEWS.map(([name, body]) => (
          <li key={name}>
            <strong>{name}</strong> — {body}
          </li>
        ))}
      </ul>
      <p className="dp-body">
        The two systems are joined, not just adjacent: one watchlist shared
        by both, merged country pages that carry a country's risk and its
        markets together, a market clock covering 21 exchanges, a ⌘K
        command bar that drives both, and layouts you can share. Almost
        everything a retail terminal charges for at the data layer is
        sitting in free, public sources — exchange-published delayed
        quotes, the SEC's own filing system, the Treasury's own yield
        files, the CFTC's own positioning reports. The terminal is wired to
        those primary sources directly, and every panel names its source
        and its delay.
      </p>

      <WindowCard
        filename="system.snapshot"
        status="SNAPSHOT"
        stats={[
          ["44", "Source adapters"],
          ["626", "Live feeds"],
          ["14", "Feed packs"],
        ]}
        footnote="Counts read from the running system's own catalogs, December 30, 2026."
      />
      <StatGrid
        cells={[
          ["44", "Source adapters"],
          ["626", "News & OSINT feeds"],
          ["26,869", "Public cameras"],
          ["66,101", "Infrastructure points"],
          ["29", "Curated regions"],
          ["49,655", "TV & radio stations"],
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
        <li>Delivered region alerts — push and webhook, not just on-screen</li>
        <li>Full agent access — all 140 actions over MCP (free: 67 read-only tools)</li>
        <li>Unlimited daughter boards, plus the inbound-effects layer</li>
        <li>Forecasts, the predictions desk, and scheduled digests</li>
        <li>The full Energy Complex, and priority refresh across sources</li>
        <li>Two desktop keys (Windows)</li>
      </ul>
      <p className="dp-body">
        One Pro subscription covers both products. Pro pays for the feeds
        and the compute; the map stays free because a map everyone can check
        is worth more than a map nobody can.
      </p>
      <p className="dp-body">
        <a href={PRO_PAYMENT_LINK}>Get Pro — $20/month</a>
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
        firm runs on.
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table dp-facts">
          <tbody>
            <tr>
              <th scope="row">Structure</th>
              <td>Private partnership</td>
            </tr>
            <tr>
              <th scope="row">Base</th>
              <td>United States</td>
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
          behind the system, named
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
    </DocShell>
  );
}

// ===========================================================================
// SOURCES — every source, named
// ===========================================================================

const PACKS = [
  ["geopolitics", "121 feeds", "World news, regional desks, and conflict reporting."],
  ["us-news", "83 feeds", "U.S. national and regional news."],
  ["think-tanks", "61 feeds", "Research institutes, policy journals, and strategic analysis."],
  ["africa", "55 feeds", "African national and regional reporting."],
  ["tech", "47 feeds", "Technology and industry coverage."],
  ["middle-east", "41 feeds", "Middle East desks and regional wires."],
  ["europe", "34 feeds", "European national and EU reporting."],
  ["finance", "34 feeds", "Markets and economic coverage."],
  ["military", "29 feeds", "Defense and military reporting."],
  ["crisis", "26 feeds", "Emergency, disaster, and humanitarian reporting."],
  ["energy", "25 feeds", "Energy markets and infrastructure reporting."],
  ["cyber", "23 feeds", "Security research and threat reporting."],
  ["asia", "19 feeds", "Asian regional desks."],
  ["latin-america", "15 feeds", "Latin American reporting."],
  ["aviation", "13 feeds", "Aviation industry and safety reporting."],
];

const ADAPTERS = [
  ["gdelt", "GDELT — global event coding, refreshed every 15 minutes."],
  ["usgs", "USGS — seismic events."],
  ["firms", "NASA FIRMS — satellite fire detections."],
  ["eonet", "NASA EONET — tracked natural events."],
  ["gdacs", "GDACS — disaster alerts and impact estimates."],
  ["reliefweb", "ReliefWeb — humanitarian reporting and situation reports."],
  ["opensky", "OpenSky — aircraft state vectors."],
  ["adsb_lol", "adsb.lol — community ADS-B aircraft data."],
  ["military_adsb", "Military aircraft tracking."],
  ["ais_baltic", "Baltic AIS — vessel positions."],
  ["celestrak", "CelesTrak — satellite orbital elements."],
  ["nasa_iss", "ISS position."],
  ["opensky_oceanic", "Oceanic and remote-region aircraft tracks."],
  ["opensky_intl", "International aircraft tracks."],
  ["opensky_states", "U.S. regional aircraft tracks."],
  ["celestrak_debris", "Tracked orbital debris."],
  ["celestrak_stations", "Space station elements."],
  ["celestrak_starlink", "Starlink constellation elements."],
  ["celestrak_weather", "Weather satellite elements."],
  ["celestrak_science", "Science satellite elements."],
  ["celestrak_gps", "GPS constellation elements."],
  ["celestrak_glo", "GLONASS constellation elements."],
  ["celestrak_galileo", "Galileo constellation elements."],
  ["celestrak_beidou", "BeiDou constellation elements."],
  ["celestrak_iridium", "Iridium constellation elements."],
  ["celestrak_geo", "Geostationary belt elements."],
  ["notam", "FAA NOTAMs — notices to air missions."],
  ["faa_delays", "FAA airport delay status."],
  ["aviationstack", "Commercial flight schedules and status."],
  ["tawd", "Airline operations data."],
  ["openmeteo", "Open-Meteo — weather observations and forecasts."],
  ["nws_alerts", "National Weather Service — severe weather alerts."],
  ["noaa_swpc", "NOAA Space Weather Prediction Center."],
  ["volcano", "Volcano activity reporting."],
  ["ioda", "IODA — internet outage detection."],
  ["bgpstream", "BGPStream — routing security events."],
  ["cisa_kev", "CISA Known Exploited Vulnerabilities catalog."],
  ["rss_generic", "Feed reader for packs without a dedicated adapter."],
  ["scrape_generic", "Structured page reader for sources without feeds."],
  ["bsky", "Bluesky public posts."],
  ["gdelt_geo", "GDELT geographic actor and place coding."],
  ["gdelt_gkg", "GDELT Global Knowledge Graph themes."],
  ["cyber_rss", "Cyber and security feed bundle."],
  ["custom_html", "Custom structured sources."],
];

const CHOKEPOINTS = [
  ["Taiwan Strait", "Between the East and South China Seas, off Fujian and Taiwan.", "Naval and air movement through the strait, blockade and quarantine signals, coast-guard activity, and the trade share that depends on the crossing."],
  ["Strait of Malacca", "Between Malaysia and Indonesia.", "Tanker and container throughput, piracy and boarding reports, port congestion at Singapore, and any disruption to the Asia–Europe main line."],
  ["Strait of Hormuz", "Between Iran and Oman, at the mouth of the Persian Gulf.", "Energy flows out of the Gulf, naval deployments, tanker seizures and harassment, and insurance and freight-rate movement."],
  ["Bab el-Mandeb", "Between Yemen and Djibouti, at the Red Sea's southern gate.", "Attacks on shipping, naval escort operations, rerouting around the Cape of Good Hope, and Suez-bound traffic levels."],
  ["Suez Canal", "Egypt, between the Red Sea and the Mediterranean.", "Transit counts, groundings and blockages, convoy scheduling, and the knock-on congestion at both anchorages."],
  ["Panama Canal", "Panama, between the Atlantic and the Pacific.", "Draft and transit restrictions driven by Gatun Lake water levels, slot auctions, and queue lengths on both sides."],
  ["Bosphorus", "Istanbul, between the Black Sea and the Sea of Marmara.", "Black Sea grain and energy traffic, Montreux Convention movements, and naval transits."],
  ["Danish Straits", "Between Denmark, Sweden, and Germany.", "Baltic entry and exit traffic, Russian Baltic Fleet movement, and shadow-fleet tanker transits."],
  ["Strait of Gibraltar", "Between Spain and Morocco, at the Mediterranean's western gate.", "Naval transits, migration pressure, and traffic density at the Mediterranean's only Atlantic entrance."],
  ["Luzon Strait", "Between Taiwan and the Philippines.", "Submarine and naval movement between the South China Sea and the Philippine Sea, and air activity over the Bashi Channel."],
  ["Mozambique Channel", "Between Mozambique and Madagascar.", "Rerouted Suez traffic, piracy risk, and naval presence off East Africa."],
  ["Oresund", "Between Denmark and Sweden.", "Baltic approaches traffic, bridge and tunnel status, and naval movement into the central Baltic."],
  ["Kerch Strait", "Between Russia and Crimea, at the Sea of Azov's entrance.", "Bridge status, Azov port traffic, and military movement between the Black Sea and the Sea of Azov."],
];

const BOARD_TOOLS = [
  ["Air Quality", "What the air is actually like where the board sits."],
  ["Road Weather", "Road-surface conditions that decide whether a route is passable."],
  ["Bridge Clearance", "Vertical clearance on the roads a tall load would take."],
  ["Flood Depth", "Modeled water depth at the board's center."],
  ["Live Departures", "The next departures from the stops inside the board."],
  ["Fuel Prices", "Current fuel prices at stations inside the board."],
  ["EV Chargers", "Charging points inside the board, with availability where published."],
  ["River Gauges", "Streamflow and gauge height on the board's waterways."],
  ["Power Outages", "Active outages and affected customers inside the board."],
  ["Hospitals", "Care facilities inside the board, with status where published."],
  ["Shelters", "Open shelters and reception points inside the board."],
  ["Road Incidents", "Crashes, closures, and hazards reported on the board's roads."],
  ["Traffic Speeds", "Measured speeds on the board's road segments — the transit layer's evidence, exposed per board."],
];

const TERM_MARKET = [
  ["Nasdaq delayed quotes", "Primary quotes and the full price ladder. The feed Nasdaq itself publishes free: real-time prices delayed 15 minutes, labeled on every panel.", "15-MINUTE DELAYED"],
  ["Cboe One delayed feed", "Consolidated U.S. equity quotes from Cboe's free delayed channel — the cross-check behind the Nasdaq feed, and the options chain behind the desk.", "15-MINUTE DELAYED"],
  ["NYSE delayed quotes", "New York Stock Exchange delayed tape for NYSE-listed names, direct from the exchange.", "15-MINUTE DELAYED"],
  ["Stooq bulk files", "Daily bulk price files: the index history behind world indices, and the long backtest history.", "DAILY · BULK"],
  ["Yahoo Finance chart API", "Intraday and historical chart series, and the options chains where Cboe coverage ends.", "INTRADAY"],
  ["U.S. Treasury direct files", "The daily par yield curve, published by the Treasury itself — the curve is drawn from the source file, not a reseller's copy.", "DAILY · PRIMARY"],
  ["Federal Reserve (FRED)", "800,000+ economic series: rates, money, credit, prices, and the labor market, straight from the St. Louis Fed's database.", "AS RELEASED"],
  ["CoinGecko", "Crypto spot prices and market data across the majors, polled on the terminal's refresh cadence.", "POLLED"],
  ["Alternative.me index", "The Crypto Fear & Greed Index, published daily — a sentiment gauge, labeled as one.", "DAILY"],
];

const TERM_FILINGS = [
  ["SEC EDGAR full text", "Every filing since 2001, full-text searchable: 10-Ks, 10-Qs, 8-Ks, proxies, and registration statements, read from the SEC's own system.", "FULL TEXT"],
  ["Form 4 insider transactions", "Officer, director, and 10%-owner buys and sells, parsed from EDGAR into the insider desk within the day they file.", "AS FILED"],
  ["Form 13F holdings", "Quarterly institutional holdings: what the large managers actually held at quarter end, with the reporting lag stated on the panel.", "QUARTERLY"],
  ["Form 13D / 13G stakes", "Activist and passive stakes over 5%: who is accumulating, and whether they say they intend to stay passive.", "AS FILED"],
  ["Capitol trades", "Congressional transaction reports, via CapitolStockWatch (CC BY 4.0) — members' disclosed trades with the disclosure lag shown.", "AS DISCLOSED"],
  ["FINRA short volume", "Daily short-sale volume by symbol, from the regulator's own files — the positioning input behind the scorecard's short-interest read.", "DAILY"],
  ["CFTC Commitments of Traders", "Futures positioning by trader class — commercial, non-commercial, and non-reportable — published semiweekly on the current cadence.", "SEMIWEEKLY"],
];

export function CISources({ go }) {
  return (
    <DocShell go={go} active="sources">
      <BrandHeader tagline="SOURCES & METHOD" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <Eyebrow>Reference · Sources</Eyebrow>
      <h1 className="dp-h1">Every source behind the system, named.</h1>
      <p className="dp-lede">
        Central Intelligence runs on 44 adapters drawing on dozens of
        attributed sources. The feeds arrive as 14 curated packs totaling
        1,333 catalogued feeds, of which 626 are live; the rest of the system
        draws on standing data services, bulk catalogs, and measured ground
        feeds. The Finance Terminal calls 21 data routes across nine market
        source groups. This page inventories the feed packs and principal
        adapters behind the map, the catalog classes behind its layers, and
        every route the terminal calls — so you can see exactly what the
        picture is made of, and judge for yourself how much to trust any
        part of it.
      </p>
      <p className="dp-meta">
        Inventory snapshot · December 30, 2026 · feed and adapter counts
        from the December 28, 2026 census · layer catalog counts
        re-verified December 29–30, 2026 · route inventory as wired
      </p>

      <WindowCard
        filename="feed_graph.json"
        status="44 ADAPTERS"
        labels={["GDELT", "ADS-B", "AIS", "CelesTrak", "FIRMS"]}
        stats={[
          ["44", "Adapters"],
          ["626", "Live feeds"],
          ["1,333", "Feeds catalogued"],
        ]}
        footnote="The count follows the catalog: a feed is listed when the system actually pulls it, and removed when it stops."
      />
      <StatGrid
        cells={[
          ["44", "Source adapters"],
          ["626", "Live feeds"],
          ["26,869", "Public cameras"],
          ["66,101", "Infrastructure points"],
          ["21", "Terminal data routes"],
          ["49,655", "TV & radio stations"],
        ]}
      />

      <SectionHead eyebrow="Feed packs & adapters" id="feeds" title="The feeds, and the code that reads them" />
      <p className="dp-body">
        Feeds arrive in 14 packs — regional and topical bundles, so coverage
        can be weighed pack by pack rather than feed by feed:
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Pack</th>
              <th>Feeds</th>
              <th>What it carries</th>
            </tr>
          </thead>
          <tbody>
            {PACKS.map(([name, count, what]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{count}</td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="dp-body">
        Each pack total is the catalogued count for that pack; the live
        total across packs is 626 of 1,333 catalogued. Catalogued is not
        live: a feed enters the catalog when it is wired, and counts as
        live when it is currently pulling. The difference between the two
        numbers is dormancy and dead sources, printed rather than hidden.
      </p>
      <p className="dp-body">
        The 44 adapters are the standing integrations — the code that reads
        data services, event systems, and bulk catalogs on their own
        schedules:
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Adapter</th>
              <th>What it reads</th>
            </tr>
          </thead>
          <tbody>
            {ADAPTERS.map(([name, what]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dp-block">
        <h3 className="dp-h3">The count follows the catalog.</h3>
        <p className="dp-body">
          Every figure on this page — feeds, adapters, cameras,
          infrastructure points — is read from the same catalogs the system
          itself runs on. When a source dies, it leaves the live count the
          moment it stops pulling; when a layer is rebuilt, its count
          changes here. If a number on this page and a number on the
          dashboard ever disagree, the dashboard is the one that is stale.
        </p>
      </div>

      <SectionHead eyebrow="Countries & coverage" id="countries" title="186 countries, scored in the open" />
      <p className="dp-body">
        The system computes an instability score for 186 countries. The
        formula is published here in full — the same formula the system
        runs, with nothing held back:
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <tbody>
            <tr>
              <th scope="row">Kinetic</th>
              <td>30%</td>
              <td>Strikes, explosions, and battles in the fused event store.</td>
            </tr>
            <tr>
              <th scope="row">Civil</th>
              <td>25%</td>
              <td>Protests, riots, and unrest.</td>
            </tr>
            <tr>
              <th scope="row">Political</th>
              <td>20%</td>
              <td>Coups, crackdowns, and institutional shocks.</td>
            </tr>
            <tr>
              <th scope="row">Info</th>
              <td>15%</td>
              <td>Information operations and narrative pressure.</td>
            </tr>
            <tr>
              <th scope="row">Military</th>
              <td>10%</td>
              <td>Force movement and posture changes.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="dp-body">
        Bands: 0–24 Stable, 25–49 Watch, 50–74 Elevated, 75–100 Critical.
        Kinetic events are confidence-weighted; a 14-day half-life decays
        older events out of the score. The score is an assessment aid, not a
        prediction — the inputs, weights, and bands are published so you can
        disagree with it precisely.
      </p>
      <p className="dp-body">
        Above the country layer sit the 29 curated regions. A region's pulse
        — reporting volume, instability, posture — is computed from the same
        fused store, rolled up over the region's own boundary rather than
        averaged from country scores, so a region reads as itself. Custom
        regions drawn by a user are computed the same way, over the drawn
        boundary.
      </p>

      <SectionHead eyebrow="Chokepoints" id="chokepoints" title="13 chokepoints under continuous scoring" />
      <p className="dp-body">
        Thirteen maritime chokepoints are scored continuously — the narrow
        water the world's trade and navies have to pass through:
      </p>
      {CHOKEPOINTS.map(([name, where, watches]) => (
        <div className="dp-block" key={name}>
          <h3 className="dp-h3">{name}</h3>
          <p className="dp-body">
            <strong>{where}</strong> {watches}
          </p>
        </div>
      ))}

      <SectionHead eyebrow="Crises & situation" id="situation" title="The situation layers" />
      <p className="dp-body">
        The situation layers draw on ReliefWeb situation reporting, the UN
        refugee agency's data, and Interpol's public notices. They carry
        43,000 displaced-persons camps and settlements tracked in the camp
        layer — 102 of them rendered as named camps with source-attributed
        populations — and a historical layer reaching back to 1999: 93,440
        entities, including 13,921 universities, 14,807 ports, 5,287
        airports, 25,000 military bases, and 14,734 landmarks. The
        public-notice layer carries 770 wanted-person records, 51 of them
        with a known country; the rest are carried without a location
        rather than placed somewhere they were never reported.
      </p>

      <SectionHead eyebrow="Media, movement & exposure" id="media" title="Media, movement, and the exposure layer" />
      <div className="dp-block">
        <h3 className="dp-h3">Television and radio catalogs</h3>
        <p className="dp-body">
          The media layer carries 10,150 television channels and 39,505
          radio stations, catalogued in the December 28, 2026 build census
          and carried on the map by the viewport they belong to. A catalog
          entry is a listing, not a promise: whether a given stream plays
          depends on its source, and playability is labeled on the panel
          rather than implied by the listing.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">Measured-flow traffic</h3>
        <p className="dp-body">
          Road speeds come from measurement, not modeling, wherever a
          public measured feed exists: the Netherlands' national traffic
          feed contributes 12,399 measured-flow segments, live. Other
          national measured feeds are wired where they are public. Where
          no measured feed exists, the board says so — routes fall back to
          free-flow estimates and are labeled as estimates.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">Transit feeds</h3>
        <p className="dp-body">
          Transit runs on GTFS static schedules with GTFS-RT real-time
          overlays where agencies publish them. Live departures are
          labeled LIVE only where a real-time feed is proven — LYNX, in
          Orlando, is real-time-proven — and SCHED where the times come
          from the published schedule, SunRail among them. The labels ride
          on the panel; a scheduled time is never dressed as a live one.
          Transit here is information only: the system plans and informs,
          and never sells or books a ticket.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">The exposure layer</h3>
        <p className="dp-body">
          Route safety scoring draws on an OpenStreetMap-derived extract of
          camera positions and sightlines, carried as its own layer with
          its own counts, dated on the panel that uses it. It scores what
          is known and mapped; the route panel states what a score could
          not account for.
        </p>
      </div>

      <SectionHead eyebrow="Board tools" id="board-tools" title="Board tools that answer one question each" />
      <p className="dp-body">
        A daughter board carries thirteen tools, each answering one
        practical question about the ground inside it:
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Tool</th>
              <th>What it answers</th>
            </tr>
          </thead>
          <tbody>
            {BOARD_TOOLS.map(([name, what]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionHead eyebrow="The terminal's sources" title="Market data, from the source" />
      <p className="dp-body" id="market-data">
        Every route the terminal calls, grouped by what it feeds. Exchange
        quotes are delayed 15 minutes on the free public feeds — that delay
        is a property of the source, printed on the panel, not a limitation
        we route around.
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>What it feeds</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {TERM_MARKET.map(([name, what, state]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{what}</td>
                <td>{state}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dp-block" id="options">
        <h3 className="dp-h3">Options</h3>
        <p className="dp-body">
          Option chains come from the Cboe One delayed feed, with Yahoo
          Finance chains where Cboe coverage ends. Quotes run roughly 15
          minutes behind the market. Greeks and implied volatility are
          computed locally from the chain and the risk-free rate — the model
          is ours, the inputs are the exchange's.
        </p>
      </div>
      <div className="dp-block" id="rates">
        <h3 className="dp-h3">Rates</h3>
        <p className="dp-body">
          The yield curve is the Treasury's own daily par yield file, read
          directly. The macro layer is FRED: 800,000+ series from the
          Federal Reserve's database, each carrying its release date, so a
          number is never shown fresher than its source published it.
        </p>
      </div>

      <SectionHead eyebrow="Filings & insiders" id="filings" title="The paperwork, from the filer" />
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>What it feeds</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {TERM_FILINGS.map(([name, what, state]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{what}</td>
                <td>{state}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dp-block" id="positioning">
        <h3 className="dp-h3">Positioning</h3>
        <p className="dp-body">
          Positioning is the CFTC's Commitments of Traders, semiweekly on
          the current cadence, and FINRA's daily short volume. Both are
          regulatory publications with known lags; the panels show the
          as-of date, and the scorecard treats a stale positioning read as
          no read at all.
        </p>
      </div>
      <div className="dp-block" id="calendars">
        <h3 className="dp-h3">Calendars & macro</h3>
        <p className="dp-body">
          Earnings, dividend, split, and IPO calendars come from Nasdaq's
          published calendars. The macro week — central-bank decisions, CPI,
          payrolls, and the rest — is the Forex Factory calendar, the desk
          reference the trading week is actually planned around, carried
          with its impact grades. The 21-exchange market clock is computed
          from published exchange calendars and holiday schedules:
          open/closed state is derived from the calendar, never polled from
          a quote feed, so the clock cannot call a market open on a holiday
          because a stale quote moved.
        </p>
      </div>
      <div className="dp-block" id="news-wire">
        <h3 className="dp-h3">The news wire</h3>
        <p className="dp-body">
          The terminal's wire is the same fused news system that feeds
          Central Intelligence — 626 live feeds across 14 packs — filtered
          to the names and themes on the watchlist. One wire, two desks: a
          headline that moves a position and a headline that moves a region
          arrive through the same pipe, with the source named on both.
        </p>
      </div>

      <SectionHead eyebrow="Freshness" id="freshness" title="Freshness rules" />
      <p className="dp-body">The rules both systems hold themselves to:</p>
      <ul className="dp-bullets">
        <li>
          <strong>Freshness over fullness.</strong> Panels carry inline
          as-of stamps; a stale panel is labeled stale, never filled in
          with a plausible value.
        </li>
        <li>
          <strong>Delays are printed, not hidden.</strong> Exchange data is
          15 minutes delayed on the public feeds; filings carry their
          filing dates; positioning carries its reporting lag.
        </li>
        <li>
          <strong>An unavailable state is a state.</strong> A down lane is
          named down on the panel. The system would rather show a gap than
          a guess.
        </li>
      </ul>
      <p className="dp-body">
        <a href="/#demo">Open the live demo</a> — or read{" "}
        <PageLink go={go} href="/docs">the Docs</PageLink> for how the two
        systems are organized.
      </p>
    </DocShell>
  );
}

// ===========================================================================
// DOCS — the system, documented
// ===========================================================================

const DOC_VIEWS = [
  [
    "MARKETS",
    "The home desk. Watchlist down the side, chart in the middle, and the desk panels around it: the 11-signal scorecard, the options desk, the Treasury yield curve, world indices, the smart-money feed, and the news wire. Everything a trading day opens with, on one screen, each panel stamped with its source and its delay.",
  ],
  [
    "CALENDAR",
    "What happens next. Earnings dates with the estimates that matter, dividend and split calendars, the IPO pipeline, and the macro week — releases, central-bank decisions, and auctions — laid out ahead of time, so the week is planned before it starts printing.",
  ],
  [
    "JOURNAL",
    "The record. Paper trades with their fills and P&L, notes attached to the days and names they belong to, and reviews written while the reasoning is still fresh. The journal is where the terminal stops being a screen and becomes a track record — and it exports, CSV or JSON, whenever you want it somewhere else.",
  ],
];

export function CIDocs({ go }) {
  return (
    <DocShell go={go} active="docs">
      <BrandHeader tagline="DOCUMENTATION" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <Eyebrow>Reference · Docs</Eyebrow>
      <h1 className="dp-h1" id="introduction">The system, documented.</h1>
      <p className="dp-lede">
        Central Intelligence is a live map of the world — regions,
        conflicts, military activity, aircraft, vessels, satellites,
        cameras, fires, outages, cables, and infrastructure, drawn from 626
        live feeds and dozens of attributed sources. The Finance Terminal
        is the markets desk beside it: quotes, filings, positioning, and a
        strategy workshop, built on public data. One account, one switch on
        the homepage, two views of the same world. Start with the map;
        everything else hangs off it.
      </p>
      <figure className="dp-figure">
        <img
          src="/home-ci-preview.jpg"
          alt="Screenshot of the Central Intelligence dashboard"
          loading="lazy"
        />
        <figcaption>
          The Central Intelligence dashboard, from the public demo. The demo
          is the real interface running read-only on the public feed,
          refreshed through the day — live, but not operable.
        </figcaption>
      </figure>
      <p className="dp-body">What you can do with it:</p>
      <ul className="dp-bullets">
        <li>
          <strong>See a region whole.</strong> Open one of 29 curated
          regions for its live pulse and its own page, or work the globe:
          layer conflicts, forces, movement, infrastructure, and hazards
          until the picture explains itself.
        </li>
        <li>
          <strong>Drop a board anywhere.</strong> A daughter board builds a
          complete local picture around any point on Earth at a 100 km
          radius — roads, gauges, outages, fuel, medical, shelter, and the
          feeds that cover the ground.
        </li>
        <li>
          <strong>Plan the drive.</strong> Worldwide place search,
          multi-stop routes with alternates and turn-by-turn maneuvers,
          measured traffic where it exists, and a route option that scores
          the hazards on each alternative and tells you what it could not
          account for.
        </li>
        <li>
          <strong>Trust the alerts.</strong> An alert clears a fixed gate
          before it fires — fused stories scoring 70 or above, deduplicated
          by story — and carries the evidence it fired on. Pro delivers
          them off-screen; free keeps them on the board.
        </li>
        <li>
          <strong>Check the record.</strong> Forecasts are graded in the
          open: 2,354 outcomes scored, with the basis and the falsifier
          published beside each call before it resolves.
        </li>
        <li>
          <strong>Work the markets desk.</strong> Chart any name with 57
          workshop indicators behind it, read the filings and the
          positioning, run a backtest with honest fills, and paper-trade
          the result — without a brokerage account anywhere in the loop.
        </li>
        <li>
          <strong>Bring your own agent.</strong> The whole system answers
          to 140 programmatic actions over MCP — 67 read-only tools free,
          the full set on Pro — with your own model's key, which never
          leaves your machine.
        </li>
      </ul>

      <SectionHead eyebrow="Getting started" id="getting-started" title="Running in under a minute" />
      <p className="dp-body">
        The demo is the fastest way in: it runs in the browser, no signup,
        and opens on the live world picture. The desktop app is the full
        system:
      </p>
      <ol className="dp-steps">
        <li>
          <strong>Install the desktop app.</strong> One installer for
          Windows. No runtime to set up, no services to configure.
        </li>
        <li>
          <strong>Open it.</strong> The globe comes up live on the free
          system — no account, no key, nothing to paste in. The full map,
          the boards, and every layer except the gated decision layer are
          already there.
        </li>
        <li>
          <strong>Pick a region, or drop a board.</strong> Start from the
          region picker, or click anywhere on Earth to build a local board
          around it.
        </li>
        <li>
          <strong>Add Pro when you want the operator.</strong> Pro turns on
          agent operation, delivered alerts, the full agent interface,
          unlimited boards, forecasts, and the Energy Complex — on the same
          install.
        </li>
      </ol>
      <p className="dp-body">On the markets desk, the first minute is shorter:</p>
      <ol className="dp-steps">
        <li>
          <strong>Open the terminal.</strong> Flip the homepage switch to
          Terminal, or launch the desktop app. No account, no API key, no
          configuration — the desk comes up on public data.
        </li>
        <li>
          <strong>Build a watchlist.</strong> Add the names you follow.
          Quotes, scorecards, filings, and the wire all key off the list —
          and the same list is shared with Central Intelligence.
        </li>
        <li>
          <strong>Read a name.</strong> Open any symbol: chart, 11-signal
          scorecard, options chain, insider activity, and the calendar
          ahead of it, on one screen.
        </li>
        <li>
          <strong>Test before you trust.</strong> Take the idea to the
          workshop, backtest it with costs in, then run it in the Paper Lab
          before it ever matters.
        </li>
      </ol>

      <SectionHead eyebrow="Regions & views" id="regions-views" title="Regions, boards, and the two views" />
      <p className="dp-body">
        Regions are the primary way in. The region picker carries 29
        curated geopolitical regions, each with a live pulse — reporting
        volume, instability, posture — and each opens a region page of its
        own. The viewport intel feed follows the map: what matters in the
        part of the world on screen leads, and critical items pin above the
        fold wherever you are looking. Draw your own boundary and the
        system watches it the same way, as a custom region.
      </p>
      <p className="dp-body">
        Under the regions, the map itself has two views of the same world.
        The globe is the strategic picture: posture, movement, and
        infrastructure at world scale. Boards are the ground truth: pick
        any point and the system builds a dense local board around it —
        street-level layers, local feeds, and the thirteen board tools.
        One toggle flips between them; the data underneath does not change.
        Daughter boards are the named, saved tier of the same idea: a board
        you keep, at 100 km, watched continuously.
      </p>
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Surface</th>
              <th>What it is</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Browser demo</td>
              <td>
                The real interface, read-only, running on the public feed
                and refreshed through the day — live, but not operable: you
                can look at everything and change nothing.
              </td>
            </tr>
            <tr>
              <td>Desktop app</td>
              <td>The full system, operable — boards, agent, alerts, and configuration (Windows).</td>
            </tr>
            <tr>
              <td>Agent interface</td>
              <td>
                The same system over MCP: 140 actions your own agent can
                call, tier-gated and audit-logged.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <SectionHead eyebrow="Navigation & routes" id="navigation" title="Getting there, honestly labeled" />
      <p className="dp-body">
        Navigation is built into the map, not bolted on: worldwide place
        search across 34,319 imported cities and the full gazetteer behind
        them, multi-stop routes with alternates, and turn-by-turn
        maneuvers. Starting a route does not take the map over — the route
        becomes a persistent state, the tiles stay usable, and one tap
        returns you to it. Flat board for street-level navigation, globe
        for the global picture.
      </p>
      <p className="dp-body">
        Route options are labeled by what they actually optimize. The SAFE
        route is live: it scores each alternative against the hazard data
        the system already carries — incidents, outages, closures, severe
        weather — and when a safer option is materially better it is
        badged, with the reasoning visible on the panel. A fourth option,
        SAFEST, is in build: its first slice scores known cameras on each
        alternative. Until it ships, the board offers the honest options
        and says what each one could not account for — a safety claim is
        never printed stronger than the data under it.
      </p>
      <p className="dp-body">
        Transit departures ride on the same panels with their provenance
        printed: LIVE where a real-time feed is proven for that agency,
        SCHED where the times are the published schedule. The distinction
        is on the Sources page, agency by agency, and it is never blurred
        on the board.
      </p>

      <SectionHead eyebrow="The five views" id="five-views" title="Five views, one desk" />
      {DOC_VIEWS.slice(0, 2).map(([name, body]) => (
        <div className="dp-block" key={name}>
          <h3 className="dp-h3">{name}</h3>
          <p className="dp-body">{body}</p>
        </div>
      ))}
      <div className="dp-block" id="strategy">
        <h3 className="dp-h3">STRATEGY — the workshop</h3>
        <p className="dp-body">
          Where ideas are built and stress-tested. The workshop carries 57
          indicators — trend, momentum, volatility, volume, and the
          composites — composable into strategies without code. Backtest v2
          runs them with honest fills: signals execute at the next bar's
          open, never the close that produced them, and commissions and
          slippage come out of every result. Run history keeps every
          backtest you have run, comparable side by side, with a Condense
          step that distills a run set into what actually held up. Monte
          Carlo reshuffles the trade sequence to show the drawdown
          distribution, not just the path that happened; walk-forward
          validation holds out the recent past so a curve-fit cannot grade
          its own homework. Strategies import from CSV, JSON, and common
          platform formats — and export the same way. Nothing here is
          locked in.
        </p>
      </div>
      <div className="dp-block" id="paper-trading">
        <h3 className="dp-h3">BOTS — the Paper Lab</h3>
        <p className="dp-body">
          Paper Lab v2 is where strategies run forward. Deploy a strategy
          against a paper account priced on the live delayed feed, with
          per-deployment guardrails — position limits, loss limits,
          kill switches — and analytics that compare the live paper run
          against its own backtest. Paper fills use the same delayed quotes
          as the desk, with slippage applied, so a paper result means what
          it says. Live trading is locked: the lab exists to find out
          whether an idea works before money is involved, and it stops
          there on purpose.
        </p>
      </div>
      {DOC_VIEWS.slice(2).map(([name, body]) => (
        <div className="dp-block" key={name}>
          <h3 className="dp-h3">{name}</h3>
          <p className="dp-body">{body}</p>
        </div>
      ))}
      <div className="dp-block">
        <h3 className="dp-h3">Backtesting, honestly</h3>
        <p className="dp-body">
          A backtest is a story a strategy tells about a past it has already
          seen. The workshop's job is to keep the story honest: fills at the
          next open, costs deducted, survivorship stated where the data has
          it, and the walk-forward and Monte Carlo views one click from
          every result. A backtest that cannot survive those checks is
          labeled by them, not hidden by them.
        </p>
      </div>

      <SectionHead eyebrow="Agent interface" id="agent-interface" title="Your agent can run it too" />
      <p className="dp-body">
        The system publishes its action registry — 140 actions across the
        intelligence and terminal sides — as an MCP server
        any compatible agent can connect to. The free tier exposes 67
        read-only tools: queries, reads, and lookups across both products.
        Pro unlocks the full registry, including the actions that change
        state — watchlists, boards, alerts, layouts — each one
        audit-logged, and destructive actions gated behind a preview and a
        confirmation.
      </p>
      <p className="dp-body">
        Tokens are yours to manage: issue one per agent, scope it to a
        tier, and revoke any token at any time, effective immediately.
        Chat runs bring-your-own-key — you supply your own model provider
        key, it is used from your machine, and it never transits or rests
        on our servers. The agent interface is the same registry the
        system's own agent operates through; there is no private tier
        behind the public one.
      </p>

      <SectionHead eyebrow="Delivered alerts" id="delivered-alerts" title="Alerts that leave the screen" />
      <p className="dp-body">
        Every alert clears the same gate first: fused stories scoring 70 or
        above, deduplicated by story, with the evidence linked. On the free
        tier, alerts are visible on the dashboard and on region pages —
        nothing is hidden, it just stays on the board. Pro delivers them:
        push and webhook delivery for region alerts and watchlist events,
        so a critical development reaches you in the field instead of
        waiting for you to open the map. The gate does not change with the
        tier; only the delivery does.
      </p>

      <SectionHead eyebrow="Data & freshness" id="data-freshness" title="How fresh is fresh" />
      <p className="dp-body">
        Every panel carries its sources and an inline timestamp. The
        freshness rules, both systems:
      </p>
      <ul className="dp-bullets">
        <li>Live lanes refresh on their sources' own cadences — GDELT every 15 minutes, aircraft and vessels continuously, satellite elements as published.</li>
        <li>Exchange quotes run 15 minutes delayed on the public feeds, labeled on every panel; options chains run roughly 15 minutes behind the market.</li>
        <li>Filings are as-filed from EDGAR; positioning carries its reporting lag — COT is semiweekly, 13F is quarterly.</li>
        <li>Catalog counts (cameras, stations, infrastructure) are dated where they appear; a count is a census, not a live promise.</li>
        <li>A lane that is down is named down on its panel. Stale is labeled stale. The system shows gaps rather than filling them.</li>
      </ul>

      <SectionHead eyebrow="Free vs Pro" id="free-vs-pro" title="What the tiers actually change" />
      <div className="dp-table-wrap">
        <table className="dp-table">
          <thead>
            <tr>
              <th>Tier</th>
              <th>What you get</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Free</td>
              <td>
                The full globe and boards, 29 regions, alerts visible
                on-screen, the terminal's five views with delayed data,
                67 read-only agent tools, and CSV/JSON exports. No signup
                for the demo; no trial clock.
              </td>
            </tr>
            <tr>
              <td>Pro — $20/mo</td>
              <td>
                Agent operation in conversation, delivered region alerts
                (push and webhook), the full 140-action agent interface,
                unlimited daughter boards, forecasts and scheduled digests,
                the full Energy Complex, priority refresh, and two desktop
                keys (Windows). One subscription covers both products.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <SectionHead eyebrow="Quick links" title="Go deeper" />
      <ul className="dp-bullets">
        <li>
          <a href="/#demo">Dashboard</a> — the live demo
        </li>
        <li>
          <PageLink go={go} href="/sources">Sources</PageLink> — every source
          behind both systems, named
        </li>
        <li>
          <PageLink go={go} href="/about">About</PageLink> — the lab, the
          method, and who builds it
        </li>
      </ul>

      <SectionHead eyebrow="Common questions" title="Asked often" />
      <div className="dp-block">
        <h3 className="dp-h3">Is the activity feed live?</h3>
        <p className="dp-body">
          Yes. The feed is the fused output of the same ingestion the
          desktop app runs — the same stories, the same scores. The browser
          demo runs it read-only on the public feed, refreshed through the
          day; the desktop app runs it operably, and faster.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">Where does the activity feed's data come from?</h3>
        <p className="dp-body">
          From the 44 adapters and 14 feed packs itemized on the Sources
          page — GDELT, OpenSky and ADS-B for movement, USGS and NASA FIRMS
          for hazards, ReliefWeb for humanitarian reporting, and the rest,
          each named with what it reads.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">Can the terminal place trades?</h3>
        <p className="dp-body">
          No. There is no brokerage connection and no order path. Paper
          trading is the ceiling, deliberately — the terminal is for the
          work before a decision.
        </p>
      </div>
      <div className="dp-block">
        <h3 className="dp-h3">Is any of this advice?</h3>
        <p className="dp-body">
          No. The system is an intelligence and analysis tool. Scores,
          signals, and forecasts are published with their methods so you
          can weigh them yourself; nothing here is a recommendation.
        </p>
      </div>
    </DocShell>
  );
}

// ===========================================================================
// TERMS — merged: intelligence terms + agent-interface coverage +
// the terminal's not-advice, delayed-data, paper, and backtest terms
// ===========================================================================

export function CITerms({ go }) {
  return (
    <DocShell go={go} active="terms">
      <BrandHeader tagline="TERMS" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <Eyebrow>Legal · Terms</Eyebrow>
      <h1 className="dp-h1">Terms of use</h1>
      <p className="dp-meta">Last updated December 30, 2026</p>
      <p className="dp-lede">
        These terms govern the Antarctic Labs website, the Central
        Intelligence dashboard and desktop application, and the Finance
        Terminal (together, the service), operated by Antarctic Labs, a
        private partnership. By using the service you accept these terms.
        If you do not accept them, do not use the service.
      </p>

      <SectionHead eyebrow="The service" title="What the service is" />
      <p className="dp-body">
        The service is an information product. Central Intelligence presents
        news, open-source intelligence, and derived assessments drawn from
        public and attributed sources. The Finance Terminal presents market
        data, filings, positioning, charting, strategy testing, and paper
        trading drawn from public sources. Antarctic Labs does not provide
        brokerage, advisory, or execution services of any kind.
      </p>

      <SectionHead eyebrow="Not advice" title="Intelligence and market data are not advice" />
      <p className="dp-body">
        Nothing in the service — no score, signal, alert, forecast,
        posture assessment, options calculation, backtest result, or paper
        trade — is financial, investment, trading, legal, security, or
        safety advice, and nothing is a recommendation or solicitation to
        buy, sell, or hold any security or asset, or to take or avoid any
        course of action. Scores and forecasts are analytical outputs with
        published methods, offered for information. Consult a qualified
        professional before decisions where an error could cause loss or
        harm.
      </p>

      <SectionHead eyebrow="Accuracy" title="Accuracy and availability" />
      <p className="dp-body">
        The service aggregates third-party data that may be delayed,
        incomplete, erroneous, or unavailable. Exchange quotes are delayed
        approximately 15 minutes; filings, positioning, and catalog data
        carry the lags of their sources. Derived assessments may be wrong.
        The service is provided "as is" and "as available", without
        warranties of any kind, express or implied, including fitness for a
        particular purpose. Do not rely on the service as the sole basis
        for safety, navigation, trading, or emergency decisions.
      </p>

      <SectionHead eyebrow="Accounts" title="Accounts, tiers, and keys" />
      <p className="dp-body">
        The free tier requires no account. Pro is a subscription at $20 per
        month, billed through our payment processor, covering both
        products and including two desktop license keys. You are
        responsible for activity under your keys and tokens. Subscriptions
        renew until canceled; cancellation stops renewal and Pro features
        at the end of the paid period. Fees already paid are not refunded
        except where the law requires it.
      </p>

      <SectionHead eyebrow="Advertising" title="Advertising" />
      <p className="dp-body">
        Some pages carry advertising served by Google AdSense.
        Advertisements are provided by Google and its partners; their
        presence is not an endorsement of any advertiser by Antarctic
        Labs.
      </p>

      <SectionHead eyebrow="Agent interface" title="Programmatic access and your tokens" />
      <p className="dp-body">
        The service publishes a programmatic agent interface (MCP). Access
        is by token: a token is a credential, and you are responsible for
        keeping yours confidential and for everything done with it. Tier
        gates apply — read-only tools on the free tier, the full action
        registry on Pro — and rate limits apply to all tiers. Acceptable
        use: call the interface for your own analysis and operation of
        your own boards, watchlists, and alerts. You may not resell or
        redistribute the fused data as a standalone feed, use tokens to
        circumvent tier gates, or use the interface to disrupt the service
        or other users.
      </p>
      <p className="dp-body">
        You may revoke any of your tokens at any time from within the app;
        revocation is immediate. We may revoke or suspend a token used in
        breach of these terms, with the action and its reason recorded in
        the audit log your account can read. Bring-your-own-key model
        access uses your own provider key, supplied and used on your
        machine; we never receive it, and its use is governed by your
        agreement with your provider.
      </p>

      <SectionHead eyebrow="Paper trading" title="Paper trading and backtests" />
      <p className="dp-body">
        All trading in the service is simulated. Paper accounts use delayed
        data and modeled fills; results do not reflect real execution,
        liquidity, or market impact, and are not a promise of future
        performance. Backtests are computed over historical data with the
        limits stated in the Docs; a strategy that performed in a backtest
        may lose in live markets, including because of the biases the Docs
        describe. The service has no live-trading capability and no
        brokerage connection.
      </p>

      <SectionHead eyebrow="Acceptable use" title="Acceptable use" />
      <p className="dp-body">
        Do not use the service to violate the law, to infringe the rights
        of others, to stalk, harass, or endanger any person, to interfere
        with the service's operation, or to misrepresent the service's
        outputs as official, governmental, or verified fact. Camera and
        location layers surface publicly available sources for situational
        awareness; using them to target individuals is prohibited.
      </p>

      <SectionHead eyebrow="Source material" title="Third-party and public-domain material" />
      <p className="dp-body">
        The service displays and links to material from third-party and
        public sources, each attributed on the panel or page where it
        appears. Rights in that material remain with their owners. The
        Tower of Babel library's rights posture is stated on its own page,
        /rights-and-sources.
      </p>

      <SectionHead eyebrow="Liability" title="Limitation of liability" />
      <p className="dp-body">
        To the maximum extent permitted by law, Antarctic Labs and its
        partners are not liable for indirect, incidental, special,
        consequential, or punitive damages, or for lost profits, arising
        from use of or reliance on the service. Total aggregate liability
        arising from the service is limited to the amounts you paid
        Antarctic Labs in the twelve months before the claim, or $100 if
        you paid nothing.
      </p>

      <SectionHead eyebrow="Changes" title="Changes and governing law" />
      <p className="dp-body">
        We may change the service and these terms; material changes are
        posted here with a new date, and continued use after a change
        accepts it. These terms are governed by the laws of the State of
        Florida, United States. Questions about these terms: use the
        contact routes on the Contact page.
      </p>
    </DocShell>
  );
}

// ===========================================================================
// PRIVACY — merged: intelligence privacy + BYOK key handling +
// agent tokens + the terminal's local-first posture
// ===========================================================================

export function CIPrivacy({ go }) {
  return (
    <DocShell go={go} active="privacy">
      <BrandHeader tagline="PRIVACY" ctaHref="/#demo" ctaLabel="Launch the demo" />
      <Eyebrow>Legal · Privacy</Eyebrow>
      <h1 className="dp-h1">Privacy policy</h1>
      <p className="dp-meta">Last updated December 30, 2026</p>
      <p className="dp-lede">
        What Antarctic Labs collects across its website, the Central
        Intelligence dashboard and desktop application, and the Finance
        Terminal — and what it does not. The short version: the free
        products need no account and collect no personal data; the apps are
        local-first; payments are handled by a processor; and we do not
        sell personal data to anyone.
      </p>

      <SectionHead eyebrow="No account" title="The free products need no account" />
      <p className="dp-body">
        The dashboard demo and the free desktop system run without an
        account, an email address, or a name. Watchlists, boards, journal
        entries, and configuration are stored locally on your machine, in
        the application's own data directory — not on our servers.
      </p>

      <SectionHead eyebrow="Your keys" title="Bring-your-own-key: your keys never reach us" />
      <p className="dp-body">
        Agent chat and agent operation support bring-your-own-key model
        access: you supply your own model provider key, it is stored and
        used on your machine, and requests go from your machine to your
        provider. Our servers never receive, transmit, log, or store your
        provider keys. Agent-interface tokens are different — those are
        credentials we issue — and they are stored hashed, shown once at
        issue, revocable by you at any time, and never shared.
      </p>

      <SectionHead eyebrow="Analytics" title="Website analytics" />
      <p className="dp-body">
        The product pages on this site (the homepage and the pages linked
        from its footer) use PostHog, a privacy-respecting analytics
        product, to count visits and see which pages are read. The
        library's reading pages (book, text, and catalog pages under the
        Tower of Babel) carry Google AdSense advertising, which sets its
        own cookies as described by Google. The desktop applications carry
        no advertising and no third-party telemetry. We do not run
        cross-site trackers of our own, and we do not sell analytics data.
      </p>
      <p className="dp-body">
        Third-party vendors, including Google, use cookies to serve ads
        based on your prior visits to this and other websites. You can opt
        out of personalized advertising in{" "}
        <a href="https://adssettings.google.com">Google Ads Settings</a>{" "}
        or at{" "}
        <a href="https://www.aboutads.info/choices">aboutads.info/choices</a>.
        We do not sell personal data, and we do not share it for
        advertising.
      </p>

      <SectionHead eyebrow="Payments" title="Payments and subscriptions" />
      <p className="dp-body">
        Pro subscriptions are processed by our payment processor. We
        receive a subscription status and a customer reference; we do not
        receive or store your full payment card number.
      </p>

      <SectionHead eyebrow="Contact" title="Email and contact" />
      <p className="dp-body">
        If you write to us, we keep the correspondence to answer it and to
        run the firm. Mailing lists, where offered, are opt-in, and every
        message carries an unsubscribe.
      </p>

      <SectionHead eyebrow="Server data" title="Server and security logs" />
      <p className="dp-body">
        Our servers keep short-lived operational logs (requests, errors,
        and security events) to run and protect the service. These logs are
        rotated and are not used to build profiles of readers.
      </p>

      <SectionHead eyebrow="Sharing" title="What we share" />
      <p className="dp-body">
        We share personal data only with the processors named here, only
        as needed to run the service, and where the law compels it. We do
        not sell personal data, and we do not share it for advertising.
      </p>

      <SectionHead eyebrow="Your choices" title="Your choices" />
      <p className="dp-body">
        You may ask what personal data we hold about you, ask for its
        correction or deletion, and revoke agent-interface tokens at any
        time from within the app. Because the free products hold your data
        locally, deleting the application's data directory removes it
        entirely. Questions and requests: write to{" "}
        <a href="mailto:hello@antarctic-labs.com">hello@antarctic-labs.com</a>.
      </p>
    </DocShell>
  );
}
