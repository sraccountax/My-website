// Runs in the page: describes the current screen for the inventory. Returns plain data only.
export function captureScreen() {
  const stage = document.querySelector('.stage') || document.body;
  const page = [...document.querySelectorAll('.srp-page')].filter(x => x.getBoundingClientRect().width > 0).pop();
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0; };
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const labelOf = e => clean(e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || e.closest('label')?.innerText || e.getAttribute('title') || e.innerText || e.value || e.getAttribute('placeholder') || e.name);
  const keyOf = e => { for (const a of e.getAttributeNames()) if (a.startsWith('data-') && !/^data-(sr-labelled|r22-hoisted|tegh-required|gate|old|signature|r22-dirty)/.test(a)) return a + (e.getAttribute(a) && e.getAttribute(a).length < 40 ? '=' + e.getAttribute(a) : ''); return ''; };
  const scope = page || stage;
  const roots = [scope, ...document.querySelectorAll('.r22-toolbar,.r22-page-toolbar,.srp-page-head')].filter((x, i, a) => x && a.indexOf(x) === i);
  const ctl = new Set(); roots.forEach(r => r.querySelectorAll('button,a[href],[role=button],[role=tab],[role=menuitem],summary,select,input,textarea').forEach(e => ctl.add(e)));
  const controls = [...ctl].filter(e => !e.closest('aside.sidebar,.topbar,.tegh-top-menubar')).map(e => {
    const tag = e.tagName.toLowerCase(), type = (e.getAttribute('type') || '').toLowerCase();
    const kind = tag === 'select' ? 'dropdown' : tag === 'textarea' ? 'textarea' : tag === 'input' ? (type === 'checkbox' ? 'checkbox' : type === 'radio' ? 'radio' : /date|month/.test(type) ? 'date' : type === 'file' ? 'file' : type === 'hidden' ? 'hidden' : 'input') : e.getAttribute('role') === 'tab' ? 'tab' : e.getAttribute('role') === 'menuitem' ? 'menuitem' : tag === 'summary' ? 'menu' : tag === 'a' ? 'link' : 'button';
    return {kind, label: labelOf(e), name: e.name || '', key: keyOf(e), required: !!e.required, disabled: !!e.disabled || e.getAttribute('aria-disabled') === 'true', visible: vis(e), form: !!e.closest('form')};
  }).filter(c => c.kind !== 'hidden');
  const tables = [...scope.querySelectorAll('table')].filter(vis).map(t => { const heads = [...t.querySelectorAll('thead th')].map(th => clean(th.innerText)); const body = [...t.querySelectorAll('tbody tr')]; const money = [...t.querySelectorAll('thead th')].map((th, i) => /amount|total|debit|credit|balance|price|cost|value|\(home\)|\$/i.test(th.innerText) ? i : -1).filter(i => i >= 0); const misaligned = money.filter(i => body.slice(0, 5).some(r => { const c = r.children[i]; return c && /\d/.test(c.innerText) && !/right|end/.test(getComputedStyle(c).textAlign); })).map(i => heads[i]); return {headers: heads, rows: body.length, moneyColumnsNotRightAligned: misaligned}; });
  const forms = [...scope.querySelectorAll('form')].filter(vis).map(f => ({key: [...f.getAttributeNames()].find(a => a.startsWith('data-')) || '', fields: [...f.querySelectorAll('input:not([type=hidden]),select,textarea')].length, required: [...f.querySelectorAll('[required]')].length, submit: clean(f.querySelector('button[type=submit],button:not([type])')?.innerText)}));
  const visible = sel => [...scope.querySelectorAll(sel)].some(vis);
  const state = visible('.srp-alert.error,.tegh-health-error,[role=alert].error') ? 'error' : visible('[aria-busy="true"],.srp-loading') ? 'loading' : visible('.srp-empty') && !tables.some(t => t.rows > 1) ? 'empty' : 'populated';
  const head = [...scope.querySelectorAll('h1,h2')].find(vis);
  const fonts = [...new Set([...scope.querySelectorAll('h1,h2,h3,p,td,th,label,button')].filter(vis).slice(0, 400).map(e => { const s = getComputedStyle(e); return `${e.tagName.toLowerCase()} ${s.fontSize}/${s.fontWeight}`; }))];
  return {key: page?.dataset.srpPage || location.hash || 'unknown', module: page?.dataset.srpModule || '', title: clean(head?.innerText), state, controls, tables, forms, fonts, scrollHeight: document.scrollingElement.scrollHeight, width: innerWidth};
}

// Runs in the page: text whose colour does not stand out from what is actually behind it (WCAG 2.x contrast:
// 4.5:1 for normal text, 3:1 for large text: 24px, or 18.66px bold). Walks up to the first opaque background,
// taking the first colour of a gradient. Returns at most 25 distinct problems.
export function contrastReview() {
  const parse = c => { const m = String(c).match(/[\d.]+/g); if (!m) return null; let [r, g, b, a = 1] = m.map(Number); if (/srgb/.test(c)) { r *= 255; g *= 255; b *= 255; } return {r, g, b, a: m.length > 3 ? a : 1}; };
  const lum = ({r, g, b}) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const mix = (top, bot) => ({r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1});
  const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); const img = s.backgroundImage; if (img && img !== 'none') { const m = img.match(/rgba?\([^)]*\)|color\([^)]*\)/); if (m) { const c = parse(m[0]); if (c) { layers.push({...c, a: Math.max(c.a, .95)}); break; } } } const c = parse(s.backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= .95) break; } } let out = {r: 255, g: 255, b: 255, a: 1}; for (let i = layers.length - 1; i >= 0; i--) out = mix(layers[i], out); return out; };
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > .2 && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight * 3; };
  const out = [], seen = new Set();
  for (const e of document.querySelectorAll('body *')) {
    if (out.length >= 25) break;
    if (!e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
    if (/^(SCRIPT|STYLE|OPTION|NOSCRIPT)$/.test(e.tagName) || e.closest('[aria-hidden=true],.sr-only,.visually-hidden,svg') || !vis(e)) continue;
    const s = getComputedStyle(e), fg = parse(s.color); if (!fg) continue; const bg = bgOf(e), f = mix(fg, bg);
    const L1 = lum(f), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const px = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700, large = px >= 24 || (bold && px >= 18.66), need = large ? 3 : 4.5;
    if (ratio + 0.05 >= need) continue;
    const text = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const sig = e.tagName + '|' + text; if (seen.has(sig)) continue; seen.add(sig);
    out.push({text, tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 50), ratio: Math.round(ratio * 100) / 100, need, fg: s.color, bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`, size: px});
  }
  return out;
}
