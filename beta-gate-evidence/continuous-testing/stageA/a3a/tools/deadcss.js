// Stage A A3a: find style rules that can never match, statically.
// A selector is dead when one of the classes, ids or attribute names it requires (outside :not/:is/:where/:has and other
// functional pseudo-classes) appears nowhere in the app corpus: every JS, MJS, HTML, PHP and JSON file of the deployed web
// root, with the style sheets themselves excluded. A token counts as present when it occurs as a substring anywhere, or when
// it starts with a prefix the code builds class names from ('foo-'+x, `foo-${x}`). data-* attributes also count as present
// when their dataset name (data-foo-bar -> fooBar) occurs. This errs toward keeping rules.
// usage: node deadcss.js <cssDir> <webRoot> <report.json> [outDir]   (outDir: write copies with dead selectors/rules removed)
const postcss = require('postcss'), sp = require('postcss-selector-parser'), fs = require('fs'), path = require('path');
const [cssDir, web, repFile, outDir] = process.argv.slice(2);
const exts = /\.(js|mjs|html|php|json|txt|svg|sql|md|htaccess)$/i, files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (exts.test(e.name) && fs.statSync(p).size < 20e6) files.push(p); } })(web);
const corpus = files.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const prefixes = new Set();
for (const m of corpus.matchAll(/([A-Za-z][A-Za-z0-9_-]*[-_])(?:['"`]\s*\+|\$\{)/g)) prefixes.add(m[1]);
const cache = new Map();
const present = t => { if (cache.has(t)) return cache.get(t); let r = corpus.includes(t) || [...prefixes].some(p => p.length >= 3 && t.startsWith(p));
  cache.set(t, r); return r; };
const camel = n => n.replace(/^data-/, '').replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const FUNC = new Set([':not', ':is', ':where', ':has', ':matches', ':-webkit-any', ':-moz-any', ':nth-child', ':nth-last-child', ':host', ':host-context', ':global']);
function deadTokens(selStr) {
  const missing = [];
  try {
    sp(root => root.each(sel => sel.walk(n => {
      let q = n.parent; while (q && q.type !== 'selector') q = q.parent; // the nearest enclosing selector
      for (let a = n.parent; a; a = a.parent) if (a.type === 'pseudo' && FUNC.has(a.value.toLowerCase())) return; // inside a functional pseudo
      if (n.type === 'class' && !present(n.value)) missing.push('.' + n.value);
      else if (n.type === 'id' && !present(n.value)) missing.push('#' + n.value);
      else if (n.type === 'attribute') { const a = n.attribute; if (!present(a) && !(a.startsWith('data-') && present(camel(a)))) missing.push('[' + a + ']'); }
    }))).processSync(selStr);
  } catch (e) { return null; } // unparsable: keep
  return missing;
}
const rep = { corpusFiles: files.length, files: {}, total: { rules: 0, deadRules: 0, deadSelectors: 0, important: 0, importantInDead: 0 } };
if (outDir) fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(cssDir).filter(f => f.endsWith('.css')).sort()) {
  const root = postcss.parse(fs.readFileSync(path.join(cssDir, f), 'utf8'), { from: f });
  const st = { rules: 0, deadRules: 0, deadSelectors: 0, important: 0, importantInDead: 0, examples: [] };
  root.walkRules(rule => {
    if (rule.parent && rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    st.rules++; const imp = rule.nodes.filter(d => d.type === 'decl' && d.important).length; st.important += imp;
    const sels = rule.selectors, keep = [], dead = [];
    for (const s of sels) { const m = deadTokens(s); (m && m.length ? dead : keep).push(m && m.length ? [s, m] : s); }
    if (!dead.length) return;
    st.deadSelectors += dead.length;
    if (!keep.length) { st.deadRules++; st.importantInDead += imp; if (st.examples.length < 8) st.examples.push(dead[0][0].slice(0, 120) + '  missing ' + dead[0][1].slice(0, 3).join(' ')); if (outDir) rule.remove(); }
    else if (outDir) rule.selectors = keep;
  });
  if (outDir) { root.walkAtRules(a => { if (a.nodes && !a.nodes.length) a.remove(); }); fs.writeFileSync(path.join(outDir, f), root.toString()); }
  rep.files[f] = st; for (const k of Object.keys(rep.total)) rep.total[k] += st[k];
}
fs.writeFileSync(repFile, JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep.total), 'corpus files', files.length, 'dynamic prefixes', prefixes.size);
