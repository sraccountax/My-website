// R215 audit probe: sign in to a company, run one page opener, report the page structure.
// usage: node probe-r215.mjs '<company name LIKE>' '<TeghPortal call>' [css-to-describe]
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from './lib.mjs';
const [like, call, extra] = process.argv.slice(2);
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p = await (await b.newContext({viewport: {width: 1440, height: 900}, ignoreHTTPSErrors: true})).newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message.slice(0, 150)));
p.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) errs.push(r.status() + ' ' + decodeURIComponent(r.url().split('route=')[1] || '').slice(0, 80)); });
await p.route(/clarity|cloudflare|googleapis|gstatic|bing/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
const co = sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND c.name LIKE '${like}' ORDER BY c.created_at DESC LIMIT 1`);
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, co);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2000);
await p.evaluate(`(async()=>{${call}})()`).catch(e => errs.push('call: ' + e.message.slice(0, 120))); await p.waitForTimeout(3000);
const info = await p.evaluate(sel => {
  const pg = [...document.querySelectorAll('.srp-page:not([hidden])')].pop() || document.body;
  const d = el => el.tagName.toLowerCase() + [...el.attributes].filter(a => a.name !== 'style' && a.name !== 'class').map(a => `[${a.name}${a.value && a.value.length < 30 ? '=' + a.value : ''}]`).join('');
  return {title: pg.querySelector('h1')?.textContent?.trim(), forms: [...pg.querySelectorAll('form')].map(d), selects: [...pg.querySelectorAll('select')].slice(0, 6).map(s => d(s) + ' ' + s.options.length + ' opts: ' + [...s.options].slice(-2).map(o => o.textContent.trim()).join(' | ')),
    extra: sel ? [...document.querySelectorAll(sel)].slice(0, 8).map(e => d(e) + ' "' + e.textContent.trim().slice(0, 60) + '"') : [], text: pg.innerText.slice(0, 400)};
}, extra || '');
console.log(JSON.stringify(info, null, 1), JSON.stringify(errs));
await p.screenshot({path: '/srv/gate/results/probe-r215.png'});
await b.close();
