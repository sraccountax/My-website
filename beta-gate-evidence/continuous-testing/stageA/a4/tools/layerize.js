// Stage A A4 L3: move every !important declaration (except print, reduced-motion, forced-colors and contrast blocks, and
// keyframes, where !important makes a declaration ignored) into the overrides layer as a normal declaration.
// Why the cascade stays the same:
//   - important beats normal, and a later layer beats an earlier one for normal declarations, so tegh-overrides beats
//     every normal declaration in tegh-legacy and tegh-stack, as the flag did;
//   - for important declarations layers count in reverse, so a tegh-legacy flag beat a tegh-stack flag whatever the
//     specificity. The converted ones go into two sublayers, tegh-overrides.stack then tegh-overrides.legacy, so the
//     legacy ones still win;
//   - inside one sublayer, specificity then source order decide, as they did among the flags. Each sheet appends its
//     overrides blocks at its end, so sheet order and source order are kept;
//   - NOT the same: a normal inline style (style attribute or element.style) beat no flag but beats any layered normal
//     declaration. That is what the inline-style trace and conflict check are for.
// Each converted declaration keeps its selector and its at-rule context (@media, @supports, @container), without the layer.
// usage: node layerize.js <stylesDir> <outDir> <app.html in> <app.html out> [report.json]
const postcss = require('postcss'), fs = require('fs'), path = require('path');
const [src, out, appIn, appOut, repOut] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const OLD = '@layer tegh-legacy, tegh-stack, tegh-overrides;';
const ORDER = '@layer tegh-legacy, tegh-stack, tegh-overrides.stack, tegh-overrides.legacy;';
const ALONE = new Set(['tegh-client-view-r133.css']);
const KEEP = /\bprint\b|prefers-reduced-motion|forced-colors|prefers-contrast/;
const report = { converted: 0, kept: 0, keptBy: {}, files: {}, decls: [] };
const convert = (css, name) => { const root = postcss.parse(css); const moved = { stack: [], legacy: [] }; let kept = 0, conv = 0;
  root.walkDecls(d => { if (!d.important) return;
    const chain = []; let layer = null, keep = null;
    for (let p = d.parent; p && p.type !== 'root'; p = p.parent) {
      if (p.type === 'atrule') {
        if (p.name === 'layer') { if (!p.parent || p.parent.type === 'root') layer = p.params.trim(); else chain.unshift({ name: p.name, params: p.params }); continue; }
        if (/keyframes$/.test(p.name)) keep = 'keyframes';
        else if (KEEP.test(p.params)) keep = p.params.match(KEEP)[0];
        chain.unshift({ name: p.name, params: p.params }); } }
    if (keep) { kept++; report.keptBy[keep] = (report.keptBy[keep] || 0) + 1; return; }
    if (layer !== 'tegh-legacy' && layer !== 'tegh-stack') throw new Error(`${name}: flag outside tegh-legacy/tegh-stack: ${d.parent.selector} { ${d.prop} }`);
    const rule = d.parent; if (rule.type !== 'rule') throw new Error(`${name}: flag not in a style rule: ${d.toString()}`);
    moved[layer === 'tegh-legacy' ? 'legacy' : 'stack'].push({ chain, selector: rule.selector, decl: `${d.prop}: ${d.value}` });
    report.decls.push({ file: name, layer, at: chain.map(c => `@${c.name} ${c.params}`).join(' '), selector: rule.selector, prop: d.prop, value: d.value });
    conv++; d.remove(); if (!rule.nodes.length) { let r = rule; while (r.parent && r.parent.type !== 'root' && r.parent.nodes.length === 1) r = r.parent; r.remove(); } });
  // consecutive converted declarations of one rule and context go back into one rule
  const emit = list => { const groups = []; for (const m of list) { const k = JSON.stringify(m.chain) + '\u0000' + m.selector;
      const last = groups[groups.length - 1]; if (last && last.k === k) last.decls.push(m.decl); else groups.push({ k, chain: m.chain, selector: m.selector, decls: [m.decl] }); }
    return groups.map(g => { let s = `${g.selector} { ${g.decls.join('; ')} }`; for (let i = g.chain.length - 1; i >= 0; i--) s = `@${g.chain[i].name} ${g.chain[i].params} { ${s} }`; return s; }).join('\n'); };
  let o = root.toString().replace(/\s+$/, '') + '\n';
  if (moved.stack.length) o += `@layer tegh-overrides.stack {\n${emit(moved.stack)}\n}\n`;
  if (moved.legacy.length) o += `@layer tegh-overrides.legacy {\n${emit(moved.legacy)}\n}\n`;
  if (o.includes(OLD)) o = o.replace(OLD, ORDER);
  report.converted += conv; report.kept += kept; report.files[name] = { converted: conv, kept }; return o; };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.css')).sort()) { const css = fs.readFileSync(path.join(src, f), 'utf8');
  fs.writeFileSync(path.join(out, f), ALONE.has(f) ? css : convert(css, f)); }
let h = fs.readFileSync(appIn, 'utf8'); const m = h.match(/<style>([\s\S]*?)<\/style>/); if (!m) throw new Error('no <style> in app.html');
h = h.replace(m[0], () => '<style>' + convert(m[1], 'app.html') + '</style>'); fs.writeFileSync(appOut, h);
if (repOut) fs.writeFileSync(repOut, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ converted: report.converted, kept: report.kept, keptBy: report.keptBy }));
