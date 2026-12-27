// R222 premium journey: payroll and inventory used the way an accountant uses them, through the screens.
// A fresh company; pay components with categories, a non-taxable reimbursement and percentages; a salaried and an
// hourly employee added one after another; a raise with an effective date; a monthly run refused for 1-15 Dec;
// a December run with an override that a percentage follows; posting and the GL check; no tab strips; inventory
// add product. Each step keeps a screenshot. Usage: node payroll-journey.mjs <tag> <outdir>  -> JSON {checks, fail, all}
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, need} from '../lib.mjs';
import fs from 'node:fs';
const [TAG = Date.now().toString(36), OUT = '/srv/gate/journeys/out'] = process.argv.slice(2);
fs.mkdirSync(OUT, {recursive: true});
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: `Journey Payroll ${TAG}`, country: 'Canada', province: 'ON', businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const C = co.company?.id || co.id; o.cid = C;
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p = await (await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true})).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const shot = async n => p.screenshot({path: `${OUT}/${n}.png`, fullPage: true}).catch(() => {});
// Navigate the way a person does: the sidebar parent, then the submenu item.
const open = async (module, item) => {
  await p.evaluate(m => { const a = [...document.querySelectorAll('.sidebar a,.sidebar button')].find(x => x.textContent.trim().startsWith(m) && !x.closest('.sidebar-submenu,[role=menu] [role=menu]')); a && a.click(); }, module); await p.waitForTimeout(700);
  const ok = await p.evaluate(i => { const a = [...document.querySelectorAll('.sidebar a,.sidebar button')].filter(x => x.textContent.trim() === i); if (!a.length) return false; a[a.length - 1].click(); return true; }, item);
  if (!ok) await p.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [module, item]);
  await p.waitForTimeout(2200);
};
const tabStrip = () => p.evaluate(() => { const pg = document.querySelector('.srp-page:not([hidden])') || document; return [...pg.querySelectorAll('[role=tablist]')].filter(t => t.offsetParent).map(t => t.textContent.trim().slice(0, 80)); });
const heading = () => p.evaluate(() => document.querySelector('.srp-page:not([hidden]) .srp-page-head h1, .srp-page-head h1')?.textContent.trim());
const toastText = () => p.evaluate(() => [...document.querySelectorAll('.srp-toast,.tegh-toast,[role=status].toast,[class*=toast]')].map(t => t.textContent.trim()).filter(Boolean).slice(-3).join(' | '));

// ---- Salary Structures: components ----
await open('Payroll', 'Salary Structures'); await shot('01-salary-structures-empty');
rec('JP-01', 'Payroll › Salary Structures opens its own page (heading "Salary Structures") with no tab strip repeating the menu', (await heading()) === 'Salary Structures' && !(await tabStrip()).length, JSON.stringify({h: await heading(), tabs: await tabStrip()}));
const addComp = async (spec) => {
  await p.click('[data-wp-comp-add]'); const f = p.locator('[data-wp-component-form]');
  await f.locator('select[name=kind]').selectOption(spec.kind); await p.waitForTimeout(150);
  await f.locator('select[name=category]').selectOption(spec.category); await p.waitForTimeout(150);
  await f.locator('input[name=name]').fill(spec.name);
  if (spec.method) await f.locator('select[name=method]').selectOption(spec.method);
  if (spec.amount) await f.locator('input[name=amount]').fill(spec.amount);
  if (spec.percent) { await f.locator('input[name=percent]').fill(spec.percent); await f.locator('select[name=base]').selectOption({label: spec.base}); }
  await f.locator('button[type=submit]').click(); await p.waitForTimeout(1600);
};
await addComp({kind: 'earning', category: 'regular', name: 'Regular pay'});
await addComp({kind: 'earning', category: 'allowance', name: 'Housing allowance', method: 'percent', percent: '10', base: 'Regular pay'});
await addComp({kind: 'earning', category: 'reimbursement', name: 'Travel reimbursement', method: 'fixed', amount: '150'});
await addComp({kind: 'deduction', category: 'tax', name: 'Income tax', method: 'percent', percent: '15', base: 'Taxable earnings'});
await addComp({kind: 'employer', category: 'benefit', name: 'Employer pension', method: 'percent', percent: '5', base: 'Regular pay'});
await shot('02-salary-structures');
const compTable = await p.evaluate(() => [...document.querySelectorAll('[data-wp-components] tbody tr')].map(r => [...r.cells].slice(0, 5).map(c => c.textContent.trim())));
const row = n => compTable.find(r => r[0] === n) || [];
rec('JP-02', 'Components show type, category, taxable and calculation: regular pay from the pay rate, housing 10% of regular pay, travel reimbursement not taxable, income tax 15% of taxable earnings', compTable.length === 5 && /From each employee/.test(row('Regular pay')[4]) && row('Housing allowance')[2] === 'Allowance' && /10% of Regular pay/.test(row('Housing allowance')[4]) && row('Travel reimbursement')[3] === 'Not taxable' && row('Travel reimbursement')[2] === 'Expense reimbursement' && /15% of taxable earnings/.test(row('Income tax')[4]), JSON.stringify(compTable));

// ---- Payroll Set-up: employees ----
await open('Payroll', 'Payroll Set-up'); await shot('03-setup-empty');
rec('JP-03', 'Payroll › Payroll Set-up opens the employee list (heading "Payroll Set-up", columns paid by, rate and pay frequency) with no tab strip', (await heading()) === 'Payroll Set-up' && !(await tabStrip()).length && await p.evaluate(() => /Paid by.*Rate.*Pay frequency/i.test(document.querySelector('[data-wp-employees] thead')?.textContent || '')), JSON.stringify({h: await heading(), tabs: await tabStrip()}));
const addEmp = async (e) => {
  await p.click('[data-wp-add-employee]'); await p.waitForTimeout(500); const f = p.locator('[data-wp-employee-form]');
  const blank = await f.evaluate(x => ({title: x.querySelector('h3').textContent, name: x.name.value, rate: x.rate.value, submit: x.querySelector('button[type=submit]').textContent, buttons: [...x.querySelectorAll('.srp-actions button')].map(b => b.textContent.trim())}));
  await f.locator('input[name=name]').fill(e.name); await f.locator('select[name=payBasis]').selectOption(e.basis); await f.locator('select[name=payFrequency]').selectOption(e.freq); await f.locator('input[name=rate]').fill(e.rate);
  if (e.hours) await f.locator('input[name=hours]').fill(e.hours);
  await f.locator('input[name=effectiveFrom]').fill(e.from || '2026-01-01'); // R223: the hire date is chosen, not defaulted
  await p.waitForTimeout(300); const live = await f.locator('[data-wp-emp-totals]').innerText();
  await f.locator('button[type=submit]').click(); await p.waitForTimeout(1800);
  const after = await p.evaluate(() => ({form: !!document.querySelector('[data-wp-employee-form]'), rows: document.querySelectorAll('[data-wp-employees] tbody tr[data-wp-employee]').length}));
  return {blank, live, after};
};
const e1 = await addEmp({name: 'Asha Rao', basis: 'salary', freq: 'monthly', rate: '72000'});
await shot('04-setup-after-first');
const e2 = await addEmp({name: 'Ben Ortiz', basis: 'hourly', freq: 'monthly', rate: '25', hours: '160'});
const e3 = await addEmp({name: 'Cara Wu', basis: 'salary', freq: 'biweekly', rate: '52000'});
await shot('05-setup-three');
rec('JP-04', 'After adding an employee, the form closes; Add employee then opens a blank "New employee" form (not the last employee with Save / New / Cancel)', /^new employee$/i.test(e1.blank.title) && !e2.blank.name && !e2.blank.rate && /^new employee$/i.test(e2.blank.title) && /Add employee/i.test(e2.blank.submit) && !e1.after.form && e1.after.rows === 1 && e3.after.rows === 3 && !e2.blank.buttons.some(x => /New employee/i.test(x)), JSON.stringify({e1: e1.blank, e2: e2.blank, after: [e1.after, e2.after, e3.after]}));
rec('JP-05', 'The form shows regular pay and totals for one period before saving: 72,000 a year monthly = 6,000.00; housing 600.00; travel 150.00; tax 15% of 6,600.00 = 990.00', /Regular pay \$6,000\.00/.test(e1.live) && /Gross \$6,750\.00/.test(e1.live) && /Deductions \$990\.00/.test(e1.live) && /Net pay \$5,760\.00/.test(e1.live), e1.live);
const empRows = await p.evaluate(() => [...document.querySelectorAll('[data-wp-employees] tbody tr')].map(r => [...r.cells].slice(0, 7).map(c => c.textContent.trim())));
rec('JP-06', 'The employee list shows each employee\'s pay basis, rate and frequency: Ben hourly $25.00 / hour monthly (160 h = 4,000.00 regular pay); Cara salary every two weeks', empRows.some(r => r[1].startsWith('Ben Ortiz') && r[2] === 'Hourly rate' && /\$25\.00 \/ hour/.test(r[3]) && r[4] === 'Monthly') && empRows.some(r => r[1].startsWith('Cara Wu') && r[4] === 'Every two weeks'), JSON.stringify(empRows));

// A raise from 1 December, recorded with a reason; the earlier version is kept.
await p.locator('[data-wp-employees] tbody tr', {hasText: 'Asha Rao'}).locator('[data-wp-edit]').click(); await p.waitForTimeout(600);
const ef = p.locator('[data-wp-employee-form]');
const editView = await ef.evaluate(x => ({title: x.querySelector('h3').textContent, name: x.name.value, eff: !!x.effectiveFrom, label: x.effectiveFrom?.closest('label')?.textContent.trim()}));
await ef.locator('input[name=rate]').fill('78000'); await ef.locator('input[name=effectiveFrom]').fill('2026-12-01'); await ef.locator('input[name=reason]').fill('Annual raise'); await ef.locator('button[type=submit]').click(); await p.waitForTimeout(1800);
const ws1 = need('ws1', await o.call('world-payroll/workspace')).payroll; const asha = ws1.employees.find(e => e.name === 'Asha Rao');
const audit = sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${C}' AND action='payroll.employee.changed'`);
rec('JP-07', 'Editing pay asks when the change takes effect; the raise from 1 Dec 2026 is saved with the earlier version kept in the change history and in the audit trail', /^edit asha rao$/i.test(editView.title) && /takes effect/i.test(editView.label) && (asha.rateCents === 7800000 || asha.upcoming?.effectiveFrom === '2026-12-01') && asha.history.length === 2 && asha.history[0].effectiveFrom === '2026-12-01' && asha.history[1].data.rateCents === 7200000 && Number(audit) >= 1, JSON.stringify({editView, rate: asha.rateCents, upcoming: asha.upcoming, today: ws1.today, history: asha.history.map(h => [h.effectiveFrom, h.data.rateCents, h.reason]), audit}));
const back = need('back', await o.call('world-payroll/employees', {method: 'POST', json: {id: asha.id, employeeNumber: asha.employeeNumber, name: 'Asha Rao', payBasis: 'salary', payFrequency: 'monthly', rateCents: 7800000, structure: asha.structure, effectiveFrom: '2026-11-01', requireEffectiveDate: true}}), [422]);
rec('JP-08', 'A change cannot take effect before the latest recorded change (1 Nov is refused after a change from 1 Dec)', back && /on or after/.test(JSON.stringify(back)), JSON.stringify(back));

// ---- Pay Runs ----
await open('Payroll', 'Pay Runs'); await shot('06-runs-new');
rec('JP-09', 'Payroll › Pay Runs opens its own page with no tab strip', (await heading()) === 'Pay Runs' && !(await tabStrip()).length, JSON.stringify({h: await heading(), tabs: await tabStrip()}));
const rf = p.locator('[data-wp-run-form]');
await rf.locator('select[name=frequency]').selectOption('monthly'); await rf.locator('input[name=periodStart]').fill('2026-12-01'); await rf.locator('input[name=periodStart]').dispatchEvent('change');
await rf.locator('input[name=periodEnd]').fill('2026-12-15'); await rf.locator('input[name=periodEnd]').dispatchEvent('change'); await rf.locator('input[name=payDate]').fill('2026-12-15');
const before = Number(sql(`SELECT COUNT(*) FROM world_pay_runs WHERE company_id='${C}'`));
await rf.locator('button[type=submit]').click(); await p.waitForTimeout(1500); await shot('07-runs-monthly-1-15');
const problem = await p.locator('[data-wp-period-problem]').innerText().catch(() => '');
const afterN = Number(sql(`SELECT COUNT(*) FROM world_pay_runs WHERE company_id='${C}'`));
const api1 = await o.call('world-payroll/runs', {method: 'POST', json: {periodStart: '2026-12-01', periodEnd: '2026-12-15', payDate: '2026-12-15', frequency: 'monthly'}});
rec('JP-10', 'A monthly pay run for 1-15 Dec is refused on the screen (with the reason) and by the server; no run is created', /monthly pay period is .*one full month/i.test(problem) && afterN === before && api1.s === 422 && api1.b?.code === 'world_payroll_period_frequency', JSON.stringify({problem, before, afterN, api: [api1.s, api1.b?.code, api1.b?.error]}));
const biw = await o.call('world-payroll/runs', {method: 'POST', json: {periodStart: '2026-12-01', periodEnd: '2026-12-15', payDate: '2026-12-15', frequency: 'biweekly'}});
const semi = await o.call('world-payroll/runs', {method: 'POST', json: {periodStart: '2026-12-01', periodEnd: '2026-12-15', payDate: '2026-12-15', frequency: 'semimonthly'}});
rec('JP-11', 'Other frequencies are checked too: 1-15 Dec is not two weeks (refused); twice a month 1-15 Dec has no employee paid twice a month (refused with that reason)', biw.s === 422 && biw.b?.code === 'world_payroll_period_frequency' && semi.s === 422 && semi.b?.code === 'world_payroll_run_empty', JSON.stringify([[biw.s, biw.b?.error], [semi.s, semi.b?.error]]));
await rf.locator('input[name=periodStart]').fill('2026-12-01'); await rf.locator('input[name=periodStart]').dispatchEvent('change'); await p.waitForTimeout(300);
const autoEnd = await rf.locator('input[name=periodEnd]').inputValue();
await rf.locator('button[type=submit]').click(); await p.waitForTimeout(2200); await shot('08-run-draft');
rec('JP-12', 'Choosing Monthly and 1 Dec fills the period end as 31 Dec; the run then includes only the two monthly employees', autoEnd === '2026-12-31' && await p.locator('[data-wp-run-grid] tbody tr').count() === 2, JSON.stringify({autoEnd, rows: await p.locator('[data-wp-run-grid] tbody tr').count()}));
const run0 = (need('ws2', await o.call('world-payroll/workspace')).payroll).runs[0];
const ashaRun = run0.employees.find(e => e.name === 'Asha Rao'), benRun = run0.employees.find(e => e.name === 'Ben Ortiz');
const amt = (e, name) => e.lines.find(l => ws1.components.find(c => c.id === l.componentId)?.name === name)?.amountCents;
rec('JP-13', 'The December run uses the raise effective 1 Dec (78,000 / 12 = 6,500.00) and the hourly pay (160 h × 25.00 = 4,000.00); housing, tax and pension follow', amt(ashaRun, 'Regular pay') === 650000 && amt(ashaRun, 'Housing allowance') === 65000 && amt(ashaRun, 'Income tax') === Math.round((650000 + 65000) * 0.15) && amt(benRun, 'Regular pay') === 400000 && amt(ashaRun, 'Employer pension') === 32500, JSON.stringify(run0.employees.map(e => [e.name, e.lines.map(l => [ws1.components.find(c => c.id === l.componentId)?.name, l.amountCents])])));
// Override: Ben worked 172 hours, and Asha's housing allowance is 700.00 this month.
await p.locator('[data-wpr-hours]').first().fill('172');
const housingId = ws1.components.find(c => c.name === 'Housing allowance').id;
await p.locator(`[data-wpr-amount="${ashaRun.employeeId}|${housingId}"]`).fill('700.00'); await p.waitForTimeout(400); await shot('09-run-overrides');
await p.click('[data-wp-save-run]'); await p.waitForTimeout(2200);
const run1 = (need('ws3', await o.call('world-payroll/workspace')).payroll).runs[0];
const a1 = run1.employees.find(e => e.name === 'Asha Rao'), b1 = run1.employees.find(e => e.name === 'Ben Ortiz');
rec('JP-14', 'In the draft, hours and amounts can be overridden: Ben 172 h = 4,300.00; Asha housing 700.00 kept as an override and her income tax follows (15% of 7,200.00 = 1,080.00)', amt(b1, 'Regular pay') === 430000 && amt(a1, 'Housing allowance') === 70000 && a1.lines.find(l => l.componentId === housingId)?.overridden === true && amt(a1, 'Income tax') === 108000, JSON.stringify([[b1.hours, amt(b1, 'Regular pay')], [amt(a1, 'Housing allowance'), amt(a1, 'Income tax')]]));
const overriddenMarked = await p.locator('[data-wp-run-grid] td.is-overridden').count();
rec('JP-15', 'An overridden amount is marked on the grid and has a button to go back to the calculated amount', overriddenMarked >= 1 && await p.locator('[data-wpr-reset]').count() >= 1, JSON.stringify({overriddenMarked}));
await p.click('[data-wp-post]'); await p.waitForTimeout(2500); await shot('10-run-posted');
const posted = (need('ws4', await o.call('world-payroll/workspace')).payroll).runs[0];
const je = sql(`SELECT CONCAT(SUM(jl.debit_cents),'|',SUM(jl.credit_cents)) FROM journal_lines jl WHERE jl.journal_entry_id='${posted.journalEntryId}'`);
const [dr, cr] = String(je).split('|').map(Number);
rec('JP-16', 'Posting makes one balanced journal: debits = gross + employer contributions; the run is posted and payslips are shown', posted.status === 'posted' && dr === cr && dr === posted.grossCents + posted.employerCents && await p.locator('[data-wp-payslip]').count() === 2, JSON.stringify({status: posted.status, dr, cr, gross: posted.grossCents, employer: posted.employerCents}));
const dup = await o.call('world-payroll/runs', {method: 'POST', json: {periodStart: '2026-12-01', periodEnd: '2026-12-31', payDate: '2026-12-31', frequency: 'monthly'}});
rec('JP-17', 'A second monthly run for December is refused while the first is live (no double payroll)', dup.s === 409 && dup.b?.code === 'world_payroll_period_overlap', JSON.stringify([dup.s, dup.b?.error]));

// ---- Inventory ----
await open('Inventory', 'Stocked Items'); await shot('11-inventory-items');
const invTabs = await tabStrip(), invHead = await heading();
const nf = p.locator('[data-inv-new]');
const hasNew = await nf.count();
if (hasNew) { await nf.locator('select[name=kind]').selectOption('product'); await nf.locator('input[name=name]').fill('Bracket ' + TAG); await nf.locator('input[name=unitPrice]').fill('12.50'); await nf.locator('button:not(.secondary)').first().click(); await p.waitForTimeout(2000); }
const made = sql(`SELECT COUNT(*) FROM products_services WHERE company_id='${C}' AND name='Bracket ${TAG}'`);
await shot('12-inventory-added');
rec('JP-18', 'Inventory › Stocked Items has no tab strip repeating the menu and lets you add a product or service on the spot', !invTabs.length && invHead === 'Stocked Items' && hasNew === 1 && Number(made) === 1, JSON.stringify({invTabs, invHead, hasNew, made}));
await open('Inventory', 'Inventory Settings'); await shot('13-inventory-settings');
const box = await p.evaluate(() => { const i = document.querySelector('[data-inv-settings] input[name=enabled]'); if (!i) return null; const r = i.getBoundingClientRect(), l = i.closest('label').querySelector('span').getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), sameRow: Math.abs((r.y + r.height / 2) - (l.y + l.height / 2)) < 8}; });
rec('JP-19', 'Inventory Settings checkboxes are normal size and sit beside their words', box && box.w <= 22 && box.h <= 22 && box.sameRow, JSON.stringify(box));
rec('JP-20', 'No browser errors during the journey', !errs.length, JSON.stringify(errs));
await b.close();
console.log(JSON.stringify({checks: res.length, fail: res.filter(r => !r.ok).map(r => r.id), all: res, company: C}));
