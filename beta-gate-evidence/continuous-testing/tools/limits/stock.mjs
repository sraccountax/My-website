// Limits tier, part 4: a stock business at volume. 60 stocked products, FIFO, 40 purchase orders with up to 25 lines
// received in parts and billed at changed prices, 40 sales orders delivered in parts and invoiced, direct invoice
// sales, counts with shortages and surpluses, transfers between locations, write-downs, and later-dated voids.
// Checks the app's own order, inventory and document reconciliations, the Inventory account against the
// stock records, and that debits = credits. Usage: node stock.mjs <tag>  -> JSON {checks, fail, all}
import {S, sql, need} from '../lib.mjs'; import fs from 'fs';
const TAG = process.argv[2] || Date.now().toString(36);
let seed = [...TAG].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 5); const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = a => a[Math.floor(rnd() * a.length)];
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const co = need('co', await o.call('companies', {method: 'POST', company: false, json: {name: 'Limits Stock ' + TAG, province: 'ON', businessType: 'corporation', taxRegistered: true, taxNumber: '123456789RT0001', currency: 'CAD', accountingBasis: 'accrual', moduleMode: 'both', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default'}}));
const C = co.company?.id || co.id; o.cid = C; console.error('Limits Stock', TAG, C);
const P = (r, j) => o.call(r, {method: 'POST', json: j}); const probes = []; const tally = (k, r) => { const key = k + ' ' + r.s; probes[key] = (probes[key] || 0) + 1; if (r.s >= 500) probes.push(`${k} ${r.s} ${JSON.stringify(r.b).slice(0, 200)}`); return r; };
const ON = sql(`SELECT id FROM tax_codes WHERE company_id='${C}' AND code='ON'`);
need('inv on', await P('inventory/settings', {enabled: true, method: 'fifo'}));
const tm = (await o.call('invoice-templates')).b.templates?.[0]?.id;
const prods = [];
for (let k = 0; k < 60; k++) { const r = need('p', await P('portal/products', {kind: 'product', code: `LS${k}-${TAG}`.slice(0, 30), name: `${pick(['Widget', 'Gadget', 'Sprocket', 'Café mug ☕', 'Bolt M8 "zinc"'])} ${k} ${TAG}`, description: '', unitPriceCents: ri(5, 900) * 100}), [200, 201]); const id = r.item?.id || r.id || r.product?.id; need('track', await P('inventory/items', {productServiceId: id, unit: pick(['each', 'box', 'kg'])})); prods.push(id); }
const vend = [], cust = [];
for (let k = 0; k < 8; k++) vend.push((r => r.vendor?.id || r.id)(need('v', await P('vendors', {name: `Stock Supplier ${k} ${TAG}`, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null}))));
for (let k = 0; k < 12; k++) cust.push(need('c', await P('customers', {name: `Stock Buyer ${k} ${TAG}`, email: '', phone: '', billingAddress: '1 Ave', country: 'Canada', province: 'ON'})).customer.id);
const day = k => `2026-${String(1 + Math.floor(k / 5)).padStart(2, '0')}-${String(1 + (k % 5) * 5).padStart(2, '0')}`;
// Purchase orders: big, received in two parts, billed (some at a changed price).
const pos = [];
for (let k = 0; k < 40; k++) {
  const n = k % 8 === 0 ? 25 : ri(1, 6), used = new Set(), lines = [];
  for (let j = 0; j < n; j++) { let p; do p = pick(prods); while (used.has(p)); used.add(p); lines.push({productServiceId: p, description: 'Stock line ' + j, quantity: ri(5, 200), unitPriceCents: ri(1, 400) * 25}); }
  const d = day(k); const r = tally('po', await P('orders', {kind: 'purchase', partyId: pick(vend), orderDate: d, currency: 'CAD', lines, confirm: true}));
  if (r.s !== 201) continue; const po = r.b.order; pos.push(po);
  const half = po.lines.map(l => ({orderLineId: l.id, quantity: Math.ceil(l.ordered / 2)}));
  tally('receive1', await P(`orders/${po.id}/receive`, {date: d, lines: half}));
  if (rnd() < 0.8) tally('receive2', await P(`orders/${po.id}/receive`, {date: d, lines: po.lines.map(l => ({orderLineId: l.id, quantity: l.ordered - Math.ceil(l.ordered / 2)}))}));
  if (rnd() < 0.7) tally('bill', await P(`orders/${po.id}/bill`, {number: `LSB-${TAG}-${k}`, billDate: d, issue: true, lines: po.lines.map(l => ({orderLineId: l.id, quantity: Math.ceil(l.ordered / 2), ...(rnd() < 0.3 ? {unitPriceCents: ri(1, 400) * 25} : {}), taxCodeId: ON}))}));
}
// Sales orders: delivered in parts, invoiced; some direct invoice sales; some voided later.
let ws = need('ws', await o.call('inventory')); const onHand = Object.fromEntries((ws.items || []).map(i => [i.productServiceId || i.productId, i.quantity]));
for (let k = 0; k < 40; k++) {
  const d = day(k + 3 > 44 ? 44 : k + 3); const stocked = prods.filter(p => (onHand[p] || 0) > 4); if (!stocked.length) break;
  const lines = []; const used = new Set(); for (let j = 0; j < ri(1, 5); j++) { const p = pick(stocked); if (used.has(p)) continue; used.add(p); lines.push({productServiceId: p, description: 'Sale line', quantity: ri(1, Math.max(1, Math.floor(onHand[p] / 4))), unitPriceCents: ri(10, 900) * 100}); }
  const r = tally('so', await P('orders', {kind: 'sales', partyId: pick(cust), orderDate: d, lines, confirm: true})); if (r.s !== 201) continue; const so = r.b.order;
  tally('deliver', await P(`orders/${so.id}/deliver`, {date: d, lines: so.lines.map(l => ({orderLineId: l.id, quantity: Math.ceil(l.ordered / 2)}))}));
  const iv = tally('so invoice', await P(`orders/${so.id}/invoice`, {issueDate: d, dueDate: '2026-10-30', issue: true, lines: so.lines.map(l => ({orderLineId: l.id, quantity: l.ordered, taxable: true}))}));
  for (const l of lines) onHand[l.productServiceId] -= l.quantity;
  if (k % 9 === 4 && iv.s === 201) tally('void so invoice', await P('voids/apply', {entityType: 'invoice', entityId: iv.b.document?.id, reason: 'Customer returned everything (limits test)', confirmed: true, mode: 'reverse_on_date', voidDate: '2026-09-29'}));
}
for (let k = 0; k < 30; k++) { const p = pick(prods.filter(p => (onHand[p] || 0) > 3)); if (!p) break; const q = ri(1, 3); onHand[p] -= q; tally('direct sale', await P('invoices', {customerId: pick(cust), issueDate: '2026-09-15', dueDate: '2026-10-15', currency: 'CAD', templateId: tm, issue: true, lines: [{description: 'Counter sale', quantity: q, unitPriceCents: ri(10, 500) * 100, taxable: true, taxCodeId: ON, productServiceId: p}]})); }
// Counts, transfers, adjustments, write-downs.
ws = need('ws2', await o.call('inventory')); const main = ws.locations[0].id;
need('loc', await P('inventory/locations', {name: 'Back room ' + TAG})); ws = need('ws3', await o.call('inventory')); const back = ws.locations.find(l => l.name === 'Back room ' + TAG).id;
const items = ws.items.filter(i => i.quantity > 3);
tally('count', await P('inventory/counts', {locationId: main, date: '2026-09-25', lines: items.slice(0, 20).map((i, k) => ({itemId: i.id, counted: i.quantity + (k % 3 === 0 ? -2 : k % 3 === 1 ? 1 : 0)}))})).b?.countId && tally('post count', await P('inventory/counts/post', {countId: (await o.call('inventory/counts')).b?.counts?.[0]?.id}));
for (const i of items.slice(20, 30)) tally('transfer', await P('inventory/transfers', {itemId: i.id, fromLocationId: main, toLocationId: back, quantity: 1, date: '2026-09-26'}));
for (const i of items.slice(30, 36)) tally('adjust', await P('inventory/adjustments', {itemId: i.id, direction: pick(['in', 'out']), quantity: 1, reasonCode: pick(['damage', 'found', 'sample']), date: '2026-09-27', ...(rnd() < 0.5 ? {unitCostCents: 300} : {})}));
for (const i of items.slice(36, 40)) tally('writedown', await P('inventory/writedowns', {itemId: i.id, date: '2026-09-30', nrvPerUnitCents: 1, reason: 'Obsolete model; scrap value only (limits test)'}));
// Checks.
const res = []; const rec = (id, title, ok, ev) => res.push({id, title, ok: !!ok, ev: String(ev).slice(0, 700)});
const t5 = Object.entries(probes).filter(([k]) => / 5\d\d$/.test(k)); const fives = probes.filter(x => typeof x === 'string');
rec('S-01', 'No server error across about 300 stock, order, billing, sales, count, transfer, adjustment and write-down calls', !t5.length && !fives.length, JSON.stringify(Object.fromEntries(Object.entries(probes))) + ' ' + fives.join(' | '));
const tb = sql(`SELECT CONCAT(SUM(jl.debit_cents),'|',SUM(jl.credit_cents)) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${C}' AND je.status='posted'`).split('|');
rec('S-02', 'Debits equal credits', tb[0] === tb[1], tb.join(' / '));
for (const [id, route] of [['S-03', 'orders/check'], ['S-04', 'inventory/check'], ['S-05', 'documents/trade/check']]) { const r = await o.call(route); const t = JSON.stringify(r.b); rec(id, `The app's ${route} shows no difference`, r.s === 200 && !/"differenceCents":-?[1-9]|"status":"(mismatch|error|differs)"|"exceptions":\[\{/.test(t), r.s + ' ' + t.slice(0, 400)); }
const glInv = +sql(`SELECT IFNULL(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${C}' AND je.status='posted' AND a.code='1400'`);
const val = await o.call('professional-output/v5980/inventory-valuation&asOf=2026-09-30'); const vt = [null, val.b?.output?.totals?.valueCents ?? val.b?.totals?.valueCents];
rec('S-06', 'Inventory Valuation report total equals the Inventory account (1400)', val.s === 200 && vt[1] !== undefined && +vt[1] === glInv, `valuation ${val.s} ${vt?.[1]} GL 1400 ${glInv}`);
const wsEnd = need('ws end', await o.call('inventory')); const neg = (wsEnd.items || []).filter(i => Number(i.quantity) < 0);
rec('S-07', 'No stock quantity went below zero', !neg.length, `${(wsEnd.items || []).length} items; negative: ${neg.map(i => i.name + ' ' + i.quantity).join(', ') || 'none'}`);
fs.writeFileSync(`/srv/gate/t/limits/stock-${TAG}.json`, JSON.stringify({company: C, res}, null, 1));
console.log(JSON.stringify({company: C, checks: res.length, fail: res.filter(r => !r.ok), all: res}));
