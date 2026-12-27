// Limits tier: foreign-currency exports from an India company (INR books): 3 USD buyers, 25 export invoices with
// zero-rated lines, paid at a different rate (exchange gain), some in two parts. Adds the figures to the expected file.
// Usage: node india-fx.mjs <companyId>
import {S, sql, need} from '../lib.mjs'; import fs from 'fs';
const CID = process.argv[2]; const F = `/srv/gate/t/limits/expected-in-${CID}.json`; const e = JSON.parse(fs.readFileSync(F));
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW, {edition: 'IN'}); o.cid = CID;
const add = (c, v) => { if (v) e.gl[c] = (e.gl[c] || 0) + v; };
const jl = id => Object.fromEntries(sql(`SELECT a.code,SUM(jl.debit_cents-jl.credit_cents) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${CID}' AND (je.source_id='${id}' OR je.id='${id}') AND je.status='posted' GROUP BY a.code HAVING SUM(jl.debit_cents-jl.credit_cents)<>0`).split('\n').filter(Boolean).map(l => { const [c, v] = l.split('\t'); return [c, +v]; }));
const R1 = 83250000, R2 = 84000000; const problems = [];
const cur = await o.call('currencies', {method: 'POST', json: {currency: 'USD', rateToBaseMicros: R1, rateDate: '2026-04-01'}}); if (cur.s >= 300) problems.push('add USD ' + cur.s + ' ' + cur.b?.error);
const bk = await o.call('bank-accounts', {method: 'POST', json: {name: 'USD EEFC account', currency: 'USD', accountType: 'bank', type: 'bank', ledgerCode: '1015', ledgerName: 'USD EEFC account'}}); if (bk.s >= 300) problems.push('USD bank ' + bk.s + ' ' + bk.b?.error);
const usdGl = sql(`SELECT id FROM accounts WHERE company_id='${CID}' AND code='1015'`);
const TM = (await o.call('invoice-templates')).b.templates?.[0]?.id; const fx = {exchangeRateTyped: true, exchangeRateConfirmed: true};
const buyers = []; for (const [n, st] of [['Acme Corp (USA)', 'NY'], ['Maple Imports Ltd (Canada)', 'ON'], ['Gulf Trading LLC (UAE)', '']]) { const r = await o.call('customers', {method: 'POST', json: {name: n + ' ' + CID.slice(-4), email: '', phone: '', billingAddress: '1 Export Way', country: n.includes('USA') ? 'United States' : n.includes('Canada') ? 'Canada' : 'United Arab Emirates', province: st, currency: 'USD'}}); if (r.s >= 300) problems.push('buyer ' + r.s + ' ' + r.b?.error); else buyers.push(r.b.customer.id); }
let invs = 0, pays = 0, learnt = null;
for (let k = 0; k < 25 && buyers.length; k++) {
  const q = 1 + k % 7, p = (20 + k * 37 % 900) * 100, net = q * p; const d = `2026-${String(4 + k % 6).padStart(2, '0')}-${String(3 + k % 20).padStart(2, '0')}`;
  const r = await o.call('invoices', {method: 'POST', json: {customerId: buyers[k % buyers.length], issueDate: d, dueDate: '2026-09-30', currency: 'USD', templateId: TM, issue: true, exchangeRateMicros: R1, ...fx, lines: [{description: 'Software export (LUT, zero-rated)', quantity: q, unitPriceCents: p, taxable: false}]}});
  if (r.s >= 300) { problems.push(`inv ${r.s} ${r.b?.error}`); continue; } invs++;
  const id = (r.b.invoice || r.b).id, home = net * R1 / 1e6; const g = jl(id);
  const ar = Object.keys(g).find(c => g[c] === home), rev = Object.keys(g).find(c => g[c] === -home);
  if (!ar || !rev || Object.keys(g).length !== 2) problems.push('export posting ' + JSON.stringify(g) + ' want ±' + home);
  add(ar, home); add(rev, -home);
  if (k % 4 === 3) continue; // left open
  const parts = k % 5 === 0 ? [Math.floor(net / 2 / 100) * 100, net - Math.floor(net / 2 / 100) * 100] : [net];
  for (const [i, amt] of parts.entries()) {
    const pr = await o.call('payments', {method: 'POST', json: {type: 'customer', documentId: id, paymentDate: '2026-09-' + String(20 + i).padStart(2, '0'), reference: 'SWIFT ' + k + '-' + i, foreignAmountCents: amt, exchangeRateMicros: R2, ...fx, paymentAccountId: usdGl, operationKey: (`infx-${CID.slice(-8)}-${k}-${i}`).padEnd(24, 'x')}});
    if (pr.s >= 300) { problems.push(`pay ${pr.s} ${pr.b?.error}`); continue; } pays++;
    const got = amt * R2 / 1e6, carry = amt * R1 / 1e6; const pj = sql(`SELECT journal_entry_id FROM party_payments WHERE company_id='${CID}' AND document_id='${id}' ORDER BY created_at DESC LIMIT 1`); const g2 = jl(pj);
    const gain = Object.keys(g2).find(c => g2[c] === -(got - carry)); if (!gain || g2['1015'] !== got || g2[ar] !== -carry) problems.push('fx payment ' + JSON.stringify(g2) + ` want 1015 ${got} ${ar} ${-carry} gain ${-(got - carry)}`);
    add('1015', got); add(ar, -carry); add(gain || '6850', -(got - carry)); learnt = gain;
  }
}
e.counts.usdExports = invs; e.counts.usdReceipts = pays; e.fxGainAccount = learnt; e.problems = {...(e.problems || {}), usd: problems.slice(0, 8)};
fs.writeFileSync(F, JSON.stringify(e, null, 1)); console.log(JSON.stringify({invs, pays, gainAccount: learnt, problems}));
