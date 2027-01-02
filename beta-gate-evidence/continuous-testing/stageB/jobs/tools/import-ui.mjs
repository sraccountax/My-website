// Stage B (V-96) browser check on gate2: a 350-customer import through the Data Import screen commits in batches with
// progress on the button, and a part-way import is offered Continue on the Data Import screen.
// usage: JS_DIR=<dir with candidate tegh-portal-v5990.js> node import-ui.mjs <company id> <out dir>
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, outDir] = process.argv.slice(2); const B = 'https://gate.test:8445'; fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
const shift = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (shift > 0) { await ctx.clock.install({ time: Date.now() - shift }); await ctx.clock.resume(); }
if (process.env.JS_DIR) await ctx.route(/\/assets\/[^/?]+\.js(\?|$)/, route => { const f = `${process.env.JS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`; return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) }) : route.continue(); });
const p = await ctx.newPage(); const errs = [], bad = [], commits = []; p.on('pageerror', e => errs.push(e.message.slice(0, 160)));
p.on('response', r => { if (/\/api\//.test(r.url()) && r.status() >= 500) bad.push(r.status() + ' ' + r.url().replace(B, '').slice(0, 80)); if (/data-imports(%2F|\/)commit/.test(r.url())) commits.push(r.status()); });
p.on('dialog', d => d.accept());
const out = { company: cid };
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 90000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar') && !document.querySelector('[aria-busy="true"]'), null, { timeout: 120000 });

// 1. 350 customers through the screen: 4 batches, progress shown on the dialog button, then Import Completed.
const tag = Date.now().toString(36), file = `${outDir}/customers-${tag}.csv`;
fs.writeFileSync(file, 'Customer Name,Email,Country,Province\n' + Array.from({ length: 350 }, (_, i) => `UI Batch ${tag} ${i},,Canada,ON`).join('\n') + '\n');
await p.evaluate(() => TeghPortal.openDataImport('customers')); await p.waitForSelector('[data-import-form]', { timeout: 30000 });
await p.setInputFiles('[data-import-file]', file); await p.click('[data-import-form] button[type=submit]');
await p.waitForSelector('[data-import-verification-continue]', { timeout: 60000 });
const labels = new Set(); const watch = setInterval(async () => { try { const t = await p.textContent('[data-import-verification-continue]', { timeout: 200 }); if (t) labels.add(t.trim()); } catch {} }, 50);
let shot = false; p.on('response', async r => { if (!shot && /data-imports(%2F|\/)commit/.test(r.url()) && r.status() === 202) { shot = true; await p.waitForTimeout(30); await p.screenshot({ path: `${outDir}/progress.png` }).catch(() => {}); } });
const t0 = Date.now(); await p.click('[data-import-verification-continue]');
// the screen opens the customer register straight after the import, so wait for the final commit answer and the toast
for (let i = 0; i < 1200 && !commits.includes(201) && !commits.some(s => s >= 400); i++) await p.waitForTimeout(100); clearInterval(watch);
out.importMs = Date.now() - t0; out.commitStatuses = [...commits]; out.progressLabels = [...labels].filter(x => /Importing/.test(x));
await p.waitForTimeout(1500); out.completedText = (await p.evaluate(() => [...document.querySelectorAll('.srp-toast, [role=status], [role=alert]')].map(n => n.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | '))).slice(0, 300);
await p.screenshot({ path: `${outDir}/completed.png` });

// 2. A part-way import (2 of 3 batches) is offered on the Data Import screen; Continue finishes it.
const part = await p.evaluate(async ({ tag }) => {
  const h = { 'Content-Type': 'application/json', 'X-Company-Id': localStorage.getItem('sr-accountax-company'), 'X-CSRF-Token': (await (await fetch('/api/auth/me')).json()).csrfToken };
  const rows = Array.from({ length: 250 }, (_, i) => ({ customerName: `UI Resume ${tag} ${i}`, email: '', country: 'Canada', province: 'ON' }));
  const v = await (await fetch('/api/data-imports/validate', { method: 'POST', headers: h, body: JSON.stringify({ importType: 'customers', filename: 'resume.csv', rows }) })).json();
  const keys = (v.records || []).filter(r => r.eligible).map(r => r.key);
  const c = await fetch('/api/data-imports/commit', { method: 'POST', headers: h, body: JSON.stringify({ previewId: v.previewId, selectedKeys: keys }) });
  return { validated: keys.length, first: c.status, body: await c.json() };
}, { tag });
out.partWay = { validated: part.validated, first: part.first, done: part.body?.done, total: part.body?.total };
await p.evaluate(() => TeghPortal.openDataImport('customers')); await p.waitForSelector('[data-imports-in-progress]', { timeout: 30000 }).catch(() => {});
out.noticeText = (await p.textContent('[data-imports-in-progress]').catch(() => ''))?.replace(/\s+/g, ' ').trim();
await p.screenshot({ path: `${outDir}/in-progress.png` });
if (out.noticeText) { await p.click('[data-continue-import]'); await p.waitForFunction(() => !document.querySelector('[data-imports-in-progress]'), null, { timeout: 60000 }).catch(() => {}); }
out.noticeGone = !(await p.$('[data-imports-in-progress]'));
out.pageErrors = errs; out.serverErrors = bad;
fs.writeFileSync(`${outDir}/ui.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
await b.close();
