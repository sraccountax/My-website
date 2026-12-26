// R222 premium screen review (runs in the page, like layoutReview). It looks for the kinds of faults a person notices at
// once but a click-through misses: a tab strip that repeats the sidebar menu (an old menu left on the page), tabs drawn as
// grey browser buttons, oversized checkboxes, words from another country's tax or payroll system, module cards with a
// placeholder description, and plain browser-default buttons.
// Usage: const r = await page.evaluate(premiumReview, {country: 'Canada'}) -> {issues: [{kind, detail}]}
export function premiumReview(ctx) {
  const issues = []; const add = (kind, detail) => issues.push({kind, detail: String(detail).slice(0, 300)});
  const main = document.querySelector('.stage') || document.body;
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && r.width > 0 && r.height > 0; };
  const norm = t => String(t || '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(stock|inventory|payroll|the|and|of|a)\b/g, ' ').replace(/s\b/g, '').replace(/\s+/g, ' ').trim();
  const side = [...document.querySelectorAll('aside.sidebar nav .srp-nav-parent')].flatMap(par => { const sub = par.nextElementSibling; return sub ? [...sub.querySelectorAll('button,a')].map(b => ({module: par.dataset.srpLabel || par.textContent.trim(), label: b.textContent.trim()})) : []; });
  const sideNorm = side.map(s => ({...s, n: norm(s.label)})).filter(s => s.n);
  // 1. A tab strip that repeats the sidebar: two or more tabs whose names are the same as (or contained in) items of one module's menu.
  for (const list of [...main.querySelectorAll('[role=tablist]')].filter(vis)) {
    const tabs = [...list.querySelectorAll('[role=tab],button,a')].filter(vis).map(t => t.textContent.trim()).filter(Boolean);
    const byModule = {};
    const like = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)));
    for (const mod of new Set(sideNorm.map(s => s.module))) { const items = sideNorm.filter(s => s.module === mod); for (const t of tabs) { const n = norm(t); if (n && items.some(s => like(s.n, n))) (byModule[mod] ||= new Set()).add(t); } }
    for (const [mod, hits] of Object.entries(byModule)) if (hits.size >= 2) add('tabs repeat the menu', `tabs ${[...hits].join(', ')} repeat the ${mod} menu`);
    // 2. Tabs drawn as plain browser buttons.
    const raw = [...list.querySelectorAll('button,[role=tab]')].filter(vis).filter(b => { const s = getComputedStyle(b); return /rgb\(2(39|40), 2(39|40), 2(39|40)\)/.test(s.backgroundColor) || s.borderTopStyle === 'outset' || (s.borderTopWidth === '2px' && s.borderTopStyle !== 'none' && s.borderRadius === '0px'); });
    if (raw.length) add('unstyled tabs', `${raw.length} tab(s) look like default browser buttons: ${raw.slice(0, 4).map(b => b.textContent.trim()).join(', ')}`);
  }
  // 3. Oversized checkboxes and radio buttons.
  const big = [...main.querySelectorAll('input[type=checkbox],input[type=radio]')].filter(vis).filter(i => { const r = i.getBoundingClientRect(); return r.width > 26 || r.height > 26; });
  if (big.length) add('oversized checkbox', `${big.length} box(es), e.g. ${Math.round(big[0].getBoundingClientRect().width)}×${Math.round(big[0].getBoundingClientRect().height)} px beside "${(big[0].closest('label')?.textContent || big[0].name || '').trim().slice(0, 60)}"`);
  // 4. Another country's terms (the whole screen text, tables included).
  // G-15: company names (user data) are removed before the country-wording check.
  let text = main.innerText || '';
  for (const n of [...(ctx?.names || [])].sort((a, b) => b.length - a.length)) text = text.split(n).join(' ');
  const country = String(ctx?.country || '');
  const india = /\b(EPF|ESIC|Professional Tax|GSTIN|TDS|TCS|GSTR-?\d)\b/;
  const canada = /\b(CRA|GST\/HST|HST|QST|CPP|QPP|Employment Insurance|T4|ROE|GIFI|ASPE)\b/;
  if (country && country !== 'India') { const m = text.match(india); if (m) add('wrong country wording', `"${m[0]}" (an India term) on a ${country} company: …${text.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ')}…`); }
  if (country && !/Canada/.test(country)) { const m = text.match(canada); if (m) add('wrong country wording', `"${m[0]}" (a Canadian term) on a ${country} company: …${text.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ')}…`); }
  // 5. Module cards with a placeholder description.
  const cards = [...main.querySelectorAll('[data-module-action-id]')].filter(vis).filter(c => /Open this workspace and review its records/i.test(c.textContent));
  if (cards.length) add('placeholder description', `${cards.length} module card(s) say "Open this workspace and review its records": ${cards.slice(0, 4).map(c => (c.querySelector('strong,h3')?.textContent || '').trim()).join(', ')}`);
  // 6. Buttons left in the browser's default look.
  const plain = [...main.querySelectorAll('button')].filter(vis).filter(b => /rgb\(2(39|40), 2(39|40), 2(39|40)\)/.test(getComputedStyle(b).backgroundColor) && getComputedStyle(b).borderTopStyle === 'outset');
  if (plain.length) add('unstyled button', `${plain.length} button(s) in the browser default look: ${plain.slice(0, 4).map(b => b.textContent.trim()).join(', ')}`);
  return {issues};
}
