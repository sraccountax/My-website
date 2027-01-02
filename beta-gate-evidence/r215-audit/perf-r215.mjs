// R215 audit: performance baseline. Browser load of the app (requests, bytes, time to a usable dashboard)
// and server timings of the busiest API calls, each repeated so the median is reported.
import {S} from './lib.mjs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/srv/gate/results/perf.json';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const cos = (await o.call('companies', {company: false})).b.companies || [];
// The company with the most journal entries gives the most realistic timings.
let best = null, n = -1;
for (const c of cos.slice(0, 60)) { o.cid = c.id; const w = await o.call('workspace/summary'); const k = JSON.stringify(w.b || {}).length; if (k > n) { n = k; best = c.id; } }
o.cid = best;
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const api = {};
const routes = ['auth/me', 'workspace', 'workspace/summary', 'dashboard/summary', 'invoices', 'bills', 'bank-transactions/list', 'journals',
  'professional-output/v5980/trial-balance?start=2026-01-01&end=2026-12-31', 'professional-output/v5980/balance-sheet?asOf=2026-12-31',
  'professional-output/v5980/profit-loss?start=2026-01-01&end=2026-12-31', 'professional-output/v5980/general-ledger?start=2026-01-01&end=2026-12-31',
  'professional-output/v5980/day-book?start=2026-01-01&end=2026-12-31', 'professional-output/v5980/invoice-register?start=2026-01-01&end=2026-12-31',
  'professional-output/v5980/ar-ageing?asOf=2026-12-31', 'documents/trade?start=2026-01-01&end=2026-12-31'];
for (const r of routes) {
  const times = []; let size = 0, status = 0;
  for (let i = 0; i < 5; i++) { const t0 = performance.now(); const x = await o.call(r); times.push(performance.now() - t0); status = x.s; size = JSON.stringify(x.b || {}).length; }
  api[r] = {status, medianMs: Math.round(med(times)), bytes: size};
}
const browser = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const loads = [];
for (let i = 0; i < 3; i++) {
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
  const p = await ctx.newPage(); let reqs = 0, bytes = 0, apiCalls = 0; const errs = [];
  p.on('requestfinished', async r => { reqs++; if (r.url().includes('/api/')) apiCalls++; try { const s = await r.sizes(); bytes += s.responseBodySize; } catch {} });
  p.on('pageerror', e => errs.push(e.message.slice(0, 100)));
  await p.route(/clarity|cloudflare|googleapis|gstatic|bing/, r => r.abort());
  await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'});
  await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, best);
  await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
  reqs = 0; bytes = 0; apiCalls = 0;
  const t0 = Date.now();
  await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar') && document.querySelector('.srp-kpi, .r177-card, [data-r144-brief], .srp-page'), null, {timeout: 60000});
  const usable = Date.now() - t0;
  await p.waitForLoadState('networkidle'); const settled = Date.now() - t0;
  const nav = {};
  for (const [k, f] of [['reports', 'TeghPortal.openReportsDashboard()'], ['customers', 'TeghPortal.openCustomers()'], ['invoices', 'TeghPortal.openInvoices()'], ['dayBook', 'TeghPortal.openDayBook&&TeghPortal.openDayBook()']]) {
    const t1 = Date.now(); await p.evaluate(`(async()=>{${f}})()`).catch(() => {}); await p.waitForLoadState('networkidle'); nav[k] = Date.now() - t1;
  }
  const heap = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
  loads.push({usableMs: usable, settledMs: settled, requests: reqs, apiCalls, kb: Math.round(bytes / 1024), heapMb: heap, nav, errors: errs});
  await ctx.close();
}
await browser.close();
const result = {company: best, api, loads};
fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
console.log(JSON.stringify({api: Object.fromEntries(Object.entries(api).map(([k, v]) => [k.split('?')[0], v.medianMs + 'ms/' + v.status])), loads}, null, 0));
