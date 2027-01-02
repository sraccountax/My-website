// Stage A A3b: keep only the set-probe candidates whose rule was used in at least one coverage run (coverage.mjs). Rule ids
// are numbered exactly as mark.js numbers them. usage: node cands-used.js <srcDir> <cands.json> <out.json> <coverage.json>...
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, candFile, outFile, ...runs] = process.argv.slice(2);
const used = {}; for (const r of runs) for (const [f, offs] of Object.entries(JSON.parse(fs.readFileSync(r, 'utf8')).used)) { const s = (used[f] ||= new Set()); offs.forEach(o => s.add(o)); }
const usedIds = new Set();
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) { const key = f.replace(/\.css$/, ''); let n = 0; const u = used[f] || new Set();
  postcss.parse(fs.readFileSync(path.join(src, f), 'utf8')).walkRules(rule => { if (!rule.nodes.some(d => d.type === 'decl' && d.important)) return; const id = `${key}:${n++}`; if (u.has(rule.source.start.offset)) usedIds.add(id); }); }
const all = JSON.parse(fs.readFileSync(candFile, 'utf8')).removedList, removedList = all.filter(([id]) => usedIds.has(id));
fs.writeFileSync(outFile, JSON.stringify({ removedList, usedRuleIds: [...usedIds], runs: runs.map(r => path.basename(r)) }));
console.log(JSON.stringify({ candidates: all.length, inUsedRules: removedList.length, usedRulesWithFlags: usedIds.size }));
