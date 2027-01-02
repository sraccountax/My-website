import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';
const out=process.argv[2], pages=(process.argv[3]||'/').split(',');
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const issues=[];
for(const pg of pages)for(const [w,h] of [[1440,900],[390,844]])for(const scheme of ['light','dark']){
 const ctx=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme,ignoreHTTPSErrors:true,deviceScaleFactor:1});const p=await ctx.newPage();
 await p.route(/clarity\.ms|challenges\.cloudflare|googleapis|gstatic|bing\.com/,r=>r.abort());
 await p.goto('https://gate.test'+pg,{waitUntil:'networkidle'});
 await p.evaluate(async()=>{for(const i of document.querySelectorAll('img[loading=lazy]'))i.loading='eager';await new Promise(r=>setTimeout(r,800))});
 const r=await p.evaluate(()=>{const bad=[];const sw=document.documentElement.scrollWidth>innerWidth+1;
  const rgb=s=>{const m=s.match(/[\d.]+/g);return m?m.slice(0,4).map(Number):null};
  const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};
  const bgOf=e=>{for(;e;e=e.parentElement){const c=rgb(getComputedStyle(e).backgroundColor);if(c&&(c[3]===undefined||c[3]>.5))return c}return [255,255,255]};
  for(const e of document.querySelectorAll('body *')){if(!e.childNodes.length||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||e.offsetParent===null&&cs.position!=='fixed')continue;
   const fg=rgb(cs.color),bg=bgOf(e);const L1=lum(fg),L2=lum(bg);const cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.6&&+cs.fontWeight>=700);
   if(cr<(big?3:4.5))bad.push(e.tagName+'.'+e.className+' "'+e.textContent.trim().slice(0,30)+'" '+cr.toFixed(2));
   const hue=(c=>{const [r,g,b]=c.map(v=>v/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;if(d<.12)return -1;let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return (h*60+360)%360})(fg);
   if(hue>=85&&hue<=260)bad.push('HUE '+e.tagName+' '+hue.toFixed(0)+' "'+e.textContent.trim().slice(0,20)+'"')}
  return {sw,bad:[...new Set(bad)].slice(0,12),theme:document.documentElement.dataset.theme}});
 const name=`${pg.replace(/\W+/g,'_')}-${w}-${scheme}`;issues.push(name+' overflow='+r.sw+' theme='+r.theme+' '+JSON.stringify(r.bad));
 await p.screenshot({path:`${out}/${name}.png`,fullPage:w<500?false:false});await ctx.close()}
console.log(issues.join('\n'));await b.close();
