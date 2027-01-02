import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs'; import fs from 'fs';
const B = 'https://gate.test:8445', C = process.env.CSS_DIR;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ ignoreHTTPSErrors: true }); let served = 0;
await ctx.route(/\/assets\/[^/?]+\.css(\?|$)/, async r => { const f = `${C}/${new URL(r.request().url()).pathname.split('/').pop()}`; if (fs.existsSync(f)) { served++; return r.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(f) }); } return r.continue(); });
await ctx.route(/\/app\.html(\?|$)/, r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(process.env.APP_HTML) }));
const p = await ctx.newPage(); await p.goto(B + '/app.html'); await p.waitForTimeout(3000);
console.log('served', served, JSON.stringify(await p.evaluate(() => { const out = []; for (const s of document.styleSheets) { let n = 0, first = ''; try { for (const r of s.cssRules) { if (r.constructor.name === 'CSSLayerBlockRule') n++; } first = s.cssRules[0]?.constructor.name + ' ' + (s.cssRules[0]?.nameList || s.cssRules[0]?.name || ''); } catch (e) { first = 'x'; } out.push(`${(s.href || 'inline').split('/').pop().split('?')[0]}: ${n} layer blocks, first ${first}`); } return out.slice(0, 5).concat(['... ' + out.length + ' sheets']); })));
await b.close();
