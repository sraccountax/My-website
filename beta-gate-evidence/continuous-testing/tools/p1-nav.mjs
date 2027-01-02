// P1 acceptance: Back, Forward and refresh for every route (plan: "The menu, routes, Back and Forward, and refresh work
// for every crawled screen"). Real browser history: each route is opened by changing the address (#tegh=<route>), which
// adds a history entry; then the browser's Back and Forward buttons, then a full page reload on each route.
// OLD=1 serves the R226 portal file to compare. Synthetic test server only.
import {sql} from './lib.mjs'; import fs from 'fs';
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')), cid = process.env.CO, old = process.env.OLD_FILE;
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
if (process.env.OLD === '1') await ctx.route(/tegh-portal-v5990\.js/, r => r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(old, 'utf8')}));
const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
const errs = []; p.on('pageerror', e => errs.push(String(e.message).slice(0, 160)));
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const look = () => p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return {page: pg?.dataset.srpPage || '', h1: pg?.querySelector('h1')?.textContent.trim() || '', hash: decodeURIComponent((location.hash.match(/tegh=([^&]+)/) || [])[1] || '')}; });
const same = (a, b) => a.page === b.page && a.h1 === b.h1;
const out = {forward: {}, back: [], forwardAgain: [], reload: {}, errors: errs};
// G-17: Chromium keeps at most 50 session-history entries, so the routes run in chains of 40 (forward, Back through
// the chain, Forward again through it). A route the app refuses for this company (India screens on a Canadian
// company show "Not available") leaves the screen as it was, so Back onto it expects the screen to stay unchanged.
// A route that opens the same screen as the route before it (e.g. Edit Pay Run and Pay Runs) is also accepted when
// it shows the screen it showed going forward.
const seen = []; const CH = 40;
for (let c = 0; c < keys.length; c += CH) {
  const chain = keys.slice(c, c + CH), steps = [];
  let prev = await look();
  for (const k of chain) { await p.evaluate(k => { location.hash = '#tegh=' + encodeURIComponent(k); }, k); await p.waitForTimeout(2200); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.forward[k] = s; const refused = same(s, prev); steps.push([k, s, refused]); seen.push([k, s]); prev = s; }
  for (let i = steps.length - 1; i > 0; i--) { const before = await look(); await p.goBack({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(1800); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); const want = steps[i - 1][2] ? before : steps[i - 1][1]; out.back.push({from: steps[i][0], expect: steps[i - 1][0], refused: steps[i - 1][2], ok: (same(s, want) || same(s, steps[i - 1][1])) && s.hash === steps[i - 1][0], got: s, want}); }
  for (let i = 1; i < steps.length; i++) { const before = await look(); await p.goForward({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(1800); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); const want = steps[i][2] ? before : steps[i][1]; out.forwardAgain.push({expect: steps[i][0], refused: steps[i][2], ok: (same(s, want) || same(s, steps[i][1])) && s.hash === steps[i][0], got: s, want}); }
  for (let i = 1; i < steps.length; i++) { await p.goBack({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(300); }
  await p.evaluate(() => { location.hash = '#tegh=dashboard'; }); await p.waitForTimeout(2200);
}
// 4. Refresh on every route: a full reload of the address must show the same screen.
for (const [k, want] of seen) { await p.goto('https://gate.test/app.html#tegh=' + encodeURIComponent(k) + '&co=' + cid, {waitUntil: 'load'}); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(3500); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.reload[k] = {ok: same(s, want), got: s, want}; }
const n = a => a.filter(x => x.ok).length; const rl = Object.values(out.reload);
out.summary = {routes: keys.length, back: `${n(out.back)}/${out.back.length}`, forwardAgain: `${n(out.forwardAgain)}/${out.forwardAgain.length}`, reload: `${n(rl)}/${rl.length}`, errors: errs.length};
fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out.summary)); await b.close();
