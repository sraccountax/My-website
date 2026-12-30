// Stage A set probe: turns ALL candidate !important declarations off together on each screen (CSSOM) and requires every
// computed value they could affect to stay the same. When something changes, the culprits are found among the candidates for
// the changed properties by bisection and kept. Repeats over all screens until a full pass changes nothing (the set is safe jointly).
// (cssx/mark.js) and are served by request routing, so nothing on the server changes.
// A3b: also probes the sign-in page, top-bar panels, Create items and the side menu (extra-states.mjs). Whether a rule ever
// matched comes from the rule-usage coverage (coverage.mjs), not from here: only used, unkept candidates may be removed.
// usage: node style-setprobe2.mjs <companyId> <menu.json> <probeCssDir> <out.json> [light|dark] [width]   (env CANDS=<removed-list json>, IN=<previous out.json to start from>)
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { signInStates, appStates } from './extra-states.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, cssDir, outFile, scheme = 'light', width = '1440'] = process.argv.slice(2);
const B = 'https://gate.test:8445', W = +width, H = W < 600 ? 844 : 900;
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const label = a => typeof a === 'object' ? (a.tab ? a.tab + ' › ' : '') + String(a.card).replace(/([a-z])([A-Z])/, '$1 ¦ $2').split(' ¦ ')[0] : a;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1', '--font-render-hinting=none', '--disable-lcd-text'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, colorScheme: scheme, reducedMotion: 'reduce', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
let served = 0;
await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => {
  const f = new URL(route.request().url()).pathname.split('/').pop();
  const local = `${cssDir}/${f}`;
  if (!fs.existsSync(local)) return route.continue();
  served++; return route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(local) });
});
const p = await ctx.newPage();
const cands = JSON.parse(fs.readFileSync(process.env.CANDS, 'utf8')).removedList; // [id, prop, longhands]
let keep = new Set(process.env.IN ? JSON.parse(fs.readFileSync(process.env.IN, 'utf8')).keep : []); // "id\u0001prop" kept important
const run = (units, keepArr) => p.evaluate(([units, keepArr]) => {
  const keepS = new Set(keepArr);
  const rules = new Map(); const walk = list => { for (const r of list) { if (r instanceof CSSStyleRule) { const id = r.style.getPropertyValue('--tegh-r').trim(); if (id) (rules.get(id) || rules.set(id, []).get(id)).push(r); if (r.cssRules?.length) walk(r.cssRules); } else if (r.cssRules) walk(r.cssRules); } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch (e) {} }
  // units present on this page: [key, cssomRule, longhands]
  const U = []; for (const [id, prop, longs] of units) { const key = id + '\u0001' + prop; if (keepS.has(key)) continue; for (const r of rules.get(id) || []) { const ls = longs.filter(l => r.style.getPropertyPriority(l) === 'important'); if (ls.length) U.push([key, r, ls]); } }
  const INH = /^(color$|font|line-height|letter-spacing|word-spacing|text-|white-space|visibility|cursor|direction|list-style|quotes|-webkit-text-|-webkit-font-smoothing|border-(collapse|spacing)|caption-side|empty-cells|tab-size|hyphens|word-break|overflow-wrap|writing-mode|color-scheme|accent-color|caret-color|paint-order|pointer-events|image-rendering|orphans|widows|font-)/;
  const els = [...document.querySelectorAll('*')];
  // toggle by rewriting the rule's own text: reading a longhand of a var() shorthand returns '', so setProperty would delete it
  const orig = new Map(), offs = new Map();
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lhCache = new Map(), dummy = document.createElement('div');
  const longsOf = (name, val) => { if (!lhCache.has(name)) { dummy.style.cssText = ''; dummy.style.cssText = name + ':' + val; lhCache.set(name, [...dummy.style]); } return lhCache.get(name); };
  const strip = (t, name) => t.replace(new RegExp('(^|;\\s*)(' + esc(name) + '\\s*:[^;]*?)\\s*!\\s*important', 'g'), '$1$2');
  const apply = r => { const o = orig.get(r), set = offs.get(r); let t = o; const want = [...set.values()].flat(); for (const prop of [...set.keys(), ...want]) t = strip(t, prop);
    if (r.style.cssText !== t) r.style.cssText = t;
    const left = want.filter(l => r.style.getPropertyPriority(l) === 'important');
    if (left.length) { for (const d of t.split(/;\s*/)) { const m = d.match(/^([-a-z]+)\s*:(.*?)\s*!\s*important$/); if (m && longsOf(m[1], m[2]).some(l => left.includes(l))) t = strip(t, m[1]); } if (r.style.cssText !== t) r.style.cssText = t; } };
  const off = (list, on) => { const touched = new Set(); for (const [key, r, ls] of list) { if (!orig.has(r)) { orig.set(r, r.style.cssText); offs.set(r, new Map()); } const prop = key.split('\u0001')[1]; on ? offs.get(r).delete(prop) : offs.get(r).set(prop, ls); touched.add(r); } touched.forEach(apply); };
  const props = [...new Set(U.flatMap(u => u[2]))];
  const read = ps => { const v = new Array(els.length * 3); els.forEach((el, i) => { for (const [k, pe] of [[0, null], [1, '::before'], [2, '::after']]) { const cs = getComputedStyle(el, pe); v[i * 3 + k] = ps.map(n => cs.getPropertyValue(n)).join('\u0001'); } }); return v; };
  const diffProps = (a, b, ps) => { const out = new Set(); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { const x = a[i].split('\u0001'), y = b[i].split('\u0001'); ps.forEach((n, j) => { if (x[j] !== y[j]) out.add(n); }); } return [...out]; };
  if (!U.length) return { units: 0, culprits: [] };
  off(U, false); const stuck = U.filter(([, r, ls]) => ls.some(l => r.style.getPropertyPriority(l) === 'important')).map(u => u[0]); off(U, true);
  const base = read(props); off(U, false); let now = read(props); let changed = diffProps(base, now, props); off(U, true);
  const culprits = [], flaky = []; let guard = 0;
  while (changed.length && guard++ < 400) {
    // suspects: units that set a changed property (inherited ones may come from any unit setting that property)
    const ch = new Set(changed); const remaining = U.filter(u => !culprits.includes(u));
    let sus = remaining.filter(u => u[2].some(l => ch.has(l)));
    const ps = [...ch]; const b0 = read(ps);
    const badWith = (others) => list => { off(others, false); off(list, false); const r = read(ps).some((v, i) => v !== b0[i]); off(list, true); off(others, true); return r; };
    let bad = badWith(remaining.filter(u => !sus.includes(u)));
    // knock-on values (height, width, inherited colour) may come from a unit that does not set that property: search all remaining units
    if (!sus.length || !bad(sus)) { sus = remaining; bad = badWith([]); }
    if (!bad(sus)) { flaky.push(...ps); break; } // the change does not reproduce: log it; the snapshot diff decides
    let lo = 0, hi = sus.length; // smallest bad prefix
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (bad(sus.slice(0, mid))) hi = mid; else lo = mid; }
    culprits.push(sus[hi - 1]);
    const rest = U.filter(u => !culprits.includes(u)); off(rest, false); now = read(props); changed = diffProps(base, now, props); off(rest, true);
  }
  for (const [r, o] of orig) if (r.style.cssText !== o) r.style.cssText = o;
  return { stuck: stuck.slice(0, 10), stuckN: stuck.length, units: U.length, culprits: [...new Set(culprits.map(u => u[0]))], unresolved: changed.length ? changed.slice(0, 10) : null, flaky: flaky.length ? [...new Set(flaky)].slice(0, 10) : null };
}, [units, keepArr]);
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
const log = []; let pass = 0;
const probeHere = async (where, pass) => { const t0 = Date.now(); const o = await run(cands, [...keep]); let added = 0;
  o.culprits.forEach(k => { if (!keep.has(k)) { keep.add(k); added++; } });
  log.push({ pass, where, stuckN: o.stuckN, stuck: o.stuck, units: o.units, culprits: o.culprits.length, unresolved: o.unresolved, flaky: o.flaky, ms: Date.now() - t0 });
  fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], log })); return added; };
// the sign-in states first (logged out), repeated until a pass keeps nothing more
for (let sp = 1; sp <= 4; sp++) { let added = 0; await signInStates(p, B, () => p.addStyleTag({ content: FREEZE }), async where => { added += await probeHere('sign-in pass: ' + where, sp); }); if (!added) break; }
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
const uidOwner = (await import('child_process')).execSync(`mysql -N -e "SELECT id FROM ${process.env.GATE_DB || 'tegh_gate2'}.users WHERE email='owner@gate.test'"`).toString().trim();
const wantMode = process.env.MODE === 'guided' ? 'owner' : 'accountant'; // the same experience-mode key the crawl sets
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [cid, `tegh-experience-mode-v2:${uidOwner}:${cid}`, wantMode]);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
{ const got = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode); if ((process.env.MODE === 'guided') !== (got === 'guided')) { console.error(`mode not applied: wanted ${process.env.MODE || 'full'}, page ${got}`); process.exit(3); } }
await p.waitForTimeout(1500);
await p.addStyleTag({ content: FREEZE });
while (pass++ < 4) {
  let added = 0;
  for (const [m, a] of menu) {
    const where = `${m} › ${label(a)}`;
    if (!(await openItem(p, m, a).catch(() => false))) { log.push({ pass, where, skipped: true }); continue; }
    await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(700); await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    added += await probeHere(where, pass);
  }
  await appStates(p, async where => { added += await probeHere(where, pass); });
  console.error(`pass ${pass}: kept ${added} more (total kept ${keep.size})`);
  if (!added) break;
}
fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], log, stable: true }));
console.log(`set probe: ${menu.length} screens, ${pass} passes, kept ${keep.size} of ${cands.length}, css served ${served}`);
await b.close();
