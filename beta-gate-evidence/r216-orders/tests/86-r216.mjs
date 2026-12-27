// R216: sales orders and purchase orders. Hand-calculated postings compared with the ledger, the stock records and the order check.
// Synthetic company, FIFO inventory, Ontario HST 13%. Widgets cost 5.00 each throughout, so FIFO cost is 5.00 per unit.
import {S, sql, rec, save, need} from './lib.mjs';
const A = 'R216';
const t = async (id, title, fn) => { try { const r = await fn(); rec(id, A, title, r.ok ? 'PASS' : 'FAIL', r.info); return r.ok; } catch (e) { rec(id, A, title, 'FAIL', String(e.message || e).slice(0, 600)); return false; } };
const o = new S(); await o.login('owner@gate.test', process.env.GATE_OWNER_PW);
const tag = Date.now().toString(36);
const gl = (co, code) => Number(sql(`SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.company_id='${co}' AND je.status='posted' AND a.code='${code}'`));
const acct = (co, code) => sql(`SELECT id FROM accounts WHERE company_id='${co}' AND code='${code}'`);
const stock = (co, pid) => sql(`SELECT CONCAT(qty_milli,'|',value_cents) FROM inventory_items WHERE company_id='${co}' AND product_service_id='${pid}'`);
const tb = co => sql(`SELECT CONCAT(COALESCE(SUM(jl.debit_cents),0),'|',COALESCE(SUM(jl.credit_cents),0)) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id='${co}' AND je.status='posted'`);
const line = (ord, desc) => ord.lines.find(l => l.description === desc);
const P = (r, j) => o.call(r, {method: 'POST', json: j});
try {
  const C = need('co', await o.call('companies', {method: 'POST', company: false, json: {businessType: 'corporation', country: 'Canada', province: 'ON', taxRegistered: true, taxNumber: '123456789RT0001', moduleMode: 'accounting', fiscalYearEnd: '12-31', booksStartDate: '2026-01-01', chartTemplate: 'default', currency: 'CAD', name: 'R216 Orders ' + tag, accountingBasis: 'accrual'}})).company.id;
  o.cid = C;
  need('inv on', await P('inventory/settings', {enabled: true, method: 'fifo'}));
  const pid = (r => r.item?.id || r.id || r.product?.id)(need('p', await P('portal/products', {kind: 'product', code: 'W' + tag.slice(-5), name: 'Widget ' + tag, description: '', unitPriceCents: 1200}), [200, 201]));
  need('track', await P('inventory/items', {productServiceId: pid, unit: 'each'}));
  const sid = (r => r.item?.id || r.id || r.product?.id)(need('svc', await P('portal/products', {kind: 'service', code: 'S' + tag.slice(-5), name: 'Consulting ' + tag, description: '', unitPriceCents: 20000}), [200, 201]));
  const v = (r => r.vendor?.id || r.id)(need('v', await P('vendors', {name: 'Order Supplier ' + tag, email: '', address: '', defaultTermsDays: 30, currency: 'CAD', defaultExpenseAccountId: null})));
  const cu = need('c', await P('customers', {name: 'Order Buyer ' + tag, email: '', phone: '', billingAddress: '1 Ave', country: 'Canada', province: 'ON'})).customer.id;

  // ---- Purchase order: 10 widgets at 5.00 ----
  const po0 = await P('orders', {kind: 'purchase', partyId: v, orderDate: '2026-09-01', expectedDate: '2026-10-15', currency: 'CAD', reference: 'Q-77', lines: [{productServiceId: pid, description: 'Widgets', quantity: 10, unitPriceCents: 500}], confirm: false});
  const po = need('po', po0, [201]).order;
  await t('R216-01', 'A purchase order is a commitment: creating and confirming it posts nothing (no journal entries, no stock), and it is numbered PO-00001', async () => {
    const before = sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${C}'`);
    const conf = await P(`orders/${po.id}/confirm`, {});
    const after = sql(`SELECT COUNT(*) FROM journal_entries WHERE company_id='${C}'`);
    return {ok: po.status === 'draft' && po.number === 'PO-00001' && conf.s === 200 && conf.b.order.status === 'open' && before === after && gl(C, '2150') === 0 && stock(C, pid) === '0|0', info: JSON.stringify({number: po.number, status: conf.b.order?.status, before, after, stock: stock(C, pid)})};
  });
  const rc1 = await P(`orders/${po.id}/receive`, {date: '2026-09-05', lines: [{orderLineId: po.lines[0].id, quantity: 6}]});
  await t('R216-02', 'Receipt of 6 widgets at 5.00: Dr Inventory 30.00, Cr Goods Received Not Invoiced 30.00; stock 6 at 30.00; nothing owed to the vendor yet (AP 0)', async () => {
    return {ok: rc1.s === 201 && rc1.b.number === 'GRN-00001' && gl(C, '1400') === 3000 && gl(C, '2150') === -3000 && gl(C, '2050') === 0 && stock(C, pid) === '6000|3000', info: JSON.stringify({s: rc1.s, err: rc1.b?.error, num: rc1.b?.number, inv: gl(C, '1400'), grni: gl(C, '2150'), ap: gl(C, '2050'), stock: stock(C, pid)})};
  });
  const over = await P(`orders/${po.id}/receive`, {date: '2026-09-06', lines: [{orderLineId: po.lines[0].id, quantity: 5}]});
  await t('R216-03', 'Receiving more than is left on the order (5 when 4 remain) is refused and changes nothing', async () => ({ok: over.s === 409 && over.b.code === 'order_event_over' && stock(C, pid) === '6000|3000', info: JSON.stringify({s: over.s, code: over.b?.code})}));

  const b1 = await P(`orders/${po.id}/bill`, {number: 'VB-' + tag, billDate: '2026-09-08', issue: true, lines: [{orderLineId: po.lines[0].id, quantity: 6, unitPriceCents: 550, applyGstHst: true}]});
  await t('R216-04', 'Vendor invoice from the order for the 6 received, billed at 5.50 + HST: AP 37.29 (33.00 + 4.29); GRNI cleared to 0; Inventory stays 30.00 (no second stock-in); the 3.00 price difference goes to Purchase Price Variance; HST recoverable 4.29', async () => {
    const r = {s: b1.s, err: b1.b?.error, ap: gl(C, '2050'), grni: gl(C, '2150'), inv: gl(C, '1400'), ppv: gl(C, '6030'), itc: gl(C, '1100'), stock: stock(C, pid)};
    return {ok: b1.s === 201 && r.ap === -3729 && r.grni === 0 && r.inv === 3000 && r.ppv === 300 && r.itc === 429 && r.stock === '6000|3000', info: JSON.stringify(r)};
  });
  const b2 = await P(`orders/${po.id}/bill`, {number: 'VB2-' + tag, billDate: '2026-09-09', issue: true, lines: [{orderLineId: po.lines[0].id, quantity: 2}]});
  await t('R216-05', 'Billing 2 more before they arrive books them as a normal vendor invoice line: stock in 2 at 10.00 (Inventory 40.00, 8 units), AP +11.30; the order shows 8 received and 8 billed', async () => {
    const ord = need('po', await o.call(`orders/${po.id}`)).order;
    return {ok: b2.s === 201 && gl(C, '1400') === 4000 && stock(C, pid) === '8000|4000' && gl(C, '2050') === -4859 && ord.lines[0].done === 8 && ord.lines[0].billed === 8, info: JSON.stringify({s: b2.s, err: b2.b?.error, inv: gl(C, '1400'), stock: stock(C, pid), ap: gl(C, '2050'), done: ord.lines[0].done, billed: ord.lines[0].billed})};
  });
  const rc2 = await P(`orders/${po.id}/receive`, {date: '2026-09-10', lines: [{orderLineId: po.lines[0].id, quantity: 2}]});
  await t('R216-06', 'Receiving the last 2: Inventory 50.00 (10 units), GRNI 10.00 credit; the order check agrees with the ledger (GRNI 10.00 = 2 received not invoiced)', async () => {
    const ck = need('check', await o.call('orders/check'));
    return {ok: rc2.s === 201 && gl(C, '1400') === 5000 && stock(C, pid) === '10000|5000' && gl(C, '2150') === -1000 && ck.grni.ledgerCents === 1000 && ck.grni.ordersCents === 1000 && ck.status === 'ok', info: JSON.stringify({s: rc2.s, err: rc2.b?.error, inv: gl(C, '1400'), grni: gl(C, '2150'), check: ck.grni, status: ck.status})};
  });
  const close1 = await P(`orders/${po.id}/close`, {reason: 'Closing the order early for the test'});
  await t('R216-07', 'Closing an order with goods received but not invoiced is refused, so Goods Received Not Invoiced cannot be stranded', async () => ({ok: close1.s === 409 && close1.b.code === 'order_not_settled', info: JSON.stringify({s: close1.s, code: close1.b?.code})}));
  const rev1 = await P(`orders/events/${rc1.b.eventId}/reverse`, {date: '2026-09-11', reason: 'Testing reversal of a billed receipt'});
  await t('R216-08', 'A receipt whose quantity is already billed cannot be reversed (GRN-00001 is billed; only 2 are free on the line)', async () => ({ok: rev1.s === 409 && rev1.b.code === 'order_event_invoiced', info: JSON.stringify({s: rev1.s, code: rev1.b?.code})}));

  // ---- Sales order: 5 widgets at 12.00 ----
  const so = need('so', await P('orders', {kind: 'sales', partyId: cu, orderDate: '2026-09-11', currency: 'CAD', reference: 'CUST-PO-9', lines: [{productServiceId: pid, description: 'Widgets', quantity: 5, unitPriceCents: 1200}], confirm: true}), [201]).order;
  const dn = await P(`orders/${so.id}/deliver`, {date: '2026-09-12', lines: [{orderLineId: so.lines[0].id, quantity: 3}]});
  await t('R216-09', 'Delivery of 3 widgets: stock out at FIFO cost 15.00 (3 × 5.00) into Goods Delivered Not Invoiced; no revenue and no Cost of Sales yet; stock 7 at 35.00', async () => {
    return {ok: dn.s === 201 && dn.b.number === 'DN-00001' && gl(C, '1410') === 1500 && gl(C, '1400') === 3500 && gl(C, '6000') === 0 && gl(C, '4000') === 0 && stock(C, pid) === '7000|3500', info: JSON.stringify({s: dn.s, err: dn.b?.error, gdni: gl(C, '1410'), inv: gl(C, '1400'), cogs: gl(C, '6000'), stock: stock(C, pid)})};
  });
  const iv = await P(`orders/${so.id}/invoice`, {issueDate: '2026-09-14', dueDate: '2026-11-13', issue: true, lines: [{orderLineId: so.lines[0].id, quantity: 5, taxable: true}]});
  await t('R216-10', 'Invoice from the order for all 5: revenue 60.00, HST 7.80, AR 67.80; Cost of Sales 25.00 (15.00 from the delivery, 10.00 for the 2 shipped with the invoice); GDNI back to 0; stock 5 at 25.00; the order closes', async () => {
    const ord = need('so', await o.call(`orders/${so.id}`)).order;
    const r = {s: iv.s, err: iv.b?.error, rev: gl(C, '4000'), hst: gl(C, '2100'), ar: gl(C, '1200'), cogs: gl(C, '6000'), gdni: gl(C, '1410'), inv: gl(C, '1400'), stock: stock(C, pid), status: ord.status};
    return {ok: iv.s === 201 && r.rev === -6000 && r.hst === -780 && r.ar === 6780 && r.cogs === 2500 && r.gdni === 0 && r.inv === 2500 && r.stock === '5000|2500' && r.status === 'closed', info: JSON.stringify(r)};
  });
  const vd = await P('voids/apply', {entityType: 'invoice', entityId: iv.b.document.id, reason: 'Customer disputed the invoice in the order test', confirmed: true, mode: 'reverse_on_date', voidDate: '2026-09-20'});
  await t('R216-11', 'Void the invoice on 20 Sep (reversing entry): revenue, HST, AR and Cost of Sales back to 0; the 2 shipped with the invoice come back (stock 7 at 35.00); the 3 delivered stay in GDNI (15.00); the order reopens with 3 delivered and 0 invoiced', async () => {
    const ord = need('so', await o.call(`orders/${so.id}`)).order;
    const r = {s: vd.s, err: vd.b?.error, rev: gl(C, '4000'), ar: gl(C, '1200'), cogs: gl(C, '6000'), gdni: gl(C, '1410'), inv: gl(C, '1400'), stock: stock(C, pid), status: ord.status, done: ord.lines[0].done, billed: ord.lines[0].billed};
    return {ok: vd.s === 200 && r.rev === 0 && r.ar === 0 && r.cogs === 0 && r.gdni === 1500 && r.inv === 3500 && r.stock === '7000|3500' && r.status === 'open' && r.done === 3 && r.billed === 0, info: JSON.stringify(r)};
  });
  const rs = await P('voids/restore', {entityType: 'invoice', entityId: iv.b.document.id, reason: 'Trying to bring back the order invoice'});
  await t('R216-12', 'The voided order invoice cannot be restored on top of the reopened order quantities', async () => ({ok: rs.s === 409, info: JSON.stringify({s: rs.s, code: rs.b?.code})}));
  const dnr = await P(`orders/events/${dn.b.eventId}/reverse`, {date: '2026-09-21', reason: 'Goods came back from the customer'});
  await t('R216-13', 'Reverse the delivery on 21 Sep: stock back 3 at 15.00 (10 at 50.00), GDNI 0; the order check agrees with the ledger', async () => {
    const ck = need('check', await o.call('orders/check'));
    return {ok: dnr.s === 200 && gl(C, '1410') === 0 && gl(C, '1400') === 5000 && stock(C, pid) === '10000|5000' && ck.gdni.differenceCents === 0 && ck.grni.differenceCents === 0, info: JSON.stringify({s: dnr.s, err: dnr.b?.error, gdni: gl(C, '1410'), inv: gl(C, '1400'), stock: stock(C, pid), ck: [ck.gdni, ck.grni]})};
  });

  // ---- Service purchase order (no stock) ----
  const fees = acct(C, '6700');
  const spo = need('spo', await P('orders', {kind: 'purchase', partyId: v, orderDate: '2026-09-02', currency: 'CAD', lines: [{productServiceId: sid, description: 'Consulting', quantity: 1, unitPriceCents: 20000, accountId: fees}], confirm: true}), [201]).order;
  const srec = await P(`orders/${spo.id}/receive`, {date: '2026-09-15', lines: [{orderLineId: spo.lines[0].id, quantity: 1}]});
  const sAfterRec = gl(C, '6700'), gAfterRec = gl(C, '2150');
  const sbill = await P(`orders/${spo.id}/bill`, {number: 'SB-' + tag, billDate: '2026-09-16', issue: true, lines: [{orderLineId: spo.lines[0].id, quantity: 1, applyGstHst: true}]});
  await t('R216-14', 'Service received before the bill: Dr Professional Fees 200.00 / Cr GRNI 200.00 (accrued); the bill then clears GRNI, so the expense is 200.00 once, HST recoverable +26.00 (total 31.59 with the two widget bills), and the order closes', async () => {
    const ord = need('spo', await o.call(`orders/${spo.id}`)).order;
    return {ok: srec.s === 201 && sbill.s === 201 && sAfterRec === 20000 && gAfterRec === -21000 && gl(C, '6700') === 20000 && gl(C, '2150') === -1000 && gl(C, '1100') === 429 + 130 + 2600 && ord.status === 'closed', info: JSON.stringify({rec: srec.s, bill: sbill.s, err: sbill.b?.error, sAfterRec, gAfterRec, fees: gl(C, '6700'), grni: gl(C, '2150'), itc: gl(C, '1100'), status: ord.status})};
  });

  // ---- Controls ----
  const ed = new S(); await ed.login('editor@gate.test', process.env.GATE_MEMBER_PW); ed.cid = C;
  sql(`INSERT INTO company_members (company_id,user_id,role,status) SELECT '${C}',id,'viewer','active' FROM users WHERE email='editor@gate.test' ON DUPLICATE KEY UPDATE role='viewer',status='active'`);
  const vNew = await ed.call('orders', {method: 'POST', json: {kind: 'sales', partyId: cu, orderDate: '2026-09-20', lines: [{description: 'x', quantity: 1, unitPriceCents: 100}]}});
  const vRec = await ed.call(`orders/${po.id}/receive`, {method: 'POST', json: {date: '2026-09-20', lines: [{orderLineId: po.lines[0].id, quantity: 1}]}});
  const vGet = await ed.call(`orders/${po.id}`);
  const other = new S(); await other.login('otherowner@gate.test', process.env.GATE_MEMBER_PW);
  const ocos = (await other.call('companies', {company: false})).b; other.cid = ((ocos.companies || ocos)[0] || {}).id;
  const xGet = await other.call(`orders/${po.id}`), xRec = await other.call(`orders/${po.id}/receive`, {method: 'POST', json: {date: '2026-09-20', lines: [{orderLineId: po.lines[0].id, quantity: 1}]}});
  await t('R216-15', 'Roles and company isolation: a viewer can read an order but not create one or receive goods (403); another company\'s owner gets 404 for this order', async () => ({ok: vNew.s === 403 && vRec.s === 403 && vGet.s === 200 && xGet.s === 404 && xRec.s === 404, info: JSON.stringify({viewerCreate: vNew.s, viewerReceive: vRec.s, viewerRead: vGet.s, otherRead: xGet.s, otherReceive: xRec.s})}));
  const so2 = need('so2', await P('orders', {kind: 'sales', partyId: cu, orderDate: '2026-09-21', lines: [{productServiceId: pid, description: 'Widgets', quantity: 4, unitPriceCents: 1200}], confirm: true}), [201]).order;
  const draft = await P(`orders/${so2.id}/invoice`, {issueDate: '2026-09-22', dueDate: '2026-11-21', issue: false, lines: [{orderLineId: so2.lines[0].id, quantity: 3}]});
  const tooMuch = await P(`orders/${so2.id}/invoice`, {issueDate: '2026-09-22', dueDate: '2026-11-21', issue: false, lines: [{orderLineId: so2.lines[0].id, quantity: 2}]});
  const cancel = await P(`orders/${so2.id}/cancel`, {reason: 'Customer withdrew the second order'});
  const ord2 = need('so2', await o.call(`orders/${so2.id}`)).order;
  await t('R216-16', 'A draft invoice of 3 from a 4-unit order holds those 3: a second draft for 2 is refused, the order shows 3 on a draft, posts nothing, and cannot be cancelled while the draft exists', async () => ({ok: draft.s === 201 && tooMuch.s === 409 && tooMuch.b.code === 'order_doc_over' && line(ord2, 'Widgets').pendingOnDrafts === 3 && cancel.s === 409 && gl(C, '4000') === 0, info: JSON.stringify({draft: draft.s, err: draft.b?.error, tooMuch: [tooMuch.s, tooMuch.b?.code], pending: line(ord2, 'Widgets').pendingOnDrafts, cancel: [cancel.s, cancel.b?.code]})}));
  await t('R216-17', 'Whole-company checks after every step: debits equal credits; the Inventory account equals the stock records; the order check shows no difference', async () => {
    const [d, c] = tb(C).split('|').map(Number);
    const ic = need('inv check', await o.call('inventory/check')), ck = need('check', await o.call('orders/check'));
    return {ok: d === c && ic.status === 'ok' && ck.status === 'ok', info: JSON.stringify({debits: d, credits: c, inventory: ic.status, invDiff: ic.ledgerDifferenceCents, orders: ck.status, grni: ck.grni.differenceCents, gdni: ck.gdni.differenceCents})};
  });
  const rev0 = gl(C, '4000'), cogs0 = gl(C, '6000');
  const iss = await o.call('invoices', {method: 'PATCH', json: {action: 'issue', invoiceId: draft.b.document.id}});
  const ord3 = need('so2', await o.call(`orders/${so2.id}`)).order;
  await t('R216-18', 'Issuing that draft later from the normal invoice screen: nothing was delivered, so the 3 ship with the invoice (stock out 3 at 15.00: 10 at 50.00 becomes 7 at 35.00); revenue 36.00; Cost of Sales 15.00; the order shows 3 delivered and 3 invoiced, none on a draft', async () => {
    const r = {s: iss.s, err: iss.b?.error, rev: gl(C, '4000') - rev0, cogs: gl(C, '6000') - cogs0, stock: stock(C, pid), done: ord3.lines[0].done, billed: ord3.lines[0].billed, pending: ord3.lines[0].pendingOnDrafts};
    return {ok: iss.s === 200 && r.rev === -3600 && r.cogs === 1500 && r.stock === '7000|3500' && r.done === 3 && r.billed === 3 && r.pending === 0, info: JSON.stringify(r)};
  });
  await t('R216-19', 'Checks again after the late issue: debits equal credits; Inventory account equals the stock records; the order check shows no difference', async () => {
    const [d, c] = tb(C).split('|').map(Number);
    const ic = need('inv check', await o.call('inventory/check')), ck = need('check', await o.call('orders/check'));
    return {ok: d === c && ic.status === 'ok' && ck.status === 'ok', info: JSON.stringify({debits: d, credits: c, inventory: ic.status, orders: ck.status})};
  });
} catch (e) { rec('R216-X', A, 'suite ran to the end', 'FAIL', String(e.message || e).slice(0, 600)); }
save('r216.json');
