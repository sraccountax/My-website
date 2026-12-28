// P3.4: every uiTableHead / uiEmptyRow call in the screen sources has only literal arguments, so it can be run here; its
// output must be the markup the screen wrote before (checked against the previous version of each file when git is
// available, and against the block definitions' fixed shape always). usage: node tests/ui-tables.test.mjs
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url'; import { execFileSync } from 'child_process';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'portal');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const ctx = { String, Array }; vm.createContext(ctx);
vm.runInContext(`${read('core/0002-_.js').split('\n').find(l => /const esc =/.test(l))}\n${read('ui/0004b-uiBlocks.js')}\n;globalThis.__t={uiTableHead,uiEmptyRow};`, ctx);
const t = ctx.__t; let n = 0, fails = 0, calls = 0;
const eq = (label, got, want) => { n++; if (got !== want) { fails++; console.log(`FAIL ${label}\n  got  ${got}\n  want ${want}`); } };
eq('head', t.uiTableHead(['Date', ['Amount', 'srp-money']]), '<div class="srp-table-wrap"><table class="srp-table"><thead><tr><th>Date</th><th class="srp-money">Amount</th></tr></thead><tbody>');
eq('head class', t.uiTableHead(['A'], 'srp-wide-table'), '<div class="srp-table-wrap"><table class="srp-table srp-wide-table"><thead><tr><th>A</th></tr></thead><tbody>');
eq('empty', t.uiEmptyRow(4, 'No rows.'), '<tr><td colspan="4" class="srp-empty">No rows.</td></tr>');
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && !p.split(path.sep).includes('ui')) files.push(p); } })(dir);
const base = process.env.UI_TABLES_BASE; // a git revision whose sources are the hand-written markup (proof run)
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8'); if (!/\$\{ui(TableHead|EmptyRow)\(/.test(src)) continue;
  const back = src.replace(/\$\{(ui(?:TableHead|EmptyRow)\((?:"(?:[^"\\]|\\.)*"|\[[^\]]*\]|[\d,\[\]" ]|\])*\))\}/g, (all, call) => { calls++; return vm.runInContext(call.replace(/^ui/, '__t.ui'), Object.assign(ctx, {})); });
  if (/\$\{ui(TableHead|EmptyRow)\(/.test(back)) { fails++; console.log(`FAIL ${path.relative(dir, file)}: a call with non-literal arguments`); }
  if (base) { const old = execFileSync('git', ['show', `${base}:tegh-src/portal/${path.relative(dir, file)}`], { encoding: 'utf8' }); eq(`${path.relative(dir, file)} equals ${base}`, back === old ? 'same' : 'differs', 'same'); }
}
console.log(`${calls} block calls${base ? ` compared with ${base}` : ''}; ${n} checks, ${fails} failures`); if (fails || !calls) process.exitCode = 1;
