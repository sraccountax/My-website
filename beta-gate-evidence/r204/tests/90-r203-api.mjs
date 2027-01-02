// R203 audit (API): import permissions on the server, company scope of previews, duplicate posting on retry
// and on concurrent commits. Synthetic data in gate companies only.
import {S, sql, rec, save, need} from './lib.mjs';
import {rowsFromCsv} from './r203/client.mjs';
const A='R203-API', tag=Date.now().toString(36);
const t=async(id,title,fn)=>{try{const r=await fn();rec(id,A,title,r.ok?'PASS':'FAIL',r.info);}catch(e){rec(id,A,title,'FAIL',String(e.stack||e).slice(0,500))}};
const o=new S(); await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const co=n=>sql(`SELECT c.id FROM companies c JOIN company_members m ON m.company_id=c.id JOIN users u ON u.id=m.user_id WHERE u.email='owner@gate.test' AND c.name='${n}' LIMIT 1`);
const ON=co('Gate Test ON Corp'), BC=co('Gate Test BC Ltd') || sql(`SELECT c.id FROM companies c WHERE c.id<>'${ON}' AND c.name LIKE '%BC%' LIMIT 1`);
const mkUser=(role)=>{const id=`user_r203${role}${tag}`.padEnd(37,'0').slice(0,37),email=`r203-${role}-${tag}@gate.test`;
  sql(`CREATE TEMPORARY TABLE u_${role} AS SELECT * FROM users WHERE email='owner@gate.test'; UPDATE u_${role} SET id='${id}', email='${email}'; INSERT INTO users SELECT * FROM u_${role}; INSERT INTO company_members (company_id,user_id,role,status,created_at) VALUES ('${ON}','${id}','${role}','active',NOW())`);return email};
const csv=(rows)=>rows.map(r=>r.join(',')).join('\n')+'\n';
const custCsv=name=>csv([['Customer Name','Email','Country','Province'],[name,'a@example.invalid','Canada','ON']]);
const validate=async(s,type,rows,filename='probe.csv')=>s.call('data-imports/validate',{method:'POST',json:{importType:type,filename,rows},headers:{'X-CSRF-Token':s.csrf}});
const commit=async(s,previewId,extra={})=>s.call('data-imports/commit',{method:'POST',json:{previewId,...extra},headers:{'X-CSRF-Token':s.csrf}});
o.cid=ON;
const coaRows=rowsFromCsv('chart_of_accounts',csv([['Account Code','Account Name','Account Type'],[`7${String(Date.now()).slice(-3)}`,`R203 probe ${tag}`,'Expense']]));
const eEmail=mkUser('editor'), vEmail=mkUser('viewer');
const ed=new S(); await ed.login(eEmail,process.env.GATE_OWNER_PW); ed.cid=ON;
const vw=new S(); await vw.login(vEmail,process.env.GATE_OWNER_PW); vw.cid=ON;

if(!process.env.ONLY_DUP5)await t('PERM-01','Server refuses import types a role lacks: Viewer cannot validate customers; Editor cannot validate Chart of Accounts or Opening Balances (company.settings); Editor can validate customers',async()=>{
  const v1=await validate(vw,'customers',rowsFromCsv('customers',custCsv('R203 V '+tag)));
  const e1=await validate(ed,'chart_of_accounts',coaRows);
  const e2=await validate(ed,'opening_balances',rowsFromCsv('opening_balances',csv([['Account Code','Opening Balance Date','Debit','Credit'],['1000','2026-01-01','10.00','']])));
  const e3=await validate(ed,'customers',rowsFromCsv('customers',custCsv('R203 E '+tag)));
  return {ok:v1.s===403&&e1.s===403&&e2.s===403&&e3.s===200,info:JSON.stringify({viewerCustomers:v1.s,editorCoa:e1.s,editorOpening:e2.s,editorCustomers:e3.s})};
});
if(!process.env.ONLY_DUP5)await t('PERM-02','A preview cannot be committed by another person, from another company, or after the role loses the permission',async()=>{
  const p=need('owner coa preview',await validate(o,'chart_of_accounts',coaRows));
  const byEditor=await commit(ed,p.previewId);
  o.cid=BC; const otherCo=await commit(o,p.previewId); o.cid=ON;
  // Downgrade a fresh admin after validation, then commit.
  const aEmail=mkUser('admin'); const ad=new S(); await ad.login(aEmail,process.env.GATE_OWNER_PW); ad.cid=ON;
  const pa=need('admin preview',await validate(ad,'chart_of_accounts',rowsFromCsv('chart_of_accounts',csv([['Account Code','Account Name','Account Type'],[`8${String(Date.now()).slice(-3)}`,`R203 admin ${tag}`,'Expense']]))));
  sql(`UPDATE company_members m JOIN users u ON u.id=m.user_id SET m.role='editor' WHERE u.email='${aEmail}'`);
  const afterDowngrade=await commit(ad,pa.previewId);
  const cancel=await o.call('data-imports/cancel',{method:'POST',json:{previewId:p.previewId},headers:{'X-CSRF-Token':o.csrf}});
  return {ok:byEditor.s===404&&otherCo.s===404&&afterDowngrade.s===403&&cancel.s===200,info:JSON.stringify({byEditor:byEditor.s,otherCompany:otherCo.s,afterDowngrade:afterDowngrade.s,cancel:cancel.s})};
});
if(!process.env.ONLY_DUP5)await t('DUP-01','Retrying one commit (two identical requests at once) posts once: one 201, one 409; one customer created',async()=>{
  const name='R203 Retry '+tag;const p=need('preview',await validate(o,'customers',rowsFromCsv('customers',custCsv(name))));
  const [a,b]=await Promise.all([commit(o,p.previewId),commit(o,p.previewId)]);
  const n=sql(`SELECT COUNT(*) FROM customers WHERE company_id='${ON}' AND name='${name}'`);
  return {ok:[a.s,b.s].sort().join()==='201,409'&&n==='1',info:JSON.stringify({statuses:[a.s,b.s],customers:n})};
});
if(!process.env.ONLY_DUP5)await t('DUP-02','The same customer file validated twice and both previews committed one after the other: the second commit creates nothing',async()=>{
  const name='R203 Twice '+tag;const rows=rowsFromCsv('customers',custCsv(name));
  const p1=need('p1',await validate(o,'customers',rows)),p2=need('p2',await validate(o,'customers',rows));
  const c1=await commit(o,p1.previewId),c2=await commit(o,p2.previewId);
  const n=sql(`SELECT COUNT(*) FROM customers WHERE company_id='${ON}' AND name='${name}'`);
  return {ok:n==='1',info:JSON.stringify({c1:c1.s,c2:c2.s,c2Imported:c2.b?.importedCount,customers:n})};
});
if(!process.env.ONLY_DUP5)await t('DUP-03','The same customer file validated twice and both previews committed at the same moment (double-click across two tabs): one customer',async()=>{
  const name='R203 Race '+tag;const rows=rowsFromCsv('customers',custCsv(name));
  const p1=need('p1',await validate(o,'customers',rows)),p2=need('p2',await validate(o,'customers',rows));
  const [c1,c2]=await Promise.all([commit(o,p1.previewId),commit(o,p2.previewId)]);
  const n=sql(`SELECT COUNT(*) FROM customers WHERE company_id='${ON}' AND name='${name}'`);
  return {ok:n==='1',info:JSON.stringify({c1:c1.s,c2:c2.s,customers:n})};
});
if(!process.env.ONLY_DUP5)await t('DUP-04','The same opening-balance file validated twice and both previews committed at once: one journal, the other refused cleanly (409, not 500)',async()=>{
  const amt=(100+Number(String(Date.now()).slice(-2))).toFixed(2);
  const rows=rowsFromCsv('opening_balances',csv([['Account Code','Opening Balance Date','Debit','Credit','Memo'],['1000','2026-01-01',amt,'','R203 OB '+tag],['3000','2026-01-01','',amt,'R203 OB '+tag]]));
  const p1=need('p1',await validate(o,'opening_balances',rows)),p2=need('p2',await validate(o,'opening_balances',rows));
  const [c1,c2]=await Promise.all([commit(o,p1.previewId,{financialConfirmed:true}),commit(o,p2.previewId,{financialConfirmed:true})]);
  const n=sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${ON}' AND memo LIKE 'Opening balances%' AND id IN (SELECT journal_entry_id FROM opening_balance_imports WHERE company_id='${ON}' AND total_debit_cents=${Math.round(amt*100)})`);
  return {ok:n==='1'&&[c1.s,c2.s].sort().join()==='201,409',info:JSON.stringify({c1:c1.s,c2:c2.s,c2code:(c1.s===201?c2:c1).b?.code,journals:n})};
});
await t('DUP-05','The same customer-invoice file validated twice and both committed at once: one invoice',async()=>{
  const cust='R203 Inv Cust '+tag;need('cust',await o.call('customers',{method:'POST',json:{name:cust,email:'',phone:'',billingAddress:'1 Probe St',country:'Canada',province:'ON'}}));
  const num='R203-'+tag;
  const rows=rowsFromCsv('customer_invoices',csv([['Import Invoice Reference','Invoice Number','Customer Name','Invoice Date','Due Date','Payment Terms','Line Number','Description','Quantity','Unit Price','Income GL Code','Tax Treatment'],['REF-'+num,num,cust,'2026-09-15','2026-10-15','Net 30','1','Probe service','1','100.00','4000','GST/HST']]));
  const p1=need('p1',await validate(o,'customer_invoices',rows)),p2=need('p2',await validate(o,'customer_invoices',rows));
  const [c1,c2]=await Promise.all([commit(o,p1.previewId),commit(o,p2.previewId)]);
  const n=sql(`SELECT COUNT(*) FROM invoices WHERE company_id='${ON}' AND number='${num}'`);
  return {ok:n==='1',info:JSON.stringify({c1:c1.s,c2:c2.s,c2body:JSON.stringify((c1.s===201?c2:c1).b).slice(0,160),invoices:n,p1ready:p1.summary})};
});
save('r203-api.json');
