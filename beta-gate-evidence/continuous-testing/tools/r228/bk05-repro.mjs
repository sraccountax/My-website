// R228 G-20 check: does Upload Statement opened right after the app loads stay open, or is it replaced by a late screen?
import {open} from '../e2e/base.mjs';
const CO=process.argv[2], N=Number(process.argv[3]||10), out=[];
for(let i=0;i<N;i++){
  const {b,p,errs}=await open(CO,{w:1440,h:900}); const r={i}; const tr=[]; p.on('console',m=>{const t=m.text();if(t.startsWith('V60TRACE'))tr.push(t.slice(9,700))});
  if(process.env.SLOW){const c=await p.context().newCDPSession(p);await c.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.SLOW)});await p.reload();await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});}
  try{
    const seq=[];
    await p.exposeFunction('__pg',v=>seq.push(v));
    await p.evaluate(()=>{const o=new MutationObserver(()=>{const pg=[...document.querySelectorAll('.srp-page')].pop();const k=pg?.dataset.srpPage||'';if(k!==window.__lastPg){window.__lastPg=k;window.__pg(k+'@'+Math.round(performance.now()))}});o.observe(document.body,{childList:true,subtree:true})});
    r.invoke=await p.evaluate(()=>{try{TeghPortal.invokeMenuAction('Banking','Upload Statement');return 'ok'}catch(e){return 'throw '+e.message}});
    const t0=Date.now(); r.form=false;
    for(let k=0;k<66;k++){ if(await p.locator('[data-bank-preview-form] input[type=file]').count()){r.form=true;break} await p.waitForTimeout(500); }
    r.ms=Date.now()-t0; r.pages=seq.slice(-6); r.errs=errs.slice(0,3); if(!r.form)r.trace=tr.slice(-1);
  }finally{await b.close()}
  out.push(r); console.log(JSON.stringify(r));
}
console.log('missing', out.filter(r=>!r.form).length, 'of', N);
