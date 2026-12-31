// Stage A: carry set-probe keeps across a source change that only removed !important flags (rules unchanged and in the
// same order). Ids are numbered as mark.js numbers them. usage: node map-keeps.js <oldSrc> <newSrc> <keeps.json> <out.json>
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [oldSrc, newSrc, keepFile, outFile] = process.argv.slice(2);
const ids = (dir, f) => { const out = []; let n = 0; const key = f.replace(/\.css$/, '');
  postcss.parse(fs.readFileSync(path.join(dir, f), 'utf8')).walkRules(r => { const imp = r.nodes.filter(d => d.type === 'decl' && d.important);
    out.push({ id: imp.length ? `${key}:${n++}` : null, sel: r.selector, imp: new Set(imp.map(d => d.prop)) }); }); return out; };
const map = {}; let bad = 0;
for (const f of fs.readdirSync(newSrc).filter(f => f.endsWith('.css'))) { const a = ids(oldSrc, f), b = ids(newSrc, f);
  if (a.length !== b.length) throw new Error(f + ': rule count changed'); a.forEach((r, i) => { if (r.sel !== b[i].sel) throw new Error(f + ': rule order changed'); if (r.id) map[r.id] = b[i]; }); }
const keep = []; for (const k of JSON.parse(fs.readFileSync(keepFile, 'utf8')).keep) { const [id, prop] = k.split('\u0001'); const r = map[id];
  if (!r || !r.id) { bad++; continue; } keep.push(r.id + '\u0001' + prop); }
fs.writeFileSync(outFile, JSON.stringify({ keep })); console.log(JSON.stringify({ mapped: keep.length, unmapped: bad }));
