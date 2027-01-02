// R213: one document model for sales and purchases: one reader, one combined register, one API, a posting check.
import {S, sql, rec, save, need} from './lib.mjs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';

const A = 'R213';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const out = async (k, q) => need(k, await o.call(`professional-output/v5980/${k}?${q}`)).output;
let CO = '', browser = null;
try {
  CO = need('company', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R213 Documents ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = CO;
  need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1_365_000, rateDate: '2026-09-15'}}));
  const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const cust = need('cust', await o.call('customers', {method: 'POST', json: {name: 'R213 Customer ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'United States', province: ''}})).customer.id;
  const vr = need('vendor', await o.call('vendors', {method: 'POST', json: {name: 'R213 Vendor ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}}));
  const vend = vr.vendor?.id || vr.id;
  const usd = need('inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-15', dueDate: '2026-12-31', currency: 'USD', templateId: tm, issue: true, exchangeRateMicros: 1_365_000, exchangeRateTyped: true, exchangeRateConfirmed: true, lines: [{description: 'Service', quantity: 1, unitPriceCents: 100000, taxable: false}]}})).invoice;
  const cad = need('cad inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-16', dueDate: '2026-12-31', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Local', quantity: 2, unitPriceCents: 25000, taxable: false}]}})).invoice;
  const draft = need('draft inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-17', dueDate: '2026-12-31', currency: 'CAD', templateId: tm, issue: false, lines: [{description: 'Draft', quantity: 1, unitPriceCents: 1000, taxable: false}]}})).invoice;
  const B = need('bill', await o.call('bills', {method: 'POST', json: {vendorId: vend, number: 'B-' + tag, billDate: '2026-09-18', dueDate: '2026-10-18', categoryAccountId: acct(CO, '6300'), currency: 'CAD', taxEntryMode: 'exclusive', taxCodeId: '', foreignAmountCents: 20000, issue: true}}));
  const BID = B.bill?.id || B.id;
  const cn = need('cn', await o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: cad.id, date: '2026-09-20', subtotalCents: 10000, taxCents: 0, memo: 'Return', operationKey: ('r213-cn-' + tag).padEnd(24, 'x'), lines: [{description: 'Return', quantityMilli: 1000, foreignUnitPriceCents: 10000}]}}));
  const CN = cn.note?.id || cn.id;
  need('cn post', await o.call('accounting-notes', {method: 'PATCH', json: {noteId: CN, action: 'post'}}));
  const Q = 'start=2026-09-01&end=2026-09-30';

  await t('R213-01', 'One document list for both sides: the USD and CAD invoices, the draft, the vendor bill and the credit note, each with its direction and kind; the credit note is negative; the sale and purchase filters split them', async () => {
    const all = need('list', await o.call(`documents/trade?${Q}`)).documents;
    const sale = need('sale', await o.call(`documents/trade?direction=sale&${Q}`)).documents;
    const buy = need('purchase', await o.call(`documents/trade?direction=purchase&${Q}`)).documents;
    const k = all.map(d => [d.direction, d.kind, d.currency, d.totalCents].join(':')).sort();
    const want = ['purchase:bill:CAD:20000', 'sale:customer_credit:CAD:-10000', 'sale:invoice:CAD:1000', 'sale:invoice:CAD:50000', 'sale:invoice:USD:136500'];
    return {ok: JSON.stringify(k) === JSON.stringify(want) && sale.length === 4 && buy.length === 1 && buy[0].id === BID, info: JSON.stringify({k, sale: sale.length, buy: buy.length})};
  });

  await t('R213-02', 'One document view for every kind: lines, the posted ledger entry with transaction currency, and a check that the receivable or payable moved by the document total', async () => {
    const inv = need('inv', await o.call(`documents/trade/${usd.id}`)).document;
    const bill = need('bill', await o.call(`documents/trade/${BID}`)).document;
    const note = need('note', await o.call(`documents/trade/${CN}`)).document;
    const ar = inv.journal.find(l => l.account.startsWith('1200'));
    const ok = inv.kind === 'invoice' && inv.direction === 'sale' && inv.lines.length === 1 && inv.lines[0].foreignAmountCents === 100000 && ar && ar.debitCents === 136500 && ar.txnCurrency === 'USD' && ar.txnDebitCents === 100000 && inv.postingCheck.result === 'matches'
      && bill.kind === 'bill' && bill.direction === 'purchase' && bill.postingCheck.result === 'matches' && bill.postingCheck.postedCents === -20000
      && note.kind === 'customer_credit' && note.effect === 'lowers_balance' && note.originalDocument?.id === cad.id && note.postingCheck.result === 'matches' && note.postingCheck.postedCents === -10000;
    return {ok, info: JSON.stringify({inv: [inv.kind, inv.lines.length, ar, inv.postingCheck], bill: bill.postingCheck, note: [note.kind, note.effect, note.postingCheck]})};
  });

  await t('R213-03', 'Posting check: every posted document matches; drafts are counted as not posted; a document whose ledger entry link is missing is reported (synthetic company, link restored afterwards)', async () => {
    const c1 = need('check', await o.call(`documents/trade/check?${Q}`));
    const saved = sql(`SELECT issued_journal_entry_id FROM invoices WHERE id='${cad.id}'`);
    sql(`UPDATE invoices SET issued_journal_entry_id=NULL WHERE id='${cad.id}' AND company_id='${CO}'`);
    let c2;
    try { c2 = need('check2', await o.call(`documents/trade/check?${Q}`)); } finally { sql(`UPDATE invoices SET issued_journal_entry_id='${saved}' WHERE id='${cad.id}' AND company_id='${CO}'`); }
    const miss = (c2.exceptions || []).filter(x => x.result === 'missing_entry').map(x => x.id);
    return {ok: c1.summary.matches === 4 && c1.summary.not_posted === 1 && !(c1.exceptions || []).length && JSON.stringify(miss) === JSON.stringify([cad.id]),
      info: JSON.stringify({first: c1.summary, ex: c1.exceptions, second: c2.summary, miss})};
  });

  await t('R213-04', 'The customer and vendor registers still give the same rows through the shared reader; the combined Sales & Purchase Document Register keeps separate totals for sales and purchases', async () => {
    const inv = await out('invoice-register', Q), bill = await out('bill-register', Q), comb = await out('document-register', Q);
    const sumOf = rows => rows.reduce((t, r) => t + r.totalCents, 0);
    const g = comb.groupTotals || {};
    return {ok: inv.rows.length === 4 && bill.rows.length === 1 && comb.rows.length === 5 && sumOf(inv.rows) === 136500 + 50000 + 1000 - 10000
      && g.sale?.totalCents === 177500 && g.purchase?.totalCents === 20000 && comb.groupBy === 'direction' && comb.rowCurrencyKey === 'foreignCurrency' && comb.title === 'Sales & Purchase Document Register',
      info: JSON.stringify({inv: inv.rows.length, bill: bill.rows.length, comb: comb.rows.length, g, kinds: inv.rows.map(r => r.documentKind)})};
  });

  await t('R213-05', 'Report Builder has one "Sales and purchase documents" source: totals by direction and currency, credit notes negative; own-currency totals need a currency split, and a subtotal that would mix USD and CAD is left blank (home amounts still add up)', async () => {
    const run = def => o.call('report-builder/run', {method: 'POST', json: {definition: def}});
    const r = need('run', await run({source: 'documents', mode: 'summary', rows: ['direction', 'currency'], values: ['total', 'foreignTotal'], period: {start: '2026-09-01', end: '2026-09-30'}})).output;
    const got = Object.fromEntries(r.rows.map(x => [x.d0 + '|' + x.d1, [x.c0_m0, x.c0_m1]]));
    const refused = await run({source: 'documents', mode: 'summary', rows: ['direction'], values: ['foreignTotal'], period: {start: '2026-09-01', end: '2026-09-30'}});
    return {ok: JSON.stringify(got['Sales|USD']) === JSON.stringify([136500, 100000]) && JSON.stringify(got['Sales|CAD']) === JSON.stringify([41000, 41000]) && JSON.stringify(got['Purchases|CAD']) === JSON.stringify([20000, 20000]) && JSON.stringify(got['Subtotal: Sales|']) === JSON.stringify([177500, null]) && !('c0_m1' in (r.totals || {})) && refused.s === 422,
      info: JSON.stringify({got, refused: [refused.s, refused.b?.code]})};
  });

  await t('R213-06', 'Access: a bad direction is refused; a document of another company is not found', async () => {
    const bad = await o.call(`documents/trade?direction=both&${Q}`);
    const other = sql(`SELECT id FROM invoices WHERE company_id<>'${CO}' LIMIT 1`);
    const x = await o.call(`documents/trade/${other}`);
    return {ok: bad.s === 422 && x.s === 404, info: JSON.stringify([bad.s, x.s])};
  });

  browser = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
  const page = await ctx.newPage();
  await page.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/, r => r.abort());
  sql(`DELETE FROM login_attempts`);
  await page.goto('https://gate.test/app.html', {waitUntil: 'networkidle'});
  await page.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, CO);
  await page.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await page.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
  await page.click('#sr-login-form button[type=submit]');
  await page.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await page.waitForTimeout(2000);
  await t('R213-07', 'Screen: the Sales & Purchase Document Register lists the five documents, Check postings reports every posted document matching, and a number opens that document', async () => {
    await page.evaluate(() => TeghPortal.openTradeDocuments());
    await page.waitForSelector('[data-r213-filter]');
    await page.fill('[data-r213-filter] input[name=start]', '2026-09-01'); await page.fill('[data-r213-filter] input[name=end]', '2026-09-30');
    await page.click('[data-r213-filter] button:not([type=button])');
    await page.waitForSelector('.r23-record-link', {timeout: 20000});
    const n = await page.locator('.r23-record-link').count();
    await page.click('[data-r213-check]'); await page.waitForSelector('[data-r213-check-status]', {timeout: 20000});
    const status = await page.getAttribute('[data-r213-check-status]', 'data-r213-check-status');
    await page.screenshot({path: '/srv/gate/results/r213-register.png'});
    await page.locator('.r23-record-link').first().click(); await page.waitForTimeout(2500);
    const moved = await page.evaluate(() => document.querySelector('.srp-page:not([hidden]) h1')?.textContent || '');
    return {ok: n === 5 && status === 'ok' && !/Sales & Purchase Document Register/.test(moved), info: JSON.stringify({n, status, moved})};
  });
} finally {
  if (browser) await browser.close();
  save('r213.json');
}
