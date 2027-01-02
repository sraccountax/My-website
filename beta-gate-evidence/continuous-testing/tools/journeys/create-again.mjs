// R222 premium journey: "add one, then add another". For each create screen a bookkeeper uses in a row, save a record,
// open the create screen again the way a person does (the menu item or the screen's own New button) and check the form
// is blank and titled for a new record, not still showing the saved one. Usage: node create-again.mjs <company> -> JSON
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from '../lib.mjs';
const [C, OUT = '/srv/gate/journeys/out'] = process.argv.slice(2);
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p = await (await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true})).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200))); p.on('dialog', d => d.accept().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const tag = Date.now().toString(36);
const menu = async (m, i) => { await p.evaluate(([m, i]) => TeghPortal.invokeMenuAction(m, i), [m, i]); await p.waitForTimeout(2500); };
const formState = sel => p.evaluate(sel => { const f = document.querySelector(sel); if (!f || !f.offsetParent) return null; const h = f.closest('section,.srp-card,form')?.querySelector('h2,h3') || document.querySelector('.srp-page-head h1'); return {name: f.querySelector('[name=name]')?.value ?? null, title: (h?.textContent || '').trim(), id: f.querySelector('[name=id]')?.value || ''}; }, sel);
// Customers and vendors: Create Customer / Create Vendor, save, then the same menu item again.
for (const [mod, item, kind] of [['Receivables', 'Create Customer', 'customer'], ['Payables', 'Create Vendor', 'vendor']]) {
  await menu(mod, item); const sel = '.stage form:has([name="paymentTerms"])';
  const f = p.locator(sel).first(); const name = `Again ${kind} ${tag}`;
  await f.locator('[name="name"]').fill(name); const email = f.locator('[name="email"]'); if (await email.count()) await email.fill(`${kind}.${tag}@example.test`);
  for (const pn of ['province', 'billingProvince', 'region']) { const ps = f.locator(`select[name="${pn}"]`); if (await ps.count() && await ps.isVisible()) { const opts = await ps.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean)); if (opts.length) await ps.selectOption(opts.includes('ON') ? 'ON' : opts[0]); } }
  await f.locator('button[type=submit]').first().click(); await p.waitForTimeout(2500); await p.screenshot({path: `${OUT}/ca-${kind}-after.png`, fullPage: true});
  const toastMsg = await p.evaluate(() => [...document.querySelectorAll('.srp-toast')].map(t => t.innerText.replace(/\s+/g, ' ')).join(' | '));
  const saved = Number(sql(`SELECT COUNT(*) FROM ${kind}s WHERE company_id='${C}' AND name='${name}'`));
  await menu(mod, item); const again = await formState(sel);
  rec(`CA-${kind}`, `${item}: after saving, ${item} opens a blank form for the next ${kind}`, saved === 1 && again && again.name === '' && !again.id, JSON.stringify({saved, again, toastMsg}));
}
// Products and services: Save item, then New item.
await menu('Receivables', 'Products and Services');
const newBtn = p.locator('[data-r22-new-item]'); await newBtn.click(); await p.waitForTimeout(500);
const pf = p.locator('#srp-product-form'); const pname = 'Again item ' + tag;
await pf.locator('[name=name]').fill(pname); await pf.locator('[name=unitPrice]').fill('10'); await pf.locator('button[type=submit]').click(); await p.waitForTimeout(2500);
const psaved = Number(sql(`SELECT COUNT(*) FROM products_services WHERE company_id='${C}' AND name='${pname}'`));
await p.screenshot({path: `${OUT}/ca-product-after.png`, fullPage: true}); const newVis = await p.locator('[data-r22-new-item]').isVisible().catch(() => false); if (newVis) await p.locator('[data-r22-new-item]').click(); await p.waitForTimeout(500);
const pagain = await formState('#srp-product-form');
rec('CA-product', 'Products and Services: after saving an item, New item opens a blank form', psaved === 1 && pagain && pagain.name === '' && !pagain.id, JSON.stringify({psaved, pagain, newVis}));
rec('CA-JS', 'No browser errors', !errs.length, JSON.stringify(errs));
await p.screenshot({path: `${OUT}/create-again.png`}).catch(() => {});
await b.close();
console.log(JSON.stringify({checks: res.length, fail: res.filter(r => !r.ok).map(r => r.id), all: res}));
