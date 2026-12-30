/* GENERATED from src/tools/strip-core.js — do not edit here.
 * Browser build of the metadata stripper core: the stripper runs
 * entirely on-device; the photo never leaves the user's machine. */
'use strict';
// METADATA STRIPPER CORE (teardown §2.3) — segment rebuild, the
// same approach Revern uses: the cleaned file is rebuilt from only
// the parts needed to draw the picture, WITHOUT re-compression, and
// then re-scanned to prove nothing is left. Removes: GPS + EXIF,
// device/serial data, timestamps, XMP/IPTC, C2PA credentials,
// comments, embedded thumbnails, AI-generation prompt blocks
// (they live in text segments), and trailing data after image end.
//
// This file is deliberately environment-free (Uint8Array/DataView
// only, no Node APIs): it is the single source for BOTH the server
// module (src/tools/strip.js) and the browser build served as
// public/tools-strip.js — the stripper's real home is the user's
// browser, where the photo never leaves the device at all.

function sniff(u8) {
  if (!u8 || u8.length < 4) return null;
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'png';
  if (u8.length >= 12 && latin(u8, 0, 4) === 'RIFF' && latin(u8, 8, 12) === 'WEBP') return 'webp';
  if (latin(u8, 0, 3) === 'GIF') return 'gif';
  if (u8.length >= 12 && latin(u8, 4, 8) === 'ftyp') {
    const brand = latin(u8, 8, 12);
    if (/^(heic|heix|hevc|mif1|msf1)/.test(brand)) return 'heic';
    if (/^(avif|avis)/.test(brand)) return 'avif';
    return 'bmff';
  }
  return null;
}
function latin(u8, a, b) { let s = ''; for (let i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
function concat(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ---- metadata segment scanner (shared by strip + verify) ----
// Returns human-readable descriptors of every metadata-bearing
// segment present. The verify step is: scan the OUTPUT and require
// this list to be empty.
function scanMetadata(u8, kind) {
  const found = [];
  if (kind === 'jpeg') {
    let pos = 2;
    while (pos + 4 <= u8.length) {
      if (u8[pos] !== 0xff) break;
      const m = u8[pos + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = (u8[pos + 2] << 8) | u8[pos + 3];
      if (len < 2 || pos + 2 + len > u8.length) break;
      const seg = u8.subarray(pos + 4, pos + 2 + len);
      if (m === 0xe1) found.push(latin(seg, 0, 4) === 'Exif' ? 'EXIF (APP1)' : latin(seg, 0, 28).includes('xap') || latin(seg, 0, 28).includes('xmp') ? 'XMP (APP1)' : 'APP1 data');
      else if (m === 0xeb) found.push('C2PA / JUMBF (APP11)');
      else if (m === 0xed) found.push('Photoshop / IPTC (APP13)');
      else if (m === 0xfe) found.push('Comment (COM)');
      else if (m === 0xe0 && latin(seg, 0, 4) === 'JFXX') found.push('Embedded thumbnail (APP0/JFXX)');
      else if (m >= 0xe3 && m <= 0xea) found.push('APP' + (m - 0xe0) + ' segment');
      else if (m === 0xec) found.push('APP12 segment');
      pos += 2 + len;
    }
    // trailing data after EOI
    const tail = trailingAfterEoi(u8);
    if (tail > 0) found.push(`Trailing data after end of image (${tail} bytes)`);
  } else if (kind === 'png') {
    let pos = 8;
    while (pos + 8 <= u8.length) {
      const len = u8[pos] * 0x1000000 + (u8[pos + 1] << 16) + (u8[pos + 2] << 8) + u8[pos + 3];
      const type = latin(u8, pos + 4, pos + 8);
      if (['tEXt', 'zTXt', 'iTXt'].includes(type)) found.push(`PNG text chunk (${type})`);
      else if (type === 'eXIf') found.push('EXIF chunk (eXIf)');
      else if (type === 'tIME') found.push('PNG timestamp (tIME)');
      else if (type === 'caBX') found.push('C2PA (caBX)');
      pos += 12 + len;
      if (type === 'IEND') break;
    }
  } else if (kind === 'webp') {
    let pos = 12;
    while (pos + 8 <= u8.length) {
      const type = latin(u8, pos, pos + 4);
      const len = u8[pos + 4] | (u8[pos + 5] << 8) | (u8[pos + 6] << 16) | (u8[pos + 7] << 24);
      if (type === 'EXIF') found.push('EXIF chunk');
      else if (type === 'XMP ') found.push('XMP chunk');
      pos += 8 + len + (len % 2);
    }
  } else if (kind === 'gif') {
    if (gifHasMetadata(u8)) found.push('GIF comment / XMP / plain-text extension');
  }
  return found;
}
function trailingAfterEoi(u8) {
  // In entropy-coded data 0xFF is always stuffed (FF00) or a restart
  // marker (FFD0–D7), so the first bare FFD9 after SOS is the EOI.
  for (let i = 2; i + 1 < u8.length; i++) {
    if (u8[i] === 0xff && u8[i + 1] === 0xd9) return u8.length - (i + 2);
  }
  return 0;
}
function gifBlocks(u8) {
  // Yields [start, end, kind] for top-level GIF blocks after the
  // header + logical screen descriptor (+ global colour table).
  const blocks = [];
  let pos = 13;
  if (u8[10] & 0x80) pos += 3 * Math.pow(2, (u8[10] & 0x07) + 1);
  const subBlocksEnd = p => { while (p < u8.length) { const n = u8[p]; p += 1 + n; if (n === 0) break; } return p; };
  while (pos < u8.length) {
    const b = u8[pos];
    if (b === 0x3b) { blocks.push([pos, pos + 1, 'trailer']); break; }
    if (b === 0x21) {
      const label = u8[pos + 1];
      let end;
      if (label === 0xf9) end = pos + 8;                        // graphic control ext: introducer+label+size+4 data+terminator = 8 bytes
      else if (label === 0xff) end = subBlocksEnd(pos + 2 + 1 + u8[pos + 2]); // app ext: block-size byte + id, then sub-blocks
      else end = subBlocksEnd(pos + 2);
      blocks.push([pos, end, label === 0xfe ? 'comment' : label === 0x01 ? 'plaintext' : label === 0xff ? 'app' : 'ext']);
      pos = end;
    } else if (b === 0x2c) {
      let p = pos + 10;
      if (u8[pos + 9] & 0x80) p += 3 * Math.pow(2, (u8[pos + 9] & 0x07) + 1);
      p += 1; // LZW minimum code size
      p = subBlocksEnd(p);
      blocks.push([pos, p, 'image']);
      pos = p;
    } else break;
  }
  return blocks;
}
function gifHasMetadata(u8) {
  try {
    for (const [s, e, kind] of gifBlocks(u8)) {
      if (kind === 'comment' || kind === 'plaintext') return true;
      if (kind === 'app' && latin(u8, s + 3, s + 11) === 'XMP Data') return true;
    }
  } catch { /* malformed: not our problem here */ }
  return false;
}

// ---- strippers ----

function stripJpeg(u8) {
  const parts = [u8.subarray(0, 2)];
  const removed = [];
  let pos = 2;
  while (pos + 4 <= u8.length) {
    if (u8[pos] !== 0xff) break;
    const m = u8[pos + 1];
    if (m === 0xd9) { parts.push(u8.subarray(pos, pos + 2)); pos += 2; break; }
    if (m === 0xda) { // SOS: copy scan data through EOI, drop any tail
      let end = u8.length;
      for (let i = pos + 2; i + 1 < u8.length; i++) { if (u8[i] === 0xff && u8[i + 1] === 0xd9) { end = i + 2; break; } }
      parts.push(u8.subarray(pos, end));
      if (end < u8.length) removed.push(`Trailing data after end of image (${u8.length - end} bytes)`);
      pos = end;
      break;
    }
    const len = (u8[pos + 2] << 8) | u8[pos + 3];
    if (len < 2 || pos + 2 + len > u8.length) break;
    const segEnd = pos + 2 + len;
    const seg = u8.subarray(pos + 4, segEnd);
    let keep = true, label = null;
    if (m === 0xe1) { keep = false; label = latin(seg, 0, 4) === 'Exif' ? 'EXIF (APP1)' : 'XMP / APP1 data'; }
    else if (m === 0xeb) { keep = false; label = 'C2PA / JUMBF (APP11)'; }
    else if (m === 0xed) { keep = false; label = 'Photoshop / IPTC (APP13)'; }
    else if (m === 0xfe) { keep = false; label = 'Comment (COM)'; }
    else if (m === 0xec) { keep = false; label = 'APP12 segment'; }
    else if (m >= 0xe3 && m <= 0xea) { keep = false; label = 'APP' + (m - 0xe0) + ' segment'; }
    else if (m === 0xe0 && latin(seg, 0, 4) === 'JFXX') { keep = false; label = 'Embedded thumbnail (APP0/JFXX)'; }
    else if (m === 0xe2 && latin(seg, 0, 11) !== 'ICC_PROFILE') { keep = false; label = 'APP2 data (non-ICC)'; }
    if (keep) parts.push(u8.subarray(pos, segEnd)); else removed.push(label);
    pos = segEnd;
  }
  return { out: concat(parts), removed };
}

function stripPng(u8) {
  const parts = [u8.subarray(0, 8)];
  const removed = [];
  let pos = 8;
  while (pos + 8 <= u8.length) {
    const len = u8[pos] * 0x1000000 + (u8[pos + 1] << 16) + (u8[pos + 2] << 8) + u8[pos + 3];
    const type = latin(u8, pos + 4, pos + 8);
    const end = pos + 12 + len;
    if (end > u8.length) break;
    let keep = true, label = null;
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      keep = false;
      let kw = '';
      if (type !== 'zTXt' || true) { const d = u8.subarray(pos + 8, pos + 8 + Math.min(len, 80)); let s = ''; for (const c of d) { if (c === 0) break; s += String.fromCharCode(c); } kw = s; }
      label = `PNG text chunk (${type}${kw ? ': ' + kw : ''})`;
    }
    else if (type === 'eXIf') { keep = false; label = 'EXIF chunk (eXIf)'; }
    else if (type === 'tIME') { keep = false; label = 'PNG timestamp (tIME)'; }
    else if (type === 'caBX') { keep = false; label = 'C2PA (caBX)'; }
    if (keep) parts.push(u8.subarray(pos, end)); else removed.push(label);
    pos = end;
    if (type === 'IEND') break;
  }
  return { out: concat(parts), removed };
}

function stripWebp(u8) {
  const parts = [];
  const removed = [];
  const head = u8.subarray(0, 12).slice();
  parts.push(head);
  let pos = 12;
  while (pos + 8 <= u8.length) {
    const type = latin(u8, pos, pos + 4);
    const len = u8[pos + 4] | (u8[pos + 5] << 8) | (u8[pos + 6] << 16) | (u8[pos + 7] * 0x1000000);
    const end = pos + 8 + len + (len % 2);
    if (end > u8.length) break;
    if (type === 'EXIF') removed.push('EXIF chunk');
    else if (type === 'XMP ') removed.push('XMP chunk');
    else if (type === 'VP8X') {
      const chunk = u8.subarray(pos, end).slice();
      chunk[8] &= ~(0x08 | 0x04); // clear EXIF + XMP feature flags
      parts.push(chunk);
    } else parts.push(u8.subarray(pos, end));
    pos = end;
  }
  const out = concat(parts);
  const size = out.length - 8;
  out[4] = size & 0xff; out[5] = (size >> 8) & 0xff; out[6] = (size >> 16) & 0xff; out[7] = (size >> 24) & 0xff;
  return { out, removed };
}

function stripGif(u8) {
  const blocks = gifBlocks(u8);
  if (!blocks.length) return { out: u8, removed: [] };
  const removed = [];
  const parts = [u8.subarray(0, blocks[0][0])];
  for (const [s, e, kind] of blocks) {
    if (kind === 'comment') { removed.push('GIF comment extension'); continue; }
    if (kind === 'plaintext') { removed.push('GIF plain-text extension'); continue; }
    if (kind === 'app' && latin(u8, s + 3, s + 11) === 'XMP Data') { removed.push('GIF XMP extension'); continue; }
    parts.push(u8.subarray(s, e));
  }
  return { out: concat(parts), removed };
}

function strip(u8) {
  const kind = sniff(u8);
  if (!kind) return { ok: false, supported: false, kind: null, error: 'unrecognized file type — the stripper handles JPEG, PNG, WebP and GIF' };
  if (kind === 'heic' || kind === 'avif' || kind === 'bmff') {
    return { ok: false, supported: false, kind, error: `${kind.toUpperCase()} metadata lives in ISO box structures that a segment rebuild cannot safely rewrite in this build — reported honestly rather than half-stripped` };
  }
  const fn = { jpeg: stripJpeg, png: stripPng, webp: stripWebp, gif: stripGif }[kind];
  const before = scanMetadata(u8, kind);
  const { out, removed } = fn(u8);
  const remaining = scanMetadata(out, kind);
  return {
    ok: true, supported: true, kind, out,
    removed, remaining,
    verified: remaining.length === 0,
    sizeBefore: u8.length, sizeAfter: out.length,
    foundBefore: before,
  };
}

const StripCore = { sniff, scanMetadata, strip, stripJpeg, stripPng, stripWebp, stripGif };
window.CIToolsStrip = StripCore;
