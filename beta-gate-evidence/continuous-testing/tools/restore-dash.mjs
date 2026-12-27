// Put the new-dashboard release switch back to its pre-R210 value (off) after an interrupted R210 run left it on.
import {S} from './lib.mjs';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);
const cur=(await o.call('site-admin',{company:false})).b.groups.release;
const r=await o.call('site-admin/save',{method:'POST',company:false,json:{groups:{release:{value:{...cur.value,newDashboard:'off'},revision:cur.revision}},reason:'Round 20: undo interrupted R210 run'}});
console.log(r.s,(await o.call('site-admin',{company:false})).b.groups.release.value.newDashboard);
