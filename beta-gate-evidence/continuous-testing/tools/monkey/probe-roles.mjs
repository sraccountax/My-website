// Probe: what a restricted role sees in the page head of finance screens opened by link (synthetic test company only).
// node probe-roles.mjs <companyId> <email> <password>
import {sql} from '../lib.mjs';
const [,, CID, EMAIL, PW] = process.argv;
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true});
const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, CID);
await p.fill('#sr-login-form input[name=email]', EMAIL); await p.fill('#sr-login-form input[name=password]', PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
const routes = (process.env.ROUTES || 'day-book,report-bank-general-ledger,customers,invoices,vendors,bills,journals,payments-received,bank-accounts,chart-of-accounts,products-services').split(',');
const out = {};
for (const r of routes) {
  await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, r); await p.waitForTimeout(4000);
  out[r] = await p.evaluate(() => {
    const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop();
    const vis = el => { const z = el.getBoundingClientRect(); return z.width > 0 && z.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const btns = [...(pg?.querySelectorAll('button,a.srp-btn') || [])].filter(vis).map(x => x.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean);
    const skel=e=>e?[...e.children].map(c=>c.tagName.toLowerCase()+'.'+[...c.classList].join('.')+(c.children.length&&c.children.length<12?'{'+skel(c).join(' ')+'}':'')):[];
    return {skel: skel(pg).slice(0,6), page: pg?.dataset.srpPage, h1: pg?.querySelector('h1')?.textContent.trim(), role: /not part of your role|does not permit|not available for your role/i.test(pg?.innerText || ''), buttons: btns.slice(0, 25)};
  });
  await p.screenshot({path: `/srv/gate/ev/shots/role-${r}.png`});
}
console.log(JSON.stringify(out, null, 1));
await b.close();
