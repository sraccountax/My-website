// R212: reports show the transaction currency, transaction amount, rate and home currency beside the home amounts.
import {S, sql, rec, save, need} from './lib.mjs';

const A = 'R212';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
let k = 0; const key = p => `r212-${p}-${tag}-${++k}`.padEnd(24, 'x');
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const out = async (k, q) => need(k, await o.call(`professional-output/v5980/${k}?${q}`)).output;
let CO = '';
try {
  CO = need('company', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R212 Reports ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = CO;
  need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1_365_000, rateDate: '2026-09-15'}}));
  need('usd bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'USD Operating', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1010', ledgerName: 'USD Operating'}}));
  const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const cust = need('cust', await o.call('customers', {method: 'POST', json: {name: 'R212 Boston ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'United States', province: ''}})).customer.id;
  const usd = need('inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-15', dueDate: '2026-12-31', currency: 'USD', templateId: tm, issue: true, exchangeRateMicros: 1_365_000, exchangeRateTyped: true, exchangeRateConfirmed: true, lines: [{description: 'Service', quantity: 1, unitPriceCents: 100000, taxable: false}]}})).invoice;
  need('cad inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-16', dueDate: '2026-12-31', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Local', quantity: 1, unitPriceCents: 50000, taxable: false}]}}));
  need('pay', await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: usd.id, paymentDate: '2026-10-01', reference: 'R212 part', foreignAmountCents: 40000, exchangeRateMicros: 1_400_000, exchangeRateTyped: true, exchangeRateConfirmed: true, paymentAccountId: acct(CO, '1010'), operationKey: key('pay')}}));

  const cols = m => (m.columns || []).map(c => c.key);
  await t('R212-01', 'General Ledger Account Report (receivables 1200): each line shows Transaction Currency, Transaction Debit/Credit, Rate to Home and Home Currency beside the home Debit/Credit; the USD lines show USD 1,000.00 and USD 400.00 at their own rates; the CAD invoice is CAD at 1', async () => {
    const m = await out('gl-account-ledger', `accountId=${acct(CO, '1200')}&start=2026-09-01&end=2026-10-31`);
    const lines = (m.rows || []).filter(r => r.rowKind !== 'opening').map(r => [r.txnCurrency, r.txnDebitCents, r.txnCreditCents, r.rate, r.homeCurrency, r.debitCents, r.creditCents].join(':')).sort();
    const want = ['CAD:50000:0:1.000000:CAD:50000:0', 'USD:0:40000:1.365000:CAD:0:54600', 'USD:100000:0:1.365000:CAD:136500:0'];
    const c = cols(m);
    return {ok: JSON.stringify(lines) === JSON.stringify(want) && ['txnCurrency', 'txnDebitCents', 'txnCreditCents', 'rate', 'homeCurrency', 'debitCents', 'creditCents'].every(x => c.includes(x)) && m.rowCurrencyKey === 'txnCurrency' && (m.foreignColumns || []).join() === 'txnDebitCents,txnCreditCents',
      info: JSON.stringify({lines, cols: c, rowCurrencyKey: m.rowCurrencyKey, foreignColumns: m.foreignColumns})};
  });
  await t('R212-02', 'Day Book: the receipt shows the bank line at 1.40 and the receivable at 1.365 (both USD 400.00) and the exchange gain as a CAD line', async () => {
    const m = await out('day-book', 'start=2026-10-01&end=2026-10-01');
    const lines = (m.rows || []).filter(r => r.rowKind === 'journal_line').map(r => [r.accountCode, r.txnCurrency, r.txnDebitCents, r.txnCreditCents, r.rate].join(':')).sort();
    const want = ['1010:USD:40000:0:1.400000', '1200:USD:0:40000:1.365000', '6850:CAD:0:1400:1.000000'];
    return {ok: JSON.stringify(lines) === JSON.stringify(want), info: JSON.stringify(lines)};
  });
  await t('R212-03', 'General Ledger Detail and the Bank General Ledger Report carry the same currency columns; totals stay in the home currency only', async () => {
    const g = await out('general-ledger', 'start=2026-09-01&end=2026-10-31');
    const bankId = sql(`SELECT id FROM bank_accounts WHERE company_id='${CO}' AND currency='USD' LIMIT 1`);
    const b = await out('bank-general-ledger', `bankAccountId=${bankId}&start=2026-09-01&end=2026-10-31`);
    const bl = (b.rows || []).filter(r => r.rowKind !== 'opening').map(r => [r.txnCurrency, r.txnDebitCents, r.rate].join(':'));
    return {ok: cols(g).includes('txnCurrency') && cols(b).includes('txnDebitCents') && JSON.stringify(bl) === JSON.stringify(['USD:40000:1.400000']) && !('txnDebitCents' in (g.totals || {})),
      info: JSON.stringify({gl: cols(g).length, bank: bl, totals: Object.keys(g.totals || {})})};
  });
  const run = def => o.call('report-builder/run', {method: 'POST', json: {definition: def}});
  const P = {start: '2026-09-01', end: '2026-10-31'};
  await t('R212-04', 'Report Builder is available to everyone and its catalogue has the currency fields: transaction currency, rate, own-currency amounts and home currency (General Ledger, invoices, bills, payments, bank)', async () => {
    const c = need('catalogue', await o.call('report-builder/catalogue'));
    const src = Object.fromEntries((c.sources || []).map(x => [x.key, (x.fields || []).map(f => f.key)]));
    const want = {gl: ['txnCurrency', 'txnRate', 'txnDebit', 'txnCredit', 'homeCurrency'], invoices: ['currency', 'txnRate', 'foreignTotal', 'foreignBalance', 'homeCurrency'], bills: ['foreignTotal', 'homeCurrency'], payments: ['foreignAmount', 'txnRate'], bank: ['foreignAmount', 'homeCurrency']};
    const missing = Object.entries(want).flatMap(([k, fs]) => fs.filter(f => !(src[k] || []).includes(f)).map(f => k + '.' + f));
    return {ok: !missing.length, info: JSON.stringify({missing, sources: Object.keys(src)})};
  });
  await t('R212-05', 'A summary of receivables by transaction currency adds each currency separately: USD 1,000.00 debit and 400.00 credit; CAD 500.00 debit; home amounts beside them', async () => {
    const r = need('run', await run({source: 'gl', mode: 'summary', rows: ['txnCurrency'], values: ['txnDebit', 'txnCredit', 'debit'], period: P, filters: [{field: 'accountCode', op: 'in', value: ['1200']}]})).output;
    const got = Object.fromEntries(r.rows.map(x => [x.d0, [x.c0_m0, x.c0_m1, x.c0_m2]]));
    return {ok: JSON.stringify(got.USD) === JSON.stringify([100000, 40000, 136500]) && JSON.stringify(got.CAD) === JSON.stringify([50000, 0, 50000]), info: JSON.stringify(got)};
  });
  await t('R212-06', 'Adding up own-currency amounts without splitting by currency is refused with a clear message (home amounts are allowed)', async () => {
    const bad = await run({source: 'gl', mode: 'summary', rows: ['accountCode'], values: ['txnDebit'], period: P});
    const ok = await run({source: 'gl', mode: 'summary', rows: ['accountCode'], values: ['debit'], period: P});
    return {ok: bad.s === 422 && bad.b.code === 'report_builder_currency_split_required' && ok.s === 200, info: `${bad.s} ${bad.b.code} "${bad.b.error}"; home ${ok.s}`};
  });
  await t('R212-07', 'A list of invoices shows the transaction currency, own-currency total, rate, home currency and home total on each row', async () => {
    const r = need('run', await run({source: 'invoices', mode: 'list', fields: ['number', 'currency', 'foreignTotal', 'txnRate', 'homeCurrency', 'total'], period: P})).output;
    const got = r.rows.map(x => [x.currency, x.foreignTotal, x.txnRate, x.homeCurrency, x.total].join(':')).sort();
    return {ok: JSON.stringify(got) === JSON.stringify(['CAD:50000:1.000000:CAD:50000', 'USD:100000:1.365000:CAD:136500']), info: JSON.stringify(got)};
  });
  await t('R212-08', 'Customer Invoice & Note Register: each row shows Transaction Currency, its own-currency totals, Rate to Home, Home Currency and the home totals (USD invoice: USD 1,000.00 at 1.365 = CAD 1,365.00)', async () => {
    const m = await out('invoice-register', 'start=2026-09-01&end=2026-10-31');
    const got = (m.rows || []).map(r => [r.foreignCurrency, r.foreignTotalCents, r.rate, r.homeCurrency, r.totalCents].join(':')).sort();
    const c = cols(m);
    return {ok: JSON.stringify(got) === JSON.stringify(['CAD:50000:1.000000:CAD:50000', 'USD:100000:1.365000:CAD:136500']) && ['foreignCurrency', 'rate', 'homeCurrency', 'foreignTotalCents', 'totalCents'].every(x => c.includes(x)), info: JSON.stringify({got, c})};
  });
  await t('R212-09', 'Expense Register and Bank Transaction Report carry Transaction Currency, Rate to Home, Home Currency and a home amount; transaction amounts are formatted in each row\'s own currency', async () => {
    const e = await out('expense-register', 'start=2026-09-01&end=2026-10-31');
    const b = await out('bank-transactions', 'start=2026-09-01&end=2026-10-31');
    const ec = cols(e), bc = cols(b);
    const ok = ['currency', 'foreignTotalCents', 'rate', 'homeCurrency', 'totalCents'].every(x => ec.includes(x)) && ['currency', 'rate', 'homeCurrency', 'homeAmountCents'].every(x => bc.includes(x))
      && (e.foreignColumns || []).includes('foreignTotalCents') && (b.foreignColumns || []).includes('moneyInCents');
    return {ok, info: JSON.stringify({ec, bc, ef: e.foreignColumns, bf: b.foreignColumns})};
  });
  await t('R212-10', 'Receivable Ageing shows each open document\'s transaction currency beside the home currency (USD invoice listed as USD; the as-of amount stays in CAD)', async () => {
    const m = await out('ar-ageing', 'asOf=2026-10-31');
    const got = (m.rows || []).map(r => [r.number, r.currency, r.homeCurrency].join(':')).sort();
    return {ok: JSON.stringify(got) === JSON.stringify(['INV-1001:USD:CAD', 'INV-1002:CAD:CAD']) && cols(m).includes('currency'), info: JSON.stringify(got)};
  });
} finally {
  save('r212.json');
}
