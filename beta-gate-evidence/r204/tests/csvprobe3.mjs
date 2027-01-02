import fs from 'fs';const src=fs.readFileSync(process.argv[2],'utf8');
const pa=src.indexOf('  function parseDelimitedRows(text){'),pb=src.indexOf('  function normalizeHeader');const base=src.slice(pa,pb);
const a=src.indexOf('        const csvRows=text=>');const b=src.indexOf('\n',a);const j=new Function(base+src.slice(a,b)+'\n;return csvRows;')();
const c=src.indexOf('  function r157ParseCsv(text){');const d=src.indexOf('\n',c);const r=new Function(base+src.slice(c,d)+'\n;return r157ParseCsv;')();
const cases={evenAcrossRows:'ID,Date,Account,Memo,Debit,Credit\nJ1,2026-09-01,6100,Pipe 5",100.00,\nJ1,2026-09-01,1000,Pipe 3",,100.00\n',oddUnclosed:'ID,Memo\nJ1,"open\nJ2,x\n',taxOk:'Code,Name,Rate %\nON-HST,"Ontario HST, 13%",13\n'};
for(const [k,v] of Object.entries(cases)){for(const [n,f] of [['journal',j],['tax',r]]){try{console.log(n,k,JSON.stringify(f(v)))}catch(e){console.log(n,k,'ERROR',e.message)}}}
