// Calls the R238 PDF reader directly on the synthetic file and times it (no API writes).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';import fs from 'fs';
const B='https://gate.test:8445',[pdf]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({ignoreHTTPSErrors:true})).newPage();await p.goto(B+'/app.html');
const r=await p.evaluate(async(b64)=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const file=new File([bytes],'s.pdf',{type:'application/pdf'});const t0=performance.now();const steps=[];
  try{const m=await import('/assets/pdfStatementImport-BTobSMtl-v211.js?v=5990-r238-fixes');const out=await Promise.race([m.extractPdfStatement(file,(msg,pc)=>steps.push(pc+' '+msg)),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout 40s')),40000))]);return {ok:true,ms:Math.round(performance.now()-t0),steps,rows:out.rows?.length,summaryVerified:out.summaryVerified}}catch(e){return {ok:false,ms:Math.round(performance.now()-t0),steps,error:e.message}}},fs.readFileSync(pdf).toString('base64'));
console.log(JSON.stringify(r,null,1));await b.close();
