// P3.2: put the report filter From / To fields and the standard period list behind the shared-parts switch.
// Each hand-written fragment F becomes ${uiBlocksOn()?<block call>:`F`}. Only fragments inside a template literal are
// changed (checked with the TypeScript parser); every change is listed.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const ts = createRequire(process.env.TSDIR + '/')('typescript');
const dir = process.argv[2], apply = process.argv[3] === '--apply';
const dateRe = /<label>From<input name="(\w+)" type="date" value="\$\{esc\(([\w.]+)\)\}"( required)?><\/label><label>To<input name="(\w+)" type="date" value="\$\{esc\(([\w.]+)\)\}"( required)?><\/label>/g;
const periodRe = /<label>(Standard [Pp]eriod)<select name="preset">\$\{periodOptions\(fiscalEnd\)\}<\/select><\/label>/g;
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && !p.includes('/ui/')) files.push(p); } })(dir);
let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8'); const edits = [];
  for (const m of src.matchAll(dateRe)) { if (!!m[3] !== !!m[6]) continue;
    const opts = [`start:${m[2]}`, `end:${m[5]}`]; if (!m[3]) opts.push('required:false'); if (m[1] !== 'start') opts.push(`startName:'${m[1]}'`); if (m[4] !== 'end') opts.push(`endName:'${m[4]}'`);
    edits.push({ at: m.index, len: m[0].length, text: m[0], call: `uiDateRange({${opts.join(',')}})` }); }
  for (const m of src.matchAll(periodRe)) edits.push({ at: m.index, len: m[0].length, text: m[0], call: m[1] === 'Standard period' ? 'uiPeriodSelect(periodOptions(fiscalEnd))' : `uiPeriodSelect(periodOptions(fiscalEnd),'${m[1]}')` });
  if (!edits.length) continue;
  // inside a template literal? find the innermost template node spanning each edit
  const sf = ts.createSourceFile(file, `(function(){${src}\n})`, ts.ScriptTarget.ES2022, true); const off = '(function(){'.length;
  const inTemplate = pos => { let ok = false; (function visit(n) { if (n.getStart(sf) <= pos + off && pos + off < n.end) { if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isNoSubstitutionTemplateLiteral(n)) ok = true; ts.forEachChild(n, visit); } })(sf); return ok; };
  let out = src;
  for (const e of edits.sort((a, b) => b.at - a.at)) {
    const ok = inTemplate(e.at);
    console.log(`${ok ? 'change' : 'SKIP (not in a template)'}  ${path.relative(dir, file)} @${e.at}  ${e.call}`);
    if (!ok) continue; total++;
    out = out.slice(0, e.at) + '${uiBlocksOn()?' + e.call + ':`' + e.text + '`}' + out.slice(e.at + e.len);
  }
  if (apply && out !== src) fs.writeFileSync(file, out);
}
console.log(`${total} fragments ${apply ? 'changed' : 'would change'}`);
