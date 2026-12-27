// Q9 (P3.0): time to usable for every menu screen on gate2, measured alone (no other run on the server).
// "Usable" = the newest .srp-page is a new page with no busy marker and no "Loading…" text. Each screen is opened
// REPEAT times (default 3, in separate passes through the menu) and the median is kept.
// usage: node q9-speed.mjs <companyId> <menu.json> <out.json> [baseline.json]   (WIDTH, SCHEME, REPEAT env)
// With a baseline: budget per screen = max(1500 ms, baseline × 1.25); a screen over budget is listed and exit code is 1.
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, outFile, baseFile] = process.argv.slice(2);
const B = 'https://gate.test:8445', REPEAT = +(process.env.REPEAT || 3);
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const W = +(process.env.WIDTH || 1440), H = W < 600 ? 844 : 900;
const p = await (await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, colorScheme: process.env.SCHEME || 'light', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) })).newPage();
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.waitForTimeout(1500);
const times = {};
for (let pass = 0; pass < REPEAT; pass++) for (const [m, a] of menu) {
  const ms = await p.evaluate(([m, a]) => new Promise(done => {
    document.querySelectorAll('.srp-page').forEach(pg => pg.dataset.q9old = '1');
    const t0 = performance.now();
    try { TeghPortal.invokeMenuAction(m, a) } catch { return done(-1) }
    const tick = () => {
      const pg = [...document.querySelectorAll('.srp-page')].pop();
      if (pg && !pg.dataset.q9old && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && pg.getAttribute('aria-busy') !== 'true' && !/Loading…/.test(pg.innerText)) return done(Math.round(performance.now() - t0));
      if (performance.now() - t0 > 20000) return done(null);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), [m, a]);
  (times[`${m} › ${a}`] ??= []).push(ms);
  await p.waitForTimeout(300);
}
const med = v => { const s = v.filter(x => typeof x === 'number' && x >= 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null };
const screens = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, { median: med(v), runs: v }]));
const out = { company: cid, width: W, scheme: process.env.SCHEME || 'light', repeat: REPEAT, screens };
let over = [];
if (baseFile) {
  const base = JSON.parse(fs.readFileSync(baseFile, 'utf8')).screens;
  for (const [k, v] of Object.entries(screens)) { const bm = base[k]?.median; if (bm == null) continue; const budget = Math.max(1500, Math.round(bm * 1.25)); v.budget = budget; if (v.median == null || v.median > budget) over.push({ screen: k, median: v.median, budget, baseline: bm }); }
  out.overBudget = over;
}
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
const vals = Object.values(screens).map(s => s.median).filter(x => x != null).sort((x, y) => x - y);
const noUsable = Object.entries(screens).filter(([, s]) => s.median == null).map(([k]) => k);
console.log(`${vals.length} screens timed (${noUsable.length} never usable within 20 s${noUsable.length ? ': ' + noUsable.join('; ') : ''}); median ${vals[vals.length >> 1]} ms, slowest ${vals.at(-1)} ms`);
for (const [k, s] of Object.entries(screens).sort((x, y) => (y[1].median ?? 1e9) - (x[1].median ?? 1e9)).slice(0, 5)) console.log(`  ${s.median} ms  ${k}`);
if (baseFile) { console.log(`over budget: ${over.length}`); for (const o of over) console.log(`  ${o.screen}: ${o.median} ms > ${o.budget} ms (baseline ${o.baseline})`); if (over.length) process.exitCode = 1; }
await b.close();
