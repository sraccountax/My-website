// Stage A A3b: join coverage runs (coverage.mjs) to the source rules and count !important flags by whether their rule was
// ever used. A rule counts as used when Chrome reported a used rule starting at the rule's start offset in that file.
// usage: node covreport.js <cssDir> <out.json> <coverage1.json> [coverage2.json ...]
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [cssDir, out, ...runs] = process.argv.slice(2);
const used = {}; for (const r of runs) { const d = JSON.parse(fs.readFileSync(r, 'utf8')); for (const [f, offs] of Object.entries(d.used)) { const s = (used[f] ||= new Set()); offs.forEach(o => s.add(o)); } }
const rep = { runs: runs.map(r => path.basename(r)), files: {}, total: { rules: 0, usedRules: 0, important: 0, importantUsed: 0, matched: 0 } };
for (const f of fs.readdirSync(cssDir).filter(f => f.endsWith('.css')).sort()) {
  const src = fs.readFileSync(path.join(cssDir, f), 'utf8'), root = postcss.parse(src, { from: f }), u = used[f] || new Set();
  const st = { rules: 0, usedRules: 0, important: 0, importantUsed: 0, matched: 0, unusedImportantExamples: [] };
  root.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    st.rules++; const imp = rule.nodes.filter(d => d.type === 'decl' && d.important).length; st.important += imp;
    const off = rule.source.start.offset; const hit = u.has(off);
    if (hit) { st.usedRules++; st.importantUsed += imp; st.matched++; }
    else if (imp && st.unusedImportantExamples.length < 6) st.unusedImportantExamples.push(rule.selector.slice(0, 110));
  });
  st.unmatchedOffsets = [...u].filter(o => !0).length - st.matched; // used offsets that did not line up with a rule start (should be ~0)
  rep.files[f] = st; for (const k of Object.keys(rep.total)) rep.total[k] += st[k];
}
fs.writeFileSync(out, JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep.total));
