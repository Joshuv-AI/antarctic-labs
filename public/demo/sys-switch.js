// SYSTEM SWITCH — Central Intelligence ⇄ Terminal (the operator, 2026-12-28).
// One button in the top bar flips the whole interface between the two
// systems. The active system persists in localStorage ('ci-active-system');
// each page's <head> carries a 3-line boot check that lands a reload on
// the remembered system before first paint. The switch itself plays a
// short cover/reveal transition (~280 ms each way) through the shared
// #sys-transition overlay — quick, clean, no spectacle.
//
// Contract: the page sets <html data-system="ci|terminal">, includes one
// <button id="sys-switch" data-target="terminal|ci"> and the overlay
// <div id="sys-transition"><div class="st-name"></div><div class="st-sub">
// SWITCHING SYSTEM</div></div>. This file owns all behavior.
(function () {
  var KEY = 'ci-active-system';
  var FLAG = 'ci-sys-transition';
  var PAGES = { ci: 'index.html', terminal: 'terminal.html' };
  var NAMES = { ci: 'CENTRAL INTELLIGENCE', terminal: 'TERMINAL' };
  var here = document.documentElement.getAttribute('data-system') || 'ci';

  function store(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* private mode — switch still works, just doesn't persist */ } }

  // The system on screen IS the active system (covers direct navigation
  // and the head boot-redirect alike).
  store(here);

  var overlay = document.getElementById('sys-transition');
  var nameEl = overlay ? overlay.querySelector('.st-name') : null;

  // Arriving from a switch click: start covered, reveal immediately.
  var viaSwitch = false;
  try { viaSwitch = sessionStorage.getItem(FLAG) === '1'; sessionStorage.removeItem(FLAG); } catch (e) { /* ignore */ }
  if (overlay && viaSwitch) {
    if (nameEl) nameEl.textContent = NAMES[here] || '';
    overlay.classList.add('on', 'no-anim');
    // Force the covered state to paint, then release it.
    void overlay.offsetWidth;
    overlay.classList.remove('no-anim');
    requestAnimationFrame(function () {
      setTimeout(function () { overlay.classList.remove('on'); }, 60);
    });
  }

  var btn = document.getElementById('sys-switch');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var target = btn.getAttribute('data-target') || (here === 'ci' ? 'terminal' : 'ci');
    if (!PAGES[target] || target === here) return;
    store(target);
    try { sessionStorage.setItem(FLAG, '1'); } catch (e) { /* ignore */ }
    if (overlay) {
      if (nameEl) nameEl.textContent = NAMES[target] || '';
      overlay.classList.add('on');
      setTimeout(function () { location.href = PAGES[target]; }, 300);
    } else {
      location.href = PAGES[target];
    }
  });
})();
