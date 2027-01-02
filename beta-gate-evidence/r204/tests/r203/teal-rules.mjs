import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const browser=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const isTeal=c=>{const m=String(c).match(/\d+(\.\d+)?/g);if(!m||m.length<3)return false;const [r,g,b]=m.map(Number);const mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx-mn<30)return false;let h;if(mx===g)h=60*((b-r)/(mx-mn))+120;else if(mx===b)h=60*((r-g)/(mx-mn))+240;else h=(60*((g-b)/(mx-mn))+360)%360;return h>=140&&h<=200};
const agg={};
for(const [vw,vh,mode] of (process.env.COMBOS?JSON.parse(process.env.COMBOS):[[1440,900,'dark'],[390,844,'light']])){
  const ctx=await browser.newContext({viewport:{width:vw,height:vh},isMobile:vw<800,hasTouch:vw<800,ignoreHTTPSErrors:true});const p=await ctx.newPage();
  await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
  await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
  await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1200);
  await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator(`[data-tegh-preferences] input[name=theme][value=${mode}]`).check({force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(1500);
  const cdp=await ctx.newCDPSession(p);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const sheets={};cdp.on('CSS.styleSheetAdded',e=>{sheets[e.header.styleSheetId]=e.header.sourceURL});
  await p.evaluate(()=>document.body.offsetHeight);
  for(const [name,fn] of [['dashboard','TeghPortal.openDashboard?.()'],['import',"TeghPortal.openDataImport('customers')"],['invoices',"TeghPortal.invokeMenuAction('','receivables:customer-invoice-note-register')"]]){
    await p.evaluate(fn);await p.waitForTimeout(2200);
    if(vw<800&&name==='dashboard'){} 
    const marks=await p.evaluate((src)=>{const isTeal=eval(src);let n=0;const seen=new Set();for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(r.width<2||r.height<2)continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none')continue;
      const props=[];if(isTeal(cs.color)&&[...e.childNodes].some(x=>x.nodeType===3&&x.textContent.trim()))props.push('color');if(isTeal(cs.backgroundColor))props.push('background-color');if(/gradient/.test(cs.backgroundImage)&&(cs.backgroundImage.match(/rgba?\([^)]*\)/g)||[]).some(isTeal))props.push('background-image');if(parseFloat(cs.borderTopWidth)>0&&isTeal(cs.borderTopColor))props.push('border-color');if(cs.fill&&isTeal(cs.fill)&&e.closest('svg'))props.push('fill');
      if(!props.length)continue;const sig=(e.tagName+'.'+String(e.className?.baseVal??e.className).trim().split(/\s+/).slice(0,3).join('.'))+'|'+props.join(',');if(seen.has(sig))continue;seen.add(sig);e.setAttribute('data-teal-probe',String(n++));if(n>=30)break}return n},isTeal.toString());
    const doc=await cdp.send('DOM.getDocument',{depth:-1});
    for(let i=0;i<marks;i++){const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:`[data-teal-probe="${i}"]`});if(!nodeId)continue;
      const m=await cdp.send('CSS.getMatchedStylesForNode',{nodeId});const el=await p.evaluate(i=>{const e=document.querySelector(`[data-teal-probe="${i}"]`);return e.tagName+'.'+String(e.className?.baseVal??e.className).trim().split(/\s+/).slice(0,3).join('.')},i);
      // Rules that set a colour-type property, last (winning) first. Includes inherited for color.
      const rules=[...(m.matchedCSSRules||[])].reverse();
      const hit=rules.find(r=>r.rule.origin!=='user-agent'&&r.rule.style.cssProperties.some(pp=>/^(color|background|background-color|background-image|border(-top)?-color|border|fill)$/.test(pp.name)&&pp.value&&/(#|rgb|var\(|gradient)/.test(pp.value)&&!/transparent|inherit|currentcolor/i.test(pp.value)));
      const key=hit?`${(sheets[hit.rule.style.styleSheetId]||'inline').replace(/^.*\/assets\//,'').replace(/\?.*$/,'')} :: ${hit.rule.selectorList.text.slice(0,180)} :: ${hit.rule.style.cssProperties.filter(pp=>/color|background|fill|border/.test(pp.name)&&pp.value).map(pp=>pp.name+':'+pp.value).join('; ').slice(0,200)}`:`(inherited/none) ${el}`;
      agg[key]=agg[key]||{n:0,where:new Set(),els:new Set()};agg[key].n++;agg[key].where.add(`${vw}/${mode}/${name}`);agg[key].els.add(el);}
    {const o2=Object.entries(agg).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`${v.n}\t${k}\n\t\twhere=${[...v.where].slice(0,4).join(' ')}  els=${[...v.els].slice(0,3).join(' ')}`);fs.writeFileSync('/srv/gate/ev/teal-rules.txt',o2.join('\n'));console.log('page done',vw,mode,name);}
    await p.evaluate(()=>document.querySelectorAll('[data-teal-probe]').forEach(e=>e.removeAttribute('data-teal-probe')));
  }
  await p.evaluate(()=>TeghPortal.openTeghPreferences());await p.waitForSelector('[data-tegh-preferences]');await p.locator('[data-tegh-preferences] input[name=theme][value=light]').check({force:true});await p.locator('[data-tegh-preferences] button[type=submit]').first().click();await p.waitForTimeout(800);
  await ctx.close();
}
const out=Object.entries(agg).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`${v.n}\t${k}\n\t\twhere=${[...v.where].slice(0,4).join(' ')}  els=${[...v.els].slice(0,3).join(' ')}`);
fs.writeFileSync('/srv/gate/ev/teal-rules.txt',out.join('\n'));console.log(out.length,'rules');
await browser.close();
