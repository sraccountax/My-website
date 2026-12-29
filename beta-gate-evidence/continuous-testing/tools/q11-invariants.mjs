// Q11 (Stage 5): random bulk-transaction invariant test through the real API, on one NEW synthetic company.
// A seeded random mix of customer invoices, vendor invoices, partial payments, overpayment attempts, credit notes,
// manual journals and voids. After every batch the books must satisfy the accounting invariants below, recomputed
// independently in SQL (never with Tegh's own functions), and no other company's ledger may change.
// Env: Q11_SEED (default 20261229), Q11_OPS (default 300), Q11_BATCH (default 25). Synthetic data only.
import {S, sql, rec, save, need} from './lib.mjs';
import fs from 'fs';
import crypto from 'crypto';

const A = 'Q11';
const SEED = +(process.env.Q11_SEED || 20261229), OPS = +(process.env.Q11_OPS || 300), BATCH = +(process.env.Q11_BATCH || 25);
let st = SEED >>> 0; const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = a => a[Math.floor(rnd() * a.length)];
const day = () => { const d = new Date(Date.UTC(2026, 6, 1) + ri(0, 91) * 86400e3); return d.toISOString().slice(0, 10); };
const list = q => { const v = sql(q); return v === 'NULL' || v === '' ? [] : v.split(','); };
const key = p => 'q11-' + p + '-' + crypto.randomBytes(6).toString('hex');

const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('company', await o.call('companies', {method: 'POST', json: {name: 'Q11 Invariants ' + SEED + ' Ltd', province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}, company: false}));
const CID = co.company?.id || co.companyId || co.id; o.cid = CID;
// Isolation invariant: hash of every other company's journal lines, taken before the first operation.
const otherBefore = sql(`SET SESSION group_concat_max_len=1073741824; SELECT COALESCE(SHA2(GROUP_CONCAT(CONCAT(jl.id,':',jl.debit_cents,':',jl.credit_cents,':',je.status) ORDER BY jl.id SEPARATOR ','),256),'') FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id<>'${CID}'`);
const acct = code => sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND code='${code}'`);
const BANKGL = sql(`SELECT a.code FROM bank_accounts b JOIN accounts a ON a.id=b.ledger_account_id WHERE b.company_id='${CID}' AND b.account_type='bank' ORDER BY b.created_at LIMIT 1`) || '1000';
const EXPS = list(`SELECT GROUP_CONCAT(code) FROM accounts WHERE company_id='${CID}' AND account_type='expense' AND is_control=0 AND active=1`).slice(0, 6);
const EQ = sql(`SELECT code FROM accounts WHERE company_id='${CID}' AND account_type='equity' AND is_control=0 AND active=1 ORDER BY code LIMIT 1`);
const ON = sql(`SELECT id FROM tax_codes WHERE company_id='${CID}' AND code='ON' AND status='active'`);
const tmpl = (await o.call('invoice-templates')).b; const TEMPLATE = (tmpl?.templates || tmpl?.invoiceTemplates || [])[0]?.id;

const customers = [], vendors = [];
for (let i = 0; i < 6; i++) { const r = need('customer', await o.call('customers', {method: 'POST', json: {name: `Q11 Customer ${i + 1}`, email: '', phone: '', billingAddress: '1 Test St', province: 'ON'}})); customers.push(r.customer?.id || r.id); }
for (let i = 0; i < 5; i++) { const r = need('vendor', await o.call('vendors', {method: 'POST', json: {name: `Q11 Vendor ${i + 1}`, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}})); vendors.push(r.vendor?.id || r.id); }

const stats = {}, reasons = {}; const bump = (k, ok, r) => { stats[k] ??= {ok: 0, refused: 0}; stats[k][ok ? 'ok' : 'refused']++; if (!ok && r) { const m = k + ': ' + (String(r.b?.code || r.s) + ' ' + String(r.b?.error || r.b?.message || '')).slice(0, 120); reasons[m] = (reasons[m] || 0) + 1; } };
const unexpected = []; const note = (op, r) => { if (r.s >= 500 || r.s === 0) unexpected.push(`${op} ${r.s} ${JSON.stringify(r.b).slice(0, 160)}`); };

const openInvoices = () => list(`SELECT GROUP_CONCAT(CONCAT(id,':',balance_cents,':',total_cents)) FROM invoices WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided') AND balance_cents>0`).map(x => x.split(':'));
const openBills = () => list(`SELECT GROUP_CONCAT(CONCAT(id,':',balance_cents)) FROM bills WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided') AND balance_cents>0`).map(x => x.split(':'));
const unpaidInvoices = () => list(`SELECT GROUP_CONCAT(i.id) FROM invoices i WHERE i.company_id='${CID}' AND i.status NOT IN ('draft','void','voided') AND i.balance_cents=i.total_cents AND NOT EXISTS (SELECT 1 FROM party_payments p WHERE p.document_id=i.id) AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.company_id=i.company_id AND je.source_id<>i.id AND je.memo LIKE CONCAT('%',i.number,'%'))`);

const ops = {
  invoice: async () => {
    const lines = Array.from({length: ri(1, 4)}, (_, k) => ({description: 'Q11 item ' + k, quantity: ri(1, 5), unitPriceCents: pick([1, 99, 1000, ri(100, 250000), 999999]), taxable: rnd() < 0.8}));
    const d = day(); const r = await o.call('invoices', {method: 'POST', json: {customerId: pick(customers), issueDate: d, dueDate: d, currency: 'CAD', templateId: TEMPLATE, issue: true, lines}});
    note('invoice', r); bump('invoice', r.s < 300, r);
  },
  bill: async () => {
    const r = await o.call('bills', {method: 'POST', json: {vendorId: pick(vendors), number: 'Q11-' + crypto.randomBytes(4).toString('hex'), billDate: day(), dueDate: '2026-10-30', categoryAccountId: acct(pick(EXPS)), currency: 'CAD', taxEntryMode: pick(['exclusive', 'inclusive']), taxCodeId: ON, foreignAmountCents: ri(1, 500000), issue: true}});
    note('bill', r); bump('bill', r.s < 300, r);
  },
  custPay: async () => {
    const inv = openInvoices(); if (!inv.length) return; const [id, bal] = pick(inv); const amt = rnd() < 0.5 ? +bal : ri(1, +bal);
    const r = await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: id, paymentDate: '2026-09-30', reference: 'Q11', foreignAmountCents: amt, paymentAccountId: acct(BANKGL), operationKey: key('cp')}});
    note('custPay', r); bump('custPay', r.s < 300, r);
  },
  overPay: async () => {
    const inv = openInvoices(); if (!inv.length) return; const [id, bal] = pick(inv);
    const r = await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: id, paymentDate: '2026-09-30', reference: 'Q11 over', foreignAmountCents: +bal + ri(1, 5000), paymentAccountId: acct(BANKGL), operationKey: key('op')}});
    const after = sql(`SELECT balance_cents FROM invoices WHERE id='${id}'`);
    if (r.s < 300 || +after !== +bal) unexpected.push(`overpayment accepted or balance changed: ${r.s} balance ${bal} -> ${after}`);
    bump('overPay(refusal expected)', r.s < 300);
  },
  vendPay: async () => {
    const b = openBills(); if (!b.length) return; const [id, bal] = pick(b); const amt = rnd() < 0.5 ? +bal : ri(1, +bal);
    const r = await o.call('payments', {method: 'POST', json: {type: 'vendor', documentId: id, paymentDate: '2026-09-30', reference: 'Q11', foreignAmountCents: amt, paymentAccountId: acct(BANKGL), operationKey: key('vp')}});
    note('vendPay', r); bump('vendPay', r.s < 300, r);
  },
  credit: async () => {
    const inv = openInvoices(); if (!inv.length) return; const [id, bal] = pick(inv); const [isub, itax] = sql(`SELECT subtotal_cents,tax_cents FROM invoices WHERE id='${id}'`).split('\t').map(Number);
    if (!(isub > 0)) return; const sub = ri(1, Math.max(1, Math.floor(+bal * isub / (isub + itax) / 2))), tax = Math.round(sub * itax / isub);
    const r = await o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: id, date: '2026-09-30', subtotalCents: sub, taxCents: tax, memo: 'Q11 credit', operationKey: key('cn'), lines: [{description: 'Q11 credit', quantityMilli: 1000, foreignUnitPriceCents: sub}]}});
    let ok = r.s < 300, last = r; note('credit', r);
    if (ok) { const nid = r.b?.note?.id || r.b?.id; const p = await o.call('accounting-notes', {method: 'PATCH', json: {noteId: nid, action: 'post'}}); note('credit-post', p); ok = p.s < 300; last = p; }
    bump('credit', ok, last);
  },
  journal: async () => {
    const amt = ri(1, 300000); const dr = pick([...EXPS, BANKGL]); let cr = pick([EQ, BANKGL, ...EXPS]); if (cr === dr) cr = EQ === dr ? BANKGL : EQ;
    const r = await o.call('journals', {method: 'POST', json: {date: day(), memo: 'Q11 journal', lines: [{accountId: acct(dr), debitCents: amt, creditCents: 0}, {accountId: acct(cr), debitCents: 0, creditCents: amt}]}});
    note('journal', r); bump('journal', r.s < 300, r);
  },
  badJournal: async () => {
    const amt = ri(2, 300000); const r = await o.call('journals', {method: 'POST', json: {date: day(), memo: 'Q11 unbalanced', lines: [{accountId: acct(pick(EXPS)), debitCents: amt, creditCents: 0}, {accountId: acct(EQ), debitCents: 0, creditCents: amt - 1}]}});
    if (r.s < 300) unexpected.push('unbalanced journal accepted'); bump('badJournal(refusal expected)', r.s < 300);
  },
  voidInv: async () => {
    const u = unpaidInvoices(); if (!u.length) return; const id = pick(u);
    const r = await o.call('invoices', {method: 'PATCH', json: {action: 'void', invoiceId: id, reason: 'Q11 void', operationKey: key('vd')}});
    note('voidInv', r); bump('voidInv', r.s < 300, r);
  },
};
const weights = [['invoice', 26], ['bill', 20], ['custPay', 14], ['vendPay', 10], ['credit', 6], ['journal', 12], ['overPay', 4], ['badJournal', 3], ['voidInv', 5]];
const total = weights.reduce((s, w) => s + w[1], 0);
const nextOp = () => { let x = rnd() * total; for (const [k, w] of weights) { if ((x -= w) < 0) return k; } return 'invoice'; };

const fails = [];
const invariants = async (tag) => {
  const v = [];
  const unbalanced = +sql(`SELECT COUNT(*) FROM (SELECT je.id FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id='${CID}' GROUP BY je.id HAVING SUM(jl.debit_cents)<>SUM(jl.credit_cents)) t`);
  if (unbalanced) v.push(`I1 ${unbalanced} unbalanced journal entries`);
  const foreign = +sql(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${CID}' AND a.company_id<>je.company_id`);
  if (foreign) v.push(`I8 ${foreign} lines on another company's account`);
  const G = {}; for (const l of sql(`SELECT a.code,SUM(jl.debit_cents)-SUM(jl.credit_cents) FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${CID}' AND je.status='posted' GROUP BY a.code HAVING SUM(jl.debit_cents)-SUM(jl.credit_cents)<>0`).split('\n').filter(Boolean)) { const [c, n] = l.split('\t'); G[c] = +n; }
  const ar = +sql(`SELECT COALESCE(SUM(balance_cents),0) FROM invoices WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided')`);
  const ap = +sql(`SELECT COALESCE(SUM(balance_cents),0) FROM bills WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided')`);
  if ((G['1200'] || 0) !== ar) v.push(`I3 AR control ${G['1200'] || 0} != open invoices ${ar}`);
  if (-(G['2050'] || 0) !== ap) v.push(`I4 AP control ${-(G['2050'] || 0)} != open vendor invoices ${ap}`);
  const badBal = +sql(`SELECT COUNT(*) FROM invoices WHERE company_id='${CID}' AND (balance_cents<0 OR balance_cents>total_cents)`) + +sql(`SELECT COUNT(*) FROM bills WHERE company_id='${CID}' AND (balance_cents<0 OR balance_cents>total_cents)`);
  if (badBal) v.push(`I5 ${badBal} documents with balance outside 0..total`);
  const payMismatch = +sql(`SELECT COUNT(*) FROM invoices i WHERE i.company_id='${CID}' AND i.status NOT IN ('draft','void','voided') AND i.total_cents - i.balance_cents < (SELECT COALESCE(SUM(p.applied_cents),0) FROM party_payments p WHERE p.document_id=i.id AND p.status NOT IN ('reversed','void','voided'))`);
  if (payMismatch) v.push(`I5b ${payMismatch} invoices whose paid amount is less than the payments applied`);
  const tb = await o.call('portal/trial-balance?start=2026-01-01&end=2026-12-31'); const rows = tb.b?.rows || tb.b?.trialBalance?.rows || tb.b?.accounts || [];
  const T = {}; let td = 0, tc = 0; for (const x of rows) { const c = x.code || x.accountCode; const n = (+(x.closingDebitCents ?? 0)) - (+(x.closingCreditCents ?? 0)); td += +(x.closingDebitCents ?? 0); tc += +(x.closingCreditCents ?? 0); if (c && n) T[c] = n; }
  if (td !== tc) v.push(`I2 trial balance debits ${td} != credits ${tc}`);
  const diffs = Object.keys({...T, ...G}).filter(k => (T[k] || 0) !== (G[k] || 0));
  if (diffs.length) v.push(`I2b trial balance differs from SQL ledger on ${diffs.slice(0, 5).map(k => `${k}:${T[k] || 0}/${G[k] || 0}`).join(' ')}`);
  const ag = await o.call('portal/aging?type=receivable&asOf=2026-12-31'); const agT = (ag.b?.totals || []).reduce((a, b) => a + b, 0);
  if (agT !== ar) v.push(`I6 AR ageing ${agT} != AR subledger ${ar}`);
  const pg = await o.call('portal/aging?type=payable&asOf=2026-12-31'); const pgT = (pg.b?.totals || []).reduce((a, b) => a + b, 0);
  if (pgT !== ap) v.push(`I6b AP ageing ${pgT} != AP subledger ${ap}`);
  const bs = await o.call('reports/v5600/financial?kind=balance-sheet&reportKey=balance_sheet&asOf=2026-12-31&start=2026-01-01&end=2026-12-31'); const bt = bs.b?.report?.totals || bs.b?.totals || {};
  if (bt.differenceCents !== 0 || bt.assetsCents !== bt.liabilitiesEquityCents) v.push(`I7 balance sheet out of balance ${JSON.stringify(bt).slice(0, 160)}`);
  const voidLeft = sql(`SELECT GROUP_CONCAT(x.code) FROM (SELECT a.code FROM invoices i JOIN journal_entries je ON je.company_id=i.company_id AND je.source_id=i.id JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE i.company_id='${CID}' AND i.status IN ('void','voided') GROUP BY i.id,a.code HAVING SUM(jl.debit_cents)-SUM(jl.credit_cents)<>0) x`);
  if (voidLeft && voidLeft !== 'NULL') v.push(`I11 voided invoices leave a ledger balance on ${voidLeft}`);
  if (v.length) fails.push(`${tag}: ${v.join('; ')}`);
  return v;
};

let batches = 0;
for (let i = 1; i <= OPS; i++) {
  const op = nextOp();
  try { await ops[op](); } catch (e) { unexpected.push(`${op} threw ${String(e.message).slice(0, 160)}`); }
  if (i % BATCH === 0 || i === OPS) { batches++; await invariants('after op ' + i); }
}
// Tamper control (on unless Q11_TAMPER=0): corrupt the books in three ways and confirm the invariants catch each one, then undo.
const tamper = [];
if (process.env.Q11_TAMPER !== '0') {
  const inv = sql(`SELECT id FROM invoices WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided') AND balance_cents>0 ORDER BY id LIMIT 1`);
  const line = sql(`SELECT jl.id FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${CID}' AND jl.debit_cents>0 ORDER BY jl.id LIMIT 1`);
  const bill = sql(`SELECT id FROM bills WHERE company_id='${CID}' AND status NOT IN ('draft','void','voided') AND balance_cents>0 ORDER BY id LIMIT 1`);
  for (const [name, doSql, undoSql, expect] of [
    ['invoice balance -1 cent', `UPDATE invoices SET balance_cents=balance_cents-1 WHERE id='${inv}'`, `UPDATE invoices SET balance_cents=balance_cents+1 WHERE id='${inv}'`, /I3/],
    ['journal line debit +1 cent', `UPDATE journal_lines SET debit_cents=debit_cents+1 WHERE id='${line}'`, `UPDATE journal_lines SET debit_cents=debit_cents-1 WHERE id='${line}'`, /I1/],
    ['vendor invoice balance -1 cent', `UPDATE bills SET balance_cents=balance_cents-1 WHERE id='${bill}'`, `UPDATE bills SET balance_cents=balance_cents+1 WHERE id='${bill}'`, /I4/],
  ]) {
    const before = fails.length; sql(doSql); let v; try { v = await invariants('tamper ' + name); } finally { sql(undoSql); }
    fails.length = before; tamper.push(`${name}: ${expect.test(v.join(' ')) ? 'caught' : 'MISSED'} (${v.map(x => x.split(' ')[0]).join(',')})`);
  }
  const clean = await invariants('after undo'); tamper.push('after undo ' + (clean.length ? 'NOT clean' : 'clean'));
  rec('Q11-04', A, 'Tamper control: an invariant catches each deliberate corruption, and the books are clean again after undo', tamper.every(x => !/MISSED|NOT clean/.test(x)) ? 'PASS' : 'FAIL', tamper.join('; '));
}
const otherAfter = sql(`SET SESSION group_concat_max_len=1073741824; SELECT COALESCE(SHA2(GROUP_CONCAT(CONCAT(jl.id,':',jl.debit_cents,':',jl.credit_cents,':',je.status) ORDER BY jl.id SEPARATOR ','),256),'') FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id<>'${CID}'`);
const counts = sql(`SELECT CONCAT((SELECT COUNT(*) FROM invoices WHERE company_id='${CID}'),' invoices, ',(SELECT COUNT(*) FROM bills WHERE company_id='${CID}'),' vendor invoices, ',(SELECT COUNT(*) FROM party_payments WHERE company_id='${CID}'),' payments, ',(SELECT COUNT(*) FROM journal_entries WHERE company_id='${CID}'),' journal entries')`);
rec('Q11-01', A, `${OPS} random operations (seed ${SEED}): every invariant holds after each of ${batches} batches (I1 balanced entries, I2 TB = SQL ledger, I3/I4 AR/AP control = subledger, I5 balances in range, I6 ageing = subledger, I7 balance sheet, I8 no cross-company lines, I11 voids net to zero)`, fails.length ? 'FAIL' : 'PASS', fails.length ? fails.slice(0, 3).join(' | ') : `${counts}; ops ${JSON.stringify(stats)}; refusals ${JSON.stringify(reasons)}`);
rec('Q11-02', A, 'Every overpayment and every unbalanced journal is refused; no server error (5xx) in any operation', unexpected.length ? 'FAIL' : 'PASS', unexpected.length ? unexpected.slice(0, 4).join(' | ') : 'none');
rec('Q11-03', A, 'No other company\'s ledger changed (hash of every other company\'s journal lines before and after)', otherAfter === otherBefore && otherBefore.length === 64 ? 'PASS' : 'FAIL', `before ${otherBefore.slice(0, 12)} after ${otherAfter.slice(0, 12)}`);
fs.writeFileSync('/srv/gate/ev/q11-company.txt', CID + '\n');
save('q11.json');
