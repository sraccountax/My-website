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
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', 'Gate!Owner#2026pw'); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const look = () => p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return {page: pg?.dataset.srpPage || '', h1: pg?.querySelector('h1')?.textContent.trim() || '', hash: decodeURIComponent((location.hash.match(/tegh=([^&]+)/) || [])[1] || '')}; });
const same = (a, b) => a.page === b.page && a.h1 === b.h1;
const out = {forward: {}, back: [], forwardAgain: [], reload: {}, errors: errs};
// 1. Forward through every route by address change (one history entry each).
const seen = [];
for (const k of keys) { await p.evaluate(k => { location.hash = '#tegh=' + encodeURIComponent(k); }, k); await p.waitForTimeout(2200); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.forward[k] = s; seen.push([k, s]); }
// 2. Back through the whole chain: each step must show the screen of the previous route.
for (let i = seen.length - 1; i > 0; i--) { await p.goBack({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(1800); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.back.push({from: seen[i][0], expect: seen[i - 1][0], ok: same(s, seen[i - 1][1]), got: s, want: seen[i - 1][1]}); }
// 3. Forward again through the first 20.
for (let i = 1; i <= Math.min(20, seen.length - 1); i++) { await p.goForward({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(1800); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.forwardAgain.push({expect: seen[i][0], ok: same(s, seen[i][1]), got: s, want: seen[i][1]}); }
// 4. Refresh on every route: a full reload of the address must show the same screen.
for (const [k, want] of seen) { await p.goto('https://gate.test/app.html#tegh=' + encodeURIComponent(k) + '&co=' + cid, {waitUntil: 'load'}); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(3500); await p.keyboard.press('Escape').catch(() => {}); const s = await look(); out.reload[k] = {ok: same(s, want), got: s, want}; }
const n = a => a.filter(x => x.ok).length; const rl = Object.values(out.reload);
out.summary = {routes: keys.length, back: `${n(out.back)}/${out.back.length}`, forwardAgain: `${n(out.forwardAgain)}/${out.forwardAgain.length}`, reload: `${n(rl)}/${rl.length}`, errors: errs.length};
fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out.summary)); await b.close();
