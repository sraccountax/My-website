<?php
declare(strict_types=1);
/*
 * Stage 4 (Q2): the add-on schema set-up functions that used to run only on first use during ordinary requests (the
 * cause of V-58 and V-59) also run as recorded steps of the protected upgrade (startup/migrate, Platform Owner, backup
 * confirmed, upgrade lock, maintenance mode) and of the first install (auth/setup), through the existing migration
 * ledger (tegh_run_migration_step, database_migration_events).
 *
 * Each step id carries a hash of its function's source, so a step whose function changes in a later release runs again
 * as a new step (the functions are idempotent: they check what exists first). The first-use calls stay in place as a
 * fallback, so nothing changes for an install that has not run the upgrade; after it, they find everything present and
 * change nothing. startup/status reports the pending count (runtimeSchemaPending) without changing its warning code.
 */
/** [file, function]: every zero-argument function outside the migration files that creates or alters a table (tegh-src/server/runtime-schema-inventory.md). */
function tegh_runtime_schema_registry(): array
{
    return [
        ['accounting_notes.php', 'note_lines_ready'],
        ['bootstrap.php', 'tegh_pst_rate_precision_ready'],
        ['client_view_r133.php', 'client_view_require_schema'],
        ['company_lifecycle_r159.php', 'tegh_lifecycle_ready'],
        ['company_profile_r153.php', 'r153_schema_ready'],
        ['currencies_r181.php', 'tegh_r181_schema_ready'],
        ['dashboard_mappings_r141.php', 'tegh_dashboard_mappings_ready'],
        ['documents_r151.php', 'r151_schema_ready'],
        ['edition_in1.php', 'tegh_edition_schema_ready'],
        ['edition_in1.php', 'tegh_india_party_schema_ready'],
        ['fixed_assets_r214.php', 'tegh_r214_asset_schema'],
        ['guided_r163.php', 'tegh_guided_r163_ready'],
        ['india_gst_in3.php', 'in3_schema_ready'],
        ['india_gst_returns_in4.php', 'in4_schema_ready'],
        ['india_masters_in2.php', 'in2_schema_ready'],
        ['india_payroll_in5.php', 'in5_schema_ready'],
        ['india_tds_in6.php', 'in6_schema_ready'],
        ['insights_r144.php', 'tegh_ins_dismissals_ready'],
        ['intake_r152.php', 'r152_schema_ready'],
        ['inventory_r214.php', 'tegh_r214_framework_enum'],
        ['inventory_r214.php', 'tegh_r214_role_enum'],
        ['inventory_r214.php', 'tegh_r214_inv_schema'],
        ['invoice_correction_r182.php', 'tegh_r182_revisions_require'],
        ['invoice_intel_r170.php', 'r170_schema_ready'],
        ['ledger_currency_r211.php', 'tegh_r211_schema_ready'],
        ['migration_runtime_p6.php', 'tegh_runtime_p6_journal_txn_index'],
        ['mfa_r164.php', 'mfa_schema_ready'],
        ['onboarding_r157.php', 'tegh_onboarding_ready'],
        ['orders_r216.php', 'tegh_r216_schema'],
        ['privacy_operations.php', 'privacy_operations_require_schema'],
        ['regions_r141.php', 'tegh_regions_ready'],
        ['report_builder_r184.php', 'tegh_rb_table_require'],
        ['site_settings_r174.php', 'r174_schema_ready'],
        ['tax_codes_r137.php', 'tegh_tax_codes_ready'],
        ['tax_codes_r137.php', 'tegh_tax_rate_changes_schema'], // Stage 5: future-dated tax rates
        ['voids.php', 'tegh_r214_void_table'],
        ['world_payroll_r220.php', 'tegh_wp_schema_ready'],
    ];
}

/**
 * The index tegh_r211_ensure_filled() otherwise adds to journal_lines during the first report request (R215), here as a
 * step of the install or the protected upgrade. Same check and same index; it needs the R211 columns first.
 */
function tegh_runtime_p6_journal_txn_index(): void
{
    if (!tegh_r211_schema_ready()) return;
    $indexed = (bool)db()->query("SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='journal_lines' AND index_name='journal_lines_txn_currency_idx' LIMIT 1")->fetchColumn();
    if (!$indexed) db()->exec('ALTER TABLE journal_lines ADD INDEX journal_lines_txn_currency_idx (txn_currency)');
}

function tegh_runtime_schema_load(): void
{
    foreach (tegh_runtime_schema_registry() as [$file]) require_once __DIR__ . '/' . $file;
}

/** The ledger id of a step: its function name and the first 16 hex digits of the SHA-256 of the function's source. */
function tegh_runtime_schema_step_id(string $function): string
{
    $r = new ReflectionFunction($function);
    $lines = file((string)$r->getFileName());
    if ($lines === false) throw new RuntimeException('The source of ' . $function . ' cannot be read.');
    $source = implode('', array_slice($lines, $r->getStartLine() - 1, $r->getEndLine() - $r->getStartLine() + 1));
    return 'runtime.p6.' . $function . '.' . substr(hash('sha256', $source), 0, 16);
}

/** Step ids not yet recorded as completed in the ledger. */
function tegh_runtime_schema_pending(): array
{
    tegh_runtime_schema_load();
    $ids = array_map(static fn(array $step): string => tegh_runtime_schema_step_id($step[1]), tegh_runtime_schema_registry());
    if (!schema_table_exists('database_migration_events')) return $ids;
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db()->prepare("SELECT DISTINCT migration_id FROM database_migration_events WHERE state='completed' AND migration_id IN ($in)");
    $stmt->execute($ids);
    $done = array_flip($stmt->fetchAll(PDO::FETCH_COLUMN));
    return array_values(array_filter($ids, static fn(string $id): bool => !isset($done[$id])));
}

/**
 * Runs every step not yet completed, in registry order. The caller holds the upgrade lock (or is the first install).
 * $tolerant (first install): a failed step is recorded in the ledger and the others still run; its add-on keeps the
 * first-use fallback. Otherwise (the protected upgrade) the first failure stops the upgrade and is reported.
 */
function tegh_runtime_schema_run(array &$completed, bool $tolerant = false): void
{
    tegh_migration_ledger_ensure();
    tegh_runtime_schema_load();
    foreach (tegh_runtime_schema_registry() as [, $function]) {
        $id = tegh_runtime_schema_step_id($function);
        try {
            tegh_run_migration_step($id, static function () use ($function): void { $function(); }, static fn(): bool => true, $completed);
        } catch (Throwable $error) {
            if (!$tolerant) throw $error;
            $completed[] = ['id' => $id, 'state' => 'failed', 'error' => $error->getMessage()];
        }
    }
}
