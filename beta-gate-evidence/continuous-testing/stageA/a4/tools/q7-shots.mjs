// Q7: screenshot every menu screen on gate2 (same data, same clock) so two portal builds can be compared pixel by pixel.
// usage: . gate2-env.sh; . test-creds.env; node q7-shots.mjs <companyId> <menu.json> <outDir> [light|dark] [width]
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, outDir, scheme = 'light', width = '1440'] = process.argv.slice(2);
const B = 'https://gate.test:8445', W = +width, H = W < 600 ? 844 : 900;
fs.mkdirSync(outDir, { recursive: true });
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const label = a => typeof a === 'object' ? (a.tab ? a.tab + ' › ' : '') + String(a.card).replace(/([a-z])([A-Z])/, '$1 ¦ $2').split(' ¦ ')[0] : a;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1', '--font-render-hinting=none', '--disable-lcd-text'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, colorScheme: scheme, reducedMotion: 'reduce', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
if (process.env.CSS_DIR) await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => { // candidate style sheets, served without touching the server
  const f = `${process.env.CSS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : route.continue();
});
if (process.env.JS_DIR) await ctx.route(/\/assets\/[^/?]+\.js(\?|$)/, route => { // candidate scripts (bug-fix copies), served without touching the server
  const f = `${process.env.JS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) }) : route.continue();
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
// freeze what changes between two openings of the same screen: caret, animations, relative times
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
const list = [];
for (const [i, [m, a]] of menu.entries()) {
  const name = `${String(i).padStart(3, '0')}-${(m + '-' + a).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 60)}.png`;
  await p.evaluate(() => document.querySelectorAll('.srp-page').forEach(pg => pg.dataset.q7old = '1'));
  if (!(await openItem(p, m, a).catch(() => false))) { list.push({ name, where: `${m} › ${label(a)}`, skipped: true, reason: 'item did not open' }); continue; }
  await p.waitForFunction(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); return pg && !pg.querySelector('[aria-busy=true],.srp-loading,.srp-report-loading') && !/Loading…/.test(pg.innerText) }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(700);
  await p.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  // G-34: a field can take focus after the screen settles (Upload Statement); clear focus again just before the picture
  await p.waitForTimeout(300); await p.evaluate(() => document.activeElement?.blur?.());
  await p.screenshot({ path: `${outDir}/${name}`, fullPage: false });
  list.push({ name, where: `${m} › ${label(a)}` });
}
fs.writeFileSync(`${outDir}/index.json`, JSON.stringify(list, null, 1));
console.log(`${list.length} screens to ${outDir}`);
await b.close();
