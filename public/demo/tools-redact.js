/* Photo Redaction pane — Tools suite, Photo group, Form A "The Editor"
 * (the operator's pick, Dec 30 2026). Self-contained pane module: the
 * integration pass registers it in tools.js (see
 * ux-exploration-2026-12-29/wiring-redact.md). Everything runs on
 * this device: the photo is decoded into memory, treatments are
 * baked into pixels by the shared core (window.CIRedact, generated
 * from src/tools/redact-core.js), and the export is RELEASED ONLY
 * after it is re-read and verified — decoded again, regions checked
 * obscured, metadata re-scanned with the Stripper's scanner
 * (window.CIToolsStrip). The original is never uploaded and never
 * written to disk. There is NO face or plate detection in this
 * build, and the pane says so: the user draws every box. */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var S = null; // per-mount state

  function freshState() {
    return {
      fileName: '', kind: 'jpeg', W: 0, H: 0,
      orig: null,          // ImageData of the pristine photo (memory only)
      origCanvas: null,    // pristine photo on an offscreen canvas
      boxes: [],           // {x,y,w,h,treatment,name} in image pixels
      sel: -1, drawMode: false,
      objUrl: null, exportUrl: null,
      verify: null,        // last gate result {ok, lines:[], name}
      verifyTimer: 0, destroyed: false,
    };
  }

  function mount(pane) {
    unmount();
    S = freshState();
    var st = S;
    pane.innerHTML =
      '<p class="tools-note">Runs <b>entirely on this device</b> — the photo is held in memory only, never uploaded, never saved. ' +
      'Treatments are <b>baked into the pixels</b>: no layers, nothing a recipient can peel back.</p>' +
      '<p class="trd-honest">You draw every box — this build has no face or plate detection, and won\u2019t pretend to.</p>' +
      '<div class="trd-wrap">' +
        '<div class="trd-stage" id="trd-stage">' +
          '<div class="trd-empty" id="trd-empty">' +
            '<div class="trd-empty-t">DROP A PHOTO HERE, OR</div>' +
            '<label class="tools-btn primary trd-pick">CHOOSE A PHOTO<input type="file" id="trd-file" accept="image/*" hidden></label>' +
            '<div class="trd-empty-s">JPEG · PNG · WebP · GIF stills — anything this browser can decode. HEIC is reported honestly if it cannot.</div>' +
          '</div>' +
          '<div class="trd-frame" id="trd-frame" hidden>' +
            '<canvas class="trd-canvas" id="trd-canvas"></canvas>' +
            '<div class="trd-boxes" id="trd-boxes"></div>' +
            '<div class="trd-drawing" id="trd-drawing" hidden></div>' +
          '</div>' +
          '<div class="trd-filestrip" id="trd-filestrip" hidden></div>' +
        '</div>' +
        '<div class="trd-rail">' +
          '<div class="trd-rail-h">REGIONS</div>' +
          '<div class="trd-list" id="trd-list"><div class="trd-none">No boxes yet. Load a photo, then draw a box over anything that must not leave this device readable.</div></div>' +
          '<button type="button" class="tools-btn trd-draw" id="trd-draw" disabled>DRAW A BOX</button>' +
          '<div class="trd-verify" id="trd-verify"><div class="trd-verify-h">RE-SCANNED BEFORE RELEASE</div>' +
            '<div class="trd-verify-b">The export is decoded again and every covered region is re-read in the exported file itself, and its metadata re-scanned. If a region does not read as obscured, the copy is not handed over.</div></div>' +
          '<a class="tools-btn primary trd-export" id="trd-export" aria-disabled="true">EXPORT REDACTED COPY</a>' +
          '<div class="trd-outname" id="trd-outname"></div>' +
        '</div>' +
      '</div>';

    var fileInput = pane.querySelector('#trd-file');
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) loadFile(pane, st, fileInput.files[0]);
      fileInput.value = '';
    });
    var stage = pane.querySelector('#trd-stage');
    ['dragenter', 'dragover'].forEach(function (ev) {
      stage.addEventListener(ev, function (e) { e.preventDefault(); stage.classList.add('trd-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      stage.addEventListener(ev, function (e) { e.preventDefault(); stage.classList.remove('trd-over'); });
    });
    stage.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadFile(pane, st, f);
    });
    pane.querySelector('#trd-draw').addEventListener('click', function () {
      st.drawMode = !st.drawMode;
      renderChrome(pane, st);
    });
    pane.querySelector('#trd-export').addEventListener('click', function (e) {
      if (!st.exportUrl) e.preventDefault();
    });
    wireDrawing(pane, st);
    if (!window.CIRedact) {
      showStageError(pane, 'The redaction core (tools-redact-core.js) did not load — this tool cannot run, and will not fake it.');
    }
  }

  function unmount() {
    if (!S) return;
    S.destroyed = true;
    if (S.verifyTimer) clearTimeout(S.verifyTimer);
    if (S.objUrl) URL.revokeObjectURL(S.objUrl);
    if (S.exportUrl) URL.revokeObjectURL(S.exportUrl);
    S = null;
  }

  /* ---------- loading ---------- */
  function showStageError(pane, msg) {
    var empty = pane.querySelector('#trd-empty');
    if (empty) {
      empty.hidden = false;
      empty.innerHTML = '<div class="trd-err">' + esc(msg) + '</div>' +
        '<label class="tools-btn trd-pick">TRY ANOTHER PHOTO<input type="file" id="trd-file2" accept="image/*" hidden></label>';
      var f2 = empty.querySelector('#trd-file2');
      f2.addEventListener('change', function () { if (f2.files && f2.files[0]) loadFile(pane, S, f2.files[0]); });
    }
  }

  function loadFile(pane, st, file) {
    if (st.objUrl) URL.revokeObjectURL(st.objUrl);
    st.objUrl = URL.createObjectURL(file);
    st.fileName = file.name || 'photo';
    st.kind = /png/i.test(file.type) ? 'png' : 'jpeg';
    var img = new Image();
    img.onload = function () {
      if (st.destroyed) return;
      st.W = img.naturalWidth; st.H = img.naturalHeight;
      var oc = document.createElement('canvas');
      oc.width = st.W; oc.height = st.H;
      oc.getContext('2d').drawImage(img, 0, 0);
      st.origCanvas = oc;
      st.orig = oc.getContext('2d').getImageData(0, 0, st.W, st.H);
      st.boxes = []; st.sel = -1; st.drawMode = false;
      pane.querySelector('#trd-empty').hidden = true;
      var frame = pane.querySelector('#trd-frame');
      frame.hidden = false;
      var cv = pane.querySelector('#trd-canvas');
      cv.width = st.W; cv.height = st.H;
      var strip = pane.querySelector('#trd-filestrip');
      strip.hidden = false;
      strip.textContent = st.fileName + ' · ' + st.W + ' × ' + st.H + ' · held in memory only — the original is never written to disk';
      renderAll(pane, st);
    };
    img.onerror = function () {
      if (st.destroyed) return;
      showStageError(pane, 'This browser could not decode ' + st.fileName + ' — if it is HEIC/AVIF from a phone, export it as JPEG first. Nothing was stored.');
    };
    img.src = st.objUrl;
  }

  /* ---------- drawing boxes ---------- */
  function framePos(pane, st, e) {
    var frame = pane.querySelector('#trd-frame');
    var r = frame.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (st.W / r.width),
      y: (e.clientY - r.top) * (st.H / r.height),
    };
  }
  function wireDrawing(pane, st) {
    var frame = pane.querySelector('#trd-frame');
    var start = null;
    frame.addEventListener('pointerdown', function (e) {
      if (!st.drawMode || !st.W) return;
      start = framePos(pane, st, e);
      frame.setPointerCapture(e.pointerId);
    });
    frame.addEventListener('pointermove', function (e) {
      if (!start) return;
      var p = framePos(pane, st, e);
      var d = pane.querySelector('#trd-drawing');
      d.hidden = false;
      d.style.left = (Math.min(start.x, p.x) / st.W * 100) + '%';
      d.style.top = (Math.min(start.y, p.y) / st.H * 100) + '%';
      d.style.width = (Math.abs(p.x - start.x) / st.W * 100) + '%';
      d.style.height = (Math.abs(p.y - start.y) / st.H * 100) + '%';
    });
    frame.addEventListener('pointerup', function (e) {
      if (!start) return;
      var p = framePos(pane, st, e);
      pane.querySelector('#trd-drawing').hidden = true;
      var box = {
        x: Math.min(start.x, p.x), y: Math.min(start.y, p.y),
        w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y),
        treatment: 'blackout', name: 'BOX ' + (st.boxes.length + 1),
      };
      start = null;
      // A stray click is not a box: require a real drag (≥ 8 image px each way).
      if (box.w < 8 || box.h < 8) return;
      st.boxes.push(box);
      st.sel = st.boxes.length - 1;
      st.drawMode = false;
      renderAll(pane, st);
    });
  }

  /* ---------- rendering ---------- */
  function renderAll(pane, st) {
    renderPreview(pane, st);
    renderBoxesOverlay(pane, st);
    renderList(pane, st);
    renderChrome(pane, st);
    scheduleVerify(pane, st);
  }
  function renderPreview(pane, st) {
    if (!st.orig || !window.CIRedact) return;
    var cv = pane.querySelector('#trd-canvas');
    var ctx = cv.getContext('2d');
    if (!st.boxes.length) { ctx.drawImage(st.origCanvas, 0, 0); return; }
    var r = window.CIRedact.applyRedactions(st.orig.data, st.W, st.H, st.boxes);
    var tmp = document.createElement('canvas');
    tmp.width = st.W; tmp.height = st.H;
    tmp.getContext('2d').putImageData(new ImageData(r.out, st.W, st.H), 0, 0);
    ctx.drawImage(tmp, 0, 0);
  }
  function renderBoxesOverlay(pane, st) {
    var layer = pane.querySelector('#trd-boxes');
    layer.innerHTML = st.boxes.map(function (b, i) {
      return '<div class="trd-box' + (i === st.sel ? ' sel' : '') + ' ' + b.treatment + '" data-i="' + i + '" style="' +
        'left:' + (b.x / st.W * 100) + '%;top:' + (b.y / st.H * 100) + '%;' +
        'width:' + (b.w / st.W * 100) + '%;height:' + (b.h / st.H * 100) + '%">' +
        '<span class="trd-box-n">' + (i + 1) + '</span></div>';
    }).join('');
    layer.querySelectorAll('.trd-box').forEach(function (el) {
      el.addEventListener('pointerdown', function (e) {
        if (st.drawMode) return;
        e.stopPropagation();
        st.sel = Number(el.getAttribute('data-i'));
        renderBoxesOverlay(pane, st); renderList(pane, st);
      });
    });
  }
  function renderList(pane, st) {
    var list = pane.querySelector('#trd-list');
    if (!st.boxes.length) {
      list.innerHTML = '<div class="trd-none">No boxes yet. Load a photo, then draw a box over anything that must not leave this device readable.</div>';
      return;
    }
    list.innerHTML = st.boxes.map(function (b, i) {
      return '<div class="trd-row' + (i === st.sel ? ' sel' : '') + '" data-i="' + i + '">' +
        '<div class="trd-row-top"><span class="trd-row-n">' + (i + 1) + '</span>' +
        '<input class="trd-name" data-i="' + i + '" value="' + esc(b.name) + '" maxlength="24" aria-label="Region name">' +
        '<button type="button" class="trd-del" data-i="' + i + '" title="Remove this box">×</button></div>' +
        '<div class="trd-seg" role="group" aria-label="Treatment">' +
          '<button type="button" data-i="' + i + '" data-t="blur" class="' + (b.treatment === 'blur' ? 'on' : '') + '">BLUR</button>' +
          '<button type="button" data-i="' + i + '" data-t="blackout" class="' + (b.treatment === 'blackout' ? 'on' : '') + '">BLACK OUT</button>' +
        '</div></div>';
    }).join('');
    list.querySelectorAll('.trd-row').forEach(function (row) {
      row.addEventListener('click', function () {
        st.sel = Number(row.getAttribute('data-i'));
        renderBoxesOverlay(pane, st); renderList(pane, st);
      });
    });
    list.querySelectorAll('.trd-name').forEach(function (inp) {
      inp.addEventListener('click', function (e) { e.stopPropagation(); });
      inp.addEventListener('input', function () {
        st.boxes[Number(inp.getAttribute('data-i'))].name = inp.value;
      });
    });
    list.querySelectorAll('.trd-seg button').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var i = Number(btn.getAttribute('data-i'));
        st.boxes[i].treatment = btn.getAttribute('data-t');
        st.sel = i;
        renderAll(pane, st);
      });
    });
    list.querySelectorAll('.trd-del').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        st.boxes.splice(Number(btn.getAttribute('data-i')), 1);
        if (st.sel >= st.boxes.length) st.sel = st.boxes.length - 1;
        renderAll(pane, st);
      });
    });
  }
  function renderChrome(pane, st) {
    var draw = pane.querySelector('#trd-draw');
    draw.disabled = !st.W;
    draw.textContent = st.drawMode ? 'DRAWING — DRAG ON THE PHOTO…' : 'DRAW A BOX';
    draw.classList.toggle('on', st.drawMode);
    pane.querySelector('#trd-frame').classList.toggle('drawing', st.drawMode);
  }

  /* ---------- the verify-by-re-read release gate ---------- */
  function scheduleVerify(pane, st) {
    // Any change invalidates the previous export instantly — a stale
    // download link must never survive an edit.
    if (st.exportUrl) { URL.revokeObjectURL(st.exportUrl); st.exportUrl = null; }
    st.verify = null;
    renderVerify(pane, st);
    if (st.verifyTimer) clearTimeout(st.verifyTimer);
    if (!st.W || !st.boxes.length || !window.CIRedact) return;
    st.verifyTimer = setTimeout(function () { runVerify(pane, st); }, 150);
  }
  function renderVerify(pane, st) {
    var box = pane.querySelector('#trd-verify');
    var exp = pane.querySelector('#trd-export');
    var name = pane.querySelector('#trd-outname');
    var head = '<div class="trd-verify-h">RE-SCANNED BEFORE RELEASE</div>';
    if (!st.W) {
      box.innerHTML = head + '<div class="trd-verify-b">The export is decoded again and every covered region is re-read in the exported file itself, and its metadata re-scanned. If a region does not read as obscured, the copy is not handed over.</div>';
    } else if (!st.boxes.length) {
      box.innerHTML = head + '<div class="trd-verify-b">Nothing to export yet — draw at least one box. An export with no regions covered would just be the photo.</div>';
    } else if (!st.verify) {
      box.innerHTML = head + '<div class="trd-verify-b">Checking the export…</div>';
    } else if (st.verify.ok) {
      box.innerHTML = head + st.verify.lines.map(function (l) {
        return '<div class="trd-verify-line ok">✓ ' + esc(l) + '</div>';
      }).join('');
    } else {
      box.innerHTML = head + '<div class="trd-verify-b bad">EXPORT REFUSED — nothing was handed over:</div>' + st.verify.lines.map(function (l) {
        return '<div class="trd-verify-line bad">✗ ' + esc(l) + '</div>';
      }).join('');
    }
    var ready = !!(st.verify && st.verify.ok && st.exportUrl);
    exp.classList.toggle('ready', ready);
    exp.setAttribute('aria-disabled', ready ? 'false' : 'true');
    if (ready) {
      exp.setAttribute('href', st.exportUrl);
      exp.setAttribute('download', st.verify.name);
      name.textContent = st.verify.name + ' — treatments baked in, metadata stripped';
    } else {
      exp.removeAttribute('href'); exp.removeAttribute('download');
      name.textContent = st.boxes.length ? 'Export unlocks only when the re-scan passes.' : '';
    }
  }
  function runVerify(pane, st) {
    var core = window.CIRedact;
    var expCanvas = document.createElement('canvas');
    expCanvas.width = st.W; expCanvas.height = st.H;
    var baked = core.applyRedactions(st.orig.data, st.W, st.H, st.boxes);
    expCanvas.getContext('2d').putImageData(new ImageData(baked.out, st.W, st.H), 0, 0);
    var mime = st.kind === 'png' ? 'image/png' : 'image/jpeg';
    expCanvas.toBlob(function (blob) {
      if (st.destroyed || !blob) return;
      blob.arrayBuffer().then(function (ab) {
        var bytes = new Uint8Array(ab);
        var scanner = window.CIToolsStrip && window.CIToolsStrip.scanMetadata;
        var meta = core.verifyMetadata(bytes, st.kind, scanner);
        return createImageBitmap(blob).then(function (bmp) {
          var dc = document.createElement('canvas');
          dc.width = st.W; dc.height = st.H;
          var dctx = dc.getContext('2d');
          dctx.drawImage(bmp, 0, 0);
          var decoded = dctx.getImageData(0, 0, st.W, st.H);
          var px = core.verifyRedactions(st.orig.data, decoded.data, st.W, st.H, st.boxes);
          var lines = [];
          px.results.forEach(function (r) {
            var b = st.boxes[r.index];
            lines.push(((b && b.name) || ('BOX ' + (r.index + 1))) + ' — ' + r.reason);
          });
          lines.push('Metadata — ' + meta.reason);
          var ok = px.ok && meta.ok;
          st.verify = { ok: ok, lines: lines, name: core.outputName(st.fileName, st.kind) };
          if (ok) st.exportUrl = URL.createObjectURL(blob);
          renderVerify(pane, st);
        });
      }).catch(function (e) {
        st.verify = { ok: false, lines: ['The export could not be re-read for verification: ' + (e && e.message)], name: '' };
        renderVerify(pane, st);
      });
    }, mime, 0.92);
  }

  window.CIToolsRedact = { mount: mount, unmount: unmount };
})();
