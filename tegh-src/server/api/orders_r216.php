<?php
declare(strict_types=1);

/* R216: sales orders and purchase orders, inside Receivables and Payables.

   An order is a commitment, so creating, confirming or changing it posts nothing (IAS 37, ASPE 3290: no
   liability or revenue before goods or services change hands). The books change when goods move and when
   the invoice is issued. All of this applies to accrual-basis companies; on the cash basis orders track
   quantities only, as invoices and vendor invoices there post when paid.

   Purchase order
     - receipt of goods or services (accrual): Dr Inventory (stocked item, at the order price in home currency at
       the receipt date's rate) or the line's expense/asset account; Cr Goods Received Not Invoiced (2150, a
       current liability). Stocked items enter the stock records at that cost.
     - vendor invoice from the order: for the quantity already received, the vendor invoice line is cleared
       against Goods Received Not Invoiced at the received value; any price or exchange-rate difference goes to
       Purchase Price Variance (6030) for stocked items and stays in the line's account otherwise. Quantity billed
       beyond what was received is booked as a normal vendor invoice line (stock in at the invoice cost).
   Sales order
     - delivery (accrual, stocked item): stock out at cost under the company's cost method; Dr Goods Delivered Not
       Invoiced (1410, a current asset), Cr Inventory. Services and untracked products record quantity only.
     - invoice from the order: revenue and tax as for any invoice; for the quantity already delivered the cost is
       moved from Goods Delivered Not Invoiced to Cost of Sales, so cost is recognised with the revenue
       (IFRS 15 / ASPE 3400 with IAS 2.34). Quantity invoiced beyond what was delivered ships with the invoice.
   Reversals: a receipt or delivery that has not been invoiced can be reversed on a date. Voiding an invoice or
   vendor invoice made from an order reverses its clearing entry the same way the void treats the document,
   and the quantities become open again on the order.

   Goods Received Not Invoiced and Goods Delivered Not Invoiced should be cleared by period end; the order check
   lists every open receipt and delivery so they can be invoiced or accrued. */

const TEGH_R216_STATUSES = ['draft', 'open', 'closed', 'cancelled'];

function tegh_r216_schema(): bool
{
    static $ready = null;
    if ($ready !== null) return $ready;
    $c = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $defs = [
        'trade_orders' => "CREATE TABLE IF NOT EXISTS trade_orders (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 order_kind ENUM('sales','purchase') NOT NULL,
 number VARCHAR(40) NOT NULL,
 party_id VARCHAR(64) NOT NULL,
 order_date DATE NOT NULL,
 expected_date DATE NULL,
 status ENUM('draft','open','closed','cancelled') NOT NULL DEFAULT 'draft',
 currency CHAR(3) NOT NULL,
 reference VARCHAR(80) NULL,
 memo VARCHAR(1000) NULL,
 closed_reason VARCHAR(500) NULL,
 created_by VARCHAR(64) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY trade_orders_number_uq (company_id, order_kind, number),
 KEY trade_orders_list_idx (company_id, order_kind, status, order_date),
 KEY trade_orders_party_idx (company_id, party_id),
 CONSTRAINT trade_orders_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) $c",
        'trade_order_lines' => "CREATE TABLE IF NOT EXISTS trade_order_lines (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 order_id VARCHAR(64) NOT NULL,
 sort_order INT NOT NULL DEFAULT 0,
 product_service_id VARCHAR(64) NULL,
 description VARCHAR(500) NOT NULL,
 account_id VARCHAR(64) NULL,
 tax_code_id VARCHAR(64) NULL,
 qty_milli BIGINT NOT NULL,
 unit_price_cents BIGINT NOT NULL,
 done_milli BIGINT NOT NULL DEFAULT 0,
 done_value_cents BIGINT NOT NULL DEFAULT 0,
 billed_milli BIGINT NOT NULL DEFAULT 0,
 billed_value_cents BIGINT NOT NULL DEFAULT 0,
 KEY trade_order_lines_order_idx (order_id, sort_order),
 KEY trade_order_lines_product_idx (company_id, product_service_id),
 CONSTRAINT trade_order_lines_order_fk FOREIGN KEY (order_id) REFERENCES trade_orders(id) ON DELETE CASCADE,
 CONSTRAINT trade_order_lines_qty_ck CHECK (qty_milli > 0 AND unit_price_cents >= 0 AND done_milli >= 0 AND billed_milli >= 0)
) $c",
        'trade_order_events' => "CREATE TABLE IF NOT EXISTS trade_order_events (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 order_id VARCHAR(64) NOT NULL,
 event_kind ENUM('receipt','delivery') NOT NULL,
 number VARCHAR(40) NOT NULL,
 event_date DATE NOT NULL,
 status ENUM('posted','reversed') NOT NULL DEFAULT 'posted',
 memo VARCHAR(500) NULL,
 exchange_rate_micros BIGINT NOT NULL DEFAULT 1000000,
 journal_entry_id VARCHAR(64) NULL,
 reversal_entry_id VARCHAR(64) NULL,
 reversal_date DATE NULL,
 reversal_reason VARCHAR(500) NULL,
 reversed_by VARCHAR(64) NULL,
 created_by VARCHAR(64) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY trade_order_events_number_uq (company_id, event_kind, number),
 KEY trade_order_events_order_idx (order_id, event_date),
 CONSTRAINT trade_order_events_order_fk FOREIGN KEY (order_id) REFERENCES trade_orders(id) ON DELETE CASCADE
) $c",
        'trade_order_event_lines' => "CREATE TABLE IF NOT EXISTS trade_order_event_lines (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 event_id VARCHAR(64) NOT NULL,
 order_line_id VARCHAR(64) NOT NULL,
 qty_milli BIGINT NOT NULL,
 value_cents BIGINT NOT NULL DEFAULT 0,
 stocked TINYINT(1) NOT NULL DEFAULT 0,
 movement_id VARCHAR(64) NULL,
 KEY trade_order_event_lines_event_idx (event_id),
 KEY trade_order_event_lines_line_idx (order_line_id),
 CONSTRAINT trade_order_event_lines_event_fk FOREIGN KEY (event_id) REFERENCES trade_order_events(id) ON DELETE CASCADE
) $c",
        'trade_order_links' => "CREATE TABLE IF NOT EXISTS trade_order_links (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 doc_type ENUM('invoice','bill') NOT NULL,
 doc_id VARCHAR(64) NOT NULL,
 doc_sort_order INT NOT NULL,
 doc_line_id VARCHAR(64) NULL,
 order_id VARCHAR(64) NOT NULL,
 order_line_id VARCHAR(64) NOT NULL,
 status ENUM('pending','active','void','dropped') NOT NULL DEFAULT 'pending',
 covered_milli BIGINT NOT NULL DEFAULT 0,
 direct_milli BIGINT NOT NULL DEFAULT 0,
 cleared_value_cents BIGINT NOT NULL DEFAULT 0,
 journal_entry_id VARCHAR(64) NULL,
 processed_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY trade_order_links_doc_idx (company_id, doc_type, doc_id),
 KEY trade_order_links_line_idx (order_line_id, status),
 CONSTRAINT trade_order_links_order_fk FOREIGN KEY (order_id) REFERENCES trade_orders(id) ON DELETE CASCADE
) $c",
        'trade_order_sequences' => "CREATE TABLE IF NOT EXISTS trade_order_sequences (
 company_id VARCHAR(64) NOT NULL,
 seq_key VARCHAR(20) NOT NULL,
 next_number INT NOT NULL DEFAULT 1,
 PRIMARY KEY (company_id, seq_key),
 CONSTRAINT trade_order_sequences_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) $c",
    ];
    try {
        foreach ($defs as $table => $sql) if (!schema_table_exists($table)) db()->exec($sql);
        $ready = true;
        foreach (array_keys($defs) as $table) $ready = $ready && schema_table_exists($table);
    } catch (Throwable $e) {
        $ready = false;
    }
    return $ready;
}

function tegh_r216_ready(): bool
{
    static $exists = null;
    if ($exists === null) $exists = schema_table_exists('trade_order_links');
    return $exists;
}

/* ---------- small helpers ---------- */

function tegh_r216_part(int $value, int $part, int $whole): int
{
    if ($whole <= 0 || $part >= $whole) return $value;
    if ($part <= 0) return 0;
    $share = tegh_r217_inventory_share(abs($value), $part, $whole);
    return $value < 0 ? -$share : $share;
}

function tegh_r216_qty_text(int $milli): string
{
    return rtrim(rtrim(number_format($milli / 1000, 3, '.', ''), '0'), '.');
}

function tegh_r216_qty(mixed $v, string $label = 'Quantity'): int
{
    if (!is_numeric($v)) fail($label . ' must be a number.', 422, 'order_quantity_invalid');
    $scaled = (float)$v * 1000;
    if (!is_finite($scaled) || $scaled < 1 || $scaled > 1000000000 || abs($scaled - round($scaled)) > 0.00001) fail('Quantity must have at most three decimal places and be within the supported range.', 422, 'order_quantity_invalid');
    $q = (int)round($scaled);
    if ($q <= 0 || $q > 1000000000) fail($label . ' must be greater than zero and no more than 1,000,000.', 422, 'order_quantity_invalid');
    return $q;
}

/** Keep order amounts within the same supported range as normal documents. */
function tegh_r216_amount(int $qty, int $unit): int
{
    $amount = intdiv($qty, 1000) * $unit + intdiv(($qty % 1000) * $unit + 500, 1000);
    if ($amount < 0 || $amount > 100000000000) fail('The order line amount is outside the supported range.', 422, 'order_line_price');
    return $amount;
}

function tegh_r216_next_number(string $companyId, string $key, string $prefix): string
{
    db()->prepare('INSERT IGNORE INTO trade_order_sequences (company_id, seq_key, next_number) VALUES (?, ?, 1)')->execute([$companyId, $key]);
    $q = db()->prepare('SELECT next_number FROM trade_order_sequences WHERE company_id=? AND seq_key=? FOR UPDATE');
    $q->execute([$companyId, $key]);
    $n = (int)$q->fetchColumn();
    db()->prepare('UPDATE trade_order_sequences SET next_number=next_number+1 WHERE company_id=? AND seq_key=?')->execute([$companyId, $key]);
    return $prefix . '-' . str_pad((string)$n, 5, '0', STR_PAD_LEFT);
}

/** The clearing accounts, created on first use. A code already used for another kind of account moves to the next free code. */
function tegh_r216_account(string $companyId, string $key): string
{
    static $cache = [];
    if (isset($cache[$companyId . $key])) return $cache[$companyId . $key];
    $spec = [
        'grni' => ['2150', 'Goods Received Not Invoiced', 'liability', '2620', 'Goods and services received from vendors that are not yet invoiced (purchase orders).'],
        'gdni' => ['1410', 'Goods Delivered Not Invoiced', 'asset', '1120', 'Cost of goods delivered to customers that are not yet invoiced (sales orders).'],
        'ppv' => ['6030', 'Purchase Price Variance', 'expense', '8518', 'Difference between the purchase order price received and the vendor invoice price.'],
    ][$key];
    [$code, $name, $type, $gifi, $desc] = $spec;
    for ($i = 0; $i < 10; $i++) {
        $try = (string)((int)$code + $i);
        $q = db()->prepare('SELECT id, account_type, name FROM accounts WHERE company_id=? AND code=?');
        $q->execute([$companyId, $try]);
        $row = $q->fetch(PDO::FETCH_ASSOC);
        if ($row && (string)$row['account_type'] === $type && (string)$row['name'] === $name) return $cache[$companyId . $key] = (string)$row['id'];
        if ($row) continue;
        $byName = db()->prepare('SELECT id FROM accounts WHERE company_id=? AND name=? AND account_type=? LIMIT 1');
        $byName->execute([$companyId, $name, $type]);
        if (($id = $byName->fetchColumn()) !== false) return $cache[$companyId . $key] = (string)$id;
        $id = new_id('account');
        db()->prepare('INSERT INTO accounts (id, company_id, code, name, description, account_type, normal_balance, is_control, gifi_code) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
            ->execute([$id, $companyId, $try, $name, $desc, $type, in_array($type, ['asset', 'expense'], true) ? 'debit' : 'credit', $gifi]);
        return $cache[$companyId . $key] = $id;
    }
    fail('Accounts ' . $code . ' to ' . ((int)$code + 9) . ' are all in use. Free one of them for ' . $name . '.', 409, 'order_account_code_taken');
}

function tegh_r216_accrual(array $company): bool
{
    return (string)($company['accounting_basis'] ?? 'accrual') === 'accrual';
}

/** The stocked inventory item for a product, when inventory is on; otherwise null. */
function tegh_r216_stock_item(string $companyId, ?string $productId, bool $lock = true): ?array
{
    if (!$productId || !function_exists('tegh_r214_inv_enabled') || !tegh_r214_inv_enabled($companyId)) return null;
    if ($lock) return tegh_r214_inv_item_for_product($companyId, $productId, true);
    static $cache = [];
    $key = $companyId . '|' . $productId;
    if (!array_key_exists($key, $cache)) $cache[$key] = tegh_r214_inv_item_for_product($companyId, $productId, false);
    return $cache[$key];
}

function tegh_r216_journal(array $user, string $companyId, string $date, string $sourceType, string $sourceId, string $memo, array $lines): ?string
{
    $by = [];
    foreach ($lines as [$account, $amount, $lineMemo]) {
        if ($amount === 0) continue;
        $k = $account . '|' . $lineMemo;
        $by[$k] = ($by[$k] ?? ['accountId' => $account, 'amount' => 0, 'memo' => $lineMemo]);
        $by[$k]['amount'] += $amount;
    }
    $out = [];
    foreach ($by as $l) if ($l['amount'] !== 0) $out[] = ['accountId' => $l['accountId'], 'debitCents' => $l['amount'] > 0 ? $l['amount'] : 0, 'creditCents' => $l['amount'] < 0 ? -$l['amount'] : 0, 'memo' => mb_substr($l['memo'], 0, 250)];
    if (!$out) return null;
    if (count($out) < 2 || array_sum(array_column($out, 'debitCents')) !== array_sum(array_column($out, 'creditCents'))) fail('The order posting is unbalanced. No changes were saved.', 409, 'order_journal_unbalanced');
    return add_journal_entry($user, $companyId, $date, $sourceType, $sourceId, mb_substr($memo, 0, 500), $out);
}

function tegh_r216_access(array $company, string $kind, string $need): void
{
    $role = (string)($company['role'] ?? '');
    $doc = $kind === 'sales' ? 'invoices' : 'bills';
    $ok = match ($need) {
        'view' => company_role_can($role, $doc . '.view') || company_role_can($role, 'inventory.keep'),
        'write' => company_role_can($role, $doc . '.write'),
        'move' => company_role_can($role, $doc . '.write') || company_role_can($role, 'inventory.keep'),
        'reverse' => company_role_can($role, $doc . '.reverse'),
        default => false,
    };
    if (!$ok) fail('Your company role does not allow this on ' . ($kind === 'sales' ? 'sales orders.' : 'purchase orders.'), 403, 'permission_forbidden');
}

function tegh_r216_shows_money(array $company, string $kind): bool
{
    $role = (string)($company['role'] ?? '');
    return company_role_can($role, ($kind === 'sales' ? 'invoices' : 'bills') . '.view');
}

function tegh_r216_load(string $companyId, string $orderId, bool $lock = false): array
{
    $q = db()->prepare('SELECT * FROM trade_orders WHERE company_id=? AND id=?' . ($lock ? ' FOR UPDATE' : ''));
    $q->execute([$companyId, $orderId]);
    $o = $q->fetch(PDO::FETCH_ASSOC);
    if (!$o) fail('That order was not found in this company.', 404, 'order_not_found');
    return $o;
}

function tegh_r216_lines(string $orderId, bool $lock = false): array
{
    $q = db()->prepare('SELECT * FROM trade_order_lines WHERE order_id=? ORDER BY sort_order, id' . ($lock ? ' FOR UPDATE' : ''));
    $q->execute([$orderId]);
    return $q->fetchAll(PDO::FETCH_ASSOC);
}

/** Quantity on draft invoices or vendor invoices from this order line that are not issued yet. */
function tegh_r216_pending_qty(string $companyId, string $orderLineId, string $kind): int
{
    $docType = $kind === 'sales' ? 'invoice' : 'bill';
    $sql = $docType === 'invoice'
        ? "SELECT COALESCE(SUM(il.quantity_milli),0) FROM trade_order_links k JOIN invoices d ON d.id=k.doc_id AND d.company_id=k.company_id AND d.status='draft' JOIN invoice_lines il ON il.invoice_id=d.id AND il.sort_order=k.doc_sort_order WHERE k.company_id=? AND k.order_line_id=? AND k.status='pending' AND k.doc_type='invoice'"
        : "SELECT COALESCE(SUM(bl.quantity_milli),0) FROM trade_order_links k JOIN bills d ON d.id=k.doc_id AND d.company_id=k.company_id AND d.status IN ('draft','submitted_for_approval','approved') JOIN bill_lines bl ON bl.bill_id=d.id AND bl.company_id=d.company_id AND bl.sort_order=k.doc_sort_order WHERE k.company_id=? AND k.order_line_id=? AND k.status='pending' AND k.doc_type='bill'";
    $q = db()->prepare($sql);
    $q->execute([$companyId, $orderLineId]);
    return (int)$q->fetchColumn();
}

/** Open orders close themselves once every line is fully received or delivered and fully invoiced; a void reopens them. */
function tegh_r216_refresh_status(string $companyId, string $orderId): void
{
    $o = tegh_r216_load($companyId, $orderId, true);
    if (!in_array((string)$o['status'], ['open', 'closed'], true)) return;
    if ((string)$o['status'] === 'closed' && $o['closed_reason'] !== null) return; // closed by hand stays closed
    $complete = true;
    foreach (tegh_r216_lines($orderId) as $l) if ((int)$l['done_milli'] < (int)$l['qty_milli'] || (int)$l['billed_milli'] < (int)$l['qty_milli']) { $complete = false; break; }
    $want = $complete ? 'closed' : 'open';
    if ($want !== (string)$o['status']) db()->prepare('UPDATE trade_orders SET status=? WHERE id=? AND company_id=?')->execute([$want, $orderId, $companyId]);
}

/* ---------- order payload ---------- */

function tegh_r216_payload(array $company, array $o, bool $detail = true): array
{
    $companyId = (string)$company['id'];
    $kind = (string)$o['order_kind'];
    $money = tegh_r216_shows_money($company, $kind);
    $party = db()->prepare($kind === 'sales' ? 'SELECT name FROM customers WHERE id=? AND company_id=?' : 'SELECT name FROM vendors WHERE id=? AND company_id=?');
    $party->execute([(string)$o['party_id'], $companyId]);
    $lines = [];
    $total = 0;
    foreach (tegh_r216_lines((string)$o['id']) as $l) {
        $amount = tegh_r216_amount((int)$l['qty_milli'], (int)$l['unit_price_cents']);
        $total += $amount;
        $row = ['id' => (string)$l['id'], 'productServiceId' => $l['product_service_id'], 'description' => (string)$l['description'], 'accountId' => $l['account_id'], 'taxCodeId' => $l['tax_code_id'],
            'ordered' => (int)$l['qty_milli'] / 1000, 'done' => (int)$l['done_milli'] / 1000, 'billed' => (int)$l['billed_milli'] / 1000,
            'toMove' => max(0, (int)$l['qty_milli'] - (int)$l['done_milli']) / 1000, 'toBill' => max(0, (int)$l['qty_milli'] - (int)$l['billed_milli']) / 1000,
            'movedNotBilled' => max(0, (int)$l['done_milli'] - (int)$l['billed_milli']) / 1000,
            'pendingOnDrafts' => $detail ? tegh_r216_pending_qty($companyId, (string)$l['id'], $kind) / 1000 : 0,
            'stocked' => tegh_r216_stock_item($companyId, $l['product_service_id'], false) !== null];
        if ($money) $row += ['unitPriceCents' => (int)$l['unit_price_cents'], 'amountCents' => $amount, 'clearingCents' => (int)$l['done_value_cents'] - (int)$l['billed_value_cents']];
        $lines[] = $row;
    }
    $out = ['id' => (string)$o['id'], 'kind' => $kind, 'number' => (string)$o['number'], 'status' => (string)$o['status'], 'partyId' => (string)$o['party_id'], 'partyName' => (string)($party->fetchColumn() ?: ''),
        'orderDate' => (string)$o['order_date'], 'expectedDate' => $o['expected_date'], 'currency' => (string)$o['currency'], 'reference' => $o['reference'], 'memo' => $o['memo'], 'closedReason' => $o['closed_reason'], 'lines' => $lines];
    if ($money) $out['subtotalCents'] = $total;
    if ($detail) {
        $ev = db()->prepare('SELECT * FROM trade_order_events WHERE order_id=? AND company_id=? ORDER BY event_date, created_at, id');
        $ev->execute([(string)$o['id'], $companyId]);
        $out['events'] = [];
        foreach ($ev->fetchAll(PDO::FETCH_ASSOC) as $e) {
            $el = db()->prepare('SELECT order_line_id, qty_milli, value_cents FROM trade_order_event_lines WHERE event_id=? ORDER BY id');
            $el->execute([(string)$e['id']]);
            $out['events'][] = ['id' => (string)$e['id'], 'kind' => (string)$e['event_kind'], 'number' => (string)$e['number'], 'date' => (string)$e['event_date'], 'status' => (string)$e['status'], 'memo' => $e['memo'],
                'journalEntryId' => $money ? $e['journal_entry_id'] : null, 'reversalDate' => $e['reversal_date'], 'reversalReason' => $e['reversal_reason'],
                'lines' => array_map(static fn(array $x): array => ['orderLineId' => (string)$x['order_line_id'], 'quantity' => (int)$x['qty_milli'] / 1000] + ($money ? ['valueCents' => (int)$x['value_cents']] : []), $el->fetchAll(PDO::FETCH_ASSOC))];
        }
        $dq = db()->prepare($kind === 'sales'
            ? "SELECT DISTINCT d.id, d.number, d.status, d.issue_date doc_date, d.total_cents FROM trade_order_links k JOIN invoices d ON d.id=k.doc_id AND d.company_id=k.company_id WHERE k.company_id=? AND k.order_id=? AND k.doc_type='invoice' ORDER BY d.issue_date, d.number"
            : "SELECT DISTINCT d.id, d.number, d.status, d.bill_date doc_date, d.total_cents FROM trade_order_links k JOIN bills d ON d.id=k.doc_id AND d.company_id=k.company_id WHERE k.company_id=? AND k.order_id=? AND k.doc_type='bill' ORDER BY d.bill_date, d.number");
        $dq->execute([$companyId, (string)$o['id']]);
        $out['documents'] = array_map(static fn(array $d): array => ['id' => (string)$d['id'], 'number' => (string)$d['number'], 'status' => (string)$d['status'], 'date' => (string)$d['doc_date']] + ($money ? ['totalCents' => (int)$d['total_cents']] : []), $dq->fetchAll(PDO::FETCH_ASSOC));
    }
    return $out;
}

/* ---------- create and edit ---------- */

function tegh_r216_prepare(array $company, string $kind, array $input, ?array $existing = null): array
{
    $companyId = (string)$company['id'];
    $partyId = clean_text($input['partyId'] ?? ($existing['party_id'] ?? ''), $kind === 'sales' ? 'Customer' : 'Vendor', 64);
    $pq = db()->prepare($kind === 'sales' ? 'SELECT id, name FROM customers WHERE id=? AND company_id=? AND active=1' : 'SELECT id, name, default_currency, default_expense_account_id FROM vendors WHERE id=? AND company_id=? AND active=1');
    $pq->execute([$partyId, $companyId]);
    $party = $pq->fetch(PDO::FETCH_ASSOC);
    if (!$party) fail($kind === 'sales' ? 'Choose an active customer.' : 'Choose an active vendor.', 422, 'order_party_invalid');
    $orderDate = safe_date($input['orderDate'] ?? ($existing['order_date'] ?? ''), 'Order date');
    $expected = trim((string)($input['expectedDate'] ?? ($existing['expected_date'] ?? '')));
    $expected = $expected === '' ? null : safe_date($expected, $kind === 'sales' ? 'Delivery date' : 'Expected date');
    if ($expected !== null && $expected < $orderDate) fail('The expected date cannot be before the order date.', 422, 'order_date_invalid');
    $currency = safe_currency_code($input['currency'] ?? ($existing['currency'] ?? ($party['default_currency'] ?? null) ?? $company['currency']), 'Order currency');
    if (!company_currency($companyId, $currency)) fail('Add that currency to the company before using it on an order.', 422, 'order_currency_invalid');
    $raw = $input['lines'] ?? null;
    if (!is_array($raw) || !array_is_list($raw) || count($raw) < 1 || count($raw) > 100) fail('An order needs between 1 and 100 lines.', 422, 'order_lines_invalid');
    $productStmt = db()->prepare('SELECT id, kind, name, description, unit_price_cents, income_account_id FROM products_services WHERE id=? AND company_id=? AND active=1');
    $lines = [];
    $orderTotal = 0;
    $seen = [];
    foreach ($raw as $i => $line) {
        if (!is_array($line)) fail('Each order line must be an object.', 422, 'order_lines_invalid');
        $productId = trim((string)($line['productServiceId'] ?? ''));
        $product = null;
        if ($productId !== '') {
            $productStmt->execute([$productId, $companyId]);
            $product = $productStmt->fetch(PDO::FETCH_ASSOC);
            if (!$product) fail('Line ' . ($i + 1) . ': choose an active product or service from this company.', 422, 'order_line_product');
        } else $productId = null;
        $description = trim((string)($line['description'] ?? ($product ? ($product['description'] ?: $product['name']) : '')));
        if ($description === '' || mb_strlen($description) > 500) fail('Line ' . ($i + 1) . ' needs a description of up to 500 characters.', 422, 'order_line_description');
        $qty = tegh_r216_qty($line['quantity'] ?? null, 'Line ' . ($i + 1) . ' quantity');
        $unit = filter_var($line['unitPriceCents'] ?? ($product['unit_price_cents'] ?? null), FILTER_VALIDATE_INT);
        if ($unit === false || $unit < 0 || $unit > 100000000000) fail('Line ' . ($i + 1) . ' needs a price of zero or more.', 422, 'order_line_price');
        $orderTotal += tegh_r216_amount($qty, (int)$unit);
        if ($orderTotal > 100000000000) fail('The order subtotal is outside the supported range.', 422, 'order_line_price');
        $id = trim((string)($line['id'] ?? '')) ?: null;
        if ($id !== null && isset($seen[$id])) fail('Each existing order line may occur only once.', 422, 'order_lines_invalid');
        if ($id !== null) $seen[$id] = true;
        $accountId = trim((string)($line['accountId'] ?? ''));
        if ($accountId !== '') {
            $acct = company_account($companyId, $accountId);
            $okType = $kind === 'sales' ? ['income'] : ['expense', 'asset'];
            if (!$acct || !in_array((string)$acct['account_type'], $okType, true) || (bool)$acct['is_control']) fail('Line ' . ($i + 1) . ': choose a non-control ' . ($kind === 'sales' ? 'income' : 'expense or asset') . ' account.', 422, 'order_line_account');
        } else $accountId = null;
        if ($kind === 'purchase' && $accountId === null && !tegh_r216_stock_item($companyId, $productId, false)) {
            $accountId = (string)($party['default_expense_account_id'] ?? '') ?: null;
            if ($accountId === null) fail('Line ' . ($i + 1) . ': choose the expense or asset account this purchase goes to.', 422, 'order_line_account');
        }
        if ($kind === 'purchase' && $accountId !== null) {
            $acct = company_account($companyId, $accountId);
            if (!$acct || !in_array((string)$acct['account_type'], ['expense','asset'], true) || (bool)$acct['is_control']) fail('Choose an active non-control expense or asset account for this order line.', 422, 'order_line_account');
        }
        if ($kind === 'purchase' && $accountId !== null) {
            $stockSettings = tegh_r214_inv_settings($companyId);
            if (in_array((string)$acct['name'], ['Goods Received Not Invoiced','Goods Delivered Not Invoiced','Purchase Price Variance'], true)) fail('Order clearing accounts cannot be used as an order line account.', 422, 'order_line_account');
            if ($stockSettings && (int)$stockSettings['enabled'] === 1 && (string)$stockSettings['inventory_account_id'] === $accountId && !tegh_r216_stock_item($companyId, $productId, false)) fail('The inventory control account requires a tracked stock item.', 422, 'order_line_account');
        }
        $taxCodeId = trim((string)($line['taxCodeId'] ?? '')) ?: null;
        if ($taxCodeId !== null) {
            if (!schema_table_exists('tax_codes')) fail('Tax codes are unavailable for this company.', 422, 'order_line_tax');
            $tax = db()->prepare("SELECT 1 FROM tax_codes WHERE company_id=? AND id=? AND status='active'");
            $tax->execute([$companyId, $taxCodeId]);
            if (!$tax->fetchColumn()) fail('Choose an active tax code from this company.', 422, 'order_line_tax');
        }
        $lines[] = ['id' => $id, 'productServiceId' => $productId, 'description' => $description, 'qty' => $qty, 'unit' => (int)$unit, 'accountId' => $accountId, 'taxCodeId' => $taxCodeId, 'sort' => $i];
    }
    return ['partyId' => $partyId, 'orderDate' => $orderDate, 'expectedDate' => $expected, 'currency' => $currency,
        'reference' => optional_text(array_key_exists('reference', $input) ? $input['reference'] : ($existing['reference'] ?? null), 80), 'memo' => optional_text(array_key_exists('memo', $input) ? $input['memo'] : ($existing['memo'] ?? null), 1000), 'lines' => $lines];
}

function tegh_r216_save_lines(string $companyId, string $orderId, array $lines, bool $draft, string $kind): void
{
    $current = [];
    foreach (tegh_r216_lines($orderId, true) as $l) $current[(string)$l['id']] = $l;
    $keep = [];
    foreach ($lines as $l) {
        if ($l['id'] !== null && !isset($current[$l['id']])) fail('An existing line is not on this order. Reload the order.', 409, 'order_line_unknown');
        if ($l['id'] !== null) {
            $c = $current[$l['id']];
            $pending = tegh_r216_pending_qty($companyId, $l['id'], $kind);
            $floor = max((int)$c['done_milli'], (int)$c['billed_milli'] + $pending);
            $history = db()->prepare('SELECT 1 FROM trade_order_event_lines WHERE company_id=? AND order_line_id=? LIMIT 1');
            $history->execute([$companyId, $l['id']]);
            $hasHistory = (bool)$history->fetchColumn();
            if ($l['qty'] < $floor) fail('"' . $l['description'] . '" already has ' . tegh_r216_qty_text($floor) . ' received, delivered or invoiced, so the quantity cannot go below that.', 409, 'order_line_below_done');
            if (($hasHistory || $floor > 0) && ((string)$c['product_service_id'] !== (string)$l['productServiceId'] || (int)$c['unit_price_cents'] !== $l['unit'] || (string)$c['account_id'] !== (string)$l['accountId'] || (string)$c['tax_code_id'] !== (string)$l['taxCodeId'])) fail('"' . $c['description'] . '" has receipt, delivery or invoice history (including drafts); its item, price, account and tax code cannot change. Add a new line instead.', 409, 'order_line_locked');
            db()->prepare('UPDATE trade_order_lines SET sort_order=?, product_service_id=?, description=?, account_id=?, tax_code_id=?, qty_milli=?, unit_price_cents=? WHERE id=? AND order_id=?')
                ->execute([$l['sort'], $l['productServiceId'], $l['description'], $l['accountId'], $l['taxCodeId'], $l['qty'], $l['unit'], $l['id'], $orderId]);
            $keep[$l['id']] = true;
        } else {
            db()->prepare('INSERT INTO trade_order_lines (id, company_id, order_id, sort_order, product_service_id, description, account_id, tax_code_id, qty_milli, unit_price_cents) VALUES (?,?,?,?,?,?,?,?,?,?)')
                ->execute([new_id('oline'), $companyId, $orderId, $l['sort'], $l['productServiceId'], $l['description'], $l['accountId'], $l['taxCodeId'], $l['qty'], $l['unit']]);
        }
    }
    foreach ($current as $id => $c) {
        if (isset($keep[$id])) continue;
        $links = db()->prepare("SELECT 1 FROM trade_order_event_lines WHERE company_id=? AND order_line_id=? LIMIT 1");
        $links->execute([$companyId, $id]);
        if ((int)$c['done_milli'] > 0 || (int)$c['billed_milli'] > 0 || tegh_r216_pending_qty($companyId, $id, $kind) > 0 || $links->fetchColumn()) fail('"' . $c['description'] . '" has been received, delivered or invoiced, so it cannot be removed.', 409, 'order_line_locked');
        db()->prepare('DELETE FROM trade_order_lines WHERE id=? AND order_id=?')->execute([$id, $orderId]);
    }
}

/* ---------- receipts and deliveries ---------- */

function tegh_r216_record_event(array $user, array $company, array $o, array $input): array
{
    $companyId = (string)$company['id'];
    $kind = (string)$o['order_kind'];
    $eventKind = $kind === 'sales' ? 'delivery' : 'receipt';
    if ((string)$o['status'] !== 'open') fail('Confirm the order first; only open orders can be ' . ($kind === 'sales' ? 'delivered.' : 'received.'), 409, 'order_not_open');
    $date = safe_date($input['date'] ?? '', $kind === 'sales' ? 'Delivery date' : 'Receipt date');
    assert_not_future_date($date, $kind === 'sales' ? 'Delivery date' : 'Receipt date');
    if ($date < (string)$o['order_date']) fail('The ' . $eventKind . ' date cannot be before the order date.', 422, 'order_event_date');
    $accrual = tegh_r216_accrual($company);
    assert_period_open($companyId, $date);
    if ($accrual) { if ($kind === 'purchase') assert_vendor_invoice_on_or_after_books_start($company, $date); else assert_customer_invoice_on_or_after_books_start($company, $date); }
    $raw = $input['lines'] ?? null;
    if (!is_array($raw) || !array_is_list($raw) || !$raw || count($raw) > 100) fail('Enter the quantity for at least one line.', 422, 'order_event_lines');
    $lines = [];
    foreach (tegh_r216_lines((string)$o['id'], true) as $l) $lines[(string)$l['id']] = $l;
    $rate = 1_000_000;
    if ($accrual && $kind === 'purchase' && (string)$o['currency'] !== (string)$company['currency']) $rate = tegh_r181_document_rate($company, (string)$o['currency'], $date, $input['exchangeRateMicros'] ?? null, company_currency($companyId, (string)$o['currency']), $input, 'receipt');
    $eventId = new_id('oevent');
    $number = tegh_r216_next_number($companyId, $eventKind, $eventKind === 'receipt' ? 'GRN' : 'DN');
    db()->prepare('INSERT INTO trade_order_events (id, company_id, order_id, event_kind, number, event_date, memo, exchange_rate_micros, created_by) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([$eventId, $companyId, (string)$o['id'], $eventKind, $number, $date, optional_text($input['memo'] ?? null, 500), $rate, $user['id']]);
    $settings = function_exists('tegh_r214_inv_settings') ? tegh_r214_inv_settings($companyId) : null;
    $journal = [];
    $moves = [];
    $seen = [];
    foreach ($raw as $r) {
        if (!is_array($r)) fail('Each receipt or delivery line must be an object.', 422, 'order_event_line');
        $lineId = (string)($r['orderLineId'] ?? '');
        if (!isset($lines[$lineId])) fail('A line on this ' . $eventKind . ' is not on the order.', 422, 'order_event_line');
        if (isset($seen[$lineId])) fail('Each order line can appear once per ' . $eventKind . '.', 422, 'order_event_line');
        $seen[$lineId] = true;
        $l = $lines[$lineId];
        $qty = tegh_r216_qty($r['quantity'] ?? null, '"' . $l['description'] . '" quantity');
        $left = (int)$l['qty_milli'] - (int)$l['done_milli'];
        if ($qty > $left) fail('"' . $l['description'] . '": ' . tegh_r216_qty_text($qty) . ' is more than the ' . tegh_r216_qty_text(max(0, $left)) . ' still to ' . ($kind === 'sales' ? 'deliver' : 'receive') . '. Change the order first.', 409, 'order_event_over');
        $item = $accrual ? tegh_r216_stock_item($companyId, $l['product_service_id']) : null;
        $value = 0;
        $movement = null;
        if ($kind === 'purchase') {
            if ($accrual) {
                $value = safe_cents(convert_to_base_cents(tegh_r216_amount($qty, (int)$l['unit_price_cents']), $rate), 'Receipt value', true);
                $grni = tegh_r216_account($companyId, 'grni');
                if ($item) {
                    $item['name'] = (string)$l['description'];
                    $movement = tegh_r214_inv_in($user, $companyId, $item, (string)$settings['default_location_id'], $date, 'purchase', $qty, $value, 'order_receipt', $eventId, $lineId);
                    $moves[] = $movement;
                    $journal[] = [(string)$settings['inventory_account_id'], $value, 'Stock received · ' . $number];
                } else {
                    $acct = $l['account_id'] ? company_account($companyId, (string)$l['account_id']) : null;
                    if (!$acct || !in_array((string)$acct['account_type'], ['asset','expense'], true) || (bool)$acct['is_control']) fail('Choose a valid expense or asset account before receiving this line.', 409, 'order_line_account');
                    $journal[] = [(string)$l['account_id'], $value, 'Received not yet invoiced · ' . $number];
                }
                $journal[] = [$grni, -$value, 'Goods received not invoiced · ' . $number . ' · ' . $o['number']];
            }
        } elseif ($item) {
            $item['name'] = (string)$l['description'];
            [$movement, $value] = tegh_r214_inv_out($user, $companyId, $item, (string)$settings['default_location_id'], $date, 'sale', $qty, 'order_delivery', $eventId, $lineId);
            $moves[] = $movement;
            $journal[] = [tegh_r216_account($companyId, 'gdni'), $value, 'Goods delivered not invoiced · ' . $number . ' · ' . $o['number']];
            $journal[] = [(string)$settings['inventory_account_id'], -$value, 'Stock delivered · ' . $number];
        }
        db()->prepare('INSERT INTO trade_order_event_lines (id, company_id, event_id, order_line_id, qty_milli, value_cents, stocked, movement_id) VALUES (?,?,?,?,?,?,?,?)')
            ->execute([new_id('oeline'), $companyId, $eventId, $lineId, $qty, $value, $item ? 1 : 0, $movement]);
        db()->prepare('UPDATE trade_order_lines SET done_milli=done_milli+?, done_value_cents=done_value_cents+? WHERE id=?')->execute([$qty, $value, $lineId]);
    }
    $entry = $journal ? tegh_r216_journal($user, $companyId, $date, $eventKind === 'receipt' ? 'order_receipt' : 'order_delivery', $eventId, ($eventKind === 'receipt' ? 'Goods received ' : 'Goods delivered ') . $number . ' · ' . $o['number'], $journal) : null;
    if ($entry) {
        db()->prepare('UPDATE trade_order_events SET journal_entry_id=? WHERE id=?')->execute([$entry, $eventId]);
        if ($moves && function_exists('tegh_r214_inv_link')) tegh_r214_inv_link($moves, $entry);
    }
    tegh_r216_refresh_status($companyId, (string)$o['id']);
    audit_event($user, $companyId, 'order.' . $eventKind . '_recorded', 'trade_order', (string)$o['id'], ['number' => $number, 'order' => $o['number'], 'date' => $date, 'lines' => count($raw), 'journalEntryId' => $entry]);
    return ['eventId' => $eventId, 'number' => $number, 'journalEntryId' => $entry];
}

function tegh_r216_reverse_event(array $user, array $company, string $eventId, array $input): array
{
    $companyId = (string)$company['id'];
    $q = db()->prepare('SELECT * FROM trade_order_events WHERE id=? AND company_id=? FOR UPDATE');
    $q->execute([$eventId, $companyId]);
    $e = $q->fetch(PDO::FETCH_ASSOC);
    if (!$e) fail('That receipt or delivery was not found.', 404, 'order_event_not_found');
    $o = tegh_r216_load($companyId, (string)$e['order_id'], true);
    tegh_r216_access($company, (string)$o['order_kind'], 'reverse');
    if ((string)$e['status'] !== 'posted') fail('This ' . $e['event_kind'] . ' is already reversed.', 409, 'order_event_reversed');
    $reason = clean_text($input['reason'] ?? '', 'Reason', 500);
    if (mb_strlen($reason) < 12) fail('Give a reason of at least 12 characters. It is kept with the audit record.', 422, 'order_reason_required');
    $date = safe_date($input['date'] ?? '', 'Reversal date');
    assert_not_future_date($date, 'Reversal date');
    if ($date < (string)$e['event_date']) fail('The reversal date must be on or after the ' . $e['event_kind'] . ' date (' . $e['event_date'] . ').', 422, 'order_event_date');
    $accrual = $e['journal_entry_id'] !== null || tegh_r216_accrual($company);
    assert_period_open($companyId, $date);
    $el = db()->prepare('SELECT * FROM trade_order_event_lines WHERE event_id=? ORDER BY id');
    $el->execute([$eventId]);
    $settings = function_exists('tegh_r214_inv_settings') ? tegh_r214_inv_settings($companyId) : null;
    $journal = [];
    $moves = [];
    foreach ($el->fetchAll(PDO::FETCH_ASSOC) as $x) {
        $lq = db()->prepare('SELECT * FROM trade_order_lines WHERE id=? FOR UPDATE');
        $lq->execute([(string)$x['order_line_id']]);
        $l = $lq->fetch(PDO::FETCH_ASSOC);
        if (!$l) fail('The original order line is missing. Ask support to inspect the order.', 409, 'order_line_missing');
        $free = (int)$l['done_milli'] - (int)$l['billed_milli'];
        // Clearing is pooled by order line, not earmarked per receipt. Reversing
        // a particular event after any pooled quantity is cleared can corrupt value.
        $used = db()->prepare("SELECT 1 FROM trade_order_links WHERE company_id=? AND order_line_id=? AND status='active' AND covered_milli>0 LIMIT 1");
        $used->execute([$companyId, (string)$x['order_line_id']]);
        if ($used->fetchColumn()) fail('Part of this order line has been invoiced against receipts or deliveries. Void the linked invoice before reversing a specific event.', 409, 'order_event_invoiced');
        if ((int)$x['qty_milli'] > $free) fail('"' . $l['description'] . '" from this ' . $e['event_kind'] . ' is already on an invoice. Void that invoice first, or record a credit or supplier note.', 409, 'order_event_invoiced');
        $value = (int)$x['value_cents'];
        if ((int)$x['stocked'] === 1 && $x['movement_id'] !== null) {
            $mq = db()->prepare('SELECT item_id, location_id FROM inventory_movements WHERE id=? AND company_id=?');
            $mq->execute([(string)$x['movement_id'], $companyId]);
            $original = $mq->fetch(PDO::FETCH_ASSOC);
            if (!$original || !$settings) fail('The original stock movement or inventory settings are missing.', 409, 'order_movement_missing');
            $item = tegh_r214_inv_item($companyId, (string)$original['item_id']);
            if ((string)$e['event_kind'] === 'receipt') {
                [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, (string)$original['location_id'], $date, 'void_return', (int)$x['qty_milli'], 'order_event_reversal', $eventId, (string)$x['order_line_id'], (string)$x['movement_id'], null, 'Receipt reversed: ' . $reason, (string)$x['movement_id']);
                $moves[] = $mid;
                $journal[] = [tegh_r216_account($companyId, 'grni'), $value, 'Receipt reversed · ' . $e['number']];
                $journal[] = [(string)$settings['inventory_account_id'], -$cost, 'Stock returned · ' . $e['number']];
                if ($cost !== $value) $journal[] = [tegh_r216_account($companyId, 'ppv'), $cost - $value, 'Cost difference on reversed receipt · ' . $e['number']];
            } else {
                $moves[] = tegh_r214_inv_in($user, $companyId, $item, (string)$original['location_id'], $date, 'void_return', (int)$x['qty_milli'], $value, 'order_event_reversal', $eventId, (string)$x['order_line_id'], (string)$x['movement_id'], null, 'Delivery reversed: ' . $reason);
                $journal[] = [(string)$settings['inventory_account_id'], $value, 'Stock back · ' . $e['number']];
                $journal[] = [tegh_r216_account($companyId, 'gdni'), -$value, 'Delivery reversed · ' . $e['number']];
            }
        } elseif ((string)$e['event_kind'] === 'receipt' && $value !== 0) {
            $journal[] = [tegh_r216_account($companyId, 'grni'), $value, 'Receipt reversed · ' . $e['number']];
            $journal[] = [(string)$l['account_id'], -$value, 'Receipt reversed · ' . $e['number']];
        }
        db()->prepare('UPDATE trade_order_lines SET done_milli=done_milli-?, done_value_cents=done_value_cents-? WHERE id=?')->execute([(int)$x['qty_milli'], $value, (string)$x['order_line_id']]);
    }
    $entry = $journal ? tegh_r216_journal($user, $companyId, $date, 'order_event_reversal', $eventId, 'Reversal of ' . $e['number'] . ' · ' . $o['number'] . ': ' . $reason, $journal) : null;
    if ($entry && $moves && function_exists('tegh_r214_inv_link')) tegh_r214_inv_link($moves, $entry);
    db()->prepare("UPDATE trade_order_events SET status='reversed', reversal_entry_id=?, reversal_date=?, reversal_reason=?, reversed_by=? WHERE id=?")->execute([$entry, $date, $reason, $user['id'], $eventId]);
    if ((string)$o['status'] === 'closed' && $o['closed_reason'] === null) db()->prepare("UPDATE trade_orders SET status='open' WHERE id=?")->execute([(string)$o['id']]);
    audit_event($user, $companyId, 'order.' . $e['event_kind'] . '_reversed', 'trade_order', (string)$o['id'], ['number' => $e['number'], 'date' => $date, 'reason' => $reason, 'journalEntryId' => $entry]);
    return ['eventId' => $eventId, 'reversalEntryId' => $entry];
}

/* ---------- invoices and vendor invoices from an order ---------- */

function tegh_r216_make_document(array $user, array $company, array $o, array $input): array
{
    $companyId = (string)$company['id'];
    // Lazy document storage must be prepared before a transaction (MySQL DDL implicitly commits).
    if ((string)$o['order_kind'] === 'purchase' && !r151_schema_ready()) fail('Itemized vendor invoices are unavailable.', 503, 'bill_lines_unavailable');
    return db_transaction_retry(static function () use ($user, $company, $companyId, $o, $input): array {
        $o = tegh_r216_load($companyId, (string)$o['id'], true);
        $kind = (string)$o['order_kind'];
        if ((string)$o['status'] !== 'open') fail('Only open orders can be invoiced. Confirm the order, or reopen it.', 409, 'order_not_open');
        $raw = $input['lines'] ?? null;
        if (!is_array($raw) || !array_is_list($raw) || !$raw || count($raw) > 100) fail('Choose at least one order line to invoice.', 422, 'order_doc_lines');
        $lines = [];
        foreach (tegh_r216_lines((string)$o['id'], true) as $l) $lines[(string)$l['id']] = $l;
        $docLines = [];
        $map = [];
        $settings = function_exists('tegh_r214_inv_settings') ? tegh_r214_inv_settings($companyId) : null;
        foreach ($raw as $i => $r) {
            if (!is_array($r)) fail('Each document line must be an object.', 422, 'order_doc_lines');
            $lineId = (string)($r['orderLineId'] ?? '');
            if (!isset($lines[$lineId])) fail('A line to invoice is not on the order.', 422, 'order_doc_lines');
            if (isset($map[$lineId])) fail('Each order line can appear once per document.', 422, 'order_doc_lines');
            $l = $lines[$lineId];
            $qty = tegh_r216_qty($r['quantity'] ?? null, '"' . $l['description'] . '" quantity');
            $left = (int)$l['qty_milli'] - (int)$l['billed_milli'] - tegh_r216_pending_qty($companyId, $lineId, $kind);
            if ($qty > $left) fail('"' . $l['description'] . '": ' . tegh_r216_qty_text($qty) . ' is more than the ' . tegh_r216_qty_text(max(0, $left)) . ' still to invoice (drafts included). Change the order first.', 409, 'order_doc_over');
            $unit = filter_var($kind === 'sales' ? $l['unit_price_cents'] : ($r['unitPriceCents'] ?? $l['unit_price_cents']), FILTER_VALIDATE_INT);
            if ($unit === false || $unit < 0 || $unit > 100000000000) fail('"' . $l['description'] . '" needs a price of zero or more.', 422, 'order_line_price');
            tegh_r216_amount($qty, (int)$unit);
            $map[$lineId] = count($docLines);
            $doc = ['description' => (string)$l['description'], 'productServiceId' => $l['product_service_id'], 'unitPriceCents' => (int)$unit];
            if ($l['tax_code_id']) $doc['taxCodeId'] = (string)$l['tax_code_id'];
            if ($kind === 'sales') {
                $doc['quantity'] = $qty / 1000;
                if ($l['account_id']) $doc['incomeAccountId'] = (string)$l['account_id'];
                if (array_key_exists('taxable', $r)) $doc['taxable'] = !empty($r['taxable']);
            } else {
                $doc['quantityMilli'] = $qty;
                $acct = $l['account_id'] ?: ($settings && tegh_r216_stock_item($companyId, $l['product_service_id'], false) ? (string)$settings['inventory_account_id'] : null);
                if (!$acct) fail('"' . $l['description'] . '" has no account. Edit the order line first.', 422, 'order_line_account');
                $doc['accountId'] = $acct;
                foreach (['applyGstHst', 'applyPst'] as $k) if (array_key_exists($k, $r)) $doc[$k] = !empty($r[$k]);
            }
            $docLines[] = $doc + ['orderLineId' => $lineId];
        }
        $issue = !empty($input['issue']);
        $ref = 'Order ' . $o['number'] . ((string)($o['reference'] ?? '') !== '' ? ' · ' . $o['reference'] : '');
        $date = safe_date($input[$kind === 'sales' ? 'issueDate' : 'billDate'] ?? '', 'Document date');
        if ($date < (string)$o['order_date']) fail('The document date cannot precede the order date.', 422, 'order_doc_date');
        $clean = array_map(static function (array $d): array { unset($d['orderLineId']); return $d; }, $docLines);
        if ($kind === 'sales') {
            $doc = create_invoice_record($user, $company, ['customerId' => (string)$o['party_id'], 'issueDate' => $input['issueDate'] ?? '', 'dueDate' => $input['dueDate'] ?? '', 'currency' => (string)$o['currency'], 'issue' => $issue,
                'message' => (string)($input['message'] ?? ''), 'purchaseOrder' => mb_substr((string)($o['reference'] ?: $o['number']), 0, 80), 'lines' => $clean] + (isset($input['exchangeRateMicros']) ? ['exchangeRateMicros' => $input['exchangeRateMicros']] : []) + (isset($input['templateId']) ? ['templateId' => $input['templateId']] : []), 'order');
            $docType = 'invoice';
        } else {
            $doc = create_bill_record($user, $company, ['vendorId' => (string)$o['party_id'], 'number' => $input['number'] ?? '', 'billDate' => $input['billDate'] ?? '', 'dueDate' => $input['dueDate'] ?? '', 'currency' => (string)$o['currency'], 'issue' => $issue,
                'taxEntryMode' => $input['taxEntryMode'] ?? 'exclusive', 'memo' => mb_substr(trim($ref . ' ' . (string)($input['memo'] ?? '')), 0, 500), 'lines' => $clean] + (isset($input['exchangeRateMicros']) ? ['exchangeRateMicros' => $input['exchangeRateMicros']] : []), 'order');
            $docType = 'bill';
        }
        $ins = db()->prepare('INSERT INTO trade_order_links (id, company_id, doc_type, doc_id, doc_sort_order, doc_line_id, order_id, order_line_id) VALUES (?,?,?,?,?,?,?,?)');
        $lineQ = db()->prepare($docType === 'invoice' ? 'SELECT id FROM invoice_lines WHERE invoice_id=? AND sort_order=?' : 'SELECT id FROM bill_lines WHERE bill_id=? AND sort_order=?');
        foreach ($docLines as $i => $d) {
            $lineQ->execute([(string)$doc['id'], $i]);
            $docLineId = $lineQ->fetchColumn();
            if (!$docLineId) fail('The new document line could not be linked to its order.', 409, 'order_doc_mismatch');
            $ins->execute([new_id('olink'), $companyId, $docType, (string)$doc['id'], $i, (string)$docLineId, (string)$o['id'], $d['orderLineId']]);
        }
        // Accrual documents are processed by the posting hook at commit; documents that post nothing now are processed here.
        if (!tegh_r216_accrual($company)) tegh_r216_process_doc($user, $companyId, $docType, (string)$doc['id']);
        audit_event($user, $companyId, 'order.' . $docType . '_created', 'trade_order', (string)$o['id'], ['order' => $o['number'], 'documentId' => (string)$doc['id'], 'documentNumber' => (string)$doc['number'], 'issued' => $issue, 'lines' => count($docLines)]);
        return ['documentType' => $docType, 'document' => $doc];
    });
}

/** Whether a document has order lineage that must be preserved. */
function tegh_r217_linked(string $companyId, string $docType, string $docId): bool
{
    if (!tegh_r216_ready()) return false;
    $q = db()->prepare("SELECT 1 FROM trade_order_links WHERE company_id=? AND doc_type=? AND doc_id=? AND status IN ('pending','active') LIMIT 1");
    $q->execute([$companyId, $docType, $docId]);
    return (bool)$q->fetchColumn();
}

function tegh_r217_assert_draft_edit(string $companyId, string $docType, string $docId): void
{
    if (tegh_r217_linked($companyId, $docType, $docId)) fail('This draft belongs to an order. Void or discard it and create a new draft from the order to change its financial details.', 409, 'order_draft_edit_blocked');
}

/** Called by add_journal_entry before the inventory hook, so the inventory step knows the quantities the order already moved. */
function tegh_r216_on_entry(array $user, string $companyId, string $sourceType, string $sourceId, ?string $reversalOfId): void
{
    if ($reversalOfId !== null || !tegh_r216_ready()) return;
    if ($sourceType === 'invoice_correction') {
        $q = db()->prepare("SELECT 1 FROM trade_order_links k JOIN invoice_revisions r ON r.invoice_id=k.doc_id AND r.company_id=k.company_id WHERE k.company_id=? AND k.doc_type='invoice' AND (r.id=? OR r.invoice_id=?) AND k.status IN ('pending','active') LIMIT 1");
        try { $q->execute([$companyId, $sourceId, $sourceId]); $hit = $q->fetchColumn(); } catch (Throwable $e) { $hit = false; }
        if ($hit) fail('This invoice was made from a sales order, so it cannot be corrected after issue. Void it with a reversing entry on a date, then invoice the order again.', 409, 'order_invoice_correction_blocked');
        return;
    }
    if (!in_array($sourceType, ['invoice', 'bill'], true)) return;
    $pdo = db();
    $run = static function () use ($user, $companyId, $sourceType, $sourceId): void { tegh_r216_process_doc($user, $companyId, $sourceType, $sourceId); };
    if ($pdo instanceof TeghPDO) $pdo->beforeCommit('orders:' . $sourceType . ':' . $sourceId, $run); else $run();
}

/** Quantity of a document line already moved by its order (the inventory step leaves it alone). */
function tegh_r216_covered(string $companyId, string $docType, string $docId, ?string $docLineId): int
{
    if ($docLineId === null || !tegh_r216_ready()) return 0;
    $q = db()->prepare("SELECT COALESCE(SUM(covered_milli),0) FROM trade_order_links WHERE company_id=? AND doc_type=? AND doc_id=? AND doc_line_id=? AND status='active'");
    $q->execute([$companyId, $docType, $docId, $docLineId]);
    return (int)$q->fetchColumn();
}

function tegh_r216_process_doc(array $user, string $companyId, string $docType, string $docId): void
{
    if (!tegh_r216_ready()) return;
    $links = db()->prepare("SELECT * FROM trade_order_links WHERE company_id=? AND doc_type=? AND doc_id=? AND status='pending' ORDER BY doc_sort_order FOR UPDATE");
    $links->execute([$companyId, $docType, $docId]);
    $pending = $links->fetchAll(PDO::FETCH_ASSOC);
    if (!$pending) return;
    $h = db()->prepare($docType === 'invoice' ? "SELECT id, number, issue_date doc_date, customer_id party_id, currency, status FROM invoices WHERE company_id=? AND id=? AND status IN ('sent','paid')" : "SELECT id, number, bill_date doc_date, vendor_id party_id, currency, status FROM bills WHERE company_id=? AND id=? AND status IN ('open','paid')");
    $h->execute([$companyId, $docId]);
    $doc = $h->fetch(PDO::FETCH_ASSOC);
    if (!$doc) return; // still a draft or awaiting approval
    $company = db()->prepare('SELECT * FROM companies WHERE id=?');
    $company->execute([$companyId]);
    $company = $company->fetch(PDO::FETCH_ASSOC);
    $accrual = tegh_r216_accrual($company);
    $settings = function_exists('tegh_r214_inv_settings') ? tegh_r214_inv_settings($companyId) : null;
    $journal = [];
    $done = [];
    $orders = [];
    foreach ($pending as $k) {
        $order = tegh_r216_load($companyId, (string)$k['order_id'], true);
        if ((string)$order['status'] !== 'open' || (string)$order['party_id'] !== (string)$doc['party_id'] || (string)$order['currency'] !== (string)$doc['currency'] || (string)$doc['doc_date'] < (string)$order['order_date']) fail('This document no longer matches an open order. Void or discard the draft and recreate it from the order.', 409, 'order_doc_mismatch');
        $dl = db()->prepare($docType === 'invoice'
            ? 'SELECT id, product_service_id, quantity_milli, 0 value_cents, NULL account_id FROM invoice_lines WHERE invoice_id=? AND sort_order=?'
            : 'SELECT id, product_service_id, quantity_milli, amount_cents+cost_tax_cents value_cents, account_id FROM bill_lines WHERE bill_id=? AND sort_order=? AND company_id=' . db()->quote($companyId));
        $dl->execute([$docId, (int)$k['doc_sort_order']]);
        $line = $dl->fetch(PDO::FETCH_ASSOC);
        $lq = db()->prepare('SELECT * FROM trade_order_lines WHERE id=? AND company_id=? FOR UPDATE');
        $lq->execute([(string)$k['order_line_id'], $companyId]);
        $ol = $lq->fetch(PDO::FETCH_ASSOC);
        if (!$line || !$ol || (string)$line['product_service_id'] !== (string)$ol['product_service_id'] || ($k['doc_line_id'] === null || (string)$k['doc_line_id'] !== (string)$line['id'])) fail('An order-linked line was changed or removed. Void or discard the draft and recreate it from the order.', 409, 'order_doc_mismatch');
        $q = (int)$line['quantity_milli'];
        if ($q <= 0 || $q > (int)$ol['qty_milli'] - (int)$ol['billed_milli']) fail('Posting would exceed the quantity ordered. Recreate the draft with the remaining quantity.', 409, 'order_doc_over');
        $avail = max(0, (int)$ol['done_milli'] - (int)$ol['billed_milli']);
        $c = min($q, $avail);
        $u = $q - $c;
        if ($c > 0) {
            $dates = db()->prepare("SELECT e.event_date FROM trade_order_event_lines el JOIN trade_order_events e ON e.id=el.event_id WHERE el.company_id=? AND el.order_line_id=? AND e.status='posted' ORDER BY e.event_date DESC LIMIT 1 FOR UPDATE");
            $dates->execute([$companyId, (string)$ol['id']]);
            $latest = $dates->fetchColumn();
            if ($latest && (string)$doc['doc_date'] < (string)$latest) fail('An invoice clearing receipts or deliveries cannot be dated before those events.', 409, 'order_doc_date');
        }
        $clearing = (int)$ol['done_value_cents'] - (int)$ol['billed_value_cents'];
        $cv = $c > 0 ? tegh_r216_part($clearing, $c, $avail) : 0;
        if ($accrual && $c > 0) {
            if ($docType === 'invoice') {
                if ($cv !== 0 && !$settings) fail('Inventory settings are missing for a delivered order line.', 409, 'order_movement_missing');
                if ($cv !== 0 && $settings) {
                    $journal[] = [(string)$settings['cogs_account_id'], $cv, 'Cost of goods sold · ' . $doc['number']];
                    $journal[] = [tegh_r216_account($companyId, 'gdni'), -$cv, 'Delivered goods invoiced · ' . $doc['number']];
                }
            } else {
                $v = (int)$line['value_cents'];
                $vc = tegh_r216_part($v, $c, $q);
                $stocked = tegh_r216_stock_item($companyId, $line['product_service_id'], false) !== null;
                $journal[] = [tegh_r216_account($companyId, 'grni'), $cv, 'Received goods invoiced · ' . $doc['number']];
                $journal[] = [(string)$line['account_id'], -$vc, 'Cleared against goods received · ' . $doc['number']];
                if ($vc !== $cv) $journal[] = [$stocked ? tegh_r216_account($companyId, 'ppv') : (string)$line['account_id'], $vc - $cv, 'Price difference to the order · ' . $doc['number']];
            }
        }
        db()->prepare('UPDATE trade_order_lines SET done_milli=done_milli+?, billed_milli=billed_milli+?, billed_value_cents=billed_value_cents+? WHERE id=?')->execute([$u, $q, $cv, (string)$ol['id']]);
        db()->prepare("UPDATE trade_order_links SET status='active', doc_line_id=?, covered_milli=?, direct_milli=?, cleared_value_cents=?, processed_at=UTC_TIMESTAMP() WHERE id=?")->execute([(string)$line['id'], $c, $u, $cv, (string)$k['id']]);
        $done[] = (string)$k['id'];
        $orders[(string)$k['order_id']] = true;
    }
    $entry = $journal ? tegh_r216_journal($user, $companyId, (string)$doc['doc_date'], 'order_link', $docId, ($docType === 'invoice' ? 'Sales order delivery invoiced · ' : 'Purchase order receipt invoiced · ') . $doc['number'], $journal) : null;
    if ($entry && $done) {
        $marks = implode(',', array_fill(0, count($done), '?'));
        db()->prepare("UPDATE trade_order_links SET journal_entry_id=? WHERE id IN ($marks)")->execute(array_merge([$entry], $done));
    }
    foreach (array_keys($orders) as $orderId) tegh_r216_refresh_status($companyId, $orderId);
}

/** Called by void_apply after the inventory step: the order clearing entry is reversed with the document and the quantities reopen. */
function tegh_r216_on_void(array $user, string $companyId, string $entityType, string $entityId, string $mode, string $voidDate): void
{
    if (!in_array($entityType, ['invoice', 'bill'], true) || !tegh_r216_ready()) return;
    $q = db()->prepare("SELECT * FROM trade_order_links WHERE company_id=? AND doc_type=? AND doc_id=? AND status IN ('active','pending') FOR UPDATE");
    $q->execute([$companyId, $entityType, $entityId]);
    $links = $q->fetchAll(PDO::FETCH_ASSOC);
    if (!$links) return;
    $entries = [];
    $orders = [];
    foreach ($links as $k) {
        if ((string)$k['status'] === 'active') {
            tegh_r216_load($companyId, (string)$k['order_id'], true);
            $q = db()->prepare('UPDATE trade_order_lines SET billed_milli=billed_milli-?, done_milli=done_milli-?, billed_value_cents=billed_value_cents-? WHERE id=? AND company_id=? AND billed_milli>=? AND done_milli>=? AND billed_value_cents>=?');
            $billed = (int)$k['covered_milli'] + (int)$k['direct_milli']; $direct = (int)$k['direct_milli']; $value = (int)$k['cleared_value_cents'];
            $q->execute([$billed, $direct, $value, (string)$k['order_line_id'], $companyId, $billed, $direct, $value]);
            if ($q->rowCount() !== 1) fail('The order line quantities or clearing values do not agree. Run the order check before voiding this document.', 409, 'order_void_inconsistent');
            if ($k['journal_entry_id']) $entries[(string)$k['journal_entry_id']] = true;
        }
        db()->prepare("UPDATE trade_order_links SET status='void' WHERE id=?")->execute([(string)$k['id']]);
        $orders[(string)$k['order_id']] = true;
    }
    foreach (array_keys($entries) as $entryId) {
        $e = db()->prepare("SELECT * FROM journal_entries WHERE id=? AND company_id=? AND status='posted'");
        $e->execute([$entryId, $companyId]);
        $row = $e->fetch(PDO::FETCH_ASSOC);
        if (!$row) fail('The order clearing journal is unavailable or already reversed. Run the order check.', 409, 'order_void_inconsistent');
        if ($mode === 'reverse_on_date') {
            if ($voidDate < (string)$row['entry_date']) fail('The void date cannot precede the order clearing entry.', 422, 'order_doc_date');
            $lq = db()->prepare('SELECT account_id, debit_cents, credit_cents, memo FROM journal_lines WHERE journal_entry_id=? ORDER BY id');
            $lq->execute([$entryId]);
            $lines = array_map(static fn(array $l): array => ['accountId' => (string)$l['account_id'], 'debitCents' => (int)$l['credit_cents'], 'creditCents' => (int)$l['debit_cents'], 'memo' => mb_substr('Void: ' . (string)($l['memo'] ?? ''), 0, 250)], $lq->fetchAll(PDO::FETCH_ASSOC));
            add_journal_entry($user, $companyId, $voidDate, 'order_link_void', $entityId . '-' . substr(new_id('v'), -8), 'Void of order clearing for ' . $entityType . ' on ' . $voidDate, $lines, $entryId);
        } else {
            assert_period_open($companyId, (string)$row['entry_date']);
            db()->prepare("UPDATE journal_entries SET status='reversed', voided_at=UTC_TIMESTAMP(), voided_by=? WHERE id=? AND company_id=? AND status='posted'")->execute([$user['id'], $entryId, $companyId]);
        }
    }
    foreach (array_keys($orders) as $orderId) {
        $o = tegh_r216_load($companyId, $orderId, true);
        if ((string)$o['status'] === 'closed') db()->prepare("UPDATE trade_orders SET status='open', closed_reason=NULL WHERE id=?")->execute([$orderId]);
    }
}

/** A voided document made from an order is not restored (the order quantities have reopened); invoice the order again. */
function tegh_r216_restore_blocked(string $companyId, string $entityType, string $entityId): void
{
    if (!in_array($entityType, ['invoice', 'bill'], true) || !tegh_r216_ready()) return;
    $q = db()->prepare("SELECT 1 FROM trade_order_links WHERE company_id=? AND doc_type=? AND doc_id=? AND status='void' LIMIT 1");
    $q->execute([$companyId, $entityType, $entityId]);
    if ($q->fetchColumn()) fail('This document was made from an order and its quantities went back to the order when it was voided. Create a new document from the order instead.', 409, 'order_restore_blocked');
}

/* ---------- order check ---------- */

function tegh_r216_check(array $company): array
{
    $companyId = (string)$company['id'];
    $out = [];
    foreach (['grni' => 'purchase', 'gdni' => 'sales'] as $key => $kind) {
        $q = db()->prepare("SELECT l.id, l.description, l.done_milli, l.billed_milli, l.done_value_cents-l.billed_value_cents open_value, o.number, o.id order_id FROM trade_order_lines l JOIN trade_orders o ON o.id=l.order_id WHERE o.company_id=? AND o.order_kind=? AND l.done_milli>l.billed_milli ORDER BY o.number, l.sort_order");
        $q->execute([$companyId, $kind]);
        $rows = $q->fetchAll(PDO::FETCH_ASSOC);
        $sub = array_sum(array_map(static fn(array $r): int => (int)$r['open_value'], $rows));
        $acct = db()->prepare('SELECT id FROM accounts WHERE company_id=? AND name=? LIMIT 1');
        $acct->execute([$companyId, $key === 'grni' ? 'Goods Received Not Invoiced' : 'Goods Delivered Not Invoiced']);
        $acctId = $acct->fetchColumn();
        $gl = 0;
        if ($acctId !== false) {
            $b = db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.status='posted' AND jl.account_id=?");
            $b->execute([$companyId, (string)$acctId]);
            $gl = (int)$b->fetchColumn();
            if ($key === 'grni') $gl = -$gl;
        }
        $out[$key] = ['ledgerCents' => $gl, 'ordersCents' => $sub, 'differenceCents' => $gl - $sub,
            'openCount' => count($rows), 'open' => array_map(static fn(array $r): array => ['order' => $r['number'], 'orderId' => $r['order_id'], 'description' => $r['description'], 'quantity' => ((int)$r['done_milli'] - (int)$r['billed_milli']) / 1000, 'valueCents' => (int)$r['open_value']], array_slice($rows, 0, 200))];
    }
    $out['status'] = $out['grni']['differenceCents'] === 0 && $out['gdni']['differenceCents'] === 0 ? 'ok' : 'difference';
    return $out;
}

/* ---------- routes ---------- */

function handle_orders_r216(string $rest): never
{
    $user = require_user();
    $company = require_company($user);
    $companyId = (string)$company['id'];
    $rest = trim($rest, '/');
    $parts = $rest === '' ? [] : explode('/', $rest);
    if (!tegh_r216_schema()) fail('Orders are unavailable on this database.', 503, 'orders_unavailable');
    if (request_method() === 'GET') {
        if ($rest === 'check') {
            $role = (string)($company['role'] ?? '');
            if (!company_role_can($role, 'reports.view') && !(company_role_can($role, 'bills.view') && company_role_can($role, 'invoices.view'))) fail('Your company role does not include this check.', 403, 'permission_forbidden');
            json_response(db_transaction_retry(static fn(): array => tegh_r216_check($company)));
        }
        if ($rest === 'options') {
            $kind = (string)($_GET['kind'] ?? 'sales');
            if (!in_array($kind, ['sales', 'purchase'], true)) fail('Choose sales or purchase orders.', 422, 'order_kind_invalid');
            tegh_r216_access($company, $kind, 'view');
            $party = db()->prepare($kind === 'sales' ? 'SELECT id, name FROM customers WHERE company_id=? AND active=1 ORDER BY name LIMIT 5000' : 'SELECT id, name, default_currency currency, default_expense_account_id accountId FROM vendors WHERE company_id=? AND active=1 ORDER BY name LIMIT 5000');
            $party->execute([$companyId]);
            $prod = db()->prepare('SELECT id, kind, code, name, description, unit_price_cents unitPriceCents FROM products_services WHERE company_id=? AND active=1 ORDER BY name LIMIT 5000');
            $prod->execute([$companyId]);
            $acct = db()->prepare("SELECT id, code, name, account_type type FROM accounts WHERE company_id=? AND active=1 AND is_control=0 AND account_type IN (" . ($kind === 'sales' ? "'income'" : "'expense','asset'") . ") ORDER BY code");
            $acct->execute([$companyId]);
            $cur = db()->prepare('SELECT currency_code FROM company_currencies WHERE company_id=? AND active=1 ORDER BY currency_code');
            $cur->execute([$companyId]);
            $tax = [];
            try { $t = db()->prepare("SELECT id, code, name FROM tax_codes WHERE company_id=? AND status='active' ORDER BY code"); $t->execute([$companyId]); $tax = $t->fetchAll(PDO::FETCH_ASSOC); } catch (Throwable $e) { $tax = []; }
            $money = tegh_r216_shows_money($company, $kind);
            $products = array_map(static function(array $p) use ($companyId, $money): array {
                $p['stocked'] = tegh_r216_stock_item($companyId, (string)$p['id'], false) !== null;
                if ($money) $p['unitPriceCents'] = (int)$p['unitPriceCents']; else unset($p['unitPriceCents']);
                return $p;
            }, $prod->fetchAll(PDO::FETCH_ASSOC));
            $parties = $party->fetchAll(PDO::FETCH_ASSOC);
            if (!$money) foreach ($parties as &$p) { unset($p['currency'], $p['accountId']); } unset($p);
            json_response(['parties' => $parties, 'products' => $products, 'accounts' => $money ? $acct->fetchAll(PDO::FETCH_ASSOC) : [], 'currencies' => $cur->fetchAll(PDO::FETCH_COLUMN), 'homeCurrency' => (string)$company['currency'], 'taxCodes' => $tax, 'today' => canadian_today()]);
        }
        if (count($parts) === 1) {
            $o = tegh_r216_load($companyId, $parts[0]);
            tegh_r216_access($company, (string)$o['order_kind'], 'view');
            json_response(['order' => tegh_r216_payload($company, $o)]);
        }
        $kind = (string)($_GET['kind'] ?? 'sales');
        if (!in_array($kind, ['sales', 'purchase'], true)) fail('Choose sales or purchase orders.', 422, 'order_kind_invalid');
        tegh_r216_access($company, $kind, 'view');
        if ($rest !== '') fail('Unknown order route.', 404, 'not_found');
        $status = (string)($_GET['status'] ?? '');
        if ($status !== '' && !in_array($status, TEGH_R216_STATUSES, true)) fail('Unknown order status.', 422, 'order_status_invalid');
        $sql = 'SELECT * FROM trade_orders WHERE company_id=? AND order_kind=?' . (in_array($status, TEGH_R216_STATUSES, true) ? ' AND status=?' : '') . ' ORDER BY order_date DESC, number DESC LIMIT 500';
        $q = db()->prepare($sql);
        $q->execute(in_array($status, TEGH_R216_STATUSES, true) ? [$companyId, $kind, $status] : [$companyId, $kind]);
        $orders = array_map(static fn(array $o): array => tegh_r216_payload($company, $o, false), $q->fetchAll(PDO::FETCH_ASSOC));
        json_response(['kind' => $kind, 'orders' => $orders, 'accrual' => tegh_r216_accrual($company), 'canWrite' => company_role_can((string)$company['role'], ($kind === 'sales' ? 'invoices' : 'bills') . '.write'),
            'canMove' => company_role_can((string)$company['role'], ($kind === 'sales' ? 'invoices' : 'bills') . '.write') || company_role_can((string)$company['role'], 'inventory.keep'),
            'canReverse' => company_role_can((string)$company['role'], ($kind === 'sales' ? 'invoices' : 'bills') . '.reverse'), 'showsMoney' => tegh_r216_shows_money($company, $kind), 'canCheck' => company_role_can((string)$company['role'], 'reports.view') || (company_role_can((string)$company['role'], 'bills.view') && company_role_can((string)$company['role'], 'invoices.view'))]);
    }
    require_method('POST');
    require_csrf();
    $input = request_json();
    if ($rest === '') {
        $kind = (string)($input['kind'] ?? '');
        if (!in_array($kind, ['sales', 'purchase'], true)) fail('Choose sales or purchase order.', 422, 'order_kind_invalid');
        tegh_r216_access($company, $kind, 'write');
        $v = tegh_r216_prepare($company, $kind, $input);
        $confirm = !empty($input['confirm']);
        $id = new_id('order');
        $number = db_transaction_retry(static function () use ($user, $companyId, $kind, $v, $confirm, $id): string {
            $number = tegh_r216_next_number($companyId, $kind, $kind === 'sales' ? 'SO' : 'PO');
            db()->prepare('INSERT INTO trade_orders (id, company_id, order_kind, number, party_id, order_date, expected_date, status, currency, reference, memo, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
                ->execute([$id, $companyId, $kind, $number, $v['partyId'], $v['orderDate'], $v['expectedDate'], $confirm ? 'open' : 'draft', $v['currency'], $v['reference'], $v['memo'], $user['id']]);
            tegh_r216_save_lines($companyId, $id, $v['lines'], true, $kind);
            audit_event($user, $companyId, 'order.created', 'trade_order', $id, ['kind' => $kind, 'number' => $number, 'status' => $confirm ? 'open' : 'draft', 'lines' => count($v['lines'])]);
            return $number;
        });
        json_response(['order' => tegh_r216_payload($company, tegh_r216_load($companyId, $id))], 201);
    }
    if (count($parts) === 3 && $parts[0] === 'events' && $parts[2] === 'reverse') {
        $r = db_transaction_retry(static fn(): array => tegh_r216_reverse_event($user, $company, $parts[1], $input));
        $e = db()->prepare('SELECT order_id FROM trade_order_events WHERE id=?');
        $e->execute([$parts[1]]);
        json_response($r + ['order' => tegh_r216_payload($company, tegh_r216_load($companyId, (string)$e->fetchColumn()))]);
    }
    if (count($parts) !== 2) fail('Unknown order action.', 404, 'not_found');
    [$orderId, $action] = $parts;
    $o = tegh_r216_load($companyId, $orderId);
    $kind = (string)$o['order_kind'];
    switch ($action) {
        case 'update':
            tegh_r216_access($company, $kind, 'write');
            if (!in_array((string)$o['status'], ['draft', 'open'], true)) fail('Closed and cancelled orders cannot be changed.', 409, 'order_not_editable');
            db_transaction_retry(static function () use ($user, $company, $companyId, $orderId, $kind, $input): void {
                $o = tegh_r216_load($companyId, $orderId, true);
                if (!in_array((string)$o['status'], ['draft','open'], true)) fail('Closed and cancelled orders cannot be changed.', 409, 'order_not_editable');
                $v = tegh_r216_prepare($company, $kind, $input, $o);
                $history = db()->prepare('SELECT 1 FROM trade_order_events WHERE company_id=? AND order_id=? LIMIT 1');
                $history->execute([$companyId,$orderId]);
                $locked = (bool)$history->fetchColumn();
                foreach (tegh_r216_lines($orderId, true) as $l) if ((int)$l['done_milli'] > 0 || (int)$l['billed_milli'] > 0 || tegh_r216_pending_qty($companyId, (string)$l['id'], $kind) > 0) { $locked = true; break; }
                if ($locked && ($v['partyId'] !== (string)$o['party_id'] || $v['currency'] !== (string)$o['currency'] || $v['orderDate'] !== (string)$o['order_date'])) fail('The order has activity or draft invoices, so its party, currency and order date cannot change.', 409, 'order_header_locked');
                db()->prepare('UPDATE trade_orders SET party_id=?, order_date=?, expected_date=?, currency=?, reference=?, memo=? WHERE id=? AND company_id=?')->execute([$v['partyId'], $v['orderDate'], $v['expectedDate'], $v['currency'], $v['reference'], $v['memo'], $orderId, $companyId]);
                tegh_r216_save_lines($companyId, $orderId, $v['lines'], (string)$o['status'] === 'draft', (string)$o['order_kind']);
                tegh_r216_refresh_status($companyId, $orderId);
                audit_event($user, $companyId, 'order.updated', 'trade_order', $orderId, ['number' => $o['number'], 'lines' => count($v['lines'])]);
            });
            break;
        case 'confirm':
            tegh_r216_access($company, $kind, 'write');
            if ((string)$o['status'] !== 'draft') fail('Only draft orders can be confirmed.', 409, 'order_not_draft');
            db_transaction_retry(static function () use ($user, $companyId, $orderId): void {
                $locked = tegh_r216_load($companyId, $orderId, true);
                if ((string)$locked['status'] !== 'draft') fail('Only draft orders can be confirmed.', 409, 'order_not_draft');
                db()->prepare("UPDATE trade_orders SET status='open' WHERE id=? AND company_id=? AND status='draft'")->execute([$orderId, $companyId]);
                audit_event($user, $companyId, 'order.confirmed', 'trade_order', $orderId, ['number' => $locked['number']]);
            });
            break;
        case 'cancel':
        case 'close':
            tegh_r216_access($company, $kind, 'write');
            $reason = clean_text($input['reason'] ?? '', 'Reason', 500);
            if (mb_strlen($reason) < 12) fail('Give a reason of at least 12 characters. It is kept with the audit record.', 422, 'order_reason_required');
            db_transaction_retry(static function () use ($user, $companyId, $orderId, $action, $reason, $kind): void {
                $o = tegh_r216_load($companyId, $orderId, true);
                $lines = tegh_r216_lines($orderId, true);
                $pending = false;
                foreach ($lines as $l) if (tegh_r216_pending_qty($companyId, (string)$l['id'], $kind) > 0) { $pending = true; break; }
                if ($pending) fail('A draft ' . ($kind === 'sales' ? 'invoice' : 'vendor invoice') . ' from this order is still open. Issue or delete it first.', 409, 'order_has_drafts');
                if ($action === 'cancel') {
                    if (!in_array((string)$o['status'], ['draft', 'open'], true)) fail('This order is already ' . $o['status'] . '.', 409, 'order_not_open');
                    foreach ($lines as $l) if ((int)$l['done_milli'] > 0 || (int)$l['billed_milli'] > 0) fail('Goods have moved or been invoiced on this order. Close it instead, so the history stays.', 409, 'order_has_activity');
                    db()->prepare("UPDATE trade_orders SET status='cancelled', closed_reason=? WHERE id=?")->execute([$reason, $orderId]);
                } else {
                    if ((string)$o['status'] !== 'open') fail('Only open orders can be closed.', 409, 'order_not_open');
                    foreach ($lines as $l) if ((int)$l['done_milli'] !== (int)$l['billed_milli']) fail('"' . $l['description'] . '" has ' . tegh_r216_qty_text(abs((int)$l['done_milli'] - (int)$l['billed_milli'])) . ($l['done_milli'] > $l['billed_milli'] ? ' received or delivered but not invoiced' : ' invoiced but not received or delivered') . '. Invoice it, or reverse the receipt or delivery, before closing.', 409, 'order_not_settled');
                    db()->prepare("UPDATE trade_orders SET status='closed', closed_reason=? WHERE id=?")->execute([$reason, $orderId]);
                }
                audit_event($user, $companyId, 'order.' . ($action === 'cancel' ? 'cancelled' : 'closed'), 'trade_order', $orderId, ['number' => $o['number'], 'reason' => $reason]);
            });
            break;
        case 'reopen':
            tegh_r216_access($company, $kind, 'write');
            if ((string)$o['status'] !== 'closed' || $o['closed_reason'] === null) fail('Only orders closed by hand can be reopened.', 409, 'order_not_closed');
            db_transaction_retry(static function () use ($user, $companyId, $orderId): void {
                $locked = tegh_r216_load($companyId, $orderId, true);
                if ((string)$locked['status'] !== 'closed' || $locked['closed_reason'] === null) fail('Only orders closed by hand can be reopened.', 409, 'order_not_closed');
                db()->prepare("UPDATE trade_orders SET status='open', closed_reason=NULL WHERE id=? AND company_id=?")->execute([$orderId, $companyId]);
                audit_event($user, $companyId, 'order.reopened', 'trade_order', $orderId, ['number' => $locked['number']]);
            });
            break;
        case 'receive':
        case 'deliver':
            if (($action === 'receive') !== ($kind === 'purchase')) fail($kind === 'sales' ? 'Sales orders are delivered, not received.' : 'Purchase orders are received, not delivered.', 422, 'order_action_invalid');
            tegh_r216_access($company, $kind, 'move');
            $r = db_transaction_retry(static fn(): array => tegh_r216_record_event($user, $company, tegh_r216_load($companyId, $orderId, true), $input));
            if (!tegh_r216_shows_money($company, $kind)) unset($r['journalEntryId']);
            json_response($r + ['order' => tegh_r216_payload($company, tegh_r216_load($companyId, $orderId))], 201);
        case 'invoice':
        case 'bill':
            if (($action === 'invoice') !== ($kind === 'sales')) fail($kind === 'sales' ? 'Sales orders are invoiced to the customer.' : 'Purchase orders get a vendor invoice.', 422, 'order_action_invalid');
            tegh_r216_access($company, $kind, 'write');
            $r = tegh_r216_make_document($user, $company, $o, $input);
            json_response($r + ['order' => tegh_r216_payload($company, tegh_r216_load($companyId, $orderId))], 201);
        default:
            fail('Unknown order action.', 404, 'not_found');
    }
    json_response(['order' => tegh_r216_payload($company, tegh_r216_load($companyId, $orderId))]);
}
