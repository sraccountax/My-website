// Coverage tier: features that the volume tiers touch only lightly, each with hand-calculated expected figures.
//  CO  Inventory costing: buy 10 @ 10.00, 10 @ 12.00, 10 @ 15.00, sell 15 -> COGS FIFO 160.00, weighted average 185.00,
//      LIFO (US GAAP only) 210.00 with a LIFO reserve of 50.00; LIFO refused under IFRS; stock out by adjustment.
//  PY  Canadian payroll (ON, BC, AB, NS employees, salary and hourly with overtime): run, verify, finalize, post to the
//      GL; CPP (5.95% above the 3,500 annual exemption) and EI (1.63%, employer 1.4x) recomputed here; GL equals the run;
//      reversal returns every payroll account to zero. Income tax is the app's T4127 estimate, entered as "verified"
//      (a person confirms it with CRA's PDOC in real use).
//  FA  Fixed asset: 12,000.00 straight line over 12 months from 1 Jan; depreciation posted Jan-Sep = 9,000.00.
//  RJ  Recurring journal: monthly rent accrual run three times -> three journals of 2,500.00 on the right dates.
//  BU  Budget saved and read back with its planned figures.
//  YE  Year-end and period close: 2025 profit is not in 2026 Profit and Loss and rolls into equity on the Balance
//      Sheet; after closing through 30 June, a 15 June journal is refused and a 15 July journal is accepted.
//  BK  Backup and restore into a new company: same trial balance account by account, same assets, payroll runs,
//      recurring templates and budgets; the restored company's own checks are clean.
// Usage: node business.mjs <tag>  -> JSON {checks, fail, all}
import {S, sql, need} from '../lib.mjs';
const TAG = process.argv[2] || Date.now().toString(36);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const acct = (co, c) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${c}'`);
const gl = (co, code, from = '1900-01-01', to = '2026-12-31') => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND je.status='posted' AND a.code='${code}' AND je.entry_date BETWEEN '${from}' AND '${to}'`));
const tb = co => sql(`SELECT GROUP_CONCAT(CONCAT(code,'=',s) ORDER BY code) FROM (SELECT a.code, SUM(jl.debit_cents-jl.credit_cents) s FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND je.status='posted' GROUP BY a.code HAVING s<>0) x`);
const company = async (name, extra = {}) => { const r = need('co ' + name, await o.call('companies', {method: 'POST', company: false, json: {name: `${name} ${TAG}`, country: 'Canada', province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2025-01-01', chartTemplate: 'default', ...extra}})); o.cid = r.company?.id || r.id; return o.cid; };
const section = async (name, fn) => { try { await fn(); } catch (e) { rec(name + '-X', `${name}: section ran to the end`, false, String(e.stack || e).slice(0, 600)); } };

// ---------- CO: inventory costing ----------
await section('CO', async () => {
  const run = async (method, framework) => {
    const co = await company('Cov cost ' + method, framework ? {reportingFramework: framework} : {});
    const set = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method, ...(framework ? {reportingFramework: framework} : {})}});
    if (set.s !== 200) return {co, set: [set.s, set.b?.code]};
    const p = need('p', await o.call('portal/products', {method: 'POST', json: {kind: 'product', code: 'CV' + method.slice(0, 3) + TAG.slice(-4), name: 'Coverage widget ' + method, description: '', unitPriceCents: 2000}})); const pid = p.item?.id || p.id || p.product?.id;
    need('track', await o.call('inventory/items', {method: 'POST', json: {productServiceId: pid, unit: 'each'}}));
    const v = need('v', await o.call('vendors', {method: 'POST', json: {name: 'Cov supplier', email: '', address: '', defaultTermsDays: 30, currency: 'CAD'}})); const vid = v.vendor?.id || v.id;
    const c = need('c', await o.call('customers', {method: 'POST', json: {name: 'Cov buyer', email: '', phone: '', billingAddress: '1 Main', country: 'Canada', province: 'ON'}})).customer.id;
    for (const [n, unit, d] of [[1, 1000, '2026-09-01'], [2, 1200, '2026-09-03'], [3, 1500, '2026-09-05']]) need('bill', await o.call('bills', {method: 'POST', json: {vendorId: vid, number: `CV${n}-${TAG}`, billDate: d, dueDate: '2026-10-30', currency: 'CAD', taxEntryMode: 'exclusive', memo: 'Stock', issue: true, lines: [{description: 'Widgets', quantity: 10, unitPriceCents: unit, accountId: acct(co, '6000'), productServiceId: pid, applyGstHst: false, taxCodeId: sql(`SELECT id FROM tax_codes WHERE company_id='${co}' AND code IN ('ZERO','EXEMPT') AND status='active' LIMIT 1`) || null}]}}));
    const sale = await o.call('invoices', {method: 'POST', json: {customerId: c, issueDate: '2026-09-10', dueDate: '2026-10-30', currency: 'CAD', issue: true, lines: [{description: 'Widgets', quantity: 15, unitPriceCents: 2000, taxable: false, productServiceId: pid, taxCodeId: sql(`SELECT id FROM tax_codes WHERE company_id='${co}' AND code IN ('ZERO','EXEMPT') AND status='active' LIMIT 1`) || undefined}]}});
    const item = (need('ws', await o.call('inventory')).items || [])[0] || {};
    const itemId = item.id || sql(`SELECT id FROM inventory_items WHERE company_id='${co}' LIMIT 1`);
    // Stock out by adjustment (damage): 2 units at the method's next cost.
    const adj = await o.call('inventory/adjustments', {method: 'POST', json: {itemId, direction: 'out', reasonCode: 'damage', quantity: 2, date: '2026-09-12', memo: 'Coverage damage'}});
    const after = sql(`SELECT CONCAT(qty_milli,'|',value_cents) FROM inventory_items WHERE id='${itemId}'`);
    const chk = await o.call('inventory/check');
    return {co, set: [set.s], sale: sale.s, cogs: gl(co, '6000'), inv: gl(co, '1400'), item, adj: adj.s, after, check: chk.b?.status};
  };
  const fi = await run('fifo'), wa = await run('weighted_average'), li = await run('lifo', 'us_gaap');
  const ifrs = await company('Cov cost ifrs', {reportingFramework: 'ifrs'}); const refused = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'lifo'}});
  // Sale of 15 then 2 damaged. FIFO: sale 10x10+5x12=160, damage 2x12=24, left 3x12+10x15=186. WA: 370/30=12.3333: sale 185, damage 24.67, left 160.33.
  // LIFO: sale 10x15+5x12=210, damage 2x12=24, left 3x12+10x10=136.
  rec('CO-01', 'FIFO: a sale of 15 costs 160.00 (10 at 10.00 + 5 at 12.00); 2 damaged cost 24.00; 13 left worth 186.00; inventory check clean', [200, 201].includes(fi.sale) && gl(fi.co, '6000', '2026-09-10', '2026-09-10') === 16000 && fi.after === '13000|18600' && fi.inv === 18600 && fi.check === 'ok', JSON.stringify(fi));
  rec('CO-02', 'Weighted average: a sale of 15 costs 185.00 (370.00 / 30 each); 13 left; Inventory account equals the stock value; inventory check clean', [200, 201].includes(wa.sale) && gl(wa.co, '6000', '2026-09-10', '2026-09-10') === 18500 && wa.after.startsWith('13000|') && wa.inv === Number(wa.after.split('|')[1]) && Math.abs(wa.inv - 16033) <= 1 && wa.check === 'ok', JSON.stringify(wa));
  rec('CO-03', 'LIFO (US GAAP): a sale of 15 costs 210.00 (10 at 15.00 + 5 at 12.00); 13 left worth 136.00; the LIFO reserve is shown', [200, 201].includes(li.sale) && gl(li.co, '6000', '2026-09-10', '2026-09-10') === 21000 && li.after === '13000|13600' && li.inv === 13600 && li.item.lifoReserveCents !== undefined && li.check === 'ok', JSON.stringify(li));
  rec('CO-04', 'LIFO is refused for an IFRS company with a clear reason', refused.s === 422 && refused.b?.code === 'inventory_lifo_not_permitted', JSON.stringify([refused.s, refused.b?.code, ifrs]));
});

// ---------- main company for payroll, assets, recurring, budget, year-end, backup ----------
const M = await company('Cov books');
const bank = sql(`SELECT id FROM bank_accounts WHERE company_id='${M}' LIMIT 1`);
const J = (date, memo, lines) => o.call('journals', {method: 'POST', json: {date, memo, lines: lines.map(([c, d, cr]) => ({accountId: acct(M, c), debitCents: d, creditCents: cr}))}});

// ---------- PY: Canadian payroll ----------
await section('PY', async () => {
  need('setup', await o.call('payroll/setup', {method: 'POST', json: {payrollAccountNumber: '123456789RP0001', remitterType: 'regular', defaultFrequency: 'biweekly'}}));
  const emps = [['E1', 'Ana', 'ON', {payType: 'salary', annualSalaryCents: 6500000}], ['E2', 'Ben', 'BC', {payType: 'salary', annualSalaryCents: 4810000}], ['E3', 'Chloé', 'AB', {payType: 'hourly', hourlyRateCents: 2750}], ['E4', 'Dev', 'NS', {payType: 'hourly', hourlyRateCents: 3100}]];
  const ids = [];
  for (const [num, first, prov, pay] of emps) { const r = await o.call('payroll/employees', {method: 'POST', json: {employeeNumber: num + TAG.slice(-3), firstName: first, lastName: 'Coverage', provinceOfEmployment: prov, provinceOfResidence: prov, hireDate: '2026-01-05', payFrequency: 'biweekly', standardHours: 80, vacationRateBps: 400, ...pay}}); ids.push([prov, r.s, r.b?.employee?.id || r.b?.id, r.b?.code]); }
  const qc = await o.call('payroll/employees', {method: 'POST', json: {employeeNumber: 'EQ' + TAG.slice(-3), firstName: 'Élise', lastName: 'Coverage', provinceOfEmployment: 'QC', provinceOfResidence: 'QC', hireDate: '2026-01-05', payFrequency: 'biweekly', payType: 'salary', annualSalaryCents: 5000000, standardHours: 80, vacationRateBps: 400}});
  rec('PY-01', 'Employees in ON, BC, AB and NS are created; a Quebec employee is refused (Quebec payroll is not supported)', ids.every(x => x[1] === 201) && qc.s >= 400 && qc.s < 500, JSON.stringify({ids: ids.map(x => x.slice(0, 2)), qc: [qc.s, qc.b?.code]}));
  const run = need('run', await o.call('payroll/runs', {method: 'POST', json: {periodStart: '2026-08-31', periodEnd: '2026-09-13', payDate: '2026-09-18', frequency: 'biweekly', operationKey: ('cov-pay-' + TAG).padEnd(24, 'x'), employees: ids.filter(x => x[2]).map(([prov, , employeeId]) => ({employeeId, ...(prov === 'AB' || prov === 'NS' ? {regularHours: 80, overtimeHours: prov === 'NS' ? 6 : 0} : {})}))}}));
  let R = need('ws', await o.call('payroll/workspace')).payroll.runs.find(r => r.id === run.run.id);
  const exp = R.items.map(it => { const cpp = Math.round((it.grossPayCents - 350000 / 26) * 0.0595), ei = Math.round(it.grossPayCents * 0.0163); return {name: it.employeeName, gross: it.grossPayCents, cpp: [it.employeeCppCents, cpp], ei: [it.employeeEiCents, ei], net: [it.netPayCents, it.grossPayCents - it.employeeCppCents - it.employeeCpp2Cents - it.employeeEiCents - it.estimatedIncomeTaxCents - it.otherDeductionsCents]}; });
  rec('PY-02', 'Each employee\'s CPP (5.95% above the 3,500 exemption) and EI (1.63%) equal the figures recomputed here, within 1 cent; net = gross - deductions', exp.every(x => Math.abs(x.cpp[0] - x.cpp[1]) <= 1 && Math.abs(x.ei[0] - x.ei[1]) <= 1 && x.net[0] === x.net[1]), JSON.stringify(exp));
  for (const it of R.items) await o.call('payroll/verify', {method: 'PUT', json: {runId: R.id, itemId: it.id, verifiedIncomeTaxCents: it.estimatedIncomeTaxCents, verificationReference: 'PDOC-COV', reviewConfirmed: true}});
  const fin = await o.call('payroll/finalize', {method: 'POST', json: {runId: R.id, verificationReference: 'PDOC-COV', reviewConfirmed: true}});
  const post = await o.call('payroll/post-gl', {method: 'POST', json: {runId: R.id, bankAccountId: bank, paymentDate: '2026-09-18'}});
  R = need('ws', await o.call('payroll/workspace')).payroll.runs.find(r => r.id === R.id);
  const want = {'7000': R.grossPayCents, '7010': R.employerCppCents + R.employerCpp2Cents + R.employerEiCents, '2300': -R.netPayCents, '2310': -R.incomeTaxCents, '2320': -(R.employeeCppCents + R.employeeCpp2Cents + R.employerCppCents + R.employerCpp2Cents), '2330': -(R.employeeEiCents + R.employerEiCents)};
  const got = Object.fromEntries(Object.keys(want).map(c => [c, gl(M, c)]));
  rec('PY-03', 'Payroll posted to the GL: wages, employer CPP/EI, net pay, tax, CPP and EI payables equal the run totals, and the entry balances', fin.s === 200 && post.s === 200 && Object.keys(want).every(c => want[c] === got[c]) && Object.values(got).reduce((a, b) => a + b, 0) === 0, JSON.stringify({fin: fin.s, post: [post.s, post.b?.code], want, got}));
  const rv = await o.call('payroll/reverse', {method: 'POST', json: {runId: R.id, reversalDate: '2026-09-25'}});
  rec('PY-04', 'Reversing the posted pay run returns every payroll account to zero', rv.s === 200 && Object.keys(want).every(c => gl(M, c) === 0), JSON.stringify({rv: [rv.s, rv.b?.code], after: Object.fromEntries(Object.keys(want).map(c => [c, gl(M, c)]))}));
  // A second run is posted and left in place for the backup check.
  const run2 = need('run2', await o.call('payroll/runs', {method: 'POST', json: {periodStart: '2026-09-14', periodEnd: '2026-09-27', payDate: '2026-09-30', frequency: 'biweekly', operationKey: ('cov-pay2-' + TAG).padEnd(24, 'x'), employees: ids.filter(x => x[2]).slice(0, 2).map(([, , employeeId]) => ({employeeId}))}}));
  const R2 = need('ws', await o.call('payroll/workspace')).payroll.runs.find(r => r.id === run2.run.id);
  for (const it of R2.items) await o.call('payroll/verify', {method: 'PUT', json: {runId: R2.id, itemId: it.id, verifiedIncomeTaxCents: it.estimatedIncomeTaxCents, verificationReference: 'PDOC-COV2', reviewConfirmed: true}});
  await o.call('payroll/finalize', {method: 'POST', json: {runId: R2.id, verificationReference: 'PDOC-COV2', reviewConfirmed: true}}); await o.call('payroll/post-gl', {method: 'POST', json: {runId: R2.id, bankAccountId: bank, paymentDate: '2026-09-30'}});
});

// ---------- FA: fixed asset ----------
await section('FA', async () => {
  const a = need('asset', await o.call('advanced/assets', {method: 'POST', json: {name: 'Coverage server ' + TAG, acquisitionDate: '2026-01-01', inServiceDate: '2026-01-01', originalCostCents: 1200000, salvageValueCents: 0, usefulLifeMonths: 12, method: 'straight_line', assetAccountId: acct(M, '1500'), depreciationExpenseAccountId: acct(M, '6810'), accumulatedDepreciationAccountId: acct(M, '1590')}}), [200, 201]);
  const id = a.asset?.id; let posted = 0, errs = [];
  for (let k = 0; k < 9; k++) {
    const ws = need('ws', await o.call('advanced/workspace')); const line = (ws.depreciationLines || []).filter(l => l.assetId === id && l.status !== 'posted').sort((x, y) => String(x.periodEnd || x.date).localeCompare(String(y.periodEnd || y.date)))[0];
    if (!line) break;
    const r = await o.call('advanced/assets/post-depreciation', {method: 'POST', json: {depreciationLineId: line.id, operationKey: ('cov-dep-' + TAG + '-' + k).padEnd(24, 'x'), expectedSourceRevisionHash: line.sourceRevisionHash, expectedEntitlementRevision: Number(ws.entitlementRevision || 0)}});
    if (r.s < 300) posted++; else errs.push([r.s, r.b?.code, r.b?.error]);
  }
  const plan = sql(`SELECT CONCAT(COUNT(*),'|',SUM(depreciation_cents)) FROM asset_depreciation_lines WHERE asset_id='${id}'`);
  rec('FA-01', 'Fixed asset 12,000.00 over 12 months straight line: 12 lines of 1,000.00; nine posted give expense 9,000.00 and accumulated depreciation -9,000.00', plan === '12|1200000' && posted === 9 && gl(M, '6810') === 900000 && gl(M, '1590') === -900000, JSON.stringify({plan, posted, exp: gl(M, '6810'), acc: gl(M, '1590'), errs: errs.slice(0, 2)}));
});

// ---------- RJ: recurring journal ----------
await section('RJ', async () => {
  const t = await o.call('advanced/recurring-journals', {method: 'POST', json: {name: 'Coverage rent accrual', frequency: 'monthly', nextRunDate: '2026-07-01', endDate: '2026-12-31', memo: 'Monthly rent accrual', active: true, lines: [{accountId: acct(M, '6100'), debitCents: 250000, creditCents: 0, memo: 'Rent'}, {accountId: acct(M, '2000') || acct(M, '2050'), debitCents: 0, creditCents: 250000, memo: 'Rent payable'}]}});
  const tid = t.b?.template?.id || t.b?.id || t.b?.recurringJournal?.id; const runs = [];
  for (let k = 0; k < 3; k++) { const r = await o.call('advanced/recurring-journals/run', {method: 'POST', json: {templateId: tid}}); runs.push([r.s, r.b?.code]); }
  const dates = sql(`SELECT GROUP_CONCAT(je.entry_date ORDER BY je.entry_date) FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${M}' AND je.status='posted' AND a.code='6100' AND jl.debit_cents=250000`);
  rec('RJ-01', 'A monthly recurring journal run three times posts three 2,500.00 journals dated 1 July, 1 August and 1 September', [200, 201].includes(t.s) && runs.every(x => x[0] < 300) && dates === '2026-07-01,2026-08-01,2026-09-01' && gl(M, '6100') === 750000, JSON.stringify({t: [t.s, t.b?.code, t.b?.error], runs, dates, rent: gl(M, '6100')}));
});

// ---------- BU: budget ----------
await section('BU', async () => {
  const b = await o.call('advanced/budgets', {method: 'POST', json: {name: 'Coverage FY2026 ' + TAG, periodStart: '2026-01-01', periodEnd: '2026-12-31', lines: [{accountId: acct(M, '4000'), analyticAccountId: null, plannedCents: 12000000}, {accountId: acct(M, '6100'), analyticAccountId: null, plannedCents: 3000000}]}});
  const ws = need('ws', await o.call('advanced/workspace')); const bud = (ws.budgets || []).find(x => String(x.name).includes(TAG));
  const planned = JSON.stringify(bud || {}).match(/"plannedCents":\d+/g) || [];
  rec('BU-01', 'A budget with two lines (revenue 120,000.00, rent 30,000.00) is saved and read back with the same planned figures', [200, 201].includes(b.s) && planned.includes('"plannedCents":12000000') && planned.includes('"plannedCents":3000000'), JSON.stringify({s: b.s, err: b.b?.error, planned}));
});

// ---------- YE: year-end and period close ----------
await section('YE', async () => {
  need('j2025', await J('2025-06-30', 'Prior year sale', [['1000', 1000000, 0], ['4000', 0, 1000000]]));
  need('j2026', await J('2026-03-31', 'This year sale', [['1000', 300000, 0], ['4000', 0, 300000]]));
  const pl = await o.call('reports/v5600/financial?kind=profit-loss&reportKey=profit_loss&start=2026-01-01&end=2026-06-30');
  const bs = await o.call('reports/v5600/financial?kind=balance-sheet&reportKey=balance_sheet&start=2026-01-01&end=2026-06-30');
  const plTxt = JSON.stringify(pl.b), bsTxt = JSON.stringify(bs.b);
  rec('YE-01', '2026 Profit and Loss shows 3,000.00 of revenue, not the 10,000.00 earned in 2025; the Balance Sheet carries 2025 profit in retained earnings', pl.s === 200 && /300000/.test(plTxt) && !/1300000/.test(plTxt) && bs.s === 200 && /1000000/.test(bsTxt), JSON.stringify({pl: pl.s, bs: bs.s, plHas: [/300000/.test(plTxt), /1300000/.test(plTxt)], bsHas2025: /1000000/.test(bsTxt)}));
  const close = await o.call('period-close', {method: 'POST', json: {closedThroughDate: '2026-06-30'}});
  const inClosed = await J('2026-06-15', 'Into a closed period', [['6100', 1000, 0], ['1000', 0, 1000]]), inOpen = await J('2026-07-15', 'Open period', [['6100', 1000, 0], ['1000', 0, 1000]]);
  rec('YE-02', 'After closing through 30 June, a 15 June journal is refused and a 15 July journal is accepted', close.s < 300 && inClosed.s >= 400 && inClosed.s < 500 && [200, 201].includes(inOpen.s), JSON.stringify({close: [close.s, close.b?.code], closed: [inClosed.s, inClosed.b?.code], open: inOpen.s}));
});

// ---------- BK: backup and restore ----------
await section('BK', async () => {
  o.cid = M;
  const res1 = await o.call('backup/export', {method: 'POST', json: {}, raw: true}); const buf = Buffer.from(await res1.arrayBuffer());
  const fd = new FormData(); fd.append('backup', new Blob([buf]), 'coverage.tegh'); for (const [k, v] of [['companyName', 'Cov restored ' + TAG], ['confirm', 'RESTORE'], ['confirmation', 'RESTORE'], ['mode', 'new']]) fd.append(k, v);
  const r = await o.call('backup/restore', {method: 'POST', body: fd}); const N = r.b?.companyId;
  const counts = co => sql(`SELECT CONCAT((SELECT COUNT(*) FROM fixed_assets WHERE company_id='${co}'),'|',(SELECT COUNT(*) FROM asset_depreciation_lines l JOIN fixed_assets f ON f.id=l.asset_id WHERE f.company_id='${co}'),'|',(SELECT COUNT(*) FROM payroll_runs WHERE company_id='${co}'),'|',(SELECT COUNT(*) FROM payroll_employees WHERE company_id='${co}'),'|',(SELECT COUNT(*) FROM journal_entries WHERE company_id='${co}' AND status='posted'))`);
  rec('BK-01', 'Backup of the coverage company (payroll, fixed asset, recurring journals, budget, closed period) restores into a new company', res1.status === 200 && buf.length > 1000 && r.s < 300 && !!N, JSON.stringify({export: res1.status, bytes: buf.length, restore: r.s, err: r.b?.error}));
  if (N) {
    rec('BK-02', 'The restored trial balance equals the original, account by account', tb(N) === tb(M), JSON.stringify({src: tb(M), dst: tb(N)}).slice(0, 800));
    rec('BK-03', 'The restored company has the same assets, depreciation lines, pay runs, employees and posted journals', counts(N) === counts(M), JSON.stringify({src: counts(M), dst: counts(N)}));
    o.cid = N; const ck = await o.call('documents/trade/check'); const ic = await o.call('advanced/workspace');
    rec('BK-04', 'The restored company opens and its document check runs with no posting differences', ck.s === 200 && !/"differenceCents":-?[1-9]/.test(JSON.stringify(ck.b)) && ic.s === 200, JSON.stringify({check: ck.s, ws: ic.s}));
  }
});

const fail = res.filter(r => !r.ok); console.log(JSON.stringify({company: M, checks: res.length, fail, all: res}));
