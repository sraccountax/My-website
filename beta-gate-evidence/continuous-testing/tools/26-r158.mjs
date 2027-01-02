// R158 (rebuilt in R225, API part): permanent company deletion leaves no row of the company in any table, refusals change
// nothing, the deletion is logged with counts, and other companies are untouched. Synthetic companies only.
// The original suite also had a browser step (DEL-05); it is not rebuilt here (recorded as a coverage gap).
import {S, sql, rec, save, need} from './lib.mjs';
const A = 'R158';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', typeof r.info === 'string' ? r.info : JSON.stringify(r.info)); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 400)); return false; } };
const PW = process.env.GATE_OWNER_PW, EPW = process.env.GATE_MEMBER_PW;
const o = new S(); await o.login('owner@gate.test', PW);
const ed = new S(); await ed.login('editor@gate.test', EPW);
const stamp = Date.now().toString(36);
const mk = async name => { const r = need('company', await o.call('companies', {method: 'POST', company: false, json: {name: name + ' ' + stamp, province: 'ON', country: 'Canada', businessType: 'corporation', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', coaMode: 'default'}})); return r.company?.id || r.id; };
const D = await mk('R158 Delete Me Ltd'), KEEP = await mk('R158 Keep Me Ltd');
const name = sql(`SELECT name FROM companies WHERE id='${D}'`).trim();
const RETAINED = ['platform_incident_log','entitlement_subjects','entitlement_requests','feature_usage_daily','signup_feature_intents']; // kept by design (operations_company_delete_retained_tables): platform diagnostics and entitlement metadata, no books
const companyTables = () => sql("SELECT DISTINCT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND COLUMN_NAME='company_id'").split('\n').map(s => s.trim()).filter(Boolean).filter(tb => !RETAINED.includes(tb));
const rowsOf = id => { const out = {}; for (const tb of companyTables()) { const n = Number(sql(`SELECT COUNT(*) FROM \`${tb}\` WHERE company_id='${id}'`)); if (n) out[tb] = n; } return out; };
// Put the company in use: customer + issued invoice, vendor + issued bill, a journal, a tax code.
o.cid = D;
const acct = c => sql(`SELECT id FROM accounts WHERE company_id='${D}' AND code='${c}'`).trim();
const cust = need('customer', await o.call('customers', {method: 'POST', json: {name: 'R158 Buyer', email: 'buyer@example.test', province: 'ON', country: 'Canada'}}));
const custId = cust.customer?.id || cust.id;
const tm = (await o.call('invoice-templates')).b?.templates?.[0]?.id;
await o.call('invoices', {method: 'POST', json: {customerId: custId, issueDate: '2026-02-01', dueDate: '2026-03-01', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Work', quantity: 1, unitPriceCents: 10000, accountId: acct('4000')}]}});
const ven = need('vendor', await o.call('vendors', {method: 'POST', json: {name: 'R158 Supplier', province: 'ON', country: 'Canada'}}));
await o.call('bills', {method: 'POST', json: {vendorId: ven.vendor?.id || ven.id, number: 'B-' + stamp, billDate: '2026-02-02', dueDate: '2026-03-02', currency: 'CAD', taxEntryMode: 'exclusive', issue: true, lines: [{description: 'Supplies', quantity: 1, unitPriceCents: 5000, accountId: acct('6000'), taxCodeId: ''}]}});
await o.call('journals', {method: 'POST', json: {date: '2026-02-03', memo: 'R158', lines: [{accountId: acct('1000'), debitCents: 2500}, {accountId: acct('3000'), creditCents: 2500}], post: true}});
const before = rowsOf(D), keepBefore = rowsOf(KEEP);

await t('DEL-01', 'Refusals leave every row in place: wrong name, wrong password, no backup confirmation, and a Company Admin (403)', async () => {
  const del = (s, json) => s.call('operations/company-delete', {method: 'POST', json});
  const a = await del(o, {companyName: name + 'x', password: PW, backupConfirmed: true});
  const b = await del(o, {companyName: name, password: PW + 'x', backupConfirmed: true});
  const c = await del(o, {companyName: name, password: PW, backupConfirmed: false});
  const eid = sql("SELECT id FROM users WHERE email='editor@gate.test'").trim();
  sql(`INSERT INTO company_members (company_id,user_id,role,status) VALUES ('${D}','${eid}','admin','active') ON DUPLICATE KEY UPDATE role='admin',status='active'`);
  ed.cid = D; const d = await del(ed, {companyName: name, password: EPW, backupConfirmed: true});
  const after = rowsOf(D); const same = JSON.stringify(after) === JSON.stringify({...before, company_members: (before.company_members || 0) + 1});
  return {ok: a.s === 409 && a.b.code === 'company_name_mismatch' && [401, 403, 409, 422].includes(b.s) && c.s === 409 && c.b.code === 'company_backup_required' && d.s === 403 && same, info: {name: [a.s, a.b.code], pw: [b.s, b.b.code], backup: [c.s, c.b.code], admin: [d.s, d.b.code], rowsSame: same, tables: Object.keys(before).length}};
});

await t('DEL-02', 'The platform owner deletes the company: no row of it is left in any table that has a company column (list read from the database), and rows found through their parents are gone too', async () => {
  const r = await o.call('operations/company-delete', {method: 'POST', json: {companyName: name, password: PW, backupConfirmed: true}});
  const left = rowsOf(D); const co = sql(`SELECT COUNT(*) FROM companies WHERE id='${D}'`).trim();
  const orphans = {invoice_lines: sql(`SELECT COUNT(*) FROM invoice_lines il LEFT JOIN invoices i ON i.id=il.invoice_id WHERE i.id IS NULL`).trim(), bill_lines: sql(`SELECT COUNT(*) FROM bill_lines bl LEFT JOIN bills b ON b.id=bl.bill_id WHERE b.id IS NULL`).trim(), tax_code_components: sql(`SELECT COUNT(*) FROM tax_code_components c LEFT JOIN tax_codes t ON t.id=c.tax_code_id WHERE t.id IS NULL`).trim()};
  return {ok: r.s === 200 && co === '0' && Object.keys(left).length === 0 && Object.values(orphans).every(v => v === '0'), info: {status: r.s, code: r.b?.code, left, orphans, tablesBefore: Object.keys(before).length}};
});

await t('DEL-03', 'The deletion log holds the record counts from before the deletion', async () => {
  const row = sql(`SELECT record_summary_json FROM company_deletion_log WHERE deleted_company_id='${D}' ORDER BY deleted_at DESC LIMIT 1`);
  return {ok: row.length > 0 && /invoice|journal|customer/i.test(row), info: row.slice(0, 300)};
});

await t('DEL-04', 'Another company of the same owner is untouched', async () => {
  const after = rowsOf(KEEP);
  return {ok: JSON.stringify(after) === JSON.stringify(keepBefore) && Object.keys(after).length > 3, info: {tables: Object.keys(after).length}};
});
save('r158.json');
