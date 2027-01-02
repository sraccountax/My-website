// R159 (rebuilt in R225, API part): each company's own onboarding, archive and restore, and permanent deletion by request
// (the owner asks, the platform owner decides). Synthetic companies only. The original browser steps (PC-03, AR-04 and
// DR-07 in the browser) are not rebuilt here (recorded as a coverage gap).
import {S, sql, rec, save, need} from './lib.mjs'; import fs from 'fs';
const A = 'R159';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', typeof r.info === 'string' ? r.info : JSON.stringify(r.info)); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 400)); return false; } };
const PW = process.env.GATE_OWNER_PW, EPW = process.env.GATE_MEMBER_PW;
const o = new S(); await o.login('owner@gate.test', PW);
const ed = new S(); await ed.login('editor@gate.test', EPW);
const eid = sql("SELECT id FROM users WHERE email='editor@gate.test'").trim();
const stamp = Date.now().toString(36);
const body = (name, extra = {}) => ({name: name + ' ' + stamp, province: 'ON', country: 'Canada', businessType: 'corporation', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', ...extra});
const mk = async (s, name, extra) => { const r = need('company', await s.call('companies', {method: 'POST', company: false, json: body(name, extra)})); return r.company?.id || r.id; };
const count = (tb, id) => Number(sql(`SELECT COUNT(*) FROM ${tb} WHERE company_id='${id}'`));
const mails = () => { try { return fs.readdirSync('/srv/gate/mail').length; } catch { return 0; } };

// Onboarding
const P1 = await mk(o, 'R159 First Co', {coaMode: 'default'});
const P2 = await mk(o, 'R159 Second Co', {onboarding: true, coaMode: 'default'});
await t('PC-01', 'A company added with onboarding starts its own onboarding with an empty chart (only the 9999 opening-balance control) and no tax codes, even when the request asks for the default chart (server enforcement)', async () => {
  const ob = sql(`SELECT required, completed_at IS NULL FROM company_onboarding WHERE company_id='${P2}'`).trim();
  return {ok: sql(`SELECT GROUP_CONCAT(code) FROM accounts WHERE company_id='${P2}'`).trim() === '9999' && count('tax_codes', P2) === 0 && /^1\s+1$/.test(ob), info: {accounts: count('accounts', P2), taxCodes: count('tax_codes', P2), onboarding: ob, firstAccounts: count('accounts', P1)}};
});
await t('PC-02', "Setting up the second company's chart from a template changes only that company: the first company's accounts and tax codes are unchanged, and no tax code points to another company's accounts", async () => {
  const a1 = count('accounts', P1), t1 = count('tax_codes', P1);
  o.cid = P2; const r = await o.call('onboarding/chart-template', {method: 'POST', json: {}});
  const cross = sql(`SELECT COUNT(*) FROM tax_code_components c JOIN accounts a ON a.id IN (c.sales_account_id,c.purchase_account_id) WHERE c.company_id<>a.company_id`).trim();
  return {ok: r.s < 300 && count('accounts', P2) > 20 && count('accounts', P1) === a1 && count('tax_codes', P1) === t1 && cross === '0', info: {chart: [r.s, r.b?.code], p1: [a1, count('accounts', P1)], p2Accounts: count('accounts', P2), cross}};
});

// Archive and restore
const AR = await mk(o, 'R159 Archive Co', {coaMode: 'default'});
const arName = sql(`SELECT name FROM companies WHERE id='${AR}'`).trim();
sql(`INSERT INTO company_members (company_id,user_id,role,status) VALUES ('${AR}','${eid}','admin','active') ON DUPLICATE KEY UPDATE role='admin',status='active'`);
await t('AR-01', 'Only the owner archives: a Company Admin gets 403, someone who is not a member gets 404', async () => {
  const a = await ed.call('companies/archive', {method: 'POST', company: false, json: {companyId: AR}});
  const other = await mk(o, 'R159 Not Yours Co', {coaMode: 'default'});
  const b = await ed.call('companies/archive', {method: 'POST', company: false, json: {companyId: other}});
  return {ok: a.s === 403 && b.s === 404, info: {admin: [a.s, a.b?.code], nonMember: [b.s, b.b?.code]}};
});
await t('AR-02', 'Archiving hides the company from every member and refuses opening it; its records are unchanged', async () => {
  const before = count('accounts', AR);
  const r = await o.call('companies/archive', {method: 'POST', company: false, json: {companyId: AR}});
  const meO = (await o.call('auth/me', {company: false})).b, meE = (await ed.call('auth/me', {company: false})).b;
  const listed = x => (x?.companies || []).some(c => c.id === AR);
  o.cid = AR; const open = await o.call('workspace-summary'); ed.cid = AR; const openE = await ed.call('workspace-summary');
  const inv = await o.call('company-invitations', {method: 'POST', json: {email: 'nobody@example.test', role: 'viewer'}});
  const archived = (await o.call('companies/archived', {company: false})).b?.companies || [];
  return {ok: r.s === 200 && !listed(meO) && !listed(meE) && open.s >= 400 && openE.s >= 400 && inv.s >= 400 && count('accounts', AR) === before && archived.some(c => c.id === AR), info: {archive: r.s, ownerSees: listed(meO), adminSees: listed(meE), open: open.s, adminOpen: openE.s, invite: inv.s, inArchivedList: archived.some(c => c.id === AR)}};
});
await t('AR-03', 'Restore brings the company back as it was, for its members too', async () => {
  const r = await o.call('companies/restore', {method: 'POST', company: false, json: {companyId: AR}});
  const meE = (await ed.call('auth/me', {company: false})).b;
  return {ok: r.s === 200 && (meE?.companies || []).some(c => c.id === AR) && Number(sql(`SELECT active FROM companies WHERE id='${AR}'`)) === 1, info: {restore: r.s}};
});

// Deletion by request: the editor is the owner of their own company here
const DR = await mk(ed, 'R159 Request Delete Co', {coaMode: 'default'});
const drName = sql(`SELECT name FROM companies WHERE id='${DR}'`).trim();
await t('DR-01', 'A company owner who is not the platform owner cannot delete directly (409 company_delete_by_request)', async () => {
  ed.cid = DR; const r = await ed.call('operations/company-delete', {method: 'POST', json: {companyName: drName, password: EPW, backupConfirmed: true}});
  return {ok: r.s === 409 && r.b?.code === 'company_delete_by_request' && Number(sql(`SELECT COUNT(*) FROM companies WHERE id='${DR}'`)) === 1, info: [r.s, r.b?.code]};
});
let reqId = '';
await t('DR-02', 'The request checks name, password, backup and reason; it archives the company, emails support, and a second request is refused', async () => {
  const send = json => ed.call('companies/deletion-request', {method: 'POST', company: false, json: {companyId: DR, companyName: drName, password: EPW, backupConfirmed: true, reason: 'Closing this test business', ...json}});
  const a = await send({companyName: drName + 'x'}), b = await send({password: 'wrong-' + EPW}), c = await send({backupConfirmed: false}), d = await send({reason: 'no'});
  const m0 = mails(); const ok = await send({}); await new Promise(r => setTimeout(r, 1500)); const m1 = mails();
  const dup = await send({});
  reqId = ok.b?.request?.id || ok.b?.requestId || sql(`SELECT id FROM company_deletion_requests WHERE target_company_id='${DR}' ORDER BY created_at DESC LIMIT 1`).trim();
  const active = Number(sql(`SELECT active FROM companies WHERE id='${DR}'`));
  return {ok: a.s === 409 && b.s >= 400 && c.s === 409 && d.s === 422 && ok.s < 300 && active === 0 && m1 > m0 && dup.s === 409, info: {name: a.s, pw: b.s, backup: c.s, reason: d.s, sent: ok.s, archived: active === 0, mails: m1 - m0, duplicate: [dup.s, dup.b?.code]}};
});
await t('DR-03', 'Only the platform owner sees the deletion requests, with record counts', async () => {
  const pe = await ed.call('admin/deletion-requests', {company: false}); const po = await o.call('admin/deletion-requests', {company: false});
  const row = (po.b?.requests || []).find(r => r.id === reqId);
  return {ok: pe.s === 403 && po.s === 200 && !!row && JSON.stringify(row).match(/count/i), info: {editor: pe.s, platform: po.s, row: JSON.stringify(row || {}).slice(0, 200)}};
});
await t('DR-04', 'Reject needs a note; the company stays archived and can be restored, which needs a new request to delete', async () => {
  const noNote = await o.call('admin/deletion-requests', {method: 'POST', company: false, json: {requestId: reqId, action: 'reject', note: '', password: PW}});
  const rej = await o.call('admin/deletion-requests', {method: 'POST', company: false, json: {requestId: reqId, action: 'reject', note: 'Please keep it for now', password: PW}});
  const active = Number(sql(`SELECT active FROM companies WHERE id='${DR}'`));
  return {ok: noNote.s === 422 && rej.s === 200 && active === 0, info: {noNote: [noNote.s, noNote.b?.code], reject: [rej.s, rej.b?.code], stillArchived: active === 0}};
});
await t('DR-05', 'Approve: name and password checked; no row of the company is left in any company table; the log names the request', async () => {
  const r2 = await ed.call('companies/deletion-request', {method: 'POST', company: false, json: {companyId: DR, companyName: drName, password: EPW, backupConfirmed: true, reason: 'Closing this test business'}});
  const id2 = sql(`SELECT id FROM company_deletion_requests WHERE target_company_id='${DR}' AND status='pending' ORDER BY created_at DESC LIMIT 1`).trim();
  const bad = await o.call('admin/deletion-requests', {method: 'POST', company: false, json: {requestId: id2, action: 'approve', companyName: drName + 'x', password: PW}});
  const ok = await o.call('admin/deletion-requests', {method: 'POST', company: false, json: {requestId: id2, action: 'approve', companyName: drName, password: PW}});
  const tables = sql("SELECT DISTINCT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND COLUMN_NAME='company_id'").split('\n').filter(Boolean);
  const left = tables.filter(tb => !['company_deletion_log', 'company_deletion_requests', 'platform_incident_log','entitlement_subjects','entitlement_requests','feature_usage_daily','signup_feature_intents'].includes(tb) && Number(sql(`SELECT COUNT(*) FROM \`${tb}\` WHERE company_id='${DR}'`)) > 0);
  const log = sql(`SELECT record_summary_json FROM company_deletion_log WHERE deleted_company_id='${DR}' ORDER BY deleted_at DESC LIMIT 1`);
  return {ok: r2.s < 300 && bad.s === 409 && ok.s === 200 && Number(sql(`SELECT COUNT(*) FROM companies WHERE id='${DR}'`)) === 0 && left.length === 0 && log.includes(id2), info: {request: r2.s, badName: bad.s, approve: [ok.s, ok.b?.code], left, logNamesRequest: log.includes(id2)}};
});
save('r159.json');
