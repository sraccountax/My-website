// R211: every ledger line records its transaction currency, rate and transaction amount (synthetic data only).
import {S, sql, rec, save, need} from './lib.mjs';

const A = 'R211';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
let k = 0; const key = p => `r211-${p}-${tag}-${++k}`.padEnd(24, 'x');
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const lines = entry => sql(`SELECT GROUP_CONCAT(CONCAT_WS(':',a.code,jl.debit_cents,jl.credit_cents,IFNULL(jl.txn_currency,'-'),IFNULL(jl.txn_rate_micros,'-'),IFNULL(jl.txn_debit_cents,'-'),IFNULL(jl.txn_credit_cents,'-')) ORDER BY a.code, jl.debit_cents, jl.credit_cents SEPARATOR ' ') FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id WHERE jl.journal_entry_id='${entry}'`);
const entryOf = (type, id) => sql(`SELECT id FROM journal_entries WHERE source_type='${type}' AND source_id='${id}' ORDER BY created_at LIMIT 1`);
// Entries whose transaction-currency debits and credits differ in some currency.
// Realized exchange differences (6850) and FX rounding exist only in the home currency and are left out.
const txnUnbalanced = co => Number(sql(`SELECT COUNT(*) FROM (SELECT je.id, jl.txn_currency FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND jl.txn_currency IS NOT NULL AND a.code<>'6850' AND jl.fx_rounding_cents=0 GROUP BY je.id, jl.txn_currency HAVING SUM(jl.txn_debit_cents)<>SUM(jl.txn_credit_cents)) x`));
const homeSum = co => sql(`SELECT CONCAT(COUNT(*),'|',SUM(jl.debit_cents),'|',SUM(jl.credit_cents),'|',SUM(CRC32(CONCAT(jl.id,jl.debit_cents,jl.credit_cents)))) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${co}'`);
let CO = '', PID = '';
const release = async () => (await o.call('site-admin', {company: false})).b.groups.release;
const setRelease = async (k, v) => { const cur = await release(); return o.call('site-admin/save', {method: 'POST', company: false, json: {groups: {release: {value: {...cur.value, [k]: v}, revision: cur.revision}}, reason: 'R211 gate'}}); };
const startEdit = (await release()).value.editIssuedInvoices || 'off';
try {
  // Wake the request path once so the columns are added (outside any transaction).
  await o.call('companies', {company: false});
  await t('R211-01', 'Ledger lines have the four transaction-currency columns (added on first use; nothing else in the table changes)', async () => {
    const cols = sql(`SELECT GROUP_CONCAT(column_name ORDER BY column_name) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='journal_lines' AND column_name LIKE 'txn%'`);
    return {ok: cols === 'txn_credit_cents,txn_currency,txn_debit_cents,txn_rate_micros', info: cols};
  });

  CO = need('company', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R211 Ledger ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = CO;
  need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1_365_000, rateDate: '2026-09-15'}}));
  need('usd bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'USD Operating', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1010', ledgerName: 'USD Operating'}}));
  const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const cust = need('cust', await o.call('customers', {method: 'POST', json: {name: 'R211 Boston ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'United States', province: ''}})).customer.id;
  const inv = async (currency, cents, rate) => need('inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-15', dueDate: '2026-12-31', currency, templateId: tm, issue: true, ...(rate ? {exchangeRateMicros: rate, exchangeRateTyped: true, exchangeRateConfirmed: true} : {}), lines: [{description: 'Service', quantity: 1, unitPriceCents: cents, taxable: false}]}})).invoice;

  let cadInv, usdInv;
  await t('R211-02', 'A home-currency (CAD) invoice: every line is CAD at rate 1 and the transaction amounts equal the home amounts', async () => {
    cadInv = await inv('CAD', 50000);
    const l = lines(entryOf('invoice', cadInv.id));
    return {ok: l === '1200:50000:0:CAD:1000000:50000:0 4000:0:50000:CAD:1000000:0:50000', info: l};
  });
  await t('R211-03', 'A USD 1,000.00 invoice at 1.365: both lines are USD at 1.365, the receivable shows USD 1,000.00 and the home amounts stay CAD 1,365.00', async () => {
    usdInv = await inv('USD', 100000, 1_365_000);
    const l = lines(entryOf('invoice', usdInv.id));
    return {ok: l === '1200:136500:0:USD:1365000:100000:0 4000:0:136500:USD:1365000:0:100000', info: l};
  });
  await t('R211-04', 'Receiving USD 400 at 1.40: the bank line is at 1.40 and the receivable at the invoice rate 1.365, both USD 400.00; the realized exchange gain (6850) is a CAD-only line', async () => {
    need('rate', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1_400_000, rateDate: '2026-10-01'}}));
    const p = need('pay', await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: usdInv.id, paymentDate: '2026-10-01', reference: 'R211 part', foreignAmountCents: 40000, exchangeRateMicros: 1_400_000, exchangeRateTyped: true, exchangeRateConfirmed: true, paymentAccountId: acct(CO, '1010'), operationKey: key('pay')}}));
    const pid = p.payment?.id || p.id; const l = lines(entryOf('customer_payment', pid));
    // 400 × 1.40 = 560.00 in the bank; 400 × 1.365 = 546.00 off the receivable; gain 14.00.
    PID = pid;
    return {ok: l === '1010:56000:0:USD:1400000:40000:0 1200:0:54600:USD:1365000:0:40000 6850:0:1400:CAD:1000000:0:1400' && txnUnbalanced(CO) === 0, info: l + ' · pid ' + pid};
  });
  await t('R211-05', 'Every entry of the company balances in each transaction currency as well as in CAD', async () => {
    const bad = txnUnbalanced(CO);
    const home = sql(`SELECT SUM(jl.debit_cents)-SUM(jl.credit_cents) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${CO}'`);
    return {ok: bad === 0 && home === '0', info: `entries unbalanced in a transaction currency: ${bad}; home difference ${home}`};
  });
  await t('R211-06', 'Correcting a USD invoice: the reversing entry mirrors the original lines (debit and credit swapped, same USD rate) and the corrected entry is in USD', async () => {
    need('edit on', await setRelease('editIssuedInvoices', 'everyone'));
    const v = await inv('USD', 25000, 1_365_000);
    const orig = entryOf('invoice', v.id);
    const d = need('detail', await o.call('invoices/r20/detail?invoiceId=' + v.id)); const i = d.invoice;
    const b = {invoiceId: v.id, expectedRevision: d.revision, customerId: i.customerId, issueDate: i.issueDate, dueDate: i.dueDate, currency: i.currency, exchangeRateMicros: i.exchangeRateMicros, templateId: i.templateId, purchaseOrder: i.purchaseOrder || '', message: i.message || '',
      lines: d.lines.map(l => ({description: l.description, quantity: l.quantity, unitPriceCents: 30000, taxable: l.taxable}))};
    const r = await o.call('invoices/correction', {method: 'POST', json: {...b, reason: 'Price was USD 300, not 250', operationKey: key('fix')}});
    const rev = sql(`SELECT id FROM journal_entries WHERE reversal_of_id='${orig}' LIMIT 1`);
    const nw = sql(`SELECT id FROM journal_entries WHERE source_type='invoice_correction' AND company_id='${CO}' ORDER BY created_at DESC LIMIT 1`);
    const l = rev ? lines(rev) : '', n = nw ? lines(nw) : '';
    return {ok: r.s === 200 && l === '1200:0:34125:USD:1365000:0:25000 4000:34125:0:USD:1365000:25000:0' && n === '1200:40950:0:USD:1365000:30000:0 4000:0:40950:USD:1365000:0:30000' && txnUnbalanced(CO) === 0,
      info: `correct ${r.s} ${r.b?.code || ''}; reversal ${l}; corrected ${n}`};
  });
  await t('R211-07', 'Back-fill: after the fields of the company\'s lines are cleared, the back-fill restores exactly the same values; home amounts are untouched', async () => {
    const snap = () => sql(`SELECT SUM(CRC32(CONCAT_WS(':',jl.id,jl.txn_currency,jl.txn_rate_micros,jl.txn_debit_cents,jl.txn_credit_cents))) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${CO}'`);
    const before = snap(), homeBefore = homeSum(CO);
    sql(`UPDATE journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id SET jl.txn_currency=NULL, jl.txn_rate_micros=NULL, jl.txn_debit_cents=NULL, jl.txn_credit_cents=NULL WHERE je.company_id='${CO}'`);
    const st0 = need('status', await o.call('ledger-currency/status'));
    const bf = need('backfill', await o.call('ledger-currency/backfill', {method: 'POST', json: {}}));
    const st1 = need('status', await o.call('ledger-currency/status'));
    return {ok: st0.entriesToBackfill > 0 && bf.remainingEntries === 0 && st1.entriesToBackfill === 0 && snap() === before && homeSum(CO) === homeBefore,
      info: JSON.stringify({toFill: st0.entriesToBackfill, remaining: bf.remainingEntries, same: snap() === before, homeSame: homeSum(CO) === homeBefore, byCurrency: st1.byCurrency})};
  });
  await t('R211-08', 'Back-fill across the whole test host: every company\'s older entries get the fields, each balances in its transaction currency, and no home amount changes', async () => {
    const mine = `SELECT cm.company_id FROM company_members cm JOIN users u ON u.id=cm.user_id WHERE u.email='owner@gate.test' AND cm.status='active'`;
    const cos = sql(`SELECT GROUP_CONCAT(DISTINCT je.company_id) FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE jl.txn_currency IS NULL AND je.company_id IN (${mine})`).split(',').filter(Boolean);
    const before = sql(`SELECT CONCAT(COUNT(*),'|',SUM(debit_cents),'|',SUM(credit_cents)) FROM journal_lines`);
    let left = 0;
    for (const c of cos) { o.cid = c; for (let i = 0; i < 40; i++) { const r = await o.call('ledger-currency/backfill', {method: 'POST', json: {}}); if (r.s !== 200) { left = -1; break; } left = r.b.remainingEntries; if (!left) break; } }
    o.cid = CO;
    const nulls = Number(sql(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE jl.txn_currency IS NULL AND je.company_id IN (${mine})`));
    const bad = Number(sql(`SELECT COUNT(*) FROM (SELECT je.id FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id IN (${mine}) AND jl.txn_currency IS NOT NULL AND a.code<>'6850' AND jl.fx_rounding_cents=0 GROUP BY je.id, jl.txn_currency HAVING SUM(jl.txn_debit_cents)<>SUM(jl.txn_credit_cents)) x`));
    const badList = sql(`SELECT GROUP_CONCAT(DISTINCT x.source_type) FROM (SELECT je.id, je.source_type FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id IN (${mine}) AND jl.txn_currency IS NOT NULL AND a.code<>'6850' AND jl.fx_rounding_cents=0 GROUP BY je.id, je.source_type, jl.txn_currency HAVING SUM(jl.txn_debit_cents)<>SUM(jl.txn_credit_cents)) x`);
    const foreign = sql(`SELECT GROUP_CONCAT(CONCAT(txn_currency,':',n) ORDER BY txn_currency) FROM (SELECT txn_currency, COUNT(*) n FROM journal_lines GROUP BY txn_currency) x`);
    const after = sql(`SELECT CONCAT(COUNT(*),'|',SUM(debit_cents),'|',SUM(credit_cents)) FROM journal_lines`);
    return {ok: nulls === 0 && bad === 0 && before === after, info: JSON.stringify({companies: cos.length, nulls, unbalancedInTxn: bad, badList, lines: foreign, homeSame: before === after})};
  });
} finally {
  await setRelease('editIssuedInvoices', startEdit).catch(() => {});
  save('r211.json');
}
