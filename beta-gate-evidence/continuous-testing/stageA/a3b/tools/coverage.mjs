// Stage A A3b: which style rules are ever used, across more of the app than the 56 menu screens. Chrome's rule-usage
// tracking (CSS.startRuleUsageTracking) records every rule whose selector matched while tracking ran. States visited:
// the sign-in page (and its other panels), every menu screen, every top-bar control opened (company switcher, search,
// Tegh Assist, accountant, Create and each item in it, notifications, profile), and at phone width the side menu open.
// The current source style sheets are served (CSS_DIR) so the reported offsets are offsets in the source files.
// usage: . gate2-env.sh; . test-creds.env; CSS_DIR=<dir> node coverage.mjs <companyId> <menu.json> <out.json> [light|dark] [width]
import fs from 'fs';
import { openItem } from '/srv/gate/t/open-item.mjs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, menuFile, outFile, scheme = 'light', width = '1440'] = process.argv.slice(2);
const B = 'https://gate.test:8445', W = +width, H = W < 600 ? 844 : 900, CSS = process.env.CSS_DIR;
const menu = JSON.parse(fs.readFileSync(menuFile, 'utf8')).filter(([m, a]) => a);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, ignoreHTTPSErrors: true, colorScheme: scheme, reducedMotion: 'reduce', ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async route => { const f = `${CSS}/${new URL(route.request().url()).pathname.split('/').pop()}`;
  return fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }) : route.continue(); });
const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
const sheets = new Map(), used = {}, states = [];
cdp.on('CSS.styleSheetAdded', e => { const u = e.header.sourceURL || ''; const f = u.split('?')[0].split('/').pop(); if (f.endsWith('.css')) sheets.set(e.header.styleSheetId, f); });
const start = async () => { await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); await cdp.send('CSS.startRuleUsageTracking'); };
const take = async label => { if (process.env.DBG) console.error('state', new Date().toISOString().slice(11,19), label); const { coverage } = await cdp.send('CSS.takeCoverageDelta'); let n = 0;
  for (const r of coverage) { if (!r.used) continue; const f = sheets.get(r.styleSheetId); if (!f) continue; (used[f] ||= new Set()).add(r.startOffset); n++; }
  states.push([label, n]); };
const settle = async (ms = 600) => { await p.waitForTimeout(ms); };
const esc = async () => { for (let i = 0; i < 2; i++) await p.keyboard.press('Escape').catch(() => {}); await p.evaluate(() => document.querySelectorAll('.topbar details[open], #r19-mobile-nav details[open]').forEach(d => d.open = false)).catch(() => {}); await settle(300); }; // a <details> menu ignores Escape
// 1. sign-in page and its other panels (logged out)
await p.goto(B + '/app.html'); await start(); await settle(1500); await take('sign-in');
for (const t of ['Forgot', 'Create account', 'Sign up', 'Reset']) { const l = p.locator('a,button').filter({ hasText: t }).filter({ visible: true }).first();
  if (await l.count()) { await l.click({ timeout: 3000 }).catch(() => {}); await settle(800); await take('sign-in › ' + t); await p.goto(B + '/app.html'); await start(); await settle(1000); } }
// 2. log in, open the company the crawl uses
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await take('after sign-in');
const uidOwner = (await import('child_process')).execSync(`mysql -N -e "SELECT id FROM tegh_gate2.users WHERE email='owner@gate.test'"`).toString().trim();
const wantMode = process.env.MODE === 'guided' ? 'owner' : 'accountant';
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [cid, `tegh-experience-mode-v2:${uidOwner}:${cid}`, wantMode]);
await p.goto(B + '/app.html'); await start(); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await settle(1500); await take('dashboard');
// 3. every menu screen
for (const [m, a] of menu) { const ok = await openItem(p, m, a).catch(() => false); await settle(ok ? 1500 : 200); await take(`${m} › ${typeof a === 'object' ? a.card : a}`); }
// 4. top-bar controls, each opened and closed; the Create menu's items each opened
const top = async label => { const c = p.locator('.topbar button, .topbar summary, .topbar [role=button]').filter({ hasText: label }).filter({ visible: true }).first();
  const c2 = (await c.count()) ? c : p.locator(`.topbar [aria-label^="${label}"]`).filter({ visible: true }).first();
  // at phone and tablet widths (390, 768) Create sits in the bottom bar (#r19-mobile-nav), not the top bar
  const c3 = (await c2.count()) ? c2 : label === 'Create' ? p.locator('#r19-mobile-nav [data-r17-create] > summary').filter({ visible: true }).first() : c2; if (!(await c3.count())) return false;
  await c3.click({ timeout: 4000 }).catch(() => {}); await settle(900);
  // under rule tracking the page can be too busy for a normal click; open a <details> menu directly if it did not open
  if (label === 'Create') await c3.evaluate(s => { const d = s.closest('details'); if (d && !d.open) s.click(); }).catch(() => {}); await settle(900); return true; };
try {
for (const t of ['Search', 'Tegh Assist', 'Connect with an accountant', 'Notifications', 'Profile', 'Limits', 'Private beta']) { if (await top(t)) await take('top › ' + t); await esc(); }
const markPanel = async () => { await p.waitForFunction(() => { const c = ([...document.querySelectorAll('[data-r17-create]')].find(c => c.open) || document.querySelector('[data-r17-create]')); const pn = c && c.__r17Panel; return pn && !/Loading available actions/.test(pn.innerText); }, null, { timeout: 30000 }).catch(() => {});
  return p.evaluate(() => { const pn = ([...document.querySelectorAll('[data-r17-create]')].find(c => c.open) || document.querySelector('[data-r17-create]'))?.__r17Panel; if (!pn) return []; pn.dataset.covPanel = '1';
    return [...pn.querySelectorAll('button,a,[role=menuitem]')].filter(x => x.getBoundingClientRect().width > 0).map(x => (x.dataset.covTitle = x.innerText.trim().split('\n')[0].trim())).filter(Boolean); }).catch(() => []); };
if (await top('Create')) { let items = await markPanel();
  if (!items.length) { console.error('create empty', await p.evaluate(() => [...document.querySelectorAll('[data-r17-create]')].map(c => `open=${c.open} panel=${!!c.__r17Panel} text=${(c.__r17Panel?.innerText || '').slice(0, 40).replace(/\n/g, ' ')}`).join(' | ')).catch(e => String(e)));
    await esc(); if (await top('Create')) items = await markPanel(); } // one retry: the menu can miss its first open while the page is busy
  await take('top › Create'); await esc(); console.error('create items', items.length);
  for (const it of [...new Set(items)].slice(0, 40)) {
    if (!(await top('Create'))) break; await markPanel(); const x = p.locator(`[data-cov-panel] [data-cov-title=${JSON.stringify(it)}]`).filter({ visible: true }).first();
    if (await x.count()) { await x.click({ timeout: 4000 }).catch(() => {}); await settle(1500); await take('Create › ' + it); }
    await esc(); }
}
// 5. phone and tablet: the side menu open
const mm = p.locator('.r19-mobile-menu').filter({ visible: true }).first();
if (await mm.count()) { await mm.click({ timeout: 4000 }).catch(() => {}); await settle(900); await take('side menu open'); await esc(); }
} catch (e) { console.error('extra states stopped:', e.message.split('\n')[0]); }
await cdp.send('CSS.stopRuleUsageTracking');
fs.writeFileSync(outFile, JSON.stringify({ scheme, width: W, mode: process.env.MODE || 'full', states, used: Object.fromEntries(Object.entries(used).map(([f, s]) => [f, [...s].sort((x, y) => x - y)])) }));
console.log(`${states.length} states, ${Object.values(used).reduce((n, s) => n + s.size, 0)} used rules → ${outFile}`);
await b.close();
