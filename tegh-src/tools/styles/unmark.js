// Stage A: drop !important from the source declarations the probes proved redundant, and nothing else.
// A declaration qualifies only when every longhand it sets (Chromium's expansion) was, in EVERY probe file given:
//   never untestable, and over all probes matched on at least one screen and changed nothing anywhere.
// Kept: declarations Chromium does not understand (vendor fallbacks), duplicated longhands in one rule, anything a probe
// never saw applied (hover/focus/dialog-only states, other pages).
// usage: node unmark.js <srcDir> <outDir> <expand.json> <report.json> <probe.json>...
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, out, expFile, repFile, ...probes] = process.argv.slice(2);
const exp = JSON.parse(fs.readFileSync(expFile, 'utf8'));
const agg = {};
for (const f of probes) { const r = JSON.parse(fs.readFileSync(f, 'utf8')).result;
  for (const [id, rec] of Object.entries(r)) for (const [n, x] of Object.entries(rec)) { const a = ((agg[id] ||= {})[n] ||= { m: 0, c: 0, u: 0 }); a.m += x.m; a.c += x.c; a.u += x.u; } }
fs.mkdirSync(out, { recursive: true });
const rep = { files: {}, total: { important: 0, removed: 0, kept: { changed: 0, unseen: 0, untestable: 0, unknownToChromium: 0, duplicate: 0 } } };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) {
  const key = f.replace(/\.css$/, ''); let n = 0; const fr = rep.files[key] = { important: 0, removed: 0 };
  const root = postcss.parse(fs.readFileSync(path.join(src, f), 'utf8'), { from: f });
  root.walkRules(rule => {
    const imps = rule.nodes.filter(d => d.type === 'decl' && d.important);
    if (!imps.length) return;
    const id = `${key}:${n++}`, a = agg[id] || {};
    const longs = imps.map(d => exp[d.prop + '\u0001' + d.value] || []);
    const count = {}; rule.nodes.filter(d => d.type === 'decl').forEach(d => (exp[d.prop + '\u0001' + d.value] || [d.prop]).forEach(l => { count[l] = (count[l] || 0) + 1; }));
    imps.forEach((d, i) => {
      fr.important++; rep.total.important++;
      const L = longs[i]; let why = null;
      if (!L.length) why = 'unknownToChromium';
      else if (L.some(l => count[l] > 1)) why = 'duplicate';
      else for (const l of L) { const x = a[l]; if (!x || !x.m) { why = 'unseen'; break; } if (x.u) { why = 'untestable'; break; } if (x.c) { why = 'changed'; break; } }
      if (why) { rep.total.kept[why]++; return; }
      d.important = false; fr.removed++; rep.total.removed++;
    });
  });
  fs.writeFileSync(path.join(out, f), root.toString());
}
fs.writeFileSync(repFile, JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep.total));
