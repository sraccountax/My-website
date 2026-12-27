// V-57 probe b: the P-01 sequence (trial balances, then the report outputs) on a named company, timed.
import {S,sql} from '../lib.mjs';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
o.cid=sql(`SELECT id FROM companies WHERE name='${process.env.CO}' ORDER BY created_at DESC LIMIT 1`);
const ar=sql(`SELECT id FROM accounts WHERE company_id='${o.cid}' AND code='1200'`),bank=sql(`SELECT id FROM bank_accounts WHERE company_id='${o.cid}' AND account_type='bank' ORDER BY created_at LIMIT 1`);
const R='start=2026-01-01&end=2026-09-30';
const list=['portal/trial-balance?scope=general-ledger&'+R,'portal/trial-balance?scope=receivables&'+R,'portal/trial-balance?scope=payables&'+R,'professional-output/v5990/general-ledger&start=2026-09-01&end=2026-09-30',`professional-output/v5990/gl-account-ledger&${R}&accountId=${ar}`,`professional-output/v5990/ar-ageing&${R}`,`professional-output/v5990/bank-general-ledger&${R}&bankAccountId=${bank}`];
for(const r of list){const t=Date.now();const x=await o.call(r);console.log(new Date().toISOString().slice(11,19),r.split('&')[0].split('?')[0].replace('professional-output/v5990/',''),x.s,Date.now()-t,'ms')}
