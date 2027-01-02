// Dump the CSS rules that set color/background on the first visible element whose text starts with WHO.
import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const mode=process.env.MODE||'dark',vw=Number(process.env.VW||1440),WHOS=process.env.WHO.split('||'),PROP=process.env.PROP||'color';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:vw,height:900},isMobile:vw<800,ignoreHTTPSErrors:true});
const p=await ctx.newPage();await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');
await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1200);
await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator(`[data-tegh-preferences] input[name=theme][value=${mode}]`).check({force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(1000);
if(process.env.OPEN)await p.evaluate(`(async()=>{${process.env.OPEN}})()`);await p.waitForTimeout(2500);
if(process.env.THEN){await p.evaluate(`(async()=>{${process.env.THEN}})()`);await p.waitForTimeout(1200)}
if(process.env.CHAIN){console.log(await p.evaluate(w=>{let el=[...document.querySelectorAll('body *')].find(x=>[...x.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().startsWith(w))&&x.getBoundingClientRect().width);const o=[];for(let i=0;el&&i<6;i++,el=el.parentElement){const c=getComputedStyle(el);o.push(el.tagName+'.'+el.className+' | bl:'+c.borderLeftWidth+' '+c.borderLeftColor+' | sh:'+c.boxShadow.slice(0,60)+' | bgimg:'+c.backgroundImage.slice(0,60))}return o.join('\n')},process.env.CHAIN))}
for(const who of WHOS)console.log(await p.evaluate(([w,prop])=>{const el=w.startsWith('sel:')?document.querySelector(w.slice(4)):[...document.querySelectorAll('body *')].find(x=>[...x.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().startsWith(w))&&x.getBoundingClientRect().width);if(!el)return '## '+w+' not found';const out=[];
 const walk=(rules,ctx)=>{for(const r of rules){if(r.cssRules&&!(r instanceof CSSStyleRule)){if(r.media&&!matchMedia(r.media.mediaText).matches)continue;walk(r.cssRules,ctx+(r.media?'@m':'@'+(r.name||'')));continue}
  if(r instanceof CSSStyleRule){let m=false;try{m=el.matches(r.selectorText)}catch{}if(m){const st=r.style;const props=prop.split(',');const vals=props.map(pp=>st.getPropertyValue(pp)?pp+':'+st.getPropertyValue(pp).slice(0,60)+(st.getPropertyPriority(pp)?'!':''):'').filter(Boolean);if(vals.length)out.push(ctx+' | '+r.selectorText.slice(0,150)+' => '+vals.join('; '))}}}};
 for(const sh of document.styleSheets){try{walk(sh.cssRules,(sh.href||'inline').split('/').pop().split('?')[0].replace('tegh-','').slice(0,18))}catch{}}const cs=getComputedStyle(el);return '## '+w+' <'+el.tagName+' class="'+el.className+'"> color '+cs.color+' bg '+cs.backgroundColor+'\n'+out.slice(-8).join('\n')},[who,PROP]));
await b.close();
