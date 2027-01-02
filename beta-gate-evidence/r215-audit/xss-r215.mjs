// R215 audit: stored-XSS probe. Synthetic records carry an HTML payload in every free-text field; the main
// screens are opened and the test fails if the payload ever runs or becomes a real element.
import {S, sql} from './lib.mjs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
const X = n => `X${n}<img src=x data-xss="${n}" onerror="window.__xss=(window.__xss||[]).concat('${n}')">`;
const co = (await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: true, taxNumber: '123456789RT0001', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R215 XSS ' + tag, accountingBasis: 'accrual'}})).b.company.id;
o.cid = co;
const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${c}'`);
const cust = (await o.call('customers', {method: 'POST', json: {name: X('cust'), email: '', phone: '', billingAddress: X('addr'), country: 'Canada', province: 'ON'}})).b.customer.id;
const vr = await o.call('vendors', {method: 'POST', json: {name: X('vend'), email: '', address: X('vaddr'), defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}}); const vend = vr.b.vendor?.id || vr.b.id;
const pr = await o.call('portal/products', {method: 'POST', json: {kind: 'product', code: 'X' + tag.slice(-5), name: X('prod'), description: X('pdesc'), unitPriceCents: 1000}});
const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
const inv = await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-15', dueDate: '2026-10-15', currency: 'CAD', templateId: tm, issue: true, message: X('msg'), purchaseOrder: 'PO' + tag.slice(-4), lines: [{description: X('line'), quantity: 1, unitPriceCents: 10000, taxable: false}]}});
await o.call('bills', {method: 'POST', json: {vendorId: vend, number: 'XB' + tag.slice(-5), billDate: '2026-09-16', dueDate: '2026-10-16', currency: 'CAD', taxEntryMode: 'exclusive', taxCodeId: '', memo: X('bmemo'), issue: true, lines: [{description: X('bline'), quantity: 1, unitPriceCents: 5000, accountId: acct('6400')}]}});
await o.call('journals', {method: 'POST', json: {date: '2026-09-17', memo: X('jmemo'), lines: [{accountId: acct('6400'), debitCents: 100, creditCents: 0, memo: X('jline')}, {accountId: acct('1000'), debitCents: 0, creditCents: 100}]}});
await o.call('accounts', {method: 'POST', json: {code: '6455', name: X('acct'), accountType: 'expense', description: X('adesc')}});
const bank = sql(`SELECT id FROM bank_accounts WHERE company_id='${co}' LIMIT 1`);
await o.call('bank-transactions/add', {method: 'POST', json: {bankAccountId: bank, date: '2026-09-18', description: X('bank'), reference: X('ref'), remarks: X('rem'), amountCents: -2500}});
const browser = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message.slice(0, 120)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'});
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, co);
sql('DELETE FROM login_attempts');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const pages = ['openDashboard()', 'openCustomers()', 'openVendors&&TeghPortal.openVendors()', 'openInvoices()', 'openBills&&TeghPortal.openBills()', 'openDayBook()', 'openManualJournals&&TeghPortal.openManualJournals()', 'openTradeDocuments()', 'openInventory&&TeghPortal.openInventory()',
  'openReportsDashboard()', 'openBankReview&&TeghPortal.openBankReview()', 'openImportedTransactions&&TeghPortal.openImportedTransactions()', 'openAccountLedger&&TeghPortal.openAccountLedger("6400")', 'openInvoiceDetails&&TeghPortal.openInvoiceDetails("' + (inv.b.invoice?.id || '') + '")',
  'openGlobalSearch&&TeghPortal.openGlobalSearch("X")', 'openCompanyDetails()'];
const hits = [];
for (const f of pages) {
  await p.evaluate(`(async()=>{try{await TeghPortal.${f}}catch(e){}})()`).catch(() => {});
  await p.waitForTimeout(2200);
  const r = await p.evaluate(() => ({ran: window.__xss || [], els: [...document.querySelectorAll('img[data-xss]')].map(i => i.dataset.xss)}));
  if (r.ran.length || r.els.length) hits.push({page: f, ...r});
}
await browser.close();
fs.writeFileSync('/srv/gate/results/xss-r215.json', JSON.stringify({company: co, hits, errs}, null, 1));
console.log(JSON.stringify({hits, errs: errs.slice(0, 5)}));
