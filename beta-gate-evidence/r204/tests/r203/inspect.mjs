import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const [vw,vh,mode,sels]=[Number(process.env.VW||390),Number(process.env.VH||844),process.env.MODE||'dark',JSON.parse(process.env.SELS)];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const ctx=await b.newContext({viewport:{width:vw,height:vh},isMobile:vw<800,hasTouch:vw<800,ignoreHTTPSErrors:true});
await ctx.addInitScript(m=>{try{localStorage.setItem('tegh-shell-paint-preference-v1',JSON.stringify({theme:m}))}catch{}},mode);
const p=await ctx.newPage();await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
await p.goto('https://gate.test/app.html');await p.waitForSelector('#sr-login-form');await p.waitForTimeout(800);
const cdp=await ctx.newCDPSession(p);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
const dump=async(sel)=>{const doc=await cdp.send('DOM.getDocument',{depth:-1});const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel});if(!nodeId)return console.log(sel,'not found');
  const m=await cdp.send('CSS.getMatchedStylesForNode',{nodeId});const cs=await p.evaluate(s=>{const c=getComputedStyle(document.querySelector(s));return {color:c.color,bg:c.backgroundColor,img:c.backgroundImage.slice(0,80)}},sel);
  console.log('##',sel,JSON.stringify(cs));for(const r of [...m.matchedCSSRules].reverse().slice(0,40)){const ps=r.rule.style.cssProperties.filter(x=>/^(color|background|background-color|background-image)$/.test(x.name)&&x.value);if(ps.length)console.log('  ',r.rule.selectorList.text.slice(0,140),'=>',ps.map(x=>x.name+':'+x.value).join('; ').slice(0,150))}};
for(const s of sels.signin||[])await dump(s);
if(sels.app){await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(2000);for(const s of sels.app)await dump(s)}
await b.close();
