<?php
declare(strict_types=1);

/* R214: inventory API. See inventory_r214.php for the accounting rules. */

/** R220: name the standard that applies to this company (an accountant in Germany need not read about ASPE or Ind AS). */
function tegh_r220_lifo_standard(string $framework, array $company): string
{
    if (function_exists('in3_is_india') && in3_is_india($company)) return 'Ind AS 2';
    $named = ['ifrs' => 'IFRS (IAS 2)', 'aspe' => 'ASPE (Section 3031)'][$framework] ?? null;
    if ($named !== null) return $named;
    $country = function_exists('tegh_country_code') ? tegh_country_code((string)($company['country'] ?? '')) : '';
    return $country === 'CA' ? 'IFRS (IAS 2) or ASPE (Section 3031)' : 'IFRS (IAS 2)';
}

function tegh_r214_inv_qty(mixed $v, string $label = 'Quantity', bool $allowZero = false): int
{
    if (!is_numeric($v)) fail('Enter a number for ' . strtolower($label) . '.', 422, 'inventory_quantity_invalid');
    $milli = (int)round((float)$v * 1000);
    if ($milli < 0 || (!$allowZero && $milli === 0) || $milli > 999_999_999_999) fail($label . ' must be ' . ($allowZero ? 'zero or more' : 'more than zero') . '.', 422, 'inventory_quantity_invalid');
    return $milli;
}

function tegh_r214_inv_location(string $companyId, string $id): array
{
    $q = db()->prepare('SELECT * FROM inventory_locations WHERE company_id=? AND id=? AND active=1');
    $q->execute([$companyId, $id]);
    $row = $q->fetch(PDO::FETCH_ASSOC);
    if (!$row) fail('Choose an active location.', 404, 'inventory_location_not_found');
    return $row;
}

function tegh_r214_inv_require_enabled(string $companyId): array
{
    $s = tegh_r214_inv_settings($companyId, true);
    if (!$s || (int)$s['enabled'] !== 1) fail('Inventory is off for this company. The Company Owner or a Company Admin can turn it on in Inventory › Inventory Settings.', 409, 'inventory_not_enabled');
    return $s;
}

/** Inventory value by method and the LIFO reserve: FIFO value of the same quantity minus the carrying value. */
function tegh_r214_inv_fifo_value(string $companyId, string $itemId, int $qty, ?string $asOf = null): int
{
    if ($qty <= 0) return 0;
    $q = db()->prepare("SELECT qty_milli, value_cents FROM inventory_movements WHERE company_id=? AND item_id=? AND qty_milli>0 AND value_cents>0" . ($asOf ? ' AND movement_date<=?' : '') . ' ORDER BY movement_date DESC, seq DESC');
    $q->execute($asOf ? [$companyId, $itemId, $asOf] : [$companyId, $itemId]);
    $need = $qty; $value = 0;
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $m) {
        if ($need <= 0) break;
        $take = min($need, (int)$m['qty_milli']);
        $value += $take === (int)$m['qty_milli'] ? (int)$m['value_cents'] : intdiv((int)$m['value_cents'] * $take * 2 + (int)$m['qty_milli'], (int)$m['qty_milli'] * 2);
        $need -= $take;
    }
    return $value;
}

function tegh_r214_inv_workspace(array $company, string $access): array
{
    $companyId = (string)$company['id'];
    $s = tegh_r214_inv_settings($companyId, true);
    $framework = (string)($company['reporting_framework'] ?? 'not_set');
    $out = [
        'access' => $access,
        'enabled' => $s !== null && (int)$s['enabled'] === 1,
        'method' => $s['cost_method'] ?? null,
        'framework' => $framework,
        'lifoAllowed' => $framework === 'us_gaap',
        'lifoReason' => $framework === 'us_gaap' ? 'LIFO is allowed under US GAAP (ASC 330). A company that uses LIFO for US tax must also use it in its financial statements.' : 'LIFO is not allowed under ' . tegh_r220_lifo_standard($framework, $company) . '. It is offered only to companies reporting under US GAAP.',
        'accountingBasis' => (string)$company['accounting_basis'],
        'reasons' => TEGH_R214_INV_REASONS,
        'locations' => [], 'items' => [], 'products' => [], 'counts' => [], 'movements' => [],
    ];
    if ($access === 'accounting' && $s) {
        $acc = db()->prepare('SELECT id, code, name FROM accounts WHERE company_id=? AND id IN (?,?,?,?)');
        $acc->execute([$companyId, $s['inventory_account_id'], $s['cogs_account_id'], $s['adjustment_account_id'], $s['writedown_account_id']]);
        $names = [];
        foreach ($acc->fetchAll(PDO::FETCH_ASSOC) as $a) $names[$a['id']] = $a['code'] . ' ' . $a['name'];
        $out['accounts'] = ['inventory' => $names[$s['inventory_account_id']] ?? null, 'cogs' => $names[$s['cogs_account_id']] ?? null, 'adjustments' => $names[$s['adjustment_account_id']] ?? null, 'writedowns' => $names[$s['writedown_account_id']] ?? null];
    }
    if (!schema_table_exists('inventory_items')) return $out;
    $l = db()->prepare('SELECT id, name FROM inventory_locations WHERE company_id=? AND active=1 ORDER BY name');
    $l->execute([$companyId]);
    $out['locations'] = $l->fetchAll(PDO::FETCH_ASSOC);
    $byLoc = db()->prepare('SELECT item_id, location_id, SUM(qty_milli) q, MAX(movement_date) last_date FROM inventory_movements WHERE company_id=? GROUP BY item_id, location_id');
    $byLoc->execute([$companyId]);
    $loc = [];
    foreach ($byLoc->fetchAll(PDO::FETCH_ASSOC) as $r) $loc[$r['item_id']][$r['location_id']] = (int)$r['q'] / 1000;
    $lastSale = db()->prepare("SELECT item_id, MAX(movement_date) d FROM inventory_movements WHERE company_id=? AND kind='sale' GROUP BY item_id");
    $lastSale->execute([$companyId]);
    $sold = array_column($lastSale->fetchAll(PDO::FETCH_ASSOC), 'd', 'item_id');
    $i = db()->prepare('SELECT i.*, ps.code, ps.name FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id WHERE i.company_id=? ORDER BY ps.name');
    $i->execute([$companyId]);
    foreach ($i->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $row = ['id' => $r['id'], 'productServiceId' => $r['product_service_id'], 'code' => $r['code'], 'name' => $r['name'], 'tracked' => (bool)$r['tracked'], 'unit' => $r['unit'],
            'quantity' => (int)$r['qty_milli'] / 1000, 'reorderLevel' => (int)$r['reorder_level_milli'] / 1000, 'belowReorder' => (int)$r['reorder_level_milli'] > 0 && (int)$r['qty_milli'] <= (int)$r['reorder_level_milli'],
            'byLocation' => $loc[$r['id']] ?? new stdClass(), 'lastSaleDate' => $sold[$r['id']] ?? null];
        if ($access === 'accounting') {
            $row['valueCents'] = (int)$r['value_cents'];
            $row['unitCostCents'] = (int)$r['qty_milli'] > 0 ? intdiv((int)$r['value_cents'] * 1000 * 2 + (int)$r['qty_milli'], (int)$r['qty_milli'] * 2) : null;
            if (($s['cost_method'] ?? '') === 'lifo') $row['lifoReserveCents'] = tegh_r214_inv_fifo_value($companyId, (string)$r['id'], (int)$r['qty_milli']) - (int)$r['value_cents'];
        }
        $out['items'][] = $row;
    }
    $p = db()->prepare("SELECT ps.id, ps.code, ps.name FROM products_services ps LEFT JOIN inventory_items i ON i.product_service_id=ps.id AND i.company_id=ps.company_id WHERE ps.company_id=? AND ps.kind='product' AND ps.active=1 AND i.id IS NULL ORDER BY ps.name LIMIT 500");
    $p->execute([$companyId]);
    $out['products'] = $p->fetchAll(PDO::FETCH_ASSOC);
    $c = db()->prepare('SELECT c.id, c.count_date, c.status, c.location_id, c.lines_json, l.name location FROM inventory_counts c JOIN inventory_locations l ON l.id=c.location_id WHERE c.company_id=? ORDER BY c.count_date DESC, c.created_at DESC LIMIT 50');
    $c->execute([$companyId]);
    foreach ($c->fetchAll(PDO::FETCH_ASSOC) as $r) $out['counts'][] = ['id' => $r['id'], 'date' => $r['count_date'], 'status' => $r['status'], 'locationId' => $r['location_id'], 'location' => $r['location'], 'lines' => json_decode((string)$r['lines_json'], true) ?: []];
    $m = db()->prepare('SELECT m.movement_date, m.kind, m.qty_milli, m.value_cents, m.source_type, m.reason_code, m.memo, ps.name item, l.name location FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id JOIN products_services ps ON ps.id=i.product_service_id JOIN inventory_locations l ON l.id=m.location_id WHERE m.company_id=? ORDER BY m.seq DESC LIMIT 100');
    $m->execute([$companyId]);
    foreach ($m->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $row = ['date' => $r['movement_date'], 'kind' => $r['kind'], 'item' => $r['item'], 'location' => $r['location'], 'quantity' => (int)$r['qty_milli'] / 1000, 'source' => $r['source_type'], 'reason' => $r['reason_code'], 'memo' => $r['memo']];
        if ($access === 'accounting') $row['valueCents'] = (int)$r['value_cents'];
        $out['movements'][] = $row;
    }
    return $out;
}

function handle_inventory_r214(string $rest): never
{
    $user = require_user();
    $company = require_company($user);
    $companyId = (string)$company['id'];
    $rest = trim($rest, '/');
    $access = tegh_r214_inv_require($company, 'keeper');
    if (request_method() === 'GET') {
        tegh_r214_inv_schema();
        if ($rest === 'check') { tegh_r214_inv_require($company, 'accounting'); json_response(tegh_r214_inv_check($company)); }
        json_response(tegh_r214_inv_workspace($company, $access));
    }
    require_method('POST');
    require_csrf();
    $input = request_json();
    if (!tegh_r214_inv_schema()) fail('Inventory is unavailable on this database.', 503, 'inventory_unavailable');

    if ($rest === 'settings') {
        tegh_r214_inv_require($company, 'accounting');
        $enable = !empty($input['enabled']);
        $method = (string)($input['method'] ?? 'weighted_average');
        if (!in_array($method, ['weighted_average', 'fifo', 'lifo'], true)) fail('Choose weighted average, FIFO or LIFO.', 422, 'inventory_method_invalid');
        $framework = (string)($company['reporting_framework'] ?? 'not_set');
        // R223: a change to US GAAP asked for here is saved only after every check below passes, with the settings, in one transaction.
        $frameworkBefore = $framework;
        if (($input['reportingFramework'] ?? '') === 'us_gaap' && $framework !== 'us_gaap') { tegh_r214_framework_enum(); $framework = 'us_gaap'; }
        if ($method === 'lifo' && $framework !== 'us_gaap') fail('LIFO is not allowed under ' . tegh_r220_lifo_standard($framework, $company) . '. It is available only to a company reporting under US GAAP. Set the reporting framework to US GAAP first if that is how this company reports.', 422, 'inventory_lifo_not_permitted');
        if ($enable && (string)$company['accounting_basis'] !== 'accrual') fail('Inventory needs the accrual basis, so cost of goods sold is matched with each sale.', 422, 'inventory_requires_accrual');
        $current = tegh_r214_inv_settings($companyId, true);
        $stock = db()->prepare('SELECT COALESCE(SUM(qty_milli),0), COALESCE(SUM(value_cents),0) FROM inventory_items WHERE company_id=?');
        $stock->execute([$companyId]);
        [$onHand, $onValue] = array_map('intval', $stock->fetch(PDO::FETCH_NUM));
        if ($current && (int)$current['enabled'] === 1 && $current['cost_method'] !== $method) {
            $reason = trim((string)($input['changeReason'] ?? ''));
            if ($onHand !== 0 || $onValue !== 0) fail('The cost method can only change when no stock is on hand. A change of cost formula is a change in accounting policy (IAS 8, ASPE 1506, ASC 250): count the stock out, change the method, then bring it back in at cost.', 409, 'inventory_method_change_blocked');
            if (mb_strlen($reason) < 12) fail('Give the reason for changing the cost method (at least 12 characters). It is kept as a record of the accounting policy change.', 422, 'inventory_method_reason_required');
        }
        if (!$enable && $current && (int)$current['enabled'] === 1 && ($onHand !== 0 || $onValue !== 0)) fail('Inventory can only be turned off when no stock is on hand.', 409, 'inventory_disable_blocked');
        db_transaction_retry(static function () use ($user, $companyId, $enable, $method, $framework, $frameworkBefore, $current, $input): void {
            if ($framework !== $frameworkBefore) {
                db()->prepare("UPDATE companies SET reporting_framework=? WHERE id=?")->execute([$framework, $companyId]);
                audit_event($user, $companyId, 'company.reporting_framework_changed', 'company', $companyId, ['from' => $frameworkBefore, 'to' => $framework, 'via' => 'inventory settings']);
            }
            $inv = tegh_r214_inv_account($companyId, '1400', 'Inventory', 'asset', '1121');
            $cogs = tegh_r214_inv_account($companyId, '6000', 'Cost of Sales', 'expense', '8518');
            $adj = tegh_r214_inv_account($companyId, '6010', 'Inventory Adjustments and Shrinkage', 'expense', '8518');
            $wd = tegh_r214_inv_account($companyId, '6020', 'Inventory Write-downs', 'expense', '8518');
            // R223: settings saved earlier may point cost of sales (or an adjustment account) at an account for something else, such as
            // India's 6000 Salaries and Wages. Those are moved to the right accounts for future postings; the change is in the audit trail.
            $repointed = [];
            if ($current) foreach (['cogs_account_id' => ['6000', &$cogs], 'adjustment_account_id' => ['6010', &$adj], 'writedown_account_id' => ['6020', &$wd]] as $col => $spec) {
                $q = db()->prepare('SELECT name, account_type FROM accounts WHERE company_id=? AND id=?'); $q->execute([$companyId, (string)($current[$col] ?? '')]); $a = $q->fetch(PDO::FETCH_ASSOC);
                if ($a && tegh_r214_inv_account_fits($spec[0], (string)$a['name'], (string)$a['account_type'], 'expense')) $spec[1] = (string)$current[$col];
                elseif ($a) $repointed[$col] = ['from' => (string)$current[$col], 'fromName' => (string)$a['name'], 'to' => $spec[1]];
            }
            $loc = $current['default_location_id'] ?? null;
            if (!$loc) {
                $loc = new_id('invloc');
                db()->prepare('INSERT INTO inventory_locations (id, company_id, name) VALUES (?,?,?)')->execute([$loc, $companyId, 'Main']);
            }
            db()->prepare('INSERT INTO inventory_settings (company_id, enabled, cost_method, framework, inventory_account_id, cogs_account_id, adjustment_account_id, writedown_account_id, default_location_id, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), cost_method=VALUES(cost_method), framework=VALUES(framework), cogs_account_id=VALUES(cogs_account_id), adjustment_account_id=VALUES(adjustment_account_id), writedown_account_id=VALUES(writedown_account_id), updated_by=VALUES(updated_by)')
                ->execute([$companyId, $enable ? 1 : 0, $method, $framework, $inv, $cogs, $adj, $wd, $loc, $user['id']]);
            audit_event($user, $companyId, 'inventory.settings_changed', 'company', $companyId, ['enabled' => $enable, 'method' => $method, 'previousMethod' => $current['cost_method'] ?? null, 'framework' => $framework, 'reason' => (string)($input['changeReason'] ?? ''), 'accountsMoved' => $repointed ?: null]);
        });
        tegh_r214_inv_settings($companyId, true);
        tegh_r214_role_enum();
        json_response(tegh_r214_inv_workspace(require_company($user), 'accounting'));
    }

    $s = tegh_r214_inv_require_enabled($companyId);
    $date = static fn(string $key = 'date'): string => (function () use ($input, $key): string { $d = safe_date($input[$key] ?? '', 'Date'); assert_not_future_date($d, 'Date'); return $d; })();

    if ($rest === 'items') {
        $productId = clean_text($input['productServiceId'] ?? '', 'Product', 64);
        $p = db()->prepare("SELECT id, kind FROM products_services WHERE company_id=? AND id=?");
        $p->execute([$companyId, $productId]);
        $prod = $p->fetch(PDO::FETCH_ASSOC);
        if (!$prod || $prod['kind'] !== 'product') fail('Choose a product (not a service).', 422, 'inventory_product_invalid');
        $tracked = !array_key_exists('tracked', $input) || !empty($input['tracked']);
        $reorder = tegh_r214_inv_qty($input['reorderLevel'] ?? 0, 'Reorder level', true);
        $unit = mb_substr(trim((string)($input['unit'] ?? 'each')) ?: 'each', 0, 20);
        db_transaction_retry(static function () use ($user, $companyId, $productId, $tracked, $reorder, $unit): void {
            $q = db()->prepare('SELECT * FROM inventory_items WHERE company_id=? AND product_service_id=? FOR UPDATE');
            $q->execute([$companyId, $productId]);
            $row = $q->fetch(PDO::FETCH_ASSOC);
            if ($row) {
                if (!$tracked && ((int)$row['qty_milli'] !== 0 || (int)$row['value_cents'] !== 0)) fail('Stop tracking an item only when none is on hand.', 409, 'inventory_untrack_blocked');
                db()->prepare('UPDATE inventory_items SET tracked=?, reorder_level_milli=?, unit=? WHERE id=?')->execute([$tracked ? 1 : 0, $reorder, $unit, $row['id']]);
            } else {
                db()->prepare('INSERT INTO inventory_items (id, company_id, product_service_id, tracked, unit, reorder_level_milli) VALUES (?,?,?,?,?,?)')->execute([new_id('invitem'), $companyId, $productId, $tracked ? 1 : 0, $unit, $reorder]);
            }
            audit_event($user, $companyId, 'inventory.item_saved', 'product_service', $productId, ['tracked' => $tracked, 'reorderLevelMilli' => $reorder, 'unit' => $unit]);
        });
        json_response(tegh_r214_inv_workspace($company, $access));
    }
    if ($rest === 'locations') {
        $name = clean_text($input['name'] ?? '', 'Location name', 120);
        try { db()->prepare('INSERT INTO inventory_locations (id, company_id, name) VALUES (?,?,?)')->execute([new_id('invloc'), $companyId, $name]); }
        catch (PDOException $e) { if ((string)$e->getCode() === '23000') fail('A location with that name already exists.', 409, 'inventory_location_exists'); throw $e; }
        audit_event($user, $companyId, 'inventory.location_created', 'company', $companyId, ['name' => $name]);
        json_response(tegh_r214_inv_workspace($company, $access));
    }
    if ($rest === 'transfers') {
        $d = $date();
        $itemId = clean_text($input['itemId'] ?? '', 'Item', 64);
        $from = tegh_r214_inv_location($companyId, clean_text($input['fromLocationId'] ?? '', 'From location', 64));
        $to = tegh_r214_inv_location($companyId, clean_text($input['toLocationId'] ?? '', 'To location', 64));
        if ($from['id'] === $to['id']) fail('Choose two different locations.', 422, 'inventory_transfer_same_location');
        $qty = tegh_r214_inv_qty($input['quantity'] ?? 0);
        db_transaction_retry(static function () use ($user, $companyId, $itemId, $from, $to, $qty, $d): void {
            $item = tegh_r214_inv_item($companyId, $itemId);
            if ($qty > tegh_r214_inv_location_qty($companyId, $itemId, (string)$from['id'])) fail('Not enough stock at ' . $from['name'] . ' to transfer.', 409, 'inventory_insufficient_stock');
            $id = new_id('invxfer');
            $out = tegh_r214_inv_insert_movement($user, $companyId, $item, (string)$from['id'], $d, 'transfer_out', -$qty, 0, 'transfer', $id, null);
            tegh_r214_inv_insert_movement($user, $companyId, $item, (string)$to['id'], $d, 'transfer_in', $qty, 0, 'transfer', $id, null, $out);
            audit_event($user, $companyId, 'inventory.transferred', 'inventory_item', $itemId, ['from' => $from['name'], 'to' => $to['name'], 'qtyMilli' => $qty, 'date' => $d]);
        });
        json_response(tegh_r214_inv_workspace($company, $access));
    }
    if ($rest === 'counts') {
        $d = $date();
        $loc = tegh_r214_inv_location($companyId, clean_text($input['locationId'] ?? '', 'Location', 64));
        $raw = $input['lines'] ?? null;
        if (!is_array($raw) || !array_is_list($raw) || !$raw || count($raw) > 1000) fail('Enter between 1 and 1,000 counted items.', 422, 'inventory_count_lines_invalid');
        $lines = [];
        foreach ($raw as $l) {
            $itemId = clean_text($l['itemId'] ?? '', 'Item', 64);
            $item = db()->prepare('SELECT i.id, ps.name FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id WHERE i.company_id=? AND i.id=? AND i.tracked=1');
            $item->execute([$companyId, $itemId]);
            $it = $item->fetch(PDO::FETCH_ASSOC);
            if (!$it) fail('A counted item is not tracked.', 422, 'inventory_item_not_found');
            $lines[] = ['itemId' => $itemId, 'item' => $it['name'], 'countedMilli' => tegh_r214_inv_qty($l['counted'] ?? null, 'Counted quantity', true), 'systemMilli' => tegh_r214_inv_location_qty($companyId, $itemId, (string)$loc['id'])];
        }
        $id = new_id('invcount');
        db()->prepare('INSERT INTO inventory_counts (id, company_id, location_id, count_date, lines_json, counted_by) VALUES (?,?,?,?,?,?)')->execute([$id, $companyId, $loc['id'], $d, json_encode($lines, JSON_THROW_ON_ERROR), $user['id']]);
        audit_event($user, $companyId, 'inventory.count_submitted', 'inventory_count', $id, ['location' => $loc['name'], 'date' => $d, 'lines' => count($lines)]);
        json_response(['countId' => $id] + tegh_r214_inv_workspace($company, $access), 201);
    }

    // Everything below changes inventory values and the ledger.
    tegh_r214_inv_require($company, 'accounting');
    if ($rest === 'counts/post') {
        $countId = clean_text($input['countId'] ?? '', 'Count', 64);
        $result = db_transaction_retry(static function () use ($user, $companyId, $countId, $s): array {
            $q = db()->prepare("SELECT * FROM inventory_counts WHERE company_id=? AND id=? FOR UPDATE");
            $q->execute([$companyId, $countId]);
            $count = $q->fetch(PDO::FETCH_ASSOC);
            if (!$count || $count['status'] !== 'submitted') fail('This count is not waiting to be posted.', 409, 'inventory_count_unavailable');
            $journal = []; $ids = []; $posted = [];
            foreach (json_decode((string)$count['lines_json'], true) ?: [] as $l) {
                $item = tegh_r214_inv_item($companyId, (string)$l['itemId']);
                $system = tegh_r214_inv_location_qty($companyId, (string)$item['id'], (string)$count['location_id']);
                $variance = (int)$l['countedMilli'] - $system;
                if ($variance === 0) continue;
                if ($variance < 0) {
                    [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, (string)$count['location_id'], (string)$count['count_date'], 'count_variance', -$variance, 'inventory_count', $countId, null, null, 'shrinkage', 'Count shortage');
                    $journal[] = [(string)$s['adjustment_account_id'], $cost, 'Count shortage · ' . $item['name']];
                    $journal[] = [(string)$s['inventory_account_id'], -$cost, 'Count shortage · ' . $item['name']];
                } else {
                    // Found stock comes in at the item's current unit cost (or its latest purchase cost when none is on hand).
                    $unit = (int)$item['qty_milli'] > 0 ? (int)$item['value_cents'] / (int)$item['qty_milli'] : 0;
                    if ($unit === 0) { $last = db()->prepare('SELECT value_cents/qty_milli FROM inventory_movements WHERE company_id=? AND item_id=? AND qty_milli>0 AND value_cents>0 ORDER BY seq DESC LIMIT 1'); $last->execute([$companyId, $item['id']]); $unit = (float)($last->fetchColumn() ?: 0); }
                    $cost = (int)round($unit * $variance);
                    $mid = tegh_r214_inv_in($user, $companyId, $item, (string)$count['location_id'], (string)$count['count_date'], 'count_variance', $variance, $cost, 'inventory_count', $countId, null, null, 'found', 'Count surplus');
                    $journal[] = [(string)$s['inventory_account_id'], $cost, 'Count surplus · ' . $item['name']];
                    $journal[] = [(string)$s['adjustment_account_id'], -$cost, 'Count surplus · ' . $item['name']];
                }
                $ids[] = $mid; $posted[] = ['itemId' => $item['id'], 'varianceMilli' => $variance, 'costCents' => $cost];
            }
            tegh_r214_inv_link($ids, tegh_r214_inv_journal($user, $companyId, (string)$count['count_date'], 'inventory_count', $countId, 'Stock count variances', $journal));
            db()->prepare("UPDATE inventory_counts SET status='posted', posted_by=?, posted_at=UTC_TIMESTAMP() WHERE id=?")->execute([$user['id'], $countId]);
            audit_event($user, $companyId, 'inventory.count_posted', 'inventory_count', $countId, ['variances' => $posted]);
            return $posted;
        });
        json_response(['variances' => $result] + tegh_r214_inv_workspace($company, 'accounting'));
    }
    if ($rest === 'adjustments') {
        $d = $date();
        $itemId = clean_text($input['itemId'] ?? '', 'Item', 64);
        $loc = tegh_r214_inv_location($companyId, clean_text($input['locationId'] ?? (string)$s['default_location_id'], 'Location', 64));
        $direction = (string)($input['direction'] ?? '');
        if (!in_array($direction, ['in', 'out'], true)) fail('Choose stock in or stock out.', 422, 'inventory_direction_invalid');
        $reason = (string)($input['reasonCode'] ?? '');
        if (!isset(TEGH_R214_INV_REASONS[$reason])) fail('Choose a reason for the adjustment.', 422, 'inventory_reason_invalid');
        $qty = tegh_r214_inv_qty($input['quantity'] ?? 0);
        $memo = mb_substr(trim((string)($input['memo'] ?? '')), 0, 500);
        $offset = trim((string)($input['offsetAccountId'] ?? '')) !== '' ? clean_text($input['offsetAccountId'], 'Offset account', 64) : (string)$s['adjustment_account_id'];
        $a = db()->prepare('SELECT id, code, account_type FROM accounts WHERE company_id=? AND id=?');
        $a->execute([$companyId, $offset]);
        $acct = $a->fetch(PDO::FETCH_ASSOC);
        if (!$acct || $acct['id'] === $s['inventory_account_id']) fail('Choose the account on the other side of the adjustment.', 422, 'inventory_offset_invalid');
        $unitCost = $direction === 'in' ? safe_cents($input['unitCostCents'] ?? -1, 'Unit cost', true) : 0;
        $result = db_transaction_retry(static function () use ($user, $companyId, $itemId, $loc, $direction, $reason, $qty, $memo, $offset, $unitCost, $d, $s): array {
            $item = tegh_r214_inv_item($companyId, $itemId);
            $id = new_id('invadj');
            if ($direction === 'out') {
                [$mid, $cost] = tegh_r214_inv_out($user, $companyId, $item, (string)$loc['id'], $d, 'adjustment', $qty, 'inventory_adjustment', $id, null, null, $reason, $memo);
                $lines = [[$offset, $cost, TEGH_R214_INV_REASONS[$reason] . ' · ' . $item['name']], [(string)$s['inventory_account_id'], -$cost, 'Inventory out · ' . $item['name']]];
            } else {
                $cost = (int)round($unitCost * $qty / 1000);
                $mid = tegh_r214_inv_in($user, $companyId, $item, (string)$loc['id'], $d, 'adjustment', $qty, $cost, 'inventory_adjustment', $id, null, null, $reason, $memo);
                $lines = [[(string)$s['inventory_account_id'], $cost, 'Inventory in · ' . $item['name']], [$offset, -$cost, TEGH_R214_INV_REASONS[$reason] . ' · ' . $item['name']]];
            }
            $entry = tegh_r214_inv_journal($user, $companyId, $d, 'inventory_adjustment', $id, 'Inventory adjustment · ' . TEGH_R214_INV_REASONS[$reason] . ($memo !== '' ? ' · ' . $memo : ''), $lines);
            tegh_r214_inv_link([$mid], $entry);
            audit_event($user, $companyId, 'inventory.adjusted', 'inventory_item', $itemId, ['direction' => $direction, 'qtyMilli' => $qty, 'costCents' => $cost, 'reason' => $reason, 'journalEntryId' => $entry]);
            return ['costCents' => $cost, 'journalEntryId' => $entry];
        });
        json_response(['adjustment' => $result] + tegh_r214_inv_workspace($company, 'accounting'), 201);
    }
    if ($rest === 'writedowns') {
        $d = $date();
        $itemId = clean_text($input['itemId'] ?? '', 'Item', 64);
        $nrvUnit = safe_cents($input['nrvPerUnitCents'] ?? -1, 'Net realisable value per unit', true);
        if ($nrvUnit < 0) fail('Net realisable value per unit cannot be negative. Enter what each unit could be sold for, less the costs to sell it (zero or more).', 422, 'inventory_writedown_nrv_negative');
        $reason = clean_text($input['reason'] ?? '', 'Reason', 500);
        if (mb_strlen($reason) < 12) fail('Explain how the net realisable value was estimated (at least 12 characters).', 422, 'inventory_writedown_reason_required');
        $result = db_transaction_retry(static function () use ($user, $companyId, $itemId, $nrvUnit, $reason, $d, $s): array {
            $item = tegh_r214_inv_item($companyId, $itemId);
            $qty = (int)$item['qty_milli']; $value = (int)$item['value_cents'];
            if ($qty <= 0) fail('There is no stock of this item to write down.', 409, 'inventory_writedown_no_stock');
            $nrv = (int)round($nrvUnit * $qty / 1000);
            if ($nrv >= $value) fail('Net realisable value (' . number_format($nrv / 100, 2) . ') is not below cost (' . number_format($value / 100, 2) . '). No write-down is needed.', 422, 'inventory_writedown_not_needed');
            $loss = $value - $nrv;
            // Reduce the cost layers in proportion to their remaining value.
            $layers = db()->prepare('SELECT id, remaining_value_cents FROM inventory_layers WHERE company_id=? AND item_id=? AND remaining_milli>0 ORDER BY seq FOR UPDATE');
            $layers->execute([$companyId, $itemId]);
            $rows = $layers->fetchAll(PDO::FETCH_ASSOC);
            $left = $loss; $n = count($rows);
            foreach ($rows as $i => $l) {
                $cut = $i === $n - 1 ? $left : min($left, intdiv((int)$l['remaining_value_cents'] * $loss, max(1, $value)));
                $cut = min($cut, (int)$l['remaining_value_cents']);
                db()->prepare('UPDATE inventory_layers SET remaining_value_cents=remaining_value_cents-? WHERE id=?')->execute([$cut, $l['id']]);
                $left -= $cut;
            }
            $id = new_id('invwd');
            $loc = (string)$s['default_location_id'];
            $mid = tegh_r214_inv_insert_movement($user, $companyId, $item, $loc, $d, 'writedown', 0, -$loss, 'inventory_writedown', $id, null, null, 'nrv', $reason);
            $entry = tegh_r214_inv_journal($user, $companyId, $d, 'inventory_writedown', $id, 'Write-down to net realisable value · ' . $item['name'] . ' · ' . $reason, [
                [(string)$s['writedown_account_id'], $loss, 'Write-down · ' . $item['name']], [(string)$s['inventory_account_id'], -$loss, 'Write-down · ' . $item['name']]]);
            tegh_r214_inv_link([$mid], $entry);
            audit_event($user, $companyId, 'inventory.written_down', 'inventory_item', $itemId, ['costCents' => $value, 'nrvCents' => $nrv, 'lossCents' => $loss, 'journalEntryId' => $entry]);
            return ['costCents' => $value, 'nrvCents' => $nrv, 'lossCents' => $loss, 'journalEntryId' => $entry];
        });
        json_response(['writedown' => $result] + tegh_r214_inv_workspace($company, 'accounting'), 201);
    }
    fail('Inventory route not found.', 404, 'not_found');
}

/** Item totals against movements, layers and the ledger. */
function tegh_r214_inv_check(array $company): array
{
    $companyId = (string)$company['id'];
    $s = tegh_r214_inv_settings($companyId, true);
    if (!$s) return ['status' => 'not_enabled'];
    $out = ['items' => [], 'status' => 'ok'];
    $q = db()->prepare('SELECT i.id, ps.name, i.qty_milli, i.value_cents, (SELECT COALESCE(SUM(qty_milli),0) FROM inventory_movements m WHERE m.item_id=i.id) mq, (SELECT COALESCE(SUM(value_cents),0) FROM inventory_movements m WHERE m.item_id=i.id) mv, (SELECT COALESCE(SUM(remaining_milli),0) FROM inventory_layers l WHERE l.item_id=i.id) lq, (SELECT COALESCE(SUM(remaining_value_cents),0) FROM inventory_layers l WHERE l.item_id=i.id) lv FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id WHERE i.company_id=?');
    $q->execute([$companyId]);
    $total = 0;
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $layered = $s['cost_method'] !== 'weighted_average';
        $ok = (int)$r['qty_milli'] === (int)$r['mq'] && (int)$r['value_cents'] === (int)$r['mv'] && (!$layered || ((int)$r['lq'] === (int)$r['qty_milli'] && (int)$r['lv'] === (int)$r['value_cents']));
        $total += (int)$r['value_cents'];
        if (!$ok) { $out['status'] = 'difference'; $out['items'][] = ['item' => $r['name'], 'qtyMilli' => (int)$r['qty_milli'], 'movementQtyMilli' => (int)$r['mq'], 'valueCents' => (int)$r['value_cents'], 'movementValueCents' => (int)$r['mv'], 'layerQtyMilli' => (int)$r['lq'], 'layerValueCents' => (int)$r['lv']]; }
    }
    $gl = db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.status='posted' AND jl.account_id=?");
    $gl->execute([$companyId, $s['inventory_account_id']]);
    $ledger = (int)$gl->fetchColumn();
    $out['stockValueCents'] = $total;
    $out['ledgerInventoryCents'] = $ledger;
    $out['ledgerDifferenceCents'] = $ledger - $total;
    if ($ledger !== $total) $out['status'] = 'difference';
    return $out;
}
