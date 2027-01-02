// P3.3: required form fields of the given area folders drawn with uiField behind the shared-parts switch.
// <label[ class="c"]>Text<control required ...>[...</select>]</label>  ->  ${uiBlocksOn()?uiField("Text",`<control...>`,"c"):`<original>`}
// Only fragments inside a template literal are changed (TypeScript parser); every change is listed.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const ts = createRequire(process.env.TSDIR + '/')('typescript');
const [dir, areas, flag] = [process.argv[2], process.argv[3].split(','), process.argv[4]];
const re = /<label( class="([\w -]+)")?>([A-Z][A-Za-z0-9 ,'\/&().-]{0,48})(<(input|select|textarea)\b(?:[^<>`]|\$\{[^`{}]*\})*?>(?:(?:[^`]|\$\{[^`]*?\})*?<\/(?:select|textarea)>)?)<\/label>/g;
let total = 0;
for (const area of areas) for (const f of fs.readdirSync(path.join(dir, area)).filter(f => f.endsWith('.js'))) {
  const file = path.join(dir, area, f), src = fs.readFileSync(file, 'utf8'), edits = [];
  for (const m of src.matchAll(re)) {
    const control = m[4], tag = control.match(/^<[^>]*>/)[0];
    if (control.includes('`') || /<label/.test(control) || !/\srequired\b/.test(tag)) continue;
    if (/\$\{/.test(m[3])) continue;
    edits.push({ at: m.index, len: m[0].length, text: m[0], call: `uiField(${JSON.stringify(m[3])},\`${control}\`${m[2] ? ',' + JSON.stringify(m[2]) : ''})` });
  }
  if (!edits.length) continue;
  const sf = ts.createSourceFile(file, `(function(){${src}\n})`, ts.ScriptTarget.ES2022, true), off = '(function(){'.length;
  const inTemplate = pos => { let ok = false; (function visit(n) { if (n.getStart(sf) <= pos + off && pos + off < n.end) { if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isNoSubstitutionTemplateLiteral(n)) ok = true; ts.forEachChild(n, visit); } })(sf); return ok; };
  let out = src;
  for (const e of edits.sort((a, b) => b.at - a.at)) {
    const ok = inTemplate(e.at); console.log(`${ok ? 'change' : 'SKIP'}  ${area}/${f} @${e.at}  ${e.text.slice(0, 90)}`);
    if (!ok) continue; total++;
    out = out.slice(0, e.at) + '${uiBlocksOn()?' + e.call + ':`' + e.text + '`}' + out.slice(e.at + e.len);
  }
  if (flag === '--apply' && out !== src) fs.writeFileSync(file, out);
}
console.log(`${total} fields ${flag === '--apply' ? 'changed' : 'would change'}`);
