// A4 L3 input: every inline style in the app's templates and scripts, with what is known about the element it sits on.
// Template tags: <tag ... class="..." ... style="...">. Script writes: el.style.x = / setProperty / cssText, with the
// classes named within 400 characters before it (querySelector, className, classList) as a hint, else "unknown".
const fs = require('fs'), path = require('path'); const [web, out] = process.argv.slice(2);
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (/\.(js|mjs|html|php)$/.test(e.name) && !/xlsx|index-Bsx|pdfStatementImport|pdf\.worker/.test(e.name)) files.push(p); } })(web);
const kebab = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const res = []; const props = s => [...s.matchAll(/(?:^|;)\s*(-{0,2}[a-z][a-z-]*)\s*:/g)].map(m => m[1]);
for (const f of files) { const t = fs.readFileSync(f, 'utf8'); const rf = path.relative(web, f);
  for (const m of t.matchAll(/<([a-z][a-z0-9-]*)\b([^<>]{0,600}?)\bstyle=\\?(["'])(.*?)\\?\3([^<>]{0,600}?)>/gs)) { const attrs = m[2] + ' ' + m[5];
    const cm = attrs.match(/\bclass=\\?["']([^"']*)["']/); const cls = cm ? cm[1] : '';
    res.push({ f: rf, kind: 'attr', tag: m[1], cls: /\$\{/.test(cls) ? cls.replace(/\$\{[^}]*\}/g, '*') : cls, props: props(m[4]) }); }
  for (const m of t.matchAll(/\.style\.(?:setProperty\(\s*['"]([a-z-]+)['"]|([a-zA-Z]+)\s*=(?!=))/g)) { if (m[2] === 'cssText') continue;
    const before = t.slice(Math.max(0, m.index - 400), m.index); const hint = [...before.matchAll(/(?:querySelector(?:All)?\(\s*['"`]([^'"`]+)|className\s*=\s*['"`]([^'"`]+)|classList\.add\(\s*['"`]([^'"`]+))/g)].map(x => x[1] || x[2] || x[3]).slice(-2);
    res.push({ f: rf, kind: 'js', props: [m[1] || kebab(m[2])], hint }); }
  for (const m of t.matchAll(/cssText\s*\+?=\s*(['"`])([^'"`]*)\1/g)) res.push({ f: rf, kind: 'cssText', props: props(m[2]), hint: [] }); }
fs.writeFileSync(out, JSON.stringify(res, null, 0));
const by = {}; for (const r of res) { by[r.kind] = (by[r.kind] || 0) + 1; }
console.log(JSON.stringify(by), 'attr without class:', res.filter(r => r.kind === 'attr' && !r.cls).length, 'attr with dynamic class:', res.filter(r => r.kind === 'attr' && r.cls.includes('*')).length);
