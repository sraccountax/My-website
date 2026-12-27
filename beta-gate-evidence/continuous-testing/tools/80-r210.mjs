import fs from 'fs';
// R210: country per company (no login edition chooser), home currency locked, transaction currency remove and
// rate delete, every page loads for Canadian, Indian and other-country companies in one session (synthetic data only).
import {S, sql, rec, save, need} from './lib.mjs';
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';

const A = 'R210';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const release = async () => (await o.call('site-admin', {company: false})).b.groups.release;
const setRelease = async (k, v) => { const cur = await release(); return o.call('site-admin/save', {method: 'POST', company: false, json: {groups: {release: {value: {...cur.value, [k]: v}, revision: cur.revision}}, reason: 'R210 gate'}}); };
const startFile = '/srv/gate/.release-start-r210.json'; // survives a container restart, so a resumed run restores the real starting values
const start = fs.existsSync(startFile) ? JSON.parse(fs.readFileSync(startFile, 'utf8')) : (await release()).value; fs.writeFileSync(startFile, JSON.stringify(start));
const tag = Date.now().toString(36);
const co = (name, extra) => o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', accountingBasis: 'accrual', name: name + ' ' + tag, ...extra}});
const row = id => sql(`SELECT CONCAT_WS('|',country,currency,edition) FROM companies WHERE id='${id}'`);
let browser, CA = '', US = '', DE = '', INx = '', INoff = '';
try {
  need('india on', await setRelease('indiaEdition', 'everyone'));
  need('new dashboard on', await setRelease('newDashboard', 'everyone'));

  await t('R210-01', 'A company in another country (United States, Germany) is created with its own home currency and the general edition; no India or Canada details are needed', async () => {
    const u = await co('R210 Austin', {country: 'United States', province: 'TX', currency: 'USD'});
    const d = await co('R210 Berlin', {country: 'Germany', province: 'BE', currency: 'EUR'});
    US = u.b.company?.id; DE = d.b.company?.id;
    const got = [row(US), row(DE)];
    return {ok: u.s === 201 && d.s === 201 && got[0] === 'United States|USD|CA' && got[1] === 'Germany|EUR|CA', info: `${u.s} ${d.s} ${JSON.stringify(got)}`};
  });

  await t('R210-02', 'Choosing India at company creation (India pack on) makes an India company in the same sign-in; no edition is chosen at login', async () => {
    const r = await o.call('companies', {method: 'POST', company: false, json: {country: 'India', name: 'R210 Pune ' + tag, legalName: 'R210 Pune Private Limited', constitution: 'private_limited', state: 'MH', pin: '411001', city: 'Pune', fiscalYearEnd: '03-31', booksStartDate: '2026-04-01'}});
    INx = r.b.company?.id;
    return {ok: r.s === 201 && row(INx) === 'India|INR|IN', info: `${r.s} ${r.b.code || ''} ${row(INx)}`};
  });

  await t('R210-03', 'India pack off: choosing India still creates the company (general edition, INR); India-only details are not stored and nothing tells the person a pack is missing', async () => {
    need('india off', await setRelease('indiaEdition', 'off'));
    const r = await o.call('companies', {method: 'POST', company: false, json: {country: 'India', name: 'R210 Chennai ' + tag, province: '', currency: 'INR', businessType: 'corporation', moduleMode: 'accounting', fiscalYearEnd: '03-31', booksStartDate: '2026-04-01', chartTemplate: 'default', accountingBasis: 'accrual', pan: 'AURPZ1234K'}});
    INoff = r.b.company?.id;
    const pan = INoff ? sql(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='companies' AND column_name='pan'`) === '1' ? sql(`SELECT IFNULL(pan,'') FROM companies WHERE id='${INoff}'`) : '' : '?';
    need('india on', await setRelease('indiaEdition', 'everyone'));
    return {ok: r.s === 201 && row(INoff) === 'India|INR|CA' && pan === '', info: `${r.s} ${row(INoff)} pan="${pan}"`};
  });

  await t('R210-04', 'The sign-in lists every company with its own edition (Canadian, Indian and other countries together)', async () => {
    const me = need('me', await o.call('auth/me', {company: false}));
    const by = Object.fromEntries((me.companies || []).map(c => [c.id, c.edition]));
    return {ok: by[US] === 'CA' && by[DE] === 'CA' && by[INx] === 'IN' && by[INoff] === 'CA' && me.indiaPack === true, info: JSON.stringify({us: by[US], de: by[DE], in: by[INx], inOff: by[INoff], pack: me.indiaPack, n: (me.companies || []).length})};
  });

  await t('R210-05', 'India pages answer for the India company and stay closed for the others in the same session (no edition_mismatch)', async () => {
    o.cid = INx; const a = await o.call('india/company');
    o.cid = US; const b = await o.call('india/company'); const c = await o.call('dashboard/summary');
    o.cid = INx; const d = await o.call('dashboard/summary');
    return {ok: a.s === 200 && b.s === 404 && c.s === 200 && d.s === 200, info: `india:IN ${a.s} india:US ${b.s} ${b.b.code} dash US ${c.s} IN ${d.s} ${d.b.code || ''}`};
  });

  await t('R210-06', 'The home currency cannot be changed after creation (409 home_currency_locked); other details still save', async () => {
    o.cid = US;
    const base = {name: 'R210 Austin ' + tag, businessType: 'corporation', country: 'United States', province: 'TX', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', accountingBasis: 'accrual'};
    const r = await o.call('settings', {method: 'PUT', json: {...base, currency: 'CAD'}});
    const r2 = await o.call('settings', {method: 'PUT', json: {...base, currency: 'USD', legalName: 'R210 Austin LLC'}});
    return {ok: r.s === 409 && r.b.code === 'home_currency_locked' && [200, 201].includes(r2.s) && row(US) === 'United States|USD|CA', info: `${r.s} ${r.b.code} ${r2.s} ${r2.b.code || ''} ${row(US)}`};
  });

  await t('R210-07', 'Transaction currencies: add GBP with two dated rates, delete one rate, remove GBP (unused → deleted); the home currency cannot be removed', async () => {
    o.cid = US;
    need('dated', await o.call('currencies/policy', {method: 'POST', json: {policy: 'dated', maxAgeDays: 7}})); // R210: rates by date is an opt-in
    need('gbp', await o.call('currencies', {method: 'POST', json: {currency: 'GBP', rateToBaseMicros: 1_270_000, rateDate: '2026-09-01'}}));
    need('gbp2', await o.call('currencies', {method: 'POST', json: {currency: 'GBP', rateToBaseMicros: 1_280_000, rateDate: '2026-10-01'}}));
    const before = sql(`SELECT COUNT(*) FROM company_exchange_rates WHERE company_id='${US}' AND currency_code='GBP'`);
    const del = await o.call('currencies/rate-delete', {method: 'POST', json: {currency: 'GBP', rateDate: '2026-09-01'}});
    const missing = await o.call('currencies/rate-delete', {method: 'POST', json: {currency: 'GBP', rateDate: '2026-09-01'}});
    const mid = sql(`SELECT COUNT(*) FROM company_exchange_rates WHERE company_id='${US}' AND currency_code='GBP'`);
    const rm = await o.call('currencies/remove', {method: 'POST', json: {currency: 'GBP'}});
    const home = await o.call('currencies/remove', {method: 'POST', json: {currency: 'USD'}});
    const after = sql(`SELECT COUNT(*) FROM company_currencies WHERE company_id='${US}' AND currency_code='GBP'`) + '/' + sql(`SELECT COUNT(*) FROM company_exchange_rates WHERE company_id='${US}' AND currency_code='GBP'`);
    const audit = sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${US}' AND action IN ('currency.removed','currency.rate_deleted')`);
    return {ok: del.s === 200 && missing.s === 404 && rm.s === 200 && rm.b.result === 'removed' && home.s === 409 && after === '0/0' && Number(before) >= 2 && Number(mid) === Number(before) - 1 && Number(audit) >= 2,
      info: `rates ${before}->${mid}; del ${del.s} again ${missing.s}; remove ${rm.s} ${rm.b.result}; home ${home.s} ${home.b.code}; after ${after}; audit ${audit}`};
  });

  await t('R210-08', 'A currency used by a document is deactivated instead of deleted; the document and its rate stay', async () => {
    o.cid = US;
    need('eur', await o.call('currencies', {method: 'POST', json: {currency: 'EUR', rateToBaseMicros: 1_080_000, rateDate: '2026-09-15'}}));
    const cust = need('cust', await o.call('customers', {method: 'POST', json: {name: 'R210 Paris Client ' + tag, email: '', phone: '', billingAddress: '1 Rue', country: 'France', province: ''}})).customer.id;
    const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
    const inv = need('inv', await o.call('invoices', {method: 'POST', json: {customerId: cust, issueDate: '2026-09-15', dueDate: '2026-10-15', currency: 'EUR', templateId: tm, issue: true, exchangeRateMicros: 1_080_000, exchangeRateTyped: true, exchangeRateConfirmed: true, lines: [{description: 'Design', quantity: 1, unitPriceCents: 50000, taxable: false}]}})).invoice;
    const rm = await o.call('currencies/remove', {method: 'POST', json: {currency: 'EUR'}});
    const st = sql(`SELECT CONCAT_WS('|',active,(SELECT COUNT(*) FROM invoices WHERE id='${inv.id}')) FROM company_currencies WHERE company_id='${US}' AND currency_code='EUR'`);
    return {ok: rm.s === 200 && rm.b.result === 'deactivated' && st === '0|1', info: `${rm.s} ${rm.b.result} active|invoice ${st}`};
  });

  // Browser: login has no edition chooser; dashboards and menus load for a Canadian, an Indian and a US company.
  browser = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
  const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
  const page = await ctx.newPage();
  const errs = []; page.on('response', r => { if (r.status() >= 400 && /\/api\//.test(r.url()) && !/month-end-attestations/.test(r.url())) errs.push(r.status() + ' ' + r.url().split('/api/')[1].slice(0, 70)); });
  await page.goto('https://gate.test/app.html', {waitUntil: 'networkidle'});
  await t('R210-09', 'Sign-in page has no country or edition chooser', async () => {
    const n = await page.locator('select[name="edition"], [data-edition-choice], #loginEdition, .tegh-edition-choice').count();
    const txt = (await page.locator('body').innerText()).toLowerCase();
    return {ok: n === 0 && !/india edition|canada edition|choose (your )?edition/.test(txt), info: `controls ${n}`};
  });
  sql(`DELETE FROM login_attempts`);
  await page.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/, r => r.abort());
  await page.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await page.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
  await page.click('#sr-login-form button[type=submit]');
  await page.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await page.waitForTimeout(2500);
  const errText = () => page.evaluate(() => { const m = document.body.innerText.match(/[^\n]*(could not load|couldn.t load|unable to load|something went wrong)[^\n]*/gi); return m ? [...new Set(m)].slice(0, 3) : []; });
  const opens = [['dashboard', 'TeghPortal.openDashboard()'], ['classic', 'TeghPortal.openDashboardFigures&&TeghPortal.openDashboardFigures()'], ['reports', 'TeghPortal.openReportsDashboard()'], ['tb', 'TeghPortal.openPeriodTrialBalance()'], ['customers', 'TeghPortal.openCustomers()'], ['company', 'TeghPortal.openCompanyDetails()'], ['taxcodes', 'TeghPortal.openTaxCodes()'], ['analyst', 'TeghPortal.openFinancialAnalyst()'], ['bankreview', 'TeghPortal.openBankReview()'], ['manualj', 'TeghPortal.openManualJournals()']];
  await t('R210-10', 'Classic and new dashboards and the main pages load without the loading error for a US, an India and a German company in one sign-in (company switched in the app)', async () => {
    const bad = [], seen = {};
    for (const [k, cid] of [['US', US], ['IN', INx], ['DE', DE]]) {
      await page.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
      await page.reload(); await page.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await page.waitForTimeout(2000);
      seen[k] = await page.evaluate(() => localStorage.getItem('sr-accountax-company') + '|' + (document.documentElement.dataset.teghEdition || ''));
      for (const [n, f] of opens) { await page.evaluate(`(async()=>{${f}})()`).catch(e => bad.push(k + ':' + n + ' js ' + String(e.message).slice(0, 80))); await page.waitForTimeout(2200); const e = await errText(); if (e.length) bad.push(k + ':' + n + ' ' + e.join(' / ')); }
    }
    const api = errs.filter(e => !/auth%2Fme/.test(e));
    return {ok: bad.length === 0 && api.length === 0 && seen.IN.endsWith('|IN') && seen.US.endsWith('|CA'), info: `seen ${JSON.stringify(seen)} bad ${JSON.stringify(bad.slice(0, 6))} api≥400 ${JSON.stringify(api.slice(0, 6))}`};
  });
} finally {
  await setRelease('indiaEdition', start.indiaEdition || 'off').catch(() => {});
  await setRelease('newDashboard', start.newDashboard || 'off').catch(() => {}); fs.rmSync(startFile, {force: true});
  if (browser) await browser.close();
  save('r210.json');
}
