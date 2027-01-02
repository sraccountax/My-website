// V-57: write the complete rows of the ledger report outputs for the volume company, to compare before and after a fix.
import {S,sql} from '../lib.mjs';import fs from 'fs';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
o.cid=sql(`SELECT id FROM companies WHERE name='${process.env.CO||'Volume Northwind Ltd'}' ORDER BY created_at DESC LIMIT 1`);
const ar=sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND code='1200'`),bank=sql(`SELECT id FROM bank_accounts WHERE company_id='${o.cid}' AND account_type='bank' ORDER BY created_at LIMIT 1`);
const R='start=2026-01-01&end=2026-09-30',out={};
for(const [k,q] of [['general-ledger','start=2026-09-01&end=2026-09-30'],['general-ledger-q1','start=2026-01-01&end=2026-03-31'],['gl-account-ledger',`${R}&accountId=${ar}`],['gl-account-ledger-all',`start=2026-07-01&end=2026-09-30`],['bank-general-ledger',`${R}&bankAccountId=${bank}`],['day-book','start=2026-09-01&end=2026-09-30'],['day-book-q1','start=2026-01-01&end=2026-03-31']]){
  const d=k.replace(/-q1$|-all$/,'');const t=Date.now();const r=await o.call(`professional-output/v5990/${d}&${q}`);const m=r.b?.output||r.b?.report||r.b||{};
  out[k]={status:r.s,ms:Date.now()-t,rows:m.rows||m.model?.rows||null,totals:m.totals||m.model?.totals||null};
}
fs.writeFileSync(process.argv[2],JSON.stringify(out));
console.log(Object.entries(out).map(([k,v])=>`${k} ${v.status} ${v.ms}ms rows=${Array.isArray(v.rows)?v.rows.length:'?'}`).join('\n'));
