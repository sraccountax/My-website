// Set the India pack release mode (off|owner|everyone) on the TEST server; prints the previous mode.
import {S} from '../lib.mjs';
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const cur = (await o.call('site-admin', {company: false})).b.groups.release; const prev = cur.value.indiaEdition || 'off';
if (process.argv[2] && process.argv[2] !== prev) { const r = await o.call('site-admin/save', {method: 'POST', company: false, json: {groups: {release: {value: {...cur.value, indiaEdition: process.argv[2]}, revision: cur.revision}}, reason: 'Limits tier India ' + process.argv[2]}}); if (r.s >= 300) { console.error('set failed', r.s, JSON.stringify(r.b).slice(0, 200)); process.exit(1); } }
console.log(prev);
