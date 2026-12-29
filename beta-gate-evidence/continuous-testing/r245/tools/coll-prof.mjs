// V-78 check: every sidebar item in a menu opens and is marked as the current page. usage: node v78-check.mjs <cid> <menu.json> <guided|full> [assetDir: files in it are served in place of /assets/<name>]
import fs from 'fs'; import { execSync } from 'child_process';
import { openItem } from '/srv/gate/t/open-item.mjs';
const { chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const [cid, menuFile, mode] = process.argv.slice(2), dir = process.env.ASSETDIR, B = 'https://gate.test:8445';
const menu=[];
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

// usage: node v80-trace.mjs <cid> /dev/null full <menu> <first item> <second item> [repeats] [width]
const [, , , MENU = 'Payables', A1 = 'Vendors', A2 = 'Create Vendor', N = '8', WD = '1920'] = process.argv.slice(2);
await p.setViewportSize({width: +WD, height: 900});
await p.setViewportSize({ width: 390, height: 844 });
const cdp = await ctx.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await p.evaluate(() => TeghPortal.openDashboard?.()).catch(() => {}); await p.waitForTimeout(1500);
await cdp.send('Profiler.start'); const t0 = Date.now();
await openItem(p, 'Advanced accounting', { card: 'Collections', tab: null });
await p.waitForFunction(() => { const pg = document.querySelector('.srp-page'); return pg && /collections/.test(pg.dataset.srpPage) && !document.querySelector('[aria-busy="true"],.rb-loading,.srp-loading,.skeleton'); }, null, { timeout: 60000, polling: 50 });
const { profile } = await cdp.send('Profiler.stop'); console.log('settled', Date.now() - t0);
const byId = new Map(profile.nodes.map(n => [n.id, n])); const self = new Map(); const dt = profile.timeDeltas;
profile.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (dt[i] || 0)));
const agg = new Map(); for (const [id, us] of self) { const n = byId.get(id); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}:${cf.columnNumber}`; agg.set(k, (agg.get(k) || 0) + us); }
[...agg].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, us]) => console.log((us / 1000).toFixed(0).padStart(6), 'ms', k));
// inclusive by function
const parent = new Map(); profile.nodes.forEach(n => (n.children || []).forEach(c => parent.set(c, n.id)));
const incl = new Map(); for (const [id, us] of self) { const seen = new Set(); let x = id; while (x) { const n = byId.get(x); const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + us); } x = parent.get(x); } }
console.log('--- inclusive'); [...incl].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\((root|program|idle|garbage)/.test(k)).slice(0, 30).forEach(([k, us]) => console.log((us / 1000).toFixed(0).padStart(6), 'ms', k));
await b.close();
