// Stage B proof: time ordinary requests while a large customer-invoice import runs, on a new synthetic company.
// usage (from /srv/gate/t/limits): node import-latency.mjs <invoices> <other company id> <out.json> [lines per invoice, default 2] [invoice date]
import fs from 'fs';
import {S, need} from '../lib.mjs';
import {rowsFromCsv} from '../r203/client.mjs';
const [N=2000, OTHER, OUT='/tmp/import-latency.json', LINES=2, DATE='2026-09-15'] = process.argv.slice(2); const n = +N, L = +LINES; // a DATE before the 2026-01-01 start of books imports opening documents
const csv = r => r.map(x => x.join(',')).join('\n') + '\n';
const imp = new S(); await imp.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('co', await imp.call('companies', {method: 'POST', company: false, json: {name: 'Import Latency ' + Date.now(), province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const CID = co.company?.id || co.id; imp.cid = CID;
const val = async (type, rows) => need('validate ' + type, await imp.call('data-imports/validate', {method: 'POST', json: {importType: type, filename: 'latency.csv', rows}}));
const com = async (p, extra = {}) => { const t = Date.now(); let r = await imp.call('data-imports/commit', {method: 'POST', json: {previewId: p.previewId, selectedKeys: p.records?.filter(x => x.eligible).map(x => x.key), ...extra}}); const batches = []; // V-96: a batched import answers 202 until its last batch
  while (r.s === 202 && r.b?.inProgress) { batches.push(Date.now() - t); r = await imp.call('data-imports/commit', {method: 'POST', json: {previewId: p.previewId}}); }
  return {s: r.s, ms: Date.now() - t, batches: batches.length + 1, body: r.s >= 300 ? JSON.stringify(r.b).slice(0, 200) : undefined, imported: r.b?.importedCount}; };
const custs = Array.from({length: 50}, (_, i) => 'Latency Customer ' + i);
const pc = await val('customers', rowsFromCsv('customers', csv([['Customer Name', 'Email', 'Country', 'Province'], ...custs.map(c => [c, '', 'Canada', 'ON'])])));
const cc = await com(pc); if (cc.s >= 300) throw Error('customers ' + JSON.stringify(cc));
const head = ['Import Invoice Reference', 'Invoice Number', 'Customer Name', 'Invoice Date', 'Due Date', 'Payment Terms', 'Line Number', 'Description', 'Quantity', 'Unit Price', 'Income GL Code', 'Tax Treatment'];
const opening = DATE < '2026-01-01'; if (opening) head.push('Original Amount', 'Outstanding Amount');
const body = []; for (let i = 0; i < n; i++) { const num = 'LAT-' + i; for (let l = 1; l <= L; l++) body.push(['REF-' + num, num, custs[i % 50], DATE, DATE.replace(/-(\d\d)$/, '-28'), 'Net 30', String(l), 'Service ' + l, '1', (100 + l) + '.00', '4000', 'GST/HST', ...(opening ? ['113.00', '113.00'] : [])]); }
let t = Date.now(); const pv = await val('customer_invoices', rowsFromCsv('customer_invoices', csv([head, ...body]))); const validateMs = Date.now() - t;
// the probe user: another session of the owner, one loop in the importing company and one in another company
const p = new S(); await p.login('owner@gate.test', process.env.GATE_OWNER_PW);
const q = new S(); Object.assign(q, {c: p.c, csrf: p.csrf}); p.cid = CID; q.cid = OTHER;
const samples = []; let running = true; let k = 0;
const loop = async (s, tag, steps) => { while (running) for (const [name, fn] of steps) { if (!running) break; const t0 = Date.now(); const r = await fn(s); samples.push({tag, name, s: r.s, ms: Date.now() - t0, at: t0}); await new Promise(z => setTimeout(z, 150)); } };
const steps = [
  ['customers', s => s.call('customers')],
  ['trial balance', s => s.call('portal/financial-report?kind=trial-balance&start=2026-01-01&end=2026-10-01')],
  ['dashboard', s => s.call('financial-analysis/dashboard')],
  ['new customer', s => s.call('customers', {method: 'POST', json: {name: 'Probe ' + (k++) + ' ' + Date.now(), email: '', phone: '', billingAddress: '1', country: 'Canada', province: 'ON'}})],
];
const loops = [loop(p, 'same', steps), loop(q, 'other', steps)];
await new Promise(z => setTimeout(z, 3000)); // baseline before the commit
const commitStart = Date.now(); const cm = await com(pv, {financialConfirmed: true}); const commitEnd = Date.now();
await new Promise(z => setTimeout(z, 3000)); running = false; await Promise.all(loops);
const during = samples.filter(x => x.at + x.ms > commitStart && x.at < commitEnd), before = samples.filter(x => x.at + x.ms <= commitStart);
const stat = a => { const m = a.map(x => x.ms).sort((x, y) => x - y); return {n: m.length, max: m.at(-1) ?? null, p50: m[Math.floor(m.length / 2)] ?? null, over2s: m.filter(x => x > 2000).length, errors: a.filter(x => x.s >= 400).length}; };
const by = a => Object.fromEntries([...new Set(a.map(x => x.tag + ' ' + x.name))].map(k => [k, stat(a.filter(x => x.tag + ' ' + x.name === k))]));
const out = {company: CID, invoices: n, lines: body.length, validateMs, commit: cm, before: by(before), during: by(during), samples};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log(JSON.stringify({company: CID, validateMs, commit: cm, during: out.during}, null, 1));
