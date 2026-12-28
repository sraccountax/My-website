<?php
declare(strict_types=1);

/* R214: inventory (optional per company).

   Standards: IAS 2, ASPE 3031 and ASC 330. Inventory is carried at cost, and written down when net
   realisable value falls below cost. The cost formula is chosen when inventory is turned on:
     - weighted average (perpetual: the average is recalculated on every receipt);
     - FIFO (cost layers, oldest used first);
     - LIFO (cost layers, newest used first). Only for companies reporting under US GAAP (ASC 330).
       IFRS, ASPE and Ind AS prohibit it. LIFO companies get a LIFO reserve (FIFO value minus LIFO value).
   Costing is per item for the whole company; locations hold quantities only. Costs are computed in
   the order transactions are recorded.

   Postings (inside the same transaction as the document, through TeghPDO::beforeCommit):
     - vendor bill line of a stocked item: stock in at the line's home cost (including non-recoverable
       tax); the cost is moved from the bill line's account to Inventory;
     - customer invoice line: stock out; Dr Cost of Goods Sold, Cr Inventory. Short stock refuses the invoice;
     - customer credit note line: stock back at its original cost; Dr Inventory, Cr Cost of Goods Sold;
     - supplier credit or debit note line: stock out at its receipt cost; Dr the bill line's account, Cr Inventory;
     - void (reverse on a date only): the movements are reversed on the void date.
   Adjustments, count variances and write-downs go to their own expense accounts.

   Roles: the stock keeper records items, counts and transfers and sees quantities only; accounting
   (owner, admin) chooses the method, posts adjustments, variances and write-downs, and sees costs. */

const TEGH_R214_INV_REASONS = ['damage' => 'Damaged', 'shrinkage' => 'Shrinkage or theft', 'samples' => 'Samples and promotion', 'found' => 'Found stock', 'opening' => 'Opening stock', 'own_use' => 'Used by the business', 'other' => 'Other'];

/* ---------- schema ---------- */

function tegh_r214_framework_enum(): void
{
    try {
        $t = db()->query("SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='reporting_framework'")->fetchColumn();
        if ($t !== false && !str_contains((string)$t, 'us_gaap')) db()->exec("ALTER TABLE companies MODIFY reporting_framework ENUM('not_set','aspe','ifrs','us_gaap','other') NOT NULL DEFAULT 'not_set'");
    } catch (Throwable $e) {
        fail('US GAAP cannot be stored on this database yet. Ask the administrator to allow schema changes.', 503, 'framework_schema_unavailable');
    }
}

function tegh_r214_role_enum(): void
{
    if (db()->inTransaction()) return; // R228 V-59: a column change would commit the caller's transaction early
    foreach (['company_members' => 'owner', 'company_invitations' => 'editor'] as $table => $default) {
        if (!schema_table_exists($table)) continue;
        $t = db()->query("SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='$table' AND COLUMN_NAME='role'")->fetchColumn();
        if ($t !== false && str_starts_with((string)$t, 'enum(') && !str_contains((string)$t, 'stock_keeper')) db()->exec("ALTER TABLE $table MODIFY role ENUM('owner','admin','editor','viewer','stock_keeper') NOT NULL DEFAULT '$default'");
    }
}

function tegh_r214_inv_schema(): bool
{
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        $defs = [
            'inventory_settings' => "CREATE TABLE IF NOT EXISTS inventory_settings (
 company_id VARCHAR(64) NOT NULL PRIMARY KEY,
 enabled TINYINT(1) NOT NULL DEFAULT 0,
 cost_method ENUM('weighted_average','fifo','lifo') NOT NULL DEFAULT 'weighted_average',
 framework VARCHAR(20) NOT NULL DEFAULT 'not_set',
 inventory_account_id VARCHAR(64) NULL,
 cogs_account_id VARCHAR(64) NULL,
 adjustment_account_id VARCHAR(64) NULL,
 writedown_account_id VARCHAR(64) NULL,
 default_location_id VARCHAR(64) NULL,
 updated_by VARCHAR(64) NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT inventory_settings_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            'inventory_locations' => "CREATE TABLE IF NOT EXISTS inventory_locations (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 name VARCHAR(120) NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY inventory_locations_name_uq (company_id, name),
 CONSTRAINT inventory_locations_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            'inventory_items' => "CREATE TABLE IF NOT EXISTS inventory_items (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 product_service_id VARCHAR(64) NOT NULL,
 tracked TINYINT(1) NOT NULL DEFAULT 1,
 unit VARCHAR(20) NOT NULL DEFAULT 'each',
 reorder_level_milli BIGINT NOT NULL DEFAULT 0,
 qty_milli BIGINT NOT NULL DEFAULT 0,
 value_cents BIGINT NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY inventory_items_product_uq (company_id, product_service_id),
 CONSTRAINT inventory_items_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
 CONSTRAINT inventory_items_product_fk FOREIGN KEY (product_service_id) REFERENCES products_services(id),
 CONSTRAINT inventory_items_values_ck CHECK (qty_milli >= 0 AND value_cents >= 0 AND reorder_level_milli >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            'inventory_movements' => "CREATE TABLE IF NOT EXISTS inventory_movements (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 item_id VARCHAR(64) NOT NULL,
 location_id VARCHAR(64) NOT NULL,
 movement_date DATE NOT NULL,
 seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE,
 kind VARCHAR(30) NOT NULL,
 qty_milli BIGINT NOT NULL,
 value_cents BIGINT NOT NULL,
 source_type VARCHAR(40) NOT NULL,
 source_id VARCHAR(64) NOT NULL,
 source_line_id VARCHAR(64) NULL,
 related_movement_id VARCHAR(64) NULL,
 reason_code VARCHAR(30) NULL,
 memo VARCHAR(500) NULL,
 journal_entry_id VARCHAR(64) NULL,
 created_by VARCHAR(64) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY inventory_movements_item_idx (company_id, item_id, movement_date),
 KEY inventory_movements_source_idx (company_id, source_type, source_id),
 KEY inventory_movements_line_idx (company_id, source_line_id),
 CONSTRAINT inventory_movements_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
 CONSTRAINT inventory_movements_item_fk FOREIGN KEY (item_id) REFERENCES inventory_items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            'inventory_layers' => "CREATE TABLE IF NOT EXISTS inventory_layers (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 item_id VARCHAR(64) NOT NULL,
 movement_id VARCHAR(64) NOT NULL,
 layer_date DATE NOT NULL,
 seq BIGINT NOT NULL,
 qty_milli BIGINT NOT NULL,
 remaining_milli BIGINT NOT NULL,
 remaining_value_cents BIGINT NOT NULL,
 KEY inventory_layers_item_idx (company_id, item_id, remaining_milli, seq),
 CONSTRAINT inventory_layers_item_fk FOREIGN KEY (item_id) REFERENCES inventory_items(id),
 CONSTRAINT inventory_layers_values_ck CHECK (remaining_milli >= 0 AND remaining_value_cents >= 0 AND remaining_milli <= qty_milli)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
            'inventory_counts' => "CREATE TABLE IF NOT EXISTS inventory_counts (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 location_id VARCHAR(64) NOT NULL,
 count_date DATE NOT NULL,
 status ENUM('submitted','posted','cancelled') NOT NULL DEFAULT 'submitted',
 lines_json LONGTEXT NOT NULL,
 counted_by VARCHAR(64) NOT NULL,
 posted_by VARCHAR(64) NULL,
 posted_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY inventory_counts_company_idx (company_id, status, count_date),
 CONSTRAINT inventory_counts_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        ];
        foreach ($defs as $table => $sql) if (!schema_table_exists($table)) db()->exec($sql);
        $ready = true;
        foreach (array_keys($defs) as $table) $ready = $ready && schema_table_exists($table);
    } catch (Throwable $e) {
        $ready = false;
    }
    return $ready;
}

/* ---------- settings and access ---------- */

function tegh_r214_inv_settings(string $companyId, bool $refresh = false): ?array
{
    static $cache = [];
    if (!$refresh && array_key_exists($companyId, $cache)) return $cache[$companyId];
    if (!schema_table_exists('inventory_settings')) return $cache[$companyId] = null;
    $q = db()->prepare('SELECT * FROM inventory_settings WHERE company_id=?');
    $q->execute([$companyId]);
    return $cache[$companyId] = ($q->fetch(PDO::FETCH_ASSOC) ?: null);
}

function tegh_r214_inv_enabled(string $companyId): bool
{
    $s = tegh_r214_inv_settings($companyId);
    return $s !== null && (int)$s['enabled'] === 1;
}

/** 'accounting' (sees costs, posts), 'keeper' (quantities only) or null. */
function tegh_r214_inv_access(array $company): ?string
{
    $role = (string)($company['role'] ?? '');
    if (company_role_can($role, 'inventory.account')) return 'accounting';
    if (company_role_can($role, 'inventory.keep')) return 'keeper';
    return null;
}

function tegh_r214_inv_require(array $company, string $need): string
{
    $access = tegh_r214_inv_access($company);
    if ($access === null || ($need === 'accounting' && $access !== 'accounting')) fail($need === 'accounting' ? 'Only the Company Owner or a Company Admin can do this inventory step.' : 'Your company role does not include inventory.', 403, 'permission_forbidden');
    return $access;
}

/** R223: what each inventory account is for, so an account found by its code is used only when it fits (India 6000 is Salaries and Wages). */
function tegh_r214_inv_account_fits(string $code, string $accountName, string $accountType, string $wantType): bool
{
    if ($accountType !== $wantType) return false;
    $n = mb_strtolower($accountName);
    $pattern = ['1400' => '/inventor|stock/', '6000' => '/cost of (sales|goods)|cogs|cost of revenue/', '6010' => '/inventor|stock|shrink|adjust/', '6020' => '/inventor|stock|write.?down|obsolete/'][$code] ?? '/./';
    return (bool)preg_match($pattern, $n);
}

function tegh_r214_inv_account(string $companyId, string $code, string $name, string $type, ?string $gifi): string
{
    $q = db()->prepare('SELECT id, name, account_type FROM accounts WHERE company_id=? AND code=?');
    $q->execute([$companyId, $code]);
    $row = $q->fetch(PDO::FETCH_ASSOC);
    if ($row && tegh_r214_inv_account_fits($code, (string)$row['name'], (string)$row['account_type'], $type)) return (string)$row['id'];
    // R223: the code is taken by an account for something else. Use an existing account named for this purpose, or add one on the next free code.
    $q = db()->prepare('SELECT id, code, name, account_type FROM accounts WHERE company_id=? AND account_type=? AND active=1 ORDER BY code');
    $q->execute([$companyId, $type]);
    $all = $q->fetchAll(PDO::FETCH_ASSOC);
    foreach ($all as $a) if (mb_strtolower(trim((string)$a['name'])) === mb_strtolower($name)) return (string)$a['id'];
    if (in_array($code, ['1400', '6000'], true)) foreach ($all as $a) if (tegh_r214_inv_account_fits($code, (string)$a['name'], (string)$a['account_type'], $type)) return (string)$a['id'];
    if ($row) {
        $taken = db()->prepare('SELECT code FROM accounts WHERE company_id=?'); $taken->execute([$companyId]);
        $used = array_flip(array_map('strval', $taken->fetchAll(PDO::FETCH_COLUMN)));
        $n = (int)$code; do { $n += 1; } while (isset($used[(string)$n]) && $n < (int)$code + 990);
        $code = (string)$n;
    }
    $id = new_id('account');
    db()->prepare('INSERT INTO accounts (id, company_id, code, name, description, account_type, normal_balance, is_control, gifi_code) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
        ->execute([$id, $companyId, $code, $name, 'Created when inventory was turned on.', $type, $type === 'asset' || $type === 'expense' ? 'debit' : 'credit', $gifi]);
    return $id;
}

function tegh_r214_inv_default_location(string $companyId): string
{
    $s = tegh_r214_inv_settings($companyId);
    if ($s && $s['default_location_id']) return (string)$s['default_location_id'];
    fail('Inventory has no default location. Turn inventory on first.', 409, 'inventory_not_enabled');
}

/* ---------- costing engine ---------- */

function tegh_r214_inv_item_for_product(string $companyId, ?string $productId, bool $lock = true): ?array
{
    if (!$productId) return null;
    $q = db()->prepare('SELECT * FROM inventory_items WHERE company_id=? AND product_service_id=? AND tracked=1' . ($lock ? ' FOR UPDATE' : ''));
    $q->execute([$companyId, $productId]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

function tegh_r214_inv_item(string $companyId, string $itemId): array
{
    $q = db()->prepare('SELECT i.*, ps.name, ps.code FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id WHERE i.company_id=? AND i.id=? FOR UPDATE');
    $q->execute([$companyId, $itemId]);
    $row = $q->fetch(PDO::FETCH_ASSOC);
    if (!$row) fail('Choose a stocked item.', 404, 'inventory_item_not_found');
    return $row;
}

function tegh_r214_inv_location_qty(string $companyId, string $itemId, string $locationId): int
{
    $q = db()->prepare('SELECT COALESCE(SUM(qty_milli),0) FROM inventory_movements WHERE company_id=? AND item_id=? AND location_id=?');
    $q->execute([$companyId, $itemId, $locationId]);
    return (int)$q->fetchColumn();
}

function tegh_r214_inv_insert_movement(array $user, string $companyId, array $item, string $locationId, string $date, string $kind, int $qty, int $value, string $sourceType, string $sourceId, ?string $lineId, ?string $related = null, ?string $reason = null, ?string $memo = null): string
{
    $id = new_id('invmove');
    db()->prepare('INSERT INTO inventory_movements (id,company_id,item_id,location_id,movement_date,kind,qty_milli,value_cents,source_type,source_id,source_line_id,related_movement_id,reason_code,memo,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$id, $companyId, $item['id'], $locationId, $date, $kind, $qty, $value, $sourceType, $sourceId, $lineId, $related, $reason, $memo !== null ? mb_substr($memo, 0, 500) : null, $user['id']]);
    db()->prepare('UPDATE inventory_items SET qty_milli=qty_milli+?, value_cents=value_cents+? WHERE id=? AND company_id=?')->execute([$qty, $value, $item['id'], $companyId]);
    return $id;
}

/** Stock in at a known value. Returns the movement id. */
function tegh_r214_inv_in(array $user, string $companyId, array $item, string $locationId, string $date, string $kind, int $qty, int $value, string $sourceType, string $sourceId, ?string $lineId = null, ?string $related = null, ?string $reason = null, ?string $memo = null): string
{
    if ($qty <= 0 || $value < 0) fail('Stock received must have a positive quantity and a cost of zero or more.', 422, 'inventory_quantity_invalid');
    $id = tegh_r214_inv_insert_movement($user, $companyId, $item, $locationId, $date, $kind, $qty, $value, $sourceType, $sourceId, $lineId, $related, $reason, $memo);
    $method = (string)(tegh_r214_inv_settings($companyId)['cost_method'] ?? 'weighted_average');
    if ($method !== 'weighted_average') {
        $seq = db()->prepare('SELECT seq FROM inventory_movements WHERE id=?');
        $seq->execute([$id]);
        db()->prepare('INSERT INTO inventory_layers (id,company_id,item_id,movement_id,layer_date,seq,qty_milli,remaining_milli,remaining_value_cents) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([new_id('invlayer'), $companyId, $item['id'], $id, $date, (int)$seq->fetchColumn(), $qty, $qty, $value]);
    }
    return $id;
}

/** Round a non-negative proportional cost, half up, without overflowing an integer product. */
function tegh_r217_inventory_share(int $value, int $part, int $whole): int
{
    if ($value < 0 || $part < 0 || $whole <= 0 || $part > $whole) fail('Inventory cost allocation is inconsistent.', 409, 'inventory_cost_inconsistent');
    if ($part === $whole) return $value;
    if ($part === 0 || $value === 0) return 0;
    $base = intdiv($value, $whole) * $part;
    $r = $value % $whole;
    // Multiply the remainder by part as quotient/remainder pairs; neither
    // addition nor doubling ever exceeds the signed integer limit.
    $q = 0; $rem = 0; $bq = 0; $br = $r; $n = $part;
    while ($n > 0) {
        if ($n % 2 === 1) {
            $q += $bq;
            if ($rem >= $whole - $br) { $rem -= $whole - $br; $q++; } else $rem += $br;
        }
        $n = intdiv($n, 2);
        if ($n === 0) break;
        $bq *= 2;
        if ($br >= $whole - $br) { $br -= $whole - $br; $bq++; } else $br += $br;
    }
    return $base + $q + ($rem >= $whole - $rem ? 1 : 0);
}

/** Cost of taking $qty out under the company's method; consumes layers. Returns the cost (positive cents). */
function tegh_r214_inv_consume(string $companyId, array $item, int $qty, ?string $preferMovementId = null): int
{
    $fresh = db()->prepare('SELECT qty_milli, value_cents FROM inventory_items WHERE id=? FOR UPDATE');
    $fresh->execute([$item['id']]);
    [$onHand, $value] = array_map('intval', $fresh->fetch(PDO::FETCH_NUM));
    if ($qty > $onHand) fail('Not enough stock of ' . ($item['name'] ?? 'this item') . ': ' . rtrim(rtrim(number_format($onHand / 1000, 3, '.', ''), '0'), '.') . ' on hand, ' . rtrim(rtrim(number_format($qty / 1000, 3, '.', ''), '0'), '.') . ' needed. Record the purchase or a count first.', 409, 'inventory_insufficient_stock');
    $method = (string)(tegh_r214_inv_settings($companyId)['cost_method'] ?? 'weighted_average');
    if ($method === 'weighted_average') return tegh_r217_inventory_share($value, $qty, $onHand);
    $order = $method === 'lifo' ? 'DESC' : 'ASC';
    $layers = db()->prepare("SELECT * FROM inventory_layers WHERE company_id=? AND item_id=? AND remaining_milli>0 ORDER BY " . ($preferMovementId !== null ? 'movement_id=? DESC, ' : '') . "seq $order FOR UPDATE");
    $layers->execute($preferMovementId !== null ? [$companyId, $item['id'], $preferMovementId] : [$companyId, $item['id']]);
    $need = $qty;
    $cost = 0;
    foreach ($layers->fetchAll(PDO::FETCH_ASSOC) as $l) {
        if ($need <= 0) break;
        $take = min($need, (int)$l['remaining_milli']);
        $part = tegh_r217_inventory_share((int)$l['remaining_value_cents'], $take, (int)$l['remaining_milli']);
        db()->prepare('UPDATE inventory_layers SET remaining_milli=remaining_milli-?, remaining_value_cents=remaining_value_cents-? WHERE id=?')->execute([$take, $part, $l['id']]);
        $cost += $part;
        $need -= $take;
    }
    if ($need > 0) fail('The cost layers do not cover the stock on hand. Run the inventory check.', 409, 'inventory_layers_inconsistent');
    return $cost;
}

/** Stock out. Returns [movementId, cost]. */
function tegh_r214_inv_out(array $user, string $companyId, array $item, string $locationId, string $date, string $kind, int $qty, string $sourceType, string $sourceId, ?string $lineId = null, ?string $related = null, ?string $reason = null, ?string $memo = null, ?string $preferMovementId = null): array
{
    if ($qty <= 0) fail('Enter a positive quantity.', 422, 'inventory_quantity_invalid');
    $atLocation = tegh_r214_inv_location_qty($companyId, (string)$item['id'], $locationId);
    if ($qty > $atLocation) fail('Not enough stock of ' . ($item['name'] ?? 'this item') . ' at this location (' . rtrim(rtrim(number_format($atLocation / 1000, 3, '.', ''), '0'), '.') . ' there). Transfer it first.', 409, 'inventory_insufficient_stock');
    $cost = tegh_r214_inv_consume($companyId, $item, $qty, $preferMovementId);
    $id = tegh_r214_inv_insert_movement($user, $companyId, $item, $locationId, $date, $kind, -$qty, -$cost, $sourceType, $sourceId, $lineId, $related, $reason, $memo);
    return [$id, $cost];
}

function tegh_r214_inv_journal(array $user, string $companyId, string $date, string $sourceType, string $sourceId, string $memo, array $lines): ?string
{
    $by = [];
    foreach ($lines as [$account, $amount, $lineMemo]) {
        if ($amount === 0) continue;
        $by[] = ['accountId' => $account, 'debitCents' => $amount > 0 ? $amount : 0, 'creditCents' => $amount < 0 ? -$amount : 0, 'memo' => $lineMemo];
    }
    if (count($by) < 2) return null;
    return add_journal_entry($user, $companyId, $date, $sourceType, $sourceId, $memo, $by);
}

function tegh_r214_inv_link(array $ids, ?string $entry): void
{
    if (!$entry || !$ids) return;
    $marks = implode(',', array_fill(0, count($ids), '?'));
    db()->prepare("UPDATE inventory_movements SET journal_entry_id=? WHERE id IN ($marks)")->execute(array_merge([$entry], $ids));
}

/* ---------- document hooks ---------- */

/** Called by add_journal_entry for every new entry. Queues the stock movements of a posted document. */
function tegh_r214_inv_on_entry(array $user, string $companyId, string $sourceType, string $sourceId, ?string $reversalOfId): void
{
    if ($reversalOfId !== null || !in_array($sourceType, ['invoice', 'bill', 'accounting_note', 'invoice_correction'], true)) return;
    if (!tegh_r214_inv_enabled($companyId)) return;
    $pdo = db();
    if (!$pdo instanceof TeghPDO) return;
    $pdo->beforeCommit('inventory:' . $sourceType . ':' . $sourceId, static function () use ($user, $companyId, $sourceType, $sourceId): void {
        tegh_r214_inv_process($user, $companyId, $sourceType, $sourceId);
    });
}

function tegh_r214_inv_has_movements(string $companyId, string $sourceType, string $sourceId): bool
{
    $q = db()->prepare('SELECT 1 FROM inventory_movements WHERE company_id=? AND source_type=? AND source_id=? LIMIT 1');
    $q->execute([$companyId, $sourceType, $sourceId]);
    return (bool)$q->fetchColumn();
}

function tegh_r214_inv_process(array $user, string $companyId, string $sourceType, string $sourceId): void
{
    $s = tegh_r214_inv_settings($companyId);
    if (!$s || (int)$s['enabled'] !== 1) return;
    $loc = (string)$s['default_location_id'];
    if ($sourceType === 'invoice_correction') {
        $q = db()->prepare('SELECT invoice_id FROM invoice_revisions WHERE company_id=? AND (id=? OR invoice_id=?) LIMIT 1');
        try { $q->execute([$companyId, $sourceId, $sourceId]); $inv = $q->fetchColumn(); } catch (Throwable $e) { $inv = false; }
        if ($inv !== false && tegh_r214_inv_has_movements($companyId, 'invoice', (string)$inv)) fail('This invoice moved stock, so it cannot be corrected after issue. Void it with a reversing entry on a date, then issue a new invoice.', 409, 'inventory_invoice_correction_blocked');
        return;
    }
    if ($sourceType === 'invoice') {
        if (tegh_r214_inv_has_movements($companyId, 'invoice', $sourceId)) {
            fail('This invoice moved stock, so it cannot be corrected after issue. Void it with a reversing entry on a date, then issue a new invoice.', 409, 'inventory_invoice_correction_blocked');
        }
        $h = db()->prepare("SELECT * FROM invoices WHERE company_id=? AND id=? AND status IN ('sent','paid')");
        $h->execute([$companyId, $sourceId]);
        $inv = $h->fetch(PDO::FETCH_ASSOC);
        if (!$inv) return;
        $lines = db()->prepare('SELECT id, product_service_id, quantity_milli, description FROM invoice_lines WHERE invoice_id=? AND product_service_id IS NOT NULL ORDER BY sort_order, id');
        $lines->execute([$sourceId]);
        $ids = [];
        $total = 0;
        foreach ($lines->fetchAll(PDO::FETCH_ASSOC) as $l) {
            $item = tegh_r214_inv_item_for_product($companyId, (string)$l['product_service_id']);
            // R216: quantity already delivered on a sales order left stock with the delivery.
            $out = (int)$l['quantity_milli'] - (function_exists('tegh_r216_covered') ? tegh_r216_covered($companyId, 'invoice', $sourceId, (string)$l['id']) : 0);
            if (!$item || $out <= 0) continue;
            $item['name'] = (string)$l['description'];
            [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, $loc, (string)$inv['issue_date'], 'sale', $out, 'invoice', $sourceId, (string)$l['id']);
            $ids[] = $mid;
            $total += $cost;
        }
        if ($ids) tegh_r214_inv_link($ids, tegh_r214_inv_journal($user, $companyId, (string)$inv['issue_date'], 'inventory_issue', $sourceId, 'Cost of goods sold · invoice ' . $inv['number'], [
            [(string)$s['cogs_account_id'], $total, 'Cost of goods sold · ' . $inv['number']], [(string)$s['inventory_account_id'], -$total, 'Inventory out · ' . $inv['number']]]));
        return;
    }
    if ($sourceType === 'bill') {
        if (tegh_r214_inv_has_movements($companyId, 'bill', $sourceId)) return;
        $h = db()->prepare("SELECT * FROM bills WHERE company_id=? AND id=? AND status IN ('open','paid')");
        $h->execute([$companyId, $sourceId]);
        $bill = $h->fetch(PDO::FETCH_ASSOC);
        if (!$bill) return;
        $rows = [];
        if (schema_table_exists('bill_lines')) {
            $q = db()->prepare('SELECT id, product_service_id, quantity_milli, amount_cents, cost_tax_cents, account_id, description FROM bill_lines WHERE company_id=? AND bill_id=? AND product_service_id IS NOT NULL ORDER BY sort_order, id');
            $q->execute([$companyId, $sourceId]);
            $rows = $q->fetchAll(PDO::FETCH_ASSOC);
        }
        if (!$rows && $bill['product_service_id']) $rows[] = ['id' => null, 'product_service_id' => $bill['product_service_id'], 'quantity_milli' => $bill['quantity_milli'], 'amount_cents' => $bill['subtotal_cents'], 'cost_tax_cents' => 0, 'account_id' => $bill['category_account_id'], 'description' => $bill['memo']];
        $journal = [];
        $ids = [];
        foreach ($rows as $l) {
            $item = tegh_r214_inv_item_for_product($companyId, (string)$l['product_service_id']);
            if (!$item || (int)$l['quantity_milli'] <= 0) continue;
            $value = (int)$l['amount_cents'] + (int)$l['cost_tax_cents'];
            // R216: quantity already received on a purchase order entered stock with the receipt; only the rest comes in here.
            $qtyIn = (int)$l['quantity_milli'];
            $covered = $l['id'] !== null && function_exists('tegh_r216_covered') ? tegh_r216_covered($companyId, 'bill', $sourceId, (string)$l['id']) : 0;
            if ($covered > 0) { $value -= tegh_r216_part($value, $covered, $qtyIn); $qtyIn -= $covered; }
            if ($qtyIn <= 0) continue;
            $ids[] = tegh_r214_inv_in($user, $companyId, $item, $loc, (string)$bill['bill_date'], 'purchase', $qtyIn, $value, 'bill', $sourceId, $l['id'] !== null ? (string)$l['id'] : null);
            if ((string)$l['account_id'] !== (string)$s['inventory_account_id']) {
                $journal[] = [(string)$s['inventory_account_id'], $value, 'Inventory in · ' . $bill['number']];
                $journal[] = [(string)$l['account_id'], -$value, 'Moved to inventory · ' . $bill['number']];
            }
        }
        if ($ids) tegh_r214_inv_link($ids, tegh_r214_inv_journal($user, $companyId, (string)$bill['bill_date'], 'inventory_receipt', $sourceId, 'Stock received · vendor invoice ' . $bill['number'], $journal));
        return;
    }
    // Credit and debit notes with item lines.
    if (tegh_r214_inv_has_movements($companyId, 'accounting_note', $sourceId) || !schema_table_exists('accounting_note_lines')) return;
    $h = db()->prepare("SELECT * FROM accounting_notes WHERE company_id=? AND id=? AND status='posted'");
    $h->execute([$companyId, $sourceId]);
    $note = $h->fetch(PDO::FETCH_ASSOC);
    if (!$note || !in_array((string)$note['note_kind'], ['customer_credit', 'vendor_credit', 'vendor_debit'], true)) return;
    $q = db()->prepare('SELECT id, source_line_id, product_service_id, quantity_milli FROM accounting_note_lines WHERE company_id=? AND note_id=? AND product_service_id IS NOT NULL ORDER BY sort_order, id');
    $q->execute([$companyId, $sourceId]);
    $journal = [];
    $ids = [];
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $l) {
        $item = tegh_r214_inv_item_for_product($companyId, (string)$l['product_service_id']);
        if (!$item || (int)$l['quantity_milli'] <= 0) continue;
        $qty = (int)$l['quantity_milli'];
        // A receipt or delivery is keyed by order line, not invoice line; the
        // existing note-return logic cannot reconstruct its cost allocation.
        if (function_exists('tegh_r216_covered') && in_array((string)($note['source_type'] ?? ''), ['invoice','bill'], true) && tegh_r216_covered($companyId, (string)$note['source_type'], (string)$note['source_id'], (string)$l['source_line_id']) > 0) fail('This stock return includes quantity moved on an order. Void/reverse the order document and its original receipt or delivery as appropriate; itemized notes cannot safely return that stock yet.', 409, 'order_stock_note_unsupported');
        $orig = db()->prepare('SELECT id, qty_milli, value_cents FROM inventory_movements WHERE company_id=? AND source_line_id=? AND item_id=? ORDER BY seq LIMIT 1');
        $orig->execute([$companyId, (string)$l['source_line_id'], $item['id']]);
        $o = $orig->fetch(PDO::FETCH_ASSOC);
        if ((string)$note['note_kind'] === 'customer_credit') {
            if (!$o) continue; // the original sale did not move stock
            $value = intdiv(abs((int)$o['value_cents']) * $qty * 2 + abs((int)$o['qty_milli']), abs((int)$o['qty_milli']) * 2);
            $ids[] = tegh_r214_inv_in($user, $companyId, $item, $loc, (string)$note['note_date'], 'customer_return', $qty, $value, 'accounting_note', $sourceId, (string)$l['id'], (string)$o['id']);
            $journal[] = [(string)$s['inventory_account_id'], $value, 'Inventory back · ' . $note['number']];
            $journal[] = [(string)$s['cogs_account_id'], -$value, 'Cost of goods returned · ' . $note['number']];
        } else {
            if (!$o) continue;
            [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, $loc, (string)$note['note_date'], 'supplier_return', $qty, 'accounting_note', $sourceId, (string)$l['id'], (string)$o['id'], null, null, (string)$o['id']);
            $ids[] = $mid;
            // The note itself credits the bill line's account at the note price; the stock leaves at its cost.
            $acct = db()->prepare('SELECT account_id FROM bill_lines WHERE company_id=? AND id=?');
            $acct->execute([$companyId, (string)$l['source_line_id']]);
            $lineAccount = (string)($acct->fetchColumn() ?: $s['inventory_account_id']);
            if ($lineAccount !== (string)$s['inventory_account_id']) {
                $journal[] = [$lineAccount, $cost, 'Stock returned to supplier · ' . $note['number']];
                $journal[] = [(string)$s['inventory_account_id'], -$cost, 'Inventory out · ' . $note['number']];
            }
        }
    }
    if ($ids) tegh_r214_inv_link($ids, tegh_r214_inv_journal($user, $companyId, (string)$note['note_date'], 'inventory_return', $sourceId, 'Stock return · ' . $note['number'], $journal));
}

/** Called by void_apply before it changes the books. */
function tegh_r214_inv_on_void(array $user, string $companyId, string $entityType, string $entityId, string $mode, string $voidDate): void
{
    if (!in_array($entityType, ['invoice', 'bill'], true) || !schema_table_exists('inventory_movements')) return;
    if (!tegh_r214_inv_has_movements($companyId, $entityType, $entityId)) return;
    if ($mode !== 'reverse_on_date') fail('This document moved stock. Void it with a reversing entry on a date, so the stock and its cost are reversed in order.', 409, 'inventory_void_mode_required');
    $s = tegh_r214_inv_settings($companyId);
    $q = db()->prepare('SELECT m.*, ps.name FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id JOIN products_services ps ON ps.id=i.product_service_id WHERE m.company_id=? AND m.source_type=? AND m.source_id=? ORDER BY m.seq');
    $q->execute([$companyId, $entityType, $entityId]);
    $journal = [];
    $ids = [];
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $m) {
        $item = tegh_r214_inv_item($companyId, (string)$m['item_id']);
        if ($entityType === 'invoice') {
            $value = -(int)$m['value_cents'];
            $ids[] = tegh_r214_inv_in($user, $companyId, $item, (string)$m['location_id'], $voidDate, 'void_return', -(int)$m['qty_milli'], $value, 'void', $entityId, $m['source_line_id'], (string)$m['id']);
            $journal[] = [(string)$s['inventory_account_id'], $value, 'Inventory back · void'];
            $journal[] = [(string)$s['cogs_account_id'], -$value, 'Cost of goods sold reversed · void'];
        } else {
            [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, (string)$m['location_id'], $voidDate, 'void_return', (int)$m['qty_milli'], 'void', $entityId, $m['source_line_id'], (string)$m['id'], null, null, (string)$m['id']);
            $ids[] = $mid;
            $acct = $m['source_line_id'] ? db()->prepare('SELECT account_id FROM bill_lines WHERE company_id=? AND id=?') : null;
            if ($acct) $acct->execute([$companyId, (string)$m['source_line_id']]);
            $lineAccount = (string)(($acct ? $acct->fetchColumn() : false) ?: db()->query('SELECT category_account_id FROM bills WHERE id=' . db()->quote($entityId))->fetchColumn());
            // The bill reversal credits the line account at the bill value; any difference to the stock cost goes to cost of goods sold.
            $billValue = (int)$m['value_cents'];
            if ($lineAccount !== (string)$s['inventory_account_id']) {
                $journal[] = [$lineAccount, $billValue, 'Stock returned · void'];
                $journal[] = [(string)$s['inventory_account_id'], -$cost, 'Inventory out · void'];
            } else {
                // The original bill reversal already credits Inventory by the
                // direct receipt value. Only the difference to actual cost remains.
                $journal[] = [(string)$s['inventory_account_id'], $billValue - $cost, 'Inventory cost difference · void'];
            }
            if ($billValue !== $cost) $journal[] = [(string)$s['cogs_account_id'], $cost - $billValue, 'Cost difference on returned stock'];
        }
    }
    tegh_r214_inv_link($ids, tegh_r214_inv_journal($user, $companyId, $voidDate, 'inventory_void', $entityId, 'Stock reversal for void of ' . $entityType, $journal));
}
