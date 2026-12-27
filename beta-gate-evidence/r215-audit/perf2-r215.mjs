// R215 audit: performance on the large synthetic companies (Volume Northwind Ltd and Volume Lakeshore Inc).
import {S, sql} from './lib.mjs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const OUT = process.argv[2] || '/srv/gate/results/perf2.json';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const NW = sql(`SELECT id FROM companies WHERE name='Volume Northwind Ltd' ORDER BY created_at DESC LIMIT 1`);
o.cid = NW;
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const counts = {journalLines: sql(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${NW}'`), bankLines: sql(`SELECT COUNT(*) FROM bank_transactions WHERE company_id='${NW}'`), pending: sql(`SELECT COUNT(*) FROM bank_transactions WHERE company_id='${NW}' AND status='pending'`), invoices: sql(`SELECT COUNT(*) FROM invoices WHERE company_id='${NW}'`), bills: sql(`SELECT COUNT(*) FROM bills WHERE company_id='${NW}'`)};
const bank = sql(`SELECT id FROM bank_accounts WHERE company_id='${NW}' ORDER BY created_at LIMIT 1`);
const api = {};
for (const r of ['workspace', 'workspace/summary', 'bank-transactions/list', `bank-transactions/list?bankAccountId=${bank}&status=pending`,
  'professional-output/v5980/trial-balance?start=2026-01-01&end=2026-12-31', 'professional-output/v5980/balance-sheet?asOf=2026-12-31', 'professional-output/v5980/profit-loss?start=2026-01-01&end=2026-12-31',
  'professional-output/v5980/day-book?start=2026-09-01&end=2026-09-30', 'professional-output/v5980/general-ledger?start=2026-09-01&end=2026-09-30', 'professional-output/v5980/invoice-register?start=2026-01-01&end=2026-12-31',
  'professional-output/v5980/ar-ageing?asOf=2026-12-31', 'professional-output/v5980/customer-balances?asOf=2026-12-31', 'documents/trade?start=2026-01-01&end=2026-12-31', 'documents/trade/check?start=2026-01-01&end=2026-12-31']) {
  const times = []; let size = 0, status = 0;
  for (let i = 0; i < 3; i++) { const t0 = performance.now(); const x = await o.call(r); times.push(performance.now() - t0); status = x.s; size = JSON.stringify(x.b || {}).length; }
  api[r.split('?')[0] + (r.includes('status=pending') ? '?pending' : '')] = {status, medianMs: Math.round(med(times)), kb: Math.round(size / 1024)};
}
const browser = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 100)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, NW);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
let t0 = Date.now(); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000});
await p.waitForLoadState('networkidle'); const ui = {signInToDashboardMs: Date.now() - t0};
const timed = async (name, call) => { const t1 = Date.now(); await p.evaluate(`(async()=>{${call}})()`).catch(() => {}); await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page:not([hidden])')].pop(); return pg && pg.querySelector('tbody tr') && !pg.querySelector('[data-tegh-render-state=loading], .srp-loading'); }, null, {timeout: 180000, polling: 100}).catch(() => { ui[name + 'TimedOut'] = true; }); ui[name] = Date.now() - t1; ui[name + 'Rows'] = await p.evaluate(() => [...document.querySelectorAll('.srp-page:not([hidden])')].pop()?.querySelectorAll('tbody tr').length || 0); };
await timed('matchAndPost', "TeghPortal.invokeMenuAction('Banking','Match And Post Transactions')");
await timed('dayBookMonth', "TeghPortal.openDayBook()");
await timed('invoiceRegister', "TeghPortal.openInvoices()");
await timed('customers', "TeghPortal.openCustomers()");
await timed('reports', "TeghPortal.openReportsDashboard()");
ui.heapMb = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
ui.domNodes = await p.evaluate(() => document.getElementsByTagName('*').length);
await browser.close();
const res = {company: NW, counts, api, ui, errs};
fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
