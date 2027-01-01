// Stage A L5. mark: copy SRC sheets to OUT; in each sheet with a tegh-overrides.stack block, mark every top-level child
// (--tegh-f:<id> on each style rule inside it) and append a marked copy of that child to the end of the sheet's tegh-stack block.
// The probe page switches between the two copies.  fold: write the real folded sheets, keeping the children listed in KEEP.
// usage: node foldmark.js mark SRC OUT   |   node foldmark.js fold SRC OUT keep.json   (keep.json: {"keep":[ids]})
const fs = require('fs'), path = require('path'), postcss = require('postcss');
const [mode, src, out, keepFile] = process.argv.slice(2);
const keep = new Set(keepFile ? JSON.parse(fs.readFileSync(keepFile, 'utf8')).keep : []);
fs.mkdirSync(out, { recursive: true }); const units = []; let folded = 0, kept = 0;
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css')).sort()) {
  const css = fs.readFileSync(path.join(src, f), 'utf8'); const root = postcss.parse(css);
  const ov = root.nodes.find(n => n.type === 'atrule' && n.name === 'layer' && n.params.trim() === 'tegh-overrides.stack');
  const st = root.nodes.find(n => n.type === 'atrule' && n.name === 'layer' && n.params.trim() === 'tegh-stack');
  if (!ov) { fs.copyFileSync(path.join(src, f), path.join(out, f)); continue; }
  if (!st) throw new Error('no tegh-stack block in ' + f);
  ov.nodes.filter(n => n.type !== 'comment').forEach((n, i) => {
    const id = `${f.replace(/\.css$/, '')}#${i}`;
    if (mode === 'mark') {
      const mark = x => { if (x.type === 'rule') x.prepend(postcss.decl({ prop: '--tegh-f', value: id })); else if (x.nodes) x.each(mark); };
      mark(n); st.append(n.clone()); units.push(id);
    } else if (keep.has(id)) kept++; else { st.append(n.clone()); n.remove(); folded++; }
  });
  if (mode === 'fold' && !ov.nodes.some(n => n.type !== 'comment')) ov.remove();
  fs.writeFileSync(path.join(out, f), root.toString());
}
if (mode === 'mark') fs.writeFileSync(path.join(out, 'units.json'), JSON.stringify(units));
console.log(mode === 'mark' ? `marked ${units.length} units` : `folded ${folded}, kept ${kept}`);
