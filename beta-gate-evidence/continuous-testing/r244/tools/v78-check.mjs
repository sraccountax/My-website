// V-78 check: every sidebar item in a menu opens and is marked as the current page. usage: node v78-check.mjs <cid> <menu.json> <guided|full> [assetDir: files in it are served in place of /assets/<name>]
import fs from 'fs'; import { execSync } from 'child_process';
import { openItem } from '/srv/gate/t/open-item.mjs';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const [cid, menuFile, mode, dir] = process.argv.slice(2), B = 'https://gate.test:8445';
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => typeof a === 'string');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
if (dir) await ctx.route(/\/assets\/[^/?]+\.js(\?|$)/, r => { const f = `${dir}/${new URL(r.request().url()).pathname.split('/').pop()}`; return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) }) : r.continue(); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
const uid = execSync(`mysql -N -e "SELECT id FROM tegh_gate2.users WHERE email='owner@gate.test'"`).toString().trim();
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [cid, `tegh-experience-mode-v2:${uid}:${cid}`, mode === 'guided' ? 'owner' : 'accountant']);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await p.waitForTimeout(1500);
const got = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode); if ((mode === 'guided') !== (got === 'guided')) { console.log('mode not applied', got); process.exit(3); }
let ok = 0; const bad = [];
for (const [m, a] of menu) {
  const r = await openItem(p, m, a).catch(e => false); await p.waitForTimeout(900);
  const st = await p.evaluate(name => { const cur = [...document.querySelectorAll('aside.sidebar [aria-current="page"]')].map(b => b.textContent.trim().replace(/\s+/g, ' ')); const loc = [...document.querySelectorAll('aside.sidebar [aria-current="location"]')].map(b => b.dataset.srpLabel); const sub = [...document.querySelectorAll('aside.sidebar .srp-subnav button')]; const act = sub.filter(b => b.classList.contains('active')).map(b => b.textContent.trim().replace(/\s+/g, ' ')); const white = sub.filter(b => getComputedStyle(b).borderLeftColor === 'rgb(255, 255, 255)').map(b => b.textContent.trim()); return { cur, loc, act, white }; }, a);
  // V-80: the white-bar item ('.active') must be the clicked item too, and no other item may show the white bar.
  if (r && st.cur.filter(x => x === a).length === 1 && st.cur.length <= 2 && st.act.every(x => x === a) && !st.white.length) ok++; else bad.push(`${m} › ${a}: opened=${r} current=${JSON.stringify(st.cur)} active=${JSON.stringify(st.act)} white=${JSON.stringify(st.white)} parent=${JSON.stringify(st.loc)}`);
}
console.log(JSON.stringify({ mode, items: menu.length, ok, bad: bad.length, pageErrors: errs.length }));
bad.slice(0, 15).forEach(x => console.log(' - ' + x)); errs.slice(0, 5).forEach(x => console.log(' ! ' + x));
await b.close();
