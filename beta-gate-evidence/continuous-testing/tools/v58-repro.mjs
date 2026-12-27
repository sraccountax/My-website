// V-58 reproduction (gate2 only, synthetic data): concurrent first requests after the note-lines table is created.
// Each cycle drops accounting_note_lines (as on a fresh install) and sends 8 credit notes at once.
import {S, sql} from './lib.mjs';
if (process.env.GATE_DB !== 'tegh_gate2') throw new Error('gate2 only');
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const cid = sql("SELECT id FROM companies WHERE name='Limits L1' ORDER BY created_at DESC LIMIT 1"); o.cid = cid;
const inv = sql(`SELECT id,issue_date,foreign_subtotal_cents,foreign_tax_cents FROM invoices WHERE company_id='${cid}' AND status IN ('sent','paid') AND foreign_subtotal_cents>1000 ORDER BY id LIMIT 200`).split('\n').map(l => l.split('\t'));
let used = 0, tot = {ok: 0, fail: 0, codes: {}};
for (let c = 0; c < Number(process.env.CYCLES || 5); c++) {
  sql(`DELETE FROM accounting_notes WHERE company_id='${cid}'`); sql('DROP TABLE IF EXISTS accounting_note_lines');
  const batch = inv.slice(used, used + 8); used += 8;
  const rs = await Promise.all(batch.map(([id, d, sub, tx], k) => o.call('accounting-notes', {method: 'POST', json: {kind: 'customer_credit', sourceId: id, date: d, subtotalCents: 500, taxCents: Math.round(500 * Number(tx) / Math.max(1, Number(sub))), // R228: the invoice's own tax share, so every note is valid and only a server error can fail it
     memo: 'V-58 repro', operationKey: `v58-${Date.now()}-${c}-${k}`.padEnd(24, 'x'), lines: [{description: 'Goodwill', quantityMilli: 1000, foreignUnitPriceCents: 500}]}})));
  const codes = rs.map(r => r.s); for (const s of codes) { tot.codes[s] = (tot.codes[s] || 0) + 1; if (s === 200 || s === 201) tot.ok++; else tot.fail++; }
  console.log('cycle', c, codes.join(','), [...new Set(rs.filter(r => r.s === 422).map(r => r.b?.code))].join('|'), rs.filter(r => r.s >= 500).map(r => r.b?.requestId).join(' '));
}
console.log(JSON.stringify(tot));
