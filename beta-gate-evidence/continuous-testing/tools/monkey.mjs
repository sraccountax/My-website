// Random-user tester ("monkey"). Signs in with a role, mode, theme and screen size, then uses Tegh without a script:
// menus, buttons, tabs, forms with ordinary and odd values, back/reload, double-submit, Escape, resizing.
// After every step: no server error (5xx), no browser error, no stuck screen, nothing from another company on screen,
// no successful write by a read-only role. Every few steps and at the end: debits = credits, the posting check,
// the order check and the inventory check for the company. Findings are saved with the last steps and a screenshot.
// Synthetic data only. A network safety net blocks platform/admin, company lifecycle, password/MFA and restore calls,
// and any write aimed at another company.
// Usage: node monkey.mjs <seed> <role owner|admin|editor|viewer|stock_keeper> <mode full|guided> <theme light|dark> <width> <height> <steps>
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {S, sql, need} from '../lib.mjs';
import fs from 'fs';
const [seedArg = String(Date.now()), role = 'owner', mode = 'full', theme = 'light', W = '1440', H = '900', stepsArg = '250'] = process.argv.slice(2);
const SEED = Number(seedArg) >>> 0, STEPS = Number(stepsArg);
let s = SEED || 1; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const OUT = `/srv/gate/monkey/run-${SEED}-${role}-${mode}-${theme}-${W}`; fs.mkdirSync(OUT, {recursive: true});
const findings = [], log = [], seen = new Set();
const PW = {owner: process.env.GATE_OWNER_PW, member: process.env.GATE_MEMBER_PW};
const note = (kind, detail, extra = {}) => { const sig = kind + '|' + String(detail).replace(/[0-9a-f]{32}|\d+/g, '#').slice(0, 160); if (seen.has(sig)) return; seen.add(sig); findings.push({kind, detail: String(detail).slice(0, 800), sig, step: log.length, last: log.slice(-25), ...extra}); };

// ---------- company ----------
const o = new S(); await o.login('owner@gate.test', PW.owner);
const tag = SEED.toString(36);
const C = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'Monkey ' + tag + ' ' + role, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}})).company.id;
o.cid = C;
const P = (r, j) => o.call(r, {method: 'POST', json: j});
await P('inventory/settings', {enabled: true, method: pick(['weighted_average', 'fifo'])});
const prods = [];
for (const [k, n, u] of [['product', 'Monkey widget', 1500], ['product', 'Monkey gadget', 4200], ['service', 'Monkey consulting', 12000]]) { const r = await P('portal/products', {kind: k, code: 'M' + prods.length + tag.slice(-4), name: n + ' ' + tag, description: '', unitPriceCents: u}); prods.push(r.b.item?.id || r.b.id || r.b.product?.id); }
for (const p of prods.slice(0, 2)) await P('inventory/items', {productServiceId: p, unit: 'each'});
const cust = [], vend = [];
for (const n of ['Aurora Retail', 'Birch & Co', 'Café Ünicode']) cust.push((await P('customers', {name: n + ' ' + tag, email: '', phone: '', billingAddress: '1 Main St', country: 'Canada', province: 'ON'})).b.customer?.id);
for (const n of ['Northern Supply', 'Pine Wholesale']) { const r = await P('vendors', {name: n + ' ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}); vend.push(r.b.vendor?.id || r.b.id); }
const po = (await P('orders', {kind: 'purchase', partyId: vend[0], orderDate: '2026-09-01', lines: [{productServiceId: prods[0], description: 'Widgets', quantity: 20, unitPriceCents: 700}, {productServiceId: prods[1], description: 'Gadgets', quantity: 5, unitPriceCents: 2500}], confirm: true})).b.order;
if (po) await P(`orders/${po.id}/receive`, {date: '2026-09-02', lines: po.lines.map(l => ({orderLineId: l.id, quantity: l.ordered}))});
const so = (await P('orders', {kind: 'sales', partyId: cust[0], orderDate: '2026-09-05', lines: [{productServiceId: prods[0], description: 'Widgets', quantity: 6, unitPriceCents: 1500}], confirm: true})).b.order;
if (so) await P(`orders/${so.id}/deliver`, {date: '2026-09-06', lines: [{orderLineId: so.lines[0].id, quantity: 2}]});
const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
await P('invoices', {customerId: cust[1], issueDate: '2026-09-10', dueDate: '2026-10-10', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Consulting', quantity: 2, unitPriceCents: 12000, taxable: true, productServiceId: prods[2]}]});
await P('invoices', {customerId: cust[2], issueDate: '2026-09-12', dueDate: '2026-10-12', currency: 'CAD', templateId: tm, issue: false, lines: [{description: 'Draft work', quantity: 1, unitPriceCents: 5000, taxable: true}]});
const exp = sql(`SELECT id FROM accounts WHERE company_id='${C}' AND code='6400'`);
await P('bills', {vendorId: vend[1], number: 'MB-' + tag, billDate: '2026-09-08', dueDate: '2026-10-08', currency: 'CAD', taxEntryMode: 'exclusive', memo: 'Supplies', issue: true, lines: [{description: 'Office supplies', quantity: 1, unitPriceCents: 8000, accountId: exp, applyGstHst: true}]});
// Another company with a marker that must never appear in this session.
const other = new S(); await other.login('otherowner@gate.test', PW.member);
const oc = (await other.call('auth/me', {company: false})).b.companies?.[0]?.id; other.cid = oc;
const MARK = 'ZZSECRET' + tag.toUpperCase();
if (oc) await other.call('customers', {method: 'POST', json: {name: MARK, email: '', phone: '', billingAddress: MARK, country: 'Canada', province: 'ON'}});
// Role user.
let email = 'owner@gate.test', pw = PW.owner;
if (role !== 'owner') { email = 'editor@gate.test'; pw = PW.member; sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'${role}','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='${role}',status='active'`); }
const readOnly = role === 'viewer';
const baseTB = () => sql(`SELECT CONCAT(COALESCE(SUM(jl.debit_cents),0),'|',COALESCE(SUM(jl.credit_cents),0)) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted'`);

// ---------- browser ----------
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx = await b.newContext({viewport: {width: +W, height: +H}, colorScheme: theme, ignoreHTTPSErrors: true, acceptDownloads: true});
const p = await ctx.newPage();
const BLOCK = /site-admin|platform|\/admin(\/|$)|companies\/(archive|restore|deletion-request)|auth\/(change-password|mfa\/(disable|enroll)|security|logout)|backup\/restore|privacy-operations|qa-guardian|native-agent-scheduler|startup\/(migrate|schema|ai-storage|migration)/;
const READ_OK = /command-centre\/resolve|agent\/learning-signal|agent\/interface-preferences|insights\/(ask|dismiss|bank-suggestions)|report-builder\/run|native-agent\/opportunistic|auth\/client-incident|preferences|onboarding|activity-feed\/(seen|read)|contextual-assistance|requested-downloads|operations\/dashboard/;
await p.route('**/api/**', async r => {
  const req = r.request(), url = decodeURIComponent(req.url()), m = req.method();
  if (m !== 'GET' && BLOCK.test(url)) { log.push(`(blocked ${m} ${url.replace(/^.*route=/, '').slice(0, 80)})`); return r.fulfill({status: 403, contentType: 'application/json', body: '{"error":"Blocked by the test safety net.","code":"monkey_blocked"}'}); }
  const cid = req.headers()['x-company-id'];
  if (m !== 'GET' && cid && cid !== C) { note('cross-company write attempt', `${m} ${url} for ${cid}`); return r.abort(); }
  if (m === 'POST' && /route=companies(&|$)/.test(url)) { log.push('(blocked company create)'); return r.fulfill({status: 403, contentType: 'application/json', body: '{"error":"Blocked by the test safety net.","code":"monkey_blocked"}'}); }
  return r.continue();
});
p.on('response', async res => {
  const url = decodeURIComponent(res.url()); if (!/\/api\//.test(url)) return;
  const m = res.request().method(), st = res.status();
  if (st >= 500) { let body = ''; try { body = (await res.text()).slice(0, 300); } catch (e) {} note('server error', `${st} ${m} ${url.replace(/^.*route=/, '').slice(0, 120)} ${body}`); }
  if (readOnly && m !== 'GET' && st < 300 && /command-centre\/execute/.test(url)) { let w = null; try { w = (await res.json()).accountingWrites; } catch (e) {} if (w === 0) return; }
  if (readOnly && m !== 'GET' && st < 300 && !READ_OK.test(url) && !/auth\/(login|mfa\/verify)|startup\/prepare/.test(url)) note('read-only role wrote', `${st} ${m} ${url.replace(/^.*route=/, '').slice(0, 120)}`);
});
p.on('pageerror', e => note('browser error', e.message.slice(0, 300), {stack: String(e.stack || '').slice(0, 900)}));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|status of 4\d\d|monkey_blocked/.test(m.text())) note('console error', m.text().slice(0, 300)); });
p.on('dialog', d => d.dismiss().catch(() => {}));
p.on('popup', pp => pp.close().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', email); await p.fill('#sr-login-form input[name=password]', pw); await p.click('#sr-login-form button[type=submit]');
const signedIn = await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar,.tegh-mobile-nav,nav'), null, {timeout: 60000}).then(() => true).catch(() => false);
if (!signedIn) { await p.screenshot({path: `${OUT}/signin.png`}); const txt = (await p.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 400); note('could not sign in', txt.replace(/\s+/g, ' ')); fs.writeFileSync(`${OUT}/findings.json`, JSON.stringify({summary: {seed: SEED, role, findings}, findings, log}, null, 1)); console.log(JSON.stringify({seed: SEED, role, mode, theme, viewport: W + 'x' + H, company: C, steps: 0, findings: findings.map(f => ({kind: f.kind, detail: f.detail}))})); await b.close(); process.exit(0); }
await p.waitForTimeout(1500);
{ const uid = sql(`SELECT id FROM users WHERE email='${email}'`);
  await p.evaluate(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} }, [`tegh-experience-mode-v2:${uid}:${C}`, mode === 'guided' ? 'owner' : 'accountant']);
  await p.reload(); await p.waitForFunction(() => window.TeghPortal && document.documentElement.dataset.bookkeepingMode, null, {timeout: 60000}).catch(() => {}); await p.waitForTimeout(1500);
  const got = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode); log.push('mode ' + got);
  if ((mode === 'guided') !== (got === 'guided')) note('mode not applied', `wanted ${mode}, page says ${got}`); }

// ---------- actions ----------
const AVOID = /sign out|log ?out|delete (company|account)|archive company|close (company|account)|site admin|platform|release flags|change password|two-step|two-factor|mfa|restore (a )?backup|deletion|switch company|all companies|create company|new company|add company|invite|turnstile|download app|install app|use only|use all|use these|choose companies|select companies/i;
const odd = () => pick(['', ' ', '0', '-1', '1', '2.5', '0.001', '999999999', '1e9', '12,50', 'abc', '<script>alert(1)</script>', '"; DROP TABLE x; --', 'Ünïcødé ✓ 東京', 'a'.repeat(600), '2026-02-30', '2026-09-15', '1900-01-01', '9999-12-31', '  padded  ', '%00', '../../etc/passwd']);
const plausible = (type, name) => {
  if (type === 'date') return pick(['2026-09-01', '2026-09-15', '2026-09-28', '2026-10-01']);
  if (type === 'number') return pick(['1', '2', '3', '5', '10', '0.5', '12.34', '100']);
  if (type === 'email') return pick(['buyer@example.com', 'ap@example.org']);
  if (/name|description|memo|reason|note|reference/i.test(name)) return pick(['Monkey test entry', 'Supplies for the shop', 'Customer asked for a refund after delivery', 'Office rent September']);
  return pick(['Test', 'Monkey', '42', 'Shop']);
};
async function visibleTargets() {
  return p.evaluate(av => {
    const re = new RegExp(av, 'i'), out = [];
    const els = document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=menuitem],summary,[data-o-open],[data-guided-task-action],select,input,textarea');
    els.forEach((el, i) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight * 3) return; if (el.disabled || el.closest('[hidden],[aria-hidden=true]')) return;
      const txt = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || '').trim().slice(0, 60); if (re.test(txt) || re.test(el.getAttribute('href') || '')) return;
      if (el.closest('[data-company-switcher],.company-switcher,.srp-company-switch,.srp-company-switcher,.srp-company-menu,[data-company-select],[data-company-only],[data-company-apply],[data-r17-company],[data-account-company]') || /^M\w\s*\n?\s*Monkey /.test(txt)) return; // company switcher: other companies are out of scope
      if (el.tagName === 'A' && /^(https?:|mailto:|tel:)/.test(el.getAttribute('href') || '') && !/gate\.test/.test(el.href)) return;
      el.dataset.mk = String(i); out.push({i, tag: el.tagName, type: el.type || '', name: el.name || '', txt}); });
    return out;
  }, AVOID.source);
}
async function act() {
  const r = rnd();
  if (r < 0.04) { log.push('back'); await p.goBack({timeout: 8000}).catch(() => {}); return; }
  if (r < 0.06) { log.push('reload'); await p.reload({timeout: 30000}).catch(() => {}); return; }
  if (r < 0.08) { log.push('Escape'); await p.keyboard.press('Escape'); return; }
  if (r < 0.10) { const vw = pick([[390, 844], [768, 1024], [1440, 900], [1920, 1080]]); log.push('resize ' + vw.join('x')); await p.setViewportSize({width: vw[0], height: vw[1]}); return; }
  if (r < 0.12) { log.push('Tab x' + 5); for (let i = 0; i < 5; i++) await p.keyboard.press('Tab'); await p.keyboard.press('Enter').catch(() => {}); return; }
  const t = await visibleTargets(); if (!t.length) { log.push('no targets'); return; }
  const inputs = t.filter(x => ['INPUT', 'TEXTAREA', 'SELECT'].includes(x.tag) && !['hidden', 'file', 'password'].includes(x.type));
  if (r < 0.40 && inputs.length) {
    // Fill a whole form, then usually submit it (sometimes twice quickly).
    const first = pick(inputs), loc = p.locator(`[data-mk="${first.i}"]`);
    const form = await loc.evaluate(el => { const f = el.closest('form'); if (!f) return null; f.dataset.mkf = '1'; return true; }).catch(() => null);
    const fields = form ? await p.evaluate(() => [...document.querySelectorAll('form[data-mkf] input,form[data-mkf] select,form[data-mkf] textarea')].map(e => e.dataset.mk).filter(Boolean)) : [String(first.i)];
    const vals = [];
    for (const k of fields) { const x = t.find(y => String(y.i) === k); if (!x || ['hidden', 'file', 'password', 'submit', 'button'].includes(x.type)) continue; const l = p.locator(`[data-mk="${k}"]`);
      try { if (x.tag === 'SELECT') { const n = await l.evaluate(e => e.options.length); if (n) { const idx = Math.floor(rnd() * n); const lbl = await l.evaluate((e, i) => e.options[i]?.textContent || '', idx); if (/\+ ?(add|create)/i.test(lbl)) continue; await l.selectOption({index: idx}, {timeout: 2000}); vals.push(x.name + '=#' + idx); } }
        else if (x.type === 'checkbox' || x.type === 'radio') { if (rnd() < 0.5) { await l.check({timeout: 2000}); vals.push(x.name + '=on'); } }
        else { const v = rnd() < 0.75 ? plausible(x.type, x.name) : odd(); await l.fill(v, {timeout: 2000}); vals.push(x.name + '=' + JSON.stringify(v).slice(0, 30)); } } catch (e) {}
    }
    log.push('fill ' + vals.join(' ').slice(0, 300));
    if (form && rnd() < 0.8) { const sub = p.locator('form[data-mkf] [type=submit]:visible').first(); if (await sub.count()) { const txt = (await sub.innerText().catch(() => '')).trim(); if (!AVOID.test(txt)) { log.push('submit "' + txt + '"' ); await sub.click({timeout: 4000}).catch(() => {}); if (rnd() < 0.15) { log.push('double-submit'); await sub.click({timeout: 1000}).catch(() => {}); } } } }
    await p.evaluate(() => document.querySelectorAll('form[data-mkf]').forEach(f => delete f.dataset.mkf));
    return;
  }
  const clickable = t.filter(x => !['INPUT', 'TEXTAREA', 'SELECT'].includes(x.tag));
  if (!clickable.length) return;
  // Prefer navigation now and then so every module gets visited.
  const nav = clickable.filter(x => /^(BUTTON|A)$/.test(x.tag)), x = rnd() < 0.25 && nav.length ? pick(nav) : pick(clickable);
  log.push(`click ${x.tag} "${x.txt}"`);
  await p.locator(`[data-mk="${x.i}"]`).click({timeout: 4000}).catch(() => {});
}
async function screenCheck() {
  const st = await p.evaluate(mark => ({secret: (document.body.innerText || '').includes(mark), html: document.body.innerHTML.length, loading: [...document.querySelectorAll('[aria-busy=true],.srp-loading,.is-loading')].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom > 0 && r.top < innerHeight && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; }).length, text: (document.body.innerText || '').slice(0, 20000)}), MARK).catch(() => null);
  if (!st) return;
  if (st.secret) note('other company data on screen', MARK);
  if (/undefined|NaN|\[object Object\]|null null/.test(st.text.replace(/data:[^ ]+/g, ''))) { const m = st.text.match(/.{0,50}(undefined|NaN|\[object Object\]|null null).{0,50}/); note('broken text on screen', m ? m[0] : 'undefined/NaN'); }
  return st;
}
async function ledgerCheck(label) {
  const [d, c] = baseTB().split('|').map(Number); if (d !== c) note('ledger out of balance', `${label}: debits ${d} credits ${c}`);
  for (const [route, ok] of [['orders/check', x => x.status === 'ok'], ['inventory/check', x => x.status === 'ok' || x.status === 'not_enabled' || x.enabled === false], ['documents/trade/check', x => !(x.exceptions || []).some(e => !['cash_basis', 'not_posted'].includes(e.result))]]) {
    const r = await o.call(route); if (r.s >= 500) note('server error', `${r.s} GET ${route}`); else if (r.s < 300 && !ok(r.b)) note('check failed: ' + route, JSON.stringify(r.b).slice(0, 500));
  }
}
let stuckSince = 0;
const t0 = Date.now();
for (let i = 0; i < STEPS; i++) {
  try { await act(); } catch (e) { log.push('action error ' + String(e.message).slice(0, 80)); }
  await p.waitForTimeout(250 + Math.floor(rnd() * 500));
  if (!/gate\.test/.test(p.url())) { log.push('left app → back'); await p.goto('https://gate.test/app.html').catch(() => {}); }
  const st = await screenCheck();
  if (st && st.loading) { if (!stuckSince) stuckSince = Date.now(); else if (Date.now() - stuckSince > 20000) { note('stuck loading', `busy element for ${Math.round((Date.now() - stuckSince) / 1000)} s`); stuckSince = 0; } } else stuckSince = 0;
  if (st && st.html < 200) note('blank screen', 'body nearly empty');
  if (findings.length && findings[findings.length - 1].step === log.length && !findings[findings.length - 1].shot) { const f = findings[findings.length - 1]; f.shot = `${OUT}/f${findings.length}.png`; await p.screenshot({path: f.shot}).catch(() => {}); }
  if (i % 40 === 39) await ledgerCheck('step ' + (i + 1));
  if (Date.now() - t0 > 40 * 60000) { log.push('time limit'); break; }
}
await ledgerCheck('end');
await b.close();
const summary = {seed: SEED, role, mode, theme, viewport: W + 'x' + H, company: C, steps: log.length, minutes: Math.round((Date.now() - t0) / 60000), findings: findings.map(f => ({kind: f.kind, detail: f.detail, step: f.step, shot: f.shot}))};
fs.writeFileSync(`${OUT}/findings.json`, JSON.stringify({summary, findings, log}, null, 1));
console.log(JSON.stringify(summary));
