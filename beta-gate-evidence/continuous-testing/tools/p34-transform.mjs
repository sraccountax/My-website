// P3.4: table starts and "no rows" lines drawn with uiTableHead / uiEmptyRow. Their output is byte-identical to the
// hand-written markup (tests/ui-blocks.test.mjs), so they are used directly, not behind the switch. Only fragments inside a
// template literal and without ${...} in headings or text are changed (TypeScript parser); every change is listed.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const ts = createRequire(process.env.TSDIR + '/')('typescript');
const dir = process.argv[2], apply = process.argv[3] === '--apply';
const headRe = /<div class="srp-table-wrap"><table class="srp-table( [\w -]+)?"><thead><tr>((?:<th(?: class="[\w -]+")?>[^<$`]*<\/th>)+)<\/tr><\/thead><tbody>/g;
const emptyRe = /<tr><td colspan="(\d+)" class="srp-empty">([^<$`]*)<\/td><\/tr>/g;
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js') && !p.split(path.sep).includes('ui')) files.push(p); } })(dir);
let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8'), edits = [];
  for (const m of src.matchAll(headRe)) { const ths = [...m[2].matchAll(/<th(?: class="([\w -]+)")?>([^<]*)<\/th>/g)].map(t => t[1] ? `[${JSON.stringify(t[2])},${JSON.stringify(t[1])}]` : JSON.stringify(t[2])); edits.push({ at: m.index, len: m[0].length, call: `uiTableHead([${ths.join(',')}]${m[1] ? ',' + JSON.stringify(m[1].trim()) : ''})`, text: m[0] }); }
  for (const m of src.matchAll(emptyRe)) edits.push({ at: m.index, len: m[0].length, call: `uiEmptyRow(${m[1]},${JSON.stringify(m[2])})`, text: m[0] });
  if (!edits.length) continue;
  const sf = ts.createSourceFile(file, `(function(){${src}\n})`, ts.ScriptTarget.ES2022, true), off = '(function(){'.length;
  const inTemplate = pos => { let ok = false; (function visit(n) { if (n.getStart(sf) <= pos + off && pos + off < n.end) { if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isNoSubstitutionTemplateLiteral(n)) ok = true; ts.forEachChild(n, visit); } })(sf); return ok; };
  let out = src;
  for (const e of edits.sort((a, b) => b.at - a.at)) { const ok = inTemplate(e.at); if (!ok) { console.log(`SKIP ${path.relative(dir, file)} @${e.at} ${e.text.slice(0, 80)}`); continue; } total++; out = out.slice(0, e.at) + '${' + e.call + '}' + out.slice(e.at + e.len); }
  if (apply && out !== src) fs.writeFileSync(file, out);
}
console.log(`${total} fragments ${apply ? 'changed' : 'would change'}`);
