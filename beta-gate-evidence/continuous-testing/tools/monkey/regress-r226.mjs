// R226 regressions. Each check fails on R225 and passes on R226. OLD=1 serves the R225 portal, output and theme files
// (from /srv/gate/bk/pre-r226) to the browser, to show the check failing before the fix. Synthetic test companies only.
// Writes /srv/gate/ev/monkey-regress-r226.json. ONLY=MR-81,MR-82 selects checks.
import {S, sql, rec, save} from '../lib.mjs'; import fs from 'fs';
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const A = 'R226', ONLY = (process.env.ONLY || '').split(',').filter(Boolean), OLD = process.env.OLD === '1';
const t = async (id, title, fn) => { if (ONLY.length && !ONLY.includes(id)) return; try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', typeof r.info === 'string' ? r.info : JSON.stringify(r.info)); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).split('\n')[0].slice(0, 300)); } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const stamp = Date.now().toString(36);
const mk = async (name, country, currency, province = '') => { const r = await o.call('companies', {method: 'POST', company: false, json: {name: name + ' ' + stamp, province, country, businessType: 'corporation', currency, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01'}}); const id = r.b?.company?.id; if (!id) throw Error('company ' + r.s + ' ' + JSON.stringify(r.b).slice(0, 200)); try { sql(`INSERT INTO company_onboarding (company_id,required,steps_json,completed_at,tour_done_at) VALUES ('${id}',0,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE completed_at=UTC_TIMESTAMP(),tour_done_at=UTC_TIMESTAMP()`); } catch {} return id; };
const UK = await mk('R226 Words Ltd', 'United Kingdom', 'GBP'), CA = await mk('R226 Maple Inc', 'Canada', 'CAD', 'ON');
const OLDFILES = {'tegh-portal-v5990.js': 'application/javascript', 'tegh-professional-output-v5990.js': 'application/javascript', 'tegh-theme-r203.css': 'text/css'};
async function open(cid, {email = 'owner@gate.test', pw = process.env.GATE_OWNER_PW, w = 1440, h = 900, init = null, scheme = 'light'} = {}) {
  const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
  const ctx = await b.newContext({viewport: {width: w, height: h}, ignoreHTTPSErrors: true, colorScheme: scheme});
  const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
  if (OLD) for (const [f, type] of Object.entries(OLDFILES)) await ctx.route(new RegExp(f.replace(/[.-]/g, '\\$&')), r => r.fulfill({contentType: type, body: fs.readFileSync('/srv/gate/bk/pre-r226/assets/' + f, 'utf8')}));
  const p = await ctx.newPage(); await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
  const reqs = []; p.on('request', r => { if (/\/api\//.test(r.url())) reqs.push(decodeURIComponent(r.url().replace(/^.*route=/, '').split('&')[0])); });
  await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
  await p.evaluate(([id, init]) => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); if (init) for (const [k, v] of Object.entries(init)) localStorage.setItem(k, v); }, [cid, init]);
  await p.fill('#sr-login-form input[name=email]', email); await p.fill('#sr-login-form input[name=password]', pw); await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(2500);
  return {b, p, reqs};
}
const lastPage = p => p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return {key: pg?.dataset.srpPage || '', h1: pg?.querySelector('h1')?.textContent.trim() || '', text: pg?.innerText || ''}; });
const route = async (p, k, wait = 3500) => { await p.evaluate(k => { history.replaceState({...(history.state || {}), teghRoute: k}, '', location.pathname + location.search + '#tegh=' + encodeURIComponent(k)); window.dispatchEvent(new PopStateEvent('popstate', {state: {teghRoute: k}})); }, k); await p.waitForTimeout(wait); };
const L1 = 'company_8c317656b7a32ad80ca82442b173e5ac', INE = 'company_4ddea9168570335c914115148d803196';
const errs = p => { const e = []; p.on('pageerror', x => e.push(String(x.message || x))); return e; };
const lum = c => { const m = String(c).match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };

await t('MR-89', 'Company Details of a UK company says "Registered to charge sales tax, VAT or GST" and "Tax registration number", hides the GST/HST rate and PST fields; a Canadian company still says GST/HST (R225: the UK company showed "Registered for GST/HST" and a GST/HST rate)', async () => {
  const out = {};
  for (const [k, cid] of [['uk', UK], ['ca', CA]]) {
    const {b, p} = await open(cid);
    try { await p.evaluate(() => TeghPortal.openCompanyDetails?.() ?? null); await route(p, 'company-details', 4000);
      out[k] = await p.evaluate(() => { const f = document.querySelector('[data-company-form]'); const vis = el => !!el && el.getClientRects().length > 0 && !el.closest('[hidden]'); const txt = f ? [...f.querySelectorAll('label')].filter(vis).map(l => l.textContent.trim().split('\n')[0]).join(' | ') : ''; return {gst: /GST\/HST/.test(txt), reg: [...(f?.querySelectorAll('label.srp-check') || [])].filter(vis).map(l => l.textContent.trim()), pst: vis(f?.querySelector('[data-pst-registered]'))}; });
    } finally { await b.close(); }
  }
  return {ok: !out.uk.gst && out.uk.reg.some(x => /sales tax, VAT or GST/.test(x)) && !out.uk.pst && out.ca.gst && out.ca.reg.some(x => /GST\/HST/.test(x)), info: out};
});

await t('MR-90', 'Audit History › Run integrity check records the check and redraws the page without a browser error (R225, shown by answering the audit list 1.5 s late: the POST ran while the audit list was loading, the list read was thrown away as "workspace changed" and the click raised an unhandled error)', async () => {
  const {b, p} = await open(CA); const e = errs(p);
  try { await route(p, 'audit-history', 5000); await p.route(/audit-history/, async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); }); /* the audit list answers after the integrity POST, as on a busy server */ const btn = p.locator('[data-run-integrity]').last(); await btn.click(); await p.waitForTimeout(5000);
    const r = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return {head: [...(pg?.querySelectorAll('.srp-integrity-head h2') || [])].map(h => h.textContent.trim()), alert: !!pg?.querySelector('.srp-alert'), text: /workspace changed/i.test(document.body.innerText)}; });
    return {ok: e.length === 0 && !r.alert && !r.text && r.head.some(h => /Critical checks passed|Review required/i.test(h)), info: {...r, errors: e.slice(0, 2)}};
  } finally { await b.close(); }
});

await t('MR-91', 'Help Centre: the heading band\'s small heading, sentence and search label are readable (contrast 4.5:1 or more against the band) in light and dark (R225: dark brown text on the copper band, about 1.5:1)', async () => {
  const out = {};
  for (const theme of ['light', 'dark']) {
    const {b, p} = await open(CA, {scheme: theme});
    try { await route(p, 'faq', 3500); out[theme + 'Attr'] = await p.evaluate(() => document.documentElement.dataset.teghTheme);
      out[theme] = await p.evaluate(() => { const h = document.querySelector('.srp-faq-hero'); if (!h) return null; const bg = getComputedStyle(h).backgroundColor; return {bg, items: [...h.querySelectorAll(':scope>div>span, p, label>span')].map(x => ({t: x.textContent.trim().slice(0, 24), c: getComputedStyle(x).color, o: getComputedStyle(x).opacity}))}; });
    } finally { await b.close(); }
  }
  const ratio = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const res = Object.fromEntries(Object.entries(out).filter(([k]) => !k.endsWith('Attr')).map(([k, v]) => [k, v ? v.items.map(i => ({t: i.t, r: Math.round(ratio(v.bg, i.c) * 10) / 10})) : null]));
  return {ok: Object.values(res).every(v => v && v.length >= 3 && v.every(i => i.r >= 4.5)), info: res};
});

await t('MR-92', 'India edition: the India payroll pages (Pay Runs, Salary Structures, Payroll Registers) each have their own title and route, with no tab row repeating the Payroll menu, and a page reload keeps the page (R225: one "Payroll" page with Pay runs / Salary structures / Registers tabs)', async () => {
  const {b, p} = await open(INE); const out = {};
  try { for (const [k, title] of [['india-payroll-runs', 'Pay Runs'], ['india-payroll-structures', 'Salary Structures'], ['india-payroll-registers', 'Payroll Registers']]) { await route(p, k, 4000); const pg = await lastPage(p); out[k] = {h1: pg.h1, key: pg.key, tabs: await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); return pg?.querySelectorAll('[data-in5-tab]').length || 0; }), want: title}; }
    await p.reload({waitUntil: 'networkidle'}); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 60000}); await p.waitForTimeout(4000); out.afterReload = (await lastPage(p)).h1; }
  finally { await b.close(); }
  return {ok: ['india-payroll-runs', 'india-payroll-structures', 'india-payroll-registers'].every(k => out[k].h1 === out[k].want && out[k].key === k && out[k].tabs === 0) && out.afterReload === 'Payroll Registers', info: out};
});

await t('MR-93', 'Account & Access: short values (Standard, Company Owner) are never split inside a word, at 1440 and 1920 (R225: the Mode column showed "Standar / d")', async () => {
  const out = {};
  for (const w of [1440, 1920]) { const {b, p} = await open(L1, {w}); try { await route(p, 'account-access', 4000); out[w] = await p.evaluate(() => { const r = document.createRange(); return [...document.querySelectorAll('.srp-page td')].filter(td => /^(Standard|Restricted|Read only)$/.test(td.textContent.trim())).slice(0, 30).filter(td => { r.selectNodeContents(td); return r.getClientRects().length > 1; }).length; }); } finally { await b.close(); } }
  return {ok: Object.values(out).every(n => n === 0), info: {splitCells: out}};
});

await t('MR-94', 'New Expense Voucher: Amount Entry, Amount and Expense Category boxes start at the same height; the "(net, before tax)" note sits under the Amount box (R225: the note pushed the Amount box 26 px lower)', async () => {
  const {b, p} = await open(CA);
  try { await route(p, 'expense-vouchers', 4500);
    const r = await p.evaluate(() => { const top = sel => { const el = [...document.querySelectorAll(sel)].filter(x => x.getClientRects().length).pop(); return el ? Math.round(el.getBoundingClientRect().top) : null; }; const hint = [...document.querySelectorAll('[data-expense-amount-hint]')].filter(x => x.getClientRects().length).pop(); return {entry: top('select[name="taxEntryMode"]'), amount: top('input[name="amount"]'), category: top('select[name="categoryAccountId"],select[name="expenseAccountId"],select[name="accountId"]'), hintBelow: hint ? hint.getBoundingClientRect().top > hint.parentElement.querySelector('input[name="amount"]').getBoundingClientRect().bottom - 1 : null}; });
    return {ok: r.amount !== null && r.category !== null && Math.abs(r.category - r.amount) <= 2 && (Math.abs(r.entry - r.amount) > 40 || Math.abs(r.entry - r.amount) <= 2) && r.hintBelow === true, info: r};
  } finally { await b.close(); }
});

await t('MR-95', 'Bank Transactions filters at 768 and 1440: every label sits above its box, no two fields overlap, the search box is wide enough for its hint, and Apply / Clear / Refresh newest are together on one row (R225: inline From / To / Bank Account beside stacked labels, a 83 px search box at 768 and buttons scattered)', async () => {
  const out = {};
  for (const w of [768, 1440]) { const {b, p} = await open(L1, {w}); try { await route(p, 'bank-transactions', 5000);
    out[w] = await p.evaluate(() => { const f = [...document.querySelectorAll('form.srp-register-filter')].filter(x => x.getClientRects().length).pop(); if (!f) return null; const labs = [...f.querySelectorAll(':scope>label')]; const rects = labs.map(l => l.getBoundingClientRect()); let overlap = 0; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], c = rects[j]; if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) overlap++; } const inline = labs.filter(l => { const ctl = l.querySelector('input,select'); const txt = [...l.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()) || l.querySelector('span:not(.r27-sr-only)'); if (!ctl || !txt) return false; const r = document.createRange(); r.selectNodeContents(txt); const tr = r.getBoundingClientRect(); return tr.width > 0 && tr.bottom > ctl.getBoundingClientRect().top + 2; }).map(l => l.textContent.trim().slice(0, 14)); const q = f.querySelector('input[name="q"]').getBoundingClientRect().width; const bt = [...f.querySelectorAll('button')].map(x => Math.round(x.getBoundingClientRect().top)); return {overlap, inline, search: Math.round(q), buttonRows: new Set(bt).size}; });
  } finally { await b.close(); } }
  return {ok: Object.values(out).every(v => v && v.overlap === 0 && v.inline.length === 0 && v.search >= 300 && v.buttonRows === 1), info: out};
});

await t('MR-96', 'Phone (390 px): Account & Access cards use the full width and Tegh Native Intelligence keeps space between "Not checked" and Check Local Storage (R225: the Company Access card used 228 of 347 px and the button touched the text)', async () => {
  const out = {};
  { const {b, p} = await open(L1, {w: 390, h: 844}); try { await route(p, 'account-access', 4000); out.access = await p.evaluate(() => { const h = [...document.querySelectorAll('.srp-page h2,.srp-page h3')].find(x => /Company Access/.test(x.textContent)); const c = h?.closest('.srp-card'); return c ? Math.round(c.getBoundingClientRect().width / c.parentElement.getBoundingClientRect().width * 100) : null; });
    await route(p, 'tegh-connections', 4000); out.storage = await p.evaluate(() => { const s = document.querySelector('[data-native-storage-size]'), bt = document.querySelector('[data-native-storage-check]'); if (!s || !bt) return null; const a = s.getBoundingClientRect(), c = bt.getBoundingClientRect(); return {gapX: Math.round(c.left - a.right), gapY: Math.round(c.top - a.bottom)}; }); } finally { await b.close(); } }
  return {ok: out.access >= 95 && out.storage && (out.storage.gapX >= 8 || out.storage.gapY >= 4), info: out};
});

save(OLD ? 'monkey-regress-r226-old.json' : 'monkey-regress-r226.json');
