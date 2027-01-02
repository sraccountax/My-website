// Stage 5: future-dated tax rates through the real API, on one NEW synthetic Ontario company (codes mode).
// Expected figures are worked out by hand: 13% HST before the change, 15% from the change date.
import {S, sql, rec, save, need} from './lib.mjs';
import fs from 'fs';
import {execFileSync} from 'child_process';
const A = 'TAXDATE';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); } catch (e) { rec(id, A, title, 'FAIL', 'error: ' + String(e.message).slice(0, 300)); } };
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('company', await o.call('companies', {method: 'POST', json: {name: 'Tax Dates ' + Date.now().toString(36) + ' Ltd', province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}, company: false}));
const CID = co.company?.id || co.companyId || co.id; o.cid = CID;
const acct = code => sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND code='${code}'`);
let list = need('codes', await o.call('tax-codes')); if (!(list.taxCodes || []).some(c => c.code === 'ON')) { need('seed', await o.call('tax-codes', {method: 'POST', json: {action: 'seed-canada'}})); list = need('codes', await o.call('tax-codes')); }
const ON = list.taxCodes.find(c => c.code === 'ON'); const TODAY = ON.ratesAsOf; const HST = ON.components.find(c => /HST/i.test(c.name)) || ON.components[0];
const D1 = addDays(TODAY, 14), D0 = addDays(D1, -1);
const tmpl = (await o.call('invoice-templates')).b; const TEMPLATE = (tmpl?.templates || tmpl?.invoiceTemplates || [])[0]?.id;
const cust = need('customer', await o.call('customers', {method: 'POST', json: {name: 'Tax Dates Customer', email: '', phone: '', billingAddress: '1 Test St', province: 'ON'}})); const CU = cust.customer?.id || cust.id;
const inv = async date => o.call('invoices', {method: 'POST', json: {customerId: CU, issueDate: date, dueDate: date, currency: 'CAD', templateId: TEMPLATE, issue: true, lines: [{description: 'Consulting', quantity: 1, unitPriceCents: 100000, taxable: true}]}});
const invTax = r => { const id = r.b?.invoice?.id || r.b?.id; return id ? sql(`SELECT CONCAT(tax_cents,'/',total_cents) FROM invoices WHERE id='${id}'`) : `status ${r.s} ${JSON.stringify(r.b).slice(0, 160)}`; };
const sched = (json) => o.call('tax-codes', {method: 'POST', json: {action: 'schedule-rate', id: ON.id, ...json}});

await t('TD-01', `Schedule ON ${HST.name} 13% → 15% from ${D1} (server today ${TODAY}); the code lists it as scheduled and today's rate is unchanged`, async () => {
  const r = await sched({effectiveFrom: D1, components: [{name: HST.name, rateMpct: 15000}]});
  const c = r.b?.taxCode; const ch = (c?.rateChanges || []).find(x => x.effectiveFrom === D1);
  return {ok: r.s === 201 && ch && ch.inEffect === false && ch.components[0].rateMpct === 15000 && c.components.find(x => x.name === HST.name).rateMpct === HST.rateMpct && HST.rateMpct === 13000, info: `status ${r.s}; change ${JSON.stringify(ch)}; today's ${HST.name} ${c?.components?.find(x => x.name === HST.name)?.rateMpct}`};
});
// Invoices cannot be dated in the future, so the change "arrives" by moving its date into the past (as time passing would).
const ARR = addDays(TODAY, -5), ARR0 = addDays(ARR, -1);
await t('TD-02', `When the date arrives (moved to ${ARR}): invoice dated the day before = $1,000 + 13% = $1,130.00; on the date and today = $1,000 + 15% = $1,150.00`, async () => {
  sql(`UPDATE tax_code_rate_changes SET effective_from='${ARR}' WHERE tax_code_id='${ON.id}' AND effective_from='${D1}'`);
  const a = invTax(await inv(ARR0)), b = invTax(await inv(ARR)), c = invTax(await inv(TODAY));
  const now = (need('codes', await o.call('tax-codes')).taxCodes).find(x => x.id === ON.id);
  return {ok: a === '13000/113000' && b === '15000/115000' && c === '15000/115000' && now.components.find(x => x.name === HST.name).rateMpct === 15000 && now.rateChanges[0].inEffect === true, info: `${ARR0}: ${a}; ${ARR}: ${b}; ${TODAY}: ${c}; code now shows ${HST.name} ${now.components.find(x => x.name === HST.name).rateMpct}, change in effect ${now.rateChanges[0].inEffect}`};
});
await t('TD-03', 'The 15% invoice posts $150.00 to 2100 GST/HST Payable, saves the 15% rate on the document, and the ledger balances', async () => {
  const id = sql(`SELECT id FROM invoices WHERE company_id='${CID}' AND issue_date='${ARR}' LIMIT 1`);
  const hst = sql(`SELECT SUM(jl.credit_cents-jl.debit_cents) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${CID}' AND je.source_id='${id}' AND a.code='2100'`);
  const unbal = sql(`SELECT COUNT(*) FROM (SELECT je.id FROM journal_entries je JOIN journal_lines jl ON jl.journal_entry_id=je.id WHERE je.company_id='${CID}' GROUP BY je.id HAVING SUM(jl.debit_cents)<>SUM(jl.credit_cents)) x`);
  const rows = sql(`SELECT GROUP_CONCAT(CONCAT(component_name,':',rate_mpct,':',tax_cents)) FROM document_tax_lines WHERE company_id='${CID}' AND document_id='${id}'`);
  return {ok: +hst === 15000 && +unbal === 0 && /:15000:15000/.test(rows), info: `2100 credit ${hst}; unbalanced entries ${unbal}; saved tax rows ${rows}`};
});
await t('TD-04', 'Refused: a change dated today or earlier, a tax that is not in the code, a rate over 50%, and a second rate for the same tax on one date', async () => {
  const a = await sched({effectiveFrom: TODAY, components: [{name: HST.name, rateMpct: 14000}]});
  const b = await sched({effectiveFrom: D1, components: [{name: 'PST', rateMpct: 8000}]});
  const c = await sched({effectiveFrom: D1, components: [{name: HST.name, rateMpct: 50001}]});
  const d = await sched({effectiveFrom: D1, components: [{name: HST.name, rateMpct: 1}, {name: HST.name.toLowerCase(), rateMpct: 2}]});
  const codes = [a, b, c, d].map(x => `${x.s} ${x.b?.code}`);
  return {ok: [a, b, c, d].every(x => x.s === 422) && a.b?.code === 'tax_rate_change_date_invalid' && b.b?.code === 'tax_rate_change_component_unknown', info: codes.join('; ')};
});
await t('TD-05', 'Company isolation: another company cannot schedule or cancel a change on this code, and its own codes are unaffected', async () => {
  const other = new S(); await other.login('owner@gate.test', process.env.GATE_OWNER_PW);
  const oc = need('company2', await other.call('companies', {method: 'POST', json: {name: 'Tax Dates Other ' + Date.now().toString(36), province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}, company: false}));
  other.cid = oc.company?.id || oc.companyId || oc.id;
  const a = await other.call('tax-codes', {method: 'POST', json: {action: 'schedule-rate', id: ON.id, effectiveFrom: addDays(D1, 7), components: [{name: HST.name, rateMpct: 1000}]}});
  const b = await other.call('tax-codes', {method: 'POST', json: {action: 'unschedule-rate', id: ON.id, effectiveFrom: D1}});
  const theirs = (await other.call('tax-codes')).b?.taxCodes || [];
  const still = sql(`SELECT COUNT(*) FROM tax_code_rate_changes WHERE tax_code_id='${ON.id}'`);
  return {ok: a.s === 404 && b.s === 404 && theirs.every(c => !(c.rateChanges || []).length) && +still === 1, info: `schedule ${a.s}, cancel ${b.s}; their codes with changes ${theirs.filter(c => (c.rateChanges || []).length).length}; changes on this code ${still}`};
});
await t('TD-06', 'Cancel a scheduled change: it disappears from the code; cancelling again finds nothing', async () => {
  const D2 = addDays(TODAY, 30); need('sched2', await sched({effectiveFrom: D2, components: [{name: HST.name, rateMpct: 16000}]}));
  const c = await o.call('tax-codes', {method: 'POST', json: {action: 'unschedule-rate', id: ON.id, effectiveFrom: D2}});
  const again = await o.call('tax-codes', {method: 'POST', json: {action: 'unschedule-rate', id: ON.id, effectiveFrom: D2}});
  const left = (c.b?.taxCode?.rateChanges || []).map(x => x.effectiveFrom);
  return {ok: c.s === 200 && again.s === 404 && !left.includes(D2) && left.length === 1, info: `cancel ${c.s}, again ${again.s} ${again.b?.code}; changes left ${left.join(',')}`};
});
// A change that is already in effect (time has passed): written directly, because the API only accepts future dates.
const PAST = addDays(TODAY, -20), BEFORE = addDays(PAST, -1), TD7 = 'taxrate_td07_' + Date.now().toString(36);
await t('TD-07', `A change in effect since ${PAST}: vendor invoices dated before it use 13%, from it 14%, and from ${ARR} the 15% change`, async () => {
  sql(`INSERT INTO tax_code_rate_changes(id,company_id,tax_code_id,component_name,rate_mpct,effective_from) VALUES('${TD7}','${CID}','${ON.id}','${HST.name}',14000,'${PAST}')`);
  const v = need('vendor', await o.call('vendors', {method: 'POST', json: {name: 'Tax Dates Vendor', email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}})); const V = v.vendor?.id || v.id;
  const exp = sql(`SELECT code FROM accounts WHERE company_id='${CID}' AND account_type='expense' AND is_control=0 AND active=1 ORDER BY code LIMIT 1`);
  const bill = async (d, n) => { const r = await o.call('bills', {method: 'POST', json: {vendorId: V, number: n, billDate: d, dueDate: addDays(TODAY, 30), categoryAccountId: acct(exp), currency: 'CAD', taxEntryMode: 'exclusive', taxCodeId: ON.id, foreignAmountCents: 100000, issue: true}}); const id = r.b?.bill?.id || r.b?.id; return id ? sql(`SELECT CONCAT(tax_cents,'/',total_cents) FROM bills WHERE id='${id}'`) : `status ${r.s} ${JSON.stringify(r.b).slice(0, 140)}`; };
  const a = await bill(BEFORE, 'TD7-A'), b = await bill(PAST, 'TD7-B'), c = await bill(TODAY, 'TD7-C');
  return {ok: a === '13000/113000' && b === '14000/114000' && c === '15000/115000', info: `${BEFORE}: ${a}; ${PAST}: ${b}; ${TODAY}: ${c}`};
});
await t('TD-08', 'Editing the code\'s rate while a change is in effect edits today\'s rate (the change) and keeps the original 13% for earlier dates; a past change cannot be cancelled', async () => {
  const cur = (need('codes', await o.call('tax-codes')).taxCodes).find(c => c.id === ON.id);
  const r = await o.call('tax-codes', {method: 'PUT', json: {...cur, components: cur.components.map(c => ({name: c.name, rateMpct: c.name === HST.name ? 14500 : c.rateMpct, salesAccountId: c.salesAccountId, purchaseAccountId: c.purchaseAccountId, purchaseRecoverable: c.purchaseRecoverable}))}});
  const base = sql(`SELECT rate_mpct FROM tax_code_components WHERE tax_code_id='${ON.id}' AND name='${HST.name}'`), change = sql(`SELECT rate_mpct FROM tax_code_rate_changes WHERE tax_code_id='${ON.id}' AND effective_from='${ARR}'`);
  const future = sql(`SELECT rate_mpct FROM tax_code_rate_changes WHERE id='${TD7}'`);
  const early = invTax(await inv(BEFORE)), now = invTax(await inv(TODAY));
  const cancel = await o.call('tax-codes', {method: 'POST', json: {action: 'unschedule-rate', id: ON.id, effectiveFrom: PAST}});
  return {ok: r.s === 200 && +base === 13000 && +change === 14500 && +future === 14000 && early === '13000/113000' && now === '14500/114500' && cancel.s === 422, info: `save ${r.s}; original ${base}, latest change in effect (${ARR}) ${change}, earlier change ${future}; invoice ${BEFORE} ${early}, ${TODAY} ${now}; cancel past ${cancel.s} ${cancel.b?.code}`};
});
await t('TD-09', 'Backup export includes the rate changes and a restore into a new company brings them back; the audit log records schedule and cancel', async () => {
  const res = await o.call('backup/export', {method: 'POST', json: {}, raw: true}); const buf = Buffer.from(await res.arrayBuffer());
  const f = '/srv/gate/ev/taxdate-backup.tegh'; fs.writeFileSync(f, buf);
  const inZip = execFileSync('sh', ['-c', `unzip -p ${f} | grep -c taxCodeRateChanges || true`], {encoding: 'utf8'}).trim();
  const before = new Set(sql('SELECT GROUP_CONCAT(id) FROM companies').split(','));
  const fd = new FormData(); fd.append('backup', new Blob([buf]), 'taxdate.tegh'); for (const [k, v] of [['companyName', 'Tax Dates Restored'], ['confirm', 'RESTORE'], ['confirmation', 'RESTORE'], ['mode', 'new']]) fd.append(k, v);
  const r = await o.call('backup/restore', {method: 'POST', body: fd});
  const restored = sql('SELECT GROUP_CONCAT(id) FROM companies').split(',').filter(x => !before.has(x))[0] || '';
  const rows = restored ? sql(`SELECT GROUP_CONCAT(CONCAT(effective_from,':',rate_mpct) ORDER BY effective_from) FROM tax_code_rate_changes WHERE company_id='${restored}'`) : '';
  const want = sql(`SELECT GROUP_CONCAT(CONCAT(effective_from,':',rate_mpct) ORDER BY effective_from) FROM tax_code_rate_changes WHERE company_id='${CID}'`);
  const audit = sql(`SELECT GROUP_CONCAT(DISTINCT action ORDER BY action) FROM audit_log WHERE company_id='${CID}' AND action LIKE 'tax_code.rate_%'`);
  return {ok: res.status === 200 && +inZip > 0 && r.s < 300 && rows === want && want.split(',').length === 2 && /rate_scheduled/.test(audit) && /rate_unscheduled/.test(audit), info: `export ${res.status}, archive mentions ${inZip}; restore ${r.s}; restored changes ${rows} (source ${want}); audit ${audit}`};
});
save('taxdate.json');
