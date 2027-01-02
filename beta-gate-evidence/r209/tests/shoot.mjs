// Page review: screenshot + automated colour audit of one page in every mode (light, dark, auto/system light, auto/system dark) at desktop and phone.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';import {execSync} from 'child_process';
const PAGE=process.env.PAGE, OPEN=process.env.OPEN, OUT=process.env.OUT||'/srv/gate/r207shots', SETTLE=Number(process.env.SETTLE||2500);
const modes=(process.env.MODES||'light,dark,auto-light,auto-dark').split(','), widths=(process.env.WIDTHS||'1440,390').split(',').map(Number);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const audit=()=>{const rgba=c=>{const m=c.match(/[\d.]+/g);if(!m)return null;const v=m.map(Number);if(c.startsWith('color('))return [v[0]*255,v[1]*255,v[2]*255,v[3]??1];return [v[0],v[1],v[2],v[3]??1]};
 const lin=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};const lum=q=>.2126*lin(q[0])+.7152*lin(q[1])+.0722*lin(q[2]);
 const hsl=q=>{const r=q[0]/255,g=q[1]/255,bb=q[2]/255,mx=Math.max(r,g,bb),mn=Math.min(r,g,bb),l=(mx+mn)/2,d=mx-mn;if(!d)return [0,0,l];const s=d/(1-Math.abs(2*l-1));let h=mx===r?((g-bb)/d)%6:mx===g?(bb-r)/d+2:(r-g)/d+4;return [(h*60+360)%360,s,l]};
 const teal=q=>{const [h,s,l]=hsl(q);return (s>0.2&&h>=85&&h<=200&&l>0.08&&l<0.9)||(l>=0.85&&l<0.985&&s>0.15&&h>=85&&h<=200)};
 const bgOf=e=>{const st=[];while(e&&e.nodeType===1){const cs=getComputedStyle(e);if(cs.backgroundImage!=='none'&&!/url\(/.test(cs.backgroundImage))return 'img';const q=rgba(cs.backgroundColor);if(q&&q[3]>0){st.push(q);if(q[3]>=1)break}e=e.parentElement}let base=[255,255,255];for(const q of st.reverse())base=base.map((x,i)=>q[i]*q[3]+x*(1-q[3]));return base};
 const dark=document.documentElement.dataset.teghTheme==='dark';const out={buttons:[],theme:document.documentElement.dataset.teghTheme,lowContrast:[],teal:[],islands:[],overflow:document.documentElement.scrollWidth>innerWidth+1};
 const vis=e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||Number(cs.opacity)<.4||cs.display==='none')return false;if(r.width<=2&&r.height<=2)return false;if(cs.clip==='rect(0px, 0px, 0px, 0px)'||cs.clipPath==='inset(50%)')return false;return true};
 const name=e=>(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'')).slice(0,48);
 for(const e of document.querySelectorAll('body *')){if(!vis(e))continue;if(e.closest('[aria-hidden=true]'))continue;const cs=getComputedStyle(e);
  const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  const c=rgba(cs.color),bgq=rgba(cs.backgroundColor);
  if(bgq&&bgq[3]>.6&&teal(bgq))out.teal.push('bg '+name(e));
  if((e.tagName==='BUTTON'||e.classList.contains('srp-btn')||e.getAttribute('role')==='button')&&!e.closest('.sidebar,#r19-mobile-nav,.tegh-top-menubar')){const gi=cs.backgroundImage!=='none';const L=bgq&&bgq[3]>.9?lum(bgq):null;if(gi)out.buttons.push('gradient '+name(e)+' "'+e.textContent.trim().slice(0,16)+'"');else if(L!==null&&!dark&&L<0.05)out.buttons.push('black '+name(e)+' "'+e.textContent.trim().slice(0,16)+'" '+cs.backgroundColor)}
  if(own&&c&&teal(c))out.teal.push('text '+name(e)+' "'+e.textContent.trim().slice(0,16)+'"');
  if(own&&c&&!teal(c)&&c[3]>.5){const [h,sat,l]=hsl(c);if(sat>=0.08&&h>=85&&h<=215&&l>0.2&&l<0.92)out.teal.push('greytext '+name(e)+' "'+e.textContent.trim().slice(0,16)+'" '+cs.color)}
  if(cs.boxShadow&&cs.boxShadow!=='none'){for(const m of cs.boxShadow.match(/rgba?\([^)]*\)|color\([^)]*\)/g)||[]){const q=rgba(m);if(q&&q[3]>.5){const [h,sat,l]=hsl(q);if(sat>0.35&&h>=85&&h<=200&&l>0.2&&l<0.85&&!e.closest('[data-tone],.srp-status,.status,[class*=success],[class*=good]'))out.teal.push('shadow '+name(e))}}}
  for(const p of ['borderTopColor','borderLeftColor','borderBottomColor']){const bq=rgba(cs[p]);if(bq&&bq[3]>.6&&parseFloat(cs[p.replace('Color','Width')])>0){const [h,sat,l]=hsl(bq);if(teal(bq)||(sat>=0.12&&h>=85&&h<=200&&l>0.12&&l<0.93))out.teal.push('border '+name(e)+' '+cs[p])}}
  if(dark&&cs.backgroundImage.includes('gradient')){const r=e.getBoundingClientRect();if(r.width*r.height>6000){const cols=(cs.backgroundImage.match(/rgba?\([^)]*\)|color\([^)]*\)/g)||[]).map(rgba).filter(q=>q&&q[3]>.6);if(cols.some(q=>lum(q)>0.5))out.islands.push('light-gradient '+name(e))}}
  if(bgq&&bgq[3]>.9){const r=e.getBoundingClientRect();if(r.width*r.height>6000){const L=lum(bgq);if(dark&&L>0.5)out.islands.push('light '+name(e)+' '+cs.backgroundColor);if(!dark&&L<0.03&&!e.closest('.sidebar,.tegh-top-menubar,#r19-mobile-nav,.topbar,header'))out.islands.push('dark '+name(e)+' '+cs.backgroundColor)}}
  if(own&&!e.closest('.srp-toast,[role=status],[role=alert],.toast')){const bg=bgOf(e);if(bg==='img'||!c)continue;const a=lum(c),d=lum(bg);const ratio=(Math.max(a,d)+.05)/(Math.min(a,d)+.05);const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6&&Number(cs.fontWeight)>=700);
   if(ratio<(big?3:4.5)&&!/^[•*·]$/.test(e.textContent.trim()))out.lowContrast.push(`${name(e)} "${e.textContent.trim().slice(0,22)}" ${ratio.toFixed(2)} ${cs.color} on rgb(${bg.map(Math.round)})`)}}
 for(const e of document.querySelectorAll('svg rect, svg path, svg circle, svg line, svg polyline, svg polygon')){if(!vis(e))continue;const cs=getComputedStyle(e);for(const pr of ['fill','stroke']){const q=rgba(cs[pr]);if(q&&q[3]>.3&&teal(q))out.teal.push('svg-'+pr+' '+name(e.ownerSVGElement||e)+' '+cs[pr])}}
 for(const k of ['lowContrast','teal','islands','buttons'])out[k]=[...new Set(out[k])].slice(0,25);return out};
const results={};
for(const w of widths)for(const m of modes){
 const scheme=m==='auto-dark'?'dark':'light';const ctx=await b.newContext({viewport:{width:w,height:w<800?844:900},isMobile:w<800,hasTouch:w<800,ignoreHTTPSErrors:true,colorScheme:scheme,deviceScaleFactor:1});
 const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e.message).slice(0,120)));await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
 try{execSync(`mysql tegh_gate -e "DELETE FROM login_attempts; DELETE FROM invitation_attempts"`,{stdio:'ignore'})}catch{}
 await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
 let key=`${PAGE}-${w}-${m}`;
 try{
 if(PAGE==='signin'){await p.waitForTimeout(800)}else{
  await p.fill('#sr-login-form input[name=email]',process.env.EMAIL||'owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.PW||process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1200);
  const tv=m.startsWith('auto')?'auto':m;
  await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator(`[data-tegh-preferences] input[name=theme][value=${tv}]`).check({force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(1000);
  if(OPEN){await p.evaluate(`(async()=>{${OPEN}})()`)}
  await p.waitForTimeout(SETTLE);
  if(process.env.THEN){await p.evaluate(`(async()=>{${process.env.THEN}})()`);await p.waitForTimeout(1200)}
 }
 await p.evaluate(()=>document.querySelectorAll('.srp-toast,.toast,[class*=toast]').forEach(t=>t.remove()));
 const r=await p.evaluate(audit);r.errs=errs;results[key]=r;
 await p.screenshot({path:`${OUT}/${key}.png`,fullPage:process.env.FULL==='1'});
 }catch(e){results[key]={error:String(e.message).slice(0,200)}}
 await ctx.close()}
await b.close();
fs.writeFileSync(`${OUT}/${PAGE}.json`,JSON.stringify(results,null,1));
for(const [k,v] of Object.entries(results)){const n=v.error?'ERROR '+v.error:`theme=${v.theme} low=${v.lowContrast.length} teal=${v.teal.length} islands=${v.islands.length} buttons=${v.buttons.length} overflow=${v.overflow} errs=${v.errs.length}`;console.log(k,n)}
