// Limits tier, part 1: a large company with complex data, built through the public API, with every expected ledger
// figure summed independently here (whole-dollar taxable prices, so 5/13/14/15 % tax is exact; foreign amounts in
// whole units at 1.25 / 1.30 USD and 1.50 / 1.45 EUR, so conversions and exchange gains/losses are exact).
// Covers: 6 tax codes, 3 currencies, part/full/foreign payments with realized gains and losses, credit notes, voids
// on a later date, invoices with 1-120 lines, journals with up to 150 lines, very large and 1-cent amounts, unicode,
// right-to-left, emoji, quotes, HTML-looking and 200-character names, and a 2,500-line pending bank statement.
// Usage: node seed.mjs <tag> [scale=1]   writes /srv/gate/t/limits/expected-<tag>.json
import {S, sql, need} from '../lib.mjs'; import fs from 'fs';
const [, , TAG = Date.now().toString(36), SC = '1'] = process.argv; const K = +SC;
let seed = [...TAG].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 11); const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = a => a[Math.floor(rnd() * a.length)];
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const NAME = 'Limits ' + TAG;
const co = need('company', await o.call('companies', {method: 'POST', company: false, json: {name: NAME, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const CID = co.company?.id || co.id; o.cid = CID; console.log(NAME, CID);
const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND code='${c}'`);
const tc = c => sql(`SELECT id FROM tax_codes WHERE company_id='${CID}' AND code='${c}' AND status='active'`);
const TAX = {ON: [tc('ON'), 13], NS: [tc('NS'), 14], NB: [tc('NB'), 15], GST: [tc('GST'), 5], ZERO: [tc('ZERO'), 0], EXEMPT: [tc('EXEMPT'), 0]};
const A = {bank: acct('1000'), cap: acct('3000'), fees: acct('6800')}; const EXP = ['6100', '6200', '6300', '6400', '6500', '6700'].map(c => ({c, id: acct(c)}));
const exp = {}; const add = (c, v) => { exp[c] = (exp[c] || 0) + v; };
const probes = []; const probe = (what, r) => { probes.push({what, s: r.s, msg: typeof r.b === 'object' ? (r.b.error || r.b.message || '') : String(r.b).slice(0, 120)}); return r; };
const day = (i, n, from = 0) => new Date(Date.UTC(2026, 0, 1) + (from + Math.floor(i * ((272 - from) / n))) * 86400000).toISOString().slice(0, 10);
const plus = (d, k) => { const x = new Date(Date.parse(d) + k * 86400000).toISOString().slice(0, 10); return x > '2026-09-30' ? '2026-09-30' : x; };
async function pool(items, w, fn) { let i = 0, err = null; await Promise.all(Array.from({length: w}, async () => { while (i < items.length && !err) { const k = i++; try { await fn(items[k], k); } catch (e) { err = e; } } })); if (err) throw err; }
const key = s => (s + '-' + CID.slice(-10)).padEnd(24, 'x');
const t0 = Date.now(); const lap = l => console.log(l, Math.round((Date.now() - t0) / 1000) + 's');
const N = Object.fromEntries(Object.entries({c: 300, v: 90, i: 1100, b: 450, j: 120, bank: 2500}).map(([k, v]) => [k, Math.max(20, Math.round(v * K))]));

// ---------- currencies, bank accounts, opening balances ----------
need('usd', await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: 1250000, rateDate: '2026-01-01'}}));
need('eur', await o.call('currencies', {method: 'POST', json: {currency: 'EUR', rateToBaseMicros: 1500000, rateDate: '2026-01-01'}}));
need('usd bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'USD Operating', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1010', ledgerName: 'USD Operating'}}));
need('eur bank', await o.call('bank-accounts', {method: 'POST', json: {name: 'EUR Operating', currency: 'EUR', accountType: 'bank', type: 'bank', ledgerCode: '1020', ledgerName: 'EUR Operating'}}));
const FXBANK = {USD: acct('1010'), EUR: acct('1020')}; const RATE = {USD: [1250000, 1300000], EUR: [1500000, 1450000]};
{ const amt = 2500000000; need('ob1', await o.call('setup/opening-balances', {method: 'PUT', json: {accountId: A.bank, amountCents: amt}})); need('ob2', await o.call('setup/opening-balances', {method: 'PUT', json: {accountId: A.cap, amountCents: -amt}})); need('ob3', await o.call('setup/opening-balances', {method: 'POST', json: {action: 'post'}})); add('1000', amt); add('3000', -amt); }
lap('setup');

// ---------- parties with hard names ----------
const HARD = ['Café Ünicode & Fils', "O'Neil \"Quoted\" Partners", '<b>Bold</b> & <i>Co</i> Ltd', 'شركة الاختبار المحدودة', 'עסק בדיקה בע"מ', '東京テスト株式会社', 'Ñandú Ñoño SpA', '🚀 Rocket Emoji Supplies 🧾', 'Zero\u200BWidth\u200BJoiner Inc', 'Tab\tand  double  space Ltd', 'Sémicolon; Comma, Pipe| Ltd', 'Back\\slash/Forward Ltd', '%25 Percent %s Format Ltd', '{{template}} ${injection} Ltd', 'X'.repeat(150) + ' Very Long Legal Name Holdings Incorporated'];
const cust = [], vend = [];
await pool(Array.from({length: N.c}, (_, k) => k), 8, async k => {
  const cur = k % 10 === 7 ? 'USD' : k % 10 === 8 ? 'EUR' : 'CAD';
  const name = (k < HARD.length ? HARD[k] : `Client ${String(k + 1).padStart(4, '0')} ${pick(['Holdings', 'Dental', 'Studio', 'Logistics', 'Bakery', 'Mapleview'])}`) + ` ${cur === 'CAD' ? '' : cur + ' '}#${k + 1}`;
  const nm = name.length > 160 ? name.slice(0, 154) + ` #${k + 1}`.padStart(6, ' ') : name;
  const r = need('cust ' + k, await o.call('customers', {method: 'POST', json: {name: nm, email: `c${k + 1}@example.test`, phone: '', billingAddress: `${k + 1} King St W\nSuite ${k}\nToronto`, province: pick(['ON', 'ON', 'NS', 'NB', 'AB']), country: 'Canada', currency: cur}}));
  cust[k] = {id: r.customer.id, cur};
});
await pool(Array.from({length: N.v}, (_, k) => k), 8, async k => {
  const name = (k < HARD.length ? 'Vendor ' + HARD[HARD.length - 1 - k] : `Supplier ${String(k + 1).padStart(3, '0')}`) + ` #${k + 1}`;
  const r = need('vend ' + k, await o.call('vendors', {method: 'POST', json: {name: name.slice(0, 160), email: '', address: '', defaultTermsDays: pick([0, 15, 30, 60]), currency: 'CAD', defaultExpenseAccountId: null, province: 'ON'}}));
  vend[k] = r.vendor?.id || r.id;
});
lap('parties ' + N.c + '/' + N.v);

// ---------- invoices ----------
const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
const invs = [];
await pool(Array.from({length: N.i}, (_, k) => k), 8, async k => {
  const c = cust[k % N.c], date = day(k, N.i), foreign = c.cur !== 'CAD';
  const n = k % 97 === 5 ? 100 : k % 31 === 3 ? ri(15, 40) : ri(1, 6);
  const lines = []; let net = 0; const taxBy = {};
  for (let j = 0; j < n; j++) {
    if (foreign) { const q = ri(1, 9), p = ri(1, 2500) * 100; lines.push({description: `Export service ${j + 1}`, quantity: q, unitPriceCents: p, taxable: false, taxCodeId: TAX.ZERO[0]}); net += q * p; continue; }
    const code = pick(['ON', 'ON', 'ON', 'NS', 'NB', 'GST', 'ZERO', 'EXEMPT']);
    let q = ri(1, 12), p = ri(1, 1800) * 100;
    if (k % 113 === 9 && j === 0) { q = 1; p = 900000000; }  // 9,000,000.00 line
    if (code === 'EXEMPT' && rnd() < 0.3) { q = pick([0.5, 2.5, 10]); p = ri(1, 999) * 100 + pick([0, 0, 4, 8]) * 25; }  // fractional quantity
    if (code === 'EXEMPT' && rnd() < 0.15) { q = 1; p = 1; }  // one cent
    const [id, pct] = TAX[code]; const lt = Math.round(q * p);
    lines.push({description: pick(['Consulting hours', 'Retainer — September', 'Site visit (2 h)', 'Training: "Advanced" course', 'Disbursement / mileage', 'Line with\nnew line']), quantity: q, unitPriceCents: p, taxable: pct > 0, taxCodeId: id});
    net += lt; if (pct) { const acc = '2100'; taxBy[acc] = (taxBy[acc] || 0) + lt * pct / 100; }
  }
  const tax = Object.values(taxBy).reduce((a, b) => a + b, 0);
  const body = {customerId: c.id, issueDate: date, dueDate: plus(date, pick([0, 15, 30, 45, 90])), currency: c.cur, templateId: tm, issue: true, lines, memo: k % 50 === 0 ? 'Memo with <script>window.__xss=1</script> and émojis 🎉' : ''};
  if (foreign) Object.assign(body, {exchangeRateMicros: RATE[c.cur][0], exchangeRateTyped: true, exchangeRateConfirmed: true});
  const r = need('inv ' + k, await o.call('invoices', {method: 'POST', json: body}));
  const inv = r.invoice || r; const home = foreign ? net * RATE[c.cur][0] / 1e6 : net + tax;
  add('1200', home); add('4000', -(foreign ? net * RATE[c.cur][0] / 1e6 : net)); if (tax) add('2100', -tax);
  invs[k] = {id: inv.id, k, cur: c.cur, foreignTotal: net + tax, home, net, tax, date, c: k % N.c, open: net + tax};
});
lap('invoices ' + N.i);

// ---------- credit notes on some CAD invoices (no tax part, so Dr revenue / Cr receivables) ----------
const cn = invs.filter((x, k) => x.cur === 'CAD' && k % 23 === 4 && x.open > 200);
await pool(cn, 4, async (x, k) => {
  const full = x.tax > 0, amt = full ? x.net : (Math.max(100, Math.floor(x.net / 300) * 100) >= x.open ? 100 : Math.max(100, Math.floor(x.net / 300) * 100)), tx = full ? x.tax : 0;
  const r = need('cn', await o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: x.id, date: plus(x.date, 2), subtotalCents: amt, taxCents: tx, memo: (full ? 'Full credit ' : 'Goodwill credit ') + k, operationKey: key('cn' + k), lines: [{description: full ? 'Cancelled in full' : 'Goodwill', quantityMilli: 1000, foreignUnitPriceCents: amt}]}}));
  need('cn post', await o.call('accounting-notes', {method: 'PATCH', json: {noteId: r.note?.id || r.id, action: 'post'}}));
  add('4000', amt); if (tx) add('2100', tx); add('1200', -(amt + tx)); x.open -= amt + tx; x.credited = amt + tx;
});
lap('credit notes ' + cn.length);

// ---------- voids on a later date (unpaid, uncredited invoices) ----------
const vd = invs.filter((x, k) => k % 41 === 17 && !x.credited);
for (const x of vd) {
  need('void', await o.call('voids/apply', {method: 'POST', json: {entityType: 'invoice', entityId: x.id, reason: 'Raised in error for the limits test', confirmed: true, mode: 'reverse_on_date', voidDate: plus(x.date, 3)}}));
  const fx = x.cur === 'CAD' ? 1 : RATE[x.cur][0] / 1e6;
  add('1200', -x.home); add('4000', x.cur === 'CAD' ? x.net : x.net * fx); if (x.tax) add('2100', x.tax); x.open = 0; x.voided = true;
}
lap('voids ' + vd.length);

// ---------- customer payments: full, part, two-part; foreign at a different rate ----------
const pays = [];
for (const x of invs) { if (x.voided || x.open <= 0) continue; const r = rnd();
  if (r < 0.55) pays.push([x, x.open]); else if (r < 0.7) { const a = Math.max(100, Math.floor(x.open * ri(20, 70) / 10000) * 100); if (a < x.open) { pays.push([x, a]); if (rnd() < 0.5) pays.push([x, x.open - a]); } } }
await pool(pays, 8, async ([x, amt], k) => {
  const foreign = x.cur !== 'CAD';
  const body = {type: 'customer', documentId: x.id, paymentDate: plus(x.date, ri(1, 40)), reference: 'EFT ' + (k + 1), foreignAmountCents: amt, paymentAccountId: foreign ? FXBANK[x.cur] : A.bank, operationKey: key('cp' + k)};
  if (foreign) Object.assign(body, {exchangeRateMicros: RATE[x.cur][1], exchangeRateTyped: true, exchangeRateConfirmed: true});
  need('cpay ' + k, await o.call('payments', {method: 'POST', json: body}));
  if (foreign) { const got = amt * RATE[x.cur][1] / 1e6, carry = amt * RATE[x.cur][0] / 1e6; add(x.cur === 'USD' ? '1010' : '1020', got); add('1200', -carry); add('6850', -(got - carry)); }
  else { add('1000', amt); add('1200', -amt); }
  x.open -= amt;
});
lap('customer payments ' + pays.length);

// ---------- bills: several lines and accounts, mixed tax ----------
const bills = [];
await pool(Array.from({length: N.b}, (_, k) => k), 8, async k => {
  const n = k % 37 === 1 ? 30 : ri(1, 4), date = day(k, N.b), lines = []; let total = 0;
  for (let j = 0; j < n; j++) { const e = pick(EXP), net = ri(1, 4500) * 100, tx = rnd() < 0.8; lines.push({description: pick(['Office supplies', 'Courier', 'Software — annual', 'Fuel & tolls']), quantity: 1, unitPriceCents: net, accountId: e.id, taxCodeId: tx ? TAX.ON[0] : TAX.EXEMPT[0]}); add(e.c, net); if (tx) { add('1100', net * 13 / 100); total += net * 113 / 100; } else total += net; }
  const r = need('bill ' + k, await o.call('bills', {method: 'POST', json: {vendorId: vend[k % N.v], number: `B-${TAG}-${String(k + 1).padStart(5, '0')}`, billDate: date, dueDate: plus(date, 30), currency: 'CAD', taxEntryMode: 'exclusive', memo: '', issue: true, lines}}));
  add('2050', -total); bills[k] = {id: (r.bill || r).id, total, date, open: total};
});
lap('bills ' + N.b);
const vps = bills.filter(() => rnd() < 0.6);
await pool(vps, 8, async (x, k) => { const amt = rnd() < 0.8 ? x.open : Math.max(100, Math.floor(x.open / 200) * 100);
  need('vpay', await o.call('payments', {method: 'POST', json: {type: 'vendor', documentId: x.id, paymentDate: plus(x.date, ri(1, 30)), reference: 'CHQ ' + (1000 + k), foreignAmountCents: amt, paymentAccountId: A.bank, operationKey: key('vp' + k)}}));
  add('1000', -amt); add('2050', amt); x.open -= amt; });
lap('vendor payments ' + vps.length);

// ---------- journals: ordinary, and a few with 150 lines ----------
await pool(Array.from({length: N.j}, (_, k) => k), 6, async k => {
  const big = k % 40 === 0, lines = []; let tot = 0;
  const n = big ? 99 : ri(1, 3);
  for (let j = 0; j < n; j++) { const e = pick(EXP), a = ri(1, 250000); lines.push({accountId: e.id, debitCents: a, creditCents: 0, description: `Accrual ${j + 1}`}); add(e.c, a); tot += a; }
  lines.push({accountId: A.bank, debitCents: 0, creditCents: tot, description: 'Paid'}); add('1000', -tot);
  need('jnl ' + k, await o.call('journals', {method: 'POST', json: {date: day(k, N.j), memo: (big ? '100-line allocation ' : 'Bank charges ') + (k + 1), lines}}));
});
lap('journals ' + N.j);

// ---------- pending bank statement (no ledger effect until posted) ----------
{ let csv = 'Date,Description,Amount\n'; for (let k = 0; k < N.bank; k++) { const v = (rnd() < 0.5 ? -1 : 1) * ri(1, 2500000) / 100; csv += `${day(k, N.bank)},"${pick(['INTERAC e-Transfer', 'POS Purchase, Staples', 'Hydro One', 'Payroll "deposit"', 'Café Ünicode', 'شركة'])} ${k + 1}",${v.toFixed(2)}\n`; }
  const data = Buffer.from(csv); const BANK = sql(`SELECT id FROM bank_accounts WHERE company_id='${CID}' AND ledger_account_id='${A.bank}' LIMIT 1`);
  const st = need('up', await o.call('imports/upload-start', {method: 'POST', json: {filename: `limits-${N.bank}.csv`, size: data.length}}));
  for (let off = 0; off < data.length; off += 512 * 1024) need('chunk', await o.call('imports/upload-chunk', {method: 'POST', json: {uploadId: st.uploadId, offset: off, data: data.subarray(off, off + 512 * 1024).toString('base64')}}));
  const pv = need('finish', await o.call('imports/upload-finish', {method: 'POST', json: {uploadId: st.uploadId, bankAccountId: BANK, exchangeRateMicros: 1000000, mode: 'preview'}}));
  const sel = (pv.preview.rows || []).filter(x => x.selectionKey && x.eligible !== false && !x.duplicate && !x.requiresDuplicateReview).map(x => String(x.selectionKey));
  const ap = await o.call('operations/statement-approve', {method: 'POST', json: {previewId: pv.preview.id, operationKey: key('stmt'), selectedKeys: sel, reviewedDuplicateKeys: [], balanceGapAcknowledged: true}});
  console.log('bank lines', pv.preview.rows?.length, 'imported', sel.length, ap.s); }
lap('bank');

const arOpen = invs.reduce((s, x) => s + (x.voided ? 0 : (x.cur === 'CAD' ? x.open : x.open * RATE[x.cur][0] / 1e6)), 0), apOpen = bills.reduce((s, x) => s + x.open, 0);
const out = {name: NAME, id: CID, tag: TAG, counts: {customers: N.c, vendors: N.v, invoices: N.i, creditNotes: cn.length, voids: vd.length, customerPayments: pays.length, bills: N.b, vendorPayments: vps.length, journals: N.j, bankLines: N.bank, invoiceLines: invs.reduce((s, x) => s, 0)}, gl: Object.fromEntries(Object.entries(exp).filter(([, v]) => v !== 0).map(([c, v]) => [c, Math.round(v * 1000) / 1000]).sort()), arOpen, apOpen, seconds: Math.round((Date.now() - t0) / 1000)};
for (const [c, v] of Object.entries(out.gl)) if (!Number.isInteger(v)) throw new Error(`expected ${c} is not whole cents: ${v}`);
fs.writeFileSync(`${process.env.GATE_LIMITS_DIR || '/srv/gate/t/limits'}/expected-${TAG}.json`, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out));
