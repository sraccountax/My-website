import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const B='https://gate.test:8445', cid=process.argv[2];
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-proxy-server','--host-resolver-rules=MAP gate.test 127.0.0.1']});
const p=await (await b.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true})).newPage();
const errors=[];p.on('pageerror',e=>errors.push(e.message));
const posts=[];p.on('request',r=>{if(r.method()==='POST'&&/quick-calculate/.test(r.url()))posts.push(r.postData())});
await p.goto(B+'/app.html');await p.fill('#sr-login-form input[name=email]','owner@gate.test');await p.fill('#sr-login-form input[name=password]',process.env.GATE_OWNER_PW);await p.click('#sr-login-form button[type=submit]');
await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});
await p.evaluate(id=>{localStorage.setItem('sr-accountax-company',id);localStorage.setItem('sr-accountax-companies',JSON.stringify([id]))},cid);
await p.goto(B+'/app.html');await p.waitForFunction(()=>window.TeghPortal&&document.querySelector('.sidebar,.topbar'),null,{timeout:60000});await p.waitForTimeout(1500);
await p.evaluate(()=>TeghPortal.invokeMenuAction('Payroll','Quick Calculation'));
await p.waitForSelector('[data-quick-payroll] [name=gross]');
for(const [gross,other] of [['1e3','0'],['1000','0x10'],['1000.01','1.005'],['1000','0.5']]){
  const n0=posts.length,e0=errors.length;
  await p.fill('[data-quick-payroll] [name=gross]',gross);await p.fill('[data-quick-payroll] [name=other]',other);
  const valid=await p.evaluate(()=>{const f=document.querySelector('[data-quick-payroll]');return [...f.querySelectorAll('input')].filter(i=>!i.checkValidity()).map(i=>i.name+':'+i.validationMessage)});
  await p.click('[data-quick-payroll] button[type=submit]');await p.waitForTimeout(2500);
  const msg=await p.evaluate(()=>[...document.querySelectorAll("[data-quick-payroll] input")].filter(i=>!i.checkValidity()).map(i=>i.name+":"+i.validationMessage));const toast=await p.evaluate(()=>[...document.querySelectorAll('.srp-toast,[role=alert],.toast')].map(t=>t.innerText.replace(/\s+/g,' ')).slice(-2));
  console.log(JSON.stringify({gross,other,invalidFields:valid,afterSubmitInvalid:msg,posted:posts.slice(n0).map(x=>JSON.parse(x).employees),pageErrors:errors.slice(e0),toast}));
  await p.waitForSelector('[data-quick-payroll] [name=gross]');
}
await b.close();
