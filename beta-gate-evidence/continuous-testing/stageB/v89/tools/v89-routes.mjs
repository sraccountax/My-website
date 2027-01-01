// V-89/V-94 proof: time the read routes the home screen and the main lists call, for one company.
import {S} from '../lib.mjs';
const [cid, ...routes] = process.argv.slice(2);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = cid; const out = {};
for (const r of routes) { const t = Date.now(); const x = await o.call(r); out[r] = {s: x.s, ms: Date.now() - t, bytes: JSON.stringify(x.b ?? '').length, err: x.s >= 400 ? String(x.b?.error || x.b?.message || x.b).slice(0, 120) : undefined}; }
console.log(JSON.stringify(out));
