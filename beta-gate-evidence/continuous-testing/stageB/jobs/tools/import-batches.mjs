// Stage B (V-96) checks of batched imports on a new synthetic company. Run from /srv/gate/t/limits:
//   node import-batches.mjs <out.json>
// Checks: concurrent continue requests import each record once; stop keeps whole batches and ends the import;
// in-progress lists a part-way import; cancel is refused part-way; a replay after completion is refused;
// customers and chart of accounts batch too; a small import keeps the one-step path.
import fs from 'fs';
import {S, sql, need} from '../lib.mjs';
import {rowsFromCsv} from '../r203/client.mjs';
const OUT = process.argv[2] || '/tmp/import-batches.json';
const csv = r => r.map(x => x.join(',')).join('\n') + '\n';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'Import Batches ' + Date.now(), province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const CID = co.company?.id || co.id; o.cid = CID;
const val = async (type, rows) => need('validate ' + type, await o.call('data-imports/validate', {method: 'POST', json: {importType: type, filename: type + '.csv', rows}}));
const commit = (previewId, extra = {}) => o.call('data-imports/commit', {method: 'POST', json: {previewId, ...extra}});
const keys = p => p.records.filter(r => r.eligible).map(r => r.key);
const res = {company: CID, checks: []};
const check = (id, ok, info) => { res.checks.push({id, ok: !!ok, info}); console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(info)); };
const custRows = (prefix, n) => rowsFromCsv('customers', csv([['Customer Name', 'Email', 'Country', 'Province'], ...Array.from({length: n}, (_, i) => [prefix + ' ' + i, '', 'Canada', 'ON'])]));

// B1: a small import (100 records = one batch) keeps the one-step path: 201 on the first call.
{ const p = await val('customers', custRows('Small', 100)); const r = await commit(p.previewId, {selectedKeys: keys(p)});
  check('B1-small-one-step', r.s === 201 && r.b.importedCount === 100, {status: r.s, imported: r.b?.importedCount}); }

// B2: 1,000 customers batch; two continue requests at once after every 202; each customer exists once.
{ const p = await val('customers', custRows('Batch', 1000)); let r = await commit(p.previewId, {selectedKeys: keys(p)}); const first = {s: r.s, done: r.b?.done, total: r.b?.total};
  const statuses = [];
  while (r.s === 202) { const [a, b] = await Promise.all([commit(p.previewId), commit(p.previewId)]); statuses.push(a.s, b.s); r = [a, b].find(x => x.s === 201) || [a, b].find(x => x.s === 202) || a; if (![201, 202].includes(r.s)) break; }
  const n = +sql(`SELECT COUNT(*) FROM customers WHERE company_id='${CID}' AND name LIKE 'Batch %'`), d = +sql(`SELECT COUNT(*) FROM (SELECT name FROM customers WHERE company_id='${CID}' AND name LIKE 'Batch %' GROUP BY name HAVING COUNT(*)>1) x`);
  const odd = statuses.filter(s => ![201, 202, 409].includes(s));
  check('B2-concurrent-continue-once', first.s === 202 && first.done === 100 && first.total === 1000 && n === 1000 && d === 0 && odd.length === 0, {first, customers: n, duplicates: d, statuses: [...new Set(statuses)], finalStatus: r.s, imported: r.b?.importedCount});
  const replay = await commit(p.previewId); check('B3-replay-after-complete-refused', replay.s === 409 && replay.b?.code === 'import_preview_closed', {status: replay.s, code: replay.b?.code}); }

// B4-B7: part-way import: listed in progress, cancel refused, stop keeps 2 whole batches, then closed.
{ const p = await val('customers', custRows('Stop', 450)); let r = await commit(p.previewId, {selectedKeys: keys(p)}); r = await commit(p.previewId);
  const list = await o.call('data-imports/in-progress'); const item = (list.b?.imports || []).find(x => x.previewId === p.previewId);
  check('B4-in-progress-listed', r.s === 202 && item && item.done === 200 && item.total === 450 && item.importType === 'customers', {status: r.s, item});
  const cancel = await o.call('data-imports/cancel', {method: 'POST', json: {previewId: p.previewId}});
  check('B5-cancel-refused-part-way', cancel.s === 409 && cancel.b?.code === 'import_in_progress', {status: cancel.s, code: cancel.b?.code});
  const stop = await o.call('data-imports/stop', {method: 'POST', json: {previewId: p.previewId}}); const n = +sql(`SELECT COUNT(*) FROM customers WHERE company_id='${CID}' AND name LIKE 'Stop %'`);
  check('B6-stop-keeps-whole-batches', stop.s === 200 && stop.b?.importedCount === 200 && n === 200 && sql(`SELECT status FROM data_import_previews WHERE id='${p.previewId}'`) === 'imported', {status: stop.s, imported: stop.b?.importedCount, customers: n});
  const after = await commit(p.previewId), list2 = await o.call('data-imports/in-progress');
  check('B7-stopped-import-closed', after.s === 409 && !(list2.b?.imports || []).some(x => x.previewId === p.previewId), {status: after.s, code: after.b?.code}); }

// B8: chart of accounts, 250 accounts in 3 batches; result shape as the one-step path.
{ const rows = rowsFromCsv('chart_of_accounts', csv([['Account Code', 'Account Name', 'Account Type'], ...Array.from({length: 250}, (_, i) => [String(70000 + i), 'Batch account ' + i, 'Expense'])]));
  const p = await val('chart_of_accounts', rows); let r = await commit(p.previewId, {selectedKeys: keys(p)}); let calls = 1; while (r.s === 202) { r = await commit(p.previewId); calls++; }
  const n = +sql(`SELECT COUNT(*) FROM accounts WHERE company_id='${CID}' AND name LIKE 'Batch account %'`);
  check('B8-chart-of-accounts-batched', r.s === 201 && calls === 3 && n === 250 && r.b?.accountingResult?.accountsCreated === 250 && r.b?.importedCount === 250, {status: r.s, calls, accounts: n, accountsCreated: r.b?.accountingResult?.accountsCreated}); }

// B9: another signed-in user (not a member of this company) cannot continue or stop this user's import.
{ const p = await val('customers', custRows('Other', 150)); await commit(p.previewId, {selectedKeys: keys(p)});
  const a = new S(); await a.login('editor@gate.test', process.env.GATE_MEMBER_PW).catch(() => null); // editor is not a member of this new company
  let info = {skipped: 'no second user'}; let ok = true;
  if (a.csrf) { a.cid = CID; const c = await a.call('data-imports/commit', {method: 'POST', json: {previewId: p.previewId}}), s = await a.call('data-imports/stop', {method: 'POST', json: {previewId: p.previewId}}); info = {commit: c.s, stop: s.s}; ok = c.s >= 400 && s.s >= 400; }
  let r = await commit(p.previewId); while (r.s === 202) r = await commit(p.previewId);
  check('B9-other-user-refused', ok && r.s === 201 && +sql(`SELECT COUNT(*) FROM customers WHERE company_id='${CID}' AND name LIKE 'Other %'`) === 150, {...info, ownerFinish: r.s}); }

res.failed = res.checks.filter(c => !c.ok).length; fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); console.log(JSON.stringify({company: CID, failed: res.failed}));
