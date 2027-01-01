// V-89 UI proof on gate2: open the 42,900-invoice company, the Invoices list, and a customer credit note that returns
// items from an invoice (its lines load on demand). JS_DIR serves candidate scripts without touching the server.
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, outDir] = process.argv.slice(2); const B = 'https://gate.test:8445'; fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
const shift = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (shift > 0) { await ctx.clock.install({ time: Date.now() - shift }); await ctx.clock.resume(); }
if (process.env.JS_DIR) await ctx.route(/\/assets\/[^/?]+\.js(\?|$)/, route => { const f = `${process.env.JS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`; return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) }) : route.continue(); });
const p = await ctx.newPage(); const errs = [], bad = []; p.on('pageerror', e => errs.push(e.message.slice(0, 160)));
p.on('response', r => { if (/\/api\//.test(r.url()) && r.status() >= 500) bad.push(r.status() + ' ' + r.url().replace(B, '').slice(0, 80)); });
const out = {}; const t0 = Date.now(); const lap = k => { out[k] = Date.now() - t0; };
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 90000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
const t1 = Date.now(); await p.goto(B + '/app.html');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar') && !document.querySelector('[aria-busy="true"]'), null, { timeout: 120000 });
out.openCompanyMs = Date.now() - t1; await p.waitForTimeout(2000); await p.screenshot({ path: `${outDir}/home.png` });
out.company = await p.evaluate(() => document.querySelector('.book-context, .srp-company-menu')?.textContent?.trim().slice(0, 60));
let t = Date.now(); await p.evaluate(() => TeghPortal.invokeMenuAction('Receivables', 'Invoice Register'));
await p.waitForFunction(() => [...document.querySelectorAll('.srp-page')].pop()?.querySelector('table tbody tr'), null, { timeout: 120000 }).catch(() => {});
out.invoicesMs = Date.now() - t; out.invoiceRowsText = await p.evaluate(() => ([...document.querySelectorAll('.srp-page')].pop()?.innerText.match(/of [\d,]+/) || [''])[0]);
await p.screenshot({ path: `${outDir}/invoices.png` });
const inv = await p.evaluate(async () => { const w = await (await fetch('/api/workspace', { headers: { 'X-Company-Id': localStorage.getItem('sr-accountax-company') } })).json(); const x = (w.invoices || []).find(i => i.status === 'sent' && !i.isOpeningDocument); return x ? { id: x.id, number: x.number } : null; });
out.source = inv?.number; t = Date.now();
await p.evaluate(id => TeghPortal.openDocumentEditor('customer', { kind: 'credit', sourceId: id }), inv.id);
await p.waitForSelector('[data-r151-return]:not([hidden])', { timeout: 60000 }).catch(() => {});
out.returnButtonMs = Date.now() - t; out.returnButton = await p.locator('[data-r151-return]:not([hidden])').count();
out.returnButtonText = out.returnButton ? (await p.locator('[data-r151-return]').textContent()).trim() : '';
if (out.returnButton) { const before = await p.locator('tr[data-r151-line]').count(); await p.click('[data-r151-return]'); await p.waitForTimeout(800); out.linesBefore = before; out.linesAfter = await p.locator('tr[data-r151-line]').count(); }
await p.screenshot({ path: `${outDir}/credit-note.png` });
out.heapMB = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
out.pageErrors = errs; out.serverErrors = bad; out.totalMs = Date.now() - t0;
fs.writeFileSync(`${outDir}/ui.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
await b.close();
