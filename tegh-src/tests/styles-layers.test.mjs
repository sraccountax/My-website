// Stage A A4 L1 + L3: the stacked style sheets sit in cascade layers, in the order @layer tegh-legacy, tegh-stack,
// tegh-overrides.stack, tegh-overrides.legacy, and app.html's inline <style> (the first style in the document) declares that
// order. L3 moved every !important flag into the overrides sublayers as a normal declaration; a flag may only remain in a
// print, reduced-motion, forced-colors or contrast block (L4 guard). Also a ratchet: the number of flags may only go down.
// usage: node tests/styles-layers.test.mjs   (exit code 1 on any failure)
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORDER = '@layer tegh-legacy, tegh-stack, tegh-overrides.stack, tegh-overrides.legacy;';
const ALONE = new Set(['tegh-client-view-r133.css']); // loaded on its own by client-view.html
const MAX_FLAGS = 21; // lower this when flags are removed; never raise it (was 2,168 before L3)
const KEEP = /\bprint\b|prefers-reduced-motion|forced-colors|prefers-contrast/;
let fail = 0; const bad = m => { fail++; console.log('FAIL ' + m); };
// top-level blocks of a sheet, skipping comments and strings
const top = css => { const out = []; let i = 0, depth = 0, start = 0;
  while (i < css.length) { const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 2; if (!depth) start = i; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1; i = j + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) { out.push(css.slice(start, i + 1).trim()); start = i + 1; } }
    else if (c === ';' && !depth) { out.push(css.slice(start, i + 1).trim()); start = i + 1; }
    i++; }
  if (css.slice(start).trim()) out.push(css.slice(start).trim()); return out.filter(Boolean); };
const check = (name, css, first) => { const t = top(css);
  if (first && t[0] !== ORDER) bad(`${name}: does not start with "${ORDER}"`);
  const rest = first ? t.slice(1) : t; let stack = 0;
  for (const b of rest) { if (/^@layer (tegh-legacy|tegh-overrides\.stack|tegh-overrides\.legacy)\s*\{/.test(b)) continue; if (/^@layer tegh-stack\s*\{/.test(b)) { stack++; continue; } bad(`${name}: unlayered top-level block: ${b.slice(0, 80)}`); }
  if (stack !== 1) bad(`${name}: expected one @layer tegh-stack block, found ${stack}`); };
// every !important must sit inside an at-rule whose prelude is print / reduced motion / forced colors / contrast
const flagContexts = (name, css) => { const pre = []; let i = 0, start = 0;
  while (i < css.length) { const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 2; start = i; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1; i = j + 1; continue; }
    if (c === '{') { pre.push(css.slice(start, i).trim()); start = i + 1; }
    else if (c === '}') { pre.pop(); start = i + 1; }
    else if (c === ';') start = i + 1;
    else if (c === '!' && /^!\s*important/i.test(css.slice(i, i + 12))) { if (!pre.some(p => p.startsWith('@') && KEEP.test(p))) bad(`${name}: !important outside print/accessibility: ${pre[pre.length - 1]?.slice(0, 80)}`); }
    i++; } };
const dir = path.join(root, 'styles'); let flags = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.css')).sort()) { const css = fs.readFileSync(path.join(dir, f), 'utf8');
  flags += (css.match(/!important/g) || []).length; if (!ALONE.has(f)) { check(f, css, f === 'tegh-foundation-r22.css'); flagContexts(f, css); } }
const app = fs.readFileSync(path.join(root, 'pages', 'app.html'), 'utf8'); const m = app.match(/<style>([\s\S]*?)<\/style>/);
if (!m) bad('pages/app.html: no <style>'); else { check('pages/app.html <style>', m[1], true); flagContexts('pages/app.html <style>', m[1]);
  if (app.indexOf('<style>') > app.indexOf('rel="stylesheet"')) bad('pages/app.html: <style> must come before the first style sheet'); }
// V-95 (and BK-05): rules that win only because they sit in tegh-overrides.stack. A more specific tegh-stack rule beats them
// if they are folded back, on screens the L5 fold probe did not reach. Each must stay inside an overrides block of its sheet.
const PINNED = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'styles-pinned-overrides.json'), 'utf8'));
for (const [f, sels] of Object.entries(PINNED)) { const t = top(fs.readFileSync(path.join(dir, f), 'utf8'));
  const ov = t.filter(b => /^@layer tegh-overrides\.stack\s*\{/.test(b)).join('\n').replace(/\s+/g, ' ');
  for (const sel of sels) if (!ov.includes(sel.replace(/\s+/g, ' '))) bad(`${f}: "${sel.slice(0, 80)}" must stay in @layer tegh-overrides.stack (V-95)`); }
if (flags > MAX_FLAGS) bad(`!important flags: ${flags}, budget ${MAX_FLAGS}`);
console.log(fail ? `${fail} failure(s)` : `styles-layers: ok (${flags} !important flags, budget ${MAX_FLAGS})`); process.exit(fail ? 1 : 0);
