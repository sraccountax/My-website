// Coverage: the payroll screens used like a person, in a new company of the given country. Sidebar Payroll shows the
// same four items for every country; add components, an employee with a pay structure, create a run from the
// structures, post it, and check the GL and the payslip; no browser errors. Usage: node payroll-ui.mjs <country> <currency> <province> <W> <H>
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, need} from '../lib.mjs';
const [COUNTRY = 'United Kingdom', CUR = 'GBP', PROV = '', W = '1440', H = '900'] = process.argv.slice(2);
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36);
const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: `Payroll UI ${COUNTRY} ${tag}`, country: COUNTRY, province: PROV, businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: CUR, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const C = co.company?.id || co.id;
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p = await (await b.newContext({viewport: {width: +W, height: +H}, ignoreHTTPSErrors: true})).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200))); p.on('dialog', d => d.accept().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000}); await p.waitForTimeout(2500);
{ const uid = sql(`SELECT id FROM users WHERE email='owner@gate.test'`); await p.evaluate(([k]) => localStorage.setItem(k, 'accountant'), [`tegh-experience-mode-v2:${uid}:${C}`]); await p.reload(); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await p.waitForTimeout(2000); }
const PHONE = +W < 1000; if (PHONE) { await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(800); } // phone: open the screen from the desktop sidebar, then use it at phone width
const par = p.locator('aside.sidebar nav .srp-nav-parent[data-srp-label="Payroll"]');
if (await par.getAttribute('aria-expanded').catch(() => null) !== 'true') await par.click({timeout: 5000}).catch(() => {}); await p.waitForTimeout(500);
const items = await p.evaluate(() => { const el = document.querySelector('aside.sidebar nav .srp-nav-parent[data-srp-label="Payroll"]'); return el?.nextElementSibling ? [...el.nextElementSibling.querySelectorAll('button')].filter(x => !x.hidden).map(x => x.textContent.trim().replace(/\s+/g, ' ')) : []; });
rec('PU-01', `${COUNTRY}: the Payroll menu shows the same items as every country (set-up, employees and pay, pay runs, register) and no country-specific screens`, items.length >= 3 && items.length <= 5 && !items.some(x => /CRA|Remittance|Quick Calc|Verification|Tax Center/i.test(x)), items.join(' | '));
const open = async label => { await par.locator('xpath=following-sibling::*[1]').locator('button').filter({hasText: new RegExp(label, 'i')}).first().click({timeout: 5000}); await p.waitForTimeout(1500); };
// Components (R222: Salary Structures is its own page; each component has a category).
await open('Salary Structures');
if (PHONE) { await p.setViewportSize({width: +W, height: +H}); await p.waitForTimeout(1200); }
const addComp = async (kind, category, name) => { await p.click('[data-wp-comp-add]'); await p.waitForTimeout(300); const f = p.locator('[data-wp-component-form]'); await f.locator('select[name=kind]').selectOption(kind); await p.waitForTimeout(150); await f.locator('select[name=category]').selectOption(category); await f.locator('input[name=name]').fill(name); await f.locator('button[type=submit]').click(); await p.waitForTimeout(1500); };
for (const [k, c, n] of [['earning', 'regular', 'Basic salary'], ['earning', 'allowance', 'Allowance'], ['deduction', 'tax', 'Income tax'], ['employer', 'benefit', 'Employer pension']]) await addComp(k, c, n);
const compRows = await p.locator('[data-wp-components] tbody tr').count();
rec('PU-02', `${COUNTRY}: four pay components are added from the form and listed under Earnings, Deductions and Employer contributions`, compRows >= 4 && Number(sql(`SELECT COUNT(*) FROM world_pay_components WHERE company_id='${C}'`)) === 4, `rows ${compRows}`);
// Employee (R222: Payroll Set-up lists employees; regular pay comes from a yearly salary of 36,000.00 paid monthly).
if (PHONE) { await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(800); } await open('Payroll Set-up'); if (PHONE) { await p.setViewportSize({width: +W, height: +H}); await p.waitForTimeout(1200); }
await p.click('[data-wp-add-employee]'); await p.waitForTimeout(500);
const ef = p.locator('[data-wp-employee-form]'); await ef.locator('input[name=employeeNumber]').fill('E-001'); await ef.locator('input[name=name]').fill('Priya Example');
await ef.locator('select[name=payBasis]').selectOption('salary'); await ef.locator('select[name=payFrequency]').selectOption('monthly'); await ef.locator('input[name=rate]').fill('36000'); await ef.locator('input[name=effectiveFrom]').fill('2026-01-01'); // R223
const amounts = {'Allowance': '500', 'Income tax': '450.50', 'Employer pension': '210'};
for (const [n, v] of Object.entries(amounts)) await ef.locator(`input[aria-label="${n} amount per pay period"]`).fill(v);
const live = await ef.locator('[data-wp-emp-totals]').innerText();
await ef.locator('button[type=submit]').click(); await p.waitForTimeout(1500);
rec('PU-03', `${COUNTRY}: an employee with a pay structure is added; the form shows gross 3,500.00, net 3,049.50 and employer 210.00 as you type`, /3,500\.00/.test(live) && /3,049\.50/.test(live) && /210\.00/.test(live) && Number(sql(`SELECT COUNT(*) FROM world_pay_employees WHERE company_id='${C}'`)) === 1, live);
// Pay run: create from each employee's pay, post.
if (PHONE) { await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(800); } await open('Pay Runs'); if (PHONE) { await p.setViewportSize({width: +W, height: +H}); await p.waitForTimeout(1200); }
const rf = p.locator('[data-wp-run-form]'); await rf.locator('select[name=frequency]').selectOption('monthly'); await rf.locator('input[name=periodStart]').fill('2026-09-01'); await rf.locator('input[name=periodStart]').dispatchEvent('change'); await rf.locator('input[name=periodEnd]').fill('2026-09-30'); await rf.locator('input[name=payDate]').fill('2026-09-30'); await rf.locator('input[name=periodEnd]').dispatchEvent('change');
await rf.locator('button[type=submit]').click(); await p.waitForTimeout(2000);
await p.locator('[data-wp-post]').click(); await p.waitForTimeout(2500);
const status = await p.locator('[data-wp-run-status]').getAttribute('data-wp-run-status').catch(() => '');
o.cid = C; const D = (await o.call('world-payroll/workspace')).b.payroll.defaults; const role = {'7000': D.earningExpense, '7010': D.employerExpense, '2300': D.netPay};
const glAcc = id => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted' AND jl.account_id='${id}'`));
const shared = D.earningExpense === D.employerExpense; const glv = code => shared && (code === '7000' || code === '7010') ? (code === '7000' ? 350000 : 21000) * (glAcc(D.earningExpense) === 371000 ? 1 : 0) : glAcc(role[code]);
const slip = await p.locator('[data-wp-payslip]').first().evaluate(e => e.textContent).catch(() => '');
rec('PU-04', `${COUNTRY}: the pay run is created from the structures and posted from the screen; the GL shows wages 3,500.00, employer cost 210.00 and net pay owed 3,049.50; the payslip shows the same`, status === 'posted' && glv('7000') === 350000 && glv('7010') === 21000 && glv('2300') === -304950 && /3,049\.50/.test(slip), JSON.stringify({status, w: glv('7000'), er: glv('7010'), net: glv('2300'), slip: slip.slice(0, 160)}));
rec('PU-05', `${COUNTRY}: no browser errors on the payroll screens`, !errs.length, errs.join(' | ') || 'none');
await b.close();
console.log(JSON.stringify({country: COUNTRY, company: C, checks: res.length, fail: res.filter(r => !r.ok), all: res}));
