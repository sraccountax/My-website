// R226 V-57 regression (P-02). The ledger reports were only fast when MariaDB built a key on grouped derived tables;
// right after a large import it sometimes did not (gate P-01: 32-46 s). This runs every report definition of the
// largest volume company with derived_with_keys switched off for the test database, which makes that case happen
// every time, and restores the setting afterwards. Synthetic test server only.
import {S,rec,save,sql} from '../lib.mjs';import fs from 'fs';import {execFileSync} from 'child_process';
const A='R161';const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const e=fs.readdirSync('/srv/gate/t/vol').filter(f=>/^expected-company_.*\.json$/.test(f)).map(f=>JSON.parse(fs.readFileSync('/srv/gate/t/vol/'+f))).filter(x=>/^Volume Northwind/.test(x.name)).sort((a,b)=>b.counts.invoices-a.counts.invoices)[0];
o.cid=e.id;const ar=sql(`SELECT id FROM accounts WHERE company_id='${e.id}' AND code='1200'`),bank=sql(`SELECT id FROM bank_accounts WHERE company_id='${e.id}' AND account_type='bank' ORDER BY created_at LIMIT 1`);
const R='start=2026-01-01&end=2026-09-30',defs=[['general-ledger','start=2026-09-01&end=2026-09-30'],['general-ledger','start=2026-01-01&end=2026-03-31'],['gl-account-ledger',`${R}&accountId=${ar}`],['audit-history',R],['tax-summary',R],['currency-exposure',''],['reconciliation-summary',R],['ar-ageing',R],['ap-ageing',R],['customer-balances',R],['vendor-balances',R],['ar-trial-balance',R],['ap-trial-balance',R],['customer-directory',''],['vendor-directory',''],['invoice-register',R],['bill-register',R],['expense-register',R],['bank-transactions',R],['bank-general-ledger',`${R}&bankAccountId=${bank}`],['payroll-runs',R],['payroll-remittances',R],['tax-mapping',R]];
const was=execFileSync('mysql',['-N','-e','SELECT @@global.optimizer_switch'],{encoding:'utf8'}).trim();const res=[];
try{execFileSync('mysql',['-e',"SET GLOBAL optimizer_switch='derived_with_keys=off'"]);
  for(const [d,q] of defs){const t=Date.now();const r=await o.call(`professional-output/v5990/${d}${q?'&'+q:''}`);res.push([d,r.s,Date.now()-t])}
}finally{execFileSync('mysql',['-e',`SET GLOBAL optimizer_switch='${was}'`])}
const slow=res.filter(([,s,ms])=>s!==200||ms>=10000);
rec('P-02',A,`${e.name.split(' ')[1]}: every report definition (${defs.length} outputs, including General Ledger Detail and the GL Account and Bank General Ledger reports) still answers in under 10 seconds when the database does not build keys on derived tables (R226 V-57: 79 s and 25 s before)`,slow.length?'FAIL':'PASS',res.map(([d,s,ms])=>`${d} ${s} ${ms} ms`).join('; '));
save('r161.json');
