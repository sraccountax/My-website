// Owed Stage A L3 check: Site & Release Settings and Account & Access cards (inline --srp-col widths) at 390 and 1440 px on gate2.
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, outDir] = process.argv.slice(2); const B = 'https://gate.test:8445'; fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const res = {};
for (const W of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width: W, height: W < 600 ? 844 : 900 }, ignoreHTTPSErrors: true, ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
  if (process.env.CSS_DIR) await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => { const f = `${process.env.CSS_DIR}/${new URL(route.request().url()).pathname.split('/').pop()}`; return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : route.continue(); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 120)));
  await p.goto(B + '/app.html');
  await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
  await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
  await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); }, cid);
  await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
  for (const [name, fn] of [['site-release', 'openSiteReleaseSettings'], ['account-access', 'openUsers']]) {
    await p.evaluate(f => (TeghPortal[f] ? TeghPortal[f]() : TeghPortal.openRoute?.(f)), fn); await p.waitForTimeout(4000);
    const m = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].pop(); const grid = pg?.querySelector('.srp-grid'); const gw = grid?.getBoundingClientRect().width || 0;
      const cards = [...(pg?.querySelectorAll('.srp-card[style*="--srp-col"]') || [])].filter(c => c.offsetParent);
      return { page: pg?.dataset.srpPage, grid: Math.round(gw), over: document.documentElement.scrollWidth > innerWidth + 1,
        cards: cards.map(c => ({ col: getComputedStyle(c).gridColumnStart + '/' + getComputedStyle(c).gridColumnEnd, w: Math.round(c.getBoundingClientRect().width), clip: c.scrollWidth > c.clientWidth + 2 })) }; });
    await p.screenshot({ path: `${outDir}/${name}-${W}.png` }); res[`${name}-${W}`] = { ...m, errs: [...errs] };
  }
  await ctx.close();
}
await b.close(); fs.writeFileSync(`${outDir}/cards.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
