// P0 baseline set-up (synthetic, test server): switch the India edition on for the platform owner (as 62-in1 does),
// then create the round-21 matrix companies. Prints IN=, INE=, UK= and the India-edition company's edition.
import {S,sql} from './lib.mjs';import {execFileSync} from 'child_process';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const release=async()=>(await o.call('site-admin',{company:false})).b.groups.release;
const cur=await release();
if((cur?.value?.indiaEdition||'off')!=='owner'){const r=await o.call('site-admin/save',{method:'POST',company:false,json:{groups:{release:{value:{...cur.value,indiaEdition:'owner'},revision:cur.revision}},reason:'P0 baseline: India edition for the platform owner'}});console.error('india edition set',r.s);}
console.log(execFileSync('node',['round21-setup.mjs'],{encoding:'utf8',env:process.env}).trim());
