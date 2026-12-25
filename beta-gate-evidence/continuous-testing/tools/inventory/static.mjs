// Static inventory: what the shipped source defines (screens, menu items, report catalogue, routes, dialogs), with a
// fingerprint of every asset so a round can tell when the inventory must be rebuilt. Writes /srv/gate/inventory/static.json.
import fs from 'fs'; import crypto from 'crypto';
const WWW = process.argv[2] || '/srv/gate/www', OUT = process.argv[3] || '/srv/gate/inventory/static.json';
const files = [...fs.readdirSync(WWW + '/assets').filter(f => /\.(js|css)$/.test(f)).map(f => 'assets/' + f), ...fs.readdirSync(WWW + '/api').filter(f => f.endsWith('.php')).map(f => 'api/' + f), ...fs.readdirSync(WWW).filter(f => /\.(php|html)$/.test(f))];
const fp = {}; for (const f of files) fp[f] = crypto.createHash('sha256').update(fs.readFileSync(`${WWW}/${f}`)).digest('hex').slice(0, 16);
const slug = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const js = files.filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(`${WWW}/${f}`, 'utf8')]);
const screens = new Map(), menu = [], reports = [], dialogs = new Map(), routes = new Map();
for (const [f, s] of js) {
  for (const m of s.matchAll(/showPage\(\s*['"`]([a-z0-9][a-z0-9:_-]*)['"`]\s*,\s*['"`]([^'"`]{1,90})['"`]/g)) if (!screens.has(m[1])) screens.set(m[1], {id: 'SCR-' + slug(m[1]), key: m[1], title: m[2], file: f});
  for (const m of s.matchAll(/(?:openDialog|openModal|showDialog|confirmAction|teghConfirm)\(\s*\{?\s*(?:title\s*:\s*)?['"`]([^'"`]{3,80})['"`]/g)) if (!dialogs.has(m[1])) dialogs.set(m[1], {id: 'DLG-' + slug(m[1]), title: m[1], file: f});
  for (const m of s.matchAll(/clean===['"]([a-z0-9][a-z0-9:_-]*)['"]/g)) routes.set(m[1], {id: 'RTE-' + slug(m[1]), route: m[1], file: f});
}
// Menus: the `const menus={ 'Module':[ ['Item',()=>…], … ], … }` block of the portal.
const portal = js.find(([f]) => /tegh-portal-v\d+\.js$/.test(f))?.[1] || '';
const mStart = portal.search(/const menus\s*=\s*\{/);
if (mStart >= 0) {
  let depth = 0, i = portal.indexOf('{', mStart), end = i; for (; end < portal.length; end++) { const c = portal[end]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) break; } }
  const block = portal.slice(i, end + 1); let mod = null;
  for (const line of block.split('\n')) { const mm = /^\s*['"]?([A-Za-z][A-Za-z &]+?)['"]?\s*:\s*\[/.exec(line); if (mm) mod = mm[1]; for (const it of line.matchAll(/\[\s*'([^']{2,80})'\s*,\s*\(\)\s*=>/g)) if (mod) menu.push({id: 'MNU-' + slug(mod) + '--' + slug(it[1]), module: mod, item: it[1]}); }
}
for (const m of portal.matchAll(/\{group:'([^']+)',name:'([^']+)'/g)) reports.push({id: 'RPT-' + slug(m[2]), group: m[1], name: m[2]});
const out = {generatedAt: new Date().toISOString(), www: WWW, fingerprint: crypto.createHash('sha256').update(JSON.stringify(fp)).digest('hex').slice(0, 16), files: fp,
  counts: {screens: screens.size, menuItems: menu.length, reports: reports.length, dialogs: dialogs.size, routes: routes.size},
  screens: [...screens.values()], menu, reports, dialogs: [...dialogs.values()], routes: [...routes.values()]};
fs.mkdirSync(OUT.replace(/\/[^/]+$/, ''), {recursive: true}); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify({fingerprint: out.fingerprint, counts: out.counts}));
