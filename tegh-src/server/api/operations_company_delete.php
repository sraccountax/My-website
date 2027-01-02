<?php
declare(strict_types=1);

// Stage B: Company deletion and test-company purge. Moved unchanged from operations.php, which loads this file.

function operations_company_delete_order(): array
{
    // Delete company-scoped tables in dependency-safe order. A single
    // DELETE FROM companies can be rejected when two company tables also
    // reference one another through restrictive foreign keys.
    return [
        // R158: tables added by R133–R157 (client viewing links, tax codes, dashboard mappings, insights, document
        // lines, notes, intake memory, onboarding). Each is removed before the records it refers to. Their absence
        // from this list blocked every company deletion ("unsupported dependency").
        'client_view_sessions',
        'client_view_codes',
        'client_view_links',
        'company_insight_dismissals',
        'company_dashboard_mappings',
        'company_onboarding',
        'vendor_document_memory',
        'document_tax_lines',
        'tax_code_rate_changes',
        'tax_code_components',
        'tax_codes',
        'company_invoice_tax_presets',
        'accounting_note_lines',
        'accounting_note_settlements',
        'accounting_notes',
        'bill_lines',
        // Schema 34-39 successors must remain ahead of every referenced
        // parent. In particular, financial scenarios restrict budget
        // deletion and autonomy runs restrict policy deletion.
        'invoice_attachments',
        'invoice_document_operations',
        'outbound_email_attempts',
        'collection_message_templates',
        'month_end_attestations',
        'native_agent_autonomy_runs',
        'native_agent_collection_drafts',
        'financial_scenario_adjustments',
        'financial_scenarios',
        'ai_agent_plans',
        'ai_agent_memory_history',
        'vendor_recognition_history',
        'vendor_recognition_rules',
        'native_agent_documents',
        'native_agent_findings',
        'native_agent_run_failures',
        'native_agent_runs',
        'native_agent_autonomy_policies',
        'native_agent_policies',
        'ai_agent_conversations',
        'ai_agent_memories',
        'support_requests',
        'client_error_events',
        'outbound_emails',
        'aging_profiles',
        'products_services',
        'backup_restore_log',
        'audit_integrity_runs',
        'notifications',
        'company_invitations',
        // These assignment and operation tables are company-scoped even
        // though their dependent rows cascade. Keep them in the explicit map
        // so the deletion preflight covers the complete live schema.
        'account_invitation_companies',
        'bank_bulk_operations',
        'bank_category_commits',
        'official_rate_releases',
        'data_import_previews',
        'ai_agent_tasks',
        'ai_agent_result_sets',
        'ai_agent_action_authorizations',
        'ai_agent_behavior_versions',
        'ai_agent_improvements',
        'ai_agent_review_runs',
        'ai_agent_learned_rules',
        'ai_agent_learning_events',
        'ai_agent_preferences',
        'vouchers',
        'voucher_draft_payloads',
        'voucher_sequences',
        'transaction_sequences',
        'payroll_verifications',
        'payroll_journal_drafts',
        'reconciliation_events',
        'reconciliation_resume_log',
        'reconciliation_match_proposals',
        // Schema 45 payment/transfer/import-control children precede every
        // restrictive parent they reference.
        'party_payment_applications',
        'party_payment_application_operations',
        'payment_legacy_mapping_reviews',
        'interbank_transfer_legs',
        'interbank_transfer_operations',
        'interbank_transfers',
        'bank_import_control_receipts',
        'bank_statement_balance_anchors',
        // Match groups retain the immutable bank/book relationship. Delete the
        // parent before bank transactions or journals; child/link rows cascade.
        'bank_match_groups',
        'invoice_followups',
        'statement_previews',
        'analytic_allocations',
        'cash_flow_mappings',
        'employer_levy_profiles',
        'category_rules',
        'reconciliations',
        // Payments reference financial accounts without ON DELETE CASCADE and
        // must be removed before bank transactions, journals, and accounts.
        'party_payments',
        'bank_transaction_source_text',
        'bank_transactions',
        'import_batches',
        'payroll_remittances',
        'bills',
        'opening_document_imports',
        'expenses',
        'opening_balance_imports',
        'opening_balance_drafts',
        'recurring_invoice_profiles',
        'recurring_bill_profiles',
        'invoices',
        'payroll_runs',
        'payroll_employees',
        'payroll_settings',
        'budgets',
        'fixed_assets',
        'recurring_journal_templates',
        'analytic_accounts',
        'party_opening_balances',
        'vendors',
        'customers',
        'invoice_templates',
        'bank_accounts',
        'journal_approvals',
        'journal_entries',
        'company_system_accounts',
        'accounts',
        'statutory_rates',
        'employer_levy_rates',
        'period_locks',
        'ai_agent_workflow_sessions',
        'ai_agent_incidents',
        'ai_runs',
        'audit_log',
        'accounting_controls',
        'company_currencies',
        'document_sequences',
        'company_members',
    ];
}

function operations_company_delete_retained_tables(): array
{
    // Platform incident history is intentionally immutable and may retain a
    // deleted company identifier as non-relational diagnostic evidence.
    // Schema 40 entitlement/history and privacy-minimized usage are platform
    // metadata, excluded from portable company-books backup/restore. Their
    // company foreign keys use SET NULL so company deletion retains the audit
    // evidence without blocking deletion or granting book access.
    return ['platform_incident_log','entitlement_subjects','entitlement_requests','feature_usage_daily','signup_feature_intents'];
}

/**
 * R158: the full delete plan. Company tables in the live schema that the explicit order does not name (a table added by
 * a later release) are deleted first, rows that refer to another of them before the rows they refer to. Before R158 such
 * a table blocked every company deletion. Retained platform tables are never deleted from.
 */
function operations_company_delete_plan(): array
{
    static $plan = null;
    if ($plan !== null) return $plan;
    $explicit = operations_company_delete_order();
    $known = array_fill_keys(array_merge($explicit, operations_company_delete_retained_tables()), true);
    $extra = [];
    foreach (db()->query("SELECT DISTINCT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_SCHEMA=DATABASE() AND c.COLUMN_NAME='company_id' AND t.TABLE_TYPE='BASE TABLE' ORDER BY c.TABLE_NAME")->fetchAll() as $row) {
        $table = (string)$row['TABLE_NAME'];
        if ($table !== 'companies' && !isset($known[$table])) $extra[$table] = true;
    }
    // Among the extra tables, a table is deleted only after every extra table that refers to it.
    $refs = [];
    if ($extra) {
        foreach (db()->query("SELECT TABLE_NAME child, REFERENCED_TABLE_NAME parent FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL")->fetchAll() as $row) {
            if (isset($extra[$row['child']], $extra[$row['parent']]) && $row['child'] !== $row['parent']) $refs[(string)$row['parent']][(string)$row['child']] = true;
        }
    }
    $ordered = [];$left = $extra;
    while ($left) {
        $ready = array_keys(array_filter($left, static fn($v, string $t): bool => empty(array_intersect_key($refs[$t] ?? [], $left)), ARRAY_FILTER_USE_BOTH));
        if (!$ready) { $ready = array_keys($left); }
        sort($ready);
        foreach ($ready as $t) { $ordered[] = $t; unset($left[$t]); }
    }
    return $plan = array_merge($ordered, $explicit);
}

function operations_company_delete_dependency_issues(): array
{
    // Guard the delete plan against the live schema. Tegh deletes company rows
    // explicitly so the deletion log can report what was removed; any
    // restrictive child FK must therefore be deleted before its parent.
    $order = operations_company_delete_plan();
    $position = array_flip($order);
    $issues = [];
    $sql = "SELECT k.TABLE_NAME AS child_table, k.REFERENCED_TABLE_NAME AS parent_table, rc.DELETE_RULE
        FROM information_schema.KEY_COLUMN_USAGE k
        JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
          ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
         AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME
         AND rc.TABLE_NAME = k.TABLE_NAME
        WHERE k.CONSTRAINT_SCHEMA = DATABASE()
          AND k.REFERENCED_TABLE_NAME IS NOT NULL
          AND rc.DELETE_RULE IN ('RESTRICT','NO ACTION')
          AND EXISTS (
              SELECT 1 FROM information_schema.COLUMNS c
              WHERE c.TABLE_SCHEMA = k.CONSTRAINT_SCHEMA
                AND c.TABLE_NAME = k.TABLE_NAME
                AND c.COLUMN_NAME = 'company_id'
          )";
    foreach (db()->query($sql)->fetchAll() as $row) {
        $child = (string)$row['child_table'];
        $parent = (string)$row['parent_table'];
        if (!array_key_exists($parent, $position)) continue;
        if (!array_key_exists($child, $position) || $position[$child] > $position[$parent]) {
            $issues[] = [
                'issueType'=>'restrictive_foreign_key_order',
                'child'=>$child,
                'parent'=>$parent,
                'deleteRule'=>(string)$row['DELETE_RULE'],
            ];
        }
    }
    return $issues;
}

function operations_company_delete_assert_schema_safe(array $user,string $companyId): void
{
    $issues = operations_company_delete_dependency_issues();
    if ($issues === []) return;
    record_system_incident('Company deletion is blocked by an internal dependency-map mismatch.',503,'company_delete_dependency_mismatch',null,[
        'source'=>'company_delete_preflight','route'=>'operations/company-delete','companyId'=>$companyId,
        'dependencyCount'=>count($issues),'dependencies'=>array_slice($issues,0,20),
    ]);
    fail('Company deletion cannot continue because the current database structure contains an unsupported dependency. Update Tegh and try again.',503,'company_delete_dependency_mismatch');
}

/**
 * R158: how a delete-plan table's rows belong to a company. Most tables carry company_id; the client-view sign-in codes and
 * sessions belong to a company through their viewing link. A table with neither is not deleted from.
 */
function operations_company_row_scope(string $table): ?string
{
    if (!schema_table_exists($table)) return null;
    if (schema_column_exists($table,'company_id')) return 'company_id = ?';
    if (in_array($table,['client_view_sessions','client_view_codes'],true) && schema_column_exists($table,'link_id') && schema_table_exists('client_view_links')) {
        return 'link_id IN (SELECT id FROM client_view_links WHERE company_id = ?)';
    }
    return null;
}

function operations_company_record_summary(string $companyId): array
{
    $summary = [];
    foreach (operations_company_delete_plan() as $table) {
        $scope = operations_company_row_scope($table);
        if ($scope === null) continue;
        $stmt = db()->prepare("SELECT COUNT(*) FROM `$table` WHERE $scope");
        $stmt->execute([$companyId]);
        $summary[$table] = (int)$stmt->fetchColumn();
    }
    return $summary;
}

function operations_delete_company_rows(string $companyId): array
{
    $deleted = [];
    if(schema_table_exists('entitlement_requests')&&schema_column_exists('entitlement_requests','retired_at')){
        $retireRequests=db()->prepare("UPDATE entitlement_requests SET retired_at=UTC_TIMESTAMP(),company_id=NULL,state=CASE WHEN state='pending' THEN 'cancelled' ELSE state END,pending_dedup_key=NULL WHERE company_id=? AND retired_at IS NULL");
        $retireRequests->execute([$companyId]);$deleted['entitlement_requests_retired']=$retireRequests->rowCount();
    }
    if(schema_table_exists('entitlement_subjects')&&schema_column_exists('entitlement_subjects','retired_at')){
        $retire=db()->prepare('UPDATE entitlement_subjects SET retired_at=UTC_TIMESTAMP(),account_user_id=NULL,company_id=NULL,user_id=NULL WHERE company_id=? AND retired_at IS NULL');$retire->execute([$companyId]);$deleted['entitlement_subjects_retired']=$retire->rowCount();
    }
    foreach (operations_company_delete_plan() as $table) {
        $scope = operations_company_row_scope($table);
        if ($scope === null) continue;
        $stmt = db()->prepare("DELETE FROM `$table` WHERE $scope");
        $stmt->execute([$companyId]);
        $deleted[$table] = $stmt->rowCount();
    }
    return $deleted;
}

function operations_remove_company_storage(string $storage): array
{
    if (!is_dir($storage)) {
        return ['status' => 'not_present', 'failedPaths' => []];
    }

    $failed = [];
    try {
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($storage, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST,
        );
        foreach ($iterator as $file) {
            $path = $file->getPathname();
            $ok = $file->isDir() ? @rmdir($path) : @unlink($path);
            if (!$ok && file_exists($path)) $failed[] = $path;
        }
        if (!@rmdir($storage) && is_dir($storage)) $failed[] = $storage;
    } catch (Throwable $error) {
        $failed[] = $storage;
        record_system_incident('Private company storage cleanup did not complete.',500,'company_storage_cleanup_failed',$error,[
            'source'=>'background_error','route'=>'operations/company-storage-cleanup','storagePathHash'=>hash('sha256',$storage),
        ]);
        error_log('Tegh company storage cleanup request=' . request_id() . ' ' . $error::class . ': ' . $error->getMessage());
    }

    if ($failed) {
        record_system_incident('Some private company files still require cleanup.',500,'company_storage_cleanup_pending',null,[
            'source'=>'background_error','route'=>'operations/company-storage-cleanup','failedPathCount'=>count($failed),
            'failedPathHashes'=>array_map(static fn(string $path):string=>hash('sha256',$path),array_slice($failed,0,20)),
        ]);
        error_log('Tegh company storage cleanup pending request=' . request_id() . ' paths=' . count($failed));
        return ['status' => 'pending', 'failedPaths' => array_slice($failed, 0, 20)];
    }
    return ['status' => 'complete', 'failedPaths' => []];
}

function purge_expired_test_companies(?string $userId = null): array
{
    if (!schema_column_exists('companies', 'test_mode')) return [];
    $sql = "SELECT id, name, test_created_by FROM companies
        WHERE test_mode = 1 AND test_expires_at IS NOT NULL AND test_expires_at <= UTC_TIMESTAMP()";
    $params = [];
    if ($userId !== null && $userId !== '') {
        $sql .= " AND EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id=companies.id AND cm.user_id=?)";
        $params[] = $userId;
    }
    $sql .= " ORDER BY test_expires_at LIMIT 20";
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    $expired = $stmt->fetchAll();
    $deleted = [];
    foreach ($expired as $row) {
        $companyId = (string)$row['id'];
        $actorId = trim((string)($row['test_created_by'] ?? ''));
        if ($actorId === '') {
            $owner = db()->prepare("SELECT user_id FROM company_members WHERE company_id=? AND role='owner' ORDER BY created_at LIMIT 1");
            $owner->execute([$companyId]);
            $actorId = (string)($owner->fetchColumn() ?: '');
        }
        if ($actorId === '') continue;
        try {
            operations_company_delete_assert_schema_safe([], $companyId);
            $result = db_transaction_retry(function () use ($companyId, $actorId, $row): array {
                $lock = db()->prepare('SELECT id FROM companies WHERE id=? AND test_mode=1 AND test_expires_at<=UTC_TIMESTAMP() FOR UPDATE');
                $lock->execute([$companyId]);
                if (!$lock->fetchColumn()) return [];
                $summary = operations_company_record_summary($companyId);
                operations_delete_company_rows($companyId);
                db()->prepare('DELETE FROM companies WHERE id=?')->execute([$companyId]);
                db()->prepare('INSERT INTO company_deletion_log
                    (id,deleted_company_id,company_name,deleted_by,backup_confirmed,record_summary_json)
                    VALUES (?,?,?,?,0,?)')->execute([
                        new_id('companydelete'), $companyId, (string)$row['name'], $actorId,
                        json_encode(['automaticTestModeExpiry'=>true,'recordsBeforeDeletion'=>$summary,'expiredAfterDays'=>4], JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),
                    ]);
                return $summary;
            });
            // A concurrent change can make the locked row ineligible. No confirmed deletion means no transition.
            if ($result === []) continue;
            tegh_deletion_register_add('company', $companyId, ['by' => 'test-mode-expiry']);
            operations_remove_company_storage(private_storage_root() . '/' . $companyId);
            $deleted[] = ['id'=>$companyId,'name'=>(string)$row['name'],'summary'=>$result];
        } catch (Throwable $error) {
            record_system_incident('An expired Test Mode company could not be removed.',500,'test_company_cleanup_failed',$error,[
                'source'=>'background_error','route'=>'platform/maintenance','companyId'=>$companyId,
            ]);
            error_log('Tegh test company cleanup request=' . request_id() . ' company=' . $companyId . ' ' . $error::class . ': ' . $error->getMessage());
        }
    }
    return $deleted;
}

/**
 * R159: the permanent deletion of a company, shared by the platform owner's approval of a deletion request
 * (admin/deletion-requests), the platform-owner override (admin/companies) and operations/company-delete.
 * $inTransaction runs inside the deletion's transaction (for example to mark the request approved), so both happen or neither.
 */
function operations_company_delete_execute(array $actor, string $companyId, string $expectedName, bool $backupConfirmed, array $logExtra = [], ?callable $inTransaction = null): array
{
    operations_company_delete_assert_schema_safe($actor, $companyId);
    $storage = private_storage_root() . '/' . $companyId;
    $result = db_transaction_retry(function () use ($actor, $companyId, $expectedName, $backupConfirmed, $logExtra, $inTransaction): array {
        $lock = db()->prepare('SELECT id, name FROM companies WHERE id = ? FOR UPDATE');
        $lock->execute([$companyId]);
        $company = $lock->fetch();
        if (!$company) fail('The selected company is already unavailable.', 409, 'company_already_deleted');
        if (!hash_equals((string)$company['name'], $expectedName)) fail('The company name changed. Reload and confirm again.', 409, 'company_changed');

        $summary = operations_company_record_summary($companyId);
        $deletedRows = operations_delete_company_rows($companyId);

        $deleteCompany = db()->prepare('DELETE FROM companies WHERE id = ?');
        $deleteCompany->execute([$companyId]);
        if ($deleteCompany->rowCount() !== 1) {
            throw new RuntimeException('The company row was not deleted.');
        }

        db()->prepare('INSERT INTO company_deletion_log
            (id, deleted_company_id, company_name, deleted_by, backup_confirmed, record_summary_json)
            VALUES (?, ?, ?, ?, ?, ?)')->execute([
                new_id('companydelete'),
                $companyId,
                $company['name'],
                $actor['id'],
                $backupConfirmed ? 1 : 0,
                json_encode($logExtra + [
                    'recordsBeforeDeletion' => $summary,
                    'rowsDeletedExplicitly' => $deletedRows,
                    'requestId' => request_id(),
                ], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
            ]);
        if ($inTransaction) $inTransaction();

        return ['summary' => $summary, 'deletedRows' => $deletedRows];
    });

    tegh_deletion_register_add('company', $companyId, ['by' => (string)($actor['id'] ?? '')]); // R164: after commit

    // Storage cleanup is deliberately best-effort after the database commit.
    // A file-permission problem must not misreport a successful deletion as a
    // failed accounting transaction.
    $storageCleanup = operations_remove_company_storage($storage);
    return $result + ['storageCleanup' => $storageCleanup['status']];
}

function operations_company_delete(array $user,array $company): never
{
    require_method('POST');
    require_csrf();
    require_company_permission($company,'company.delete');
    $input = request_json();
    $typed = clean_text($input['companyName'] ?? '', 'Company name', 160);
    if (!hash_equals((string)$company['name'], $typed)) {
        fail('Type the company name exactly as shown.', 409, 'company_name_mismatch');
    }
    operations_owner_password($user, (string)($input['password'] ?? ''));
    if (empty($input['backupConfirmed'])) {
        fail('Confirm that a final company backup has been downloaded.', 409, 'company_backup_required');
    }
    // R159: permanent deletion is done by Tegh support. A company owner sends a deletion request
    // (companies/deletion-request); only the platform owner deletes directly.
    if (platform_role_for_user((string)$user['id']) !== 'platform_owner') {
        fail('Permanent deletion is done by Tegh support. Send a deletion request from Account & Access; you can archive the company now.', 409, 'company_delete_by_request');
    }

    $companyId = (string)$company['id'];
    $result = operations_company_delete_execute($user, $companyId, (string)$company['name'], true);
    $transition=tegh_deletion_transition_payload($user,[$companyId]);

    json_response([
        'deleted' => true,
        'companyId' => $companyId,
        'deletedCompanyIds' => $transition['deletedCompanyIds'],
        'replacementCompanyId' => $transition['replacementCompanyId'],
        'replacementCompanyName' => $transition['replacementCompanyName'],
        'storageCleanup' => $result['storageCleanup'],
        'storageCleanupNeedsAttention' => $result['storageCleanup'] === 'pending',
        'recordSummary' => $result['summary'],
    ]);
}
