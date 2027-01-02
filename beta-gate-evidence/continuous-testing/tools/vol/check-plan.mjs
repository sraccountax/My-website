// R226 V-57 regression (P-03). Right after a large import MariaDB sometimes joined payments and invoices by a
// company-prefix index instead of their primary key, reading every payment and invoice of the company for each ledger
// line (24-43 million rows, 32-50 s). Forcing those indexes reproduces it (34 s). The fix names PRIMARY on every
// id-keyed join. This check captures the SQL the ledger reports run and checks that each such join is pinned to PRIMARY,
// both in the statement and in its plan. Synthetic test server only.
import {S,rec,save,sql} from '../lib.mjs';import fs from 'fs';import {execFileSync} from 'child_process';
const A='R161';const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const e=fs.readdirSync('/srv/gate/t/vol').filter(f=>/^expected-company_.*\.json$/.test(f)).map(f=>JSON.parse(fs.readFileSync('/srv/gate/t/vol/'+f))).filter(x=>/^Volume Northwind/.test(x.name)).sort((a,b)=>b.counts.invoices-a.counts.invoices)[0];
o.cid=e.id;const ar=sql(`SELECT id FROM accounts WHERE company_id='${e.id}' AND code='1200'`);
const my=(q,extra=[])=>execFileSync('mysql',[...extra,'-N','--raw','-e',q],{encoding:'utf8',maxBuffer:64<<20});
const was=my('SELECT @@global.log_output').trim();const out={};
try{my("SET GLOBAL log_output='TABLE'; TRUNCATE mysql.general_log; SET GLOBAL general_log=1");
  await o.call(`professional-output/v5990/gl-account-ledger&start=2026-01-01&end=2026-09-30&accountId=${ar}`);
  await o.call(`professional-output/v5990/day-book&start=2026-09-01&end=2026-09-30`);
}finally{my(`SET GLOBAL general_log=0; SET GLOBAL log_output='${was}'`)}
const stmts=my("SELECT REPLACE(REPLACE(argument,'\\n',' '),'\\t',' ') FROM mysql.general_log WHERE command_type='Execute' AND (argument LIKE 'SELECT jl.id line_id%' OR argument LIKE 'SELECT je.id journal_id%')").split('\n').filter(Boolean);
const want={pp:'party_payments',bt:'bank_transactions',an:'accounting_notes',inv:'invoices',bl:'bills',i:'invoices',b:'bills',ic:'customers',bv:'vendors',source_bank:'bank_accounts'};
for(const s of stmts){const kind=s.startsWith('SELECT jl.id')?'gl-account':'day-book';const aliases=Object.keys(want).filter(a=>new RegExp(`LEFT JOIN ${want[a]} ${a}( |$)`).test(s)||new RegExp(`LEFT JOIN ${want[a]} ${a} FORCE`).test(s));
  const unpinned=aliases.filter(a=>!new RegExp(`LEFT JOIN ${want[a]} ${a} FORCE INDEX \\(PRIMARY\\)`).test(s));
  const plan=my('EXPLAIN '+s,['tegh_gate']).split('\n').filter(Boolean).map(l=>l.split('\t'));
  const notPrimary=plan.filter(r=>aliases.includes(r[2])&&!(r[3]==='eq_ref'&&r[5]==='PRIMARY')).map(r=>`${r[2]}:${r[3]}/${r[5]}`);
  // R226 V-57 part 3: the per-journal voucher lookups (v1, v2) must leave no company-prefix index usable (a company index
  // scanned every voucher of the company for each line: Bank General Ledger 125 s), and the source voucher join must use
  // the unique source index.
  const vouch=plan.filter(r=>['v1','v2'].includes(r[2])).map(r=>({t:r[2],possible:r[4],key:r[5],ref:r[7]}));
  const companyUsable=vouch.filter(v=>/vouchers_company_(serial|number|date)/.test(v.possible||'')).map(v=>`${v.t}:${v.possible}`);
  const vsRow=plan.find(r=>r[2]==='vs');const vsOk=!vsRow||(vsRow[3]==='eq_ref'&&vsRow[5]==='vouchers_company_source_uq');
  out[kind]={joins:aliases.length,unpinned,notPrimary,voucherLookups:vouch.length,companyUsable,vsOk};}
const ok=out['gl-account']&&out['day-book']&&Object.values(out).every(v=>v.joins>=5&&!v.unpinned.length&&!v.notPrimary.length&&v.voucherLookups>=1&&!v.companyUsable.length&&v.vsOk);
rec('P-03',A,`${e.name.split(' ')[1]}: the GL Account / Bank General Ledger and Day Book queries look up each payment, bank line, note, invoice, bill, customer, vendor and bank account by its primary key (named in the statement and used by the plan), and look up each voucher by its journal (no company index usable) and source (unique index), so stale statistics after a large import cannot make them read every document of the company per line (R226 V-57: 32-125 s)`,ok?'PASS':'FAIL',JSON.stringify(out));
save('r161.json');
