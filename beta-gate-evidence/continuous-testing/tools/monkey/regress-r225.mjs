// R225 regressions. Each check fails on R224 and passes on R225. OLD=1 serves the R224 portal, output and theme files
// (from /srv/gate/bk/pre-r225) to the browser, to show the check failing before the fix. Synthetic test companies only.
// Writes /srv/gate/ev/monkey-regress-r225.json. ONLY=MR-81,MR-82 selects checks.
import {S, sql, rec, save} from '../lib.mjs'; import fs from 'fs';
const {chromium} = await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const A = 'R225', ONLY = (process.env.ONLY || '').split(',').filter(Boolean), OLD = process.env.OLD === '1';
const t = async (id, title, fn) => { if (ONLY.length && !ONLY.includes(id)) return; try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', typeof r.info === 'string' ? r.info : JSON.stringify(r.info)); } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).split('\n')[0].slice(0, 300)); } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const stamp = Date.now().toString(36);
const mk = async (name, country, currency, province = '') => { const r = await o.call('companies', {method: 'POST', company: false, json: {name: name + ' ' + stamp, province, country, businessType: 'corporation', currency, accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01'}}); const id = r.b?.company?.id; if (!id) throw Error('company ' + r.s + ' ' + JSON.stringify(r.b).slice(0, 200)); try { sql(`INSERT INTO company_onboarding (company_id,required,steps_json,completed_at,tour_done_at) VALUES ('${id}',0,'{}',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE completed_at=UTC_TIMESTAMP(),tour_done_at=UTC_TIMESTAMP()`); } catch {} return id; };
const UK = await mk('R225 Words Ltd', 'United Kingdom', 'GBP'), CA = await mk('R225 Maple Inc', 'Canada', 'CAD', 'ON');
const OLDFILES = {'tegh-portal-v5990.js': 'application/javascript', 'tegh-professional-output-v5990.js': 'application/javascript', 'tegh-theme-r203.css': 'text/css'};
async function open(cid, {email = 'owner@gate.test', pw = process.env.GATE_OWNER_PW, w = 1440, h = 900, init = null} = {}) {
  const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
  const ctx = await b.newContext({viewport: {width: w, height: h}, ignoreHTTPSErrors: true});
  const sh = Number(process.env.GATE_CLOCK_SHIFT_SECONDS || 0) * 1000; if (sh > 0) { await ctx.clock.install({time: Date.now() - sh}); await ctx.clock.resume(); }
  if (OLD) for (const [f, type] of Object.entries(OLDFILES)) await ctx.route(new RegExp(f.replace(/[.-]/g, '\\$&')), r => r.fulfill({contentType: type, body: fs.readFileSync('/srv/gate/bk/pre-r225/assets/' + f, 'utf8')}));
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
const ownerId = sql("SELECT id FROM users WHERE email='owner@gate.test'").trim();
const guidedKey = cid => `tegh-experience-mode-v2:${ownerId}:${cid}`;

await t('MR-81', 'Guided mode is for Canadian companies only: a UK company with a saved Guided choice opens in Full Accounting, Guided cannot be chosen (switch refused, settings button disabled with a note, Guided Home opens the dashboard); a Canadian company can still switch to Guided (R224: the UK company opened Guided with Canadian GST/HST screens)', async () => {
  const out = {};
  let {b, p} = await open(UK, {init: {[guidedKey(UK)]: 'owner'}});
  try {
    out.ukMode = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode);
    out.ukSwitch = await p.evaluate(() => TeghPortal.switchBookkeepingMode('owner'));
    await p.waitForTimeout(1500); out.ukModeAfter = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode);
    await p.evaluate(() => TeghPortal.openGuidedBookkeeping()); await p.waitForTimeout(3000); out.ukGuidedHome = (await lastPage(p)).key;
    await p.evaluate(() => TeghPortal.openBookkeepingModeSettings()); await p.waitForTimeout(2000);
    out.ukSettings = await p.evaluate(() => { const b = document.querySelector('.srp-page:last-of-type [data-settings-mode="owner"]') || [...document.querySelectorAll('[data-settings-mode="owner"]')].pop(); return {disabled: !!b?.disabled, note: (document.querySelector('#in-guided-note')?.textContent || '').trim()}; });
  } finally { await b.close(); }
  ({b, p} = await open(CA));
  try { out.caSwitch = await p.evaluate(() => TeghPortal.switchBookkeepingMode('owner')); await p.waitForTimeout(2000); out.caMode = await p.evaluate(() => document.documentElement.dataset.bookkeepingMode); await p.evaluate(() => TeghPortal.switchBookkeepingMode('accountant')); await p.waitForTimeout(1500); } finally { await b.close(); }
  return {ok: out.ukMode === 'full-accounting' && out.ukSwitch === false && out.ukModeAfter === 'full-accounting' && out.ukGuidedHome !== 'guided-bookkeeping' && out.ukSettings.disabled && /Canadian companies/.test(out.ukSettings.note) && out.caSwitch === true && out.caMode === 'guided', info: out};
});

await t('MR-82', 'The welcome screen of a UK company offers only Full Accounting and says why (R224: it offered Guided)', async () => {
  const {b, p} = await open(UK);
  try {
    await p.evaluate(() => TeghPortal.openWelcome?.()); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const s = document.querySelector('.srp-welcome-scrim'); const g = s?.querySelector('[data-owner]'); return {open: !!s, guidedVisible: !!g && g.getBoundingClientRect().width > 0 && !g.hidden, note: (s?.querySelector('[data-r225-guided-note]')?.textContent || '').trim()}; });
    return {ok: r.open && !r.guidedVisible && /Canadian companies/.test(r.note), info: r};
  } finally { await b.close(); }
});

await t('MR-83', 'A stock keeper opening Customers, Invoices, Vendors or the Day Book by link sees only the title, back button and "This screen is not part of your role": no New Invoice / New Customer / New Vendor, search, filters or Generate Report (R224: all of them showed and the server refused them)', async () => {
  const SK = await mk('R225 Stock Room Ltd', 'Canada', 'CAD', 'ON');
  const ed = sql("SELECT id FROM users WHERE email='editor@gate.test'").trim();
  sql(`INSERT INTO company_members (company_id,user_id,role,status) VALUES ('${SK}','${ed}','stock_keeper','active') ON DUPLICATE KEY UPDATE role='stock_keeper',status='active'`);
  const {b, p} = await open(SK, {email: 'editor@gate.test', pw: process.env.GATE_MEMBER_PW}); const out = {};
  try {
    for (const r of ['customers', 'invoices', 'vendors', 'day-book']) {
      await route(p, r, 4500);
      out[r] = await p.evaluate(() => { const pg = [...document.querySelectorAll('.srp-page')].filter(x => x.getClientRects().length).pop(); const vis = el => { const z = el.getBoundingClientRect(); return z.width > 0 && z.height > 0; };
        const controls = [...(pg?.querySelectorAll('button,input,select,summary') || [])].filter(vis).filter(x => !x.matches('.srp-back,.r22-return')).map(x => (x.textContent || x.placeholder || x.name || x.tagName).trim().slice(0, 30));
        return {role: /not part of your role/.test(pg?.innerText || ''), controls}; });
    }
  } finally { await b.close(); }
  return {ok: Object.values(out).every(v => v.role && v.controls.length === 0), info: out};
});

await t('MR-84', 'A UK company never gets the Canadian payroll manager: Employees and Payroll History open its own payroll screens (no "Canadian payroll is available only when the company base currency is CAD"); Payroll Verification and Payroll updates show their own Canada-only note under their own title (R224: CAD error on three screens; the Payroll updates note sat under "Payroll Remittance Records")', async () => {
  const {b, p} = await open(UK); const out = {};
  try {
    await p.evaluate(() => TeghPortal.openPayrollManager('employees')); await p.waitForTimeout(3000); out.manager = await lastPage(p);
    await route(p, 'payroll-history'); out.history = await lastPage(p);
    await route(p, 'payroll-remittance'); out.remit = await lastPage(p);
    await route(p, 'payroll-verification'); out.verify = await lastPage(p);
    await route(p, 'rates'); out.rates = await lastPage(p);
  } finally { await b.close(); }
  const cad = x => /Canadian payroll is available only/.test(x.text);
  const brief = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, {key: v.key, h1: v.h1, cad: cad(v)}]));
  return {ok: !cad(out.manager) && out.manager.key === 'world-payroll' && !cad(out.history) && out.history.key === 'world-payroll' && /is for Canadian companies/.test(out.verify.text) && /Payroll Verification/i.test(out.verify.h1) && /is for Canadian companies/.test(out.rates.text) && /Payroll updates/i.test(out.rates.h1) && /Remittance/i.test(out.remit.h1), info: brief};
});

await t('MR-85', 'Tax Codes and Company Setup of a UK company use no Canadian wording: no "Add Canadian tax codes", GST/HST, PST/QST or GIFI (R224: both did)', async () => {
  const {b, p} = await open(UK); const out = {};
  try {
    await p.evaluate(() => TeghPortal.openTaxCodes()); await p.waitForTimeout(3500); const tc = await lastPage(p);
    await p.evaluate(() => TeghPortal.openCompanySetup()); await p.waitForTimeout(3000); const cs = await lastPage(p);
    const W = /Add Canadian tax codes|GST\/HST|\bHST\b|\bPST\b|\bQST\b|GIFI/g;
    out.taxCodes = [...new Set(tc.text.match(W) || [])]; out.companySetup = [...new Set(cs.text.match(W) || [])]; out.keys = [tc.key, cs.key];
  } finally { await b.close(); }
  return {ok: out.taxCodes.length === 0 && out.companySetup.length === 0 && out.keys[0] === 'tax-codes' && out.keys[1] === 'company-setup', info: out};
});

await t('MR-86', 'The Bookkeeping Guide follows the selected company: no GST/HST or GIFI for a UK company, GST/HST and GIFI still for a Canadian one (R224: built before the company was known, so every company got the Canadian text)', async () => {
  const read = async cid => { const {b, p} = await open(cid); try { let all = ''; for (const i of [0, 7]) { await p.evaluate(i => TeghPortal.openIntroTutorial(i, false), i); await p.waitForTimeout(1200); all += await p.evaluate(() => document.querySelector('.srp-tutorial-scrim')?.innerText || ''); await p.keyboard.press('Escape'); await p.waitForTimeout(300); } return all; } finally { await b.close(); } };
  const uk = await read(UK), ca = await read(CA);
  const ukHits = [...new Set(uk.match(/GST\/HST|\bPST\b|GIFI/g) || [])], caHits = [...new Set(ca.match(/GST\/HST|GIFI/g) || [])];
  return {ok: uk.length > 50 && ukHits.length === 0 && caHits.includes('GIFI') && caHits.includes('GST/HST'), info: {ukHits, caHits, ukLen: uk.length}};
});

await t('MR-87', 'The new dashboard shows the Tegh brief with its lines and "See all insights" (R224: only the classic dashboard had it)', async () => {
  const cur = (await o.call('site-admin', {company: false})).b.groups.release; const startFile = '/srv/gate/.release-start-r225.json';
  const start = fs.existsSync(startFile) ? JSON.parse(fs.readFileSync(startFile, 'utf8')) : cur.value; fs.writeFileSync(startFile, JSON.stringify(start));
  const set = async v => { const c = (await o.call('site-admin', {company: false})).b.groups.release; return o.call('site-admin/save', {method: 'POST', company: false, json: {groups: {release: {value: {...c.value, newDashboard: v}, revision: c.revision}}, reason: 'R225 gate'}}); };
  const R144 = JSON.parse(fs.readFileSync('/srv/gate/t/ids.json')).R144;
  try {
    await set('everyone');
    const {b, p} = await open(R144);
    try {
      await p.evaluate(() => TeghPortal.openDashboard()); await p.waitForTimeout(7000);
      const r = await p.evaluate(() => ({newDash: !!document.querySelector('.r177-dash'), brief: !!document.querySelector('.r177-dash [data-r144-brief]'), lines: document.querySelectorAll('.r177-dash [data-r144-brief] li').length, link: !!document.querySelector('.r177-dash [data-r144-open-insights]')}));
      await p.screenshot({path: `/srv/gate/ev/shots/r225-newdash-brief${OLD ? '-old' : ''}.png`, fullPage: false});
      return {ok: r.newDash && r.brief && r.lines > 0 && r.link, info: r};
    } finally { await b.close(); }
  } finally { await set(start.newDashboard || 'off'); fs.rmSync(startFile, {force: true}); }
});

await t('MR-88', 'Reconcile Account no longer downloads the whole company workspace; it reads the bank account list (R224: one workspace request, about 6 MB on a large company)', async () => {
  const {b, p, reqs} = await open(CA);
  try {
    await p.evaluate(() => TeghPortal.openDashboard()); await p.waitForTimeout(1500); const before = reqs.length;
    await p.evaluate(() => TeghPortal.openBankReconciliationCompletion()); await p.waitForTimeout(4000);
    const mine = reqs.slice(before); const pg = await lastPage(p);
    return {ok: !mine.includes('workspace') && mine.includes('bank-accounts') && pg.key === 'bank-reconciliation-complete', info: {requests: mine, page: pg.key}};
  } finally { await b.close(); }
});

save(OLD ? 'monkey-regress-r225-old.json' : 'monkey-regress-r225.json');
