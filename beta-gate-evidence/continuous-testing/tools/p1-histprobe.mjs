// Probe: history entries added per navigation, by address change and by menu click. Synthetic test server only.
import {sql} from './lib.mjs'; import fs from 'fs';
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const cid = process.env.CO;
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(3000);
const look = () => p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return `${pg?.dataset.srpPage || ''} | hash=${decodeURIComponent((location.hash.match(/tegh=([^&]+)/) || [])[1] || '')} | len=${history.length}`; });
const mode = process.env.MODE || 'hash';
const routes = (process.env.R || 'cash-flow,cash-forecast,customer-invoice,invoices,vendors').split(',');
console.log('start', await look());
for (const k of routes) {
  if (mode === 'hash') await p.evaluate(k => { location.hash = '#tegh=' + encodeURIComponent(k); }, k);
  else await p.evaluate(k => TeghPortal.openRoute ? TeghPortal.openRoute(k) : null, k);
  await p.waitForTimeout(2500); await p.keyboard.press('Escape').catch(() => {}); console.log('open', k, '->', await look());
}
for (let i = 0; i < routes.length + 2; i++) { await p.goBack({waitUntil: 'commit'}).catch(() => {}); await p.waitForTimeout(2000); console.log('back ->', await look()); }
await b.close();
