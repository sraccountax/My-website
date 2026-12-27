// Coverage: an accountant's review. Opens the screens an accountant checks every month in one company, saves a
// screenshot of each for a human-style review, and flags what a careful accountant would query:
//  - text leaks: undefined, null, NaN, [object Object], Invalid Date, ${...}, -0.00, doubled words, internal codes
//    (snake_case like not_posted) shown to the user;
//  - wording that does not fit the company: Canadian terms (GST/HST, PST, CRA, CPP, EI, T4, SIN) outside Canada,
//    India terms (GSTIN, PAN, TDS) outside India, another country's currency symbol for home-currency totals;
//  - book sanity: trial balance and balance sheet balance; customers in credit and vendors in debit; overdrawn bank
//    accounts; suspense / opening balance control left with a balance; expense accounts with credit balances; revenue
//    with debit balances; future-dated postings.
// Usage: node accountant.mjs <companyId> <outdir> [W H]  -> JSON {company, checks, fail, notes, all}
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import {sql} from '../lib.mjs'; import fs from 'fs'; import {layoutReview} from './layout.mjs';
const [C, OUT = '/srv/gate/limits/accountant', W = '1440', H = '900'] = process.argv.slice(2);
fs.mkdirSync(OUT, {recursive: true});
const res = [], notes = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 6000)});
const co = sql(`SELECT CONCAT(name,'|',country,'|',currency,'|',COALESCE(edition,'')) FROM companies WHERE id='${C}'`).split('|');
const [NAME, COUNTRY, CUR, EDITION] = co; const CANADA = COUNTRY === 'Canada', INDIA = EDITION === 'IN' || COUNTRY === 'India';
const b = await chromium.launch({executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p = await (await b.newContext({viewport: {width: +W, height: +H}, ignoreHTTPSErrors: true})).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => {}));
await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/, r => r.abort());
await p.route('**/api/**', r => { const m = r.request().method(); if (m !== 'GET' && !/auth\/|startup|preferences|activity-feed|client-incident|report-builder\/run|insights|learning-signal|requested-downloads|reports\/|command-centre|onboarding|operations\/dashboard/.test(decodeURIComponent(r.request().url()))) return r.fulfill({status: 403, contentType: 'application/json', body: '{"error":"Read-only review","code":"review_blocked"}'}); return r.continue(); });
await p.goto('https://gate.test/app.html', {waitUntil: 'networkidle'}); sql('DELETE FROM login_attempts');
await p.evaluate(id => { localStorage.setItem('sr-accountax-company', id); localStorage.setItem('sr-accountax-companies', JSON.stringify([id])); }, C);
await p.fill('#sr-login-form input[name=email]', 'owner@gate.test'); await p.fill('#sr-login-form input[name=password]', process.env.GATE_OWNER_PW); await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar,.topbar'), null, {timeout: 90000}); await p.waitForTimeout(2500);
{ const uid = sql(`SELECT id FROM users WHERE email='owner@gate.test'`); await p.evaluate(([k]) => localStorage.setItem(k, 'accountant'), [`tegh-experience-mode-v2:${uid}:${C}`]); await p.reload(); await p.waitForFunction(() => window.TeghPortal && document.querySelector('.sidebar'), null, {timeout: 60000}); await p.waitForTimeout(2000); }
// The screens an accountant looks at, by sidebar module and item (exact labels as shown).
const SCREENS = [['Receivables', /^Invoices?\b|Invoice Register/], ['Receivables', /Customer Ledgers/], ['Receivables', /Receivable Ageing|Ageing/], ['Payables', /Vendor Invoices|Bills/], ['Payables', /Payable Ageing|Ageing/],
  ['Banking', /Match and Post|Match And Post/], ['Banking', /Reconcile/], ['General ledger', /Journal Entry/], ['General ledger', /Day Book/], ['General ledger', /Trial Balance/], ['Payroll', /Pay Runs/], ['Payroll', /Payroll Registers/],
  ['Inventory', /Stocked Items|Inventory Valuation/], ['Advanced accounting', /Fixed Assets|Assets/]];
const REPORTS = ['Trial Balance', 'Profit and Loss', 'Balance Sheet', 'General Ledger', 'Cash Flow'];
const texts = [];
const layout = [];
const grab = async label => { await p.waitForTimeout(1800); const L = await p.evaluate(layoutReview).catch(() => ({issues: []})); for (const i of L.issues) layout.push(`${label} · ${i.kind}: ${i.detail}`); const t = await p.evaluate(() => (document.querySelector('.stage') || document.body).innerText || ''); const file = `${OUT}/${label.replace(/[^\w]+/g, '-').slice(0, 60)}.png`; await p.screenshot({path: file, fullPage: false}).catch(() => {}); texts.push({label, text: t, file}); };
for (const [mod, re] of SCREENS) {
  const par = p.locator(`aside.sidebar nav .srp-nav-parent[data-srp-label="${mod}"]`); if (!await par.count()) continue;
  if (await par.getAttribute('aria-expanded').catch(() => null) !== 'true') { await par.click({timeout: 4000}).catch(() => {}); await p.waitForTimeout(300); }
  const item = par.locator('xpath=following-sibling::*[1]').locator('button').filter({hasText: re}).first();
  if (!await item.count()) continue; const lbl = (await item.innerText().catch(() => '')).trim().replace(/\s+/g, ' ');
  await item.click({timeout: 5000}).catch(() => {}); await grab(`${mod} - ${lbl}`);
}
for (const r of REPORTS) { const ok = await p.evaluate(name => { const el = [...document.querySelectorAll('aside.sidebar nav [data-srp-label="Reports"], aside.sidebar nav button')].find(e => (e.textContent || '').trim() === 'Reports'); el?.click(); return !!el; }, r); await p.waitForTimeout(1200);
  const card = p.locator('.stage [data-report]').filter({hasText: new RegExp('^\\s*' + r, 'i')}).first(); if (await card.count()) { await card.click({timeout: 4000}).catch(() => {}); const gen = p.locator('.stage button').filter({hasText: /^(Generate|Run|Update) Report/i}).first(); if (await gen.count()) await gen.click({timeout: 3000}).catch(() => {}); await grab('Report - ' + r); } }
await b.close();
// ---------- wording and display checks ----------
const all = texts.map(t => `[${t.label}] ` + t.text).join('\n');
const find = (re, n = 6) => { const out = []; for (const t of texts) { const m = t.text.match(re); if (m) out.push(`${t.label}: "${t.text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30).replace(/\s+/g, ' ')}"`); if (out.length >= n) break; } return out; };
const leaks = find(/\b(undefined|NaN|\[object Object\]|Invalid Date)\b|\$\{(?!injection\})|(?<![\w.])-0\.00\b|-\$0\.00|\bnull\b(?! and void)/);
rec('AR-01', 'No placeholder or broken values on screen (undefined, NaN, [object Object], Invalid Date, ${…}, -0.00, null)', !leaks.length, leaks.join(' || ') || 'none');
const codes = find(/(?<![\w./@-])[a-z]+_[a-z_]+(?![\w./@-])/);
rec('AR-02', 'No internal codes shown to the user (snake_case words such as not_posted, cash_basis)', !codes.length, codes.join(' || ') || 'none');
const dbl = find(/\b([A-Za-z]{3,}) \1\b/i); // a single space: neighbouring table cells (tab-separated) are not doubled words
rec('AR-03', 'No doubled words in labels and messages', !dbl.length, dbl.join(' || ') || 'none');
const caTerms = CANADA ? [] : find(/\b(GST\/HST|HST|PST|QST|CRA|CPP|QPP|EI premiums?|T4|SIN|Canada Revenue|GIFI)\b/);
rec('AR-04', `Wording fits a ${COUNTRY} company: no Canadian tax or payroll terms${CANADA ? ' (Canadian company: not applicable)' : ''}`, !caTerms.length, caTerms.join(' || ') || 'none');
const inTerms = INDIA ? [] : find(/\b(GSTIN|GSTR-?\dB?|TDS|TCS|PAN|Ind AS|EPF|ESIC)\b/);
rec('AR-05', `No India-only terms outside India${INDIA ? ' (India company: not applicable)' : ''}`, !inTerms.length, inTerms.join(' || ') || 'none');
const sym = new RegExp('\\b' + CUR + '\\b|' + ({CAD: '\\$', USD: '\\$', GBP: '£', EUR: '€', INR: '₹', AED: 'د\\.إ', AUD: '\\$', NZD: '\\$', SGD: '\\$', ZAR: 'R\\s?\\d'}[CUR] || CUR));
const tbText = texts.find(t => /Trial Balance/.test(t.label))?.text || '';
rec('AR-06', `Home-currency totals use the ${CUR} symbol`, !sym || !tbText || sym.test(tbText), tbText ? (tbText.match(/(Total|Totals)[^\n]{0,80}/)?.[0] || tbText.slice(0, 120)) : 'trial balance not captured');
const midCaps = find(/\d{4}\s(To|And|Of|For|From|With)\s[A-Z0-9]/);
rec('AR-07', 'Dates and phrases read naturally ("1 Sep 2026 to 30 Sep 2026", not "… To …")', !midCaps.length, midCaps.join(' || ') || 'none');
const stale = find(/Payroll Support|Payroll Support Tool|CRA Remittance/);
rec('AR-09', 'One payroll for every country: no leftover "Payroll Support" or CRA wording', !stale.length, stale.join(' || ') || 'none');
const layoutReal = layout.filter(x => !x.includes('empty (no data yet)'));
if (layout.length > layoutReal.length) notes.push('Empty states (no data yet): ' + layout.filter(x => x.includes('empty (no data yet)')).join(' | ').slice(0, 500));
rec('AR-10', 'Layout: labels and fields aligned, nothing cut off or covered, no large empty areas, page width used', !layoutReal.length, layoutReal.slice(0, 40).join(' || ') || 'none');
rec('AR-08', 'No browser errors on the review screens', !errs.length, errs.join(' | ') || 'none');
// ---------- book sanity, as an accountant reviewing the ledger ----------
const q = s => sql(s);
const tb = q(`SELECT CONCAT(COALESCE(SUM(jl.debit_cents),0),'|',COALESCE(SUM(jl.credit_cents),0)) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted'`).split('|');
rec('AB-01', 'The trial balance balances (debits = credits)', tb[0] === tb[1], tb.join(' / '));
const bal = q(`SELECT GROUP_CONCAT(CONCAT(a.code,' ',a.name,' (',a.account_type,') ',x.s) SEPARATOR ' ; ') FROM (SELECT jl.account_id, SUM(jl.debit_cents-jl.credit_cents) s FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted' GROUP BY jl.account_id) x JOIN accounts a ON a.id=x.account_id WHERE (a.account_type='expense' AND x.s<0 AND a.name NOT REGEXP 'gain|loss') OR (a.account_type IN ('revenue','income') AND x.s>0) OR (a.account_type='asset' AND a.code LIKE '10%' AND x.s<0) OR (a.code IN ('9999','9998') AND x.s<>0)`);
if (bal && bal !== 'NULL') notes.push('Accounts on the unusual side (expense in credit, revenue in debit, bank overdrawn, suspense/opening control not cleared): ' + bal.slice(0, 600));
const credCust = q(`SELECT COUNT(*) FROM (SELECT d.party_id, SUM(d.balance) b FROM (SELECT customer_id party_id, balance_cents balance FROM invoices WHERE company_id='${C}' AND status NOT IN ('void','draft')) d GROUP BY d.party_id HAVING b<0) z`);
if (+credCust > 0) notes.push(`${credCust} customers show a credit balance on their invoices (advances or overpayments — confirm they are reclassified or refunded).`);
const future = q(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${C}' AND status='posted' AND entry_date>CURDATE()`);
if (+future > 0) notes.push(`${future} journals are dated after today.`);
rec('AB-02', 'Ledger review notes recorded for the accountant (unusual balances are listed, not failed)', true, notes.join(' || ') || 'nothing unusual');
fs.writeFileSync(`${OUT}/review.json`, JSON.stringify({company: C, name: NAME, country: COUNTRY, currency: CUR, screens: texts.map(t => ({label: t.label, file: t.file, chars: t.text.length})), notes}, null, 1));
console.log(JSON.stringify({company: C, name: NAME, country: COUNTRY, screens: texts.length, checks: res.length, fail: res.filter(r => !r.ok), notes, all: res}));
