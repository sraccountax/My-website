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
const units = JSON.parse(fs.readFileSync(`${cssDir}/units.json`, 'utf8'));
let keep = new Set(JSON.parse(fs.readFileSync(process.env.KEEP, 'utf8')).keep); // unit ids that must stay in tegh-overrides
const cands = units;
const found = new Map(process.env.IN ? Object.entries(JSON.parse(fs.readFileSync(process.env.IN, 'utf8')).why || {}) : []);
const run = (units, keepArr) => p.evaluate(([units, doneArr]) => {
  const done = new Set(doneArr), OFF = '.__tegh-fold-off';
  const all = [], every = []; let order = 0;
  const walk = (list, ov, layer, sheet) => { for (const r of list) {
    if (r instanceof CSSStyleRule) { every.push([r, layer, sheet, order++]); const id = r.style.getPropertyValue('--tegh-f').trim(); if (id) all.push([id, r, ov]); if (r.cssRules?.length) walk(r.cssRules, ov, layer, sheet); }
    else if (r.cssRules) { const isL = typeof CSSLayerBlockRule !== 'undefined' && r instanceof CSSLayerBlockRule; walk(r.cssRules, ov || (isL && r.name === 'tegh-overrides.stack'), isL ? r.name : layer, sheet); } } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules, false, '', (sh.href || 'inline').split('/').pop().split('?')[0]); } catch (e) {} }
  // original selectors, kept for the life of the page: a rule left switched off by an earlier screen must not be read as off
  const keepSel = window.__teghFoldSel || (window.__teghFoldSel = new WeakMap());
  for (const r of every.map(([r]) => r)) if (!keepSel.has(r)) keepSel.set(r, r.selectorText);
  const sel = new Map(every.map(([r]) => r).map(r => [r, keepSel.get(r)]));
  const byId = new Map(); for (const x of all) (byId.get(x[0]) || byId.set(x[0], []).get(x[0])).push(x);
  const set = (r, on) => { const t = on ? sel.get(r) : OFF; if (r.selectorText !== t) r.selectorText = t; };
  const fold = (ids, yes) => { for (const id of ids) for (const [, r, ov] of byId.get(id) || []) set(r, ov ? !yes : yes); };
  fold([...byId.keys()], false);
  const els = [...document.querySelectorAll('*')];
  const strip = s => s.replace(/::?(before|after|placeholder|marker|selection|-webkit-[a-z-]+|-moz-[a-z-]+|first-line|first-letter|backdrop|file-selector-button)(\([^)]*\))?/g, '') || '*';
  const m = (e, s) => { try { return e.matches(strip(s)); } catch (x) { return false; } };
  const out = {};
  for (const [id, xs] of byId) { if (done.has(id) || !units.includes(id)) continue;
    const ovRules = xs.filter(x => x[2]).map(x => x[1]);
    const props = [...new Set(ovRules.flatMap(r => [...r.style].filter(n => n !== '--tegh-f')))];
    const hit = els.filter(e => ovRules.some(r => m(e, sel.get(r)))); if (!hit.length) continue;
    const pe = ovRules.some(r => /::before/.test(sel.get(r))) ? '::before' : ovRules.some(r => /::after/.test(sel.get(r))) ? '::after' : null;
    const read = () => hit.map(e => { const cs = getComputedStyle(e, pe); return props.map(p => cs.getPropertyValue(p)); });
    const a = read(); fold([id], true); const b = read();
    let ei = -1, pi = -1; for (let i = 0; i < a.length && ei < 0; i++) for (let j = 0; j < props.length; j++) if (a[i][j] !== b[i][j]) { ei = i; pi = j; break; }
    if (ei < 0) { fold([id], false); continue; }
    const el = hit[ei], prop = props[pi], want = a[ei][pi];
    // rules that match this element and set this property, other than the unit's own copies
    const own = new Set(xs.map(x => x[1]));
    const cands = every.filter(([r]) => !own.has(r) && r.style.getPropertyValue(prop) !== '' && m(el, sel.get(r)));
    const val = () => getComputedStyle(el, pe).getPropertyValue(prop);
    const restores = list => { const was = list.map(([r]) => r.selectorText); list.forEach(([r]) => set(r, false)); const ok = val() === want; list.forEach(([r], i) => { r.selectorText = was[i]; }); return ok; };
    let rival = null, wide = false;
    if (!restores(cands)) { // the rival may set it through a var() shorthand (its longhands read as ''): try every rule that matches
      const more = every.filter(([r]) => !own.has(r) && m(el, sel.get(r)) && !cands.some(c => c[0] === r)); cands.push(...more); wide = true; }
    if (restores(cands)) { let lo = 0, hi = cands.length; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (restores(cands.slice(0, mid))) hi = mid; else lo = mid; }
      // the smallest prefix that restores ends with the rival; check it alone
      const c = cands[hi - 1]; rival = { wide, sheet: c[2], layer: c[1], selector: sel.get(c[0]).slice(0, 300), text: (c[0].style.getPropertyValue(prop) || c[0].style.cssText).slice(0, 160), alone: restores([c]) }; }
    fold([id], false);
    out[id] = { prop, want: want.slice(0, 120), got: b[ei][pi].slice(0, 120), el: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''), pe, rival, ncands: cands.length };
  }
  return out;
}, [units, keepArr]);
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
const log = []; let pass = 0;
const probeHere = async (where) => { const o = await run(cands.filter(u => keep.has(u)), [...found.keys()]); let added = 0;
  for (const [k, v] of Object.entries(o)) { found.set(k, { ...v, where }); added++; }
  fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], why: Object.fromEntries(found) })); return 0; };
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
fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, keep: [...keep], why: Object.fromEntries(found), stable: true }));
console.log(`why probe: ${menu.length} screens, explained ${found.size} of ${keep.size}, css served ${served}`);
await b.close();
