<?php
declare(strict_types=1);

/* R214: inventory reports through the shared report engine (screen, PDF, Excel, CSV from one model). */

function tegh_report_inventory_r214(array $company, array $d, array $p): array
{
    $companyId = (string)$company['id'];
    $s = function_exists('tegh_r214_inv_settings') ? tegh_r214_inv_settings($companyId, true) : null;
    if (!$s || !schema_table_exists('inventory_movements')) fail('Inventory is off for this company. The Company Owner or a Company Admin can turn it on in Inventory › Inventory Settings.', 409, 'inventory_not_enabled', false);
    $method = (string)$s['cost_method'];
    $methodLabel = ['weighted_average' => 'Weighted average', 'fifo' => 'FIFO', 'lifo' => 'LIFO'][$method] ?? $method;
    $key = $d['key'];
    $search = static function (array &$params) use ($p): string { return tegh_report_search_sql_5980(['ps.code', 'ps.name'], $p['q'], $params); };

    if ($key === 'inventory-valuation') {
        $params = [$p['asOf'], $p['asOf'], $companyId];
        $where = $search($params);
        $rows = tegh_report_query_5980("SELECT i.id, ps.code, ps.name, i.unit, i.reorder_level_milli reorderMilli,
                COALESCE(SUM(CASE WHEN m.movement_date<=? THEN m.qty_milli ELSE 0 END),0) qtyMilli,
                COALESCE(SUM(CASE WHEN m.movement_date<=? THEN m.value_cents ELSE 0 END),0) valueCents,
                MAX(CASE WHEN m.kind='sale' THEN m.movement_date END) lastSale
            FROM inventory_items i JOIN products_services ps ON ps.id=i.product_service_id AND ps.company_id=i.company_id
            LEFT JOIN inventory_movements m ON m.item_id=i.id AND m.company_id=i.company_id
            WHERE i.company_id=? $where GROUP BY i.id, ps.code, ps.name, i.unit, i.reorder_level_milli ORDER BY ps.name", $params);
        $totals = ['valueCents' => 0, 'lifoReserveCents' => 0];
        foreach ($rows as &$r) {
            $q = (int)$r['qtyMilli']; $v = (int)$r['valueCents'];
            $r['quantity'] = $q / 1000; $r['valueCents'] = $v;
            $r['unitCostCents'] = $q > 0 ? intdiv($v * 1000 * 2 + $q, $q * 2) : 0;
            $r['reorder'] = (int)$r['reorderMilli'] > 0 && $q <= (int)$r['reorderMilli'] ? 'Reorder' : '';
            $r['daysSinceSale'] = $r['lastSale'] ? (int)(new DateTimeImmutable((string)$r['lastSale']))->diff(new DateTimeImmutable($p['asOf']))->format('%a') : null;
            $r['lifoReserveCents'] = $method === 'lifo' ? tegh_r214_inv_fifo_value($companyId, (string)$r['id'], $q, $p['asOf']) - $v : 0;
            $totals['valueCents'] += $v; $totals['lifoReserveCents'] += $r['lifoReserveCents'];
            unset($r['reorderMilli']);
        }
        unset($r);
        $cols = [['code', 'Item code', 'identifier', 14], ['name', 'Item', 'text', 30], ['unit', 'Unit', 'text', 8], ['quantity', 'Quantity on hand', 'number', 14], ['unitCostCents', 'Unit cost', 'money', 14], ['valueCents', 'Carrying value', 'money', 16], ['reorder', 'Reorder', 'text', 10], ['daysSinceSale', 'Days since last sale', 'integer', 14]];
        if ($method === 'lifo') $cols[] = ['lifoReserveCents', 'LIFO reserve', 'money', 15];
        $m = tegh_report_model_5980($d, $company, $p, tegh_report_columns_5980($cols), $rows, $method === 'lifo' ? $totals : ['valueCents' => $totals['valueCents']]);
        $m['title'] = 'Inventory Valuation';
        $m['postingScope'] = 'Cost formula: ' . $methodLabel . '. Carrying value is cost less any write-down to net realisable value.' . ($method === 'lifo' ? ' LIFO reserve = estimated FIFO value of the same quantity minus the LIFO carrying value.' : '');
        $inv = db()->prepare("SELECT COALESCE(SUM(jl.debit_cents-jl.credit_cents),0) FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.status='posted' AND je.entry_date<=? AND jl.account_id=?");
        $inv->execute([$companyId, $p['asOf'], $s['inventory_account_id']]);
        $ledger = (int)$inv->fetchColumn();
        $m['controlTotals']['inventoryAccount'] = ['ledgerCents' => $ledger, 'stockCents' => $totals['valueCents'], 'differenceCents' => $ledger - $totals['valueCents'], 'status' => $ledger === $totals['valueCents'] ? 'reconciled' : 'difference'];
        if ($ledger !== $totals['valueCents']) $m['exceptions'][] = ['code' => 'inventory_ledger_difference', 'message' => 'The Inventory account differs from the stock records by ' . number_format(($ledger - $totals['valueCents']) / 100, 2) . '. Look for manual journals to the Inventory account.'];
        return $m;
    }

    $kindLabels = ['purchase' => 'Purchase', 'sale' => 'Sale', 'customer_return' => 'Customer return', 'supplier_return' => 'Return to supplier', 'void_return' => 'Void reversal', 'adjustment' => 'Adjustment', 'count_variance' => 'Count variance', 'transfer_in' => 'Transfer in', 'transfer_out' => 'Transfer out', 'writedown' => 'Write-down'];
    if ($key === 'inventory-movements') {
        $params = [$companyId, $p['start'], $p['end']];
        $where = $search($params);
        $rows = tegh_report_query_5980("SELECT m.movement_date date, m.kind, ps.code, ps.name, l.name location, m.qty_milli qtyMilli, m.value_cents valueCents, m.source_type sourceType, m.source_id sourceId, m.reason_code reason, m.memo, m.journal_entry_id journalId, m.id
            FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id JOIN products_services ps ON ps.id=i.product_service_id JOIN inventory_locations l ON l.id=m.location_id
            WHERE m.company_id=? AND m.movement_date BETWEEN ? AND ? $where ORDER BY m.movement_date, m.seq", $params);
        foreach ($rows as &$r) { $r['quantity'] = (int)$r['qtyMilli'] / 1000; $r['valueCents'] = (int)$r['valueCents']; $r['kindLabel'] = $kindLabels[$r['kind']] ?? $r['kind']; $r['reason'] = TEGH_R214_INV_REASONS[$r['reason'] ?? ''] ?? ($r['reason'] ?? ''); unset($r['qtyMilli']); }
        unset($r);
        $m = tegh_report_model_5980($d, $company, $p, tegh_report_columns_5980([['date', 'Date', 'date', 12], ['kindLabel', 'Movement', 'text', 16], ['code', 'Item code', 'identifier', 12], ['name', 'Item', 'text', 26], ['location', 'Location', 'text', 14], ['quantity', 'Quantity', 'number', 12], ['valueCents', 'Cost', 'money', 14], ['reason', 'Reason', 'text', 16], ['memo', 'Memo', 'text', 22]]), $rows, ['valueCents' => array_sum(array_column($rows, 'valueCents'))]);
        $m['title'] = 'Inventory Movement History';
        $m['postingScope'] = 'Every stock movement in the period. Quantities in are positive, out negative. Transfers move quantity only.';
        return $m;
    }
    if ($key === 'inventory-cogs') {
        $params = [$companyId, $p['start'], $p['end']];
        $where = $search($params);
        $rows = tegh_report_query_5980("SELECT m.movement_date date, inv.number document, c.name customer, ps.code, ps.name, -m.qty_milli qtyMilli, -m.value_cents cogsCents, il.amount_cents revenueCents, m.id
            FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id JOIN products_services ps ON ps.id=i.product_service_id
            JOIN invoices inv ON inv.id=m.source_id AND inv.company_id=m.company_id JOIN customers c ON c.id=inv.customer_id
            LEFT JOIN invoice_lines il ON il.id=m.source_line_id
            WHERE m.company_id=? AND m.kind='sale' AND m.movement_date BETWEEN ? AND ? $where ORDER BY m.movement_date, inv.number", $params);
        $t = ['revenueCents' => 0, 'cogsCents' => 0, 'marginCents' => 0];
        foreach ($rows as &$r) {
            $r['quantity'] = (int)$r['qtyMilli'] / 1000; $r['cogsCents'] = (int)$r['cogsCents']; $r['revenueCents'] = (int)$r['revenueCents'];
            $r['marginCents'] = $r['revenueCents'] - $r['cogsCents'];
            $r['marginPct'] = $r['revenueCents'] !== 0 ? round($r['marginCents'] * 100 / $r['revenueCents'], 1) : null;
            foreach ($t as $k => $unused) $t[$k] += $r[$k];
            unset($r['qtyMilli']);
        }
        unset($r);
        $m = tegh_report_model_5980($d, $company, $p, tegh_report_columns_5980([['date', 'Date', 'date', 12], ['document', 'Invoice', 'identifier', 14], ['customer', 'Customer', 'text', 22], ['code', 'Item code', 'identifier', 12], ['name', 'Item', 'text', 24], ['quantity', 'Quantity', 'number', 10], ['revenueCents', 'Sales (Home)', 'money', 14], ['cogsCents', 'Cost of goods sold', 'money', 15], ['marginCents', 'Gross margin', 'money', 14], ['marginPct', 'Margin %', 'number', 10]]), $rows, $t);
        $m['title'] = 'Cost of Goods Sold and Gross Margin';
        $m['postingScope'] = 'Cost formula: ' . $methodLabel . '. Sales are the invoice line amounts before tax in home currency; returns and credit notes are not netted here.';
        return $m;
    }
    throw new LogicException('Unknown inventory report.');
}
