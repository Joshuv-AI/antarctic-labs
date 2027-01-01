/* ALERT-ON-THIS (2027-01-01, Lane A1) — "create an alert from where
 * the intent forms." Exposes window.CIAlertCreate.open(prefill), which
 * opens the Alerts panel on the RULES tab with the builder pre-filled
 * from the caller's context, and injects a small ALERT button into the
 * surfaces a user is already reading:
 *
 *   .pn-inst-row        (Brief → Instability country rows)
 *       -> country watch + instability-crossing trigger pre-filled
 *   .pn-choke-card      (Brief → Chokepoints cards)
 *       -> chokepoint warning trigger for that strait
 *   .rp-row[data-region] (Regions panel rows)
 *       -> region + severe-score rule pre-filled
 *   .feed-row           (the board Feed)
 *       -> keyword rule seeded from the story title, ready to refine
 *   [data-alert-on]     (any surface, incl. the D1 drill-down detail
 *       views) — the element's JSON value is the builder prefill; a
 *       button is appended inside it.
 *
 * Injection is runtime DOM work (a MutationObserver over the board) —
 * no other lane's renderer is edited, and a re-render simply gets its
 * button back on the next mutation pass. Removable: delete this file +
 * the board.html script tag.
 */
(function () {
  'use strict';

  function open(prefill) {
    if (window.CIAlertRules) window.CIAlertRules.openBuilder(prefill || {});
  }

  function bell(label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ci-alert-on';
    b.textContent = label || 'ALERT';
    b.title = 'Create an alert rule from this';
    return b;
  }
  function wire(btn, prefill) {
    btn.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); open(prefill); });
  }

  const TARGETS = [
    { sel: '.pn-inst-row', done: 'ciAlertOn',
      prefill: row => {
        const c = row.querySelector('.pn-inst-country');
        const name = c ? c.textContent.trim() : '';
        if (!name) return null;
        return { name: 'Watch: ' + name, match: { countries: [name], triggers: { instability: [{ country: name, crosses: 65 }], prediction: [], chokepoint: [] } } };
      } },
    { sel: '.pn-choke-card', done: 'ciAlertOn',
      prefill: card => {
        const n = card.querySelector('.pn-choke-name');
        const name = n ? n.textContent.trim() : '';
        if (!name) return null;
        return { name: 'Watch: ' + name, match: { triggers: { instability: [], prediction: [], chokepoint: [{ name, minWarnings: 3 }] } } };
      } },
    { sel: '.rp-row[data-region]', done: 'ciAlertOn',
      prefill: row => {
        const id = row.getAttribute('data-region');
        const n = row.querySelector('.rp-name');
        const name = n ? n.textContent.trim() : id;
        if (!id) return null;
        return { name: 'Watch: ' + name, match: { regions: [id], minScore: 80 } };
      } },
    { sel: '.feed-row', done: 'ciAlertOn',
      prefill: row => {
        const t = row.querySelector('.feed-title');
        const title = t ? t.textContent.trim() : '';
        if (!title) return null;
        return { name: 'Watch: ' + title.slice(0, 60), match: { keywords: [title] } };
      } },
    { sel: '[data-alert-on]', done: 'ciAlertOn',
      prefill: el => {
        try { return JSON.parse(el.getAttribute('data-alert-on')); } catch { return null; }
      } },
  ];

  function scan(root) {
    for (const t of TARGETS) {
      const nodes = (root && root.querySelectorAll) ? root.querySelectorAll(t.sel) : [];
      for (const node of nodes) {
        if (node.dataset[t.done]) continue;
        const pre = t.prefill(node);
        if (!pre) continue;
        node.dataset[t.done] = '1';
        const b = bell('ALERT');
        wire(b, pre);
        node.appendChild(b);
      }
    }
  }

  let queued = false;
  function queueScan() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(document); });
  }
  function boot() {
    scan(document);
    new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CIAlertCreate = { open, scan };
})();
