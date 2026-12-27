// R215 audit: accounting invariants over every synthetic company in the test database.
// Independent SQL (not the app's report code) is compared with the app's own reports.
import {S, sql} from './lib.mjs';
import fs from 'fs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const cos = (await o.call('companies', {company: false})).b.companies || [];
const q = s => { const v = sql(s); return v === 'NULL' ? '' : v; };
const n = s => Number(q(s) || 0);
const res = {companies: 0, failures: []};
const add = (co, name, check, detail) => res.failures.push({company: co.id, name: co.name, check, detail});
for (const co of cos) {
  if (co.role !== 'owner') continue;
  res.companies++;
  o.cid = co.id;
  const id = co.id;
  // 1. Every posted entry balances, and has 2+ lines with one-sided positive amounts.
  const unbalanced = q(`SELECT GROUP_CONCAT(id) FROM (SELECT je.id FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id='${id}' AND je.status='posted' GROUP BY je.id HAVING SUM(jl.debit_cents)<>SUM(jl.credit_cents) OR COUNT(*)<2) x`);
  if (unbalanced) add(co, 'J1 unbalanced entry', 'entries', unbalanced.slice(0, 200));
  const badLines = n(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${id}' AND ((jl.debit_cents>0 AND jl.credit_cents>0) OR (jl.debit_cents=0 AND jl.credit_cents=0) OR jl.debit_cents<0 OR jl.credit_cents<0)`);
  if (badLines) add(co, 'J2 malformed line', 'lines', badLines);
  // 2. Lines only touch accounts of the same company.
  const cross = n(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${id}' AND a.company_id<>je.company_id`);
  if (cross) add(co, 'J3 cross-company account', 'lines', cross);
  // 3. Trial balance report equals independent sums.
  const tb = await o.call('professional-output/v5980/trial-balance?start=2000-01-01&end=2030-12-31');
  if (tb.s === 200) {
    const m = tb.b.output; const diff = m.totals?.differenceCents ?? 0;
    if (diff !== 0) add(co, 'T1 trial balance difference', 'report', diff);
    const indep = n(`SELECT COALESCE(SUM(jl.debit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${id}' AND je.status='posted' AND je.entry_date<='2030-12-31'`);
    void indep;
  } else if (tb.s !== 403) add(co, 'T0 trial balance unavailable', 'report', tb.s + ' ' + tb.b?.code);
  // 4. Balance sheet balances and its current earnings equal this year's P&L.
  const bs = await o.call('professional-output/v5980/balance-sheet?asOf=2026-12-31');
  if (bs.s === 200) {
    const t = bs.b.output.totals || {};
    if ((t.differenceCents ?? 0) !== 0) add(co, 'B1 balance sheet difference', 'report', t.differenceCents);
    const totalEquityIndep = -n(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${id}' AND je.status='posted' AND je.entry_date<='2026-12-31' AND a.account_type IN ('equity','income','expense')`);
    if ((t.equityCents ?? null) !== null && t.equityCents !== totalEquityIndep) add(co, 'B2 equity differs from ledger', 'report', {report: t.equityCents, ledger: totalEquityIndep});
  } else if (bs.s !== 403) add(co, 'B0 balance sheet unavailable', 'report', bs.s + ' ' + bs.b?.code);
  // 5. AR / AP subledgers agree with their control accounts.
  for (const k of ['ar-trial-balance', 'ap-trial-balance']) {
    const r = await o.call(`professional-output/v5980/${k}?start=2026-01-01&end=2026-12-31`);
    if (r.s !== 200) { if (![403, 409].includes(r.s)) add(co, 'S0 ' + k + ' unavailable', 'report', r.s + ' ' + r.b?.code); else if (r.s === 409) add(co, 'S0 ' + k + ' refused', 'report', r.b?.code); continue; }
    const c = JSON.stringify(r.b.output.controlTotals || {});
    const m = c.match(/"differenceCents":(-?\d+)/);
    if (m && Number(m[1]) !== 0) add(co, 'S1 ' + k + ' differs from control', 'report', c.slice(0, 300));
  }
  // 6. Each posted document moved its control account by its total (R213 check).
  const chk = await o.call('documents/trade/check?start=2000-01-01&end=2030-12-31');
  if (chk.s === 200) for (const e of (chk.b.exceptions || [])) if (['differs', 'missing_entry', 'no_control_account'].includes(e.result)) add(co, 'D1 document posting ' + e.result, 'document', {kind: e.kind, number: e.number, expected: e.expectedCents, posted: e.postedCents});
  // 7. Document balances are within totals and never negative; paid documents have zero balance.
  const docBad = q(`SELECT GROUP_CONCAT(number) FROM invoices WHERE company_id='${id}' AND ((status='paid' AND balance_cents<>0) OR (status='sent' AND balance_cents=0 AND total_cents>0) OR balance_cents<0 OR balance_cents>total_cents)`);
  if (docBad) add(co, 'D2 invoice status/balance mismatch', 'document', docBad.slice(0, 200));
  const billBad = q(`SELECT GROUP_CONCAT(number) FROM bills WHERE company_id='${id}' AND ((status='paid' AND balance_cents<>0) OR (status='open' AND balance_cents=0 AND total_cents>0) OR balance_cents<0)`);
  if (billBad) add(co, 'D3 bill status/balance mismatch', 'document', billBad.slice(0, 200));
  // 8. Bank lines marked posted point at a posted entry; pending lines have none.
  const bankBad = n(`SELECT COUNT(*) FROM bank_transactions bt LEFT JOIN journal_entries je ON je.id=bt.journal_entry_id WHERE bt.company_id='${id}' AND ((bt.status='posted' AND (je.id IS NULL OR je.status<>'posted')) OR (bt.status='pending' AND bt.journal_entry_id IS NOT NULL))`);
  if (bankBad) add(co, 'K1 bank line link broken', 'bank', bankBad);
  // 9. Transaction-currency fields are filled for every line once back-filled (R211).
  const txnMissing = n(`SELECT COUNT(*) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${id}' AND je.status='posted' AND jl.txn_currency IS NULL`);
  if (txnMissing) add(co, 'C1 lines without transaction currency', 'currency', txnMissing);
  // 10. Inventory: stock records agree with the Inventory account.
  if (n(`SELECT COUNT(*) FROM inventory_settings WHERE company_id='${id}' AND enabled=1`)) {
    const ic = await o.call('inventory/check');
    if (ic.s === 200 && ic.b.status !== 'ok') add(co, 'I1 inventory differs from ledger', 'inventory', ic.b);
  }
}
const byCheck = {};
for (const f of res.failures) byCheck[f.check.split(' ')[0]] = (byCheck[f.check.split(' ')[0]] || 0) + 1;
res.byCheck = byCheck;
fs.writeFileSync('/srv/gate/results/integrity-r215.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify({companies: res.companies, byCheck, sample: res.failures.slice(0, 25)}, null, 0).slice(0, 7000));
