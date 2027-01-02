import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445',cid=process.argv[2],N=+(process.argv[3]||8);
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
const ready=()=>p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await ready();
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);await p.goto(B+'/app.html');await ready();await p.waitForTimeout(1500);
const openProfile=async()=>{const open=await p.evaluate(()=>{const b=document.querySelector('[data-profile-preferences] [data-theme-choice]');return !!b&&b.getClientRects().length>0});if(!open){await p.click('.topbar details.r17-profile-menu > summary');await p.waitForTimeout(500)}};
const pick=async v=>{await openProfile();await p.click(`[data-profile-preferences] [data-theme-choice="${v}"]`);await p.waitForTimeout(400)};
const out=[];
for(let i=0;i<N;i++){await pick('dark');await p.emulateMedia({colorScheme:'dark'});
  await openProfile();
  const t=await p.evaluate(async()=>{const b=document.querySelector('[data-profile-preferences] [data-theme-choice="auto"]');b.click();const t0=performance.now(),log=[];let last='';while(performance.now()-t0<1500){const pr=[...document.querySelectorAll('[data-theme-choice]')].filter(x=>x.getAttribute('aria-pressed')==='true').map(x=>x.dataset.themeChoice).join('+')||'none';const k=document.documentElement.dataset.teghThemeChoice+'/'+document.documentElement.dataset.teghTheme+'/'+pr;if(k!==last){log.push(Math.round(performance.now()-t0)+'ms '+k);last=k}await new Promise(r=>setTimeout(r,10))}return log});
  out.push(t.join(' | '));await p.emulateMedia({colorScheme:'light'});await pick('light');}
console.log([...new Set(out)].join('\n'));await b.close();
