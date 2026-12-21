# R216 — sales orders and purchase orders (on R215)

## What is new
- **Sales Orders** (Receivables) and **Purchase Orders** (Payables): create, edit, confirm, deliver or receive, invoice, close, cancel and reopen. Numbers SO-00001, PO-00001; deliveries DN-00001; receipts GRN-00001.
- **Create the invoice or vendor invoice from the order.** Choose the lines and quantities; it can be issued at once or saved as a draft. Drafts reserve their quantity, so an order cannot be invoiced twice.
- **Quantities per line:** ordered, received or delivered, invoiced, still to receive or deliver, still to invoice, and the quantity on drafts.
- **Order check** (`orders/check`): the Goods Received Not Invoiced and Goods Delivered Not Invoiced accounts compared with the open order lines.

## How it affects the books (accrual basis)
An order is a commitment, so creating, confirming or editing one posts nothing.

| Step | Entry |
| --- | --- |
| Receipt on a purchase order, stocked item | Dr Inventory 1400 / Cr Goods Received Not Invoiced 2150, at the order price (home currency at the receipt date's rate). Stock enters the stock records at that cost. |
| Receipt, service or non-stocked item | Dr the line's expense or asset account / Cr 2150 (an accrual). |
| Vendor invoice from the order, received quantity | The bill posts as usual (AP, recoverable tax). The received part is cleared: Dr 2150 at the received value, Cr the bill line's account. Any price or exchange-rate difference goes to Purchase Price Variance 6030 for stocked items, or stays in the line's account otherwise. No second stock-in. |
| Vendor invoice, quantity not yet received | A normal vendor invoice line. Stocked items come into stock at the invoice cost. |
| Delivery on a sales order, stocked item | Stock out at cost under the company's method (weighted average, FIFO or LIFO): Dr Goods Delivered Not Invoiced 1410 / Cr Inventory 1400. |
| Delivery, service or non-stocked item | Quantity only. |
| Invoice from the order, delivered quantity | Revenue, tax and AR as usual. The delivered cost moves from 1410 to Cost of Sales 6000, so cost is recognised with the revenue. |
| Invoice, quantity not yet delivered | Ships with the invoice (stock out and Cost of Sales as before). |
| Reverse a receipt or delivery | Allowed while it is not invoiced; a reversing entry is posted on the chosen date. |
| Void an invoice or vendor invoice made from an order | Its clearing entry is reversed the same way as the document (removed, or reversed on the void date). The quantities reopen on the order. Such a document cannot be restored; create a new one from the order. |

Accounts 2150, 1410 and 6030 are created the first time they are needed. If a code is already used for another account, the next free code is used. On the **cash basis**, orders track quantities only.

## Controls
- Roles:
  - Viewers and stock keepers can read orders.
  - Stock keepers can record receipts and deliveries.
  - Writing an order needs the invoice or vendor-invoice write permission.
  - Reversing a receipt or delivery needs the reverse permission.
  - Another company's order returns 404.
- Refused actions:
  - receiving or delivering more than the order;
  - invoicing more than the order (drafts count);
  - closing with received or delivered quantity that is not invoiced (this would strand 2150 or 1410);
  - cancelling an order that has activity or an open draft;
  - correcting an issued invoice made from an order.
- Period locks and future-date checks apply to receipts, deliveries and reversals.

## Also changed
- **Accessibility:** the drag scrollbar (`tegh-activity-r22.js`) now carries its required scrollbar values from the start. The orders screens found this.
- **Product page:** the Invoicing card mentions sales and purchase orders.

## Database
- Schema stays 46.
- Six tables are created on first use: `trade_orders`, `trade_order_lines`, `trade_order_events`, `trade_order_event_lines`, `trade_order_links` and `trade_order_sequences`. No existing table is altered.
- Rollback: restore the R215 files. The new tables can stay, since nothing else reads them. If you drop them, do it only on a database with no orders you need.

## Not included (known limits)
- No printable order PDF and no emailing of orders to customers or vendors.
- No deposits taken against a sales order. Use a customer payment, which becomes a customer advance.
- No back-order report.
- No partial price changes on a sales order invoice: the invoice uses the order price. A vendor invoice from an order can carry a different price.
- No landed costs and no tolerance on over-receipt.
- One stock location: receipts and deliveries use the default location.
- Purchase orders in a foreign currency use the receipt date's recorded rate. The difference to the vendor invoice rate goes to Purchase Price Variance (stocked) or the line's account, not to FX gain or loss.
- If a draft invoice made from an order is edited so that a line changes item, that line is booked as an ordinary line and the order keeps it open.

## Tests (test server only, synthetic data)
- `86-r216`, 19/19. Hand-calculated postings: receipt, billing at a different price, billing before receipt, delivery, invoice, void on a date, refused restore, delivery reversal, a service order accrual, roles and isolation, drafts, a draft issued later from the normal invoice screen, and debits = credits with the Inventory account = stock records and the order check at 0 after every step.
- `87-r216ui`, 8/8. A browser run of both flows; axe-core WCAG 2.1 A/AA with 0 violations in light and dark; no sideways scroll at 390 px.
- Regression: see the full-gate results in the evidence folder.
- Nothing was run on IONOS.

## Deployment (staging first)
1. Back up the staging database and files.
2. Upload the package over the installation. Keep `config/` and the secrets as they are, and do not rotate app.secret.
3. Hard-reload the browser. The asset token is 5990-r216-orders.
4. On a test company, check each flow:
   - Create a purchase order, receive part of it, and create the vendor invoice. Check that 2150 clears.
   - Create a sales order, deliver it and invoice it. Check that 1410 clears.
   - Run the order check and the inventory check.
5. Production needs your separate authorization.
