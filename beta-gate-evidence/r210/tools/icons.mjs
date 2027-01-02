import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';import fs from 'fs';
const [svgPath,out]=process.argv.slice(2);const svg=fs.readFileSync(svgPath,'utf8');
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const p=await b.newPage();
for(const n of [16,32,48,64,180,192,256,512]){await p.setViewportSize({width:n,height:n});await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ','<svg width="'+n+'" height="'+n+'" ')}</body></html>`);await p.screenshot({path:`${out}/i${n}.png`,omitBackground:true,clip:{x:0,y:0,width:n,height:n}})}
await b.close();
