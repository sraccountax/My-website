// Reproductions of bugs found by the random-user tester, kept so each fix stays fixed.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql, rec, save, S} from '../lib.mjs';
const A = 'MONKEY-REG';
const t = async (id, title, fn) => { if (process.env.ONLY && !process.env.ONLY.split(',').includes(id)) return; try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 500)); } };
const C = sql(`SELECT id FROM companies WHERE name LIKE 'Monkey %' ORDER BY created_at DESC LIMIT 1`);
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(1500);
await t('MR-01', 'Report with edited but unapplied dates: the column "⌄" filter button explains "Apply the date/search filters…" instead of throwing an uncaught error', async () => {
  errs.length = 0;
  await p.evaluate(() => TeghPortal.invokeMenuAction('General ledger', 'Period Trial Balance')); await p.waitForSelector('[data-r23-status]', {state: 'attached', timeout: 30000}); await p.waitForTimeout(1500);
  const d = p.locator('input[type=date]').first(); await d.fill('2026-01-15'); await d.dispatchEvent('change');
  await p.locator('th button:has-text("⌄")').first().click(); await p.waitForTimeout(800);
  const st = await p.evaluate(() => document.querySelector('[data-r23-status]')?.textContent || '');
  const toast = await p.evaluate(() => [...document.querySelectorAll('.srp-toast')].map(x => x.innerText).join(' | '));
  return {ok: !errs.length && /Apply the date\/search filters/.test(st) && /Apply the date\/search filters/.test(toast), info: JSON.stringify({errs, status: st.slice(0, 120), toast: toast.slice(0, 160)})};
});
await t('MR-14', 'Create Customer and Create Vendor: choosing Custom terms and then switching back to a standard term still saves (the hidden custom-days box no longer blocks the form)', async () => {
  errs.length = 0; const out = {};
  for (const [mod, item, table, col] of [['Receivables', 'Create Customer', 'customers', 'name'], ['Payables', 'Create Vendor', 'vendors', 'name']]) {
    const name = 'MR14 ' + item.split(' ')[1] + ' ' + Date.now().toString(36);
    await p.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [mod, item]); await p.waitForSelector('.stage form [name="paymentTerms"]', {timeout: 30000}); await p.waitForTimeout(800);
    const f = p.locator('.stage form:has([name="paymentTerms"])').first();
    await f.locator('[name="name"]').fill(name);
    const prov = f.locator('select[name="province"]'); if (await prov.count()) { const v = await prov.locator('option').evaluateAll(o => o.map(x => x.value).find(Boolean)); if (v) await prov.selectOption(v); }
    await f.locator('[name="paymentTerms"]').selectOption('custom'); await p.waitForTimeout(300);
    const std = await f.locator('[name="paymentTerms"] option').evaluateAll(o => o.map(x => x.value).find(v => v && v !== 'custom'));
    await f.locator('[name="paymentTerms"]').selectOption(std); await p.waitForTimeout(300);
    await f.locator('button[type=submit]').first().click(); await p.waitForTimeout(3500);
    out[table+'_why'] = await p.evaluate(() => { const fm=[...document.querySelectorAll('.stage form')].find(x=>x.querySelector('[name=paymentTerms]')); return fm ? [...fm.elements].filter(e=>e.willValidate&&!e.checkValidity()).map(e=>e.name+':'+e.validationMessage).join('; ') + ' | toast: ' + [...document.querySelectorAll('.srp-toast')].map(x=>x.innerText).join(' / ').slice(0,200) : 'form gone'; });
    out[table] = Number(sql(`SELECT COUNT(*) FROM ${table} WHERE ${col}='${name}'`));
  }
  return {ok: out.customers === 1 && out.vendors === 1, info: JSON.stringify({out, errs})};
});
await t('MR-02', 'Create menu open while the screen crosses between phone and desktop layouts: the menu re-renders without "Cannot set properties of null" errors', async () => {
  errs.length = 0;
  await p.setViewportSize({width: 390, height: 844}); await p.waitForTimeout(1200);
  await p.locator('summary:has-text("Create")').first().click().catch(() => {}); await p.waitForTimeout(600);
  for (const [w, h] of [[768, 1024], [1440, 900], [390, 844], [1440, 900]]) { await p.setViewportSize({width: w, height: h}); await p.waitForTimeout(900); }
  await p.evaluate(() => window.dispatchEvent(new Event('tegh:quick-actions-changed'))); await p.waitForTimeout(1500);
  const items = await p.evaluate(() => document.querySelectorAll('[data-r17-create-action]').length);
  return {ok: !errs.length && items > 0, info: JSON.stringify({errs: errs.slice(0, 2), items})};
});
await t('MR-03', 'Profit and Loss run with From after To: it says "From must not be after To." and the report area is not left marked as loading (aria-busy)', async () => {
  errs.length = 0; await p.setViewportSize({width: 1440, height: 900});
  await p.evaluate(() => TeghPortal.invokeMenuAction('Reports', 'Profit and Loss')); await p.waitForSelector('[data-r20-report-status]', {state: 'attached', timeout: 30000}); await p.waitForTimeout(2500);
  const d = p.locator('input[type=date]'); await d.nth(0).fill('2026-10-01'); await d.nth(1).fill('2026-09-01');
  await p.click('button:has-text("Run Report")'); await p.waitForTimeout(3000);
  const r = await p.evaluate(() => ({msg: document.querySelector('[data-r20-report-status]')?.textContent || '', busy: [...document.querySelectorAll('[data-tegh-authoritative-report],.r23-table-host')].filter(h => h.getAttribute('aria-busy') === 'true').length}));
  return {ok: !errs.length && /From must not be after To/.test(r.msg) && r.busy === 0, info: JSON.stringify({...r, errs})};
});
await t('MR-04', 'A receipt recorded the day after its bank deposit (dated that day): the bank line warns that the payment is already recorded instead of silently offering a second posting', async () => {
  errs.length = 0;
  const {S} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = C;
  const k = Date.now().toString(36), amt = 11300 + (Date.now() % 97);
  const bank = sql(`SELECT id FROM bank_accounts WHERE company_id='${C}' AND currency='CAD' AND active=1 ORDER BY name='Business Chequing' DESC, created_at LIMIT 1`), ledger = sql(`SELECT ledger_account_id FROM bank_accounts WHERE id='${bank}'`);
  const cu = sql(`SELECT id FROM customers WHERE company_id='${C}' LIMIT 1`), tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
  const inv = await o.call('invoices', {method: 'POST', json: {customerId: cu, issueDate: '2026-09-20', dueDate: '2026-10-20', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Late receipt test', quantity: 1, unitPriceCents: amt, taxable: false}]}});
  const invId = inv.b.invoice?.id || inv.b.id;
  const today = sql('SELECT CURRENT_DATE'), yday = sql('SELECT CURRENT_DATE - INTERVAL 1 DAY');
  const pay = await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: invId, paymentDate: today, reference: 'LATE-' + k, foreignAmountCents: amt, paymentAccountId: ledger, operationKey: 'late-' + k}});
  const line = await o.call('bank-transactions/add', {method: 'POST', json: {bankAccountId: bank, date: yday, description: 'LATE DEPOSIT ' + k, reference: 'LATE-' + k, amountCents: amt, operationKey: 'latebank-' + k}});
  await p.evaluate(() => TeghPortal.invokeMenuAction('Banking', 'Match And Post Transactions')); await p.waitForTimeout(3500); await p.screenshot({path: '/srv/gate/monkey/mr04.png'});
  const row = p.locator('[data-r28-bank-row]', {hasText: 'LATE DEPOSIT ' + k}); await row.waitFor({timeout: 20000}); await row.locator('input[type=checkbox]').check({force: true});
  const warn = await p.locator('[data-r218-late-payment]').waitFor({timeout: 10000}).then(() => true).catch(() => false);
  const txt = warn ? (await p.locator('[data-r218-late-payment]').innerText()).replace(/\s+/g, ' ') : '';
  return {ok: [200, 201].includes(pay.s) && [200, 201].includes(line.s) && warn && txt.includes('LATE-' + k) && !errs.length, info: JSON.stringify({inv: inv.s, pay: [pay.s, pay.b?.error], line: [line.s, line.b?.error], warn, txt: txt.slice(0, 200), errs})};
});
await t('MR-06', 'Payable Ageing with cut-offs that are not increasing (30, 10, 90): the refusal is shown ("Report not updated" with the reason), no uncaught browser error, and the report is not left "Updating…"', async () => {
  errs.length = 0;
  await p.evaluate(() => TeghPortal.invokeMenuAction('Payables', 'Payable Ageing')); await p.waitForSelector('#srp-aging-filter', {timeout: 30000}); await p.waitForTimeout(800);
  await p.evaluate(() => { const f = document.querySelector('#srp-aging-filter'); f.c2.value = '10'; f.requestSubmit(); }); await p.waitForTimeout(2500);
  const toastNow = await p.evaluate(() => [...document.querySelectorAll('.srp-toast')].map(x => x.innerText.replace(/\s+/g, ' ')).join(' | '));
  for (let i = 0; i < 30 && await p.evaluate(() => [...document.querySelectorAll('[aria-busy="true"]')].some(e => e.getBoundingClientRect().width > 0)); i++) await p.waitForTimeout(500);
  const st = await p.evaluate(() => ({toast: [...document.querySelectorAll('.srp-toast')].map(x => x.innerText.replace(/\s+/g, ' ')).join(' | '), busy: [...document.querySelectorAll('[aria-busy="true"]')].filter(e => e.getBoundingClientRect().width > 0).length, updating: /Updating report/.test(document.querySelector('.stage')?.innerText || '')}));
  st.toast = toastNow; return {ok: !errs.length && /Report not updated/.test(st.toast) && /increasing/.test(st.toast) && !st.busy && !st.updating, info: JSON.stringify({errs, ...st, toast: st.toast.slice(0, 200)})};
});
await t('MR-07', 'Company set-up wording: a UK company gets no Canadian GST/HST/PST names; a non-profit has net assets (not owner or share capital); a partnership has partners\' capital; a sole proprietor has owner\'s capital', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36); const got = {};
  for (const [k, c] of [['uk', {country: 'United Kingdom', province: '', currency: 'GBP', businessType: 'corporation', taxNumber: 'GB123456789'}], ['np', {country: 'Canada', province: 'AB', currency: 'CAD', businessType: 'non_profit'}], ['pa', {country: 'Canada', province: 'BC', currency: 'CAD', businessType: 'partnership'}], ['sp', {country: 'Canada', province: 'ON', currency: 'CAD', businessType: 'sole_proprietor'}]]) {
    const r = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR07 ' + k + ' ' + tag, taxRegistered: true, taxNumber: '123456789RT0001', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', ...c}}));
    got[k] = sql(`SELECT GROUP_CONCAT(CONCAT(code,'=',name) ORDER BY code SEPARATOR '|') FROM accounts WHERE company_id='${r.company.id}' AND (code LIKE '3%' OR code IN ('1100','2100','2110','2320'))`);
  }
  const ok = !/GST|HST|PST|CPP/.test(got.uk) && /Sales Tax \/ VAT Payable/.test(got.uk) && /Net Assets/.test(got.np) && !/Owner|Share Capital/.test(got.np) && /Partners/.test(got.pa) && /Owner's Capital/.test(got.sp) && /GST\/HST Payable/.test(got.sp);
  return {ok, info: JSON.stringify(got).slice(0, 700)};
});
await t('MR-08', 'A company outside Canada created without a province is not placed in Ontario; an India request handled by the general set-up keeps its state and the business type of its constitution', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36);
  const a = need('us', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR08 us ' + tag, country: 'United States', currency: 'USD', businessType: 'corporation', taxRegistered: false, accountingBasis: 'accrual', moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
  const rel = sql(`SELECT value_json FROM site_settings WHERE setting_group='release'`); const indiaOn = /"indiaEdition":"(owner|everyone)"/.test(rel);
  const b = indiaOn ? null : need('in', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR08 in ' + tag, country: 'India', state: 'KA', constitution: 'proprietorship', currency: 'INR', taxRegistered: false, accountingBasis: 'accrual', moduleMode: 'accounting', fiscalYearEnd: '03-31', booksStartDate: '2026-04-01', chartTemplate: 'default'}}));
  const pa = sql(`SELECT CONCAT(IFNULL(province,'(none)'),'|',business_type) FROM companies WHERE id='${a.company.id}'`), pb = b ? sql(`SELECT CONCAT(IFNULL(province,'(none)'),'|',business_type,'|',currency) FROM companies WHERE id='${b.company.id}'`) : 'India pack on: India set-up used';
  return {ok: !pa.startsWith('ON|') && (!b || pb === 'KA|sole_proprietor|INR'), info: JSON.stringify({us: pa, india: pb})};
});
await t('MR-09', 'Japanese yen (no minor unit): an invoice of 3 x ¥3.33 (¥9.99) or a ¥0.50 payment is refused with a clear message; whole-yen invoices and payments are accepted and convert exactly', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36);
  const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR09 ' + tag, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})); o.cid = co.company.id;
  const zero = sql(`SELECT id FROM tax_codes WHERE company_id='${o.cid}' AND code='ZERO'`), fx = {exchangeRateTyped: true, exchangeRateConfirmed: true};
  need('jpy', await o.call('currencies', {method: 'POST', json: {currency: 'JPY', rateToBaseMicros: 9500, rateDate: '2026-01-01'}}));
  need('bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'JPY', currency: 'JPY', accountType: 'bank', type: 'bank', ledgerCode: '1030', ledgerName: 'JPY'}}));
  const cu = need('c', await o.call('customers', {method: 'POST', json: {name: 'Tokyo', email: '', phone: '', billingAddress: '1', province: 'ON', currency: 'JPY'}})).customer.id;
  const inv = (q, p) => o.call('invoices', {method: 'POST', json: {customerId: cu, issueDate: '2026-09-01', dueDate: '2026-10-01', currency: 'JPY', issue: true, exchangeRateMicros: 9500, ...fx, lines: [{description: 'Export', quantity: q, unitPriceCents: p, taxable: false, taxCodeId: zero}]}});
  const bad = await inv(3, 333), good = await inv(2, 100000);
  const gid = good.b?.invoice?.id; const home = gid ? sql(`SELECT total_cents FROM invoices WHERE id='${gid}'`) : '';
  const pay = amt => o.call('payments', {method: 'POST', json: {type: 'customer', documentId: gid, paymentDate: '2026-09-10', reference: 'JPY ' + amt, foreignAmountCents: amt, exchangeRateMicros: 9500, ...fx, paymentAccountId: sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND code='1030'`), operationKey: ('mr09-' + tag + amt).padEnd(24, 'x')}});
  const p1 = await pay(50), p2 = await pay(100000);
  return {ok: bad.s === 422 && bad.b?.code === 'currency_whole_units' && good.s === 201 && home === '1900' && p1.s === 422 && p1.b?.code === 'currency_whole_units' && [200, 201].includes(p2.s), info: JSON.stringify({bad: [bad.s, bad.b?.error], good: good.s, home, p1: [p1.s, p1.b?.code], p2: p2.s})};
});
await t('MR-10', 'Inventory: a negative net realisable value in a write-down, or a negative unit cost on a stock-in adjustment, is refused with a clear message (not a server error); stock value is unchanged; a valid write-down still posts', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36);
  const co10 = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR10 ' + tag, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '2026-12-31', booksStartDate: '2026-01-01', testMode: true}})); o.cid = co10.company?.id || co10.id;
  const P = (r, j) => o.call(r, {method: 'POST', json: j});
  need('inv on', await P('inventory/settings', {enabled: true, method: 'weighted_average'}));
  const pid = need('p', await P('portal/products', {kind: 'product', code: 'MR10' + tag.slice(-4), name: 'MR10 widget ' + tag, description: '', unitPriceCents: 2000})); const pidv = pid.item?.id || pid.id || pid.product?.id;
  const it = need('item', await P('inventory/items', {productServiceId: pidv, unit: 'each'})); const itemId = it.item?.id || sql(`SELECT id FROM inventory_items WHERE company_id='${o.cid}' LIMIT 1`);
  const base = {itemId, direction: 'in', reasonCode: 'opening', quantity: 10, date: '2026-09-01', memo: 'MR10'};
  need('stock in', await P('inventory/adjustments', {...base, unitCostCents: 1000}));
  const val = () => sql(`SELECT CONCAT(qty_milli,'|',value_cents) FROM inventory_items WHERE id='${itemId}'`), before = val();
  const negAdj = await P('inventory/adjustments', {...base, unitCostCents: -500});
  const negWd = await P('inventory/writedowns', {itemId, nrvPerUnitCents: -100, date: '2026-09-02', reason: 'Market price fell below cost after a recall'});
  const after = val();
  const okWd = await P('inventory/writedowns', {itemId, nrvPerUnitCents: 600, date: '2026-09-02', reason: 'Market price fell below cost after a recall'});
  return {ok: negAdj.s === 422 && negWd.s === 422 && before === '10000|10000' && after === before && okWd.s === 201 && val() === '10000|6000', info: JSON.stringify({negAdj: [negAdj.s, negAdj.b?.error], negWd: [negWd.s, negWd.b?.error], before, after, okWd: okWd.s, final: val()})};
});
await t('MR-13', 'LIFO wording names only the standards that apply: a UAE company with no framework chosen is told IFRS (IAS 2), a Canadian one IFRS or ASPE, and neither mentions Ind AS', async () => {
  const {S} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36); const out = {};
  for (const [k, country, prov, cur] of [['ae', 'United Arab Emirates', '', 'AED'], ['ca', 'Canada', 'ON', 'CAD']]) {
    const r = await o.call('companies', {method: 'POST', company: false, json: {name: `MR13 ${k} ${tag}`, country, province: prov, businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: cur, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}});
    o.cid = r.b?.company?.id || r.b?.id; const w = await o.call('inventory'); out[k] = [r.s, w.s, String(w.b?.lifoReason || '')];
  }
  const ae = out.ae[2], ca = out.ca[2];
  return {ok: /IFRS \(IAS 2\)/.test(ae) && !/Ind AS|ASPE/.test(ae) && /IFRS \(IAS 2\) or ASPE/.test(ca) && !/Ind AS/.test(ca), info: JSON.stringify(out)};
});
await t('MR-11', 'Companies outside Canada with 3-letter states (Australia NSW, VIC) are created without a server error, get no Canadian employer-levy rows, and payroll is refused with its plain message; a Canadian ON company still gets the Ontario EHT levy', async () => {
  const {S} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36); const out = {};
  for (const [k, country, prov, cur] of [['au1', 'Australia', 'NSW', 'AUD'], ['au2', 'Australia', 'VIC', 'AUD'], ['ca', 'Canada', 'ON', 'CAD']]) {
    const r = await o.call('companies', {method: 'POST', company: false, json: {name: `MR11 ${k} ${tag}`, country, province: prov, businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: cur, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '06-30', booksStartDate: '2026-01-01', chartTemplate: 'default', reportingFramework: 'ifrs'}});
    const id = r.b?.company?.id || r.b?.id; let levy = '', pay = null;
    if (id) { levy = sql(`SELECT COUNT(*) FROM employer_levy_profiles WHERE company_id='${id}'`); o.cid = id; const p = await o.call('payroll/setup', {method: 'POST', json: {payrollAccountNumber: '123456789RP0001', remitterType: 'regular', defaultFrequency: 'biweekly'}}); pay = [p.s, p.b?.code]; }
    out[k] = [r.s, levy, pay];
  }
  const ok = ['au1', 'au2'].every(k => out[k][0] === 201 && out[k][1] === '0' && [422, 409].includes(out[k][2]?.[0]) && ['payroll_canada_only', 'payroll_requires_cad'].includes(out[k][2]?.[1])) && out.ca[0] === 201 && out.ca[1] === '1';
  return {ok, info: JSON.stringify(out)};
});
await t('MR-12', 'Every input pattern in the app is a valid regular expression as browsers now compile it (v flag), so fields such as State/province outside Canada are really checked', async () => {
  const fs = await import('fs'); const src = fs.readFileSync('/srv/gate/www/assets/tegh-portal-v5990.js', 'utf8'); const re = /pattern="((?:[^"\\]|\\.)*)"/g; let m; const bad = []; let n = 0;
  while ((m = re.exec(src))) { if (m[1].includes('${')) continue; n++; let html; try { html = eval('`' + m[1] + '`'); } catch (e) { continue; } try { new RegExp('^(?:' + html + ')$', 'v'); } catch (e) { bad.push(html); } }
  return {ok: n > 3 && !bad.length, info: JSON.stringify({patterns: n, invalid: bad})};
});
await t('MR-05', 'Foreign-currency receipt at an exchange loss (EUR invoice at 1.50, paid at 1.45) and a foreign vendor payment at a lower rate: the AR and AP reports show no false "unapplied credit" and reconcile to the control accounts', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
  const tag = Date.now().toString(36); const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR05 ' + tag, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})); o.cid = co.company?.id || co.id;
  const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND code='${c}'`), zero = sql(`SELECT id FROM tax_codes WHERE company_id='${o.cid}' AND code='ZERO'`);
  need('eur', await o.call('currencies', {method: 'POST', json: {currency: 'EUR', rateToBaseMicros: 1500000, rateDate: '2026-01-01'}}));
  need('bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'EUR', currency: 'EUR', accountType: 'bank', type: 'bank', ledgerCode: '1020', ledgerName: 'EUR'}}));
  const fx = {exchangeRateTyped: true, exchangeRateConfirmed: true};
  const cu = need('c', await o.call('customers', {method: 'POST', json: {name: 'EU buyer', email: '', phone: '', billingAddress: '1', province: 'ON', currency: 'EUR'}})).customer.id;
  const ve = need('v', await o.call('vendors', {method: 'POST', json: {name: 'EU seller', email: '', address: '', defaultTermsDays: 30, currency: 'EUR', province: 'ON'}})); const vid = ve.vendor?.id || ve.id;
  const inv = need('inv', await o.call('invoices', {method: 'POST', json: {customerId: cu, issueDate: '2026-09-01', dueDate: '2026-10-01', currency: 'EUR', issue: true, exchangeRateMicros: 1500000, ...fx, lines: [{description: 'Export', quantity: 1, unitPriceCents: 100000, taxable: false, taxCodeId: zero}]}})).invoice;
  const bill = need('bill', await o.call('bills', {method: 'POST', json: {vendorId: vid, number: 'EU-' + tag, billDate: '2026-09-01', dueDate: '2026-10-01', currency: 'EUR', exchangeRateMicros: 1500000, ...fx, taxEntryMode: 'exclusive', issue: true, lines: [{description: 'Import', quantity: 1, unitPriceCents: 40000, accountId: acct('6400'), taxCodeId: zero}]}}));
  const bid = (bill.bill || bill).id;
  const p1 = await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: inv.id, paymentDate: '2026-09-20', reference: 'EUR in', foreignAmountCents: 100000, exchangeRateMicros: 1450000, ...fx, paymentAccountId: acct('1020'), operationKey: ('mr05c-' + tag).padEnd(24, 'x')}});
  const p2 = await o.call('payments', {method: 'POST', json: {type: 'vendor', documentId: bid, paymentDate: '2026-09-20', reference: 'EUR out', foreignAmountCents: 40000, exchangeRateMicros: 1450000, ...fx, paymentAccountId: acct('1020'), operationKey: ('mr05v-' + tag).padEnd(24, 'x')}});
  const out = {}; for (const r of ['ar-ageing', 'customer-balances', 'ap-ageing', 'vendor-balances']) { const x = await o.call(`professional-output/v5990/${r}&asOf=2026-09-30`); const j = JSON.stringify(x.b); out[r] = [x.s, (j.match(/"code":"subledger_[a-z_]+"/g) || []).length, (j.match(/Amount beyond the document/g) || []).length, x.b?.output?.totals?.balanceCents ?? null]; }
  const ok = [200, 201].includes(p1.s) && [200, 201].includes(p2.s) && Object.values(out).every(([s, ex, xs, bal]) => s === 200 && !ex && !xs && (bal === 0 || bal === null));
  return {ok, info: JSON.stringify({pay: [p1.s, p2.s, p1.b?.error, p2.b?.error], out})};
});
await t('MR-15', 'Column headings say "(Home)" only when a company has other currencies: a CAD-only company\'s General Ledger shows "Debit", the same company after adding EUR shows "Debit (Home)"', async () => {
  const {S, need} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const tag = Date.now().toString(36);
  o.cid = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'MR15 ' + tag, province: 'ON', businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})).company.id;
  const labels = async () => { const r = await o.call('professional-output/v5990/general-ledger&start=2026-01-01&end=2026-09-30'); return [r.s, (r.b?.output?.columns || r.b?.model?.columns || []).map(c => c.label).filter(l => /Debit|Credit|Balance/.test(l))]; };
  const one = await labels(); need('eur', await o.call('currencies', {method: 'POST', json: {currency: 'EUR', rateToBaseMicros: 1500000, rateDate: '2026-01-01'}})); const two = await labels();
  const ok = one[0] === 200 && one[1].length > 0 && !one[1].some(l => /\(Home\)/.test(l)) && two[0] === 200 && two[1].some(l => /\(Home\)/.test(l));
  return {ok, info: JSON.stringify({cadOnly: one, withEur: two})};
});
await t('MR-16', 'Screens that looked wrong to an accountant: an empty new journal is not shown in red as "Difference", and the Bank General Ledger has no second Download menu left at the bottom of the page (the stock keeper menu is checked by 90-r218-inventory-nav)', async () => {
  errs.length = 0; const out = {};
  await p.evaluate(() => TeghPortal.invokeMenuAction('General ledger', 'Journal Entry')); await p.waitForTimeout(3000);
  out.journal = await p.evaluate(() => { const b = document.querySelector('.srp-journal-balance'); return b ? {red: !!b.querySelector('.difference'), text: b.innerText.replace(/\s+/g, ' ').trim()} : null; });
  await p.evaluate(() => TeghPortal.invokeMenuAction('Banking', 'Bank General Ledger Report')); await p.waitForTimeout(2500);
  const gen = p.locator('.stage button').filter({hasText: /Generate Report/}).first(); if (await gen.count()) { await gen.click(); await p.waitForTimeout(4000); }
  out.downloads = await p.evaluate(() => [...document.querySelectorAll('summary,button')].filter(x => /^Download/.test(x.textContent.trim()) && x.getBoundingClientRect().width).length); out.slots = await p.evaluate(() => document.querySelectorAll('.srp-page [data-tegh-report-actions]').length); out.title = await p.evaluate(() => document.querySelector('.srp-page h1')?.textContent);
  const ok = out.journal && !out.journal.red && /Enter debit and credit/.test(out.journal.text) && out.downloads <= 1 && out.slots <= 1 && /Bank General Ledger/.test(out.title || '') && !errs.length;
  return {ok, info: JSON.stringify({...out, errs})};
});
await t('MR-17', 'Layout an accountant noticed: the Bank Accounts frame ends after the last account instead of stretching to the bottom of the page, and shows the accounts (R224: it had shrunk to an empty strip), and the grey background behind a "New General Ledger account" window covers the whole screen (no white strip at the bottom or right)', async () => {
  errs.length = 0; const out = {};
  await p.evaluate(() => TeghPortal.invokeMenuAction('Banking', 'Manage Bank Accounts')); await p.waitForTimeout(3000);
  out.bank = await p.evaluate(() => { const c = document.querySelector('.r28-bank-directory'); if (!c) return null; const r = c.getBoundingClientRect(); const last = [...c.querySelectorAll('*')].filter(e => e.getBoundingClientRect().height > 0 && (e.matches('button,a,input,select') || (!e.children.length && e.textContent.trim()))).reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), r.top); return {h: Math.round(r.height), slack: Math.round(r.bottom - last)}; });
  // R224: the frame must also show every account (the R221 fix let it shrink to an empty 38 px strip).
  out.rows = await p.evaluate(() => { const c = document.querySelector('.r28-bank-directory'); if (!c) return null; const cr = c.getBoundingClientRect(); const rows = [...c.querySelectorAll('.r28-bank-account-row')]; const shown = rows.filter(r => { const b = r.getBoundingClientRect(); return b.height > 20 && b.top >= cr.top - 1 && b.top < cr.bottom - 20; }).length; return {rows: rows.length, shown, frame: Math.round(cr.height)}; });
  await p.evaluate(() => TeghPortal.invokeMenuAction('Advanced accounting', 'Fixed Assets')); await p.waitForTimeout(3000);
  const add = p.locator('.stage button').filter({hasText: /Add|New/}).first(); if (await add.count()) { await add.click(); await p.waitForTimeout(1500); }
  out.opened = await p.evaluate(() => { const s = [...document.querySelectorAll('.stage select')].find(s => s.getBoundingClientRect().width > 0 && [...s.options].some(o => /new.*account/i.test(o.textContent))); if (!s) return false; s.value = [...s.options].find(o => /new.*account/i.test(o.textContent)).value; s.dispatchEvent(new Event('change', {bubbles: true})); return true; });
  await p.waitForTimeout(2000);
  out.scrim = await p.evaluate(() => { const s = document.querySelector('.srp-modal-scrim'); if (!s) return null; const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), innerWidth, innerHeight]; });
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  const ok = out.bank && out.bank.slack < 60 && out.rows && out.rows.rows > 0 && out.rows.shown >= Math.min(out.rows.rows, 3) && out.opened && out.scrim && out.scrim[0] === out.scrim[2] && out.scrim[1] === out.scrim[3] && !errs.length;
  return {ok, info: JSON.stringify({...out, errs})};
});
await t('MR-18', 'Layout an accountant noticed: on Create Vendor the Payment & accounting boxes line up in each row at 1440 and 1920 wide (a wrapped "Default Expense or Asset Account" label no longer pushes its box lower), and Receivable Ageing does not show a strip repeating the report subtitle while the report is still loading', async () => {
  errs.length = 0; const out = {};
  for (const w of [1440, 1920]) {
    await p.setViewportSize({width: w, height: 1000}); await p.waitForTimeout(500);
    await p.evaluate(() => TeghPortal.invokeMenuAction('Payables', 'Create Vendor')); await p.waitForSelector('.stage form [name="paymentTerms"]', {timeout: 30000}); await p.waitForTimeout(1200);
    out['v' + w] = await p.evaluate(() => { const f = [...document.querySelectorAll('.stage fieldset')].find(x => x.querySelector(':scope>label [name=paymentTerms]')); const boxes = [...f.querySelectorAll('select,input')].filter(e => e.getBoundingClientRect().width > 0).map(e => e.getBoundingClientRect()); const rows = {}; for (const r of boxes) { const k = Math.round(r.bottom / 30); (rows[k] = rows[k] || []).push(Math.round(r.top)); } return Object.values(rows).map(t => Math.max(...t) - Math.min(...t)); });
  }
  await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(500);
  await p.evaluate(() => TeghPortal.invokeMenuAction('Receivables', 'Receivable Ageing')); out.scopeSeen = 0;
  for (let i = 0; i < 25; i++) { await p.waitForTimeout(200); const v = await p.evaluate(() => [...document.querySelectorAll('.r22-guidance')].some(g => g.querySelector('.r22-recorded-scope') && g.getBoundingClientRect().height > 0)); if (v) out.scopeSeen++; }
  const ok = ['v1440', 'v1920'].every(k => out[k].length && out[k].every(d => d <= 4)) && out.scopeSeen === 0 && !errs.length;
  return {ok, info: JSON.stringify({...out, errs})};
});
// R224: the random tester signs in with the same accounts and may save top navigation, a hidden sidebar or a theme
// for them; checks that drive the sidebar start from the default layout instead of inheriting that state.
const resetLayout = async (email, pw, company) => { const u = new S(); await u.login(email, pw); u.cid = company; await u.call('agent/interface-preferences', {method: 'PUT', json: {navigationLayout: 'side', sidebarHidden: false}}).catch(() => {}); };
await t('MR-19', 'Stock keeper: the dashboard shows no refusal error (charts it may not read are left out); clicking Inventory in the sidebar keeps its submenu open (it was rebuilt and closed again on every screen update), and Stock Counts shows the count form without a "Complete report unavailable" box (the Product Activity report was attached to the stock workspace)', async () => {
  const before = sql(`SELECT m.role FROM company_members m JOIN users u ON u.id=m.user_id WHERE u.email='editor@gate.test' AND m.company_id='${C}'`);
  sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'stock_keeper','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='stock_keeper',status='active'`);
  await resetLayout('editor@gate.test', process.env.GATE_MEMBER_PW, C); sql('DELETE FROM login_attempts');
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); const e2 = []; const out = {};
  try {
    q.on('pageerror', e => e2.push(e.message.slice(0, 200))); await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
    await q.fill('#sr-login-form input[name=email]', 'editor@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_MEMBER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(2500);
    out.dashErr = await q.evaluate(() => /could not load|does not permit/i.test(document.querySelector('.stage')?.innerText || ''));
    // The random tester may have saved a minimized (icon-only) sidebar for this user; submenus only open in the full sidebar.
    if (await q.evaluate(() => document.body.classList.contains('sr-sidebar-collapsed'))) { await q.click('.sidebar .sr-sidebar-toggle[data-tegh-required-sidebar]'); await q.waitForTimeout(1200); }
    const inv = q.locator('aside.sidebar nav .srp-nav-parent[data-srp-label="Inventory"]');
    const state = () => q.evaluate(() => { const l = document.querySelector('aside.sidebar nav .srp-nav-parent[data-srp-label="Inventory"]'); const s = l?.nextElementSibling; return !!s && l.getAttribute('aria-expanded') === 'true' && getComputedStyle(s).display !== 'none'; });
    out.open = [];
    for (let i = 0; i < 2; i++) { if (await inv.getAttribute('aria-expanded') !== 'true') await inv.click(); await q.waitForTimeout(1500); out.open.push(await state()); await q.evaluate(() => TeghPortal.invokeMenuAction('Dashboard', 'Dashboard')).catch(() => {}); await q.waitForTimeout(1500); }
    if (await inv.getAttribute('aria-expanded') !== 'true') await inv.click(); await q.waitForTimeout(600);
    await inv.locator('xpath=following-sibling::*[1]').locator('button').filter({hasText: 'Stock Counts'}).first().click({timeout: 5000}); await q.waitForTimeout(3500);
    out.count = await q.evaluate(() => { const st = document.querySelector('.stage')?.innerText || ''; return {heading: /Stock count/i.test(st), unavailable: /Complete report unavailable/.test(st)}; });
  } finally { await c2.close(); sql(`UPDATE company_members m JOIN users u ON u.id=m.user_id SET m.role='${before || 'viewer'}' WHERE u.email='editor@gate.test' AND m.company_id='${C}'`); }
  return {ok: out.dashErr === false && out.open.length === 2 && out.open.every(Boolean) && out.count?.heading && !out.count.unavailable && !e2.length, info: JSON.stringify({...out, errs: e2})};
});
await t('MR-20', 'Stock keeper sees no company money figures: the workspace and home summary carry no totals, bank lines, invoices, bills or journal lines; trial balance, financial statements, ageing, tax report, payments, journals and accounting notes are refused (the owner still gets them); the dashboard has no money cards and no company feed', async () => {
  const before = sql(`SELECT m.role FROM company_members m JOIN users u ON u.id=m.user_id WHERE u.email='editor@gate.test' AND m.company_id='${C}'`);
  sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'stock_keeper','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='stock_keeper',status='active'`);
  const out = {refused: {}, ownerOk: {}};
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); const e2 = [];
  try {
    sql('DELETE FROM login_attempts');
    const k = new S(); await k.login('editor@gate.test', process.env.GATE_MEMBER_PW); k.cid = C;
    const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = C;
    const w = (await k.call('workspace')).b || {}, ws = (await k.call('workspace/summary')).b || {};
    const figures = (x, acc = []) => { if (Array.isArray(x)) x.forEach(v => figures(v, acc)); else if (x && typeof x === 'object') Object.entries(x).forEach(([key, v]) => { if (/cents/i.test(key) && key !== 'unitPriceCents' && typeof v === 'number' && v !== 0) acc.push(key); else figures(v, acc); }); return acc; };
    out.scope = [w.financialScope, ws.financialScope];
    out.figures = [...figures(w), ...figures(ws)].slice(0, 6);
    out.lists = ['invoices', 'bills', 'expenses', 'bankAccounts', 'bankTransactions', 'ledgerLines', 'manualJournals', 'accounts'].filter(key => (w[key] || []).length);
    for (const r of ['portal/trial-balance', 'portal/financial-report', 'portal/aging', 'operations/tax-report', 'payments', 'advanced', 'accounting-notes']) {
      out.refused[r] = (await k.call(r)).s; out.ownerOk[r] = (await o.call(r)).s;
    }
    q.on('pageerror', e => e2.push(e.message.slice(0, 200))); await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
    await q.fill('#sr-login-form input[name=email]', 'editor@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_MEMBER_PW); await q.click('#sr-login-form button[type=submit]');
    // Watch for the Company feed button from the moment the app starts, not only once at the end: it used to appear while its first request was on the way.
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000});
    out.feedSeen = 0; for (let i = 0; i < 24; i++) { if (await q.evaluate(() => [...document.querySelectorAll('button')].some(x => /Company feed/i.test(x.getAttribute('aria-label') || x.textContent || '') && x.getClientRects().length) || !!document.querySelector('.tf-root:not([hidden])'))) out.feedSeen++; await q.waitForTimeout(250); }
    await q.waitForTimeout(1000);
    out.ui = await q.evaluate(() => ({cards: document.querySelectorAll('.stage [data-dashboard-kpi]').length, stock: !!document.querySelector('.stage [data-r221-stock-home]'),
      feed: [...document.querySelectorAll('button')].some(x => /Company feed/i.test(x.getAttribute('aria-label') || x.textContent || '') && x.getClientRects().length),
      money: /Money in the bank|Profit this year|Customers owe you/.test(document.querySelector('.stage')?.innerText || '')}));
  } finally { await c2.close(); sql(`UPDATE company_members m JOIN users u ON u.id=m.user_id SET m.role='${before || 'viewer'}' WHERE u.email='editor@gate.test' AND m.company_id='${C}'`); }
  const ok = out.scope.every(x => x === 'restricted') && !out.figures.length && !out.lists.length
    && Object.values(out.refused).every(x => x === 403) && Object.values(out.ownerOk).every(x => x === 200)
    && out.ui.cards === 0 && out.ui.stock && !out.ui.feed && !out.feedSeen && !out.ui.money && !e2.length;
  return {ok, info: JSON.stringify({...out, errs: e2})};
});
await t('MR-21', 'Module overview pages (e.g. General Ledger): the option count beside each section heading is readable (it was 8px in a colour close to the card, so it showed as a stray dot) and says how many options there are', async () => {
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true, colorScheme: 'dark'}); const q = await c2.newPage(); const e2 = []; let out = {};
  try {
    q.on('pageerror', e => e2.push(e.message.slice(0, 200))); await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(2500);
    await q.locator('aside.sidebar nav .srp-nav-parent[data-srp-label="General ledger"]').click({timeout: 5000}); await q.waitForTimeout(1500);
    await q.waitForSelector('.r32-module-overview .srp-sites-section-count', {timeout: 15000});
    out = await q.evaluate(() => {
      const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b2] = m.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b2; };
      const bgOf = el => { for (let x = el; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; const a = c.match(/[\d.]+/g)?.map(Number); if (a && (a.length < 4 || a[3] > .5)) return c; } return 'rgb(255,255,255)'; };
      return [...document.querySelectorAll('.r32-module-overview .srp-sites-section-count')].map(el => { const cs = getComputedStyle(el); const l1 = lum(cs.color), l2 = lum(bgOf(el)); return {text: el.textContent.trim(), px: parseFloat(cs.fontSize), contrast: +((Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05)).toFixed(2)}; });
    });
  } finally { await c2.close(); }
  return {ok: out.length > 0 && out.every(x => x.px >= 11 && x.contrast >= 4.5 && /^\d+ options?$/.test(x.text)) && !e2.length, info: JSON.stringify({out, errs: e2})};
});
await t('MR-22', 'Payroll › Pay Runs: the New pay run form uses the page width (period from, to and pay date side by side, starting under the heading) and every field has its own label ("to" was squeezed inline beside a short date box, and the left third was empty)', async () => {
  const PC = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND m.role='owner' AND c.name LIKE 'Setup %' ORDER BY c.created_at DESC LIMIT 1`) || C;
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); const e2 = []; let out = {};
  try {
    q.on('pageerror', e => e2.push(e.message.slice(0, 200))); await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, PC);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(2500);
    await q.evaluate(() => TeghPortal.invokeMenuAction('Payroll', 'Pay Runs')); await q.waitForSelector('[data-wp-run-form] input[name=periodEnd]', {timeout: 20000}); await q.waitForTimeout(1200);
    out = await q.evaluate(() => { const f = document.querySelector('[data-wp-run-form]'), h = f.querySelector('h3').getBoundingClientRect();
      const box = n => { const i = f.querySelector(`[name=${n}]`), l = i.closest('label'); const r = l.getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), label: (l.childNodes[0]?.textContent || '').trim()}; };
      return {headX: Math.round(h.x), freq: box('frequency'), from: box('periodStart'), to: box('periodEnd'), pay: box('payDate')}; });
  } finally { await c2.close(); }
  // R222: "How often" comes first (the period follows from it), then period from and to on the same row.
  const ok = out.from && Math.abs(out.freq.x - out.headX) <= 4 && out.freq.y === out.from.y && out.from.y === out.to.y && out.to.x > out.from.x && /^pay period to/i.test(out.to.label) && /^pay period from/i.test(out.from.label) && !e2.length;
  return {ok, info: JSON.stringify({...out, company: PC, errs: e2})};
});
await t('MR-23', 'Receivables › Receivable Ageing at 1440×900 on a company with foreign-currency invoices: every column, including the outstanding amount, fits on the page without sideways scrolling, and the headings wrap rather than being cut off (the amount column started past the right edge)', async () => {
  const AC = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id JOIN invoices i ON i.company_id=c.id WHERE u.email='owner@gate.test' AND i.currency<>c.currency GROUP BY c.id ORDER BY COUNT(*) DESC LIMIT 1`) || C;
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); const e2 = []; let out = {};
  try {
    q.on('pageerror', e => e2.push(e.message.slice(0, 200))); await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, AC);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(2500);
    await q.evaluate(() => TeghPortal.invokeMenuAction('Receivables', 'Receivable Ageing')); await q.waitForSelector('table.r23-table tbody tr', {timeout: 30000}); await q.waitForTimeout(2500);
    out = await q.evaluate(() => { const t = document.querySelector('table.r23-table'), sc = t.closest('.r23-scroll'), box = sc.getBoundingClientRect();
      const ths = [...t.querySelectorAll('thead th')]; const money = ths.filter(th => th.classList.contains('r23-num') && /outstanding|balance|amount/i.test(th.textContent)); const last = money[money.length - 1];
      const cut = ths.map(th => th.querySelector('.r23-column-sort')).filter(Boolean).filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent.trim());
      return {scrollW: sc.scrollWidth, clientW: sc.clientWidth, amountRight: last ? Math.round(last.getBoundingClientRect().right) : null, boxRight: Math.round(box.right), cut}; });
  } finally { await c2.close(); }
  const ok = out.amountRight !== null && out.scrollW <= out.clientW + 12 && out.amountRight <= out.boxRight && !out.cut.length && !e2.length;
  return {ok, info: JSON.stringify({...out, company: AC, errs: e2})};
});
// ---- R222: the faults a person reported after round 18 (each fails on R221 and passes after the fix) ----
const PA = new S(); await PA.login('owner@gate.test', process.env.GATE_OWNER_PW);
const pco = await PA.call('companies', {method: 'POST', company: false, json: {name: 'MR Payroll ' + Date.now().toString(36), country: 'Canada', province: 'ON', businessType: 'corporation', taxRegistered: false, taxNumber: '', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}});
PA.cid = pco.b?.company?.id || pco.b?.id;
const PP = (r, j) => PA.call('world-payroll/' + r, {method: 'POST', json: j});
await t('MR-24', 'Sign-in: after Sign in the sign-in page stays visible under the opening cover while the cover fades in (it flashed to a white screen and then snapped to the workspace)', async () => {
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); let out = {};
  try {
    await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
    await q.evaluate(() => { window.__frames = []; const tick = () => { const h = document.documentElement, g = document.querySelector('.sr-gate'), l = document.getElementById('sr-session-loader'); window.__frames.push({pending: h.classList.contains('sr-gate-session-pending'), gate: g ? getComputedStyle(g).display : '', loader: l ? getComputedStyle(l).display : '', op: l ? +getComputedStyle(l).opacity : 0}); if (window.__frames.length < 400) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await q.click('#sr-login-form button[type=submit]'); await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(800);
    const f = await q.evaluate(() => window.__frames);
    const pend = f.filter(x => x.pending && x.loader !== 'none');
    out = {frames: f.length, pending: pend.length, gateHiddenWhileCoverFaint: pend.filter(x => x.gate === 'none' && x.op < 0.6).length, firstOp: pend[0]?.op, jumps: f.filter((x, i) => i && x.loader !== 'none' && f[i - 1].loader === 'none' && x.op > 0.9 && f[i - 1].gate !== 'none').length};
  } finally { await c2.close(); }
  return {ok: out.pending > 0 && out.gateHiddenWhileCoverFaint === 0 && out.firstOp < 0.5 && out.jumps === 0, info: JSON.stringify(out)};
});
await t('MR-25', 'Payroll: a monthly pay run for 1-15 Dec is refused (the period must match the frequency; it was created)', async () => {
  await PP('employees', {employeeNumber: 'M-1', name: 'Mona Test', payBasis: 'salary', payFrequency: 'monthly', rateCents: 6000000, structure: []});
  const r = await PP('runs', {periodStart: '2026-12-01', periodEnd: '2026-12-15', payDate: '2026-12-15', frequency: 'monthly'});
  const ok2 = await PP('runs', {periodStart: '2026-11-01', periodEnd: '2026-11-30', payDate: '2026-11-30', frequency: 'monthly'});
  return {ok: r.s === 422 && r.b?.code === 'world_payroll_period_frequency' && ok2.s === 201, info: JSON.stringify([r.s, r.b?.code, r.b?.error, ok2.s])};
});
await t('MR-26', 'Payroll: pay components have a category, an expense reimbursement is not taxable, and a component can be a percentage of another (all were ignored)', async () => {
  const reg = (await PA.call('world-payroll/workspace')).b.payroll.components.find(c => c.category === 'regular');
  const a = await PP('components', {kind: 'earning', category: 'allowance', name: 'Car allowance', method: 'percent', percent: 5, base: reg?.id});
  const r = await PP('components', {kind: 'earning', category: 'reimbursement', name: 'Mileage', taxable: true, method: 'fixed', amountCents: 5000});
  const ws = (await PA.call('world-payroll/workspace')).b.payroll; const car = ws.components.find(c => c.name === 'Car allowance'), mil = ws.components.find(c => c.name === 'Mileage');
  return {ok: !!reg && a.s === 201 && car?.method === 'percent' && car?.percent === 5 && car?.base === reg.id && mil?.category === 'reimbursement' && mil?.taxable === false, info: JSON.stringify({reg: reg?.name, car, mil: mil && {category: mil.category, taxable: mil.taxable}})};
});
await t('MR-27', 'Payroll: a pay change has an effective date and keeps the earlier version in the history and the audit trail (it overwrote the record)', async () => {
  const ws = (await PA.call('world-payroll/workspace')).b.payroll; const e = ws.employees.find(x => x.name === 'Mona Test');
  const r = await PP('employees', {id: e.id, employeeNumber: e.employeeNumber, name: e.name, payBasis: 'salary', payFrequency: 'monthly', rateCents: 6600000, structure: e.structure, effectiveFrom: '2026-12-01', reason: 'Raise', requireEffectiveDate: true});
  const e2 = (await PA.call('world-payroll/workspace')).b.payroll.employees.find(x => x.id === e.id);
  const aud = sql(`SELECT COUNT(*) FROM audit_log WHERE company_id='${PA.cid}' AND action='payroll.employee.changed'`);
  return {ok: r.s === 201 && e2?.history?.length === 2 && e2.history[0].effectiveFrom === '2026-12-01' && e2.history[1].data.rateCents === 6000000 && Number(aud) === 1, info: JSON.stringify({s: r.s, history: e2?.history?.map(h => [h.effectiveFrom, h.data?.rateCents]), aud})};
});
await t('MR-28', 'Payroll: in a draft pay run regular pay can be overridden and a percentage based on it follows (amounts could only be typed as fixed figures)', async () => {
  const run = (await PA.call('world-payroll/workspace')).b.payroll.runs.find(r => r.periodStart === '2026-11-01');
  const ws = (await PA.call('world-payroll/workspace')).b.payroll; const reg = ws.components.find(c => c.category === 'regular'), car = ws.components.find(c => c.name === 'Car allowance');
  const e = run.employees[0]; const lines = e.lines.map(l => l.componentId === reg.id ? {...l, amountCents: 400000, overridden: true} : l);
  if (!lines.some(l => l.componentId === car.id)) lines.push({componentId: car.id, amountCents: 0});
  await PP('runs', {runId: run.id, employees: [{employeeId: e.employeeId, lines}]});
  const r2 = (await PA.call('world-payroll/workspace')).b.payroll.runs.find(r => r.id === run.id); const l2 = r2.employees[0].lines;
  const regL = l2.find(l => l.componentId === reg.id), carL = l2.find(l => l.componentId === car.id);
  return {ok: regL?.amountCents === 400000 && regL?.overridden === true && carL?.amountCents === 20000, info: JSON.stringify({reg: regL, car: carL})};
});
await t('MR-29', 'Payroll Set-up: after Add employee saves, the form closes and Add employee opens a blank New employee form (it stayed on the saved employee with Save / New employee)', async () => {
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); let out = {};
  try {
    await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, PA.cid);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(2000);
    await q.evaluate(() => TeghPortal.invokeMenuAction('Payroll', 'Payroll Set-up')); await q.waitForTimeout(2500);
    const addBtn = q.locator('[data-wp-add-employee], [data-wp-employee-form] button[type=submit]').first();
    if (await q.locator('[data-wp-add-employee]').count()) await q.click('[data-wp-add-employee]'); await q.waitForTimeout(500);
    const f = q.locator('[data-wp-employee-form]'); await f.locator('input[name=employeeNumber]').fill('M-9'); await f.locator('input[name=name]').fill('Nora New');
    if (await f.locator('input[name=rate]').count()) await f.locator('input[name=rate]').fill('50000');
    await f.locator('input[name=effectiveFrom]').fill('2026-01-01'); // R223: the hire date is chosen
    await f.locator('button[type=submit]').click(); await q.waitForTimeout(2000);
    const afterSave = await q.evaluate(() => { const g = document.querySelector('[data-wp-employee-form]'); return g ? {open: true, name: g.querySelector('[name=name]')?.value, title: g.querySelector('h3')?.textContent} : {open: false}; });
    if (await q.locator('[data-wp-add-employee]').count()) await q.click('[data-wp-add-employee]'); else await q.locator('[data-wp-new]').click().catch(() => {}); await q.waitForTimeout(500);
    const again = await q.evaluate(() => { const g = document.querySelector('[data-wp-employee-form]'); return g ? {name: g.querySelector('[name=name]')?.value, title: g.querySelector('h3')?.textContent} : null; });
    out = {afterSave, again}; void addBtn;
  } finally { await c2.close(); }
  return {ok: !out.afterSave.open && out.again && out.again.name === '' && /new employee/i.test(out.again.title), info: JSON.stringify(out)};
});
await t('MR-30', 'Payroll and Inventory pages have no tab strip repeating the sidebar menu, and Inventory › Stocked Items can add a product or service', async () => {
  const out = {};
  for (const [m, i] of [['Payroll', 'Pay Runs'], ['Payroll', 'Payroll Set-up'], ['Inventory', 'Stocked Items']]) {
    await p.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [m, i]); await p.waitForTimeout(2800);
    out[i] = await p.evaluate(() => [...document.querySelectorAll('.stage [role=tablist]')].filter(t => t.getBoundingClientRect().width > 0).map(t => t.textContent.trim().slice(0, 60)));
  }
  out.addProduct = await p.locator('.stage [data-inv-new]').count();
  return {ok: !out['Pay Runs'].length && !out['Payroll Set-up'].length && !out['Stocked Items'].length && out.addProduct === 1, info: JSON.stringify(out)};
});
await t('MR-31', 'A United Kingdom company shows no Canadian tax or reporting terms: the dashboard brief, Expense Register, Report Builder, Product Activity, Recurring and the Reports list (GST/HST, PST, GIFI and ASPE were shown)', async () => {
  const {premiumReview} = await import('../coverage/premium.mjs');
  const UK = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id LEFT JOIN invoices i ON i.company_id=c.id WHERE u.email='owner@gate.test' AND c.country='United Kingdom' GROUP BY c.id ORDER BY COUNT(i.id) DESC, c.created_at DESC LIMIT 1`);
  const c2 = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const q = await c2.newPage(); const out = {};
  try {
    await q.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
    await q.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
    await q.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, UK);
    await q.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await q.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await q.click('#sr-login-form button[type=submit]');
    await q.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await q.waitForTimeout(4000);
    out.Dashboard = (await q.evaluate(premiumReview, {country: 'United Kingdom'})).issues.filter(i => i.kind === 'wrong country wording').map(i => i.detail.slice(0, 90));
    for (const [m, i] of [['Reports', 'Expense Register'], ['Reports', 'Report Builder'], ['Inventory', 'Product Activity'], ['Advanced accounting', 'Recurring']]) {
      await q.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [m, i]); await q.waitForTimeout(4500);
      out[i] = (await q.evaluate(premiumReview, {country: 'United Kingdom'})).issues.filter(x => x.kind === 'wrong country wording').map(x => x.detail.slice(0, 90));
    }
    out.reportsMenu = await q.evaluate(() => [...document.querySelectorAll('aside.sidebar button,aside.sidebar a')].map(b => b.textContent.trim()).filter(t => /GST\/HST|GIFI/.test(t)));
  } finally { await c2.close(); }
  return {ok: !!UK && Object.entries(out).every(([, v]) => !v.length), info: JSON.stringify({UK, ...out})};
});
await t('MR-32', 'Products and Services: after saving an item, New item is still on the page and opens a blank form (the button disappeared after the first save)', async () => {
  await p.evaluate(() => TeghPortal.invokeMenuAction('Receivables', 'Products and Services')); await p.waitForTimeout(3000);
  await p.locator('[data-r22-new-item]').first().click(); await p.waitForTimeout(500);
  const f = p.locator('#srp-product-form'); await f.locator('[name=name]').fill('MR32 ' + Date.now().toString(36)); await f.locator('[name=unitPrice]').fill('7'); await f.locator('button[type=submit]').click(); await p.waitForTimeout(2500);
  const vis = await p.locator('[data-r22-new-item]').first().isVisible().catch(() => false);
  if (vis) { await p.locator('[data-r22-new-item]').first().click(); await p.waitForTimeout(500); }
  const name = vis ? await f.locator('[name=name]').inputValue() : null;
  return {ok: vis && name === '', info: JSON.stringify({vis, name})};
});
await b.close();
save('monkey-regress.json');
