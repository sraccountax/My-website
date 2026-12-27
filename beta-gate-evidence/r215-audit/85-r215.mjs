// R215 audit: hand-calculated accounting scenarios that cross modules, compared with the ledger and the reports.
import {S, sql, rec, save, need} from './lib.mjs';
const A = 'R215';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
const gl = (co, code, to = '2026-12-31') => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND je.status='posted' AND a.code='${code}' AND je.entry_date<='${to}'`));
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const out = async (k, q) => need(k, await o.call(`professional-output/v5980/${k}?${q}`)).output;
try {
  // Scenario 1: a GST/HST-registered Ontario company buys and sells stock.
  const C = need('co', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: true, taxNumber: '123456789RT0001', moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R215 Stock HST ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = C;
  need('inv on', await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'fifo'}}));
  const pid = (r => r.item?.id || r.id || r.product?.id)(need('p', await o.call('portal/products', {method: 'POST', json: {kind: 'product', code: 'H' + tag.slice(-5), name: 'HST widget ' + tag, description: '', unitPriceCents: 1000}}), [200, 201]));
  need('track', await o.call('inventory/items', {method: 'POST', json: {productServiceId: pid, unit: 'each'}}));
  const v = (r => r.vendor?.id || r.id)(need('v', await o.call('vendors', {method: 'POST', json: {name: 'HST Supplier ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}})));
  const cu = need('c', await o.call('customers', {method: 'POST', json: {name: 'HST Buyer ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'Canada', province: 'ON'}})).customer.id;
  const bill = await o.call('bills', {method: 'POST', json: {vendorId: v, number: 'HB-' + tag, billDate: '2026-09-02', dueDate: '2026-10-02', currency: 'CAD', taxEntryMode: 'exclusive', memo: 'Stock with HST', issue: true, lines: [{description: 'Widgets', quantity: 10, unitPriceCents: 500, accountId: acct(C, '6000'), productServiceId: pid, applyGstHst: true}]}});
  const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const sale = await o.call('invoices', {method: 'POST', json: {customerId: cu, issueDate: '2026-09-10', dueDate: '2026-10-10', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Widgets', quantity: 4, unitPriceCents: 1000, taxable: true, productServiceId: pid}]}});
  await t('R215-01', 'GST/HST-registered company: recoverable HST on a stock purchase is an input tax credit, not inventory cost. 10 widgets at 5.00 + 13% HST: Inventory 50.00 then 30.00 after selling 4; Cost of Sales 20.00; HST recoverable 6.50; HST collected on the 40.00 sale 5.20; payable 56.50', async () => {
    const r = {bill: bill.s, sale: sale.s, inv: gl(C, '1400'), cogs: gl(C, '6000'), itc: gl(C, '1100'), hst: gl(C, '2100'), ap: gl(C, '2050'), ar: gl(C, '1200'), rev: gl(C, '4000')};
    return {ok: [200, 201].includes(bill.s) && [200, 201].includes(sale.s) && r.inv === 3000 && r.cogs === 2000 && r.itc === 650 && r.hst === -520 && r.ap === -5650 && r.ar === 4520 && r.rev === -4000, info: JSON.stringify({...r, billErr: bill.b?.error, saleErr: sale.b?.error})};
  });
  await t('R215-02', 'Tax summary for the same company: collected 5.20, input tax credits 6.50, net refund 1.30 — the same numbers as the ledger', async () => {
    const m = await out('tax-summary', 'start=2026-09-01&end=2026-09-30');
    const j = JSON.stringify(m.totals || m.controlTotals || {});
    return {ok: /520/.test(j) && /650/.test(j), info: j.slice(0, 400)};
  });
  // Scenario 2: a USD invoice paid in two parts at different rates.
  const U = need('co2', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R215 FX ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = U;
  need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1_350_000, rateDate: '2026-09-01'}}));
  need('usd bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'USD Operating', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1010', ledgerName: 'USD Operating'}}));
  const ucu = need('c2', await o.call('customers', {method: 'POST', json: {name: 'USD Buyer ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'United States', province: ''}})).customer.id;
  const tm2 = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const ui = need('usd inv', await o.call('invoices', {method: 'POST', json: {customerId: ucu, issueDate: '2026-09-01', dueDate: '2026-10-01', currency: 'USD', templateId: tm2, issue: true, exchangeRateMicros: 1_350_000, exchangeRateTyped: true, exchangeRateConfirmed: true, lines: [{description: 'Consulting', quantity: 1, unitPriceCents: 100000, taxable: false}]}})).invoice;
  const pay = (amt, rate, d, k) => o.call('payments', {method: 'POST', json: {type: 'customer', documentId: ui.id, paymentDate: d, reference: 'Part ' + k, foreignAmountCents: amt, exchangeRateMicros: rate, exchangeRateTyped: true, exchangeRateConfirmed: true, paymentAccountId: acct(U, '1010'), operationKey: ('r215-' + k + '-' + tag).padEnd(24, 'x')}});
  const p1 = await pay(60000, 1_380_000, '2026-09-10', 'a'), p2 = await pay(40000, 1_320_000, '2026-09-20', 'b');
  await t('R215-03', 'USD 1,000 invoice at 1.35 (CAD 1,350.00) paid USD 600 at 1.38 and USD 400 at 1.32: bank 1,356.00; receivable cleared to 0; exchange gain 18.00 then loss 12.00 = net gain 6.00; the invoice is paid', async () => {
    const r = {p1: p1.s, p2: p2.s, bank: gl(U, '1010'), ar: gl(U, '1200'), fx: gl(U, '6850'), rev: gl(U, '4000'), st: sql(`SELECT CONCAT(status,'|',balance_cents,'|',foreign_balance_cents) FROM invoices WHERE id='${ui.id}'`)};
    return {ok: r.bank === 135600 && r.ar === 0 && r.fx === -600 && r.rev === -135000 && r.st === 'paid|0|0', info: JSON.stringify(r)};
  });
  // Scenario 3: idempotency - the same payment request twice records one payment.
  await t('R215-04', 'Idempotency: sending the same payment request twice (same operation key) records one payment and one entry', async () => {
    o.cid = U;
    const i2 = need('inv2', await o.call('invoices', {method: 'POST', json: {customerId: ucu, issueDate: '2026-09-02', dueDate: '2026-10-02', currency: 'USD', templateId: tm2, issue: true, exchangeRateMicros: 1_350_000, exchangeRateTyped: true, exchangeRateConfirmed: true, lines: [{description: 'Second', quantity: 1, unitPriceCents: 50000, taxable: false}]}})).invoice;
    const body = {type: 'customer', documentId: i2.id, paymentDate: '2026-09-21', reference: 'Twice', foreignAmountCents: 10000, exchangeRateMicros: 1_350_000, exchangeRateTyped: true, exchangeRateConfirmed: true, paymentAccountId: acct(U, '1010'), operationKey: ('r215-twice-' + tag).padEnd(24, 'x')};
    const a = await o.call('payments', {method: 'POST', json: body}), b = await o.call('payments', {method: 'POST', json: body});
    const n = sql(`SELECT COUNT(*) FROM party_payments WHERE company_id='${U}' AND document_id='${i2.id}' AND status<>'reversed'`), bal = sql(`SELECT foreign_balance_cents FROM invoices WHERE id='${i2.id}'`);
    return {ok: [200, 201].includes(a.s) && b.s < 300 && n === '1' && bal === '40000', info: JSON.stringify({a: a.s, b: [b.s, b.b?.code], n, bal})};
  });
} finally { save('r215.json'); }
