// Limits tier, part 6: different company setups. Business type (sole proprietor, partnership, corporation,
// non-profit), country and province, home currency (CAD, USD, GBP, AED), accrual or cash basis, fiscal year end,
// framework, custom tax codes outside Canada (recoverable VAT, non-recoverable sales tax), and transaction
// currencies including zero-decimal JPY and tiny-rate INR, with exchange gains and losses. Every figure is summed
// independently here; foreign prices are multiples that make every conversion whole cents.
// Usage: node setups.mjs <profile> <tag>   prints JSON {profile, company, checks, fail, all}
import {S, sql, need} from '../lib.mjs'; import fs from 'fs'; import {execFileSync} from 'child_process';
const sqlu = q => execFileSync('mysql', ['--default-character-set=utf8mb4', 'tegh_gate', '-N', '-B', '-e', q], {encoding: 'utf8'}).trim();
const PROFILES = {
  'ca-sole-on': {country: 'Canada', province: 'ON', businessType: 'sole_proprietor', currency: 'CAD', basis: 'accrual', fy: '12-31', taxes: [['ON', 13], ['EXEMPT', 0]], fx: [['USD', 1360000, 1400000]], equityWords: /owner/i},
  'ca-part-bc-cash': {country: 'Canada', province: 'BC', businessType: 'partnership', currency: 'CAD', basis: 'cash', fy: '12-31', taxes: [['ZERO', 0], ['EXEMPT', 0]], fx: [], equityWords: /partner/i},
  'ca-corp-qc-fy0630': {country: 'Canada', province: 'QC', businessType: 'corporation', currency: 'CAD', basis: 'accrual', fy: '06-30', framework: 'ifrs', taxes: [['QC', 14.975], ['GST', 5], ['ZERO', 0]], fx: [['EUR', 1500000, 1450000], ['JPY', 9500, 10000]], equityWords: /share|retained/i},
  'ca-np-ab': {country: 'Canada', province: 'AB', businessType: 'non_profit', currency: 'CAD', basis: 'accrual', fy: '12-31', untaxed: true, purchaseCostPct: 5, taxes: [], fx: [['EUR', 1500000, 1520000]], equityWords: /net assets|fund|surplus/i},
  'us-corp-usd': {country: 'United States', province: 'NY', businessType: 'corporation', currency: 'USD', basis: 'accrual', fy: '12-31', framework: 'us_gaap', taxNumber: '12-3456789', custom: [['NYS', 'New York sales tax 8%', 8, false]], taxes: [['NYS', 8], ['NOTAX', 0]], fx: [['CAD', 730000, 740000], ['EUR', 1100000, 1080000]], noCanadaWords: true, equityWords: /stock|capital|retained/i},
  'uk-ltd-gbp': {country: 'United Kingdom', province: '', businessType: 'corporation', currency: 'GBP', basis: 'accrual', fy: '03-31', taxNumber: 'GB123456789', custom: [['VAT20', 'VAT standard 20%', 20, true], ['VAT0', 'VAT zero 0%', 0, true]], taxes: [['VAT20', 20], ['VAT0', 0]], fx: [['EUR', 850000, 860000], ['USD', 790000, 780000], ['JPY', 5200, 5000]], noCanadaWords: true, equityWords: /share|capital|retained/i},
  'ae-sole-aed': {country: 'United Arab Emirates', province: '', businessType: 'sole_proprietor', currency: 'AED', basis: 'accrual', fy: '12-31', taxNumber: '100123456700003', custom: [['VAT5', 'UAE VAT 5%', 5, true]], taxes: [['VAT5', 5]], fx: [['USD', 3672500, 3670000], ['INR', 44000, 45000]], noCanadaWords: true, equityWords: /owner|capital/i},
  'de-gmbh-eur': {country: 'Germany', province: '', businessType: 'corporation', currency: 'EUR', basis: 'accrual', fy: '12-31', framework: 'ifrs', taxNumber: 'DE123456789', custom: [['UST19', 'Umsatzsteuer 19%', 19, true], ['UST7', 'Umsatzsteuer 7%', 7, true], ['UST0', 'Steuerfrei 0%', 0, true]], taxes: [['UST19', 19], ['UST7', 7], ['UST0', 0]], fx: [['USD', 920000, 910000], ['GBP', 1170000, 1180000]], noCanadaWords: true, equityWords: /share|capital|retained/i},
  'fr-part-eur-cash': {country: 'France', province: '', businessType: 'partnership', currency: 'EUR', basis: 'cash', fy: '12-31', taxNumber: 'FR12345678901', custom: [['TVA20', 'TVA 20%', 20, true], ['TVA10', 'TVA 10%', 10, true], ['TVA55', 'TVA 5,5%', 5.5, true]], taxes: [['TVA20', 20], ['TVA10', 10], ['TVA55', 5.5]], fx: [['USD', 920000, 930000]], noCanadaWords: true, equityWords: /partner/i},
  'au-pty-aud-fy0630': {country: 'Australia', province: 'NSW', businessType: 'corporation', currency: 'AUD', basis: 'accrual', fy: '06-30', taxNumber: '51824753556', custom: [['GST10', 'GST 10%', 10, true], ['GSTFREE', 'GST-free', 0, true]], taxes: [['GST10', 10], ['GSTFREE', 0]], fx: [['USD', 1500000, 1520000], ['NZD', 910000, 900000]], noCanadaWords: true, equityWords: /share|capital|retained/i},
  'nz-sole-nzd': {country: 'New Zealand', province: '', businessType: 'sole_proprietor', currency: 'NZD', basis: 'accrual', fy: '03-31', taxNumber: '123-456-789', custom: [['GST15', 'GST 15%', 15, true]], taxes: [['GST15', 15]], fx: [['AUD', 1100000, 1090000]], noCanadaWords: true, equityWords: /owner|capital/i},
  'sg-pte-sgd': {country: 'Singapore', province: '', businessType: 'corporation', currency: 'SGD', basis: 'accrual', fy: '12-31', taxNumber: 'M91234567X', custom: [['GST9', 'GST 9%', 9, true], ['ZR', 'Zero-rated', 0, true]], taxes: [['GST9', 9], ['ZR', 0]], fx: [['USD', 1350000, 1340000], ['JPY', 9000, 9200]], noCanadaWords: true, equityWords: /share|capital|retained/i},
  'za-np-zar': {country: 'South Africa', province: '', businessType: 'non_profit', currency: 'ZAR', basis: 'accrual', fy: '03-31', taxNumber: '4123456789', custom: [['VAT15', 'VAT 15%', 15, true]], taxes: [['VAT15', 15]], fx: [['USD', 18000000, 18200000]], noCanadaWords: true, equityWords: /net assets|fund|surplus/i},
  'us-part-tx-usd-cash': {country: 'United States', province: 'TX', businessType: 'partnership', currency: 'USD', basis: 'cash', fy: '12-31', framework: 'us_gaap', taxNumber: '98-7654321', custom: [['TXS', 'Texas sales tax 6.25%', 6.25, false]], taxes: [['TXS', 6.25], ['NOTAX', 0]], fx: [['MXN', 55000, 56000]], noCanadaWords: true, equityWords: /partner/i},
};
const [, , KEY = 'ca-sole-on', TAG = Date.now().toString(36)] = process.argv; const PF = PROFILES[KEY]; if (!PF) throw new Error('unknown profile ' + KEY);
let seed = [...(KEY + TAG)].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 3); const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = a => a[Math.floor(rnd() * a.length)];
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const lcm = (a, b) => a / gcd(a, b) * b;
const SPLIT = {QC: [['2100', '1100', 5], ['2115', '1115', 9.975]]}; const parts = (code, pct) => SPLIT[code] || [['2100', '1100', pct]]; const pc = (amt, pct) => amt * Math.round(pct * 1000) / 100000;
const taxStep = pct => { const m = Math.round(pct * 1000); for (let p = 100; p <= 1000000; p += 100) if ((p * m) % 100000 === 0) return p; return 100; }; // tax = p * pct / 100 in whole cents
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const fyStart = PF.fy === '12-31' ? '2026-01-01' : PF.fy === '06-30' ? '2025-07-01' : PF.fy === '02-28' ? '2026-03-01' : '2025-04-01';
const co = need('company', await o.call('companies', {method: 'POST', company: false, json: {name: `Setup ${KEY} ${TAG}`, country: PF.country, province: PF.province, businessType: PF.businessType, taxRegistered: !PF.untaxed, taxNumber: PF.untaxed ? '' : (PF.taxNumber || '123456789RT0001'), currency: PF.currency, accountingBasis: PF.basis, moduleMode: 'both', fiscalYearEnd: PF.fy, booksStartDate: '2026-01-01', chartTemplate: 'default', reportingFramework: PF.framework || 'not_set'}}));
const C = co.company?.id || co.id; o.cid = C; console.error(KEY, C);
const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${C}' AND code='${c}'`);
for (const [code, name, pct, rec] of PF.custom || []) need('tax ' + code, await o.call('tax-codes', {method: 'POST', json: {code, name, components: [{name: code, ratePercent: String(pct), salesAccountId: acct('2100'), purchaseAccountId: rec ? acct('1100') : null, purchaseRecoverable: rec}]}}));
if (PF.custom) { const r = await o.call('tax-codes', {method: 'POST', json: {code: 'NOTAX', name: 'No tax', components: []}}); if (r.s >= 300) console.error('NOTAX', r.s, JSON.stringify(r.b).slice(0, 160)); }
const TC = Object.fromEntries((PF.taxes || []).map(([c, p]) => [c, [sql(`SELECT id FROM tax_codes WHERE company_id='${C}' AND code='${c}' AND status='active'`), p]]));
const NOTAX = PF.untaxed ? null : (TC.ZERO || TC.VAT0 || TC.NOTAX || TC.EXEMPT || [sql(`SELECT id FROM tax_codes WHERE company_id='${C}' AND code IN ('ZERO','EXEMPT','NOTAX','VAT0') AND status='active' LIMIT 1`), 0]);
const exp = {}; const add = (c, v) => { if (v) exp[c] = (exp[c] || 0) + v; }; const fyAdd = {}; const addFY = (c, v, d) => { if (d >= '2026-' + (PF.fy === '12-31' ? '01-01' : PF.fy === '06-30' ? '07-01' : '04-01')) fyAdd[c] = (fyAdd[c] || 0) + v; };
const A = {bank: acct('1000'), cap: acct('3000')}; const EXP = ['6100', '6400', '6500'].map(c => ({c, id: acct(c)}));
const cash = PF.basis === 'cash';
const post = (c, v, d) => { add(c, v); addFY(c, v, d); };
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const day = (i, n) => new Date(Date.UTC(2026, 0, 1) + Math.floor(i * (272 / n)) * 86400000).toISOString().slice(0, 10);
const plus = (d, k) => { const x = new Date(Date.parse(d) + k * 86400000).toISOString().slice(0, 10); return x > '2026-09-30' ? '2026-09-30' : x; };
const key = s => (s + '-' + C.slice(-10)).padEnd(24, 'x');
// Opening capital.
{ const amt = 50000000; need('ob1', await o.call('setup/opening-balances', {method: 'PUT', json: {accountId: A.bank, amountCents: amt}})); need('ob2', await o.call('setup/opening-balances', {method: 'PUT', json: {accountId: A.cap, amountCents: -amt}})); need('ob3', await o.call('setup/opening-balances', {method: 'POST', json: {action: 'post'}})); add('1000', amt); add('3000', -amt); }
// Transaction currencies and bank accounts in them; the step makes conversions at both rates whole cents.
const FX = {}; let ledger = 1010;
for (const [cur, r1, r2] of PF.fx) {
  need('cur ' + cur, await o.call('currencies', {method: 'POST', json: {currency: cur, rateToBaseMicros: r1, rateDate: '2026-01-01'}}));
  const code = String(ledger++); need('bank ' + cur, await o.call('bank-accounts', {method: 'POST', json: {name: cur + ' account', currency: cur, accountType: 'bank', type: 'bank', ledgerCode: code, ledgerName: cur + ' account'}}));
  const step = lcm(1e6 / gcd(r1, 1e6), 1e6 / gcd(r2, 1e6)); // minor units (cents of the foreign currency) per step
  FX[cur] = {r1, r2, code, id: acct(code), step};
}
// Parties.
const fxList = Object.keys(FX); const cust = [], vend = [];
for (let k = 0; k < 40; k++) { const cur = fxList.length && k % 5 === 4 ? fxList[k % fxList.length] : PF.currency; cust.push({id: need('cust', await o.call('customers', {method: 'POST', json: {name: `${pick(['Northwind', 'Café Ünicode', 'שלום', 'मुंबई', 'O\'Hara'])} ${KEY} client ${k + 1}${cur !== PF.currency ? ' ' + cur : ''}`, email: '', phone: '', billingAddress: `${k + 1} High Street`, country: PF.country, province: PF.province || '', currency: cur}})).customer.id, cur}); }
for (let k = 0; k < 15; k++) vend.push((r => r.vendor?.id || r.id)(need('vend', await o.call('vendors', {method: 'POST', json: {name: `${KEY} supplier ${k + 1}`, email: '', address: '', defaultTermsDays: 30, currency: PF.currency, country: PF.country, province: PF.province || '', defaultExpenseAccountId: null}}))));
const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
// Invoices.
const invs = []; const lineTax = Object.entries(TC).filter(([c]) => c !== 'NOTAX');
for (let k = 0; k < 150; k++) {
  const c = cust[k % cust.length], date = day(k, 150), fx = FX[c.cur], lines = []; let net = 0, tax = 0;
  const n = k % 25 === 3 ? 60 : ri(1, 5); const taxBy = {};
  for (let j = 0; j < n; j++) {
    if (fx) { const q = ri(1, 6), p = ri(1, 400) * fx.step; lines.push({description: 'Export ' + j, quantity: q, unitPriceCents: p, taxable: false, ...(NOTAX ? {taxCodeId: NOTAX[0]} : {})}); net += q * p; continue; }
    const [code, [id, pct]] = PF.untaxed || !lineTax.length ? ['none', [null, 0]] : pick(lineTax);
    const st = taxStep(pct); const q = ri(1, 10), p = (k % 60 === 7 && j === 0 ? 50000 * 100 : ri(1, Math.max(1, Math.floor(250000 / st))) * st);
    lines.push({description: pick(['Services', 'Retainer', 'Programme fee', 'Consulting — phase 2']), quantity: q, unitPriceCents: p, taxable: pct > 0, ...(id ? {taxCodeId: id} : {})});
    net += q * p; for (const [sa, , cp] of parts(code, pct)) { const t = pc(q * p, cp); tax += t; taxBy[sa] = (taxBy[sa] || 0) + t; }
  }
  const body = {customerId: c.id, issueDate: date, dueDate: plus(date, 30), currency: c.cur, templateId: tm, issue: true, lines};
  if (fx) Object.assign(body, {exchangeRateMicros: fx.r1, exchangeRateTyped: true, exchangeRateConfirmed: true});
  const r = await o.call('invoices', {method: 'POST', json: body}); if (r.s !== 201) { rec('X-INV', 'Invoice refused', false, `${k} ${r.s} ${JSON.stringify(r.b).slice(0, 200)}`); continue; }
  const home = fx ? net * fx.r1 / 1e6 : net + tax, homeNet = fx ? net * fx.r1 / 1e6 : net;
  if (!cash) { post('1200', home, date); post('4000', -homeNet, date); for (const [a, t] of Object.entries(taxBy)) post(a, -t, date); }
  invs.push({id: (r.b.invoice || r.b).id, cur: c.cur, fx, total: net + tax, net, tax, taxBy, home, homeNet, date, open: net + tax});
}
// Credit notes (full, on taxed home-currency invoices) and voids on a later date (accrual only).
if (!cash) {
  for (const x of invs.filter((x, k) => !x.fx && k % 30 === 5)) { const r = need('cn', await o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: x.id, date: plus(x.date, 2), subtotalCents: x.net, taxCents: x.tax, memo: 'Full credit', operationKey: key('cn' + x.id.slice(-6)), lines: [{description: 'Cancelled', quantityMilli: 1000, foreignUnitPriceCents: x.net}]}})); need('cn post', await o.call('accounting-notes', {method: 'PATCH', json: {noteId: r.note?.id || r.id, action: 'post'}})); const d = plus(x.date, 2); post('4000', x.net, d); for (const [a, t] of Object.entries(x.taxBy || {})) post(a, t, d); post('1200', -(x.net + x.tax), d); x.open = 0; x.done = true; }
  for (const x of invs.filter((x, k) => !x.done && k % 37 === 11)) { const d = plus(x.date, 3); need('void', await o.call('voids/apply', {method: 'POST', json: {entityType: 'invoice', entityId: x.id, reason: 'Raised in error (setup test)', confirmed: true, mode: 'reverse_on_date', voidDate: d}})); post('1200', -x.home, d); post('4000', x.homeNet, d); for (const [a, t] of Object.entries(x.taxBy || {})) post(a, t, d); x.open = 0; x.done = true; }
}
// Receipts: full or part, foreign at the second rate.
for (const [k, x] of invs.entries()) {
  if (x.done || rnd() > 0.7) continue;
  const part = rnd() < 0.3; let amt = x.open;
  if (part) { const unit = x.fx ? x.fx.step : (cash && x.tax ? 0 : 100); if (unit) amt = Math.max(unit, Math.floor(x.open / 2 / unit) * unit); }
  const d = plus(x.date, ri(1, 30)); const body = {type: 'customer', documentId: x.id, paymentDate: d, reference: 'R' + k, foreignAmountCents: amt, paymentAccountId: x.fx ? x.fx.id : A.bank, operationKey: key('cp' + k)};
  if (x.fx) Object.assign(body, {exchangeRateMicros: x.fx.r2, exchangeRateTyped: true, exchangeRateConfirmed: true});
  const r = await o.call('payments', {method: 'POST', json: body}); if (r.s >= 300) { rec('X-PAY', 'Receipt refused', false, `${r.s} ${JSON.stringify(r.b).slice(0, 200)}`); continue; }
  if (x.fx) { const got = amt * x.fx.r2 / 1e6, carry = amt * x.fx.r1 / 1e6; post(x.fx.code, got, d); if (cash) post('4000', -got, d); else { post('1200', -carry, d); post('6850', -(got - carry), d); } }
  else { post('1000', amt, d); if (cash) { const full = amt === x.total && x.tax; post('4000', -(full ? amt - x.tax : amt), d); if (full) for (const [a, t] of Object.entries(x.taxBy)) post(a, -t, d); } else post('1200', -amt, d); } // cash basis: tax collected is still a liability
  x.open -= amt;
}
// Bills with the company's purchase taxes (recoverable or a cost), then payments.
const bills = [];
for (let k = 0; k < 60; k++) {
  const date = day(k, 60), lines = []; let total = 0; const exps = {};
  for (let j = 0; j < ri(1, 4); j++) {
    const [code, [id, pct0]] = PF.untaxed || !lineTax.length || cash ? ['none', [NOTAX?.[0] ?? null, 0]] : pick(lineTax); const pct = PF.untaxed ? PF.purchaseCostPct : pct0; const st = taxStep(pct); const e = pick(EXP), net = ri(1, Math.max(1, Math.floor(300000 / st))) * st;
    const recov = !PF.untaxed && !(PF.custom || []).some(([c, , , r]) => c === code && r === false);
    lines.push({description: 'Purchase ' + j, quantity: 1, unitPriceCents: net, accountId: e.id, ...(id ? {taxCodeId: id} : {})});
    let t = 0; exps[e.c] = (exps[e.c] || 0) + net; for (const [, pa, cp] of (PF.untaxed ? [['', '1100', pct]] : parts(code, pct))) { const tt = pc(net, cp); t += tt; if (recov) exps[pa] = (exps[pa] || 0) + tt; else exps[e.c] += tt; } total += net + t;
  }
  const r = await o.call('bills', {method: 'POST', json: {vendorId: pick(vend), number: `SB-${TAG}-${k}`, billDate: date, dueDate: plus(date, 30), currency: PF.currency, taxEntryMode: 'exclusive', memo: '', issue: true, lines}});
  if (r.s !== 201) { rec('X-BILL', 'Bill refused', false, `${r.s} ${JSON.stringify(r.b).slice(0, 200)}`); continue; }
  if (!cash) { for (const [c, v] of Object.entries(exps)) post(c, v, date); post('2050', -total, date); }
  bills.push({id: (r.b.bill || r.b).id, total, date, exps});
}
for (const [k, x] of bills.entries()) { if (rnd() > 0.6) continue; const d = plus(x.date, ri(1, 20)); const r = await o.call('payments', {method: 'POST', json: {type: 'vendor', documentId: x.id, paymentDate: d, reference: 'P' + k, foreignAmountCents: x.total, paymentAccountId: A.bank, operationKey: key('vp' + k)}}); if (r.s >= 300) { rec('X-VPAY', 'Vendor payment refused', false, `${r.s} ${JSON.stringify(r.b).slice(0, 200)}`); continue; } post('1000', -x.total, d); if (cash) for (const [c, v] of Object.entries(x.exps)) post(c, v, d); else post('2050', x.total, d); }
// Journals.
for (let k = 0; k < 20; k++) { const d = day(k, 20), e = pick(EXP), a = ri(1, 90000); need('jnl', await o.call('journals', {method: 'POST', json: {date: d, memo: 'Accrual ' + k, lines: [{accountId: e.id, debitCents: a, creditCents: 0, description: 'Cost'}, {accountId: A.bank, debitCents: 0, creditCents: a, description: 'Paid'}]}})); post(e.c, a, d); post('1000', -a, d); }

// ---------- checks ----------
const money = c => (c / 100).toLocaleString('en-CA', {minimumFractionDigits: 2});
for (const [c, v] of Object.entries(exp)) if (!Number.isInteger(v)) rec('X-EXACT', 'Expected figure is not whole cents (test design)', false, c + ' ' + v);
const R = 'start=2026-01-01&end=2026-09-30';
const tb = await o.call('portal/trial-balance?scope=general-ledger&' + R); const got = {}; let dr = 0, cr = 0;
for (const r of tb.b.rows || []) { const v = (r.closingDebitCents || 0) - (r.closingCreditCents || 0); if (v) got[r.code] = v; dr += r.closingDebitCents || 0; cr += r.closingCreditCents || 0; }
// With a fiscal year end inside the range, earlier results close into retained earnings: compare totals per account class.
const crossYear = PF.fy !== '12-31';
const fold = m => { const out = {}; for (const [c, v] of Object.entries(m)) { const k = crossYear && c >= '4000' ? 'P&L' : crossYear && (c === '3200' || c === '3900') ? 'P&L' : c; out[k] = (out[k] || 0) + v; } return out; };
const g = fold(got), x = fold(exp); const diff = Object.keys({...g, ...x}).filter(c => (g[c] || 0) !== (x[c] || 0)).map(c => `${c}: app ${money(g[c] || 0)} expected ${money(x[c] || 0)}`);
rec('SU-01', `${KEY}: Trial Balance equals the independent figures (${PF.businessType}, ${PF.country}, ${PF.currency}, ${PF.basis}, year end ${PF.fy}); debits = credits`, tb.s === 200 && !diff.length && dr === cr, `${tb.s}; Dr ${money(dr)} Cr ${money(cr)}; ${diff.join('; ') || 'all equal'}`);
const pl = await o.call(`reports/v5600/financial?kind=profit-loss&reportKey=profit_loss&start=${crossYear ? '2026-' + (PF.fy === '06-30' ? '07-01' : '04-01') : '2026-01-01'}&end=2026-09-30`);
const plNet = +(JSON.stringify(pl.b).match(/"net(?:Income|Profit)[A-Za-z]*Cents":(-?\d+)/)?.[1] ?? NaN); const want = -Object.entries(crossYear ? fyAdd : exp).filter(([c]) => c >= '4000').reduce((s, [, v]) => s + v, 0);
rec('SU-02', `${KEY}: ${crossYear ? 'fiscal-year-to-date ' : ''}Profit and Loss net income equals the independent figure`, pl.s === 200 && plNet === want, `net ${Number.isNaN(plNet) ? 'not found' : money(plNet)} expected ${money(want)}`);
const ar = await o.call('portal/trial-balance?scope=receivables&' + R), ap = await o.call('portal/trial-balance?scope=payables&' + R);
const arT = (ar.b.rows || []).reduce((s, r) => s + (r.closingDebitCents || 0) - (r.closingCreditCents || 0), 0), apT = (ap.b.rows || []).reduce((s, r) => s + (r.closingCreditCents || 0) - (r.closingDebitCents || 0), 0);
if (!cash) rec('SU-03', `${KEY}: party balances equal the receivables and payables control accounts`, arT === (got['1200'] || 0) && apT === -(got['2050'] || 0), `AR ${money(arT)} GL ${money(got['1200'] || 0)}; AP ${money(apT)} GL ${money(-(got['2050'] || 0))}`);
const rep = []; for (const d of ['ar-ageing', 'ap-ageing', 'customer-balances', 'vendor-balances', 'ar-trial-balance', 'ap-trial-balance', 'tax-summary', 'currency-exposure', 'invoice-register', 'bill-register', 'general-ledger', 'audit-history']) { const t0 = Date.now(); const r = await o.call(`professional-output/v5990/${d}${d === 'currency-exposure' ? '' : '&' + (/ageing|balances/.test(d) ? 'asOf=2026-09-30' : R)}`); rep.push([d, r.s, Date.now() - t0, /subledger_[a-z_]+/.exec(JSON.stringify(r.b))?.[0] || '', r.s >= 300 ? (r.b?.error || '').slice(0, 80) : '']); }
rec('SU-04', `${KEY}: 12 report definitions answer with no reconciliation exception`, rep.every(([, s, , ex]) => s === 200 && !ex), rep.map(r => r.filter(Boolean).join(' ')).join('; '));
const chk = await o.call('documents/trade/check'); const badDocs = (chk.b.exceptions || []).filter(x => !['cash_basis', 'not_posted', 'opening_balance', 'carried_by_document'].includes(x.result)); rec('SU-05', `${KEY}: every document's posting matches (cash-basis documents post when paid)`, chk.s === 200 && !badDocs.length, JSON.stringify(chk.b.summary) + ' ' + JSON.stringify(badDocs.slice(0, 3)));
// Wording that fits the setup.
const names = sqlu(`SELECT GROUP_CONCAT(CONCAT(code,' ',name) ORDER BY code SEPARATOR ' | ') FROM accounts WHERE company_id='${C}' AND (code LIKE '3%' OR code IN ('1100','2100','2110','2310'))`);
const eq = sqlu(`SELECT GROUP_CONCAT(name SEPARATOR ' | ') FROM accounts WHERE company_id='${C}' AND code LIKE '3%'`);
rec('SU-06', `${KEY}: equity accounts are named for a ${PF.businessType.replace('_', ' ')}${PF.noCanadaWords ? ', and tax accounts carry no Canadian GST/HST/PST names' : ''}`, PF.equityWords.test(eq) && !(PF.businessType === 'non_profit' && /owner|share capital/i.test(eq)) && !(PF.businessType === 'partnership' && /share capital/i.test(eq) && !/partner/i.test(eq)) && !(PF.noCanadaWords && /GST|HST|PST/.test(names)), names);
// Payroll by country: Canadian payroll (outside Quebec) for CAD companies; refused with a plain reason elsewhere.
{ const r = await o.call('payroll/setup', {method: 'POST', json: {payrollAccountNumber: '123456789RP0001', remitterType: 'regular', defaultFrequency: 'biweekly'}});
  const canada = PF.country === 'Canada' && PF.currency === 'CAD';
  rec('SU-07', `${KEY}: payroll ${canada ? 'can be enabled (Canadian payroll)' : 'is refused with a clear reason (Canadian payroll only; India payroll is in the India pack)'}`, canada ? [200, 201].includes(r.s) : (r.s === 409 || r.s === 422) && /payroll_(canada_only|requires_cad)/.test(r.b?.code || ''), `${r.s} ${r.b?.code || ''} ${String(r.b?.error || '').slice(0, 140)}`); }
fs.writeFileSync(`/srv/gate/t/limits/setup-${KEY}-${TAG}.json`, JSON.stringify({company: C, exp, res}, null, 1));
console.log(JSON.stringify({profile: KEY, company: C, checks: res.length, fail: res.filter(r => !r.ok), all: res}));
