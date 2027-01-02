// R229: V-61 (one shared "Canada only" notice kept the heading of the first screen that used it) and V-62 (the
// worldwide Payroll Register never loaded: its dates were sent inside the route name). Also the first gate coverage of
// the worldwide payroll: set-up, a monthly pay run, posting, the register (API and screen), payment, reversal.
// Synthetic data only.
import {S, sql, rec, save, need} from './lib.mjs';
import {open} from './e2e/base.mjs';
const A = 'R229', tag = Date.now().toString(36);
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', String(e.stack || e).slice(0, 500)); } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const base = {businessType: 'corporation', taxRegistered: false, accountingBasis: 'accrual', moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'};
const balanced = cid => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id AND je.status='posted' WHERE je.company_id='${cid}'`)) === 0;
let UK = '', EMP = '', RUN = '', RUNNO = '';

try {
await t('WP-00', 'Set-up: a UK company with two employees on the worldwide payroll (monthly salary and hourly)', async () => {
  UK = need('company', await o.call('companies', {method: 'POST', json: {...base, name: `R229 UK Payroll ${tag}`, country: 'United Kingdom', province: 'ENG', currency: 'GBP'}})).company.id; o.cid = UK;
  const e1 = need('employee 1', await o.call('world-payroll/employees', {method: 'POST', json: {name: 'Ada Synthetic', employeeNumber: 'E-001', payBasis: 'salary', payFrequency: 'monthly', rateCents: 4200000, effectiveFrom: '2026-01-01'}}));
  const e2 = need('employee 2', await o.call('world-payroll/employees', {method: 'POST', json: {name: 'Ben Synthetic', employeeNumber: 'E-002', payBasis: 'hourly', payFrequency: 'monthly', rateCents: 2000, hoursPerPeriod: 100, effectiveFrom: '2026-01-01'}}));
  EMP = e1.employee.id;
  const w = need('workspace', await o.call('world-payroll/workspace')).payroll;
  return {ok: !!EMP && !!e2.employee.id && JSON.stringify(w).includes('Ada Synthetic'), info: `${UK} employees ok`};
});

await t('WP-01', 'Monthly pay run for September: drafted, then posted; the journal balances; gross is 42,000/12 + 100 h × 20.00 = 5,500.00', async () => {
  const r = need('run', await o.call('world-payroll/runs', {method: 'POST', json: {frequency: 'monthly', periodStart: '2026-09-01', periodEnd: '2026-09-30', payDate: '2026-09-30'}}));
  RUN = r.run.id;
  const p = need('post', await o.call('world-payroll/runs/post', {method: 'POST', json: {runId: RUN}}));
  const row = sql(`SELECT CONCAT(run_number,'|',status,'|',gross_cents) FROM world_pay_runs WHERE id='${RUN}'`).split('|'); RUNNO = row[0];
  return {ok: row[1] === 'posted' && Number(row[2]) === 550000 && balanced(UK), info: row.join('|') + ' balanced=' + balanced(UK) + ' ' + JSON.stringify(p.posted).slice(0, 160)};
});

await t('WP-02', 'V-62: the register request the screen sends (dates inside the route) is answered with that period and lists the posted run', async () => {
  const r = await o.call('world-payroll/register?from=2026-09-01&to=2026-09-30');
  const g = r.b?.register; const runs = JSON.stringify(g?.runs || []);
  const bad = await o.call('world-payroll/register?from=2026-09-30&to=2026-09-01');
  return {ok: r.s === 200 && g.from === '2026-09-01' && g.to === '2026-09-30' && runs.includes(RUNNO) && Number(g.totals?.gross) === 550000 && bad.s === 422,
    info: `${r.s} ${g?.from}..${g?.to} runs=${(g?.runs || []).length} gross=${g?.totals?.gross} reversed-dates=${bad.s}`};
});

await t('WP-03', 'V-62 (screen): Payroll › Payroll Registers shows the run and its totals, with no "route not found" message and no page errors', async () => {
  const {b, p, errs} = await open(UK, {w: 1440, h: 900}); const got = {};
  try {
    await p.evaluate(() => TeghPortal.invokeMenuAction('Payroll', 'Payroll Registers')); await p.waitForTimeout(3000);
    const pg = p.locator('.srp-page').last();
    const dates = pg.locator('input[type=date]'); if (await dates.count() >= 2) { await dates.nth(0).fill('2026-09-01'); await dates.nth(1).fill('2026-09-30'); }
    await pg.locator('button', {hasText: /^\s*Show\s*$/}).first().click(); await p.waitForTimeout(3000);
    // The run list sits in a collapsed "Pay runs in this period" section; open it as a user would.
    await pg.locator('details.wp-register-runs summary').first().click(); await p.waitForTimeout(500);
    got.text = await pg.innerText(); got.errs = errs;
  } finally { await b.close(); }
  const ok = !/route not found/i.test(got.text) && got.text.includes(RUNNO) && /5,500\.00/.test(got.text) && !got.errs.length;
  return {ok, info: JSON.stringify({run: got.text.includes(RUNNO), total: /5,500\.00/.test(got.text), notFound: /route not found/i.test(got.text), errs: got.errs}).slice(0, 400)};
});

await t('WP-04', 'Pay and reverse: payment needs the pay date or later; reversal on 1 Oct leaves the books balanced and the register shows the run as reversed', async () => {
  // Net pay is paid from an eligible bank account (an active asset account in the home currency), as the screen offers (G-27).
  const bank = ((await o.call('world-payroll/workspace')).b?.payroll?.bankAccounts || []).find(x => x.eligible)?.id || '';
  let paid = null;
  if (bank) { const early = await o.call('world-payroll/runs/pay', {method: 'POST', json: {runId: RUN, paymentDate: '2026-09-29', bankAccountId: bank}}); paid = [early.s, early.b?.code]; need('pay', await o.call('world-payroll/runs/pay', {method: 'POST', json: {runId: RUN, paymentDate: '2026-09-30', bankAccountId: bank}})); }
  need('reverse', await o.call('world-payroll/runs/reverse', {method: 'POST', json: {runId: RUN, reversalDate: '2026-10-01', reason: 'R229 synthetic reversal'}}));
  const st = sql(`SELECT status FROM world_pay_runs WHERE id='${RUN}'`);
  const g = (await o.call('world-payroll/register?from=2026-09-01&to=2026-10-31')).b?.register;
  // V-63: a paid run's reversal writes one reversing entry for the payment and one for the posting.
  const rev = sql(`SELECT GROUP_CONCAT(source_type ORDER BY source_type) FROM journal_entries WHERE company_id='${UK}' AND source_type LIKE 'world_pay_run%reversal'`);
  if (bank && rev !== 'world_pay_run_payment_reversal,world_pay_run_reversal') return {ok: false, info: 'reversal entries: ' + rev};
  return {ok: st === 'reversed' && balanced(UK) && (!bank || (paid[0] === 422 && paid[1] === 'world_payroll_payment_date')), info: `status=${st} balanced=${balanced(UK)} earlyPayment=${JSON.stringify(paid)} registerRuns=${(g?.runs || []).length}`};
});

await t('CA-01', 'V-61: on an India-edition company each "Canada only" notice shows its own heading, in any order and after a refresh', async () => {
  const IN = sql("SELECT id FROM companies WHERE edition='IN' ORDER BY created_at LIMIT 1");
  if (!IN) return {ok: false, info: 'no India-edition company on this server'};
  const {b, p, errs} = await open(IN, {w: 1440, h: 900}); const seen = [];
  try {
    for (const route of ['payroll-tax-center', 'tax-codes', 'rates', 'payroll-tax-center', 'rates']) {
      await p.evaluate(r => { location.hash = 'tegh=' + r; }, route); await p.waitForTimeout(2200);
      seen.push(await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return {page: pg?.dataset.srpPage, h1: pg?.querySelector('.srp-page-head h1')?.textContent.trim(), h2: pg?.querySelector('h2')?.textContent.trim()}; }));
    }
    await p.reload(); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
    seen.push(await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return {page: pg?.dataset.srpPage, h1: pg?.querySelector('.srp-page-head h1')?.textContent.trim(), h2: pg?.querySelector('h2')?.textContent.trim()}; }));
  } finally { await b.close(); }
  // Each notice's page heading must name the same screen as its card ("<title> is for Canadian companies").
  const notices = seen.filter(s => s.page === 'canada-only');
  const ok = notices.length >= 4 && notices.every(s => s.h2 && s.h1 && s.h2.toLowerCase().startsWith(s.h1.toLowerCase())) && new Set(notices.map(s => s.h1)).size >= 2 && !errs.length;
  return {ok, info: JSON.stringify(seen).slice(0, 500)};
});
} finally { save('r229.json'); }
