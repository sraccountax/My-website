// Coverage: one payroll for every country (R220). For Canada, the UK, the UAE, Germany and India: pay components
// (earnings, deductions, employer contributions), five employees with pay structures, an August run from the
// structures with one change, posting and payment, a September run that repeats the last run, and its reversal.
// Every GL figure is recomputed here. Also: refusals (deductions above gross, posting twice, editing a posted run),
// company isolation, a read-only user, a closed period, and backup -> restore of the payroll records.
// Usage: node payroll.mjs <tag> [indiaCompanyId]  -> JSON {checks, fail, all}
import {S, sql, need} from '../lib.mjs';
const [TAG = Date.now().toString(36), INDIA = ''] = process.argv.slice(2);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const gl = (co, id) => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${co}' AND je.status='posted' AND jl.account_id='${id}'`));
const tbAll = co => sql(`SELECT GROUP_CONCAT(CONCAT(a.code,'=',x.s) ORDER BY a.code) FROM (SELECT jl.account_id, SUM(jl.debit_cents-jl.credit_cents) s FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${co}' AND je.status='posted' GROUP BY jl.account_id HAVING s<>0) x JOIN accounts a ON a.id=x.account_id`);
const P = (r, j) => o.call('world-payroll/' + r, {method: 'POST', json: j});
const SETS = [
  {key: 'CA', country: 'Canada', province: 'ON', currency: 'CAD'},
  {key: 'UK', country: 'United Kingdom', province: '', currency: 'GBP'},
  {key: 'AE', country: 'United Arab Emirates', province: '', currency: 'AED'},
  {key: 'DE', country: 'Germany', province: '', currency: 'EUR'},
];
// Components: [kind, name]. Amounts per employee are whole cents; expected figures are summed here.
const COMPONENTS = [['earning', 'Basic salary'], ['earning', 'Housing allowance'], ['earning', 'Overtime'], ['deduction', 'Income tax'], ['deduction', 'Employee pension'], ['employer', 'Employer pension'], ['employer', 'Employer social insurance']];
const STRUCT = [[500000, 100000, 0, 90000, 25000, 30000, 41000], [420000, 80000, 0, 70000, 21000, 25200, 34440], [365000, 0, 0, 50000, 18250, 21900, 29930], [610000, 150000, 0, 125000, 30500, 36600, 50020], [280000, 40000, 0, 30000, 14000, 16800, 22960]];
async function country(set, existingCompany) {
  let C = existingCompany;
  if (!C) { const co = need('co ' + set.key, await o.call('companies', {method: 'POST', company: false, json: {name: `Payroll ${set.key} ${TAG}`, country: set.country, province: set.province, businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: set.currency, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})); C = co.company?.id || co.id; }
  o.cid = C; const K = set.key;
  let ws = need('ws ' + K, await o.call('world-payroll/workspace')).payroll;
  const d = ws.defaults;
  rec(`WP-${K}-01`, `${K}: payroll opens for a ${set.country} company with default accounts for wages, employer costs, net pay and payables`, d.earningExpense && d.employerExpense && d.netPay && d.deductionPayable && d.employerPayable, JSON.stringify(d));
  const comp = {};
  for (const [kind, name] of COMPONENTS) { const r = await P('components', {kind, name: existingCompany ? `${name} ${TAG}` : name}); comp[name] = r.b?.component?.id; if (r.s !== 201) rec(`WP-${K}-X`, `${K}: component ${name}`, false, JSON.stringify([r.s, r.b])); }
  ws = (await o.call('world-payroll/workspace')).b.payroll; const C2 = Object.fromEntries(ws.components.map(c => [c.name, c]));
  const emps = [];
  for (let i = 0; i < 5; i++) { const structure = COMPONENTS.map(([, n], j) => ({componentId: comp[n], amountCents: STRUCT[i][j]})).filter(l => l.amountCents > 0);
    const r = await P('employees', {employeeNumber: `${K}${i + 1}-${TAG.slice(-3)}`, name: `${['Ana', 'Ben', 'Chloé', 'Dev', 'Émile'][i]} ${K}`, structure}); emps.push(r.b?.employee?.id); }
  rec(`WP-${K}-02`, `${K}: seven pay components (3 earnings, 2 deductions, 2 employer contributions) and five employees with pay structures are saved`, Object.values(comp).every(Boolean) && emps.every(Boolean), JSON.stringify({comp: Object.keys(comp).length, emps: emps.filter(Boolean).length}));
  // Refusal: deductions above gross.
  const bad = await P('employees', {employeeNumber: `${K}X-${TAG.slice(-3)}`, name: 'Too many deductions', structure: [{componentId: comp['Basic salary'], amountCents: 10000}, {componentId: comp['Income tax'], amountCents: 20000}]});
  rec(`WP-${K}-03`, `${K}: a pay structure whose deductions are more than gross pay is refused with a clear reason`, bad.s === 422 && bad.b?.code === 'world_payroll_net_negative', JSON.stringify([bad.s, bad.b?.code, bad.b?.error]));
  // August run from the structures; employee 3 gets 150.00 overtime.
  const r1 = need('run1', await P('runs', {periodStart: '2026-08-01', periodEnd: '2026-08-31', payDate: '2026-08-31', frequency: 'monthly', copyFrom: 'structure'}), [201]);
  let run = (await o.call('world-payroll/workspace')).b.payroll.runs.find(r => r.id === r1.run.id);
  const e3 = run.employees.find(e => e.employeeId === emps[2]);
  const edit = await P('runs', {runId: run.id, employees: [{employeeId: emps[2], lines: [...e3.lines, {componentId: comp.Overtime, amountCents: 15000}]}]});
  const S = STRUCT.map(r => [...r]); S[2][2] = 15000;
  const sum = j => S.reduce((a, r) => a + r[j], 0);
  const exp = {gross: sum(0) + sum(1) + sum(2), ded: sum(3) + sum(4), er: sum(5) + sum(6)}; exp.net = exp.gross - exp.ded;
  const acc0 = {wages: gl(C, d.earningExpense), erExp: gl(C, d.employerExpense), net: gl(C, d.netPay), ded: gl(C, d.deductionPayable), erPay: gl(C, d.employerPayable)};
  const post = await P('runs/post', {runId: run.id});
  run = (await o.call('world-payroll/workspace')).b.payroll.runs.find(r => r.id === run.id);
  const g = {wages: gl(C, d.earningExpense) - acc0.wages, erExp: gl(C, d.employerExpense) - acc0.erExp, net: gl(C, d.netPay) - acc0.net, ded: gl(C, d.deductionPayable) - acc0.ded, erPay: gl(C, d.employerPayable) - acc0.erPay};
  const same = (x, y) => d[x] === d[y]; // a chart may use one account for two roles (India: salaries for both wages and employer cost)
  const want = {wages: exp.gross + (same('earningExpense', 'employerExpense') ? exp.er : 0), erExp: exp.er + (same('earningExpense', 'employerExpense') ? exp.gross : 0), net: -exp.net, ded: -exp.ded - (same('deductionPayable', 'employerPayable') ? exp.er : 0), erPay: -exp.er - (same('deductionPayable', 'employerPayable') ? exp.ded : 0)};
  rec(`WP-${K}-04`, `${K}: the August run (5 employees, one with 150.00 overtime) posts one balanced journal: wages = gross, employer cost = contributions, net pay, deductions and contributions payable all equal the figures summed here`,
    edit.s === 200 && post.s === 200 && run.status === 'posted' && run.grossCents === exp.gross && run.netCents === exp.net && run.employerCents === exp.er && Object.keys(want).every(k => g[k] === want[k]),
    JSON.stringify({edit: edit.s, post: [post.s, post.b?.code, post.b?.error], exp, run: [run.grossCents, run.deductionsCents, run.netCents, run.employerCents], g, want}));
  const twice = await P('runs/post', {runId: run.id}), editPosted = await P('runs', {runId: run.id, employees: [{employeeId: emps[0], lines: []}]});
  rec(`WP-${K}-05`, `${K}: a posted run cannot be posted again or changed`, twice.s === 409 && editPosted.s === 409, JSON.stringify([twice.s, twice.b?.code, editPosted.s, editPosted.b?.code]));
  const bank = ws.bankAccounts?.[0]?.id || sql(`SELECT id FROM bank_accounts WHERE company_id='${C}' LIMIT 1`); const bankLedger = sql(`SELECT ledger_account_id FROM bank_accounts WHERE id='${bank}'`); const bank0 = gl(C, bankLedger);
  const net0 = gl(C, d.netPay);
  const pay = await P('runs/pay', {runId: run.id, bankAccountId: bank, paymentDate: '2026-08-31'});
  rec(`WP-${K}-06`, `${K}: paying the run clears net pay owed and takes the net pay from the bank`, pay.s === 200 && gl(C, d.netPay) - net0 === exp.net && gl(C, bankLedger) - bank0 === -exp.net, JSON.stringify({pay: [pay.s, pay.b?.code], netCleared: gl(C, d.netPay) - net0, bank: gl(C, bankLedger) - bank0}));
  // September repeats August (including the overtime), then is reversed.
  const before = tbAll(C);
  const r2 = need('run2', await P('runs', {periodStart: '2026-09-01', periodEnd: '2026-09-30', payDate: '2026-09-30', frequency: 'monthly', copyFrom: 'last', carryOneOffs: true}), [201]); // R223: one-off amounts (the overtime) are repeated only when asked
  let run2 = (await o.call('world-payroll/workspace')).b.payroll.runs.find(r => r.id === r2.run.id);
  const p2 = await P('runs/post', {runId: run2.id});
  const rv = await P('runs/reverse', {runId: run2.id, reversalDate: '2026-09-30', reason: 'Coverage reversal'});
  run2 = (await o.call('world-payroll/workspace')).b.payroll.runs.find(r => r.id === run2.id);
  rec(`WP-${K}-07`, `${K}: "repeat the last pay run" with its one-off amounts copies August (same totals, overtime included); posting and reversing it leaves the books exactly as before`, run2.grossCents === exp.gross && run2.netCents === exp.net && p2.s === 200 && rv.s === 200 && run2.status === 'reversed' && tbAll(C) === before, JSON.stringify({run2: [run2.grossCents, run2.netCents, run2.status], p2: p2.s, rv: [rv.s, rv.b?.code], same: tbAll(C) === before}));
  return {C, comp, emps, run, d};
}
const out = {};
for (const set of SETS) { try { out[set.key] = await country(set); } catch (e) { rec(`WP-${set.key}-X`, `${set.key}: ran to the end`, false, String(e.stack || e).slice(0, 500)); } }
if (INDIA) { try { out.IN = await country({key: 'IN', country: 'India', currency: 'INR'}, INDIA); } catch (e) { rec('WP-IN-X', 'IN: ran to the end', false, String(e.stack || e).slice(0, 500)); } }
// Isolation, roles, closed period, backup.
try {
  const A = out.UK, B = out.DE; o.cid = B.C;
  const cross = await P('runs/post', {runId: A.run.id}), crossRev = await P('runs/reverse', {runId: A.run.id, reversalDate: '2026-09-30'});
  const wsB = (await o.call('world-payroll/workspace')).b.payroll;
  rec('WP-ISO', 'Another company\'s pay run cannot be posted or reversed, and its employees are not listed', cross.s === 404 && crossRev.s === 404 && !JSON.stringify(wsB).includes(A.emps[0]), JSON.stringify([cross.s, crossRev.s]));
  sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${A.C}',id,'viewer','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='viewer',status='active'`);
  const v = new S(); await v.login('editor@gate.test', process.env.GATE_MEMBER_PW); v.cid = A.C;
  const vr = await v.call('world-payroll/workspace'), vw = await v.call('world-payroll/runs', {method: 'POST', json: {periodStart: '2026-09-01', periodEnd: '2026-09-30', payDate: '2026-09-30', frequency: 'monthly'}});
  rec('WP-ROLE', 'A read-only user cannot create a pay run (and the change is refused by the server)', vw.s === 403, JSON.stringify({read: vr.s, write: [vw.s, vw.b?.code]}));
  o.cid = A.C; await o.call('period-close', {method: 'POST', json: {closedThroughDate: '2026-08-31'}});
  const late = need('late', await P('runs', {periodStart: '2026-07-01', periodEnd: '2026-07-31', payDate: '2026-07-31', frequency: 'monthly', copyFrom: 'structure'}), [201]);
  const lp = await P('runs/post', {runId: late.run.id});
  rec('WP-LOCK', 'A pay run dated in a closed period is refused when posted', lp.s === 409 && /period/.test(lp.b?.code || ''), JSON.stringify([lp.s, lp.b?.code, lp.b?.error]));
  await P('runs/delete', {runId: late.run.id});
  const ex = await o.call('backup/export', {method: 'POST', json: {}, raw: true}); const buf = Buffer.from(await ex.arrayBuffer());
  const fd = new FormData(); fd.append('backup', new Blob([buf]), 'payroll.tegh'); for (const [k, val] of [['companyName', 'Payroll restored ' + TAG], ['confirm', 'RESTORE'], ['confirmation', 'RESTORE'], ['mode', 'new']]) fd.append(k, val);
  const r = await o.call('backup/restore', {method: 'POST', body: fd}); const N = r.b?.companyId;
  const cnt = co => sql(`SELECT CONCAT((SELECT COUNT(*) FROM world_pay_components WHERE company_id='${co}'),'|',(SELECT COUNT(*) FROM world_pay_employees WHERE company_id='${co}'),'|',(SELECT COUNT(*) FROM world_pay_runs WHERE company_id='${co}'))`);
  let restoredRun = null; if (N) { o.cid = N; restoredRun = (await o.call('world-payroll/workspace')).b?.payroll; }
  const ids = JSON.stringify(restoredRun?.employees || []);
  rec('WP-BK', 'Backup and restore into a new company keep the pay components, employees, pay structures and pay runs, with the same books', r.s < 300 && N && cnt(N) === cnt(A.C) && tbAll(N) === tbAll(A.C) && restoredRun?.runs?.[0]?.employees?.length === 5 && !ids.includes(A.emps[0]), JSON.stringify({restore: r.s, src: cnt(A.C), dst: N && cnt(N), sameTb: N && tbAll(N) === tbAll(A.C)}));
} catch (e) { rec('WP-X', 'Isolation, role, lock and backup checks ran to the end', false, String(e.stack || e).slice(0, 500)); }
const fail = res.filter(r => !r.ok); console.log(JSON.stringify({checks: res.length, fail, all: res}));
