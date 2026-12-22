// Reproductions of bugs found by the random-user tester, kept so each fix stays fixed.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql, rec, save} from '../lib.mjs';
const A = 'MONKEY-REG';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 500)); } };
const C = sql(`SELECT id FROM companies WHERE name LIKE 'Monkey %' ORDER BY created_at DESC LIMIT 1`);
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true}); const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message.slice(0, 200)));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', 'Gate!Owner#2026pw'); await p.click('#sr-login-form button[type=submit]');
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
  const {S} = await import('../lib.mjs'); const o = new S(); await o.login('owner@gate.test', 'Gate!Owner#2026pw'); o.cid = C;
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
await b.close();
save('monkey-regress.json');
