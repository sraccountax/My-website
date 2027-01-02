// Q7: compare two screenshot folders from q7-shots.mjs. A screen differs when more than THRESHOLD of its pixels differ
// (pixelmatch, anti-aliasing ignored). Writes a diff image for each differing screen. usage: node q7-diff.mjs <dirA> <dirB> <outDir>
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire('/srv/gate/tools-q/');
const { PNG } = require('pngjs'); const pixelmatch = require('pixelmatch');
const [A, Bd, out] = process.argv.slice(2), THRESHOLD = Number(process.env.THRESHOLD || 0.001);
fs.mkdirSync(out, { recursive: true });
const ia = JSON.parse(fs.readFileSync(`${A}/index.json`, 'utf8')), ib = new Map(JSON.parse(fs.readFileSync(`${Bd}/index.json`, 'utf8')).map(x => [x.name, x]));
const rows = [];
for (const x of ia) {
  if (x.skipped || !ib.has(x.name) || ib.get(x.name).skipped) { rows.push({ where: x.where, result: 'not compared' }); continue; }
  const a = PNG.sync.read(fs.readFileSync(`${A}/${x.name}`)), b = PNG.sync.read(fs.readFileSync(`${Bd}/${x.name}`));
  if (a.width !== b.width || a.height !== b.height) { rows.push({ where: x.where, result: 'size differs' }); continue; }
  const d = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: 0.1 });
  const share = n / (a.width * a.height);
  if (share > THRESHOLD) fs.writeFileSync(`${out}/${x.name}`, PNG.sync.write(d));
  rows.push({ where: x.where, pixels: n, share: +share.toFixed(5), result: share > THRESHOLD ? 'DIFFERS' : n > 0 ? 'small' : 'same' });
}
fs.writeFileSync(`${out}/report.json`, JSON.stringify(rows, null, 1));
const c = rows.reduce((m, r) => (m[r.result] = (m[r.result] || 0) + 1, m), {});
console.log(JSON.stringify(c)); for (const r of rows.filter(r => r.result !== 'same')) console.log(r.result, r.where, r.share ?? '', r.pixels ?? '', 'px');
