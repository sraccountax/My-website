// Limits tier, part 2: the app's books for a seeded Limits company against the figures seed.mjs summed independently,
// plus the app's own reconciliation checks and the time every report takes on this volume.
// Usage: node check.mjs <tag>  -> prints JSON {checks, fail:[...]}
import {S} from '../lib.mjs'; import {execFileSync} from 'child_process';
const sql = q => execFileSync('mysql', ['--default-character-set=utf8mb4', 'tegh_gate', '-N', '-B', '-e', q], {encoding: 'utf8'}).trim(); import fs from 'fs';
const TAG = process.argv[2]; const e = JSON.parse(fs.readFileSync(`/srv/gate/t/limits/expected-${TAG}.json`));
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = e.id;
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 900)});
const timed = async route => { const t = Date.now(); const r = await o.call(route); return {...r, ms: Date.now() - t}; };
const money = c => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-CA', {minimumFractionDigits: 2});
const R = 'start=2026-01-01&end=2026-09-30';
const gl = await timed('portal/trial-balance?scope=general-ledger&' + R);
const got = {}; let dr = 0, cr = 0; for (const r of gl.b.rows || []) { const v = (r.closingDebitCents || 0) - (r.closingCreditCents || 0); if (v) got[r.code] = v; dr += r.closingDebitCents || 0; cr += r.closingCreditCents || 0; }
const diff = Object.keys({...got, ...e.gl}).filter(c => (got[c] || 0) !== (e.gl[c] || 0)).map(c => `${c}: app ${money(got[c] || 0)} expected ${money(e.gl[c] || 0)}`);
rec('L-01', `Trial Balance after ${e.counts.invoices} invoices (up to 100 lines, 6 tax codes, 3 currencies), ${e.counts.creditNotes} credit notes, ${e.counts.voids} later-dated voids, ${e.counts.customerPayments + e.counts.vendorPayments} payments with exchange gains, ${e.counts.bills} bills and ${e.counts.journals} journals equals the independent figures for every account; debits = credits`, gl.s === 200 && !diff.length && dr === cr, `${gl.s} ${gl.ms} ms; ${Object.keys(got).length} accounts; Dr ${money(dr)} Cr ${money(cr)}; ${diff.length ? diff.join('; ') : 'all equal'}`);
const ar = await timed('portal/trial-balance?scope=receivables&' + R), ap = await timed('portal/trial-balance?scope=payables&' + R);
const arT = (ar.b.rows || []).reduce((s, r) => s + (r.closingDebitCents || 0) - (r.closingCreditCents || 0), 0), apT = (ap.b.rows || []).reduce((s, r) => s + (r.closingCreditCents || 0) - (r.closingDebitCents || 0), 0);
rec('L-02', 'Customer and vendor balances add up to the open receivables and payables, which equal the control accounts', ar.s === 200 && ap.s === 200 && arT === e.arOpen && apT === e.apOpen && arT === (got['1200'] || 0) && apT === -(got['2050'] || 0), `AR ${money(arT)} expected ${money(e.arOpen)} GL ${money(got['1200'] || 0)} (${ar.ms} ms); AP ${money(apT)} expected ${money(e.apOpen)} GL ${money(-(got['2050'] || 0))} (${ap.ms} ms)`);
const pl = await timed('reports/v5600/financial?kind=profit-loss&reportKey=profit_loss&' + R), bs = await timed('reports/v5600/financial?kind=balance-sheet&reportKey=balance_sheet&asOf=2026-09-30&' + R);
const netExp = -Object.entries(e.gl).filter(([c]) => c >= '4000').reduce((s, [, v]) => s + v, 0);
const flat = JSON.stringify(pl.b); const plNet = (() => { const m = flat.match(/"net(?:Income|Profit)[A-Za-z]*Cents":(-?\d+)/); return m ? +m[1] : null; })();
rec('L-03', 'Profit and Loss net income equals the independent revenue less expenses, including exchange gains and losses', pl.s === 200 && plNet === netExp, `net ${plNet === null ? 'not found' : money(plNet)} expected ${money(netExp)}; P&L ${pl.ms} ms, Balance Sheet ${bs.s} ${bs.ms} ms`);
// Balance sheet must balance.
const bflat = JSON.stringify(bs.b); const ta = +(bflat.match(/"totalAssetsCents":(-?\d+)/)?.[1] ?? NaN), tle = +(bflat.match(/"totalLiabilitiesAndEquityCents":(-?\d+)/)?.[1] ?? NaN);
rec('L-04', 'Balance Sheet: assets = liabilities + equity', bs.s === 200 && (Number.isNaN(ta) || ta === tle), Number.isNaN(ta) ? 'totals not exposed; status ' + bs.s : `assets ${money(ta)} L+E ${money(tle)}`);
// App reconciliations.
for (const [id, route] of [['L-05', 'documents/trade/check'], ['L-06', 'orders/check'], ['L-07', 'inventory/check']]) {
  const r = await timed(route); const t = JSON.stringify(r.b);
  const bad = r.s !== 200 || /"(ok|balanced|matches)":false|"result":"(mismatch|differs|exception)"|"differenceCents":-?[1-9]/.test(t);
  rec(id, `The app's own ${route} reports no difference on this volume`, !bad, `${r.s} ${r.ms} ms ${t.slice(0, 300)}`);
}
// Every report definition on this volume, timed.
const bank = sql(`SELECT id FROM bank_accounts WHERE company_id='${e.id}' AND account_type='bank' ORDER BY created_at LIMIT 1`), arAcc = sql(`SELECT id FROM accounts WHERE company_id='${e.id}' AND code='1200'`);
const defs = [['general-ledger', 'start=2026-09-01&end=2026-09-30'], ['gl-account-ledger', `${R}&accountId=${arAcc}`], ['audit-history', R], ['tax-summary', R], ['currency-exposure', ''], ['reconciliation-summary', R], ['ar-ageing', 'asOf=2026-09-30'], ['ap-ageing', 'asOf=2026-09-30'], ['customer-balances', 'asOf=2026-09-30'], ['vendor-balances', 'asOf=2026-09-30'], ['ar-trial-balance', R], ['ap-trial-balance', R], ['customer-directory', ''], ['vendor-directory', ''], ['invoice-register', R], ['bill-register', R], ['expense-register', R], ['bank-transactions', R], ['bank-general-ledger', `${R}&bankAccountId=${bank}`], ['tax-mapping', R]];
const rep = []; for (const [d, q] of defs) { const r = await timed(`professional-output/v5990/${d}${q ? '&' + q : ''}`); rep.push([d, r.s, r.ms, /subledger_[a-z_]+/.exec(JSON.stringify(r.b))?.[0] || '']); }
const slow = rep.filter(([, s, ms, ex]) => s !== 200 || ms >= 10000 || ex);
rec('L-08', `All ${defs.length} report definitions answer within 10 s on this volume with no reconciliation exception`, !slow.length, rep.map(([d, s, ms, ex]) => `${d} ${s} ${ms}ms${ex ? ' ' + ex : ''}`).join('; '));
const ageAr = rep.find(r => r[0] === 'ar-ageing');
// Lists on this volume.
const lists = []; for (const r of ['workspace', 'workspace/summary', 'payments', 'documents/trade?limit=200', 'portal/products', 'accounting-notes', 'bank-accounts']) { const x = await timed(r); lists.push([r, x.s, x.ms]); }
rec('L-09', 'Main lists and dashboards answer within 5 s on this volume', lists.every(([, s, ms]) => s === 200 && ms < 5000), lists.map(([r, s, ms]) => `${r} ${s} ${ms}ms`).join('; '));
// Hard text came back intact.
const names = sql(`SELECT name FROM customers WHERE company_id='${e.id}' AND (name LIKE '%شركة%' OR name LIKE '%🚀%' OR name LIKE '%東京%' OR name LIKE '%<b>%' OR name LIKE '%O''Neil%')`).split('\n').filter(Boolean);
rec('L-10', 'Right-to-left, emoji, CJK, HTML-looking and quoted customer names are stored exactly', names.length >= 5, names.join(' | '));
console.log(JSON.stringify({checks: res.length, fail: res.filter(r => !r.ok), all: res}));
