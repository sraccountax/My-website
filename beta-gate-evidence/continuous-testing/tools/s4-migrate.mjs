// Stage 4: the Platform Owner runs the protected upgrade (startup/migrate) on the upgrade site; prints the result.
import {S} from './lib.mjs';
const s=new S();await s.login('owner@gate.test',process.env.GATE_OWNER_PW);
let r=await s.call('startup/migrate',{method:'POST',json:{backupConfirmed:true},company:false});
const steps=r.b?.steps||[];const rt=steps.filter(x=>String(x.id).startsWith('runtime.p6.'));
console.log('migrate',r.s,'schema',r.b?.schemaVersion,'steps',steps.length,'runtime',rt.length,JSON.stringify(rt.reduce((a,x)=>(a[x.state]=(a[x.state]||0)+1,a),{})),r.s>=300?JSON.stringify(r.b).slice(0,300):'');
r=await s.call('startup/status',{company:false});console.log('status',r.s,'degraded',r.b?.degraded,'warning',r.b?.warningCode,'runtimeSchemaPending',r.b?.runtimeSchemaPending);
