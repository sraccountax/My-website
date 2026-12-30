// Stage A A3b: every !important declaration in the current source as a set-probe candidate [id, prop, longhands], except
// those Chromium does not understand (vendor fallbacks) and those whose longhands are set twice in one rule.
// usage: node gen-cands.js <srcDir> <expand.json> <out.json>
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, expFile, outFile] = process.argv.slice(2); const exp = JSON.parse(fs.readFileSync(expFile, 'utf8'));
const removedList = [], skipped = { unknownToChromium: 0, duplicate: 0 };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css')).sort()) { const key = f.replace(/\.css$/, ''); let n = 0;
  postcss.parse(fs.readFileSync(path.join(src, f), 'utf8')).walkRules(rule => { const imps = rule.nodes.filter(d => d.type === 'decl' && d.important); if (!imps.length) return; const id = `${key}:${n++}`;
    const count = {}; rule.nodes.filter(d => d.type === 'decl').forEach(d => (exp[d.prop + '\u0001' + d.value] || [d.prop]).forEach(l => { count[l] = (count[l] || 0) + 1; }));
    imps.forEach(d => { const L = exp[d.prop + '\u0001' + d.value] || []; if (!L.length) return skipped.unknownToChromium++; if (L.some(l => count[l] > 1)) return skipped.duplicate++; removedList.push([id, d.prop, L]); }); }); }
fs.writeFileSync(outFile, JSON.stringify({ removedList, skipped })); console.log(JSON.stringify({ candidates: removedList.length, skipped }));
