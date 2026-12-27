// P0 sign-in timing baseline (test server, synthetic companies). For each company and device profile, 3 cold runs:
// time from Sign in to the dashboard being drawn, script/style bytes loaded, and browser script time (CDP).
import {sql} from './lib.mjs';import fs from 'fs';
const {chromium}=await import('/opt/node22/lib/node_modules/playwright/index.mjs');
const cos=JSON.parse(process.env.COS);const out=[];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
for(const [label,cid] of Object.entries(cos))for(const [dev,rate] of [['normal',1],['slow-cpu-4x',4]])for(let i=0;i<3;i++){
  const ctx=await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true});
  const sh=Number(process.env.GATE_CLOCK_SHIFT_SECONDS||0)*1000;if(sh>0){await ctx.clock.install({time:Date.now()-sh});await ctx.clock.resume();}
  const p=await ctx.newPage();await p.route(/clarity|cloudflare|googleapis|gstatic|bing|turnstile/,r=>r.abort());
  const cdp=await ctx.newCDPSession(p);await cdp.send('Performance.enable');await cdp.send('Network.enable');if(rate>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate});
  const types=new Map(),net={Script:[0,0],Stylesheet:[0,0]};cdp.on('Network.responseReceived',e=>types.set(e.requestId,e.type));cdp.on('Network.loadingFinished',e=>{const t=types.get(e.requestId);if(net[t]){net[t][0]++;net[t][1]+=e.encodedDataLength}});
  const mStart=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));const tNav=Date.now();
  await p.goto('https://gate.test/app.html',{waitUntil:'networkidle'});const formMs=Date.now()-tNav;sql('DELETE FROM login_attempts');
  await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]));},cid);
  const m0=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);
  const t0=Date.now();await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar')&&[...document.querySelectorAll('.srp-page')].some(x=>x.getClientRects().length&&x.dataset.teghRenderState==='ready'),null,{timeout:120000});
  const ready=Date.now()-t0;await p.waitForTimeout(1500);
  const m1=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const res=await p.evaluate(()=>{const r=performance.getEntriesByType('resource');const sum=(f,k)=>r.filter(f).reduce((s,x)=>s+(x[k]||0),0);const js=x=>/\.js(\?|$)|\.mjs/.test(x.name),css=x=>/\.css(\?|$)/.test(x.name);return {jsFiles:r.filter(js).length,jsKB:Math.round(sum(js,'decodedBodySize')/1024),cssFiles:r.filter(css).length,cssKB:Math.round(sum(css,'decodedBodySize')/1024),page:[...document.querySelectorAll('.srp-page')].filter(x=>x.getClientRects().length).pop()?.dataset.srpPage||''}});
  out.push({company:label,device:dev,run:i+1,openToFormMs:formMs,signInToReadyMs:ready,scriptMsTotal:Math.round((m1.ScriptDuration-mStart.ScriptDuration)*1000),scriptMsAfterSignIn:Math.round((m1.ScriptDuration-m0.ScriptDuration)*1000),jsFiles:net.Script[0],jsKBwire:Math.round(net.Script[1]/1024),cssFiles:net.Stylesheet[0],cssKBwire:Math.round(net.Stylesheet[1]/1024),page:res.page});
  await ctx.close();}
await b.close();fs.writeFileSync(process.env.OUT,JSON.stringify(out,null,1));
const g={};for(const r of out){const k=r.company+' / '+r.device;(g[k]=g[k]||[]).push(r)}
for(const [k,v] of Object.entries(g)){const med=f=>v.map(f).sort((x,y)=>x-y)[1];console.log(k.padEnd(34),'open->form',med(x=>x.openToFormMs),'| sign-in->dashboard',med(x=>x.signInToReadyMs),'| script total',med(x=>x.scriptMsTotal),'after sign-in',med(x=>x.scriptMsAfterSignIn),'ms | js',med(x=>x.jsFiles),'files',med(x=>x.jsKBwire),'KB wire | css',med(x=>x.cssFiles),'files',med(x=>x.cssKBwire),'KB wire |',v[0].page)}
