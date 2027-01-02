// R215 audit: security probes across every API route.
// 1. CSRF: an authenticated POST without the token must be refused (unless the route is a pre-session one).
// 2. Viewer: a Viewer member must not get a 2xx from any mutating route.
// 3. Cross-company: a session cannot read another company's data by sending its id.
import {S, sql} from './lib.mjs';
import fs from 'fs';
const src = fs.readFileSync('/srv/gate/www/api/index.php', 'utf8');
const exact = [...src.matchAll(/\$route === '([^']+)'/g)].map(m => m[1]);
const prefix = [...src.matchAll(/str_starts_with\(\$route, '([^']+)'\)/g)].map(m => m[1] + 'probe');
const routes = [...new Set([...exact, ...prefix])].sort();
const preSession = /^(auth\/(login|register|setup|password-reset|client-incident|mfa\/verify|mfa\/email-send|logout)|client-view\/|public\/|site\/|marketing|health|startup\/)/;
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const cos = (await o.call('companies', {company: false})).b.companies || [];
o.cid = cos.find(c => c.role === 'owner' && !/India|IN /.test(c.name))?.id || cos[0].id;
const out = {csrf: [], viewer: [], idor: []};
for (const r of routes) {
  if (preSession.test(r)) continue;
  const x = await o.call(r, {method: 'POST', json: {}, headers: {'X-CSRF-Token': ''}});
  if (x.s < 300 || (x.s >= 400 && x.s !== 403 && x.s !== 405 && x.s !== 404 && x.s !== 401)) {
    // 422/409 means the handler validated input before checking the token.
    out.csrf.push({route: r, status: x.s, code: x.b?.code});
  }
}
// Viewer: the second gate user becomes a Viewer of a synthetic company owned by the owner.
const vid = sql(`SELECT id FROM users WHERE email='otherowner@gate.test'`);
sql(`INSERT INTO company_members (company_id,user_id,role,status) VALUES ('${o.cid}','${vid}','viewer','active') ON DUPLICATE KEY UPDATE role='viewer',status='active'`);
const v = new S(); await v.login('otherowner@gate.test', process.env.GATE_MEMBER_PW); v.cid = o.cid;
for (const r of routes) {
  if (preSession.test(r) || /^auth\//.test(r) || r === 'companies' || r.startsWith('companies/')) continue;
  for (const m of ['POST', 'PATCH', 'DELETE']) {
    const x = await v.call(r, {method: m, json: {}});
    if (x.s >= 200 && x.s < 300) out.viewer.push({route: r, method: m, status: x.s, keys: Object.keys(x.b || {}).slice(0, 6)});
  }
}
sql(`DELETE FROM company_members WHERE company_id='${o.cid}' AND user_id='${vid}'`);
// Cross-company: ids from companies the owner is not a member of.
// A company owned by the second user, with real records, that the owner is not a member of.
const v2 = new S(); await v2.login('otherowner@gate.test', process.env.GATE_MEMBER_PW);
const fc = await v2.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: false, moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R215 Foreign ' + Date.now().toString(36), accountingBasis: 'accrual'}});
const foreign = fc.b.company.id; v2.cid = foreign;
const fcust = (await v2.call('customers', {method: 'POST', json: {name: 'Foreign customer', email: '', phone: '', billingAddress: '1 Ave', country: 'Canada', province: 'ON'}})).b.customer.id;
const ftm = (await v2.call('invoice-templates')).b.templates?.[0]?.id;
await v2.call('invoices', {method: 'POST', json: {customerId: fcust, issueDate: '2026-09-15', dueDate: '2026-10-15', currency: 'CAD', templateId: ftm, issue: true, lines: [{description: 'Secret work', quantity: 1, unitPriceCents: 12345, taxable: false}]}});
if (foreign) {
  const ids = {
    invoice: sql(`SELECT id FROM invoices WHERE company_id='${foreign}' LIMIT 1`), bill: sql(`SELECT id FROM bills WHERE company_id='${foreign}' LIMIT 1`),
    customer: sql(`SELECT id FROM customers WHERE company_id='${foreign}' LIMIT 1`), account: sql(`SELECT id FROM accounts WHERE company_id='${foreign}' LIMIT 1`),
    journal: sql(`SELECT id FROM journal_entries WHERE company_id='${foreign}' LIMIT 1`), bank: sql(`SELECT id FROM bank_accounts WHERE company_id='${foreign}' LIMIT 1`),
  };
  const probes = [
    ['X-Company-Id of a foreign company', () => { const s = new S(); s.c = o.c; s.csrf = o.csrf; s.cid = foreign; return s.call('workspace'); }],
    ['documents/trade/{foreign invoice}', () => o.call('documents/trade/' + ids.invoice)],
    ['professional-output customer-invoice foreign', () => o.call('professional-output/v5980/customer-invoice?documentId=' + ids.invoice)],
    ['professional-output gl-account-ledger foreign account', () => o.call('professional-output/v5980/gl-account-ledger?accountId=' + ids.account + '&start=2026-01-01&end=2026-12-31')],
    ['professional-output bank ledger foreign bank', () => o.call('professional-output/v5980/bank-general-ledger?bankAccountId=' + ids.bank + '&start=2026-01-01&end=2026-12-31')],
    ['customer ledger foreign party', () => o.call('professional-output/v5980/customer-ledger?partyId=' + ids.customer + '&start=2026-01-01&end=2026-12-31')],
    ['voids preview foreign invoice', () => o.call('voids/preview?entityType=invoice&entityId=' + ids.invoice)],
    ['invoice correction foreign', () => o.call('invoices/correction/' + ids.invoice)],
    ['attachments foreign invoice', () => o.call('attachments?entityType=invoice&entityId=' + ids.invoice)],
  ];
  for (const [name, f] of probes) {
    const x = await f(); const body = JSON.stringify(x.b || {});
    const leaked = Object.values(ids).some(id => id && body.includes(id)) && x.s < 300;
    out.idor.push({probe: name, status: x.s, code: x.b?.code, leaked});
  }
}
fs.writeFileSync('/srv/gate/results/sec-r215.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({csrf: out.csrf, viewer: out.viewer, idor: out.idor.filter(x => x.leaked || x.status < 300)}, null, 0).slice(0, 6000));
