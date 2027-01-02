// Stage B: time ordinary requests in the same company and in another company while one large write runs,
// on a new synthetic company. Run from /srv/gate/t/limits with the gate2 environment loaded.
// usage: node lock-probe.mjs <op> <other company id> <out.json>
//   op: journals   250 journals of 20 lines (5,000 lines, the bulk limit) through journals/bulk
//       statement  a 5,000-row bank statement approved through operations/statement-approve
//       post       the statement rows posted 100 at a time (bank-transactions/post limit) — needs 'statement' first, same run
import fs from 'fs';
import {S, sql, need} from '../lib.mjs';
const [OP = 'journals', OTHER, OUT = '/tmp/lock-probe.json'] = process.argv.slice(2);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'Lock Probe ' + OP + ' ' + Date.now(), province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const CID = co.company?.id || co.id; o.cid = CID;
const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND code='${c}'`);
const key = s => (s + '-' + CID.slice(-10) + '-' + Date.now()).slice(0, 48).padEnd(24, 'x');
const day = k => { const d = new Date(Date.UTC(2026, 0, 2) + (k % 240) * 864e5); return d.toISOString().slice(0, 10); };
const ops = {};
ops.journals = async () => {
  const exp = ['6100', '6200', '6300', '6400', '6500'], bank = '3100', entries = [];
  for (let k = 0; k < 250; k++) { const lines = []; let tot = 0;
    for (let j = 0; j < 19; j++) { const a = 1000 + ((k * 19 + j) % 997) * 7; tot += a; lines.push({accountCode: exp[j % 5], debitCents: a, creditCents: 0, memo: 'Line ' + (j + 1)}); }
    lines.push({accountCode: bank, debitCents: 0, creditCents: tot, memo: 'Shareholder paid'}); entries.push({date: day(k), memo: 'Probe journal ' + (k + 1), reference: 'LP-' + (k + 1), lines}); }
  const t = Date.now(); const r = await o.call('journals/bulk', {method: 'POST', json: {entries, operationKey: key('jb')}});
  return [{step: 'journals/bulk', s: r.s, ms: Date.now() - t, body: r.s >= 300 ? JSON.stringify(r.b).slice(0, 300) : undefined}];
};
let statementBank = '';
const uploadStatement = async () => {
  let csv = 'Date,Description,Amount\n'; for (let k = 0; k < 5000; k++) csv += `${day(k)},Probe line ${k + 1},${(((k % 2) ? 1 : -1) * (100 + (k % 900))).toFixed(2)}\n`;
  const data = Buffer.from(csv); statementBank = sql(`SELECT id FROM bank_accounts WHERE company_id='${CID}' AND ledger_account_id='${acct('1000')}' LIMIT 1`);
  const st = need('up', await o.call('imports/upload-start', {method: 'POST', json: {filename: 'lock-probe-5000.csv', size: data.length}}));
  for (let off = 0; off < data.length; off += 512 * 1024) need('chunk', await o.call('imports/upload-chunk', {method: 'POST', json: {uploadId: st.uploadId, offset: off, data: data.subarray(off, off + 512 * 1024).toString('base64')}}));
  const pv = need('finish', await o.call('imports/upload-finish', {method: 'POST', json: {uploadId: st.uploadId, bankAccountId: statementBank, exchangeRateMicros: 1000000, mode: 'preview'}}));
  return pv;
};
let prepared = null;
ops.statement = async () => {
  const pv = prepared; const sel = (pv.preview.rows || []).filter(x => x.selectionKey && x.eligible !== false && !x.duplicate && !x.requiresDuplicateReview).map(x => String(x.selectionKey));
  const t = Date.now(); const r = await o.call('operations/statement-approve', {method: 'POST', json: {previewId: pv.preview.id, operationKey: key('stmt'), selectedKeys: sel, reviewedDuplicateKeys: [], balanceGapAcknowledged: true}});
  return [{step: 'statement-approve', rows: sel.length, s: r.s, ms: Date.now() - t, body: r.s >= 300 ? JSON.stringify(r.b).slice(0, 300) : undefined}];
};
ops.post = async () => {
  const ids = sql(`SELECT id FROM bank_transactions WHERE company_id='${CID}' AND status='pending' AND amount_cents<0 ORDER BY transaction_date,id LIMIT 500`).split('\n').filter(Boolean);
  const off = acct('6100'), out = [];
  for (let i = 0; i < ids.length; i += 100) { const decisions = ids.slice(i, i + 100).map(id => ({id, accountId: off}));
    const t = Date.now(); const r = await o.call('bank-transactions/post', {method: 'POST', json: {decisions}}); out.push({step: 'post 100', s: r.s, ms: Date.now() - t, body: r.s >= 300 ? JSON.stringify(r.b).slice(0, 300) : undefined}); }
  return out;
};
if (OP === 'statement' || OP === 'post') prepared = await uploadStatement();
if (OP === 'post') { const r = await ops.statement(); if (r[0].s >= 300) throw Error('approve ' + JSON.stringify(r)); }
// probe sessions: one loop in this company and one in another company
const p = new S(); await p.login('owner@gate.test', process.env.GATE_OWNER_PW);
const q = new S(); Object.assign(q, {c: p.c, csrf: p.csrf}); p.cid = CID; q.cid = OTHER;
const J = {exp: acct('6100'), cap: acct('3100')};
const samples = []; let running = true; let k = 0;
const loop = async (s, tag, steps) => { while (running) for (const [name, fn] of steps) { if (!running) break; const t0 = Date.now(); const r = await fn(s); samples.push({tag, name, s: r.s, ms: Date.now() - t0, at: t0}); await new Promise(z => setTimeout(z, 150)); } };
const steps = [
  ['customers', s => s.call('customers')],
  ['trial balance', s => s.call('portal/financial-report?kind=trial-balance&start=2026-01-01&end=2026-12-31')],
  ['new customer', s => s.call('customers', {method: 'POST', json: {name: 'Probe ' + (k++) + ' ' + Date.now(), email: '', phone: '', billingAddress: '1', country: 'Canada', province: 'ON'}})],
  // a journal takes a voucher number, so numbering is exercised while the large write runs (same company only)
  ['new journal', s => s.cid === CID ? s.call('journals', {method: 'POST', json: {date: '2026-03-03', memo: 'Probe journal ' + (k++), lines: [{accountId: J.exp, debitCents: 1234, creditCents: 0, description: 'Probe'}, {accountId: J.cap, debitCents: 0, creditCents: 1234, description: 'Probe'}]}}) : Promise.resolve({s: 0})],
];
const loops = [loop(p, 'same', steps), loop(q, 'other', steps)];
await new Promise(z => setTimeout(z, 3000));
const start = Date.now(); const result = await ops[OP](); const end = Date.now();
await new Promise(z => setTimeout(z, 3000)); running = false; await Promise.all(loops);
const during = samples.filter(x => x.at + x.ms > start && x.at < end);
const stat = a => { const m = a.map(x => x.ms).sort((x, y) => x - y); return {n: m.length, max: m.at(-1) ?? null, p50: m[Math.floor(m.length / 2)] ?? null, over2s: m.filter(x => x > 2000).length, errors: a.filter(x => x.s >= 400).length}; };
const by = a => Object.fromEntries([...new Set(a.map(x => x.tag + ' ' + x.name))].map(k => [k, stat(a.filter(x => x.tag + ' ' + x.name === k))]));
const vch = sql(`SELECT CONCAT(COUNT(*),' ',COUNT(DISTINCT serial_number),' ',COALESCE(MIN(serial_number),0),' ',COALESCE(MAX(serial_number),0),' ',COUNT(DISTINCT voucher_number)) FROM vouchers WHERE company_id='${CID}'`).split(' ').map(Number);
const vouchers = {count: vch[0], distinctSerials: vch[1], min: vch[2], max: vch[3], distinctNumbers: vch[4], gapFree: vch[0] === vch[1] && vch[1] === vch[4] && (vch[0] === 0 || vch[3] - vch[2] + 1 === vch[0])};
const out = {op: OP, company: CID, result, opMs: end - start, vouchers, during: by(during), samples};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify({op: OP, company: CID, result, opMs: out.opMs, vouchers, during: out.during}, null, 1));
