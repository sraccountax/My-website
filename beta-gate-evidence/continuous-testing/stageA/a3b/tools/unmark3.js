// Stage A: drop !important only from the declarations the set probe left removable: the probe2 candidates minus every
// declaration the set probe had to keep. usage: node unmark3.js <srcDir> <outDir> <candRep.json> <setprobe.json>
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, out, candFile, setFile] = process.argv.slice(2);
const keep = new Set(JSON.parse(fs.readFileSync(setFile, 'utf8')).keep);
const drop = new Set(JSON.parse(fs.readFileSync(candFile, 'utf8')).removedList.map(([id, prop]) => id + '\u0001' + prop).filter(k => !keep.has(k)));
fs.mkdirSync(out, { recursive: true }); let total = 0, removed = 0;
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) {
  const key = f.replace(/\.css$/, ''); let n = 0; const root = postcss.parse(fs.readFileSync(path.join(src, f), 'utf8'), { from: f });
  root.walkRules(rule => { const imps = rule.nodes.filter(d => d.type === 'decl' && d.important); if (!imps.length) return; const id = `${key}:${n++}`;
    imps.forEach(d => { total++; if (drop.has(id + '\u0001' + d.prop)) { d.important = false; removed++; } }); });
  fs.writeFileSync(path.join(out, f), root.toString());
}
console.log(JSON.stringify({ important: total, removed, left: total - removed, keptBySetProbe: keep.size }));
