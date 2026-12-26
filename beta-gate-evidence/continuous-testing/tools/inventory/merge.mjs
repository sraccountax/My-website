// Merges the static inventory and every runtime configuration into /srv/gate/inventory/inventory.json:
// one entry per screen and per control with a stable test ID, where it was seen, and the coverage matrix.
// Usage: node merge.mjs <runDir> [round]
import fs from 'fs';
const RUN = process.argv[2] || '/srv/gate/inventory/run', ROUND = process.argv[3] || '', BASE = process.env.GATE_INV_BASE || '/srv/gate/inventory';
const st = JSON.parse(fs.readFileSync(BASE + '/static.json', 'utf8'));
const slug = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
// The required matrix: every dimension value is covered at least once against the owner baseline (pairwise with the baseline).
const REQUIRED = [
  ['owner', 'full', 'side', 'light', 1440, 'Canada'], ['admin', 'full', 'side', 'light', 1440, 'Canada'], ['editor', 'full', 'side', 'light', 1440, 'Canada'],
  ['viewer', 'full', 'side', 'light', 1440, 'Canada'], ['stock_keeper', 'full', 'side', 'light', 1440, 'Canada'], ['owner', 'guided', 'side', 'light', 1440, 'Canada'],
  ['owner', 'full', 'side', 'dark', 1440, 'Canada'], ['owner', 'full', 'top', 'light', 1440, 'Canada'], ['owner', 'full', 'side', 'light', 390, 'Canada'],
  ['owner', 'full', 'side', 'light', 768, 'Canada'], ['owner', 'full', 'side', 'light', 1920, 'Canada'], ['owner', 'full', 'side', 'light', 1440, 'India'],
  ['owner', 'full', 'side', 'light', 1440, 'United Kingdom'], ['owner', 'guided', 'side', 'dark', 390, 'Canada'], ['owner', 'full', 'side', 'light', 1440, 'India (India edition)']];
const cfgTag = c => `${c.role}|${c.mode}|${c.layout}|${c.theme}|${c.width}|${c.country}`;
const runs = fs.readdirSync(RUN).filter(f => f.endsWith('-inventory.json')).map(f => JSON.parse(fs.readFileSync(`${RUN}/${f}`, 'utf8')));
const screens = new Map(), controls = new Map(), deepTried = {};
for (const r of runs) {
  const tag = cfgTag(r.config);
  for (const s of r.screens) {
    if (s.deepLink) { (deepTried[s.deepLink.route] = deepTried[s.deepLink.route] || []).push(`${tag}: opened ${s.deepLink.opened}`); continue; }
    const sid = 'SCR-' + slug(s.key === 'unknown' ? s.where : s.key);
    const S = screens.get(sid) || {id: sid, key: s.key, module: s.module, titles: [], paths: [], states: {}, seenIn: [], shots: [], tables: [], forms: []};
    if (s.title && !S.titles.includes(s.title)) S.titles.push(s.title); if (!S.paths.includes(s.where)) S.paths.push(s.where);
    S.states[s.state] = (S.states[s.state] || 0) + 1; if (!S.seenIn.includes(tag)) S.seenIn.push(tag); if (s.shot) S.shots.push({config: tag, file: s.shot});
    for (const t of s.tables || []) if (!S.tables.some(x => x.headers.join('|') === t.headers.join('|'))) S.tables.push(t);
    for (const f of s.forms || []) if (!S.forms.some(x => x.key === f.key)) S.forms.push(f);
    screens.set(sid, S);
    const count = {};
    for (const c of s.controls || []) {
      const base = `CTL-${sid.slice(4)}-${c.kind}-${slug(c.key || c.name || c.label)}`; count[base] = (count[base] || 0) + 1; const id = count[base] > 1 ? `${base}-${count[base]}` : base;
      const C = controls.get(id) || {id, screen: sid, kind: c.kind, label: c.label, name: c.name, key: c.key, required: c.required, seenIn: [], disabledIn: [], hiddenIn: []};
      if (!C.seenIn.includes(tag)) C.seenIn.push(tag); if (c.disabled && !C.disabledIn.includes(tag)) C.disabledIn.push(tag); if (!c.visible && !C.hiddenIn.includes(tag)) C.hiddenIn.push(tag);
      controls.set(id, C);
    }
  }
}
const ran = new Set(runs.map(r => cfgTag(r.config)));
const required = REQUIRED.map(a => ({role: a[0], mode: a[1], layout: a[2], theme: a[3], width: a[4], country: a[5]})).map(c => ({...c, tag: cfgTag(c), executed: ran.has(cfgTag(c))}));
// Source screens never reached at runtime are listed by key, so nothing is silently unaccounted for.
const reachedKeys = new Set([...screens.values()].map(s => s.key));
// R224: each unreached screen says why: its deep link opened another screen (needs data, a role or an edition the run did not have), or no run tried it.
const SKIP = /^(company-delete|platform-|system-incidents|qa-guardian|site-release-settings)/;
const unreachedStatic = st.screens.filter(s => !reachedKeys.has(s.key)).map(s => ({...s, reason: SKIP.test(s.key) ? 'not opened on purpose (destructive or platform-owner only)' : deepTried[s.key] ? 'deep link opened another screen' : 'not tried (no deep-link pass in these runs)', deepLink: deepTried[s.key] || []}));
const kinds = {}; for (const c of controls.values()) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
const inv = {round: ROUND, generatedAt: new Date().toISOString(), sourceFingerprint: st.fingerprint,
  totals: {screens: screens.size, controls: controls.size, controlKinds: kinds, tables: [...screens.values()].reduce((n, s) => n + s.tables.length, 0), forms: [...screens.values()].reduce((n, s) => n + s.forms.length, 0), staticScreens: st.screens.length, staticScreensNotReached: unreachedStatic.length, menuItems: st.menu.length, reports: st.reports.length},
  coverage: {requiredConfigs: required.length, executed: required.filter(c => c.executed).length, configs: required, notInMatrix: 'The full product of roles x modes x layouts x themes x widths x countries (5x2x2x3x4x3 = 720) is not run; each value is covered against the owner baseline above. Combinations outside this list are untested.'},
  unreachedStatic, screens: [...screens.values()], controls: [...controls.values()]};
fs.writeFileSync(BASE + '/inventory.json', JSON.stringify(inv, null, 1));
console.log(JSON.stringify({totals: inv.totals, executed: inv.coverage.executed + '/' + inv.coverage.requiredConfigs}));
