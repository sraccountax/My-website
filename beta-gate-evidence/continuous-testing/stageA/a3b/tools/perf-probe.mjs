// Stage A: look for continuous style work (running animations, style recalcs while idle) under a given CSS folder.
// usage: CSS_DIR=<dir> W=390 node perf-probe.mjs <companyId>
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid] = process.argv.slice(2); const B = 'https://gate.test:8445', W = +(process.env.W || 390), CSS = process.env.CSS_DIR;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: W, height: W < 600 ? 844 : 900 }, ignoreHTTPSErrors: true, reducedMotion: process.env.RM || 'reduce', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
if (CSS) await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async r => { const f = `${CSS}/${new URL(r.request().url()).pathname.split('/').pop()}`; return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : r.continue(); });
const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p); await cdp.send('Performance.enable');
await p.goto(B + '/app.html'); await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
const uid = (await import('child_process')).execSync(`mysql -N -e "SELECT id FROM tegh_gate2.users WHERE email='owner@gate.test'"`).toString().trim();
await p.evaluate(([id, k]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, 'accountant'); }, [cid, `tegh-experience-mode-v2:${uid}:${cid}`]);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await p.waitForTimeout(4000);
const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(x => /RecalcStyleCount|LayoutCount|TaskDuration|ScriptDuration|RecalcStyleDuration/.test(x.name)).map(x => [x.name, x.value]));
const menu = JSON.parse(fs.readFileSync(process.env.MENU, 'utf8')).filter(([m, a]) => a).slice(0, +(process.env.N || 6));
if (process.env.TRACK) { await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); await cdp.send('CSS.startRuleUsageTracking'); }
for (const [mm, aa] of menu) { const a = await m(); const t = Date.now(); const ok = await openItem(p, mm, aa).catch(e => 'ERR ' + e.message.split('\n')[0]); const dt = Date.now() - t; await p.waitForTimeout(1500); const z = await m();
  if (process.env.TRACK) await cdp.send('CSS.takeCoverageDelta');
  console.log(mm, '›', (typeof aa === 'object' ? aa.card : aa).slice(0, 30), 'ok', ok, 'open ms', dt, 'recalcs', z.RecalcStyleCount - a.RecalcStyleCount, 'recalc s', (z.RecalcStyleDuration - a.RecalcStyleDuration).toFixed(2), 'task s', (z.TaskDuration - a.TaskDuration).toFixed(2)); }
await b.close();
