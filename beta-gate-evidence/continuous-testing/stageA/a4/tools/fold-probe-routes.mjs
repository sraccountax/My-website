// Stage A fold probe: turns ALL candidate !important declarations off together on each screen (CSSOM) and requires every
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
const menu = process.env.ROUTES_ONLY === '1' ? [] : JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const ROUTES = process.env.ROUTES ? JSON.parse(fs.readFileSync(process.env.ROUTES, 'utf8')) : []; // V-95: route-only screens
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
const units = JSON.parse(fs.readFileSync(`${cssDir}/units.json`, 'utf8'));
let keep = new Set(process.env.IN ? JSON.parse(fs.readFileSync(process.env.IN, 'utf8')).keep : []); // unit ids that must stay in tegh-overrides
const cands = units;
const run = (units, keepArr) => p.evaluate(([units, keepArr]) => {
  const keepS = new Set(keepArr), OFF = '.__tegh-fold-off';
  // every marked style rule, with the layer it sits in: [id, rule, inOverrides]
  const all = []; const walk = (list, ov) => { for (const r of list) {
    if (r instanceof CSSStyleRule) { const id = r.style.getPropertyValue('--tegh-f').trim(); if (id) all.push([id, r, ov]); if (r.cssRules?.length) walk(r.cssRules, ov); }
    else if (r.cssRules) walk(r.cssRules, ov || (typeof CSSLayerBlockRule !== 'undefined' && r instanceof CSSLayerBlockRule && r.name === 'tegh-overrides.stack')); } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules, false); } catch (e) {} }
  // original selectors, kept for the life of the page: a rule left switched off by an earlier screen must not be read as off
  const keepSel = window.__teghFoldSel || (window.__teghFoldSel = new WeakMap());
  for (const r of all.map(([, r]) => r)) if (!keepSel.has(r)) keepSel.set(r, r.selectorText);
  const sel = new Map(all.map(([, r]) => r).map(r => [r, keepSel.get(r)]));
  const byId = new Map(); for (const x of all) (byId.get(x[0]) || byId.set(x[0], []).get(x[0])).push(x);
  // fold(list, yes): yes = the copy in tegh-stack applies, no = the original in tegh-overrides applies
  const set = (r, on) => { const t = on ? sel.get(r) : OFF; if (r.selectorText !== t) r.selectorText = t; };
  const fold = (ids, yes) => { for (const id of ids) for (const [, r, ov] of byId.get(id) || []) set(r, ov ? !yes : yes); };
  fold([...byId.keys()], false); // the page as installed
  const els = [...document.querySelectorAll('*')];
  // units that match something on this page
  const U = [...byId.keys()].filter(id => !keepS.has(id) && byId.get(id).some(([, r, ov]) => ov && (() => { try { return els.some(e => e.matches(sel.get(r).replace(/::?(before|after|placeholder|marker|selection|-webkit-[a-z-]+|-moz-[a-z-]+|first-line|first-letter|backdrop|file-selector-button)(\([^)]*\))?/g, '') || '*')); } catch (e) { return true; } })()));
  const longs = id => [...new Set(byId.get(id).filter(x => x[2]).flatMap(([, r]) => [...r.style].filter(n => n !== '--tegh-f')))];
  const L = new Map(U.map(id => [id, longs(id)]));
  const props = [...new Set(U.flatMap(id => L.get(id)))];
  const read = ps => { const v = new Array(els.length * 3); els.forEach((el, i) => { for (const [k, pe] of [[0, null], [1, '::before'], [2, '::after']]) { const cs = getComputedStyle(el, pe); v[i * 3 + k] = ps.map(n => cs.getPropertyValue(n)).join('\u0001'); } }); return v; };
  const diffProps = (a, b, ps) => { const out = new Set(); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { const x = a[i].split('\u0001'), y = b[i].split('\u0001'); ps.forEach((n, j) => { if (x[j] !== y[j]) out.add(n); }); } return [...out]; };
  if (!U.length) return { units: 0, culprits: [] };
  const base = read(props); fold(U, true); let changed = diffProps(base, read(props), props); fold(U, false);
  const culprits = [], flaky = []; let guard = 0;
  while (changed.length && guard++ < 400) {
    const ch = new Set(changed); const remaining = U.filter(u => !culprits.includes(u));
    let sus = remaining.filter(u => L.get(u).some(l => ch.has(l)));
    const ps = [...ch]; const b0 = read(ps);
    const badWith = others => list => { fold(others, true); fold(list, true); const r = read(ps).some((v, i) => v !== b0[i]); fold(list, false); fold(others, false); return r; };
    let bad = badWith(remaining.filter(u => !sus.includes(u)));
    if (!sus.length || !bad(sus)) { sus = remaining; bad = badWith([]); }
    if (!bad(sus)) { flaky.push(...ps); break; }
    let lo = 0, hi = sus.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (bad(sus.slice(0, mid))) hi = mid; else lo = mid; }
    culprits.push(sus[hi - 1]);
    const rest = U.filter(u => !culprits.includes(u)); fold(rest, true); changed = diffProps(base, read(props), props); fold(rest, false);
  }
  return { units: U.length, culprits: [...new Set(culprits)], unresolved: changed.length ? changed.slice(0, 10) : null, flaky: flaky.length ? [...new Set(flaky)].slice(0, 10) : null };
}, [units, keepArr]);
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
const log = []; let pass = 0;
const probeHere = async (where, pass) => { const t0 = Date.now(); const o = await run(cands, [...keep]); let added = 0;
  o.culprits.forEach(k => { if (!keep.has(k)) { keep.add(k); added++; } });
  log.push({ pass, where, units: o.units, ids: o.culprits, culprits: o.culprits.length, unresolved: o.unresolved, flaky: o.flaky, ms: Date.now() - t0 });
  fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], log })); return added; };
// the sign-in states first (logged out), repeated until a pass keeps nothing more
if (process.env.ROUTES_ONLY !== '1') for (let sp = 1; sp <= 4; sp++) { let added = 0; await signInStates(p, B, () => p.addStyleTag({ content: FREEZE }), async where => { added += await probeHere('sign-in pass: ' + where, sp); }); if (!added) break; }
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
  for (const k of ROUTES) {
    const where = `route: ${k}`; await p.keyboard.press('Escape').catch(() => {});
    await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, k);
    await p.waitForTimeout(600);
    await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(700);
    const opened = await p.evaluate(() => [...document.querySelectorAll('.srp-page')].pop()?.dataset.srpPage || '');
    if (!(opened === k || opened.startsWith(k))) { log.push({ pass, where, skipped: true }); continue; }
    await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    added += await probeHere(where, pass);
  }
  if (process.env.ROUTES_ONLY !== '1') await appStates(p, async where => { added += await probeHere(where, pass); });
  console.error(`pass ${pass}: kept ${added} more (total kept ${keep.size})`);
  if (!added) break;
}
fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], log, stable: true }));
console.log(`fold probe: ${menu.length + ROUTES.length} screens, ${pass} passes, kept ${keep.size} of ${cands.length}, css served ${served}`);
await b.close();
