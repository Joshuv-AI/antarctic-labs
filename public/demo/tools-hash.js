/* ASSEMBLED from src/tools/hash-core.js + the File Hash Checker pane — do not edit the core section here; edit src/tools/hash-core.js and reassemble (same pattern as tools-morse.js, which is generated from src/tools/morse-core.js).
 * The bench hashes files entirely on-device; nothing is uploaded or persisted. */
'use strict';
// FILE HASH CORE (2026-12-30) — the File Hash Checker tool's engine.
// Environment-free (Node + browser), zero-dependency, fully offline:
// this file is the single source for BOTH the Node tests and the
// browser build served as public/tools-hash.js (assembled from this
// file + the pane code, the same pattern as morse-core.js ->
// tools-morse.js).
//
// Why pure JS for all three digests when WebCrypto covers SHA-256
// and SHA-1 natively? Two reasons. (1) WebCrypto has NO MD5, and the
// tool shows MD5 as a legacy compare target, so an in-tree MD5 was
// required regardless. (2) WebCrypto digests are one-shot — the
// whole file must sit in memory as one buffer. The bench's real
// workload is release packages in the hundreds of megabytes, so the
// pane streams files through these incremental hashers in chunks
// and never holds more than a chunk. The implementations below are
// written directly from the published specifications — MD5 is
// RFC 1321, SHA-1 and SHA-256 are FIPS 180-4 — and are verified in
// hash.test.js against the RFC/FIPS test vectors and against
// Node's crypto on chunked random input. No library code is bundled.

/* ---------------- shared helpers ---------------- */

function rotl(x, n) { return ((x << n) | (x >>> (32 - n))) | 0; }
function rotr(x, n) { return ((x >>> n) | (x << (32 - n))) | 0; }

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += (bytes[i] >>> 4).toString(16) + (bytes[i] & 15).toString(16);
  return out;
}
function wordsToHexBE(words) {
  const b = [];
  for (const w of words) b.push((w >>> 24) & 255, (w >>> 16) & 255, (w >>> 8) & 255, w & 255);
  return bytesToHex(b);
}
function wordsToHexLE(words) {
  const b = [];
  for (const w of words) b.push(w & 255, (w >>> 8) & 255, (w >>> 16) & 255, (w >>> 24) & 255);
  return bytesToHex(b);
}

// Incremental block hasher skeleton: buffers partial blocks, tracks
// total length, pads on digest. `processBlock(state, block, offset)`
// is supplied per algorithm; `finalWords(state)` returns the digest
// words in output order; `endian` is 'be' (SHA family) or 'le' (MD5)
// for the length field.
function makeHasher(initState, processBlock, endian) {
  const state = initState.slice();
  let buf = new Uint8Array(0);
  let total = 0;
  let done = false;
  function update(chunk) {
    if (done) throw new Error('hasher already digested');
    const data = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    total += data.length;
    let joined;
    if (buf.length) {
      joined = new Uint8Array(buf.length + data.length);
      joined.set(buf, 0); joined.set(data, buf.length);
    } else joined = data;
    let off = 0;
    while (joined.length - off >= 64) { processBlock(state, joined, off); off += 64; }
    buf = joined.slice(off);
    return api;
  }
  function digestBytes() {
    if (done) throw new Error('hasher already digested');
    done = true;
    const bitLenLo = (total << 3) >>> 0;
    const bitLenHi = Math.floor(total / 0x20000000) >>> 0; // total bits / 2^32
    const padLen = (buf.length < 56 ? 56 : 120) - buf.length;
    const tail = new Uint8Array(buf.length + padLen + 8);
    tail.set(buf, 0);
    tail[buf.length] = 0x80;
    const dv = new DataView(tail.buffer);
    if (endian === 'be') { dv.setUint32(tail.length - 4, bitLenLo); dv.setUint32(tail.length - 8, bitLenHi); }
    else { dv.setUint32(tail.length - 8, bitLenLo, true); dv.setUint32(tail.length - 4, bitLenHi, true); }
    for (let off = 0; off < tail.length; off += 64) processBlock(state, tail, off);
    return state;
  }
  const api = { update, _digestWords: digestBytes };
  return api;
}

/* ---------------- MD5 (RFC 1321) ---------------- */

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = [];
for (let i = 0; i < 64; i++) MD5_K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));

function md5Block(s, block, off) {
  const m = [];
  for (let i = 0; i < 16; i++) {
    m.push(block[off + i * 4] | (block[off + i * 4 + 1] << 8) | (block[off + i * 4 + 2] << 16) | (block[off + i * 4 + 3] << 24));
  }
  let a = s[0], b = s[1], c = s[2], d = s[3];
  for (let i = 0; i < 64; i++) {
    let f, g;
    if (i < 16) { f = (b & c) | (~b & d); g = i; }
    else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
    else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
    else { f = c ^ (b | ~d); g = (7 * i) % 16; }
    const tmp = d;
    d = c; c = b;
    b = (b + rotl((a + f + MD5_K[i] + m[g]) | 0, MD5_S[i])) | 0;
    a = tmp;
  }
  s[0] = (s[0] + a) | 0; s[1] = (s[1] + b) | 0; s[2] = (s[2] + c) | 0; s[3] = (s[3] + d) | 0;
}
function createMd5() {
  const h = makeHasher([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476], md5Block, 'le');
  return { update: h.update, digestHex() { return wordsToHexLE(h._digestWords()); } };
}

/* ---------------- SHA-1 (FIPS 180-4) ---------------- */

function sha1Block(s, block, off) {
  const w = new Int32Array(80);
  for (let i = 0; i < 16; i++) {
    w[i] = (block[off + i * 4] << 24) | (block[off + i * 4 + 1] << 16) | (block[off + i * 4 + 2] << 8) | block[off + i * 4 + 3];
  }
  for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
  let a = s[0], b = s[1], c = s[2], d = s[3], e = s[4];
  for (let i = 0; i < 80; i++) {
    let f, k;
    if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
    else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
    else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
    else { f = b ^ c ^ d; k = 0xca62c1d6; }
    const tmp = (rotl(a, 5) + f + e + k + w[i]) | 0;
    e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
  }
  s[0] = (s[0] + a) | 0; s[1] = (s[1] + b) | 0; s[2] = (s[2] + c) | 0; s[3] = (s[3] + d) | 0; s[4] = (s[4] + e) | 0;
}
function createSha1() {
  const h = makeHasher([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], sha1Block, 'be');
  return { update: h.update, digestHex() { return wordsToHexBE(h._digestWords()); } };
}

/* ---------------- SHA-256 (FIPS 180-4) ---------------- */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Block(s, block, off) {
  const w = new Int32Array(64);
  for (let i = 0; i < 16; i++) {
    w[i] = (block[off + i * 4] << 24) | (block[off + i * 4 + 1] << 16) | (block[off + i * 4 + 2] << 8) | block[off + i * 4 + 3];
  }
  for (let i = 16; i < 64; i++) {
    const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
    const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = s[0], b = s[1], c = s[2], d = s[3], e = s[4], f = s[5], g = s[6], h = s[7];
  for (let i = 0; i < 64; i++) {
    const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) | 0;
    const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  s[0] = (s[0] + a) | 0; s[1] = (s[1] + b) | 0; s[2] = (s[2] + c) | 0; s[3] = (s[3] + d) | 0;
  s[4] = (s[4] + e) | 0; s[5] = (s[5] + f) | 0; s[6] = (s[6] + g) | 0; s[7] = (s[7] + h) | 0;
}
function createSha256() {
  const h = makeHasher(
    [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19],
    sha256Block, 'be');
  return { update: h.update, digestHex() { return wordsToHexBE(h._digestWords()); } };
}

/* ---------------- public surface ---------------- */

const ALGOS = {
  sha256: { label: 'SHA-256', hexLen: 64, legacy: false, create: createSha256 },
  sha1: { label: 'SHA-1', hexLen: 40, legacy: true, create: createSha1 },
  md5: { label: 'MD5', hexLen: 32, legacy: true, create: createMd5 },
};

function createHasher(algo) {
  const a = ALGOS[algo];
  if (!a) throw new Error('unknown hash algorithm: ' + algo);
  return a.create();
}
// One-shot convenience: hashHex('sha256', uint8array) -> hex string.
function hashHex(algo, data) {
  const h = createHasher(algo);
  h.update(data);
  return h.digestHex();
}
// Hash all three digests in one pass over the chunks (array or
// iterable of Uint8Array) — the bench streams a file through once.
function hashAll(chunks) {
  const hs = { sha256: createSha256(), sha1: createSha1(), md5: createMd5() };
  for (const c of chunks) { hs.sha256.update(c); hs.sha1.update(c); hs.md5.update(c); }
  return { sha256: hs.sha256.digestHex(), sha1: hs.sha1.digestHex(), md5: hs.md5.digestHex() };
}

// Normalise a pasted hash: strip whitespace and an optional 0x
// prefix, lowercase. Returns '' for empty input.
function normalizeHashInput(str) {
  return String(str == null ? '' : str).replace(/\s+/g, '').replace(/^0x/i, '').toLowerCase();
}
// Classify a pasted hash by shape. { algo, hex } when it is clean
// hex of a known digest length; { error } naming the problem
// otherwise — never a silent guess.
function classifyHash(str) {
  const hex = normalizeHashInput(str);
  if (!hex) return { error: 'empty' };
  if (!/^[0-9a-f]+$/.test(hex)) return { error: 'not-hex', hex };
  for (const key of Object.keys(ALGOS)) if (hex.length === ALGOS[key].hexLen) return { algo: key, hex };
  return { error: 'bad-length', hex, length: hex.length };
}
// The verdict for one file's digest set against the compare field.
// state: 'empty' (nothing pasted) | 'invalid' (paste is not a
// usable hash; `error` says why) | 'match' | 'mismatch'. The
// comparison runs against whichever digest the pasted length names,
// and the result says which — a verdict never speaks about a
// different algorithm than the one compared.
function compareVerdict(digests, pasted) {
  const c = classifyHash(pasted);
  if (c.error === 'empty') return { state: 'empty' };
  if (c.error) return { state: 'invalid', error: c.error, length: c.length || 0 };
  const actual = digests && digests[c.algo];
  if (!actual) return { state: 'invalid', error: 'no-digest', algo: c.algo };
  return { state: actual.toLowerCase() === c.hex ? 'match' : 'mismatch', algo: c.algo };
}

// Bench-row truncation: head + tail with the middle elided, so two
// rows can be eyeballed against each other without the full string.
function truncateHash(hex, head, tail) {
  const s = String(hex || '');
  const h = head || 12, t = tail || 6;
  if (s.length <= h + t + 1) return s;
  return s.slice(0, h) + '…' + s.slice(s.length - t);
}

// "376,823,494 B · 359.3 MiB" — exact bytes first, human second.
function formatBytes(n) {
  const v = Number(n) || 0;
  const exact = String(Math.floor(Math.abs(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' B';
  if (v < 1024) return exact;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let x = v, u = -1;
  while (x >= 1024 && u < units.length - 1) { x /= 1024; u++; }
  return exact + ' · ' + (x >= 100 ? Math.round(x) : x.toFixed(1)) + ' ' + units[u];
}

const HashCore = {
  ALGOS, createHasher, hashHex, hashAll,
  normalizeHashInput, classifyHash, compareVerdict,
  truncateHash, formatBytes,
};
if (typeof module !== 'undefined' && module.exports) module.exports = HashCore;
if (typeof window !== 'undefined') window.CIHashCore = HashCore;

/* ---------- File Hash Checker pane (Infrastructure; fully on-device) ----------
 * Pane form: Option B "The Bench" — the operator's pick, 2026-12-30
 * (hash-options-2026-12-30.md). A bench of up to five files, one
 * compare field applied to the selected row, MATCH / NO MATCH
 * verdict. Files are streamed through the hashers in chunks on this
 * device — nothing is uploaded, nothing is persisted; closing the
 * pane clears the bench. BASE-only: there is no AI tier.
 * Mount hook: window.CIHashPane(pane) — the integration pass wires
 * this into the tools.js pane dispatch (see wiring-hash.md). */
(function () {
  'use strict';

  var MAX_FILES = 5;
  var CHUNK = 4 * 1024 * 1024;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function mountHashPane(pane) {
    var core = window.CIHashCore;
    if (!core) {
      pane.innerHTML = '<p class="tools-note">The hash core did not load — the checker cannot run. Nothing was uploaded or stored.</p>';
      return;
    }
    var st = { files: [], selectedId: null, compare: '', seq: 0 };
    var hashChain = Promise.resolve(); // files hash one at a time

    pane.innerHTML =
      '<p class="tools-note">Drop files and their hashes are computed <b>on this device</b> — nothing is uploaded, ' +
      'nothing is stored. <b>SHA-256</b> is the hash to trust; SHA-1 and MD5 ride along as legacy compare targets only, ' +
      'labelled weak wherever they appear. Paste a published hash below the bench to check the selected file against it.</p>' +
      '<div class="tzh-drop" id="tzh-drop" role="button" tabindex="0" aria-label="Add files to the bench">' +
        '<span class="tzh-drop-main">DROP FILES HERE OR CLICK TO CHOOSE</span>' +
        '<span class="tzh-drop-sub">Hashed as they land · memory only · bench holds ' + MAX_FILES + ' files</span>' +
      '</div>' +
      '<input type="file" id="tzh-input" multiple hidden>' +
      '<div class="tzh-refusal" id="tzh-refusal"></div>' +
      '<div class="tzh-bench" id="tzh-bench"></div>' +
      '<div class="tzh-detail" id="tzh-detail"></div>' +
      '<div class="tzh-compare">' +
        '<label class="tzh-compare-cap" id="tzh-compare-cap" for="tzh-compare-input">COMPARE</label>' +
        '<input type="text" class="tools-input tzh-compare-input" id="tzh-compare-input" ' +
          'placeholder="Paste the published hash — SHA-256 (64), SHA-1 (40) or MD5 (32) hex characters" spellcheck="false" autocomplete="off">' +
        '<div class="tzh-verdict" id="tzh-verdict"></div>' +
      '</div>' +
      '<p class="tzh-foot">Closing this pane clears the bench — the hashes live only while you are looking at them.</p>';

    var dropEl = pane.querySelector('#tzh-drop');
    var inputEl = pane.querySelector('#tzh-input');
    var refusalEl = pane.querySelector('#tzh-refusal');
    var benchEl = pane.querySelector('#tzh-bench');
    var detailEl = pane.querySelector('#tzh-detail');
    var compareCap = pane.querySelector('#tzh-compare-cap');
    var compareEl = pane.querySelector('#tzh-compare-input');
    var verdictEl = pane.querySelector('#tzh-verdict');

    /* ---------- file intake + streaming hash ---------- */
    function addFiles(fileList) {
      var refusal = '';
      var added = 0;
      for (var i = 0; i < fileList.length; i++) {
        var f = fileList[i];
        if (st.files.length >= MAX_FILES) {
          refusal = 'The bench holds ' + MAX_FILES + ' files — ' + f.name + ' was not added. Remove a row to make room.';
          continue;
        }
        var entry = {
          id: ++st.seq, name: f.name, size: f.size, file: f,
          status: 'hashing', read: 0, digests: null, error: null,
        };
        st.files.push(entry);
        if (!st.selectedId) st.selectedId = entry.id;
        added++;
        queueHash(entry);
      }
      if (refusal) refusalEl.textContent = refusal;
      else if (added) refusalEl.textContent = '';
      render();
    }
    function queueHash(entry) {
      hashChain = hashChain.then(function () { return hashEntry(entry); }).catch(function () {});
    }
    async function hashEntry(entry) {
      var hs = { sha256: core.createHasher('sha256'), sha1: core.createHasher('sha1'), md5: core.createHasher('md5') };
      try {
        var off = 0;
        while (off < entry.file.size) {
          if (st.files.indexOf(entry) === -1) return; // removed mid-hash
          var slice = entry.file.slice(off, Math.min(off + CHUNK, entry.file.size));
          var buf = new Uint8Array(await slice.arrayBuffer());
          hs.sha256.update(buf); hs.sha1.update(buf); hs.md5.update(buf);
          off += buf.length;
          entry.read = off;
          renderBench();
        }
        if (entry.file.size === 0) { /* zero-byte file: no chunks, digests of empty input */ }
        entry.digests = { sha256: hs.sha256.digestHex(), sha1: hs.sha1.digestHex(), md5: hs.md5.digestHex() };
        entry.status = 'hashed';
      } catch (e) {
        entry.status = 'error';
        entry.error = 'Could not read this file: ' + (e && e.message ? e.message : 'read failed');
      }
      render();
    }
    function removeFile(id) {
      st.files = st.files.filter(function (e) { return e.id !== id; });
      if (st.selectedId === id) st.selectedId = st.files.length ? st.files[0].id : null;
      refusalEl.textContent = '';
      render();
    }
    function selected() {
      for (var i = 0; i < st.files.length; i++) if (st.files[i].id === st.selectedId) return st.files[i];
      return null;
    }

    /* ---------- rendering ---------- */
    function statusChip(e) {
      if (e.status === 'hashing') return '<span class="tzh-chip busy">HASHING · ' + Math.floor(100 * (e.size ? e.read / e.size : 1)) + '%</span>';
      if (e.status === 'error') return '<span class="tzh-chip bad">ERROR</span>';
      if (e.id === st.selectedId) return '<span class="tzh-chip sel">SELECTED</span>';
      return '<span class="tzh-chip">HASHED</span>';
    }
    function renderBench() {
      if (!st.files.length) {
        benchEl.innerHTML = '<div class="tzh-empty">No files yet — drop one and its hashes are computed here, on this device.</div>';
        return;
      }
      benchEl.innerHTML = st.files.map(function (e) {
        var hashCell = e.digests
          ? '<span class="tzh-rowhash">' + esc(core.truncateHash(e.digests.sha256)) + '</span>'
          : (e.status === 'error'
            ? '<span class="tzh-rowerr">' + esc(e.error) + '</span>'
            : '<span class="tzh-rowdim">hashing…</span>');
        return '<div class="tzh-row' + (e.id === st.selectedId ? ' sel' : '') + '" data-id="' + e.id + '">' +
          '<span class="tzh-rowmain"><span class="tzh-rowname">' + esc(e.name) + '</span>' +
          '<span class="tzh-rowsize">' + esc(core.formatBytes(e.size)) + '</span></span>' +
          hashCell +
          '<button type="button" class="tools-btn tzh-rowcopy" data-copy-row="' + e.id + '"' +
            (e.digests ? '' : ' disabled') + '>COPY</button>' +
          statusChip(e) +
          '<button type="button" class="tzh-rowx" data-remove="' + e.id + '" aria-label="Remove ' + esc(e.name) + '">✕</button>' +
        '</div>';
      }).join('');
    }
    function hashRow(label, hex, legacy) {
      return '<div class="tzh-hrow' + (legacy ? ' legacy' : '') + '">' +
        '<span class="tzh-hlabel">' + label + (legacy ? ' <span class="tzh-weak">LEGACY · WEAK — COMPARE ONLY</span>' : '') + '</span>' +
        '<span class="tzh-hval">' + esc(hex) + '</span>' +
        '<button type="button" class="tools-btn tzh-hcopy" data-copy-val="' + esc(hex) + '">COPY</button>' +
      '</div>';
    }
    function renderDetail() {
      var e = selected();
      if (!e || !e.digests) { detailEl.innerHTML = ''; return; }
      detailEl.innerHTML =
        '<div class="tzh-detail-cap">FULL HASHES — ' + esc(e.name) + '</div>' +
        hashRow('SHA-256', e.digests.sha256, false) +
        hashRow('SHA-1', e.digests.sha1, true) +
        hashRow('MD5', e.digests.md5, true);
    }
    function renderCompare() {
      var e = selected();
      compareCap.textContent = e ? 'COMPARE — APPLIED TO ' + e.name.toUpperCase() : 'COMPARE';
      if (!e) { verdictEl.innerHTML = ''; return; }
      if (!e.digests) {
        verdictEl.innerHTML = '<span class="tzh-vnote">' + (e.status === 'error'
          ? 'This file could not be hashed, so there is nothing to compare against.'
          : 'Hashing… the verdict lands when the selected file is done.') + '</span>';
        return;
      }
      var v = core.compareVerdict(e.digests, st.compare);
      if (v.state === 'empty') {
        verdictEl.innerHTML = '<span class="tzh-vnote">Paste a published hash to check it against the selected file\u2019s SHA-256.</span>';
      } else if (v.state === 'invalid') {
        var why = v.error === 'not-hex'
          ? 'That is not a hash — it contains characters outside 0–9 and a–f.'
          : v.error === 'bad-length'
            ? 'That is ' + v.length + ' hex characters — a full hash is 64 (SHA-256), 40 (SHA-1) or 32 (MD5). Nothing was compared.'
            : 'That paste could not be compared.';
        verdictEl.innerHTML = '<span class="tzh-vnote warn">' + esc(why) + '</span>';
      } else if (v.state === 'match') {
        verdictEl.innerHTML = '<span class="tzh-vchip match">✓ MATCH</span>' +
          '<span class="tzh-vtext">The selected file\u2019s ' + core.ALGOS[v.algo].label + ' matches the pasted hash — this copy is the file that was published.' +
          (core.ALGOS[v.algo].legacy ? ' Note: ' + core.ALGOS[v.algo].label + ' is a weak legacy hash — a match is a sanity check, not proof.' : '') + '</span>';
      } else {
        verdictEl.innerHTML = '<span class="tzh-vchip nomatch">✕ NO MATCH</span>' +
          '<span class="tzh-vtext">The selected file\u2019s ' + core.ALGOS[v.algo].label + ' does not match the pasted hash — this copy differs from the file that hash was published for.</span>';
      }
    }
    function render() { renderBench(); renderDetail(); renderCompare(); }

    /* ---------- copy ---------- */
    function copyText(text, btn) {
      function done() {
        if (!btn) return;
        var old = btn.textContent;
        btn.textContent = 'COPIED';
        setTimeout(function () { btn.textContent = old; }, 1200);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, done);
      } else {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        done();
      }
    }

    /* ---------- events ---------- */
    dropEl.addEventListener('click', function () { inputEl.click(); });
    dropEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); inputEl.click(); }
    });
    inputEl.addEventListener('change', function () {
      if (inputEl.files && inputEl.files.length) addFiles(inputEl.files);
      inputEl.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (name) {
      dropEl.addEventListener(name, function (ev) { ev.preventDefault(); dropEl.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      dropEl.addEventListener(name, function (ev) { ev.preventDefault(); dropEl.classList.remove('over'); });
    });
    dropEl.addEventListener('drop', function (ev) {
      var files = ev.dataTransfer && ev.dataTransfer.files;
      if (files && files.length) addFiles(files);
    });
    benchEl.addEventListener('click', function (ev) {
      var rm = ev.target.closest('[data-remove]');
      if (rm) { removeFile(Number(rm.getAttribute('data-remove'))); return; }
      var cp = ev.target.closest('[data-copy-row]');
      if (cp) {
        var id = Number(cp.getAttribute('data-copy-row'));
        for (var i = 0; i < st.files.length; i++) {
          if (st.files[i].id === id && st.files[i].digests) copyText(st.files[i].digests.sha256, cp);
        }
        return;
      }
      var row = ev.target.closest('.tzh-row');
      if (row) { st.selectedId = Number(row.getAttribute('data-id')); render(); }
    });
    detailEl.addEventListener('click', function (ev) {
      var cp = ev.target.closest('[data-copy-val]');
      if (cp) copyText(cp.getAttribute('data-copy-val'), cp);
    });
    compareEl.addEventListener('input', function () {
      st.compare = compareEl.value;
      renderCompare();
    });

    render();
  }

  window.CIHashPane = mountHashPane;
})();
