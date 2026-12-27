// P3.3 proof: final markup of every form label (after all post-draw passes) on every menu screen, to compare two builds.
// usage: node p33-dom.mjs <companyId> <menu.json> <out.json>    (WIDTH env)
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, outFile] = process.argv.slice(2), B = 'https://gate.test:8445', W = +(process.env.WIDTH || 1440);
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const p = await (await b.newContext({ viewport: { width: W, height: W < 600 ? 844 : 900 }, ignoreHTTPSErrors: true })).newPage();
const errors = []; p.on('pageerror', e => errors.push(e.message));
await p.goto(B + '/app.html'); await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await p.waitForTimeout(1500);
const out = {};
for (const [m, a] of menu) {
  if (!(await openItem(p, m, a).catch(() => false))) { out[`${m} › ${a}`] = 'NOT OPENED'; continue; }
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1500);
  out[`${m} › ${a}`] = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return [...pg.querySelectorAll('label')].filter(l => l.querySelector('input,select,textarea')).map(l => { const c = l.cloneNode(true); c.querySelectorAll('option').forEach(o => o.remove()); c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); c.removeAttribute('for'); c.querySelectorAll('input,select,textarea').forEach(e => { e.removeAttribute('value'); e.removeAttribute('data-srp-match-picker'); }); return c.outerHTML.replace(/\s+/g, ' '); }); });
}
fs.writeFileSync(outFile, JSON.stringify({ errors, screens: out }, null, 1));
console.log(`${Object.keys(out).length} screens, ${Object.values(out).reduce((n, x) => n + x.length, 0)} labels, ${errors.length} page errors`);
await b.close();
