// A4 L2 eligibility: a property family (a property with its shorthand/longhand relatives) can be converted only as a whole,
// so that no remaining !important on that family starts beating a converted declaration it used to lose to.
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, inl, ...runs] = process.argv.slice(2);
const inline = fs.readFileSync(inl, 'utf8').split('\n').filter(Boolean).filter(p => !/^(style|cssText|http|https|data|url|javascript|mailto|tel)$/.test(p));
const rel = (a, b) => a === b || a.startsWith(b + '-') || b.startsWith(a + '-');
const used = {}; for (const r of runs) for (const [f, o] of Object.entries(JSON.parse(fs.readFileSync(r, 'utf8')).used)) { const s = (used[f] ||= new Set()); o.forEach(x => s.add(x)); }
const flags = [];
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css') && f !== 'tegh-client-view-r133.css')) postcss.parse(fs.readFileSync(path.join(src, f), 'utf8')).walkDecls(d => { if (!d.important) return;
  let a = d.parent, legacy = false, pa = false, kf = false;
  for (; a; a = a.parent) if (a.type === 'atrule') { if (a.name === 'layer' && /legacy/.test(a.params)) legacy = true; if (/keyframes/.test(a.name)) kf = true; if (a.name === 'media' && /print|reduced-motion|forced-colors|prefers-contrast/.test(a.params)) pa = true; }
  const visited = !!(used[f] && d.parent.source && used[f].has(d.parent.source.start.offset));
  flags.push({ f, prop: d.prop.toLowerCase(), legacy, pa, kf, visited, inl: inline.some(q => rel(q, d.prop.toLowerCase())) }); });
// union-find over properties related by shorthand/longhand
const props = [...new Set(flags.map(x => x.prop))]; const par = Object.fromEntries(props.map(p => [p, p])); const find = p => par[p] === p ? p : (par[p] = find(par[p]));
for (const a of props) for (const b of props) if (a < b && rel(a, b)) par[find(a)] = find(b);
const fam = {}; for (const x of flags) (fam[find(x.prop)] ||= []).push(x);
let ok = 0, okFlags = 0, blocked = 0, blockedFlags = 0, keepPA = 0; const why = {};
for (const [k, xs] of Object.entries(fam)) { const conv = xs.filter(x => !x.legacy && !x.pa && !x.kf);
  const bad = conv.some(x => !x.visited && x.inl) || xs.some(x => x.pa && !/print/.test(''));
  keepPA += xs.filter(x => x.pa).length;
  if (!conv.some(x => !x.visited && x.inl) && !xs.some(x => x.pa)) { ok++; okFlags += conv.length; } else { blocked++; blockedFlags += conv.length; why[k] = conv.length; } }
console.log(JSON.stringify({ families: Object.keys(fam).length, convertibleFamilies: ok, convertibleFlags: okFlags, blockedFamilies: blocked, blockedFlags, printA11y: keepPA, legacy: flags.filter(x => x.legacy).length }));
console.log(Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 30).map(x => x.join(':')).join(' '));
