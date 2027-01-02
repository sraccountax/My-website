// Q8: axe-core accessibility check (WCAG 2.0/2.1 A and AA) of every menu screen on gate2, at 1440 px, light theme.
// usage: node q8-axe.mjs <companyId> <menu.json> <out.json>   (needs . /srv/gate/t/gate2-env.sh for the MFA code)
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, outFile] = process.argv.slice(2);
const B = 'https://gate.test:8445', axe = fs.readFileSync('/srv/gate/tools-q/node_modules/axe-core/axe.min.js', 'utf8');
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const label = a => typeof a === 'object' ? (a.tab ? a.tab + ' › ' : '') + String(a.card).replace(/([a-z])([A-Z])/, '$1 ¦ $2').split(' ¦ ')[0] : a;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const W = +(process.env.WIDTH || 1440), H = W < 600 ? 844 : 900;
const ctx = await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, bypassCSP: true, colorScheme: process.env.SCHEME || 'light', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
if (process.env.CSS_DIR) await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => { // candidate style sheets, served without touching the server
  const f = `${process.env.CSS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : route.continue();
});
if (process.env.APP_HTML) await ctx.route(/\/app\.html(\?|$)/, route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.APP_HTML) })); // candidate app.html (its inline <style>), served without touching the server
const p = await ctx.newPage();
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.waitForTimeout(1500);
const rules = {}, screens = [];
for (const [m, a] of menu) {
  const ok = await openItem(p, m, a).catch(() => false);
  if (!ok) { screens.push({ where: `${m} › ${label(a)}`, skipped: true }); continue; }
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(400);
  if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ content: axe });
  const r = await p.evaluate(async () => {
    const res = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
    return res.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
  });
  screens.push({ where: `${m} › ${label(a)}`, violations: r });
  for (const v of r) { const x = rules[v.id] ??= { impact: v.impact, help: v.help, screens: 0, nodes: 0, examples: [] }; x.screens++; x.nodes += v.nodes; if (x.examples.length < 5) x.examples.push(`${m} › ${a}: ${v.sample[0]}`); }
}
fs.writeFileSync(outFile, JSON.stringify({ company: cid, screens: screens.length, rules, perScreen: screens }, null, 1));
console.log(`${screens.length} screens; rules violated: ${Object.keys(rules).length}`);
for (const [id, x] of Object.entries(rules).sort((a, b) => b[1].nodes - a[1].nodes)) console.log(`${x.impact}\t${id}\t${x.screens} screens\t${x.nodes} elements\t${x.help}`);
await b.close();
