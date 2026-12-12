import {chromium} from '/opt/node22/lib/node_modules/playwright/index.mjs';import fs from 'fs';
const [svg,out]=process.argv.slice(2);const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});const p=await b.newPage({viewport:{width:180,height:180}});
await p.setContent(`<html><body style="margin:0;background:transparent">${fs.readFileSync(svg,'utf8').replace('<svg ','<svg width="180" height="180" ')}</body></html>`);await p.screenshot({path:out,omitBackground:true});await b.close();
