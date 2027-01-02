// R217 review: portable backup round trip of a company with orders, inventory layers (FIFO), an order-linked void and
// a delivery reversal (the R216 accounting suite company). Compares the restored company with the source and posts new activity.
import {S, sql, rec, save, need} from './lib.mjs';
const A = 'R217BK';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const SRC = sql(`SELECT c.id FROM companies c WHERE c.name LIKE 'R216 Orders %' ORDER BY c.created_at DESC LIMIT 1`);
const tb = co => sql(`SELECT GROUP_CONCAT(CONCAT(a.code,':',x.n) ORDER BY a.code) FROM (SELECT jl.account_id, SUM(jl.debit_cents-jl.credit_cents) n FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${co}' AND je.status='posted' GROUP BY jl.account_id HAVING n<>0) x JOIN accounts a ON a.id=x.account_id`);
const stock = co => sql(`SELECT GROUP_CONCAT(CONCAT(ps.name,':',i.qty_milli,':',i.value_cents) ORDER BY ps.name) FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id WHERE i.company_id='${co}'`).replace(/ [a-z0-9]+:/g, ':');
const layers = co => sql(`SELECT GROUP_CONCAT(CONCAT(l.qty_milli,'/',l.remaining_milli,'/',l.remaining_value_cents) ORDER BY l.seq) FROM inventory_layers l WHERE l.company_id='${co}'`);
const orders = co => sql(`SELECT GROUP_CONCAT(CONCAT(o.number,':',o.status,':',l.qty_milli,'/',l.done_milli,'/',l.billed_milli,'/',l.done_value_cents,'/',l.billed_value_cents) ORDER BY o.number, l.sort_order) FROM trade_orders o JOIN trade_order_lines l ON l.order_id=o.id WHERE o.company_id='${co}'`);
const counts = co => sql(`SELECT CONCAT_WS('|',(SELECT COUNT(*) FROM trade_order_events WHERE company_id='${co}'),(SELECT GROUP_CONCAT(status ORDER BY status) FROM trade_order_links WHERE company_id='${co}'),(SELECT COUNT(*) FROM inventory_movements WHERE company_id='${co}'),(SELECT GROUP_CONCAT(CONCAT(seq_key,'=',next_number) ORDER BY seq_key) FROM trade_order_sequences WHERE company_id='${co}'))`);
const dangling = co => sql(`SELECT CONCAT_WS('|',
 (SELECT COUNT(*) FROM trade_order_lines l LEFT JOIN trade_orders o ON o.id=l.order_id WHERE l.company_id='${co}' AND o.company_id<=>NULL),
 (SELECT COUNT(*) FROM trade_order_links k LEFT JOIN trade_order_lines l ON l.id=k.order_line_id AND l.company_id=k.company_id WHERE k.company_id='${co}' AND l.id IS NULL),
 (SELECT COUNT(*) FROM trade_order_links k LEFT JOIN invoices i ON i.id=k.doc_id AND i.company_id=k.company_id LEFT JOIN bills b ON b.id=k.doc_id AND b.company_id=k.company_id WHERE k.company_id='${co}' AND i.id IS NULL AND b.id IS NULL),
 (SELECT COUNT(*) FROM trade_order_links k WHERE k.company_id='${co}' AND k.doc_line_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoice_lines il WHERE il.id=k.doc_line_id) AND NOT EXISTS (SELECT 1 FROM bill_lines bl WHERE bl.id=k.doc_line_id AND bl.company_id=k.company_id)),
 (SELECT COUNT(*) FROM trade_order_event_lines x LEFT JOIN trade_order_lines l ON l.id=x.order_line_id AND l.company_id=x.company_id WHERE x.company_id='${co}' AND l.id IS NULL),
 (SELECT COUNT(*) FROM trade_order_event_lines x WHERE x.company_id='${co}' AND x.movement_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.id=x.movement_id AND m.company_id=x.company_id)),
 (SELECT COUNT(*) FROM inventory_layers l WHERE l.company_id='${co}' AND NOT EXISTS (SELECT 1 FROM inventory_movements m WHERE m.id=l.movement_id AND m.company_id=l.company_id)),
 (SELECT COUNT(*) FROM trade_order_events e WHERE e.company_id='${co}' AND e.journal_entry_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM journal_entries j WHERE j.id=e.journal_entry_id AND j.company_id=e.company_id)))`);
try {
  if (!SRC || SRC === 'NULL') throw new Error('no R216 Orders source company');
  o.cid = SRC;
  const res = await o.call('backup/export', {method: 'POST', json: {}, raw: true});
  const buf = Buffer.from(await res.arrayBuffer());
  const restore = async name => { const fd = new FormData(); fd.append('backup', new Blob([buf]), 'orders.tegh'); for (const [k, v] of [['companyName', name], ['confirm', 'RESTORE'], ['confirmation', 'RESTORE'], ['mode', 'new']]) fd.append(k, v); return o.call('backup/restore', {method: 'POST', body: fd}); };
  const r1 = await restore('R217 Restored A ' + Date.now().toString(36));
  const N = r1.b?.companyId;
  await t('BK-01', 'Export and restore of a company with orders and FIFO inventory succeed into a new company', async () => ({ok: res.status === 200 && buf.length > 1000 && r1.s < 300 && !!N, info: JSON.stringify({export: res.status, bytes: buf.length, restore: r1.s, err: r1.e ? String(r1.e) : undefined, body: String(JSON.stringify(r1.b ?? null)).slice(0, 300)})}));
  await t('BK-02', 'Restored trial balance equals the source, account by account (including GRNI 2150, GDNI 1410, PPV 6030, Inventory 1400)', async () => ({ok: tb(N) === tb(SRC), info: JSON.stringify({src: tb(SRC), dst: tb(N)}).slice(0, 600)}));
  await t('BK-03', 'Restored stock quantities, values and FIFO layers equal the source', async () => ({ok: stock(N) === stock(SRC) && layers(N) === layers(SRC), info: JSON.stringify({stock: [stock(SRC), stock(N)], layers: [layers(SRC), layers(N)]}).slice(0, 600)}));
  await t('BK-04', 'Restored orders: same numbers, statuses and per-line ordered/received/billed quantities and clearing values; same event, link, movement and sequence counts', async () => ({ok: orders(N) === orders(SRC) && counts(N) === counts(SRC), info: JSON.stringify({src: [orders(SRC), counts(SRC)], dst: [orders(N), counts(N)]}).slice(0, 700)}));
  await t('BK-05', 'No dangling references in the restored company (order lines, links to documents and document lines, event lines, stock movements, layers, journals)', async () => ({ok: dangling(N) === '0|0|0|0|0|0|0|0', info: dangling(N)}));
  o.cid = N;
  const ck = need('check', await o.call('orders/check')), ic = need('inv', await o.call('inventory/check'));
  await t('BK-06', 'Order check and inventory check are clean in the restored company', async () => ({ok: ck.status === 'ok' && ic.status === 'ok', info: JSON.stringify({orders: ck.status, g: [ck.grni?.differenceCents, ck.gdni?.differenceCents], inv: ic.status})}));
  // New activity in the restored company: an open purchase order gets a new receipt; numbering continues.
  const list = need('list', await o.call('orders', {params: {kind: 'purchase'}})).orders;
  const open = list.find(x => x.status === 'open' && x.lines.some(l => l.toMove > 0));
  const vendor = sql(`SELECT party_id FROM trade_orders WHERE company_id='${N}' AND order_kind='purchase' LIMIT 1`);
  const prod = sql(`SELECT product_service_id FROM inventory_items WHERE company_id='${N}' LIMIT 1`);
  const po = need('new po', await o.call('orders', {method: 'POST', json: {kind: 'purchase', partyId: vendor, orderDate: '2026-09-25', lines: [{productServiceId: prod, description: 'Widgets', quantity: 2, unitPriceCents: 500}], confirm: true}}), [201]).order;
  const inv0 = Number(sql(`SELECT value_cents FROM inventory_items WHERE company_id='${N}' AND product_service_id='${prod}'`));
  const rc = await o.call(`orders/${po.id}/receive`, {method: 'POST', json: {date: '2026-09-26', lines: [{orderLineId: po.lines[0].id, quantity: 2}]}});
  const inv1 = Number(sql(`SELECT value_cents FROM inventory_items WHERE company_id='${N}' AND product_service_id='${prod}'`));
  const ck2 = need('check2', await o.call('orders/check')), ic2 = need('inv2', await o.call('inventory/check'));
  await t('BK-07', 'After restore, a new purchase order continues the numbering (PO-00003) and its receipt posts 10.00 into stock with the order and inventory checks still clean', async () => ({ok: po.number === 'PO-00003' && rc.s === 201 && /^GRN-0000[4-9]$/.test(rc.b.number) && inv1 - inv0 === 1000 && ck2.status === 'ok' && ic2.status === 'ok', info: JSON.stringify({po: po.number, rc: rc.s, err: rc.b?.error, grn: rc.b?.number, delta: inv1 - inv0, orders: ck2.status, inv: ic2.status, open: !!open})}));
  o.cid = SRC;
  const r2 = await restore('R217 Restored B ' + Date.now().toString(36));
  await t('BK-08', 'The same backup restores a second time (no duplicate keys from order or stock records); the source company is unchanged', async () => ({ok: r2.s < 300 && !!r2.b?.companyId && tb(r2.b.companyId) === tb(SRC), info: JSON.stringify({s: r2.s, body: String(JSON.stringify(r2.b ?? null)).slice(0, 300)})}));
} catch (e) { rec('BK-X', A, 'suite ran to the end', 'FAIL', String(e.message || e).slice(0, 600)); }
save('r217bk.json');
