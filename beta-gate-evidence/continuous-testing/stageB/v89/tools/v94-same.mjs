// V-89/V-94 equivalence: save normalized outputs of read routes per company, to compare old and new server files.
// Drops only volatile fields (generatedAt, timings) and, for the workspace, invoice.lines (V-89 moves them to invoices/lines).
import fs from 'fs'; import crypto from 'crypto'; import {S} from '../lib.mjs';
const [out, ...cids] = process.argv.slice(2);
const routes = ['workspace', 'financial-analysis/dashboard', 'portal/financial-report?kind=balance-sheet&start=2026-10-01&end=2026-10-01',
  'portal/financial-report?kind=balance-sheet&start=2025-12-31&end=2025-12-31', 'portal/financial-report?kind=profit-loss&start=2026-01-01&end=2026-10-01', 'portal/financial-report?kind=trial-balance&start=2026-01-01&end=2026-10-01'];
const norm = (v, k) => { if (Array.isArray(v)) return v.map(x => norm(x)); if (v && typeof v === 'object') { const o = {}; for (const key of Object.keys(v).sort()) { if (/^(generatedAt|serverTime|elapsedMs|requestId)$/.test(key)) continue; if (key === 'lines' && k === 'inv') continue; o[key] = norm(v[key], key === 'invoices' ? 'invs' : (k === 'invs' ? 'inv' : undefined)); } return o; } return v; };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW); const res = {};
for (const cid of cids) { o.cid = cid; for (const r of routes) { const x = await o.call(r); let b = x.b; if (r === 'workspace' && b?.invoices) b = {...b, invoices: b.invoices.map(i => { const {lines, ...rest} = i; return rest; })}; const n = JSON.stringify(norm(b)); res[cid.slice(-6) + ' ' + r] = {s: x.s, sha: crypto.createHash('sha256').update(n).digest('hex').slice(0, 16), bytes: n.length}; fs.writeFileSync(`${out}.${cid.slice(-6)}.${r.replace(/[^a-z]+/gi, '_')}.json`, n); } }
fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
