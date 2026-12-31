// Apply per-route SEO metadata to the document. Called by the App on
// every navigation. Mutates <title>, <meta name="description">, the
// canonical link, Open Graph tags, Twitter card tags, and (for routes
// that benefit) a JSON-LD <script> element. Leaves any tag that
// already has the desired value alone to minimize churn.
//
// This is a small, dependency-free helper — the spec says do not
// overbuild SEO infrastructure. The same metadata is also set
// statically in index.html so that the first paint and any
// crawler that doesn't run JavaScript still see canonical metadata.

import { metaFor, matchRoute } from "./content/routes.js";
import { site } from "./content/site.js";
import { operator } from "./content/operator.js";
import { government } from "./content/government.js";
import { towerOfBabel } from "./content/tower-of-babel.js";
import { privacyFaqs, homeFaqs } from "./content/faq.js";
// Entry JSON-LD uses the cached catalog when available (see
// ./lib/catalog.js); falls back to a generic entry node until it arrives.
import { getCachedArtifacts } from "./lib/catalog.js";

const TAG_DEFS = [
  { attr: "name", key: "description", selector: "meta[name='description']", field: "description" },
  { attr: "property", key: "og:title", selector: "meta[property='og:title']", field: "title" },
  { attr: "property", key: "og:description", selector: "meta[property='og:description']", field: "description" },
  { attr: "name", key: "twitter:title", selector: "meta[name='twitter:title']", field: "title" },
  { attr: "name", key: "twitter:description", selector: "meta[name='twitter:description']", field: "description" },
];

// Finance Terminal identity (PQ-SEO-3): the homepage's terminal state
// (/?view=terminal, resolved by homepage.jsx from the query string) is a
// distinct indexable surface with its own title, description and
// self-referencing canonical. The CI view's meta is untouched.
const TERMINAL_TITLE =
  "Finance Terminal — Free Live Markets Terminal | ANTARCTIC LABS";
const TERMINAL_DESCRIPTION =
  "A free live markets terminal: live markets, 57 indicators, backtesting with Monte Carlo and walk-forward analysis, paper trading only, and smart-money data. Free — no signup.";

export function applyMeta(path) {
  const baseMeta = metaFor(path);
  const terminalView =
    path === "/" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("view") === "terminal";
  const meta = terminalView
    ? { ...baseMeta, title: TERMINAL_TITLE, description: TERMINAL_DESCRIPTION }
    : baseMeta;

  // <title>
  if (document.title !== meta.title) {
    document.title = meta.title;
  }

  // Named / property meta tags. Title tags take meta.title, description
  // tags take meta.description.
  for (const def of TAG_DEFS) {
    let el = document.head.querySelector(def.selector);
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute(def.attr, def.key);
      document.head.appendChild(el);
    }
    const want = meta[def.field];
    if (el.getAttribute("content") !== want) {
      el.setAttribute("content", want);
    }
  }

  // Robots — per-route. metaFor may return `robots` (e.g. noindex for the
  // full-text reader); everything else keeps the index.html default.
  let robots = document.head.querySelector("meta[name='robots']");
  if (!robots) {
    robots = document.createElement("meta");
    robots.setAttribute("name", "robots");
    document.head.appendChild(robots);
  }
  const wantRobots = meta.robots || "index, follow, max-image-preview:large";
  if (robots.getAttribute("content") !== wantRobots) {
    robots.setAttribute("content", wantRobots);
  }

  // Canonical link
  let canonical = document.head.querySelector("link[rel='canonical']");
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.setAttribute("rel", "canonical");
    document.head.appendChild(canonical);
  }
  const canonicalHref = terminalView
    ? "https://antarctic-labs.com/?view=terminal"
    : `https://antarctic-labs.com${path === "/" ? "/" : path}`;
  if (canonical.getAttribute("href") !== canonicalHref) {
    canonical.setAttribute("href", canonicalHref);
  }

  // og:url — kept in sync with canonical
  let ogUrl = document.head.querySelector("meta[property='og:url']");
  if (!ogUrl) {
    ogUrl = document.createElement("meta");
    ogUrl.setAttribute("property", "og:url");
    document.head.appendChild(ogUrl);
  }
  if (ogUrl.getAttribute("content") !== canonicalHref) {
    ogUrl.setAttribute("content", canonicalHref);
  }

  // og:type — per-route. Static index.html only declares "website"
  // for the homepage, so we update this in JS for the routes that
  // benefit from a more specific value (article for detail pages,
  // profile for /about).
  const isArtifactDetail = path.startsWith("/tower-of-babel/library/") && path.length > "/tower-of-babel/library/".length;
  const ogType = isArtifactDetail
    ? "article"
    : path === "/about"
    ? "profile"
    : "website";
  let ogTypeEl = document.head.querySelector("meta[property='og:type']");
  if (!ogTypeEl) {
    ogTypeEl = document.createElement("meta");
    ogTypeEl.setAttribute("property", "og:type");
    document.head.appendChild(ogTypeEl);
  }
  if (ogTypeEl.getAttribute("content") !== ogType) {
    ogTypeEl.setAttribute("content", ogType);
  }

  // JSON-LD structured data. Replaces any prior route-scoped script
  // tag we manage (id `seo-jsonld-route`) so navigation does not
  // accumulate stale schemas.
  upsertJsonLd(buildJsonLdForPath(path, canonicalHref));
}

// ----- JSON-LD helpers -----------------------------------------------------

const SITE_URL = site.url;
const ORG_NAME = site.brand;

// Build a Schema.org JSON-LD object appropriate for the current path.
// Only routes that benefit from structured data emit one; other
// routes clear the route-scoped script tag entirely.
// Per-path FAQ registry. Each content module owns its `faqs` array
// ({ q, a } entries, `a` a string or string[]); this map is the single
// place the schema layer looks. Paths without FAQs get no FAQPage node.
// Optional chaining throughout — content lands in phases, and a missing
// array must never break meta application.
function faqsForPath(path) {
  if (path === "/") return homeFaqs;
  if (path === "/government-contracting") return government.faqs;
  if (path === "/tower-of-babel/api") return towerOfBabel.agentFaqs;
  if (path === "/privacy") return privacyFaqs;
  return undefined;
}

function faqPageJsonLd(faqs) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: (Array.isArray(f.a) ? f.a : [f.a]).join(" "),
      },
    })),
  };
}

// Wrapper: takes the page's base schema and appends an FAQPage node when
// the path carries FAQ content. FAQ rich results + AI-engine answer
// extraction both key off this node, and it mirrors the visible
// <FaqBlock> markup on the page (same Q&A, no mismatch).
function buildJsonLdForPath(path, canonicalHref) {
  const base = buildBaseJsonLd(path, canonicalHref);
  const faqs = faqsForPath(path);
  if (!faqs || faqs.length === 0) return base;
  const faqNode = faqPageJsonLd(faqs);
  if (!base) return { "@context": "https://schema.org", "@graph": [faqNode] };
  if (base["@graph"]) return { ...base, "@graph": [...base["@graph"], faqNode] };
  return { "@context": "https://schema.org", "@graph": [base, faqNode] };
}

function buildBaseJsonLd(path, canonicalHref) {
  if (path === "/") return homeJsonLd(canonicalHref);
  if (path === "/about") return personJsonLd(canonicalHref);
  if (path === "/tower-of-babel/library") {
    return breadcrumbJsonLd([
      { name: "HOME", url: SITE_URL + "/" },
      { name: "TOWER OF BABEL", url: SITE_URL + "/tower-of-babel" },
      { name: "LIBRARY", url: canonicalHref },
    ]);
  }
  if (path === "/tower-of-babel/library/suggest") {
    return breadcrumbJsonLd([
      { name: "HOME", url: SITE_URL + "/" },
      { name: "TOWER OF BABEL", url: SITE_URL + "/tower-of-babel" },
      { name: "LIBRARY", url: SITE_URL + "/tower-of-babel/library" },
      { name: "SUGGEST", url: canonicalHref },
    ]);
  }
  if (path === "/tower-of-babel/donate") {
    return breadcrumbJsonLd([
      { name: "HOME", url: SITE_URL + "/" },
      { name: "TOWER OF BABEL", url: SITE_URL + "/tower-of-babel" },
      { name: "DONATE", url: canonicalHref },
    ]);
  }
  const match = matchRoute(path);
  // matchRoute returns a string for literal matches and
  // { pattern, params } for dynamic ones.
  if (match && typeof match === "object") {
    if (match.pattern === "/tower-of-babel/library/:id") {
      const artifacts = getCachedArtifacts();
      const art = artifacts
        ? artifacts.find((a) => a.artifact_id === match.params.id)
        : null;
      const crumb = breadcrumbJsonLd([
        { name: "HOME", url: SITE_URL + "/" },
        { name: "TOWER OF BABEL", url: SITE_URL + "/tower-of-babel" },
        { name: "LIBRARY", url: SITE_URL + "/tower-of-babel/library" },
        { name: art ? String(art.title ?? "ENTRY").toUpperCase() : "ENTRY", url: canonicalHref },
      ]);
      if (!art) return crumb;
      // Library entries emit a Book node — the structured-data
      // counterpart of the free-library keyword targeting, and
      // eligible for book rich results.
      const book = {
        "@type": "Book",
        name: art.title,
        url: canonicalHref,
      };
      if (art.creator) book.author = { "@type": "Person", name: art.creator };
      if (art.year) book.datePublished = String(art.year);
      if (art.description) book.description = art.description;
      return { "@context": "https://schema.org", "@graph": [crumb, book] };
    }
  }
  return null;
}

function homeJsonLd(url) {
  // Homepage emits an @graph: the Organization and the WebSite.
  // The firm offers no services, so there is no service node.
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        ...organizationJsonLd(url),
        description:
          "Antarctic Labs builds Central Intelligence, a free live world-intelligence board (626 OSINT feeds, 26,869 public cameras, and 66,101 infrastructure points fused on one live map); a Finance Terminal with backtesting and paper trading; and the Tower of Babel, a free online library of 2,557,924 full texts — books, papers, law, reference works, and declassified documents. Free tiers throughout, with no account and no sign-up; Pro is $20/month.",
      },
      {
        "@type": "WebSite",
        "@id": SITE_URL + "/#website",
        url: SITE_URL + "/",
        name: ORG_NAME,
        publisher: { "@id": SITE_URL + "/#organization" },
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
      {
        "@type": "SoftwareApplication",
        name: "Central Intelligence",
        url: SITE_URL + "/",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Windows, Web",
        offers: [
          { "@type": "Offer", price: "0", priceCurrency: "USD" },
          { "@type": "Offer", price: "20.00", priceCurrency: "USD" },
        ],
        publisher: { "@id": SITE_URL + "/#organization" },
      },
      {
        "@type": "SoftwareApplication",
        name: "Finance Terminal",
        url: SITE_URL + "/?view=terminal",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Windows, Web",
        offers: [
          { "@type": "Offer", price: "0", priceCurrency: "USD" },
          { "@type": "Offer", price: "20.00", priceCurrency: "USD" },
        ],
        publisher: { "@id": SITE_URL + "/#organization" },
      },
    ],
  };
}

function organizationJsonLd(url) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": SITE_URL + "/#organization",
    name: ORG_NAME,
    url: SITE_URL,
    logo: SITE_URL + "/favicon.svg",
    description: site.description,
    email: site.email,
    foundingLocation: {
      "@type": "Place",
      name: site.location,
    },
  };
}

function personJsonLd(url) {
  // Person schema for the operator profile on /about. Only fields
  // already present in src/content/operator.js + site.js are emitted.
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": SITE_URL + "/about#person",
    name: operator.name,
    url: url,
    worksFor: { "@id": SITE_URL + "/#organization" },
    jobTitle: "Partner",
    description: operator.positioning,
    knowsAbout: ["Proprietary trading", "Computing infrastructure", "Trading systems", "Business operations"],
    homeLocation: {
      "@type": "Place",
      name: operator.location,
    },
    email: operator.email,
  };
}

function breadcrumbJsonLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

function upsertJsonLd(data) {
  const id = "seo-jsonld-route";
  let script = document.head.querySelector(`script#${id}`);
  if (!data) {
    // No schema for this route — remove any stale one.
    if (script && script.parentNode) script.parentNode.removeChild(script);
    return;
  }
  if (!script) {
    script = document.createElement("script");
    script.id = id;
    script.setAttribute("type", "application/ld+json");
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}
