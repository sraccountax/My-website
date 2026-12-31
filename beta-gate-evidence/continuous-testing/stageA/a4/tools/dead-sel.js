// Stage A A4: find rules that can never match because a class or id their selector requires appears nowhere in the app's
// markup or scripts. Conservative: tokens inside :not()/:is()/:where()/:has() and attribute selectors are ignored, and a
// token counts as present if it, or a prefix of it ending in '-' or '_' that occurs in a script string, appears anywhere.
// usage: node dead-sel.js <stylesDir> <webRoot> <out.json> [coverage runs...]   (with runs: only rules never used)
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, web, out, ...runs] = process.argv.slice(2);
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (/\.(js|mjs|html|php|json|svg)$/.test(e.name)) files.push(p); } })(web);
const text = files.map(f => fs.readFileSync(f, 'utf8')).join('\n');
const prefixes = new Set(); for (const m of text.matchAll(/['"`]([A-Za-z][\w-]*[-_])['"`$]/g)) prefixes.add(m[1]);
for (const m of text.matchAll(/['"`]([A-Za-z][\w-]*[-_])\$\{/g)) prefixes.add(m[1]);
const present = new Map(); const has = t => { if (present.has(t)) return present.get(t);
  let ok = text.includes(t); if (!ok) for (const p of (process.env.NOPFX ? [] : prefixes)) if (t.startsWith(p)) { ok = true; break; } present.set(t, ok); return ok; };
const used = {}; for (const r of runs) for (const [f, o] of Object.entries(JSON.parse(fs.readFileSync(r, 'utf8')).used)) { const s = (used[f] ||= new Set()); o.forEach(x => s.add(x)); }
const strip = s => { let o = '', d = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '(') d++; else if (c === ')') d--; else if (!d) o += c; } return o.replace(/\[[^\]]*\]/g, ''); };
const res = { dead: [], deadFlags: 0, rulesWithFlags: 0, flags: 0 };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css')).sort()) {
  const root = postcss.parse(fs.readFileSync(path.join(src, f), 'utf8'));
  root.walkRules(r => { if (r.parent && r.parent.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
    const n = r.nodes.filter(d => d.type === 'decl' && d.important).length; if (!n) return; res.rulesWithFlags++; res.flags += n;
    if (runs.length && used[f] && used[f].has(r.source.start.offset)) return;
    const missing = []; const sels = r.selectors; let allDead = true;
    for (const s of sels) { const toks = [...strip(s).matchAll(/([.#])(-?[_a-zA-Z][\w-]*)/g)].map(m => m[2]); const miss = toks.filter(t => !has(t));
      if (!miss.length) { allDead = false; break; } missing.push(miss[0]); }
    if (allDead) { res.dead.push({ file: f, line: r.source.start.line, flags: n, selector: r.selector.slice(0, 120), missing }); res.deadFlags += n; } });
}
res.sources = files.length; fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ sources: files.length, rulesWithFlags: res.rulesWithFlags, flags: res.flags, deadRules: res.dead.length, deadFlags: res.deadFlags }));
