// Centralized route registry. Each route declares the destinations it
// owns (literal + dynamic patterns) and the SEO metadata that should
// be applied when that route is active. The App's render layer
// consumes this list to decide which page shell to mount.
//
// Per the Stage A spec, no new routing library is introduced — the
// existing pushState + popstate pattern in main.jsx is preserved and
// extended.
//
// Canonical site IA:
// HOME, TOWER OF BABEL, GOVERNMENT, ABOUT.
//
// Old routes remain as backward-compatibility aliases where useful.
// Retired 2026-10-23: the Contact page was deleted outright, and
// every alias that redirected into it was removed with it.
import { site } from "./site.js";
// The artifact catalog is lazy (see ../../lib/catalog.js) — route metadata
// must stay synchronous, so entry pages use the cached array when available
// and fall back to generic Tower meta until the catalog arrives (the entry
// component re-applies meta once it loads).
import { getCachedArtifacts } from "../lib/catalog.js";
const DEFAULT_DESCRIPTION = site.description;
const SITE_NAME = site.brand;
// Per-page SEO: every canonical route carries keyword-targeted metadata
// aimed at the obvious simple searches for its sector. Service pages
// (home, about) target hire-intent freelance searches
// — client acquisition is the site's main goal. Tower of Babel pages
// target free-library/archive searches for authority and traffic.
// Titles stay near ~60 chars, descriptions near ~155, keyword up front.
export const routeMeta = {
  "/": {
    title: `Central Intelligence — Free Live Intelligence Dashboard | ${SITE_NAME}`,
    description:
      "A free live intelligence dashboard: 626 OSINT feeds, 26,869 public cameras, and 66,101 infrastructure points fused on one live map. Free — no signup.",
  },
  "/tower-of-babel": {
    title: `Free Online Library | Tower of Babel`,
    description:
      "A free, searchable online library: 2,557,924 books, sacred texts, declassified documents, papers, and transcripts preserved in clean, readable text.",
  },
  "/tower-of-babel/library": {
    title: `Free Classic Books Online | Tower of Babel Library`,
    description:
      "Read free classic books online: search 2,557,923 books, documents, and texts in the Tower of Babel's free library catalog. No sign-up.",
  },
  "/tower-of-babel/api": {
    title: `Free Books API for AI Agents | Tower of Babel`,
    description:
      "Free books API for AI agents: machine-readable catalog of 2,557,923 works (books, sacred texts, declassified documents, papers, transcripts) with plain-text .txt downloads where text is present. No key, no sign-up.",
  },
  "/tower-of-babel/library/suggest": {
    title: `Suggest a Book for the Free Online Library | Tower of Babel`,
    description:
      "Suggest a book, document, or text for the Tower of Babel free online library. Every suggestion is reviewed; accepted works are preserved in clean text.",
  },
  "/tower-of-babel/library/research": {
    title: `API Access | Tower of Babel`,
    description:
      "Get a Tower of Babel API key: a free key by email, paid tiers above it — server-side search, full-text delivery, and bulk snapshots of the library.",
  },
  "/tower-of-babel/donate": {
    title: `Donate to the Free Online Library | Tower of Babel`,
    description:
      "Support the Tower of Babel free online library: one-time or monthly contributions keep 2,557,923 books and texts free for everyone — no paywalls.",
  },
  "/government-contracting": {
    title: `Small Business Government Contracting | ${SITE_NAME}`,
    description:
      "Antarctic Labs is developing toward public-sector work: AI analyst workflows, data systems, and automation for primes — pilots, SBIR/STTR, and teaming.",
  },
  "/about": {
    title: `About — Central Intelligence | ${SITE_NAME}`,
    description:
      "About Antarctic Labs and Central Intelligence: a free live intelligence dashboard fusing 626 OSINT feeds, 26,869 public cameras, and 66,101 infrastructure points on one map — the lab, the method, and the people.",
  },
  "/sources": {
    title: `Sources — Every Source Behind the Map | ${SITE_NAME}`,
    description:
      "The full Central Intelligence source inventory: 44 adapters, 626 live feeds in 14 packs, posture coverage for 186 countries, 13 scored chokepoints, and the tools — every figure counted from the running system's catalogs.",
  },
  "/docs": {
    title: `Docs — Central Intelligence | ${SITE_NAME}`,
    description:
      "Central Intelligence documentation: getting started with the free demo, the globe and local-board views, Free vs Pro, and how fresh the data is — published snapshots, named states, no synthetic data.",
  },
  "/privacy": {
    title: `Privacy Policy — Central Intelligence | ${SITE_NAME}`,
    description:
      "Privacy Policy for Central Intelligence and antarctic-labs.com: no account on the free tier, no sale of personal data, preferences stored on your device, and Pro payments processed by Stripe.",
  },
  "/contact": {
    title: `Contact | ${SITE_NAME}`,
    description:
      "Contact Antarctic Labs: one email address for the lab, the Tower of Babel library, corrections and rights questions.",
  },
  "/pro/claim": {
    title: `Claim Your Pro Key | ${SITE_NAME}`,
    description:
      "Claim a Central Intelligence / Finance Terminal Pro key: prove the purchase with your checkout email and Stripe session id and leave with a working key.",
  },
  "/download": {
    title: `Download — Antarctic Labs Desktop | ${SITE_NAME}`,
    description:
      "Download the Antarctic Labs desktop app for Windows: Central Intelligence and the Finance Terminal in one free, local-first install. Version 1.1.0, with the published SHA-256.",
  },
  "/terms": {
    title: `Terms of Use — Central Intelligence | ${SITE_NAME}`,
    description:
      "Terms of use for Central Intelligence and antarctic-labs.com: free access as-is, Pro subscriptions billed through Stripe, acceptable use, and the intelligence disclaimer — verify before decisions where an error could cause loss or harm.",
  },
  "/rights-and-sources": {
    title: `Rights & Sources | ${SITE_NAME}`,
    description:
      "How the Tower of Babel library clears rights and sources its texts: public-domain and openly licensed works only, per-record rights, corrections and takedown.",
  },
};
// Old routes kept for SEO/canonicalization purposes only.
//
// The other historical routes remain unchanged.
// Retired 2026-10-21: the Projects pages were
// deleted outright, and every alias that redirected into them
// was removed with them.
export const routeMetaLegacy = {
  "/systems": {
    title: `Systems — ${SITE_NAME}`,
    description: DEFAULT_DESCRIPTION,
    redirect: "/",
  },
  "/government": {
    title: `Government Contracting — ${SITE_NAME}`,
    description: `Government contracting and public sector information. ${DEFAULT_DESCRIPTION}`,
    redirect: "/government-contracting",
  },
  "/history": {
    title: `About — ${SITE_NAME}`,
    description: DEFAULT_DESCRIPTION,
    redirect: "/about",
  },
  "/operator": {
    title: `About — ${SITE_NAME}`,
    description: DEFAULT_DESCRIPTION,
    redirect: "/about",
  },
  "/field-interests": {
    title: `About — ${SITE_NAME}`,
    description: DEFAULT_DESCRIPTION,
    redirect: "/about",
  },
  // Short alias (2027-01-01, W-10): /donate was never a route, so it
  // 404'd on hard load (edge) and in-app, while the canonical donate
  // page lives at /tower-of-babel/donate. The edge 301s this URL in
  // functions/_middleware.js LEGACY_REDIRECTS; the SPA resolves it
  // here so no navigation path can land on a dead route.
  "/donate": {
    title: `Donate to the Free Online Library | Tower of Babel`,
    description:
      "Support the Tower of Babel free online library: one-time or monthly contributions keep 2,557,923 books and texts free for everyone — no paywalls.",
    redirect: "/tower-of-babel/donate",
  },
};
// The full list of literal + dynamic patterns that the App should
// recognize.
//
export const routes = [
  "/",
  "/tower-of-babel",
  "/tower-of-babel/api",
  "/tower-of-babel/library",
  // Literal suggest route must precede the dynamic :id pattern so
  // matchRoute resolves it as its own page, not an artifact id.
  "/tower-of-babel/library/suggest",
  // Same rule for the API access page. The slug was verified
  // absent from the live catalog before launch so this route can
  // never shadow a work's entry page.
  "/tower-of-babel/library/research",
  "/tower-of-babel/donate",
  "/tower-of-babel/library/:id",
  "/government-contracting",
  "/about",
  "/sources",
  "/docs",
  "/privacy",
  "/contact",
  "/pro/claim",
  "/download",
  "/terms",
  "/rights-and-sources",
  // Legacy aliases (/systems, /history, /operator, /field-interests,
  // /government, /donate) are NOT routes: legacyRedirect resolves them to their
  // canonical targets before matching, here and at the edge.
];
// Map any legacy path to its canonical redirect target.
const TERMINAL_MERGED = {
  "/terminal/about": "/about",
  "/terminal/sources": "/sources",
  "/terminal/docs": "/docs",
  "/terminal/terms": "/terms",
  "/terminal/privacy": "/privacy",
};
export function legacyRedirect(path) {
  // Page-set merge (2026-12-30): the Terminal doc set was deleted into
  // the single merged set. The edge 301s these URLs; the SPA resolves
  // them here so no navigation path can land on a dead route.
  if (path in TERMINAL_MERGED) {
    return TERMINAL_MERGED[path];
  }
  if (path in routeMetaLegacy) {
    return routeMetaLegacy[path].redirect;
  }
  // Retired 2026-10-18: the full-text reader was merged into the entry
  // page, so /tower-of-babel/library/:id/text now lands on the entry
  // itself (which renders the full text below the catalog record).
  // Matches exactly one path segment between /library/ and /text.
  {
    const m = path.match(/^\/tower-of-babel\/library\/([^/]+)\/text$/);
    if (m) return `/tower-of-babel/library/${m[1]}`;
  }
  return null;
}
// Match a runtime path to a route pattern.
// Supports a single :id segment per route.
export function matchRoute(path) {
  for (const pattern of routes) {
    if (!pattern.includes(":")) {
      if (pattern === path) return pattern;
      continue;
    }
    const patternParts = pattern.split("/");
    const pathParts = path.split("/");
    if (patternParts.length !== pathParts.length) {
      continue;
    }
    let matched = true;
    const params = {};
    for (let i = 0; i < patternParts.length; i++) {
      const pp = patternParts[i];
      const cp = pathParts[i];
      if (pp.startsWith(":")) {
        params[pp.slice(1)] = decodeURIComponent(cp);
      } else if (pp !== cp) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return {
        pattern,
        params,
      };
    }
  }
  return null;
}
// Resolve the SEO metadata for a runtime path.
//
// Falls back to a generic Antarctic Labs title.
// Legacy metadata is retained so an old URL can still be understood
// before the runtime redirect completes.
// --- Entry title / description hygiene (2026-12-02) ----------------------
// Mirror of the render-layer hygiene in
// functions/tower-of-babel/library/[id].js (full-library SEO tightening,
// census 2026-12-02): served entry titles/descriptions are cleaned
// (HTML entities, raw LaTeX, U+FFFD), placeholder titles are replaced
// from the record's own fields, duplicate titles are disambiguated with
// the record's creator/year (Federal Register documents with their FR
// Doc number + date), and records with no description get a blurb built
// from their own fields instead of one generic sentence. Keep the two
// implementations in step.
const NAMED_ENTITIES = {
  amp: "&", quot: '"', lt: "<", gt: ">", nbsp: " ", apos: "'",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  mdash: "—", ndash: "–", hellip: "…", copy: "©", reg: "®",
  deg: "°", middot: "·", laquo: "«", raquo: "»",
};
function decodeEntities(s) {
  return String(s || "").replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g,
    (m, body) => {
      if (body[0] === "#") {
        const hex = body[1] === "x" || body[1] === "X";
        const n = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000
          ? String.fromCodePoint(n)
          : m;
      }
      return body in NAMED_ENTITIES ? NAMED_ENTITIES[body] : m;
    }
  );
}
function cleanLatex(s) {
  let out = String(s || "").replace(/�/g, "");
  out = out.replace(
    /\\mathchoice\{([^{}]*)\}\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}/g,
    "$1"
  );
  for (let i = 0; i < 6; i++) {
    const next = out.replace(/\\[a-zA-Z]+\{([^{}]*)\}/g, "$1");
    if (next === out) break;
    out = next;
  }
  out = out.replace(/\\[a-zA-Z]+/g, " ");
  out = out.replace(/\\/g, " ");
  out = out.replace(/[{}$]/g, " ");
  return out;
}
function cleanTitleText(raw) {
  let t = decodeEntities(raw ?? "");
  if (t.includes("\\") || t.includes("�")) t = cleanLatex(t);
  return t.replace(/\s+/g, " ").trim();
}
function cleanMetaText(raw, record) {
  let t = decodeEntities(raw ?? "");
  if (t.includes("\\") || t.includes("�")) t = cleanLatex(t);
  t = t.replace(/\s+/g, " ").trim();
  if (record && record.collection === "PAPERS") {
    t = t.replace(/^Abstract[.\s]+/i, "");
  }
  return t;
}
const CREDENTIAL_SEGMENT =
  /^(member|senior member|fellow|life member|life fellow|student member|ieee|acm|siam|aaas|ph\.d\.|m\.d\.|d\.sc\.|sc\.d\.|dr\.|prof\.)$/i;
function cleanCreator(raw) {
  if (Array.isArray(raw)) {
    const parts = raw.map((v) => cleanCreator(v)).filter(Boolean);
    return parts.length ? parts.join(", ") : raw.join(", ");
  }
  if (raw === undefined || raw === null || raw === "") return raw;
  const s = String(raw);
  const parts = s.split(/(\s*[,;]\s*)/);
  let out = "";
  for (let i = 0; i < parts.length; i += 2) {
    const seg = (parts[i] || "").trim();
    if (seg && CREDENTIAL_SEGMENT.test(seg)) continue;
    out += parts[i] + (parts[i + 1] || "");
  }
  out = out.replace(/^[\s,;]+/, "").replace(/[\s,;]+$/, "").trim();
  return out || s;
}
function scholarAuthors(record) {
  const cleaned = cleanCreator(record.creator);
  if (!cleaned) return [];
  if (record.collection !== "PAPERS") return [cleaned];
  return String(cleaned)
    .split(/\s*;\s*|\s*,\s*/)
    .map((seg) => seg.replace(/^and\s+/i, "").trim())
    .filter(
      (seg) =>
        seg && !/^et\.?\s?al\.?$/i.test(seg) && !CREDENTIAL_SEGMENT.test(seg)
    );
}
const TITLE_TEXT_CAP = 120;
function cappedTitle(title) {
  const t = String(title ?? "");
  if (t.length <= TITLE_TEXT_CAP) return { text: t, capped: false };
  const cut = t.slice(0, TITLE_TEXT_CAP - 1);
  const at = cut.lastIndexOf(" ");
  return {
    text: (at > 40 ? cut.slice(0, at) : cut).trimEnd() + "…",
    capped: true,
  };
}
function truncateAtWord(t, max) {
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return (at > 20 ? cut.slice(0, at) : cut).trimEnd();
}
function composeTitle(base, segment) {
  if (!segment) return cappedTitle(base);
  const full = `${base} — ${segment}`;
  if (full.length <= TITLE_TEXT_CAP) return { text: full, capped: false };
  const room = TITLE_TEXT_CAP - segment.length - 3;
  if (room < 20) return cappedTitle(full);
  return { text: `${truncateAtWord(base, room)} — ${segment}`, capped: true };
}
function truncateBlurb(blurb, max) {
  if (blurb.length <= max) return blurb;
  const cut = blurb.slice(0, max - 3);
  const at = cut.lastIndexOf(" ");
  return (at > 40 ? cut.slice(0, at) : cut).trimEnd() + "...";
}
function isFederalRegister(record) {
  return (
    !!record &&
    (record.source === "Federal Register" ||
      /^uslaw-fr-/.test(String(record.artifact_id || "")))
  );
}
function federalRegisterBlurb(record) {
  const m = String(record.description || "").match(
    /published in the Federal Register on (\d{4}-\d{2}-\d{2})/
  );
  const when = m ? m[1] : record.year ? String(record.year) : "";
  const agency = cleanCreator(record.creator);
  let s = "Federal Register document";
  if (when) s += ` published ${when}`;
  s += `: ${cleanTitleText(record.title)}`;
  if (agency) s += ` (${agency})`;
  return s + ".";
}
function federalRegisterTitle(record, base) {
  const desc = String(record.description || "");
  const dateM = desc.match(/published in the Federal Register on (\d{4}-\d{2}-\d{2})/);
  const docM = desc.match(/\[FR Doc No: ([^\]]+)\]/);
  const docNo = docM
    ? docM[1]
    : String(record.artifact_id || "").replace(/^uslaw-fr-/, "");
  const agencyFull = cleanCreator(record.creator);
  const agency = agencyFull ? String(agencyFull).split(";")[0].trim() : "";
  const when = dateM ? dateM[1] : record.year ? String(record.year) : "";
  let seg = "Federal Register";
  if (when) seg += ` ${when}`;
  if (docNo) seg += ` · FR Doc ${docNo}`;
  if (agency && `${base} — ${agency} · ${seg}`.length <= TITLE_TEXT_CAP - 20) {
    seg = `${agency} · ${seg}`;
  }
  return composeTitle(base, seg);
}
const PLACEHOLDER_TITLE = /^(untitled|unknown|no title|title|n\/?a|none|\?+|\.+|-+)$/i;
function fieldBlurb(record, baseTitle) {
  const creator = cleanCreator(record.creator);
  let s = baseTitle || "Untitled work";
  if (creator) s += ` by ${creator}`;
  if (record.year) s += ` (${record.year})`;
  const coll = String(record.collection || "").toLowerCase();
  s += coll
    ? ` — a ${coll} work preserved in full text in the Tower of Babel.`
    : " — preserved in full text in the Tower of Babel.";
  return s;
}
function displayTitleFor(record) {
  let base = cleanTitleText(record.title);
  if (!base || PLACEHOLDER_TITLE.test(base)) {
    const coll = String(record.collection || "library").toLowerCase();
    base = `Untitled ${coll} work`;
    const creator = cleanCreator(record.creator);
    const seg = creator
      ? record.year
        ? `${creator} (${record.year})`
        : String(creator)
      : record.year
        ? String(record.year)
        : "";
    const composed = composeTitle(base, seg);
    return { ...composed, base };
  }
  if (isFederalRegister(record)) {
    const composed = federalRegisterTitle(record, base);
    return { ...composed, base };
  }
  let seg = "";
  const creator = cleanCreator(record.creator);
  if (creator) {
    if (record.collection === "PAPERS") {
      const authors = scholarAuthors(record);
      if (authors.length > 2) seg = `${authors[0]} et al.`;
      else if (authors.length) seg = authors.join(", ");
      else seg = String(creator);
    } else {
      seg = String(creator);
    }
    // Same title + same creator still repeats across years (journal
    // issues, diplomatic correspondence, annual editions) — the year
    // completes the bibliographic identity when the record carries one.
    if (record.year && Number(record.year) > 0) seg = `${seg} (${record.year})`;
  } else if (record.year) {
    seg = String(record.year);
  }
  const composed = composeTitle(base, seg);
  return { ...composed, base };
}

export function metaFor(path) {
  if (routeMeta[path]) {
    return routeMeta[path];
  }
  if (routeMetaLegacy[path]) {
    return routeMetaLegacy[path];
  }
  const match = matchRoute(path);
  // matchRoute returns a string for literal matches and
  // { pattern, params } for dynamic ones — compare against
  // match.pattern, not match itself.
  if (match && typeof match === "object") {
    if (match.pattern === "/tower-of-babel/library/:id") {
      const artifacts = getCachedArtifacts();
      const art = artifacts
        ? artifacts.find((a) => a.artifact_id === match.params.id)
        : null;
      if (art) {
        const suffix = " — free in the Tower of Babel online library.";
        const maxBlurb = 160 - suffix.length;
        const cap = displayTitleFor(art);
        let blurb;
        if (isFederalRegister(art)) {
          blurb = federalRegisterBlurb(art);
        } else {
          blurb = cleanMetaText(art.description || "", art);
          if (!blurb) blurb = fieldBlurb(art, cleanTitleText(art.title));
        }
        return {
          title: cap.capped
            ? `${cap.text} | Tower of Babel`
            : `${cap.text} — Read Free | Tower of Babel`,
          description: truncateBlurb(blurb, maxBlurb) + suffix,
        };
      }
      return {
        title: `Library Entry | Tower of Babel`,
        description: DEFAULT_DESCRIPTION,
      };
    }
  }
  return {
    title: `${SITE_NAME} — Digital Systems & AI`,
    description: DEFAULT_DESCRIPTION,
  };
}