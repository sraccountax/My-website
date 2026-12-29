// Stage A: make a probe copy of the style sheets. Every rule that holds an !important declaration gets one extra custom
// property `--tegh-r: <file>:<n>` so the browser probe can tell which source rule a CSSOM rule came from. The probe copy is
// only for measuring; it is never shipped.
// usage: node mark.js <srcDir> <outDir> <index.json>
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, out, idxFile] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const index = {};
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) {
  const root = postcss.parse(fs.readFileSync(path.join(src, f), 'utf8'), { from: f });
  let n = 0; const key = f.replace(/\.css$/, '');
  root.walkRules(rule => {
    const imps = rule.nodes.filter(d => d.type === 'decl' && d.important);
    if (!imps.length) return;
    const id = `${key}:${n++}`;
    index[id] = { selector: rule.selector, decls: imps.map(d => ({ prop: d.prop, value: d.value })) };
    rule.append(postcss.decl({ prop: '--tegh-r', value: id }));
  });
  fs.writeFileSync(path.join(out, f), root.toString());
}
fs.writeFileSync(idxFile, JSON.stringify(index));
console.log(Object.keys(index).length, 'rules with !important marked');
