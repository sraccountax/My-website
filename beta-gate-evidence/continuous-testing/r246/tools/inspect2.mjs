// R246 inspection: open routes on a test server and list the CSS rules that set layout properties on chosen elements.
// usage: node inspect.mjs <companyId> <route> '<selector>' [width] [props comma list]   env ORIGIN (default gate), ASSETDIR (override js/css), GATE_DB
import fs from 'fs';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [cid, route, sel, width = '1440', propsArg = 'width,min-width,max-width,justify-self,align-self,height,min-height,margin-top,padding-top,grid-column,flex,display,align-items,justify-items'] = process.argv.slice(2);
const B = process.env.ORIGIN || 'https://gate.test', W = +width, props = propsArg.split(',');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: W, height: W < 600 ? 844 : 900 }, ignoreHTTPSErrors: true, ...(W < 600 ? { isMobile: true, hasTouch: true } : {}) });
if (process.env.ASSETDIR) await ctx.route(/\/assets\/[^/?]+\.(css|js)(\?|$)/, async r => { const f = new URL(r.request().url()).pathname.split('/').pop(), l = `${process.env.ASSETDIR}/${f}`; if (!fs.existsSync(l)) return r.continue(); return r.fulfill({ status: 200, contentType: f.endsWith('.css') ? 'text/css' : 'application/javascript', body: fs.readFileSync(l) }); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e.message).slice(0, 200)));
await p.goto(B + '/app.html');
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW);
await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 });
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, cid);
await p.goto(B + '/app.html'); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, { timeout: 60000 }); await p.waitForTimeout(1500);
if (process.env.MENU) { const [m, i] = process.env.MENU.split('|'); await p.evaluate(([m, i]) => i ? TeghPortal.invokeMenuAction(m, i) : TeghPortal.invokeMenuAction(m), [m, i]); } else await p.evaluate(k => { history.replaceState({ teghRoute: k }, '', location.pathname + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', { state: { teghRoute: k } })); }, route);
await p.waitForTimeout(3500);
if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT, fullPage: !!process.env.FULL }); }
if (process.env.EVAL) { console.log(JSON.stringify(await p.evaluate(new Function("sel", process.env.EVAL), sel), null, 1)); await b.close(); process.exit(0); }
const cdp = await ctx.newCDPSession(p); await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: sel });
console.log(`${route} ${sel}: ${nodeIds.length} node(s); page=${await p.evaluate(() => [...document.querySelectorAll('.srp-page')].pop()?.dataset.srpPage)}`);
for (const nodeId of nodeIds.slice(0, +(process.env.MAXN || 2))) {
  const box = await p.evaluate(([s, i]) => { const e = document.querySelectorAll(s)[i]; const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} ${Math.round(r.width)}×${Math.round(r.height)} @${Math.round(r.top)} parent ${e.parentElement.tagName.toLowerCase()}.${[...e.parentElement.classList].join('.')} ${getComputedStyle(e.parentElement).display}`; }, [sel, nodeIds.indexOf(nodeId)]);
  console.log('  node', box);
  const m = await cdp.send('CSS.getMatchedStylesForNode', { nodeId });
  for (const { rule } of (m.matchedCSSRules || []).reverse()) {
    const hit = rule.style.cssProperties.filter(c => props.includes(c.name) && !c.disabled && c.value);
    if (hit.length) console.log('   ', (rule.styleSheetId ? '' : '[ua] ') + rule.selectorList.text.slice(0, 150), '|', hit.map(c => `${c.name}:${c.value}${c.important ? '!' : ''}`).join('; '));
  }
}
if (errs.length) console.log('page errors', errs);
await b.close();
