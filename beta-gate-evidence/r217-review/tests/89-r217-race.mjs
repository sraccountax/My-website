// R217 review: two sessions invoice the same remaining sales-order quantity at the same moment; only one may succeed.
import {S, sql, rec, save, need} from './lib.mjs';
const A='R217RACE';
const o=new S();await o.login('owner@gate.test',process.env.GATE_OWNER_PW);const o2=new S();await o2.login('owner@gate.test',process.env.GATE_OWNER_PW);
const C=sql(`SELECT id FROM companies WHERE name LIKE 'R216 Orders %' AND name NOT LIKE '%Restored%' ORDER BY created_at DESC LIMIT 1`);o.cid=C;o2.cid=C;
const cu=sql(`SELECT party_id FROM trade_orders WHERE company_id='${C}' AND order_kind='sales' LIMIT 1`),pid=sql(`SELECT product_service_id FROM inventory_items WHERE company_id='${C}' LIMIT 1`);
const ven=sql(`SELECT party_id FROM trade_orders WHERE company_id='${C}' AND order_kind='purchase' LIMIT 1`);const po=need('po',await o.call('orders',{method:'POST',json:{kind:'purchase',partyId:ven,orderDate:'2026-09-24',lines:[{productServiceId:pid,description:'Widgets',quantity:4,unitPriceCents:500}],confirm:true}}),[201]).order;need('rc',await o.call(`orders/${po.id}/receive`,{method:'POST',json:{date:'2026-09-24',lines:[{orderLineId:po.lines[0].id,quantity:4}]}}),[201]);
const so=need('so',await o.call('orders',{method:'POST',json:{kind:'sales',partyId:cu,orderDate:'2026-09-25',lines:[{productServiceId:pid,description:'Widgets',quantity:4,unitPriceCents:1200}],confirm:true}}),[201]).order;
need('dn',await o.call(`orders/${so.id}/deliver`,{method:'POST',json:{date:'2026-09-26',lines:[{orderLineId:so.lines[0].id,quantity:4}]}}),[201]);
const body=n=>({method:'POST',json:{issueDate:'2026-09-27',dueDate:'2026-10-27',issue:true,lines:[{orderLineId:so.lines[0].id,quantity:3}]}});
const [a,b]=await Promise.all([o.call(`orders/${so.id}/invoice`,body()),o2.call(`orders/${so.id}/invoice`,body())]);
const billed=sql(`SELECT billed_milli FROM trade_order_lines WHERE id='${so.lines[0].id}'`),gdni=sql(`SELECT done_value_cents-billed_value_cents FROM trade_order_lines WHERE id='${so.lines[0].id}'`);
const ok=[a.s,b.s].sort().join()==='201,409'&&billed==='3000'&&Number(gdni)===500;
rec('RACE-01',A,'Two simultaneous invoices for 3 of 4 delivered: one posts (201), the other is refused (409); the order shows 3 invoiced and 1 unit (5.00) left in GDNI',ok?'PASS':'FAIL',JSON.stringify({a:[a.s,a.b?.code],b:[b.s,b.b?.code],billed,gdni}));
save('r217race.json');
