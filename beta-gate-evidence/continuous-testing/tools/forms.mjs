// Limits tier, part 5: every create/edit form a person reaches from the menus, filled with edge values through the
// browser and submitted: empty, spaces, 600 characters, unicode/RTL/emoji, quotes and backslashes, HTML that would run
// script, negative, zero, 0.001, 14 digits, 1e308, letters in numbers, impossible and far dates.
// Each submit must end in either a saved record or a visible message (field error, alert or toast): never a server
// error, a browser error, a silent nothing, or script running. Writes go to its own fresh synthetic company.
// Usage: node forms.mjs <seed> <role> <mode> <W> <H> <outdir>
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, need} from '../lib.mjs'; import fs from 'fs';
const [seedArg = '1', role = 'owner', mode = 'full', W = '1440', H = '900', OUT = '/srv/gate/limits/forms'] = process.argv.slice(2);
let sd = Number(seedArg) >>> 0 || 1; const rnd = () => { sd ^= sd << 13; sd >>>= 0; sd ^= sd >> 17; sd ^= sd << 5; sd >>>= 0; return sd / 4294967296; }; const pick = a => a[Math.floor(rnd() * a.length)];
fs.mkdirSync(OUT, {recursive: true}); const run = `${seedArg}-${role}-${mode}-${W}`;
const findings = [], tried = []; const seen = new Set();
const note = (kind, where, detail, extra = {}) => { const sig = kind + '|' + where + '|' + String(detail).replace(/\d+/g, '#').slice(0, 100); if (seen.has(sig)) return; seen.add(sig); findings.push({kind, where, detail: String(detail).slice(0, 600), ...extra}); };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = (Number(seedArg) >>> 0).toString(36);
const C = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'Limits Forms ' + tag + ' ' + role, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})).company.id; o.cid = C;
const P = (r, j) => o.call(r, {method: 'POST', json: j});
await P('inventory/settings', {enabled: true, method: 'fifo'});
const pid = (r => r.b.item?.id || r.b.id || r.b.product?.id)(await P('portal/products', {kind: 'product', code: 'F' + tag, name: 'Form widget ' + tag, description: '', unitPriceCents: 1500})); await P('inventory/items', {productServiceId: pid, unit: 'each'});
await P('customers', {name: 'Form Buyer ' + tag, email: '', phone: '', billingAddress: '1 Main', country: 'Canada', province: 'ON'});
await P('vendors', {name: 'Form Seller ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null});
let email = 'owner@gate.test', pw = process.env.GATE_OWNER_PW;
if (role !== 'owner') { email = 'editor@gate.test'; pw = process.env.GATE_MEMBER_PW; sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'${role}','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='${role}',status='active'`); }
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: +W, height: +H}, ignoreHTTPSErrors: true}); const p = await ctx.newPage();
let cur = 'sign-in'; const net = [];
const BLOCK = /site-admin|platform|\/admin(\/|$)|companies|auth\/(change-password|mfa|security|logout)|backup|privacy-operations|qa-guardian|native-agent-scheduler|startup\/(migrate|schema|ai-storage|migration)|invitations|members/;
await p.route('**/api/**', async r => { const q = r.request(), u = decodeURIComponent(q.url()); const cid = q.headers()['x-company-id'];
  if (q.method() !== 'GET' && cid && cid !== C) { note('write to another company', cur, u); return r.abort(); }
  if (q.method() !== 'GET' && BLOCK.test(u.replace(/^.*route=/, '')) && !/auth\/(login|mfa\/verify)/.test(u)) return r.fulfill({status: 403, contentType: 'application/json', body: '{"error":"Blocked by the test safety net.","code":"forms_blocked"}'});
  return r.continue(); });
p.on('response', async res => { const u = decodeURIComponent(res.url()); if (!/\/api\//.test(u)) return; const m = res.request().method(); if (m !== 'GET') net.push([m, res.status(), u.replace(/^.*route=/, '').slice(0, 80)]); if (res.status() >= 500) { let t = ''; try { t = (await res.text()).slice(0, 200); } catch (e) {} note('server error', cur, `${res.status()} ${m} ${u.replace(/^.*route=/, '').slice(0, 100)} ${t}`); } });
p.on('pageerror', e => note('browser error', cur, e.message.slice(0, 300), {stack: String(e.stack || '').slice(0, 600)}));
p.on('dialog', d => d.accept().catch(() => {})); p.on('popup', pp => pp.close().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
const uid = sql(`SELECT id FROM users WHERE email='${email}'`);
await p.evaluate(([id, k, g]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); localStorage.setItem(k, g); }, [C, `tegh-experience-mode-v2:${uid}:${C}`, mode === 'guided' ? 'owner' : 'accountant']);
await p.fill('#sr-login-form input[name=email]', email); await p.fill('#sr-login-form input[name=password]', pw); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000}); await p.waitForTimeout(2500);

const PROFILES = {
  empty: {text: '', number: '', date: '', email: ''},
  spaces: {text: '   ', number: ' ', date: '', email: ' '},
  long: {text: 'L'.repeat(600), number: '99999999999999', date: '2099-12-31', email: 'x'.repeat(250) + '@example.com'},
  unicode: {text: 'Ünïcødé 東京 🚀 شركة עסק', number: '1', date: '2026-09-15', email: 'ünï@例え.jp'},
  quotes: {text: `O'Neil "q" \\ ; -- %s {{x}} \${y}`, number: '12,50', date: '2026-02-30', email: 'a@b'},
  script: {text: '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>', number: '1e308', date: '1900-01-01', email: '"><script>window.__xss=1</script>@x.com'},
  negative: {text: 'Negative test', number: '-1', date: '2026-09-15', email: 'buyer@example.com'},
  tiny: {text: 'Tiny amounts', number: '0.001', date: '2026-09-15', email: 'buyer@example.com'},
  letters: {text: 'Letters in numbers', number: 'abc', date: 'not-a-date', email: 'not-an-email'},
};
async function fill(form, prof) {
  return form.evaluate((f, prof) => {
    const done = [];
    for (const el of f.querySelectorAll('input,textarea,select')) {
      const r = el.getBoundingClientRect(); if (r.width === 0 || el.disabled || el.readOnly || el.type === 'hidden' || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
      const t = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'text' : (el.type || 'text');
      if (t === 'select') { const opts = [...el.options].filter(o => o.value !== '' && !/^__/.test(o.value) && !/^\s*(\+|new |add |create )/i.test(o.textContent || '')); if (opts.length) { el.value = opts[Math.floor(Math.random() * opts.length)].value; el.dispatchEvent(new Event('change', {bubbles: true})); done.push('select'); } continue; }
      if (t === 'checkbox' || t === 'radio') { if (Math.random() < 0.5) el.click(); continue; }
      const v = t === 'number' ? prof.number : t === 'date' ? prof.date : t === 'email' ? prof.email : /amount|price|rate|qty|quantity|cents|cost|hours/i.test(el.name + ' ' + (el.getAttribute('aria-label') || '')) ? prof.number : prof.text;
      try { el.value = v; } catch (e) { continue; }
      el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); done.push(t + ':' + (el.name || el.id || '?'));
    }
    return done;
  }, prof);
}
async function feedback() {
  return p.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const msgs = [...document.querySelectorAll('[role=alert],[aria-live] *,.srp-toast,.error,.field-error,.srp-error,.is-invalid,[aria-invalid=true],.tegh-form-error,.r17-error,.notice.error,.srp-form-error')].filter(vis).map(e => (e.innerText || e.getAttribute('aria-label') || e.className).trim()).filter(m => m && !/scrollbar|^r22-/.test(m));
    for (const d of document.querySelectorAll('[role=dialog],dialog[open],.srp-modal')) if (vis(d)) msgs.push('dialog: ' + ((d.querySelector('h2,h3')?.textContent) || 'open').trim());
    const invalid = [...document.querySelectorAll('.stage input:invalid,.stage select:invalid,.stage textarea:invalid')].filter(vis).length;
    return {msgs: msgs.slice(0, 4).map(m => m.slice(0, 120)), invalid, xss: !!window.__xss};
  });
}
// Menu items that open forms (whatever this role and mode show).
const PHONE = p.viewportSize().width < 1000, VW = p.viewportSize(); // phone: reach each screen through the desktop sidebar, then test its form at phone width (phone navigation itself is covered by crawl.mjs)
if (PHONE) { await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(800); }
const items = await p.evaluate(() => [...document.querySelectorAll('aside.sidebar nav .srp-nav-parent')].filter(x => !x.hidden).map(x => x.dataset.srpLabel));
const want = /create|new|entry|products|payments|bank accounts|counts|transfers|adjust|write-down|settings|budgets|fixed assets|recurring|employees|quick calculation|orders|invoices|upload statement|add|record|enter|pay|sell|buy|count|move/i;
const targets = [];
for (const par of items) {
  const loc = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`);
  const m = p.locator('.r19-mobile-menu'); if (await m.count() && await m.first().isVisible()) await m.first().click().catch(() => {});
  if (await loc.getAttribute('aria-expanded').catch(() => null) !== 'true') await loc.click({timeout: 4000}).catch(() => {}); await p.waitForTimeout(300);
  const subs = await p.evaluate(par => { const el = document.querySelector(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`); return el?.nextElementSibling ? [...el.nextElementSibling.querySelectorAll('button')].filter(x => !x.hidden).map(x => x.textContent.trim().replace(/\s+/g, ' ')) : []; }, par);
  for (const s of subs) if (want.test(s)) targets.push([par, s]);
}
const open = async (par, s) => { if (PHONE) { await p.setViewportSize({width: 1440, height: 900}); await p.waitForTimeout(500); } await open0(par, s); if (PHONE) { await p.setViewportSize(VW); await p.waitForTimeout(900); } };
const open0 = async (par, s) => { const m = p.locator('.r19-mobile-menu'); if (await m.count() && await m.first().isVisible()) await m.first().click().catch(() => {}); const loc = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${par}"]`); if (await loc.getAttribute('aria-expanded') !== 'true') { await loc.click({timeout: 4000}); await p.waitForTimeout(250); } await loc.locator('xpath=following-sibling::*[1]').locator('button').filter({hasText: s}).first().click({timeout: 5000}); await p.waitForTimeout(1800); };
let submits = 0;
async function recover() { await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}).catch(() => {}); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(1500); }
for (const [par, s] of targets) {
  for (const pname of Object.keys(PROFILES).sort(() => rnd() - 0.5).slice(0, 5)) {
    cur = `${par} › ${s} [${pname}]`;
    try {
      await open(par, s);
      // Open a "New …" form if the page shows a list first.
      const nb = p.locator('.stage button').filter({hasText: /^(\+ ?)?(New|Add|Create|Record)\b/}).filter({visible: true}).first(); if (await nb.count()) { await nb.click({timeout: 3000}).catch(() => {}); await p.waitForTimeout(800); }
      const forms = p.locator('.stage form:not(.tegh-command-workspace form):not([data-assist-form]):not([role=search])').filter({visible: true}).filter({hasNot: p.locator('button', {hasText: /^Ask$/})}); const n = await forms.count(); if (!n) continue;
      for (let i = 0; i < Math.min(n, 2); i++) {
        const f = forms.nth(i); const btn = f.locator('button[type=submit],button:not([type])').filter({visible: true}).last(); if (!(await btn.count())) continue;
        if (await btn.isDisabled().catch(() => false)) continue;
        const label = (await btn.innerText().catch(() => '')).trim().slice(0, 40); if (/delete|remove|void|sign out|close (the )?(period|year)|lock|approve all|post all|reset/i.test(label)) continue;
        const filled = await fill(f, PROFILES[pname]); net.length = 0;
        const before = await p.evaluate(() => document.querySelector('.stage')?.innerText.length || 0);
        await btn.click({timeout: 4000}).catch(() => {}); submits++;
        if (await p.locator('.tegh-assist-scrim').filter({visible: true}).count()) { await p.keyboard.press('Escape'); }
        await p.waitForTimeout(2500);
        const fb = await feedback();
        for (let k = 0; k < 3 && await p.locator('[role=dialog],dialog[open],.srp-modal').filter({visible: true}).count(); k++) { const c = p.locator('[role=dialog] button,dialog[open] button,.srp-modal button').filter({hasText: /^(Cancel|Close|×|Not now)$/}).filter({visible: true}).first(); if (await c.count()) await c.click({timeout: 2000}).catch(() => {}); else await p.keyboard.press('Escape'); await p.waitForTimeout(300); } const after = await p.evaluate(() => document.querySelector('.stage')?.innerText.length || 0);
        const wrote = net.filter(([m, st]) => st < 300).length, refused = net.filter(([m, st]) => st >= 400 && st < 500);
        tried.push({where: cur, form: i, button: label, filled: filled.length, net: net.slice(0, 4), fb});
        if (fb.xss) { note('script in input ran', cur, `submitted "${PROFILES[pname].text.slice(0, 60)}" and window.__xss was set`); await p.evaluate(() => { window.__xss = 0; }); }
        if (!fb.msgs.length && !fb.invalid && !wrote && !refused.length && Math.abs(after - before) < 5) note('submit gave no feedback', cur, `button "${label}", ${filled.length} fields filled, no request, no message, page unchanged`, {shot: await p.screenshot({path: `${OUT}/${run}-${submits}.png`}).then(() => `${OUT}/${run}-${submits}.png`).catch(() => '')});
        if (refused.length && !fb.msgs.length && !fb.invalid) note('refused without a visible reason', cur, `button "${label}": ${refused.map(x => x.join(' ')).join('; ')}; nothing shown to the person`, {shot: await p.screenshot({path: `${OUT}/${run}-${submits}.png`}).then(() => `${OUT}/${run}-${submits}.png`).catch(() => '')});
      }
    } catch (e) { note('form could not be used', cur, String(e.message).split('\n')[0].slice(0, 160), {shot: await p.screenshot({path: `${OUT}/${run}-stuck-${submits}.png`}).then(() => `${OUT}/${run}-stuck-${submits}.png`).catch(() => '')}); await recover(); }
    await p.keyboard.press('Escape').catch(() => {});
  }
}
// Whatever was accepted must keep the books balanced and never store script that runs on display.
const tb = sql(`SELECT CONCAT(IFNULL(SUM(jl.debit_cents),0),'|',IFNULL(SUM(jl.credit_cents),0)) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted'`).split('|');
if (tb[0] !== tb[1]) note('debits do not equal credits after the edge-value submits', 'ledger', tb.join(' / '));
fs.writeFileSync(`${OUT}/${run}-findings.json`, JSON.stringify({findings, tried}, null, 1));
console.log(JSON.stringify({run, company: C, forms: targets.length, submits, findings: findings.map(f => ({kind: f.kind, where: f.where, detail: f.detail.slice(0, 300), shot: f.shot}))}));
await b.close();
