// Stage A A4 L1: put the stacked sheets in cascade layers without changing any declaration.
// Order: @layer tegh-legacy, tegh-stack, tegh-overrides. Existing top-level @layer tegh-legacy blocks stay where they are
// (wrapping them would turn them into sublayers); every other top-level node of a sheet goes, in its original order, into
// one @layer tegh-stack block. app.html's inline <style> is first in the document, so it declares the order and joins
// tegh-stack too. client-view.html loads only tegh-client-view-r133.css, which is left alone.
// usage: node layer1.js <stylesDir> <outDir> <app.html in> <app.html out>
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, out, appIn, appOut] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const ORDER = '@layer tegh-legacy, tegh-stack, tegh-overrides;';
const SKIP = new Set(['tegh-client-view-r133.css']);
const wrap = (css, first) => { const root = postcss.parse(css); const keep = [], stack = [];
  for (const n of root.nodes) (n.type === 'atrule' && n.name === 'layer' && /^tegh-legacy\s*$/.test(n.params) ? keep : stack).push(n);
  // a bare "@layer tegh-legacy;" statement is dropped: ORDER (declared first in the document) already names the layer
  const kept = keep.filter(n => n.nodes).map(n => n.toString());
  const body = stack.map(n => n.toString()).join('\n');
  return (first ? ORDER + '\n' : '') + kept.join('\n') + (kept.length ? '\n' : '') + `@layer tegh-stack {\n${body}\n}\n`; };
const rep = {};
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css'))) { const css = fs.readFileSync(path.join(src, f), 'utf8');
  if (SKIP.has(f)) { fs.writeFileSync(path.join(out, f), css); rep[f] = 'unchanged'; continue; }
  const o = wrap(css, f === 'tegh-foundation-r22.css'); fs.writeFileSync(path.join(out, f), o);
  const imp = s => (s.match(/!important/g) || []).length; if (imp(o) !== imp(css)) throw new Error('flag count changed in ' + f);
  rep[f] = imp(o); }
let h = fs.readFileSync(appIn, 'utf8'); const m = h.match(/<style>([\s\S]*?)<\/style>/); if (!m) throw new Error('no <style> in app.html');
h = h.replace(m[0], () => '<style>' + wrap(m[1], true) + '</style>'); fs.writeFileSync(appOut, h);
console.log(JSON.stringify({ files: Object.keys(rep).length, flags: Object.values(rep).filter(Number.isFinite).reduce((a, b) => a + b, 0) }));
