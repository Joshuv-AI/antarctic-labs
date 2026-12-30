/* TOOLS — ANTENNA CALCULATOR (2026-12-30, Signals group).
 * GENERATED FILE: the first section is src/tools/antenna-core.js
 * verbatim (it assigns window.CIAntenna in a browser); the second
 * is the Form A 'The Card' pane, which registers
 * window.CIAntennaPane(pane) for the Tools workspace to mount.
 * Regenerate by re-concatenating header + core + pane body in that
 * order — the same single-source pattern as public/tools-morse.js.
 * Fully on-device: the calculator never touches the network. */
'use strict';
// ANTENNA CALCULATOR CORE (2026-12-30) — the standard handbook
// formulas for the three wire antennas a field listener actually
// builds: half-wave dipole, end-fed half-wave, quarter-wave
// vertical. f in MHz, lengths out in feet, converted to metres.
//
//   dipole total   = 468 / f      each leg = 234 / f
//   end-fed wire   = 468 / f      (same wire, fed at the end)
//   vertical       = 234 / f      radials  = 234 / f, × 4
//
// The 468 constant is the free-space half-wave (492 / f) already
// shortened by a velocity factor of 468 / 492 ≈ 0.95 for ordinary
// wire. That factor is an approximation — insulation and height
// above ground move it — so the pane states it as one and carries
// the standing instruction: cut long, trim to tune. No proprietary
// method, nothing invented; the formulas print on the pane itself.
//
// Environment-free, zero-dependency, in the same style as
// morse-core.js: this file is the single source for the Node tests
// (src/tools/antenna.test.js) and the browser pane — its source is
// embedded verbatim at the head of public/tools-antenna.js, where it
// assigns window.CIAntenna. Fully offline: the math never leaves
// the device because it never needs to.
//
// Presets: the Receiver directory's published channel frequencies
// (src/tools/receiver-directory.js CHANNELS), carried here as a
// static list so the browser build needs no module system. The
// test suite verifies every preset frequency against the directory
// itself, so the two cannot silently drift apart.

var HALF_WAVE_FT = 468;        // dipole / end-fed constant (feet · MHz)
var QUARTER_WAVE_FT = 234;     // leg / vertical / radial constant
var FREE_SPACE_HALF_FT = 492;  // free-space half-wave, before velocity factor
var VELOCITY_FACTOR = HALF_WAVE_FT / FREE_SPACE_HALF_FT; // ≈ 0.9512
var C_M_PER_MHZ = 299.792458;  // wavelength in metres = this / f(MHz)
var M_PER_FT = 0.3048;         // exact

/* Receiver-directory channel presets — label, station, kHz.
 * `primary` marks the directory's start-here frequency for its
 * channel. Verified against receiver-directory.js by the tests. */
var PRESETS = [
  { label: '4XZ', sub: 'Israeli Navy · Haifa', khz: 4331, primary: true },
  { label: 'SHANNON VOLMET', sub: 'Aviation weather · Ireland', khz: 5505, primary: true },
  { label: '4XZ', sub: 'Israeli Navy · Haifa', khz: 6607, primary: false },
  { label: 'CHU', sub: 'Time signal · Ottawa', khz: 7850, primary: true },
  { label: 'WWV · WWVH', sub: 'Time signals · Fort Collins & Kauai', khz: 10000, primary: true },
  { label: '4XZ', sub: 'Israeli Navy · Haifa', khz: 10231, primary: false },
];

function r2(x) { return Math.round(x * 100) / 100; }
function r1(x) { return Math.round(x * 10) / 10; }

/* One length in every unit the pane shows. ft/m are the raw value
 * rounded to 2dp; ftIn splits the UNROUNDED value so the inches
 * never disagree with the decimal feet beside them. */
function makeLength(ftRaw) {
  var feet = Math.floor(ftRaw);
  var inches = r1((ftRaw - feet) * 12);
  if (inches >= 12) { feet += 1; inches = 0; }
  return { ft: r2(ftRaw), m: r2(ftRaw * M_PER_FT), ftIn: { feet: feet, inches: inches } };
}

function fmtFt(len) { return len.ft.toFixed(2) + ' ft'; }
function fmtM(len) { return len.m.toFixed(2) + ' m'; }
function fmtFtIn(len) { return len.ftIn.feet + ' ft ' + len.ftIn.inches.toFixed(1) + ' in'; }

/* Parse a typed frequency: "4331", "4331 kHz", "4.331 MHz",
 * "4331000 Hz". A bare number is kHz (the Receiver directory's
 * convention). Returns kHz as a number, or null when unparseable. */
function parseFrequency(input) {
  if (typeof input === 'number') return isFinite(input) && input > 0 ? input : null;
  var s = String(input == null ? '' : input).trim().replace(/,/g, '');
  var m = /^([0-9]*\.?[0-9]+)\s*(hz|khz|mhz)?$/i.exec(s);
  if (!m) return null;
  var v = parseFloat(m[1]);
  if (!isFinite(v) || v <= 0) return null;
  var unit = (m[2] || 'khz').toLowerCase();
  if (unit === 'mhz') return v * 1000;
  if (unit === 'hz') return v / 1000;
  return v;
}

/* The whole computation for one frequency (MHz in). Returns null
 * for a non-positive or non-finite frequency — the pane shows an
 * honest prompt instead of numbers. */
function compute(freqMhz) {
  var f = Number(freqMhz);
  if (!isFinite(f) || f <= 0) return null;
  var dipoleTotal = makeLength(HALF_WAVE_FT / f);
  var leg = makeLength(QUARTER_WAVE_FT / f);
  return {
    freqMhz: f,
    freqKhz: r2(f * 1000),
    wavelengthM: r2(C_M_PER_MHZ / f),
    velocityFactor: Math.round(VELOCITY_FACTOR * 100) / 100,
    dipole: {
      total: dipoleTotal,
      leg: leg,
      feed: 'Centre-fed — 1:1 balun or feedline choke at the middle',
    },
    endfed: {
      wire: dipoleTotal,
      feed: 'Fed at the end through a 49:1 unun',
    },
    vertical: {
      height: leg,
      radial: leg,
      radialCount: 4,
      feed: 'Base against the radials — feedpoint at ground level',
    },
  };
}

function computeKhz(khz) {
  var k = Number(khz);
  if (!isFinite(k) || k <= 0) return null;
  return compute(k / 1000);
}

var AntennaCore = {
  HALF_WAVE_FT: HALF_WAVE_FT,
  QUARTER_WAVE_FT: QUARTER_WAVE_FT,
  FREE_SPACE_HALF_FT: FREE_SPACE_HALF_FT,
  VELOCITY_FACTOR: VELOCITY_FACTOR,
  PRESETS: PRESETS,
  parseFrequency: parseFrequency,
  compute: compute,
  computeKhz: computeKhz,
  fmtFt: fmtFt, fmtM: fmtM, fmtFtIn: fmtFtIn,
};
if (typeof module !== 'undefined' && module.exports) module.exports = AntennaCore;
if (typeof window !== 'undefined') window.CIAntenna = AntennaCore;

/* ---------- ANTENNA CALCULATOR PANE (Form A — The Card) ----------
 * One frequency in, three antenna cards out: dipole, end-fed
 * half-wave, quarter-wave vertical. Each card carries a drawn
 * diagram with its lengths labelled ON the drawing, a dimension
 * list beneath in feet / metres / feet+inches, and the feed
 * arrangement that antenna wants. The formula strip at the foot
 * shows the math itself, the ≈0.95 velocity factor, and CUT LONG,
 * TRIM TO TUNE. All math is window.CIAntenna (the core above) —
 * on-device, fully offline, BASE-only: there is no AI tier and
 * nothing here touches the network.
 *
 * Mount hook (wired by the integration pass in public/tools.js):
 *   window.CIAntennaPane(pane) — renders into the pane element
 *   the workspace's select() hands it. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function commas(n) {
    var parts = String(n).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /* ----- diagrams: line drawings, lengths labelled on them ----- */
  function dipoleSvg(r) {
    var leg = CIAntenna.fmtFt(r.dipole.leg) + ' · ' + CIAntenna.fmtM(r.dipole.leg);
    var tot = CIAntenna.fmtFt(r.dipole.total) + ' · ' + CIAntenna.fmtM(r.dipole.total);
    return '<svg class="tza-svg" viewBox="0 0 300 112" role="img" aria-label="Half-wave dipole diagram">' +
      '<text class="tza-lab" x="80" y="26" text-anchor="middle">' + leg + '</text>' +
      '<text class="tza-lab" x="220" y="26" text-anchor="middle">' + leg + '</text>' +
      '<line class="tza-wire" x1="18" y1="44" x2="138" y2="44"/>' +
      '<line class="tza-wire" x1="162" y1="44" x2="282" y2="44"/>' +
      '<rect class="tza-box" x="138" y="38" width="24" height="12"/>' +
      '<line class="tza-feed" x1="150" y1="50" x2="150" y2="82"/>' +
      '<text class="tza-lab dim" x="150" y="104" text-anchor="middle">TOTAL ' + tot + '</text>' +
      '</svg>';
  }
  function endfedSvg(r) {
    var wire = CIAntenna.fmtFt(r.endfed.wire) + ' · ' + CIAntenna.fmtM(r.endfed.wire);
    return '<svg class="tza-svg" viewBox="0 0 300 112" role="img" aria-label="End-fed half-wave diagram">' +
      '<text class="tza-lab" x="160" y="30" text-anchor="middle">' + wire + '</text>' +
      '<line class="tza-wire" x1="34" y1="72" x2="276" y2="40"/>' +
      '<line class="tza-feed" x1="276" y1="40" x2="276" y2="86"/>' +
      '<rect class="tza-box" x="14" y="64" width="24" height="16"/>' +
      '<line class="tza-feed" x1="26" y1="80" x2="26" y2="92"/>' +
      '<text class="tza-lab dim" x="26" y="106" text-anchor="middle">49:1 UNUN</text>' +
      '<text class="tza-lab dim" x="276" y="106" text-anchor="middle">INSULATOR</text>' +
      '</svg>';
  }
  function verticalSvg(r) {
    var h = CIAntenna.fmtFt(r.vertical.height);
    var hm = CIAntenna.fmtM(r.vertical.height);
    var rad = CIAntenna.fmtFt(r.vertical.radial) + ' · ' + CIAntenna.fmtM(r.vertical.radial);
    return '<svg class="tza-svg" viewBox="0 0 300 112" role="img" aria-label="Quarter-wave vertical diagram">' +
      '<line class="tza-wire" x1="140" y1="86" x2="140" y2="16"/>' +
      '<text class="tza-lab" x="152" y="46">' + h + '</text>' +
      '<text class="tza-lab" x="152" y="62">' + hm + '</text>' +
      '<circle class="tza-dot" cx="140" cy="86" r="3"/>' +
      '<line class="tza-radial" x1="140" y1="86" x2="52" y2="86"/>' +
      '<line class="tza-radial" x1="140" y1="86" x2="92" y2="98"/>' +
      '<line class="tza-radial" x1="140" y1="86" x2="188" y2="98"/>' +
      '<line class="tza-radial" x1="140" y1="86" x2="228" y2="86"/>' +
      '<line class="tza-ground" x1="24" y1="86" x2="276" y2="86"/>' +
      '<text class="tza-lab dim" x="150" y="110" text-anchor="middle">4 × RADIALS ' + rad + '</text>' +
      '</svg>';
  }

  function dimRow(k, len) {
    return '<div class="tza-dim"><span class="tza-dim-k">' + k + '</span>' +
      '<span class="tza-dim-v">' + CIAntenna.fmtFt(len) + ' · ' + CIAntenna.fmtM(len) +
      ' · ' + CIAntenna.fmtFtIn(len) + '</span></div>';
  }
  function card(title, sub, svg, dims, feed) {
    return '<div class="tza-card"><div class="tza-card-head">' + title +
      '<span class="tza-card-sub">' + sub + '</span></div>' + svg +
      '<div class="tza-dims">' + dims + '</div>' +
      '<div class="tza-feedline">FEED — ' + esc(feed) + '</div></div>';
  }

  window.CIAntennaPane = function (pane) {
    var core = window.CIAntenna;
    if (!core) {
      pane.innerHTML = '<div class="tools-plainline"><b>Antenna Calculator core did not load.</b><br>' +
        'The math module (tools-antenna.js) is missing or broken — nothing here is estimated without it.</div>';
      return;
    }
    pane.innerHTML =
      '<p class="tools-note">Enter a frequency and get the three wire antennas worth building for it — ' +
      'a half-wave dipole, an end-fed half-wave, and a quarter-wave vertical — in feet, metres, and feet + inches. ' +
      'Standard handbook formulas, shown at the foot of the pane. The chips are the Receiver directory\u2019s channels: ' +
      'the frequencies worth listening to are the frequencies worth building for. ' +
      'Runs <b>entirely on this device</b> — no network, no AI tier.</p>' +
      '<div class="tza-freqrow">' +
        '<label class="tza-flabel" for="tza-freq">FREQUENCY</label>' +
        '<input class="tza-finput" id="tza-freq" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="4331 kHz">' +
        '<div class="tza-readout" id="tza-readout"></div>' +
      '</div>' +
      '<div class="tza-chips" id="tza-chips"></div>' +
      '<div class="tza-cards" id="tza-cards"></div>' +
      '<div class="tza-formulas">' +
        '<span><b>DIPOLE</b> 468 ÷ f (MHz)</span><span><b>LEG / VERTICAL / RADIAL</b> 234 ÷ f (MHz)</span>' +
        '<span><b>END-FED</b> 468 ÷ f (MHz)</span>' +
        '<span class="tza-vf">The 468 constant already includes a velocity factor of ≈0.95 for ordinary wire ' +
        '(468 ÷ 492 free-space). Insulation and height move it — it is an approximation, not a precision figure.</span>' +
        '<span class="tza-cut">CUT LONG, TRIM TO TUNE</span>' +
      '</div>';

    var input = pane.querySelector('#tza-freq');
    var readout = pane.querySelector('#tza-readout');
    var chipsEl = pane.querySelector('#tza-chips');
    var cardsEl = pane.querySelector('#tza-cards');
    var provenance = 'Receiver · 4XZ — Israeli Navy · Haifa'; // the shipped default is the worked example

    chipsEl.innerHTML = core.PRESETS.map(function (p, i) {
      return '<button type="button" class="tza-chip" data-i="' + i + '">' +
        esc(p.label) + ' · ' + commas(p.khz) + ' kHz</button>';
    }).join('');
    chipsEl.querySelectorAll('.tza-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = core.PRESETS[Number(btn.getAttribute('data-i'))];
        input.value = commas(p.khz) + ' kHz';
        provenance = 'Receiver · ' + p.label + ' — ' + p.sub;
        render();
      });
    });

    function render() {
      var khz = core.parseFrequency(input.value);
      chipsEl.querySelectorAll('.tza-chip').forEach(function (btn) {
        var p = core.PRESETS[Number(btn.getAttribute('data-i'))];
        btn.classList.toggle('on', khz != null && p.khz === khz);
      });
      var r = khz == null ? null : core.computeKhz(khz);
      if (!r) {
        readout.textContent = 'Enter a frequency — e.g. 4331 kHz or 4.331 MHz.';
        cardsEl.innerHTML = '<div class="tza-empty">No frequency, no dimensions — the calculator shows nothing rather than a guess.</div>';
        return;
      }
      readout.innerHTML = '<b>' + commas(r.freqKhz) + ' kHz</b> = ' + r.freqMhz.toFixed(3) +
        ' MHz · λ ' + r.wavelengthM.toFixed(2) + ' m' +
        (provenance ? ' · <span class="tza-prov">' + esc(provenance) + '</span>' : '');
      cardsEl.innerHTML =
        card('HALF-WAVE DIPOLE', 'the default', dipoleSvg(r),
          dimRow('TOTAL WIRE', r.dipole.total) + dimRow('EACH LEG', r.dipole.leg), r.dipole.feed) +
        card('END-FED HALF-WAVE', 'one support, fed at the end', endfedSvg(r),
          dimRow('WIRE', r.endfed.wire), r.endfed.feed) +
        card('QUARTER-WAVE VERTICAL', 'needs the radials', verticalSvg(r),
          dimRow('VERTICAL ELEMENT', r.vertical.height) +
          dimRow('RADIALS × ' + r.vertical.radialCount, r.vertical.radial), r.vertical.feed);
    }
    input.addEventListener('input', function () { provenance = null; render(); });
    render();
  };
})();
