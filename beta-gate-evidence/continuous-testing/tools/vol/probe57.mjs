// V-57 probe: time the GL account ledger report output on the largest volume company (read-only).
import {S,sql} from '../lib.mjs';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const name=process.env.CO||'Volume Northwind Ltd';o.cid=sql(`SELECT id FROM companies WHERE name='${name}' ORDER BY created_at DESC LIMIT 1`);
const ar=sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND code='${process.env.CODE||'1200'}'`);
for(let i=0;i<Number(process.env.N||3);i++){const t=Date.now();const r=await o.call(`professional-output/v5990/gl-account-ledger&start=2026-01-01&end=2026-09-30&accountId=${ar}`);console.log(JSON.stringify({i,s:r.s,ms:Date.now()-t,rows:(r.b?.report?.rows||r.b?.rows||[]).length}))}
