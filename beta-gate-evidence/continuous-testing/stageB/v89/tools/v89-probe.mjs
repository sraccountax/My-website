// V-89 proof: time /api/workspace for a company and, if given, invoices/lines for its first invoices.
import {S} from '../lib.mjs';
const [cid, lines = '0'] = process.argv.slice(2);
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); o.cid = cid;
let t = Date.now(); const r = await o.call('workspace'); const ms = Date.now() - t;
const body = typeof r.b === 'object' ? r.b : {}; const size = JSON.stringify(r.b ?? '').length;
const out = {status: r.s, ms, bytes: size, invoices: (body.invoices || []).length, linesInWorkspace: (body.invoices || []).some(i => Array.isArray(i.lines)), error: r.s !== 200 ? String(body.error || r.b).slice(0, 160) : ''};
if (+lines && out.invoices) { const ids = body.invoices.slice(0, +lines).map(i => i.id); t = Date.now(); const l = await o.call('invoices/lines?ids=' + ids.join(',')); out.linesCall = {status: l.s, ms: Date.now() - t, invoices: Object.keys(l.b?.lines || {}).length, lines: Object.values(l.b?.lines || {}).reduce((a, x) => a + x.length, 0)}; }
console.log(JSON.stringify(out));
