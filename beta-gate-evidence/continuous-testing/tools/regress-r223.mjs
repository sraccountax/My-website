// R223: reproductions of the 32 findings of the R222 read-only audit (payroll, inventory, reports, access).
// Each test sets up its own synthetic company and checks what the app does, through the API and the screens.
// Usage: ONLY=MR-33,MR-40 node regress-r223.mjs   (writes /srv/gate/ev/monkey-regress-r223.json)
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql, rec, save, S} from '../lib.mjs';
const A = 'R223-AUDIT';
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const t = async (id, title, fn) => { if (only && !only.includes(id)) return; try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', String(e.stack || e.message || e).slice(0, 500)); } };
const TAG = Date.now().toString(36);
sql('DELETE FROM login_attempts');
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const company = async (name, extra = {}) => { const r = await o.call('companies', {method: 'POST', company: false, json: {name: `${name} ${TAG}`, country: 'Canada', province: 'ON', businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', ...extra}}); if (r.s >= 300) throw Error('company ' + r.s + ' ' + JSON.stringify(r.b).slice(0, 300)); o.cid = r.b?.company?.id || r.b?.id; return o.cid; };
const P = (r, j) => o.call('world-payroll/' + r, {method: 'POST', json: j});
const need = (label, r, codes = [200, 201]) => { if (!codes.includes(r.s)) throw Error(label + ' ' + r.s + ' ' + JSON.stringify(r.b).slice(0, 400)); return r.b; };
const ws = async () => (await o.call('world-payroll/workspace')).b.payroll;
const emp = async (num, name, extra = {}) => need('emp ' + name, await P('employees', {employeeNumber: num, name, payBasis: 'salary', payFrequency: 'monthly', rateCents: 6000000, structure: [], effectiveFrom: '2026-01-01', ...extra})).employee.id;
const change = async (id, patch, effectiveFrom) => { const e = (await ws()).employees.find(x => x.id === id); return P('employees', {id, employeeNumber: e.employeeNumber, name: e.name, payBasis: e.payBasis, payFrequency: e.payFrequency, rateCents: e.rateCents, hoursPerPeriod: e.hoursPerPeriod, structure: e.structure, active: e.active, ...patch, effectiveFrom, reason: 'test', requireEffectiveDate: true}); };
const run = async (start, end, frequency = 'monthly', extra = {}) => P('runs', {periodStart: start, periodEnd: end, payDate: end, frequency, ...extra});
const post = async id => need('post', await P('runs/post', {runId: id}));
const comp = async j => need('comp ' + j.name, await P('components', {effectiveFrom: '2026-01-01', ...j})).component.id;
const regularId = async () => (await ws()).components.find(c => c.category === 'regular')?.id;

// ---------------- P0 ----------------
await t('MR-33', 'P0-01 Repeat last pay run: a new hire is included and an employee moved to monthly is left out of the next weekly run', async () => {
  await company('R223 repeat roster');
  const a = await emp('W-1', 'Ann Weekly', {payFrequency: 'weekly', rateCents: 5200000});
  const r1 = need('r1', await run('2026-01-05', '2026-01-11', 'weekly')); await post(r1.run.id);
  const b = await emp('W-2', 'Ben Newhire', {payFrequency: 'weekly', rateCents: 5200000});
  need('to monthly', await change(a, {payFrequency: 'monthly'}, '2026-01-12'));
  const r2 = await run('2026-01-12', '2026-01-18', 'weekly', {copyFrom: 'last'});
  const people = (await ws()).runs.find(r => r.id === r2.b?.run?.id)?.employees.map(e => e.employeeId) || [];
  return {ok: r2.s === 201 && people.includes(b) && !people.includes(a), info: JSON.stringify({s: r2.s, code: r2.b?.code, people: people.length, hasNew: people.includes(b), hasMoved: people.includes(a)})};
});
await t('MR-34', 'P0-02 Repeat last pay run: an earlier override and a one-off bonus are not paid again, and the new allowance amount is used', async () => {
  await company('R223 repeat amounts');
  const reg = null; const allow = await comp({kind: 'earning', category: 'allowance', name: 'Phone allowance', method: 'fixed', amountCents: 20000});
  const bonus = await comp({kind: 'earning', category: 'bonus', name: 'Bonus', method: 'fixed', amountCents: 0});
  const c = await emp('C-1', 'Cara Repeat', {structure: [{componentId: allow, method: 'fixed', amountCents: 20000}]});
  const r1 = need('feb', await run('2026-02-01', '2026-02-28')); const regular = await regularId();
  const e1 = (await ws()).runs.find(r => r.id === r1.run.id).employees[0];
  need('edit', await P('runs', {runId: r1.run.id, employees: [{employeeId: c, lines: [...e1.lines.map(l => l.componentId === regular ? {...l, amountCents: 600000, overridden: true} : l), {componentId: bonus, amountCents: 100000}]}]}));
  await post(r1.run.id);
  need('allow 300', await change(c, {structure: [{componentId: allow, method: 'fixed', amountCents: 30000}]}, '2026-03-01'));
  const r2 = need('mar', await run('2026-03-01', '2026-03-31', 'monthly', {copyFrom: 'last'}));
  const lines = Object.fromEntries((await ws()).runs.find(r => r.id === r2.run.id).employees[0].lines.map(l => [l.componentId, l.amountCents]));
  return {ok: lines[regular] === 500000 && lines[allow] === 30000 && !lines[bonus], info: JSON.stringify({regular: lines[regular], allowance: lines[allow], bonus: lines[bonus] ?? 0})};
});
await t('MR-35', 'P0-03 Posting uses the component accounts in effect on the period end (a January change of account did not move the December posting)', async () => {
  await company('R223 effective accounts');
  const [x1, x2] = sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND account_type='expense' AND active=1 ORDER BY code LIMIT 2 OFFSET 3`).split('\n');
  const h = await comp({kind: 'earning', category: 'allowance', name: 'Housing', method: 'fixed', amountCents: 10000, expenseAccountId: x1});
  await emp('H-1', 'Hari Housing', {structure: [{componentId: h, method: 'fixed', amountCents: 10000}]});
  const apr = need('apr', await run('2026-04-01', '2026-04-30'));
  need('acct change', await P('components', {id: h, kind: 'earning', category: 'allowance', name: 'Housing', method: 'fixed', amountCents: 10000, expenseAccountId: x2, effectiveFrom: '2026-05-01', reason: 'new account', requireEffectiveDate: true}));
  const pe = await post(apr.run.id);
  const on = acc => Number(sql(`SELECT COALESCE(SUM(debit_cents),0) FROM journal_lines WHERE journal_entry_id='${pe.posted.journalEntryId}' AND account_id='${acc}'`));
  return {ok: on(x1) === 10000 && on(x2) === 0, info: JSON.stringify({april_on_first_account: on(x1), april_on_new_account: on(x2)})};
});
await t('MR-36', 'P0-04 Payroll register includes every posted run of the year (65 runs; the screen summed only the 60 the workspace returned)', async () => {
  await company('R223 ytd', {booksStartDate: '2025-01-01'});
  const w = await emp('Y-1', 'Wes Weekly', {payFrequency: 'weekly', rateCents: 5200000, effectiveFrom: '2025-01-01'});
  const bi = await emp('Y-2', 'Bea Biweekly', {payFrequency: 'biweekly', rateCents: 5200000, effectiveFrom: '2025-01-01'});
  const day = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  let n = 0; for (let k = 0; k < 40; k++) { const s = day('2025-01-01', 7 * k); const r = need('w' + k, await run(s, day(s, 6), 'weekly')); await post(r.run.id); n++; }
  for (let k = 0; k < 25; k++) { const s = day('2025-01-01', 14 * k); const r = need('b' + k, await run(s, day(s, 13), 'biweekly')); await post(r.run.id); n++; }
  const reg = await o.call('world-payroll/register?from=2025-01-01&to=2025-12-31');
  const wes = reg.b?.register?.employees?.find(e => e.employeeId === w);
  return {ok: reg.s === 200 && reg.b.register.runs.length === 65 && wes?.runs === 40 && wes?.gross === 40 * 100000, info: JSON.stringify({s: reg.s, runs: reg.b?.register?.runs?.length, wes: wes && [wes.runs, wes.gross], created: n})};
});
await t('MR-37', 'P0-05 Reports: the Pay Run Register report includes posted runs of the payroll for every country (it read only the old Canadian tables)', async () => {
  await company('R223 report');
  await emp('R-1', 'Rita Report');
  const r = need('jun', await run('2026-06-01', '2026-06-30')); await post(r.run.id);
  const rep = await o.call('professional-output/v5990/payroll-runs?start=2026-01-01&end=2026-12-31&from=2026-01-01&to=2026-12-31');
  const alt = rep;
  const body = JSON.stringify(alt.b || {});
  return {ok: alt.s === 200 && /PAY-0001/.test(body), info: JSON.stringify({s: rep.s, s2: alt.s, hasRun: /PAY-0001/.test(body), snippet: body.slice(0, 200)})};
});
await t('MR-38', 'P0-06 Net pay cannot be recorded from a bank account in another currency (a CAD run was paid from a USD account with no conversion)', async () => {
  await company('R223 bank currency');
  need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1350000, rateDate: '2026-01-01'}}));
  const usd = need('usd bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'USD Operating', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1010', ledgerName: 'USD Operating'}}));
  const usdId = usd.bankAccount?.id || usd.account?.id || usd.id || sql(`SELECT id FROM bank_accounts WHERE company_id='${o.cid}' AND currency='USD' LIMIT 1`);
  await emp('B-1', 'Bo Bank');
  const r = need('jul', await run('2026-07-01', '2026-07-31')); await post(r.run.id);
  const pay = await P('runs/pay', {runId: r.run.id, bankAccountId: usdId, paymentDate: '2026-07-31'});
  return {ok: pay.s === 422 && pay.b?.code === 'world_payroll_bank_currency', info: JSON.stringify({s: pay.s, code: pay.b?.code, error: pay.b?.error})};
});
await t('MR-39', 'P0-07 India: turning inventory on does not post cost of goods sold to 6000 Salaries and Wages', async () => {
  const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', L = n => String.fromCharCode(65 + n % 26);
  const gstin = b => { let s = 0; for (let i = 0; i < 14; i++) { const p = CH.indexOf(b[i]) * (i % 2 === 0 ? 1 : 2); s += Math.floor(p / 36) + p % 36; } return b + CH[(36 - s % 36) % 36]; };
  const k = Date.now() % 9000, PAN = L(k) + L(k * 7 + 3) + L(k * 3 + 11) + 'C' + L(k * 5 + 1) + String(1000 + k % 9000).padStart(4, '0') + L(k * 13 + 2);
  const oi = new S(); await oi.login('owner@gate.test', process.env.GATE_OWNER_PW, {edition: 'IN'});
  const co = await oi.call('companies', {method: 'POST', company: false, json: {name: 'R223 India Stock ' + TAG, legalName: 'R223 India Stock ' + TAG + ' Private Limited', constitution: 'private_limited', state: 'MH', pin: '400001', city: 'Mumbai', fiscalYearEnd: '03-31', booksStartDate: '2026-04-01', pan: PAN, gstin: gstin('27' + PAN + '1Z')}});
  if (co.s >= 300) throw Error('india company ' + co.s + ' ' + JSON.stringify(co.b).slice(0, 300));
  oi.cid = co.b?.company?.id || co.b?.id;
  const on = await oi.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'weighted_average'}});
  const cogs = sql(`SELECT CONCAT(a.code,' ',a.name) FROM inventory_settings s JOIN accounts a ON a.id=s.cogs_account_id WHERE s.company_id='${oi.cid}'`);
  return {ok: on.s === 200 && /cost of (sales|goods)/i.test(cogs) && !/salar|wage/i.test(cogs), info: JSON.stringify({s: on.s, cogs})};
});
await t('MR-40', 'P0-08 With payroll suspended for a company, the payroll for every country cannot be changed or run (only its records can be read)', async () => {
  await company('R223 suspended');
  await emp('S-1', 'Sam Suspend');
  const subj = sql(`SELECT id FROM entitlement_subjects WHERE subject_type='company' AND company_id='${o.cid}' LIMIT 1`);
  const row = sql(`SELECT id FROM feature_entitlements WHERE subject_id='${subj}' AND feature_key='module.payroll' LIMIT 1`);
  if (!subj || !row) throw Error('no company entitlement row: ' + JSON.stringify({subj, row}));
  sql(`UPDATE feature_entitlements SET decision='disabled', reason='Suspended: R223 test' WHERE id='${row}'`);
  try {
    const add = await P('employees', {employeeNumber: 'S-2', name: 'Sue Blocked', payBasis: 'salary', payFrequency: 'monthly', rateCents: 100000, structure: [], effectiveFrom: '2026-01-01'});
    const mk = await run('2026-08-01', '2026-08-31');
    const read = await o.call('world-payroll/workspace');
    return {ok: add.s === 403 && mk.s === 403 && add.b?.code === 'feature_not_entitled' && read.s === 200, info: JSON.stringify({add: [add.s, add.b?.code], run: [mk.s, mk.b?.code], read: read.s})};
  } finally { sql(`UPDATE feature_entitlements SET decision='enabled', reason='R223 test restored' WHERE id='${row}'`); }
});
await t('MR-41', 'P0-09 A pay run whose payment is matched in Bank Reconciliation cannot be reversed until it is unmatched', async () => {
  await company('R223 reconciled');
  await emp('M-1', 'Mia Matched');
  const bank = need('bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'Payroll Chequing', currency: 'CAD', accountType: 'bank', type: 'bank', ledgerCode: '1011', ledgerName: 'Payroll Chequing'}}));
  const bankId = bank.bankAccount?.id || bank.account?.id || bank.id || sql(`SELECT id FROM bank_accounts WHERE company_id='${o.cid}' AND name='Payroll Chequing' LIMIT 1`);
  const r = need('aug', await run('2026-08-01', '2026-08-31')); await post(r.run.id);
  const paid = need('pay', await P('runs/pay', {runId: r.run.id, bankAccountId: bankId, paymentDate: '2026-08-31'}));
  const g = 'bmg_r223_' + TAG;
  const net = Number(sql(`SELECT net_cents FROM world_pay_runs WHERE id='${r.run.id}'`));
  sql(`INSERT INTO bank_match_groups (id, company_id, bank_account_id, status, bank_amount_cents, book_amount_cents, matched_by, matched_at) SELECT '${g}','${o.cid}','${bankId}','matched',${-net},${-net},id,NOW() FROM users WHERE email='owner@gate.test'`);
  sql(`INSERT INTO bank_match_book_items (match_group_id, journal_entry_id, amount_cents) VALUES ('${g}','${paid.paid.paymentJournalEntryId}',${-net})`);
  const rev = await P('runs/reverse', {runId: r.run.id, reversalDate: '2026-09-01', reason: 'Wrong period'});
  return {ok: rev.s === 409 && rev.b?.code === 'bank_reconciliation_unmatch_required', info: JSON.stringify({s: rev.s, code: rev.b?.code})};
});

// ---------------- P1 ----------------
await t('MR-42', 'P1-01 Pay run numbers: after a draft is deleted the next run gets a new number (it reused PAY-0002 and failed)', async () => {
  await company('R223 numbers');
  await emp('N-1', 'Nia Number');
  const a = need('jan', await run('2026-01-01', '2026-01-31')); need('feb', await run('2026-02-01', '2026-02-28'));
  need('del', await P('runs/delete', {runId: a.run.id}));
  const c = await run('2026-03-01', '2026-03-31');
  const num = (await ws()).runs.find(r => r.id === c.b?.run?.id)?.number;
  return {ok: c.s === 201 && num === 'PAY-0003', info: JSON.stringify({s: c.s, code: c.b?.code, num})};
});
await t('MR-43', 'P1-02 Regular pay cannot be made inactive while employees are paid from a salary or rate', async () => {
  await company('R223 regular');
  await emp('G-1', 'Gus Regular'); const w = await ws(); const reg = w.components.find(c => c.category === 'regular');
  const r = await P('components', {id: reg.id, kind: 'earning', category: 'regular', name: reg.name, active: false, effectiveFrom: '2026-02-01', reason: 'off', requireEffectiveDate: true});
  return {ok: r.s === 409 && r.b?.code === 'world_payroll_regular_in_use', info: JSON.stringify({s: r.s, code: r.b?.code})};
});
await t('MR-44', 'P1-03 A component in employees\' pay cannot silently change between a percentage and a fixed amount', async () => {
  await company('R223 method');
  const reg = (await emp('K-1', 'Kai Pension'), await regularId());
  const pen = await comp({kind: 'deduction', category: 'benefit', name: 'Pension', method: 'percent', percent: 10, base: reg});
  const e = (await ws()).employees[0]; need('add pension', await change(e.id, {structure: [{componentId: pen, method: 'percent', percent: 10}]}, '2026-02-01'));
  const r = await P('components', {id: pen, kind: 'deduction', category: 'benefit', name: 'Pension', method: 'fixed', amountCents: 50000, effectiveFrom: '2026-03-01', reason: 'flat', requireEffectiveDate: true});
  return {ok: r.s === 409 && r.b?.code === 'world_payroll_method_in_use', info: JSON.stringify({s: r.s, code: r.b?.code})};
});
await t('MR-45', 'P1-04 Repeat last pay run never copies a later run backwards (only a run that ended before the new period)', async () => {
  await company('R223 backwards');
  await emp('F-1', 'Flo Future', {payFrequency: 'semimonthly'});
  const sep = need('sep', await run('2026-09-01', '2026-09-15', 'semimonthly')); await post(sep.run.id);
  const jul = await run('2026-07-01', '2026-07-15', 'semimonthly', {copyFrom: 'last'});
  return {ok: jul.s === 409 && jul.b?.code === 'world_payroll_no_previous_run', info: JSON.stringify({s: jul.s, code: jul.b?.code})};
});
await t('MR-46', 'P1-05 An employee moved from weekly to monthly cannot be paid twice for the same days', async () => {
  await company('R223 overlap');
  const e = await emp('O-1', 'Ola Overlap', {payFrequency: 'weekly', rateCents: 5200000});
  const w = need('wk', await run('2026-06-01', '2026-06-07', 'weekly')); await post(w.run.id);
  need('to monthly', await change(e, {payFrequency: 'monthly'}, '2026-06-01'));
  const m = await run('2026-06-01', '2026-06-30', 'monthly');
  return {ok: m.s === 409 && m.b?.code === 'world_payroll_employee_overlap', info: JSON.stringify({s: m.s, code: m.b?.code, error: m.b?.error})};
});
await t('MR-47', 'P1-06 A posted run keeps its component names and taxable earnings when the component is later renamed or made non-taxable', async () => {
  await company('R223 snapshot');
  const al = await comp({kind: 'earning', category: 'allowance', name: 'Meal allowance', taxable: true, method: 'fixed', amountCents: 25000});
  await emp('P-1', 'Pat Snapshot', {structure: [{componentId: al, method: 'fixed', amountCents: 25000}]});
  const r = need('feb', await run('2026-02-01', '2026-02-28')); await post(r.run.id);
  const before = (await ws()).runs.find(x => x.id === r.run.id).employees[0].totals.taxable;
  need('rename', await P('components', {id: al, kind: 'earning', category: 'allowance', name: 'Meal card', taxable: false, method: 'fixed', amountCents: 25000, effectiveFrom: '2026-01-01', reason: 'reclassified', requireEffectiveDate: true}));
  const after = (await ws()).runs.find(x => x.id === r.run.id).employees[0];
  const reg = await o.call('world-payroll/register?from=2026-01-01&to=2026-12-31');
  const line = after.lines.find(l => l.componentId === al);
  return {ok: after.totals.taxable === before && line?.name === 'Meal allowance' && reg.b?.register?.totals?.taxable === before, info: JSON.stringify({before, after: after.totals.taxable, name: line?.name, register: reg.b?.register?.totals?.taxable})};
});
await t('MR-49', 'P1-08 A change to an existing employee always needs its effective date (the API skipped the check without requireEffectiveDate)', async () => {
  await company('R223 effective');
  const e = await emp('E-1', 'Eve Effective');
  const w = (await ws()).employees.find(x => x.id === e);
  const r = await P('employees', {id: e, employeeNumber: w.employeeNumber, name: w.name, payBasis: 'salary', payFrequency: 'monthly', rateCents: 7000000, structure: []});
  return {ok: r.s === 422 && r.b?.code === 'world_payroll_effective_required', info: JSON.stringify({s: r.s, code: r.b?.code})};
});
await t('MR-50', 'P1-09 Several changes with the same effective date apply in the order they were saved', async () => {
  await company('R223 same day');
  const e = await emp('D-1', 'Dee Sameday');
  for (const rate of [6100000, 6200000, 6300000, 6400000, 6500000]) need('r' + rate, await change(e, {rateCents: rate}, '2026-07-01'));
  const r = need('jul', await run('2026-07-01', '2026-07-31'));
  const line = (await ws()).runs.find(x => x.id === r.run.id).employees[0].lines.find(l => l.method === 'rate');
  const seq = sql(`SELECT GROUP_CONCAT(seq ORDER BY seq) FROM world_pay_history WHERE company_id='${o.cid}' AND entity='employee'`);
  return {ok: line?.amountCents === Math.round(6500000 / 12) && /^1,2,3,4,5,6$/.test(seq), info: JSON.stringify({amount: line?.amountCents, seq})};
});
await t('MR-52', 'P1-11 Inventory settings that are refused do not change the company\'s reporting framework', async () => {
  await company('R223 framework', {accountingBasis: 'cash'});
  const before = sql(`SELECT reporting_framework FROM companies WHERE id='${o.cid}'`);
  const r = await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'lifo', reportingFramework: 'us_gaap'}});
  const after = sql(`SELECT reporting_framework FROM companies WHERE id='${o.cid}'`);
  return {ok: r.s === 422 && after === before, info: JSON.stringify({s: r.s, code: r.b?.code, before, after})};
});
await t('MR-54', 'P1-13 Employees of the earlier Canadian payroll are listed and can be brought into Payroll Set-up (they were silently left out)', async () => {
  await company('R223 earlier');
  sql(`INSERT INTO payroll_employees (id,company_id,employee_number,first_name,last_name,province_of_employment,province_of_residence,hire_date,pay_frequency,pay_type,annual_salary_cents,hourly_rate_cents,standard_hours_milli,vacation_rate_bps,vacation_paid_each_pay,federal_td1_cents,provincial_td1_cents,additional_tax_cents,cpp_exempt,ei_exempt,active,created_by) SELECT 'pe_r223_${TAG}','${o.cid}','EMP-0007','Lee','Legacy','ON','ON','2026-03-01','biweekly','salary',5200000,0,0,400,0,0,0,0,0,0,1,id FROM users WHERE email='owner@gate.test'`);
  const before = (await ws()).earlierEmployees;
  const r = await P('employees/bring-earlier', {});
  const w = await ws(); const lee = w.employees.find(e => e.employeeNumber === 'EMP-0007');
  return {ok: before === 1 && r.s === 201 && lee?.payFrequency === 'biweekly' && lee?.rateCents === 5200000 && lee?.effectiveFrom === '2026-03-01' && w.earlierEmployees === 0, info: JSON.stringify({before, s: r.s, lee: lee && [lee.name, lee.payFrequency, lee.rateCents, lee.effectiveFrom], after: w.earlierEmployees})};
});
await t('MR-55', 'P1-14 Recording net pay clears the liability the run was posted to, even if the default net pay account changes afterwards', async () => {
  await company('R223 clearing');
  await emp('L-1', 'Lou Liability');
  const bank = need('bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'Wages Chequing', currency: 'CAD', accountType: 'bank', type: 'bank', ledgerCode: '1012', ledgerName: 'Wages Chequing'}}));
  const bankId = bank.bankAccount?.id || bank.account?.id || bank.id || sql(`SELECT id FROM bank_accounts WHERE company_id='${o.cid}' AND name='Wages Chequing' LIMIT 1`);
  const r = need('may', await run('2026-05-01', '2026-05-31')); const pe = await post(r.run.id);
  const posted = sql(`SELECT jl.account_id FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id WHERE jl.journal_entry_id='${pe.posted.journalEntryId}' AND a.account_type='liability' AND jl.credit_cents=${pe.posted.net} LIMIT 1`);
  sql(`UPDATE accounts SET code='2305' WHERE id='${posted}'`);
  sql(`INSERT INTO accounts (id, company_id, code, name, description, account_type, normal_balance, is_control) VALUES ('acc_r223_${TAG}','${o.cid}','2300','Net Pay Payable (new)','R223 test','liability','credit',0)`);
  const paid = await P('runs/pay', {runId: r.run.id, bankAccountId: bankId, paymentDate: '2026-05-31'});
  const debit = paid.s === 200 ? sql(`SELECT account_id FROM journal_lines WHERE journal_entry_id='${paid.b.paid.paymentJournalEntryId}' AND debit_cents>0 LIMIT 1`) : '';
  return {ok: paid.s === 200 && debit === posted, info: JSON.stringify({s: paid.s, code: paid.b?.code, clearedPosted: debit === posted})};
});
await t('MR-56', 'P1-15 A pay run cannot list the same employee twice (two rows were written and paid)', async () => {
  await company('R223 duplicate');
  const e = await emp('U-1', 'Uma Unique');
  const r = await run('2026-04-01', '2026-04-30', 'monthly', {employeeIds: [e, e]});
  return {ok: r.s === 422 && r.b?.code === 'world_payroll_employee_duplicate', info: JSON.stringify({s: r.s, code: r.b?.code})};
});

// ---------------- screens (P1-07, P1-10, P1-12, P2) ----------------
const uiCo = await company('R223 screens');
const allow = await comp({kind: 'earning', category: 'allowance', name: 'Travel allowance', method: 'fixed', amountCents: 15000});
const hourly = await emp('Q-1', 'Quinn Hourly', {payBasis: 'hourly', rateCents: 3000, hoursPerPeriod: 160, structure: [{componentId: allow, method: 'fixed', amountCents: 15000}]});
const uiRun = need('ui run', await run('2026-09-01', '2026-09-30'));
const emptyCo = await company('R223 empty payroll');
o.cid = uiCo; // the API calls below are for the screens company
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const page = async cid => {
  const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true, acceptDownloads: true}); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message.slice(0, 200)));
  await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
  await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
  await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
  await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(1500);
  return p;
};
const menu = async (p, mod, item) => { await p.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [mod, item]); await p.waitForTimeout(2500); };
const ui = await page(uiCo);
await t('MR-48', 'P1-07 Add employee: "Pay starts on" is empty and must be chosen (it defaulted to the start of the books)', async () => {
  await menu(ui, 'Payroll', 'Payroll Set-up'); await ui.locator('[data-wp-add-employee]').click(); await ui.waitForTimeout(600);
  const v = await ui.locator('[data-wp-employee-form] input[name=effectiveFrom]').inputValue();
  await ui.locator('[data-wp-employee-form] input[name=name]').fill('Nora Nodate'); await ui.locator('[data-wp-employee-form] input[name=rate]').fill('50000');
  await ui.locator('[data-wp-employee-form] button[type=submit]').click(); await ui.waitForTimeout(1500);
  const saved = Number(sql(`SELECT COUNT(*) FROM world_pay_employees WHERE company_id='${uiCo}' AND name='Nora Nodate'`));
  await ui.locator('[data-wp-cancel]').click().catch(() => {}); ui.once('dialog', d => d.accept().catch(() => {}));
  return {ok: v === '' && saved === 0, info: JSON.stringify({value: v, savedWithoutDate: saved})};
});
await t('MR-53', 'P1-12 Payroll pages have their own routes: Back from Salary Structures returns to Payroll Set-up', async () => {
  await menu(ui, 'Payroll', 'Payroll Set-up'); const h1 = await ui.locator('.srp-page:not([hidden]) h1').first().innerText();
  await menu(ui, 'Payroll', 'Salary Structures'); const h2 = await ui.locator('.srp-page:not([hidden]) h1').first().innerText(); const hash2 = await ui.evaluate(() => decodeURIComponent(location.hash));
  await ui.goBack(); await ui.waitForTimeout(3000);
  const h3 = await ui.locator('.srp-page:not([hidden]) h1').first().innerText(); const hash3 = await ui.evaluate(() => decodeURIComponent(location.hash));
  return {ok: /set-up/i.test(h1) && /salary/i.test(h2) && /payroll set-up/i.test(h3) && /world-payroll-components/.test(hash2) && /world-payroll-people/.test(hash3), info: JSON.stringify({h1, h2, h3, hash2: hash2.slice(0, 60), hash3: hash3.slice(0, 60)})};
});
await t('MR-58', 'P2-02 Draft grid: after typing over a calculated amount the ↺ reset shows at once, and reset puts the calculated amount back without saving', async () => {
  await menu(ui, 'Payroll', 'Pay Runs'); await ui.locator(`[data-wp-open="${uiRun.run.id}"]`).click(); await ui.waitForTimeout(1200);
  const reg = await regularId(); const key = `${hourly}|${reg}`;
  const inp = ui.locator(`[data-wpr-amount="${key}"]`); const calc = await inp.inputValue();
  await inp.fill('9999.00'); await ui.waitForTimeout(300);
  const btn = ui.locator(`[data-wpr-reset="${key}"]`); const shown = (await btn.count()) && await btn.isVisible();
  const edits0 = Number(sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${uiCo}' AND action='payroll.run.edited'`));
  if (shown) await btn.click(); await ui.waitForTimeout(600);
  const after = await inp.inputValue(); const edits1 = Number(sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${uiCo}' AND action='payroll.run.edited'`));
  return {ok: !!shown && after === calc && edits1 === edits0, info: JSON.stringify({calc, shown: !!shown, after, savedByReset: edits1 - edits0})};
});
await t('MR-59', 'P2-03 Draft grid: hours that are not a number are refused on screen and nothing is saved', async () => {
  const h = ui.locator(`[data-wpr-hours="${hourly}"]`); await h.fill('ten'); await ui.waitForTimeout(300);
  const edits0 = Number(sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${uiCo}' AND action='payroll.run.edited'`));
  await ui.locator('[data-wp-save-run]').click(); await ui.waitForTimeout(1500);
  const edits1 = Number(sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${uiCo}' AND action='payroll.run.edited'`));
  const toast = await ui.evaluate(() => [...document.querySelectorAll('.srp-toast')].map(x => x.innerText).join(' | '));
  const totals = await ui.locator('[data-wp-run-totals]').innerText();
  return {ok: edits1 === edits0 && /hours must be a number/i.test(toast + totals) && !/NaN/.test(totals), info: JSON.stringify({saved: edits1 - edits0, toast: toast.slice(0, 160), totals: totals.slice(0, 120)})};
});
await t('MR-60', 'P2-04 Payroll Registers: a period, an employee filter, Export CSV and Print (only the current year, no export)', async () => {
  await menu(ui, 'Payroll', 'Payroll Registers'); await ui.waitForTimeout(1500);
  const has = await ui.evaluate(() => ({from: !!document.querySelector('[data-wp-register-form] [name=from]'), to: !!document.querySelector('[data-wp-register-form] [name=to]'), emp: !!document.querySelector('[data-wp-register-form] [name=employeeId]'), csv: !!document.querySelector('[data-wp-register-csv]'), print: !!document.querySelector('[data-wp-register-print]')}));
  return {ok: Object.values(has).every(Boolean), info: JSON.stringify(has)};
});
await t('MR-64', 'P2-08 Add pay component shows the date it takes effect from', async () => {
  await menu(ui, 'Payroll', 'Salary Structures'); await ui.locator('[data-wp-comp-add]').click(); await ui.waitForTimeout(500);
  const n = await ui.locator('[data-wp-component-form] input[name=effectiveFrom]').count();
  return {ok: n === 1, info: JSON.stringify({dateFields: n})};
});
await t('MR-63', 'P2-07 Day Book: the source link of a payroll journal opens that pay run (it opened the old Canadian payroll history)', async () => {
  const pe = await post(uiRun.run.id);
  await ui.evaluate(([t, id]) => window.TeghPortal?.openSourceRecord ? TeghPortal.openSourceRecord(t, id) : null, ['world_pay_run', uiRun.run.id]);
  const exported = await ui.evaluate(() => typeof window.TeghPortal?.openSourceRecord === 'function');
  await ui.waitForTimeout(2500);
  const h = await ui.evaluate(() => [document.querySelector('.srp-page:not([hidden]) h1')?.innerText || '', document.querySelector('[data-wp-run-status]')?.innerText || '']);
  return {ok: exported && /pay runs/i.test(h[0]) && /PAY-0001/.test(h[1]), info: JSON.stringify({exported, h, journal: pe.posted.journalEntryId})};
});
await t('MR-61', 'P2-05 Stocked Items: Edit opens a form for unit, reorder level and tracking (it was a browser prompt for the reorder level only)', async () => {
  need('inv on', await o.call('inventory/settings', {method: 'POST', json: {enabled: true, method: 'fifo'}}));
  const pr = need('product', await o.call('portal/products', {method: 'POST', json: {kind: 'product', code: 'R223-P', name: 'Widget R223', description: '', unitPriceCents: 1000, incomeAccountId: null, taxable: false}}));
  need('track', await o.call('inventory/items', {method: 'POST', json: {productServiceId: pr.item.id, unit: 'each', reorderLevel: 5, tracked: true}}));
  let prompted = false; ui.on('dialog', d => { prompted = true; d.dismiss().catch(() => {}); });
  await menu(ui, 'Inventory', 'Stocked Items'); await ui.waitForTimeout(1500);
  await ui.locator('[data-inv-edit]').first().click(); await ui.waitForTimeout(600);
  const f = await ui.evaluate(() => { const x = document.querySelector('[data-inv-edit-form]'); return x ? ['unit', 'reorderLevel', 'tracked'].filter(n => x.elements[n]).length : 0; });
  return {ok: !prompted && f === 3, info: JSON.stringify({prompted, fields: f})};
});
await t('MR-51', 'P1-10 Add a product: a bad reorder level is refused before anything is saved (the product was created and the screen said Not saved)', async () => {
  await menu(ui, 'Inventory', 'Stocked Items'); await ui.waitForTimeout(1200);
  const nf = ui.locator('[data-inv-new]'); await nf.locator('[name=kind]').selectOption('product');
  await nf.locator('[name=name]').fill('Bad Reorder R223'); await nf.locator('[name=unitPrice]').fill('5');
  await nf.locator('[name=reorderLevel]').evaluate(el => { el.type = 'text'; el.value = '-4'; });
  await nf.locator('button[type=submit],button').first().click(); await ui.waitForTimeout(2000);
  const made = Number(sql(`SELECT COUNT(*) FROM products_services WHERE company_id='${uiCo}' AND name='Bad Reorder R223'`));
  return {ok: made === 0, info: JSON.stringify({productsCreated: made})};
});
await t('MR-62', 'P2-06 Product Activity no longer says Tegh does not track stock (the Inventory module does)', async () => {
  await ui.evaluate(() => TeghPortal.invokeMenuAction('Inventory', 'Product Activity')); await ui.waitForTimeout(3000);
  const txt = await ui.evaluate(() => document.querySelector('.srp-page:not([hidden])')?.innerText || '');
  return {ok: !/does not track stock quantities/i.test(txt) && /Inventory module/i.test(txt), info: JSON.stringify({stale: /does not track stock quantities/i.test(txt)})};
});
const ue = await page(emptyCo);
await t('MR-57', 'P2-01 Add the first employee: the preview shows regular pay from the salary before any component exists (it showed 0.00)', async () => {
  await menu(ue, 'Payroll', 'Payroll Set-up'); await ue.locator('[data-wp-add-employee]').click(); await ue.waitForTimeout(500);
  const f = ue.locator('[data-wp-employee-form]'); await f.locator('[name=name]').fill('First Person'); await f.locator('[name=rate]').fill('60000'); await f.locator('[name=payFrequency]').selectOption('monthly'); await ue.waitForTimeout(400);
  const t2 = await f.locator('[data-wp-emp-totals]').innerText();
  return {ok: /Regular pay\s*(?:CA)?\$?\s*(?:CAD\s*)?5,000\.00/.test(t2), info: JSON.stringify({totals: t2.slice(0, 160)})};
});
const jsErrors = [...ui.errs, ...ue.errs];
await t('MR-R223-JS', 'No JavaScript errors on the R223 payroll and inventory screens', async () => ({ok: !jsErrors.length, info: JSON.stringify(jsErrors.slice(0, 5))}));
await b.close();
save('monkey-regress-r223.json');
