// For every !important source declaration (index.json from mark.js), ask Chromium which longhand properties it sets.
// usage: node expand.mjs <index.json> <out.json>
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [idxFile, outFile] = process.argv.slice(2);
const index = JSON.parse(fs.readFileSync(idxFile, 'utf8'));
const pairs = [...new Set(Object.values(index).flatMap(r => r.decls.map(d => JSON.stringify([d.prop, d.value]))))].map(s => JSON.parse(s));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const p = await b.newPage();
const res = await p.evaluate(pairs => pairs.map(([prop, value]) => { const el = document.createElement('div'); el.style.setProperty(prop, value, 'important'); return [...el.style]; }), pairs);
const out = {}; pairs.forEach(([prop, value], i) => { out[prop + '\u0001' + value] = res[i]; });
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(pairs.length, 'declarations;', res.filter(r => !r.length).length, 'not understood by Chromium');
await b.close();
