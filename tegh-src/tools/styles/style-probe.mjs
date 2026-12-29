// Stage A probe: for every !important declaration that applies on a screen, turn the !important off (CSSOM, one rule at a
// time, then one property at a time) and see whether any computed value changes on the elements it matches, their
// ::before/::after, and (for inherited properties) their descendants. The probe style sheets carry `--tegh-r: <id>` markers
// (cssx/mark.js) and are served by request routing, so nothing on the server changes.
// usage: . gate2-env.sh; . test-creds.env; node style-probe.mjs <companyId> <menu.json> <probeCssDir> <out.json> [light|dark] [width]
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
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
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
const result = {}; // id -> {prop -> [matchedScreens, changedScreens, example]}
const screens = [];
const probe = () => p.evaluate(() => {
  const INH = /^(--|color$|font|line-height|letter-spacing|word-spacing|text-(align|indent|transform|shadow|rendering|underline|emphasis|size-adjust|wrap|justify)|white-space|visibility|cursor|direction|list-style|quotes|-webkit-text-(fill|stroke)|-webkit-font-smoothing|border-(collapse|spacing)|caption-side|empty-cells|tab-size|hyphens|word-break|overflow-wrap|writing-mode|color-scheme|accent-color|caret-color|pointer-events|user-select|-webkit-user-select|orphans|widows|paint-order|font-variant|image-rendering|print-color-adjust|-webkit-print-color-adjust|ruby|speak|dominant-baseline|fill|stroke|stroke-|marker|shape-rendering|text-anchor|clip-rule|fill-rule|forced-color-adjust|math-|-webkit-locale|-webkit-rtl-ordering|-webkit-tap-highlight-color|-webkit-highlight)/;
  const split = sel => { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
  const rules = [];
  const walk = (list) => { for (const r of list) {
    if (r instanceof CSSStyleRule) { const id = r.style.getPropertyValue('--tegh-r').trim(); if (id) rules.push([id, r]); if (r.cssRules?.length) walk(r.cssRules); }
    else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText || r.media.mediaText).matches) walk(r.cssRules); }
    else if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) walk(r.cssRules); }
    else if (r.cssRules) walk(r.cssRules); // @layer, @container (treated as applying; the value check decides)
  } };
  for (const sh of document.styleSheets) { try { if (!sh.disabled && (!sh.media.mediaText || matchMedia(sh.media.mediaText).matches)) walk(sh.cssRules); } catch (e) {} }
  const out = {};
  for (const [id, r] of rules) {
    const imps = [...r.style].filter(n => r.style.getPropertyPriority(n) === 'important');
    if (!imps.length) continue;
    const targets = []; let untestable = false;
    for (const part of split(r.selectorText)) {
      const m = part.match(/::?(before|after)$/); const pm = part.match(/::[a-z-]+(\([^)]*\))?$/);
      if (pm && !m) { untestable = true; continue; }
      const base = m ? part.slice(0, m.index) || '*' : part;
      let els; try { els = document.querySelectorAll(base); } catch (e) { untestable = true; continue; }
      for (const el of els) targets.push([el, m ? '::' + m[1] : null]);
    }
    const rec = out[id] = {};
    if (!targets.length) { for (const n of imps) rec[n] = untestable ? 'u' : 0; continue; }
    const read = (props) => { const v = []; for (const [el, ps] of targets) { const cs = getComputedStyle(el, ps); for (const n of props) v.push(cs.getPropertyValue(n)); if (props.some(n => INH.test(n))) for (const d of el.querySelectorAll('*')) { const c2 = getComputedStyle(d); for (const n of props) if (INH.test(n)) v.push(c2.getPropertyValue(n)); } } return v.join('\u0001'); };
    const toggle = (props, on) => { for (const n of props) r.style.setProperty(n, r.style.getPropertyValue(n), on ? 'important' : ''); };
    const before = read(imps); toggle(imps, false); const after = read(imps); toggle(imps, true);
    if (before === after) { for (const n of imps) rec[n] = untestable ? 'u' : 1; continue; }
    for (const n of imps) { const b1 = read([n]); toggle([n], false); const a1 = read([n]); toggle([n], true); rec[n] = b1 === a1 ? (untestable ? 'u' : 1) : 2; }
  }
  return out;
});
for (const [m, a] of menu) {
  const where = `${m} › ${label(a)}`;
  await p.evaluate(() => document.querySelectorAll('.srp-page').forEach(pg => pg.dataset.q7old = '1'));
  if (!(await openItem(p, m, a).catch(() => false))) { screens.push({ where, skipped: true }); continue; }
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(700);
  await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  const t0 = Date.now(); const o = await probe();
  // per declaration: 0 = matched nothing here, 1 = matched and turning !important off changed nothing, 2 = it changed something, u = part of the selector cannot be tested (a pseudo-element other than ::before/::after)
  for (const [id, rec] of Object.entries(o)) for (const [n, v] of Object.entries(rec)) { const x = ((result[id] ||= {})[n] ||= { m: 0, c: 0, u: 0 }); if (v === 1) x.m++; else if (v === 2) { x.m++; x.c++; (x.where ||= where); } else if (v === 'u') x.u++; }
  screens.push({ where, ms: Date.now() - t0 });
}
fs.writeFileSync(outFile, JSON.stringify({ company: cid, scheme, width: W, served, screens, result }));
const all = Object.values(result).flatMap(r => Object.values(r));
console.log(`${screens.length} screens (${screens.filter(s => s.skipped).length} skipped), css served ${served}, declarations seen ${all.length}: matched ${all.filter(x => x.m).length}, changed somewhere ${all.filter(x => x.c).length}`);
await b.close();
