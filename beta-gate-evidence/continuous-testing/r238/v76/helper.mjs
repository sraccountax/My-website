// The readers' imported helper (export t of the running base module) loads the Excel library; no second app starts.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({ignoreHTTPSErrors:true})).newPage();const loaded=[];p.on('request',r=>{if(/index-BsxPiq85|StatementImport|xlsx/.test(r.url()))loaded.push(r.url().replace(B,''))});
await p.goto(B+'/app.html');await p.waitForTimeout(4000);
const r=await p.evaluate(async()=>{const roots=()=>document.getElementById('root')?.children.length;const before=roots();
  const sheet=await import('/assets/spreadsheetStatementImport-R-lkb343-v211.js?v=5990-r238-fixes');
  const base=await import('/assets/index-BsxPiq85-v2817.js?v=5990-r238-fixes');const x=await base.t(()=>import('/assets/xlsx-Cl_0CZaL.js'),[]);
  return {sheetExports:Object.keys(sheet),helperType:typeof base.t,xlsxExports:Object.keys(x).length,rootsBefore:before,rootsAfter:roots()}});
console.log(JSON.stringify({...r,loaded},null,1));await b.close();
