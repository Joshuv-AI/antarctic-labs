// Server-rendered Tower of Babel entry pages.
//
// Route: /tower-of-babel/library/<artifact_id>
//
// EVERY request for an existing entry — crawler or human — receives
// the entry's real content in the initial HTML: the complete static
// record (answer-first summary, the bibliographic metadata table, the
// entry description, a Book JSON-LD node mirroring src/seo.js, Google
// Scholar citation_* meta tags built from the record's own fields,
// and a direct link to the plain-text file where the record carries
// one) composed into the app's own shell page, inside the #root div
// the React app mounts into. Human browsers boot the app over it
// exactly as before (createRoot replaces #root's children on mount);
// readers that never execute JavaScript — most search/AI crawlers —
// get the full record instead of the empty shell.
//
// History: until 2026-12-06 only user agents matching the crawler
// list in _lib/tower-catalog.js received the rendered record; every
// other agent got the bare SPA shell at 200 ("shell-at-200"). The
// shell is a loading screen with the site's generic title, so any
// fetch outside the UA list — unlisted crawlers, inspection tools,
// plain HTTP clients — saw 2.56M entry URLs as one identical empty
// page (measured 2026-12-06: 47 of the first 50 sitemap-core entries
// shell-at-200 to a browser-UA fetch). The UA gate is gone; the
// record lookup itself is the only gate now.
//
// Copy guardrails (standing): catalog metadata can be stale and
// download_status is NOT reliable — this page only states what the record
// itself carries, links the text file at its predictable URL "where text
// is present", and never claims every record has full text, stable URLs,
// no throttling, or any uptime.
//
// Responses are cached in the edge cache for 7 days per entry; the first
// requester pays the catalog lookup, everyone after gets the cached
// page. Unknown ids (verified absent from the shard manifest) get a real
// 404; any data failure falls back to the SPA rather than erroring.

import {
  SITE,
  escapeHtml,
  getDescriptionOverride,
  getRecordById,
  textFileUrl,
  entryUrl,
} from "../../_lib/tower-catalog.js";
import { ID_ALIASES } from "../../_lib/id-aliases.js";
import { relatedLinksHtml } from "../../_lib/demand-pages.js";

const CACHE_TTL_SECONDS = 7 * 24 * 3600;

// Truncate at a word boundary (the pre-2026-11-21 code sliced at a fixed
// offset, cutting descriptions mid-word — VERIFY-REPORT §2/§8).
function truncateBlurb(blurb, max) {
  if (blurb.length <= max) return blurb;
  const cut = blurb.slice(0, max - 3);
  const at = cut.lastIndexOf(" ");
  return (at > 40 ? cut.slice(0, at) : cut).trimEnd() + "...";
}

// --- Title / description hygiene (2026-12-02, full-library SEO tightening) --
// A census over the full 2,557,924-record catalog (2026-12-02) found the
// served <title> and meta description inherit defects from the harvested
// record fields themselves: raw LaTeX and U+FFFD replacement characters
// in arXiv titles, HTML entities that double-escape on render,
// placeholder titles ("Title"), generic boilerplate where a record has
// no description, and — the largest class — duplicate titles (the
// Federal Register bulk class alone repeats "Submission for OMB Review;
// Comment Request" thousands of times). The render layer cleans and
// disambiguates from the record's own fields only; the catalog data
// itself is untouched (same pattern as cleanCreator below and the
// Federal Register meta template). Mirrored in src/content/routes.js
// for the client-rendered path.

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

// Mechanical cleanup for titles/descriptions carrying raw LaTeX (arXiv
// source metadata whose math never rendered). Only invoked when the
// string actually contains a backslash or U+FFFD, so clean records are
// never touched. \mathchoice keeps its first (display-style) argument;
// other commands unwrap to their argument text; remaining commands,
// braces and math delimiters are dropped.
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
  // arXiv abstracts begin with the word "Abstract" — a label, not
  // content; the meta blurb reads as body text without it.
  if (record && record.collection === "PAPERS") {
    t = t.replace(/^Abstract[.\s]+/i, "");
  }
  return t;
}

const PLACEHOLDER_TITLE = /^(untitled|unknown|no title|title|n\/?a|none|\?+|\.+|-+)$/i;

// A descriptive blurb built only from the record's own fields, for
// records carrying no usable description text at all (the old fallback
// served the same generic sentence for every such entry).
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

function metaDescriptionFor(record, description, hasOverride = false) {
  // Mirrors metaFor() in src/content/routes.js for the entry route.
  const suffix = " — free in the Tower of Babel online library.";
  const maxBlurb = 160 - suffix.length;
  // Federal Register entries get a templated meta (below) instead of
  // their record description, which is register body text. An editorial
  // description override, when one exists, always wins.
  let blurb;
  if (!hasOverride && isFederalRegister(record)) {
    blurb = federalRegisterBlurb(record);
  } else {
    blurb = cleanMetaText(description || "", record);
    if (!blurb) {
      blurb = fieldBlurb(record, cleanTitleText(record.title));
    }
  }
  return truncateBlurb(blurb, maxBlurb) + suffix;
}

// Federal Register entries (LAW): the record description is the register
// text itself — a one-line generated head followed by the document body
// with its page markers and rule lines — so as a meta description it
// reads as raw register text cut off mid-string (VERIFY-REPORT §4,
// uslaw-fr-2023-24990). This class gets a templated meta built from the
// record's own fields instead: document type, publication date (read
// from the record description's generated head, falling back to the
// record year), the entry title, and the publishing agency.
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

// --- Creator hygiene (2026-11-21, growth program) -----------------------
// Catalog creator strings are harvested source metadata: author lists
// arrive as one comma-joined string, and harvesting preserved credential
// fragments as if they were authors — the sampled record for
// arxiv-2511-11026 carries "Adel Bechihi, Member, IEEE, Aristotelis
// Kapnopoulos" (VERIFY-REPORT §4). The render layer drops segments that
// are purely a credential or honorific; names themselves are never
// altered, added to, or reordered, separators are preserved, and the
// catalog data itself is untouched.
const CREDENTIAL_SEGMENT =
  /^(member|senior member|fellow|life member|life fellow|student member|ieee|acm|siam|aaas|ph\.?d\.?|m\.?d\.?|d\.?sc\.?|sc\.?d\.?|dr\.?|prof\.?)$/i;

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

// One citation_author value per author for PAPERS records: Scholar's
// inclusion guidelines ask for one tag per author, and the PAPERS
// catalog stores arXiv-style "First Last, First Last" lists (verified
// against the arXiv API in the verification lane), so the cleaned string
// splits on its own list separators. Other collections keep a single tag
// carrying the cleaned creator string — agency and editor lists there
// are not reliably one person per segment, and a wrong split is worse
// than one combined tag.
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

// Very long titles (the sampled worst case is 158 chars) push the
// rendered <title> to ~185 chars with the template suffix, truncating
// mid-word on every surface that shows it (VERIFY-REPORT §4/§8). Cap the
// title text at a word boundary for the <title> and the H1; the full
// title stays on the page — the intro paragraph and the Book JSON-LD
// both carry it uncapped. When a title is capped, the " — Read Free"
// suffix is dropped (it was invisible past truncation anyway); the
// brand suffix stays.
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

// Entry -> collection-page linking (2026-12-02 linking audit D1: entry
// pages printed their collection as unlinked text and linked nowhere
// into the collection layer, so the 7 collection pages — the library's
// main crawlable hubs — received no links from the 2.56M entry pages
// beneath them). Slugs mirror COLLECTIONS in functions/_lib/collections.js.
const COLLECTION_SLUGS = {
  LAW: "law",
  PAPERS: "papers",
  BOOKS: "books",
  REFERENCE: "reference",
  DECLASSIFIED: "declassified",
  DOCUMENTS: "documents",
  PODCASTS: "podcasts",
};
const COLLECTION_NAMES = {
  LAW: "Law",
  PAPERS: "Papers",
  BOOKS: "Books",
  REFERENCE: "Reference",
  DECLASSIFIED: "Declassified",
  DOCUMENTS: "Documents",
  PODCASTS: "Podcasts",
};
function collectionLink(record) {
  const slug = COLLECTION_SLUGS[String(record.collection || "")];
  if (!slug) return null;
  return {
    slug,
    name: COLLECTION_NAMES[String(record.collection || "")],
    url: `${SITE}/tower-of-babel/collections/${slug}`,
    path: `/tower-of-babel/collections/${slug}`,
  };
}

// Compose a title from its base text plus a disambiguation segment
// (creator, or the Federal Register suffix), capping the BASE first so
// the segment — the part that makes the title unique — is never the
// part truncation eats.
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
  const room = TITLE_TEXT_CAP - segment.length - 3; // " — " separator
  if (room < 20) return cappedTitle(full);
  return { text: `${truncateAtWord(base, room)} — ${segment}`, capped: true };
}

// Federal Register titles: the record title is the document's generic
// subject line, repeated across thousands of documents ("Submission
// for OMB Review; Comment Request" ×2,959 in the 2026-12-02 census).
// The record's own description head carries the distinguishing facts —
// agency, publication date, FR document number (unique per document) —
// so the served title appends them. Mirrors federalRegisterBlurb.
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
  // The FR Doc number is the unique identifier — it and the date are
  // never the part truncation eats. The agency joins only when the
  // composed title still fits with room for a meaningful base title.
  if (agency && `${base} — ${agency} · ${seg}`.length <= TITLE_TEXT_CAP - 20) {
    seg = `${agency} · ${seg}`;
  }
  return composeTitle(base, seg);
}

// The served <title> text for an entry: the record's real title,
// cleaned, plus the disambiguation the record itself supplies — its
// creator (first author + "et al." for long PAPERS author lists), or
// its year when no creator exists, or the Federal Register document
// identity for the register bulk class. Placeholder titles ("Title",
// "Untitled", empty) are replaced by an honest constructed label from
// the record's fields. Returns { text, capped, base } — base is the
// cleaned title without the segment (H1 / JSON-LD / intro use).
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

function bookJsonLd(record, description, canonical) {
  // Mirrors the Book + BreadcrumbList graph src/seo.js builds client-side,
  // extended only with fields the record itself carries.
  const crumb = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "HOME", item: SITE + "/" },
      {
        "@type": "ListItem",
        position: 2,
        name: "TOWER OF BABEL",
        item: SITE + "/tower-of-babel",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: "LIBRARY",
        item: SITE + "/tower-of-babel/library",
      },
      ...(collectionLink(record)
        ? [
            {
              "@type": "ListItem",
              position: 4,
              name: collectionLink(record).name.toUpperCase(),
              item: collectionLink(record).url,
            },
            {
              "@type": "ListItem",
              position: 5,
              name: String(cleanTitleText(record.title) || "ENTRY").toUpperCase(),
              item: canonical,
            },
          ]
        : [
            {
              "@type": "ListItem",
              position: 4,
              name: String(cleanTitleText(record.title) || "ENTRY").toUpperCase(),
              item: canonical,
            },
          ]),
    ],
  };
  const book = {
    "@type": "Book",
    "@id": canonical + "#book",
    name: cleanTitleText(record.title) || record.title,
    url: canonical,
  };
  if (record.creator) {
    book.author = { "@type": "Person", name: cleanCreator(record.creator) };
  }
  if (record.year) book.datePublished = String(record.year);
  if (description) book.description = description;
  if (record.language) book.inLanguage = String(record.language);
  if (record.version) book.bookEdition = String(record.version);
  const txt = textFileUrl(record);
  if (txt) {
    book.potentialAction = {
      "@type": "ReadAction",
      target: txt,
    };
  }
  return { "@context": "https://schema.org", "@graph": [crumb, book] };
}

// Google Scholar (Highwire Press) citation meta tags. Scholar's ingestion
// parser reads citation_* tags, not the Book JSON-LD below; without them
// the PAPERS collection is invisible to Scholar's preferred ingestion
// path (2026-11-11 discoverability audit, gap 2). Every value comes from
// the record's own metadata — a tag is omitted when the record carries
// no such field, and nothing is derived or invented:
// - citation_title: the record title.
// - citation_author: one tag per author for PAPERS records (Scholar's
//   inclusion guidelines ask for one tag per author; the 2026-11-21
//   verification lane flagged the previous single comma-joined tag as a
//   spec deviation). The catalog stores creators as one comma-joined
//   string; for PAPERS those lists are arXiv-style "First Last" names,
//   so the cleaned string (see cleanCreator/scholarAuthors) splits on
//   its own list separators — names are never fabricated, only
//   separated. Other collections emit one tag with the cleaned creator
//   string; a genuinely array-valued creator yields one tag per element.
// - citation_publication_date: Scholar format — "YYYY" for a year-only
//   record, "YYYY/MM/DD" when the record carries a full date. Emitted
//   only when a plausible 4-digit year can be read from the record.
// - citation_pdf_url: NOT emitted (removed 2026-11-21). Scholar's
//   guidelines define this tag as the URL of the paper's PDF; the site
//   serves epub/kindle/html/txt downloads (functions/api/download.js)
//   and has no PDF rendition, so the previous value — the .txt full-text
//   URL — mislabeled the format it pointed at. The tag returns if a
//   real PDF rendition ships; until then the full text stays linked
//   from the page body and the Book JSON-LD ReadAction.
// - Journal/volume/issue/page/DOI/ISSN tags only when the record
//   genuinely carries those fields (none do in the current catalog
//   schema; the mapping exists so a future field lands without a
//   template change).
function scholarDate(record) {
  const candidates = [
    record.date,
    record.publication_date,
    record.published_date,
    record.year,
  ];
  for (const raw of candidates) {
    if (raw === undefined || raw === null || raw === "") continue;
    const s = String(raw).trim();
    const full = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (full) {
      return `${full[1]}/${full[2].padStart(2, "0")}/${full[3].padStart(
        2,
        "0"
      )}`;
    }
    const yearOnly = s.match(/^(\d{4})/);
    if (yearOnly) {
      const y = Number(yearOnly[1]);
      if (y >= 1000 && y <= 2100) return yearOnly[1];
    }
  }
  return null;
}

function scholarMetaTags(record) {
  const tags = [];
  const add = (name, value) => {
    if (value === undefined || value === null || value === "") return;
    tags.push(
      `<meta name="${name}" content="${escapeHtml(String(value))}" />`
    );
  };
  add("citation_title", cleanTitleText(record.title) || record.title);
  for (const a of scholarAuthors(record)) add("citation_author", a);
  add("citation_publication_date", scholarDate(record));
  add("citation_journal_title", record.journal_title ?? record.journal);
  add("citation_volume", record.volume);
  add("citation_issue", record.issue);
  add("citation_firstpage", record.firstpage ?? record.first_page);
  add("citation_lastpage", record.lastpage ?? record.last_page);
  add("citation_doi", record.doi);
  add("citation_issn", record.issn);
  return tags.length ? tags.join("\n") + "\n" : "";
}

// The opening of the work's full text, embedded in the initial HTML
// (2026-11-18, AdSense plan item 1: the review-visible render must
// contain the content, not a link to it). Bounded hard: a Range
// request for the first ~40 KB straight from the texts repo (the same
// origin functions/tower-of-babel/[file].js proxies), trimmed to
// ~1,200 words. Fail-open — any error, non-200/206, or empty body
// renders the page exactly as before, with the text link only. The
// full text itself is never pulled into the isolate (the 2026-11-15
// memory diagnosis is the standing warning against that).
const TEXTS_ORIGIN =
  "https://raw.githubusercontent.com/Joshuv-AI/antarctic-labs-texts/main/public/tower-of-babel/";

async function bucketPrefix(file) {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(file)
  );
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return file[0] + "/" + hex.slice(0, 2) + "/";
}

async function fetchTextOpening(record) {
  const txt = textFileUrl(record);
  if (!txt) return null;
  const file = decodeURIComponent(txt.split("/").pop() || "");
  if (!file || file.includes("/") || file.includes("..")) return null;
  const range = { headers: { Range: "bytes=0-40959" } };
  try {
    let res = await fetch(TEXTS_ORIGIN + (await bucketPrefix(file)) + file, range);
    if (!res.ok && res.status !== 206) {
      res = await fetch(TEXTS_ORIGIN + file, range);
    }
    if (!res.ok && res.status !== 206) return null;
    let text = await res.text();
    if (!text || !text.trim()) return null;
    text = text.replace(/^﻿/, "").replace(/\s+$/, "");
    // Trim to the last complete line inside the byte budget, then to
    // the word cap, so the excerpt never ends mid-word.
    const lastNl = text.lastIndexOf("\n");
    if (lastNl > 2000) text = text.slice(0, lastNl);
    // 2026-12-11 CPU cut: scan only until the 1,201st word instead
    // of regex-splitting the whole 40 KB opening. Output is identical:
    // <=1,200 words returns the untouched text; more returns the
    // first 1,200 words joined by single spaces. (split(/\s+/) on a
    // leading-whitespace string yields a leading "" word; preserve it.)
    const words = [];
    if (/^\s/.test(text)) words.push("");
    const re = /\S+/g;
    let m;
    while (words.length <= 1200 && (m = re.exec(text))) words.push(m[0]);
    if (words.length > 1200) text = words.slice(0, 1200).join(" ");
    return text;
  } catch {
    return null;
  }
}

const ENTRY_FOOT = `<footer>
<p><a href="/">Antarctic Labs</a> · <a href="/tower-of-babel">Tower of Babel</a> · <a href="/tower-of-babel/library">Library</a> · <a href="/about">About</a> · <a href="/contact">Contact</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a> · <a href="/rights-and-sources">Rights &amp; Sources</a></p>
</footer>`;

function renderEntryHtml(record, description, opts = {}) {
  const canonical = entryUrl(record.artifact_id);
  const cap = displayTitleFor(record);
  const title = cap.capped
    ? `${cap.text} | Tower of Babel`
    : `${cap.text} — Read Free | Tower of Babel`;
  const metaDesc = metaDescriptionFor(record, description, !!opts.isIntroduction);
  const txt = textFileUrl(record);
  const creator = cleanCreator(record.creator);
  const byline = [creator, record.year]
    .filter((v) => v !== undefined && v !== null && v !== "")
    .join(" · ");

  const rows = [
    ["CREATOR", creator],
    ["YEAR", record.year],
    ["COLLECTION", record.collection],
    ["FORMAT", record.format],
    ["FILE SIZE", record.file_size],
    ["VERSION", record.version],
    ["LICENSE", record.license],
    [
      "RIGHTS",
      record.rights_status && String(record.rights_status).replace(/_/g, " "),
    ],
    ["SOURCE", record.source],
  ].filter(([, v]) => v !== undefined && v !== null && v !== "");

  const descParas = (description || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const jsonLd = bookJsonLd(record, description, canonical);

  const headInner = `<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(metaDesc)}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="canonical" href="${escapeHtml(canonical)}" />
<meta property="og:type" content="article" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(metaDesc)}" />
<meta property="og:url" content="${escapeHtml(canonical)}" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(metaDesc)}" />
${scholarMetaTags(record)}<script type="application/ld+json">${JSON.stringify(jsonLd).replace(
    /</g,
    "\\u003c"
  )}</script>
`;
  const bodyInner = `<nav aria-label="Breadcrumb">
<a href="/">Antarctic Labs</a> /
<a href="/tower-of-babel">Tower of Babel</a> /
<a href="/tower-of-babel/library">Library</a>${
    collectionLink(record)
      ? `
/ <a href="${collectionLink(record).path}">${collectionLink(record).name}</a>`
      : ""
  }
</nav>
<main>
<h1>${escapeHtml(cappedTitle(cap.base).text)}</h1>
${byline ? `<p>${escapeHtml(byline)}</p>` : ""}
<p>Read <em>${escapeHtml(cap.base)}</em>${
    creator ? ` by ${escapeHtml(creator)}` : ""
  }${
    record.year ? ` (${escapeHtml(record.year)})` : ""
  } in the Tower of Babel, a free online library of public-domain works preserved in clean, searchable text. No sign-up.${
    txt
      ? ` The full text is served as a plain-text file at a predictable URL, where text is present: <a href="${escapeHtml(
          txt
        )}">${escapeHtml(txt)}</a>.`
      : ""
  }</p>
${
  descParas.length
    ? `<section>
<h2>${opts.isIntroduction ? "Introduction" : "Description"}</h2>
${descParas.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
</section>`
    : ""
}
${relatedLinksHtml(record.artifact_id)}<section>
<h2>Catalog record</h2>
<table>
${rows
  .map(
    ([label, value]) =>
      `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(
        value
      )}</td></tr>`
  )
  .join("\n")}
</table>
${
  record.source_url
    ? `<p>Source: <a href="${escapeHtml(
        record.source_url
      )}" rel="noopener noreferrer">${escapeHtml(record.source_url)}</a></p>`
    : ""
}
</section>
<p><a href="/tower-of-babel/library">Browse the full library</a>${
    collectionLink(record)
      ? ` · <a href="${collectionLink(record).path}">Browse the ${collectionLink(record).name} collection</a>`
      : ""
  } · <a href="/tower-of-babel">About the Tower of Babel</a></p>
${
  opts.textOpening
    ? `<section>
<h2>Full text</h2>
<p>The opening of the work, from the library's hosted text:</p>
<pre style="white-space: pre-wrap; word-wrap: break-word; font-family: inherit;">${escapeHtml(
        opts.textOpening
      )}</pre>
<p><a href="${escapeHtml(txt)}">Read the complete text</a></p>
</section>`
    : ""
}
</main>
${ENTRY_FOOT}`;
  return {
    headInner,
    bodyInner,
    title,
    metaDesc,
    canonical,
    page: `<!doctype html>
<html lang="en">
<head>
${headInner}</head>
<body>
${bodyInner}
</body>
</html>
`,
  };
}

function notFoundHtml(id) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Unknown Artifact | Tower of Babel</title>
<meta name="robots" content="noindex, follow" />
<link rel="canonical" href="${SITE}/tower-of-babel/library" />
</head>
<body>
<main>
<h1>UNKNOWN ARTIFACT</h1>
<p>No artifact record exists for this id (${escapeHtml(id)}).</p>
<p><a href="/tower-of-babel/library">Back to the library</a></p>
</main>
</body>
</html>
`;
}

// --- Re-keyed id aliases (2026-11-21, growth program) -------------------
// Catalog rebuilds have re-keyed entries, stranding URLs Google already
// ranked: the CIA document Google recorded as cia-rdp04t00367... was
// re-keyed to cia-crest-cia-rdp04t00367... and the old URL 404'd
// (VERIFY-REPORT §4). When an id resolves to nothing, try the confirmed
// alias table (functions/_lib/id-aliases.js, from the 2026-11-21 churn
// audit) and the systematic re-key patterns the audit found. A candidate
// is used only after getRecordById verifies the record exists under it,
// and a data error never produces a redirect — the caller falls back to
// the plain 404 exactly as before.
function aliasCandidates(id) {
  const out = [];
  if (ID_ALIASES[id]) out.push(ID_ALIASES[id]);
  // CREST re-key: CIA reading-room ids gained a "cia-crest-" prefix in
  // front of the full old id (the whole cia-rdp* class; zero non-CREST
  // cia-rdp* ids remain in the catalog).
  if (id.startsWith("cia-") && !id.startsWith("cia-crest-")) {
    out.push(`cia-crest-${id}`);
  }
  // Gutenberg pg-suffix re-key: early book slugs carried the Gutenberg
  // number as a "-pg<N>" suffix; the rebuild moved it to an "<N>-"
  // prefix (46 confirmed pairs in the churn audit).
  const pg = id.match(/^(.+)-pg(\d+)$/);
  if (pg) out.push(`${pg[2]}-${pg[1]}`);
  return [...new Set(out)].filter((c) => c !== id);
}

async function aliasRedirect(id) {
  for (const cand of aliasCandidates(id)) {
    const found = await getRecordById(cand);
    if (found.state === "error") return null;
    if (found.state === "ok") {
      return new Response(null, {
        status: 301,
        headers: {
          Location: entryUrl(cand),
          "Cache-Control": "public, max-age=86400",
        },
      });
    }
  }
  return null;
}

// --- Shell composition (2026-12-06, shell-at-200 fix) -------------------
// Compose the rendered entry into the app's own shell page (the HTML
// context.next() serves for this route): the entry's title, description,
// canonical and social tags replace the shell's generic ones, the
// Scholar citation tags + Book JSON-LD join the head, and the rendered
// record body goes inside the shell's #root div. A browser boots the
// app over the content (createRoot replaces #root's children on
// mount); a reader without JavaScript — any crawler, listed or not —
// meets the real entry. The shell's generic <noscript> fallback block
// is dropped: the entry content supersedes it. Returns null when the
// shell does not have the expected shape, so the caller can fall back
// to the standalone rendered page (the pre-fix crawler response) —
// real content either way, never the bare shell for a found record.
function composeEntryPage(shellHtml, parts) {
  if (!shellHtml || !shellHtml.includes('<div id="root"></div>')) {
    return null;
  }
  let html = shellHtml;
  const swapAttr = (re, value) => {
    html = html.replace(re, (m, pre, post) => pre + escapeHtml(value) + post);
  };
  if (!/<title>[\s\S]*?<\/title>/.test(html)) return null;
  html = html.replace(
    /<title>[\s\S]*?<\/title>/,
    () => `<title>${escapeHtml(parts.title)}</title>`
  );
  swapAttr(/(<meta\s+name="description"\s+content=")[^"]*(")/, parts.metaDesc);
  swapAttr(/(<link\s+rel="canonical"\s+href=")[^"]*(")/, parts.canonical);
  swapAttr(/(<meta\s+property="og:type"\s+content=")[^"]*(")/, "article");
  swapAttr(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, parts.title);
  swapAttr(
    /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
    parts.metaDesc
  );
  swapAttr(/(<meta\s+property="og:url"\s+content=")[^"]*(")/, parts.canonical);
  swapAttr(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, parts.title);
  swapAttr(
    /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/,
    parts.metaDesc
  );
  // Scholar citation tags + Book JSON-LD: the tail of the rendered
  // head, from the first citation tag (or the JSON-LD script when the
  // record carries no Scholar fields) to the end of the head block.
  const head = parts.headInner;
  let at = head.indexOf('<meta name="citation_');
  if (at === -1) at = head.indexOf('<script type="application/ld+json">');
  if (at !== -1) {
    const extras = head.slice(at).trim();
    if (extras) html = html.replace("</head>", () => `${extras}\n</head>`);
  }
  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, "");
  html = html.replace(
    '<div id="root"></div>',
    () => `<div id="root">${parts.bodyInner}</div>`
  );
  return html;
}

export async function onRequest(context) {
  const { request, params, next } = context;
  const id = params && params.id ? String(params.id) : "";
  // Literal SPA routes under library/ are not entries.
  if (!id || id === "suggest" || id === "research") return next();

  const canonical = entryUrl(id);
  const cache = caches.default;
  const cacheKey = new Request(canonical, { method: "GET" });
  let hit = null;
  try {
    hit = await cache.match(cacheKey);
  } catch {
    // A Cache API failure reads as a miss: the render below can still
    // serve the request, and a cache hiccup must never 500 it (the
    // matching cache.put below is already .catch()-guarded).
  }
  if (hit) return hit;

  const found = await getRecordById(id);
  if (found.state === "error") {
    // Data unavailable — never error the request; the SPA shell is the
    // established fallback for every other failure mode on this site.
    return next();
  }
  if (found.state === "missing") {
    // An id verified absent from the catalog is a real 404 for
    // everyone (2026-11-03, AdSense fix), not an error screen at 200.
    const redir = await aliasRedirect(id);
    if (redir) return redir;
    const nf = new Response(notFoundHtml(id), {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    });
    context.waitUntil(cache.put(cacheKey, nf.clone()).catch(() => {}));
    return nf;
  }

  const override = await getDescriptionOverride(id);
  const description = override || found.record.description || "";
  const textOpening = await fetchTextOpening(found.record);
  const parts = renderEntryHtml(found.record, description, {
    isIntroduction: !!override,
    textOpening,
  });

  // Compose the record into the app shell so the initial HTML carries
  // the real entry for every agent (see composeEntryPage above). Any
  // failure in that step falls back to the standalone rendered page —
  // the response crawlers received before this fix — never the shell.
  let body = parts.page;
  try {
    const shellRes = await next();
    if (shellRes && shellRes.ok) {
      const composed = composeEntryPage(await shellRes.text(), parts);
      if (composed) body = composed;
    }
  } catch {
    // Shell unavailable — the standalone page still serves the record.
  }

  const res = new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
  context.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
  return res;
}
