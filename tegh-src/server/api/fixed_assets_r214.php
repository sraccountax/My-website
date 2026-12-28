<?php
declare(strict_types=1);

/* R214: fixed assets (finding 8).
   - Declining-balance depreciation beside straight-line (IAS 16.62, ASPE 3061): a fixed
     percentage of the remaining book value, switching to straight-line when that is larger,
     so the asset reaches its residual value exactly at the end of its life.
   - Impairment (IAS 36, ASPE 3063): the carrying amount is written down to the recoverable
     amount; the loss is expensed and the remaining depreciation is re-planned from the new
     carrying amount. Posted depreciation is never changed. */

function tegh_r214_asset_schema(): bool
{
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        $col = db()->query("SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='fixed_assets' AND COLUMN_NAME='method'")->fetchColumn();
        if ($col !== false && !str_contains((string)$col, 'declining_balance')) db()->exec("ALTER TABLE fixed_assets MODIFY method ENUM('straight_line','declining_balance') NOT NULL DEFAULT 'straight_line'");
        schema_add_column('fixed_assets', 'declining_factor_bps', 'INT NULL'); // R228 V-58
        if (!schema_table_exists('asset_impairments')) db()->exec("CREATE TABLE IF NOT EXISTS asset_impairments (
 id VARCHAR(64) NOT NULL PRIMARY KEY,
 company_id VARCHAR(64) NOT NULL,
 asset_id VARCHAR(64) NOT NULL,
 impairment_date DATE NOT NULL,
 carrying_before_cents BIGINT NOT NULL,
 recoverable_cents BIGINT NOT NULL,
 loss_cents BIGINT NOT NULL,
 loss_account_id VARCHAR(64) NOT NULL,
 journal_entry_id VARCHAR(64) NOT NULL,
 reason VARCHAR(500) NOT NULL,
 created_by VARCHAR(64) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY asset_impairments_asset_idx (company_id, asset_id, impairment_date),
 CONSTRAINT asset_impairments_asset_fk FOREIGN KEY (asset_id) REFERENCES fixed_assets(id) ON DELETE CASCADE,
 CONSTRAINT asset_impairments_amount_ck CHECK (loss_cents > 0 AND recoverable_cents >= 0 AND carrying_before_cents = recoverable_cents + loss_cents)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $ready = schema_table_exists('asset_impairments') && schema_column_exists('fixed_assets', 'declining_factor_bps');
    } catch (Throwable $e) {
        $ready = false;
    }
    return $ready;
}

/**
 * Monthly depreciation amounts (whole cents, each > 0) taking $book down to $residual over $months.
 * Straight-line spreads evenly (the first months take the leftover cents, as before).
 * Declining balance charges $factorBps / 10000 of the book value per year, divided by 12, and
 * switches to straight-line over the remaining months when that is larger.
 */
function tegh_r214_schedule(string $method, int $book, int $residual, int $months, int $factorBps = 20000): array
{
    $base = $book - $residual;
    if ($base <= 0 || $months < 1) return [];
    if ($method !== 'declining_balance') {
        $each = intdiv($base, $months);
        $left = $base % $months;
        $out = [];
        for ($i = 0; $i < $months; $i++) { $a = $each + ($i < $left ? 1 : 0); if ($a > 0) $out[] = $a; }
        return $out;
    }
    $out = [];
    $nbv = $book;
    for ($i = 0; $i < $months; $i++) {
        $remaining = $nbv - $residual;
        if ($remaining <= 0) break;
        $monthsLeft = $months - $i;
        if ($monthsLeft === 1) { $out[] = $remaining; break; }
        $db = intdiv($nbv * $factorBps + intdiv(10000 * $months, 2), 10000 * $months); // factor / life, per month, on the book value
        $sl = intdiv($remaining + $monthsLeft - 1, $monthsLeft);
        $a = min($remaining, max($db, $sl, 1));
        $out[] = $a;
        $nbv -= $a;
    }
    return $out;
}

/** Total impairment losses recorded for an asset. */
function tegh_r214_impairment_total(string $assetId): int
{
    if (!schema_table_exists('asset_impairments')) return 0;
    $q = db()->prepare('SELECT COALESCE(SUM(loss_cents),0) FROM asset_impairments WHERE asset_id=?');
    $q->execute([$assetId]);
    return (int)$q->fetchColumn();
}

/** POST advanced/assets/impair {assetId, date, recoverableAmountCents, lossAccountId, reason} */
function handle_advanced_asset_impair_r214(): never
{
    require_method('POST');
    require_csrf();
    $user = require_user();
    $company = require_company($user);
    require_company_permission($company, 'journals.write');
    $companyId = (string)$company['id'];
    if (!tegh_r214_asset_schema()) fail('Impairment is unavailable on this database.', 503, 'asset_impairment_unavailable');
    $input = request_json();
    $assetId = clean_text($input['assetId'] ?? '', 'Asset', 64);
    $date = safe_date($input['date'] ?? '', 'Impairment date');
    assert_not_future_date($date, 'Impairment date');
    $recoverable = safe_cents($input['recoverableAmountCents'] ?? -1, 'Recoverable amount', true);
    $reason = clean_text($input['reason'] ?? '', 'Reason', 500);
    if (mb_strlen($reason) < 12) fail('Explain the impairment in at least 12 characters (for example the indicator and how the recoverable amount was measured).', 422, 'asset_impairment_reason_required');
    $lossAccount = advanced_account_row($companyId, clean_text($input['lossAccountId'] ?? '', 'Impairment loss account', 64));
    if ((string)$lossAccount['account_type'] !== 'expense') fail('Choose an expense account for the impairment loss.', 422, 'asset_impairment_account_invalid');
    $result = db_transaction_retry(static function () use ($user, $companyId, $assetId, $date, $recoverable, $reason, $lossAccount): array {
        $q = db()->prepare('SELECT * FROM fixed_assets WHERE id=? AND company_id=? FOR UPDATE');
        $q->execute([$assetId, $companyId]);
        $asset = $q->fetch(PDO::FETCH_ASSOC);
        if (!$asset) fail('Choose an available asset.', 404, 'asset_not_found');
        if (!in_array((string)$asset['status'], ['active', 'fully_depreciated'], true)) fail('Only an asset in use can be impaired.', 409, 'asset_impairment_status');
        if ($date < (string)$asset['in_service_date']) fail('The impairment date is before the asset was in service.', 422, 'asset_impairment_date_invalid');
        $due = db()->prepare("SELECT COUNT(*) FROM asset_depreciation_lines WHERE asset_id=? AND status='planned' AND period_end<=?");
        $due->execute([$assetId, $date]);
        if ((int)$due->fetchColumn() > 0) fail('Post the depreciation due up to the impairment date first, so the carrying amount is current.', 409, 'asset_impairment_depreciation_due');
        $posted = db()->prepare("SELECT COALESCE(SUM(depreciation_cents),0) FROM asset_depreciation_lines WHERE asset_id=? AND status='posted'");
        $posted->execute([$assetId]);
        $carrying = (int)$asset['original_cost_cents'] - (int)$posted->fetchColumn() - tegh_r214_impairment_total($assetId);
        if ($recoverable >= $carrying) fail('The recoverable amount is not below the carrying amount (' . number_format($carrying / 100, 2) . '). No impairment is needed.', 422, 'asset_impairment_not_needed');
        $loss = $carrying - $recoverable;
        $impId = new_id('impair');
        $entry = add_journal_entry($user, $companyId, $date, 'asset_impairment', $impId, 'Impairment · ' . (string)$asset['name'] . ' · ' . $reason, [
            ['accountId' => (string)$lossAccount['id'], 'debitCents' => $loss, 'creditCents' => 0, 'memo' => 'Impairment loss · ' . (string)$asset['name']],
            ['accountId' => (string)$asset['accumulated_depreciation_account_id'], 'debitCents' => 0, 'creditCents' => $loss, 'memo' => 'Accumulated depreciation and impairment · ' . (string)$asset['name']],
        ]);
        db()->prepare('INSERT INTO asset_impairments (id,company_id,asset_id,impairment_date,carrying_before_cents,recoverable_cents,loss_cents,loss_account_id,journal_entry_id,reason,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$impId, $companyId, $assetId, $date, $carrying, $recoverable, $loss, $lossAccount['id'], $entry, $reason, $user['id']]);
        // Re-plan the rest of the life from the new carrying amount.
        $future = db()->prepare("SELECT COUNT(*), COALESCE(MAX(sequence_number),0) FROM asset_depreciation_lines WHERE asset_id=? AND status='planned' AND period_end>?");
        $future->execute([$assetId, $date]);
        [$months] = $future->fetch(PDO::FETCH_NUM);
        $seq = db()->prepare('SELECT COALESCE(MAX(sequence_number),0) FROM asset_depreciation_lines WHERE asset_id=? AND (status<>\'planned\' OR period_end<=?)');
        $seq->execute([$assetId, $date]);
        $start = (int)$seq->fetchColumn();
        db()->prepare("DELETE FROM asset_depreciation_lines WHERE asset_id=? AND status='planned' AND period_end>?")->execute([$assetId, $date]);
        $residual = min((int)$asset['salvage_value_cents'], $recoverable);
        $amounts = tegh_r214_schedule((string)$asset['method'], $recoverable, $residual, (int)$months, (int)($asset['declining_factor_bps'] ?? 20000) ?: 20000);
        $first = (new DateTimeImmutable($date))->modify('last day of this month')->format('Y-m-d');
        $firstOffset = $first === $date ? 1 : 0;
        $insert = db()->prepare("INSERT INTO asset_depreciation_lines (id, asset_id, sequence_number, period_end, depreciation_cents, status) VALUES (?, ?, ?, ?, ?, 'planned')");
        foreach ($amounts as $i => $a) $insert->execute([new_id('depline'), $assetId, $start + $i + 1, advanced_month_end($date, $i + $firstOffset), $a]);
        if (!$amounts) db()->prepare("UPDATE fixed_assets SET status='fully_depreciated' WHERE id=? AND company_id=?")->execute([$assetId, $companyId]);
        audit_event($user, $companyId, 'asset.impaired', 'fixed_asset', $assetId, ['date' => $date, 'carryingBeforeCents' => $carrying, 'recoverableCents' => $recoverable, 'lossCents' => $loss, 'journalEntryId' => $entry, 'replannedMonths' => count($amounts), 'reason' => $reason]);
        return ['journalEntryId' => $entry, 'lossCents' => $loss, 'carryingBeforeCents' => $carrying, 'recoverableCents' => $recoverable, 'replannedMonths' => count($amounts), 'futureDepreciationCents' => array_sum($amounts)];
    });
    json_response(['impairment' => $result], 201);
}
