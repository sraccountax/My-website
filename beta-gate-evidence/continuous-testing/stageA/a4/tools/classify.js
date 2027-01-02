const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, inl, ...runs] = process.argv.slice(2);
const inline = fs.readFileSync(inl, 'utf8').split('\n').filter(Boolean).filter(p => !/^(style|cssText|http|https|data|url|javascript|mailto|tel)$/.test(p));
const conflicts = p => inline.some(q => q === p || p.startsWith(q + '-') || q.startsWith(p + '-'));
const used = {}; for (const r of runs) for (const [f, o] of Object.entries(JSON.parse(fs.readFileSync(r, 'utf8')).used)) { const s = (used[f] ||= new Set()); o.forEach(x => s.add(x)); }
const c = { legacyLayer: 0, printA11y: 0, keyframes: 0, visited: 0, unvisitedFree: 0, unvisitedInlineProp: 0 }; const byProp = {};
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) postcss.parse(fs.readFileSync(path.join(src, f), 'utf8')).walkDecls(d => { if (!d.important) return;
  let a = d.parent, inLegacy = false, pa = false, kf = false; const rule = d.parent;
  for (; a; a = a.parent) if (a.type === 'atrule') { if (a.name === 'layer') inLegacy = true; if (/keyframes/.test(a.name)) kf = true; if (a.name === 'media' && /print|reduced-motion|forced-colors|prefers-contrast/.test(a.params)) pa = true; }
  const k = kf ? 'keyframes' : inLegacy ? 'legacyLayer' : pa ? 'printA11y' : (used[f] && rule.source && used[f].has(rule.source.start.offset)) ? 'visited' : conflicts(d.prop) ? 'unvisitedInlineProp' : 'unvisitedFree';
  c[k]++; if (k === 'unvisitedInlineProp') byProp[d.prop] = (byProp[d.prop] || 0) + 1; });
console.log(JSON.stringify(c)); console.log(Object.entries(byProp).sort((a, b) => b[1] - a[1]).slice(0, 25).map(x => x.join(':')).join(' '));
