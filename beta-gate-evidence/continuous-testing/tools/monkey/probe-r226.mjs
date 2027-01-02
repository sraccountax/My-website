// R226 probe: read computed styles behind the round 21 layout findings. Read-only on the synthetic L1 company.
import {sql} from '../lib.mjs';
import fs from 'fs';
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const L1='company_8c317656b7a32ad80ca82442b173e5ac';
const W=Number(process.env.W||1440), KEY=process.env.KEY||'account-access';
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: W, height: 900}, ignoreHTTPSErrors: true});
const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
if (process.env.OLDDIR) for (const f of ['tegh-portal-v5990.js','tegh-theme-r203.css','tegh-professional-output-v5990.js']) await ctx.route(new RegExp(f.replace(/[.-]/g, '\\$&')), r => r.fulfill({contentType: f.endsWith('.css') ? 'text/css' : 'application/javascript', body: fs.readFileSync(process.env.OLDDIR + '/' + f, 'utf8')}));
const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, L1);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, KEY); await p.waitForTimeout(4000);
const out = await p.evaluate(src => (0, eval)(src), process.env.JS || '""');
console.log(JSON.stringify(out, null, 1));
if (process.env.SHOT) await p.screenshot({path: process.env.SHOT});
await b.close();
