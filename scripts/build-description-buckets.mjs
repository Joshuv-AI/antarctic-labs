#!/usr/bin/env node
// Build public/tower-description-buckets/<bucket>.json from the
// description sidecar shards in public/tower-descriptions/.
//
// Why (2026-11-29, Cloudflare CPU-escalation fix #1 — see
// research_notes/cloudflare-cpu-escalation-2026-11-29/DIAGNOSIS.md):
// getDescriptionOverride (functions/_lib/tower-catalog.js) fetched the
// sidecar shard keyed by the id's LAST 2 chars and scanned its text.
// The distribution is brutally skewed: digit-keyed shards run to
// ~4 MB while the median shard is ~2 KB, and the ids crawlers walk
// hardest (uslaw-*, arxiv-*, pmc-*) pile into the digit shards — so a
// cold entry render read ~0.3–4 MB of description text, the largest
// single body read on the cold path, on a route whose renders already
// sit at ~3–10 ms against the 10 ms free-plan CPU limit. This script
// re-splits the sidecar by an FNV-1a hash of the artifact id — the
// construction the entry-record buckets proved (build-entry-records
// .mjs) — sized for the sidecar's ~449 MB: mod 2048 gives ~218 KB
// average buckets. The lookup fetches one small bucket JSON instead;
// the last-2-chars shards stay published and remain the function's
// fallback if the bucket layer ever fails, so these files are an
// accelerator, never the only copy of the truth.
//
// Bucketing: FNV-1a 32-bit over the id exactly as stored, mod 2048,
// base36 padded to 3 chars — 8,192 possible buckets. EVERY bucket
// file is written (empty object when unused), like work-locate, so a
// fetched bucket is authoritative: an id absent from its bucket has
// no override. The key function MUST stay byte-identical to
// descBucketKey in functions/_lib/tower-catalog.js.
//
// The directory is held out of the Pages build by
// scripts/stage-deploy.mjs (20,000-file deploy cap) and read at
// request time from raw.githubusercontent.com, like entry-records.
//
// SOURCE SELECTION (measured 2026-11-29): the sidecar directory also
// carries ~607 RAW-keyed files (names with characters descShardKey
// sanitizes away, e.g. "0-.json" beside "0_.json") — leftovers of an
// earlier pipeline generation. Production reads ONLY the sanitized
// key files: getDescriptionOverride fetches exactly
// tower-descriptions/<descShardKey(id)>.json. The raw files hold no
// unique ids (measured: 0 raw-only ids) but 7,050 duplicate ids,
// 4,657 of them with DIFFERENT text than the keyed copy — dead data
// as far as every reader is concerned. This generator therefore
// reads only the keyed files (names matching /^[a-z0-9_]{2}\.json$/),
// which is exactly the dataset production serves today; the
// divergence is a pipeline inconsistency to fix at the source, not
// something a re-bucketing may silently adjudicate.
//
// FAILS LOUDLY (exit 1) when: a source shard is not a JSON object; an
// id appears in more than one keyed shard, or in a keyed shard whose
// name is not the id's descShardKey (misplaced); a value is not a
// string; the emitted id count differs from the source entry count;
// any single bucket file would exceed 5 MiB.
//
// PIPELINE RULE: rerun in the same push as any tower-descriptions
// change (every descriptions batch), alongside
// scripts/build-entry-records.mjs.
// Usage (site root):
//   node scripts/build-description-buckets.mjs
//     [--src public/tower-descriptions]
//     [--out public/tower-description-buckets]
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  readdirSync,
  rmSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const SRC = arg("src", "public/tower-descriptions");
const OUT = arg("out", "public/tower-description-buckets");

function fail(msg) {
  console.error(`build-description-buckets: FAIL: ${msg}`);
  process.exit(1);
}

const BUCKET_COUNT = 2048;

// FNV-1a 32-bit over the id exactly as stored, mod 2048, base36
// padded to 3 chars. MUST stay byte-identical to descBucketKey in
// functions/_lib/tower-catalog.js.
function descBucketKey(artifactId) {
  const s = String(artifactId || "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % BUCKET_COUNT).toString(36).padStart(3, "0");
}
const ALL_KEYS = Array.from({ length: BUCKET_COUNT }, (_, n) =>
  n.toString(36).padStart(3, "0")
);

// descShardKey's sanitized form, needed for source selection below.
// (The bucket key function itself is defined after this block; this
// is the last-2-chars key from tower-catalog.js, reproduced exactly.)
function sourceShardKey(artifactId) {
  const s = String(artifactId || "")
    .toLowerCase()
    .slice(-2)
    .replace(/[^a-z0-9]/g, "_");
  return (s + "__").slice(0, 2);
}

// --- shard list ------------------------------------------------------------
if (!existsSync(SRC)) fail(`src dir not found: ${SRC}`);
const allFiles = readdirSync(SRC).filter((f) => f.endsWith(".json"));
const shardFiles = allFiles
  .filter((f) => /^[a-z0-9_]{2}\.json$/.test(f))
  .sort();
if (!shardFiles.length) fail(`no keyed *.json shards in ${SRC}`);
const skippedFiles = allFiles.length - shardFiles.length;
if (skippedFiles) {
  console.log(
    `note: skipped ${skippedFiles} raw-keyed sidecar files (not production-readable; see header)`
  );
}

// --- pass 1: stream entries into per-bucket temp JSONL ---------------------
// Temp line: "<id>\t<json string value>". Buffers flush at ~8 KB per
// bucket so memory stays bounded regardless of sidecar size.
const TMP = join(OUT, ".tmp-buckets");
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync(OUT, { recursive: true });

const buffers = new Map();
const bufferBytes = new Map();
function emit(key, line) {
  let arr = buffers.get(key);
  if (!arr) {
    arr = [];
    buffers.set(key, arr);
    bufferBytes.set(key, 0);
  }
  arr.push(line);
  const n = bufferBytes.get(key) + line.length + 1;
  if (n >= 8192) {
    appendFileSync(join(TMP, key + ".jsonl"), arr.join("\n") + "\n");
    buffers.set(key, []);
    bufferBytes.set(key, 0);
  } else {
    bufferBytes.set(key, n);
  }
}

const seen = new Set();
let occurrences = 0;

for (const file of shardFiles) {
  const shard = JSON.parse(readFileSync(join(SRC, file), "utf8"));
  if (!shard || typeof shard !== "object" || Array.isArray(shard)) {
    fail(`${file} is not a JSON object`);
  }
  const stem = file.replace(/\.json$/, "");
  for (const [id, value] of Object.entries(shard)) {
    if (typeof value !== "string") {
      fail(`${file}: value for ${id} is not a string`);
    }
    if (sourceShardKey(id) !== stem) {
      fail(`${file}: id ${id} is misplaced (its key is ${sourceShardKey(id)})`);
    }
    if (seen.has(id)) {
      fail(`id ${id} appears in more than one keyed shard (${file})`);
    }
    seen.add(id);
    occurrences++;
    emit(descBucketKey(id), `${id}\t${JSON.stringify(value)}`);
  }
  console.log(`shard ${file}: cumulative occurrences ${occurrences}`);
}
for (const [key, arr] of buffers) {
  if (arr.length) appendFileSync(join(TMP, key + ".jsonl"), arr.join("\n") + "\n");
}
buffers.clear();

// --- pass 2: finalize every bucket (all 8,192, empty included) -------------
const bucketInfo = {};
let totalBytes = 0;
let largest = { key: null, bytes: 0, records: 0 };
let emitted = 0;
const hashLines = [];
const sizes = [];

for (const key of ALL_KEYS) {
  const tmpPath = join(TMP, key + ".jsonl");
  const byId = new Map();
  if (existsSync(tmpPath)) {
    const lines = readFileSync(tmpPath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      const tab = line.indexOf("\t");
      byId.set(line.slice(0, tab), JSON.parse(line.slice(tab + 1)));
    }
  }
  const obj = {};
  for (const id of [...byId.keys()].sort()) obj[id] = byId.get(id);
  const body = JSON.stringify(obj);
  const bytes = Buffer.byteLength(body);
  if (bytes > 5 * 1024 * 1024) {
    fail(`bucket ${key} is ${bytes} bytes — over the 5 MiB generator cap`);
  }
  writeFileSync(join(OUT, key + ".json"), body);
  const sha256 = createHash("sha256").update(body).digest("hex");
  bucketInfo[key] = { records: byId.size, bytes, sha256 };
  hashLines.push(`${key}:${sha256}`);
  totalBytes += bytes;
  emitted += byId.size;
  sizes.push(bytes);
  if (bytes > largest.bytes) largest = { key, bytes, records: byId.size };
}
rmSync(TMP, { recursive: true, force: true });

if (emitted !== occurrences) {
  fail(`emitted ids ${emitted} != source occurrences ${occurrences}`);
}
sizes.sort((a, b) => a - b);
const p99 = sizes[Math.floor(sizes.length * 0.99)];
const mean = Math.round(totalBytes / sizes.length);

const contentHash = createHash("sha256").update(hashLines.sort().join("\n")).digest("hex");
const manifestOut = {
  version: 1,
  source: "tower-descriptions",
  shard_count: shardFiles.length,
  entry_occurrences: occurrences,
  unique_entries: seen.size,
  bucket_count: Object.keys(bucketInfo).length,
  total_bytes: totalBytes,
  mean_bucket_bytes: mean,
  p99_bucket_bytes: p99,
  largest_bucket: largest,
  content_hash: contentHash,
  buckets: bucketInfo,
};
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifestOut, null, 1) + "\n");

console.log(
  `description-buckets: ${occurrences} entries -> ${manifestOut.bucket_count} bucket files, ` +
    `${totalBytes} bytes total, mean ${mean}, p99 ${p99}, ` +
    `largest ${largest.key}.json ${largest.bytes} bytes (${largest.records} records)`
);
