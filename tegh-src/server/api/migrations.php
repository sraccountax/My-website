<?php
declare(strict_types=1);
require_once __DIR__ . '/migrations_v18_v32.php'; // Stage B split
require_once __DIR__ . '/migrations_v33_v39.php'; // Stage B split

/** Both endpoints run the same read-only readiness scan (prepare requires CSRF). */
function schema_readonly_startup_request(): bool
{
    $route = trim((string)($_GET['route'] ?? $_SERVER['PATH_INFO'] ?? ''), '/');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    return ($method === 'GET' && $route === 'startup/status')
        || ($method === 'POST' && $route === 'startup/prepare');
}

/** Request-only actual contracts. No cross-request trust or schema-version shortcut. */
function schema_startup_contract_rows(string $kind, string $table): ?array
{
    if (!schema_readonly_startup_request()) return null;
    static $snapshots=[];
    if (!isset($snapshots[$kind])) {
        $queries=[
            'columns'=>'SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,CHARACTER_SET_NAME,COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()',
            'indexes'=>'SELECT TABLE_NAME,INDEX_NAME,COLUMN_NAME,NON_UNIQUE,SEQ_IN_INDEX,SUB_PART,COLLATION FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX',
            'foreignKeys'=>'SELECT k.TABLE_NAME,k.CONSTRAINT_NAME,k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,rc.UPDATE_RULE,rc.DELETE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS rc ON rc.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND rc.TABLE_NAME=k.TABLE_NAME AND rc.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.CONSTRAINT_SCHEMA=DATABASE() ORDER BY k.TABLE_NAME,k.CONSTRAINT_NAME,k.ORDINAL_POSITION',
            'checks'=>"SELECT tc.TABLE_NAME,tc.CONSTRAINT_NAME,cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME WHERE tc.CONSTRAINT_SCHEMA=DATABASE() AND tc.CONSTRAINT_TYPE='CHECK'",
        ];
        if(!isset($queries[$kind]))throw new InvalidArgumentException('Unknown startup contract kind.');
        $snapshots[$kind]=[];
        if($kind==='foreignKeys'){
            // R185: the same rows as the KEY_COLUMN_USAGE/REFERENTIAL_CONSTRAINTS join above, read as two plain
            // catalogue queries and joined here. MariaDB evaluates the joined form by opening every table twice
            // (about 300 ms per sign-in on the test server); the two separate reads take about 30 ms.
            $rules=[];
            foreach(db()->query('SELECT TABLE_NAME,CONSTRAINT_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()')->fetchAll(PDO::FETCH_ASSOC) as $rule){$rule=array_change_key_case($rule,CASE_UPPER);$rules[$rule['TABLE_NAME']."\0".$rule['CONSTRAINT_NAME']]=$rule;}
            foreach(db()->query('SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION')->fetchAll(PDO::FETCH_ASSOC) as $row){
                $row=array_change_key_case($row,CASE_UPPER);$rule=$rules[$row['TABLE_NAME']."\0".$row['CONSTRAINT_NAME']]??null;if($rule===null)continue;
                $row['UPDATE_RULE']=$rule['UPDATE_RULE'];$row['DELETE_RULE']=$rule['DELETE_RULE'];$snapshots[$kind][$row['TABLE_NAME']][]=$row;
            }
            return $snapshots[$kind][$table]??[];
        }
        foreach(db()->query($queries[$kind])->fetchAll(PDO::FETCH_ASSOC) as $row){$row=array_change_key_case($row,CASE_UPPER);$snapshots[$kind][$row['TABLE_NAME']][]=$row;}
    }
    return $snapshots[$kind][$table]??[];
}

/** Positive metadata snapshot for the read-only startup scan; never used by mutations. */
function schema_startup_metadata(string $kind): array
{
    if (!schema_readonly_startup_request()) return [];
    static $snapshots = [];
    if (isset($snapshots[$kind])) return $snapshots[$kind];
    $queries = [
        'tables' => 'SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE()',
        'columns' => 'SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=DATABASE()',
        'indexes' => 'SELECT table_name,index_name FROM information_schema.statistics WHERE table_schema=DATABASE()',
        'constraints' => 'SELECT table_name,constraint_name FROM information_schema.table_constraints WHERE table_schema=DATABASE()',
    ];
    if (!isset($queries[$kind])) throw new InvalidArgumentException('Unknown schema metadata kind.');
    $positive = [];
    foreach (db()->query($queries[$kind])->fetchAll(PDO::FETCH_NUM) as $row) $positive[implode("\0", $row)] = true;
    return $snapshots[$kind] = $positive;
}

function schema_table_exists(string $table): bool
{
    // Startup status is a read-only readiness scan and repeats the same probes
    // across many schema revisions. Cache only positive results, for this
    // request/route only; migration and mutation requests always query afresh.
    static $present = [];
    $cacheable = schema_readonly_startup_request();
    if ($cacheable && isset($present[$table])) return true;
    if ($cacheable && isset(schema_startup_metadata('tables')[$table])) return true;
    $stmt = db()->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
    $stmt->execute([$table]);
    $exists = (int)$stmt->fetchColumn() > 0;
    if ($cacheable && $exists) $present[$table] = true;
    return $exists;
}

function schema_column_exists(string $table, string $column): bool
{
    static $present = [];
    $cacheable = schema_readonly_startup_request();
    if ($cacheable && isset($present[$table][$column])) return true;
    if ($cacheable && isset(schema_startup_metadata('columns')[$table."\0".$column])) return true;
    $stmt = db()->prepare('SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?');
    $stmt->execute([$table, $column]);
    $exists = (int)$stmt->fetchColumn() > 0;
    if ($cacheable && $exists) $present[$table][$column] = true;
    return $exists;
}

/** R228 V-58: true when a failed ALTER failed only because a concurrent request already made the same change
 *  (1060 duplicate column, 1061 duplicate index name). Schema set-up runs inside ordinary requests, so two first
 *  requests on a new or upgraded database can both try to add the same column. */
function schema_change_already_applied(Throwable $e, int $code): bool
{
    return $e instanceof PDOException && (int)($e->errorInfo[1] ?? 0) === $code;
}

function schema_add_column(string $table, string $column, string $definition): void
{
    if (!schema_column_exists($table, $column)) {
        try {
            db()->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
        } catch (Throwable $e) {
            if (!schema_change_already_applied($e, 1060) || !schema_column_exists($table, $column)) throw $e;
        }
    }
}

function schema_column_nullable(string $table, string $column): bool
{
    $stmt = db()->prepare('SELECT is_nullable FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?');
    $stmt->execute([$table, $column]);
    return strtoupper((string)$stmt->fetchColumn()) === 'YES';
}

function schema_constraint_exists(string $table, string $constraint): bool
{
    if (isset(schema_startup_metadata('constraints')[$table."\0".$constraint])) return true;
    $stmt = db()->prepare('SELECT COUNT(*) FROM information_schema.table_constraints
        WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = ?');
    $stmt->execute([$table, $constraint]);
    return (int)$stmt->fetchColumn() > 0;
}

function schema_index_exists(string $table,string $index): bool
{
    if (isset(schema_startup_metadata('indexes')[$table."\0".$index])) return true;
    $stmt=db()->prepare('SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=?');
    $stmt->execute([$table,$index]);
    return (int)$stmt->fetchColumn()>0;
}

function schema_add_index(string $table,string $index,string $columns,bool $unique=false): void
{
    if(!schema_index_exists($table,$index)){
        $kind=$unique?'UNIQUE INDEX':'INDEX';
        try{
            db()->exec("ALTER TABLE `$table` ADD $kind `$index` ($columns)");
        }catch(Throwable $e){
            // R228 V-58: a concurrent request added the same index.
            if(!schema_change_already_applied($e,1061)||!schema_index_exists($table,$index))throw $e;
        }
    }
}

/** Best-effort CHECK constraint for shared-hosting MySQL/MariaDB compatibility. */
function schema_try_add_check(string $table, string $constraint, string $expression): void
{
    if (schema_constraint_exists($table, $constraint)) return;
    try {
        db()->exec("ALTER TABLE `$table` ADD CONSTRAINT `$constraint` CHECK ($expression)");
    } catch (Throwable $ignored) {
        // Older MySQL/MariaDB variants may not support/enforce named CHECK constraints.
        // Application validation remains authoritative; a missing optional CHECK must not
        // make the accounting workspace unavailable.
    }
}










/**
 * Upgrade owner installations in place. Every operation is independently
 * idempotent because IONOS MySQL/MariaDB DDL implicitly commits.
 */

function run_nonblocking_startup_maintenance(callable $callback, string $code): void
{
    try {
        $callback();
    } catch (Throwable $error) {
        // Release/data-maintenance repairs must never make an otherwise compatible
        // accounting database unavailable at sign-in. The exception is still
        // recorded for Platform Owner review.
        try {
            if (function_exists('record_system_incident')) {
                record_system_incident(
                    'A non-critical Tegh startup maintenance task could not be completed.',
                    500,
                    $code,
                    $error,
                    ['source'=>'startup_optional_maintenance'],
                );
            } else {
                error_log('Tegh optional startup maintenance failed ['.$code.']: '.$error->getMessage());
            }
        } catch (Throwable $loggingError) {
            error_log('Tegh optional startup maintenance failed ['.$code.']: '.$error->getMessage());
        }
    }
}

function core_accounting_schema_ready(): bool
{
    // Conservative readiness check used only to keep normal sign-in available
    // when an additive AI/maintenance migration fails. It does not claim that
    // every optional Tegh feature is ready.
    foreach (['app_meta','users','sessions','companies','company_members','accounts','journal_entries','journal_lines','bank_transactions','customers','vendors','invoices','bills'] as $table) {
        if (!schema_table_exists($table)) return false;
    }
    return schema_column_exists('bank_transactions','suggested_account_id')
        && schema_column_exists('invoices','is_opening_document')
        && schema_column_exists('bills','is_opening_document');
}

function current_database_schema_version(): int
{
    if (!schema_table_exists('app_meta')) return 0;
    $stmt=db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key='schema_version' LIMIT 1");
    $stmt->execute();
    return (int)($stmt->fetchColumn() ?: 0);
}

function ensure_current_schema(?array $migrationActor = null): void
{
    if (!schema_table_exists('app_meta')) return;
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_version' LIMIT 1");
    $stmt->execute();
    $version = (int)($stmt->fetchColumn() ?: 0);
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v4_data_ready' LIMIT 1");
    $stmt->execute();
    $v4DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v5_data_ready' LIMIT 1");
    $stmt->execute();
    $v5DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v6_data_ready' LIMIT 1");
    $stmt->execute();
    $v6DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v7_data_ready' LIMIT 1");
    $stmt->execute();
    $v7DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v8_data_ready' LIMIT 1");
    $stmt->execute();
    $v8DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v9_data_ready' LIMIT 1");
    $stmt->execute();
    $v9DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v10_data_ready' LIMIT 1");
    $stmt->execute();
    $v10DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v11_data_ready' LIMIT 1");
    $stmt->execute();
    $v11DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v12_data_ready' LIMIT 1");
    $stmt->execute();
    $v12DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v13_data_ready' LIMIT 1");
    $stmt->execute();
    $v13DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v14_data_ready' LIMIT 1");
    $stmt->execute();
    $v14DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v15_data_ready' LIMIT 1");
    $stmt->execute();
    $v15DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v16_data_ready' LIMIT 1");
    $stmt->execute();
    $v16DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v17_data_ready' LIMIT 1");
    $stmt->execute();
    $v17DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v18_data_ready' LIMIT 1");
    $stmt->execute();
    $v18DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v19_data_ready' LIMIT 1");
    $stmt->execute();
    $v19DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v20_data_ready' LIMIT 1");
    $stmt->execute();
    $v20DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v21_data_ready' LIMIT 1");
    $stmt->execute();
    $v21DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v34_data_ready' LIMIT 1");
    $stmt->execute();
    $v34DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v35_data_ready' LIMIT 1");
    $stmt->execute();
    $v35DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v36_data_ready' LIMIT 1");
    $stmt->execute();
    $v36DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v37_data_ready' LIMIT 1");
    $stmt->execute();
    $v37DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v38_data_ready' LIMIT 1");
    $stmt->execute();
    $v38DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $stmt = db()->prepare("SELECT meta_value FROM app_meta WHERE meta_key = 'schema_v39_data_ready' LIMIT 1");
    $stmt->execute();
    $v39DataReady = (string)($stmt->fetchColumn() ?: '') === '1';
    $v4Ready = schema_table_exists('invoice_templates')
        && schema_table_exists('document_sequences')
        && schema_column_exists('customers', 'billing_address')
        && schema_column_exists('invoices', 'template_snapshot_json')
        && schema_column_exists('invoice_lines', 'foreign_unit_price_cents');
    $v5Ready = schema_table_exists('analytic_accounts')
        && schema_table_exists('budgets')
        && schema_table_exists('fixed_assets')
        && schema_table_exists('recurring_journal_templates')
        && schema_column_exists('recurring_journal_templates', 'anchor_day')
        && schema_table_exists('recurring_invoice_profiles')
        && schema_column_exists('recurring_invoice_profiles', 'anchor_day')
        && schema_table_exists('recurring_bill_profiles')
        && schema_column_exists('recurring_bill_profiles', 'anchor_day')
        && schema_table_exists('invoice_followups')
        && schema_table_exists('cash_flow_mappings');
    $v6Ready = schema_table_exists('statement_previews')
        && schema_table_exists('period_locks')
        && schema_table_exists('statutory_rates')
        && schema_table_exists('employer_levy_profiles')
        && schema_table_exists('payroll_verifications')
        && schema_table_exists('payroll_journal_drafts')
        && schema_column_exists('companies', 'module_mode')
        && schema_column_exists('accounts', 'gifi_code')
        && schema_column_exists('reconciliations', 'period_start')
        && schema_column_exists('employer_levy_rates', 'rate_decimal')
        && schema_column_exists('import_batches', 'preview_id')
        && schema_table_exists('company_deletion_log');
    $v7Ready = schema_table_exists('ai_agent_incidents')
        && schema_table_exists('ai_agent_workflow_sessions');
    $v8Ready = schema_column_exists('companies', 'test_mode')
        && schema_column_exists('companies', 'test_expires_at')
        && schema_column_exists('companies', 'test_created_by');
    $v9Ready = schema_table_exists('vouchers') && schema_table_exists('voucher_sequences')
        && schema_table_exists('notifications') && schema_table_exists('company_invitations')
        && schema_table_exists('official_rate_releases') && schema_table_exists('audit_integrity_runs')
        && schema_table_exists('backup_restore_log') && schema_column_exists('audit_log','entry_hash');
    $v10Ready = schema_table_exists('registration_attempts') && schema_table_exists('outbound_emails') && schema_table_exists('support_requests')
        && schema_table_exists('products_services') && schema_table_exists('aging_profiles')
        && schema_column_exists('users','platform_role') && schema_column_exists('users','account_plan')
        && schema_column_exists('company_invitations','delivery_status')
        && schema_column_exists('invoice_lines','product_service_id');
    $v11Ready = schema_column_exists('companies','fiscal_year_end_date')
        && schema_column_exists('companies','books_start_date')
        && schema_column_exists('company_invitations','scope')
        && schema_table_exists('opening_balance_drafts')
        && schema_table_exists('client_error_events');
    $v12Ready = schema_column_exists('vendors','address')
        && schema_column_exists('vendors','default_terms_days')
        && schema_column_exists('bills','payment_terms_days')
        && schema_table_exists('voucher_draft_payloads');
    $v13Ready = schema_table_exists('party_payments')
        && schema_column_exists('party_payments','applied_cents');
    $v14Ready = schema_column_exists('ai_agent_incidents','resolution_note')
        && schema_column_exists('ai_agent_incidents','resolved_at')
        && schema_column_exists('ai_agent_incidents','resolved_by');
    $v15Ready = schema_column_exists('users','deleted_at')
        && schema_column_exists('users','deleted_by');
    $v16Ready = schema_table_exists('platform_audit_log');
    $v17Ready = schema_column_exists('company_members','status')
        && schema_column_exists('company_members','updated_by')
        && schema_column_exists('company_members','revoked_at');
    $v18Ready = schema_table_exists('platform_incident_log');
    $v19Ready = schema_table_exists('transaction_sequences')
        && schema_table_exists('bank_match_groups') && schema_table_exists('bank_match_bank_items')
        && schema_table_exists('bank_match_book_items') && schema_table_exists('reconciliation_match_groups')
        && schema_column_exists('companies','pst_registered') && schema_column_exists('bills','gst_hst_cents')
        && schema_column_exists('bills','pst_cents') && schema_column_exists('payroll_runs','gl_status')
        && schema_column_exists('bank_transactions','reference')
        && schema_column_exists('bank_match_groups','adjustment_reversal_journal_entry_id');
    $v20Ready = schema_table_exists('password_reset_requests');
    $v21Ready = schema_column_exists('invoices', 'is_recurring')
        && schema_column_exists('bills', 'is_recurring');
    $v22Ready = schema_column_exists('invoice_templates','layout_style')
        && schema_column_exists('invoice_templates','business_name_override')
        && schema_column_exists('invoice_templates','tax_number_override')
        && schema_column_exists('invoice_templates','logo_data')
        && schema_column_exists('payroll_remittances','bank_transaction_id')
        && schema_column_nullable('payroll_remittances','journal_entry_id');
    $v23Ready = schema_column_exists('invoice_templates','font_family');
    $v24Ready = schema_column_exists('bills','product_service_id')
        && schema_index_exists('bills','bills_product_service_idx')
        && schema_constraint_exists('bills','bills_product_service_fk');
    $v25Ready = schema_column_exists('bills','quantity_milli');
    $v26Ready = schema_column_exists('expenses','gst_hst_cents')
        && schema_column_exists('expenses','pst_cents')
        && schema_column_exists('expenses','tax_entry_mode');
    $v27Ready = schema_column_exists('expenses','currency')
        && schema_column_exists('expenses','exchange_rate_micros')
        && schema_column_exists('expenses','foreign_total_cents')
        && schema_table_exists('ai_agent_action_authorizations')
        && schema_table_exists('ai_agent_preferences');
    $v28Ready = schema_column_exists('companies','reporting_framework');
    $v29Ready = schema_table_exists('ai_agent_result_sets') && schema_table_exists('ai_agent_tasks');
    $v30Ready = schema_column_exists('customers','contact_name') && schema_column_exists('customers','status')
        && schema_column_exists('vendors','contact_name') && schema_column_exists('vendors','status')
        && schema_column_exists('invoices','import_reference') && schema_index_exists('invoices','invoices_company_import_ref_uq')
        && schema_column_exists('bills','import_reference') && schema_index_exists('bills','bills_company_import_ref_uq')
        && schema_table_exists('party_opening_balances') && schema_table_exists('data_import_previews');
    $v31Ready = schema_column_exists('accounts','description') && schema_table_exists('company_system_accounts');
    $v32Ready = schema_column_exists('invoices','is_opening_document') && schema_column_exists('bills','is_opening_document') && schema_table_exists('opening_document_imports');
    $v33Ready = schema_table_exists('ai_agent_learning_events') && schema_table_exists('ai_agent_learned_rules') && schema_table_exists('ai_agent_improvements') && schema_table_exists('ai_agent_behavior_versions') && schema_table_exists('ai_agent_review_runs');
    $v34Ready = schema_table_exists('ai_agent_conversations')
        && schema_table_exists('ai_agent_memories')
        && schema_table_exists('ai_agent_memory_history')
        && schema_table_exists('ai_agent_plans')
        && schema_column_exists('ai_agent_action_authorizations','conversation_id')
        && schema_column_exists('ai_agent_action_authorizations','operation_key')
        && schema_column_exists('ai_agent_tasks','conversation_id')
        && schema_column_exists('ai_agent_result_sets','conversation_id');
    $v35Ready = native_agent_schema_status()['ready'];
    $v36Ready = native_ap_ar_schema_status()['ready'];
    $v37Ready = financial_analysis_schema_status()['ready'];
    $v38Ready = payroll_tax_autonomy_schema_status()['ready'];
    $v39Ready = release_v39_schema_status()['ready'];
    $throughV17Ready = $v4Ready && $v4DataReady && $v5Ready && $v5DataReady
        && $v6Ready && $v6DataReady && $v7Ready && $v7DataReady
        && $v8Ready && $v8DataReady && $v9Ready && $v9DataReady
        && $v10Ready && $v10DataReady && $v11Ready && $v11DataReady
        && $v12Ready && $v12DataReady && $v13Ready && $v13DataReady
        && $v14Ready && $v14DataReady && $v15Ready && $v15DataReady
        && $v16Ready && $v16DataReady && $v17Ready && $v17DataReady;
    if ($version >= 39 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready && $v36Ready && $v37Ready && $v38Ready) {
        if($v39Ready){
        if (!$v34DataReady || !$v35DataReady || !$v36DataReady || !$v37DataReady || !$v38DataReady || !$v39DataReady) {
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v37_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v38_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v39_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        }
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
        }
    }
    if ($version >= 38 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready && $v36Ready && $v37Ready && $v38Ready) {
        ensure_v39_delivery_collection_close_schema();
        $v39Status=release_v39_schema_status();
        if(!$v39Status['ready'])throw new RuntimeException('Schema 39 delivery and review storage is incomplete: '.json_encode($v39Status,JSON_UNESCAPED_SLASHES));
        foreach(['34','35','36','37','38','39'] as $readyVersion)db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v{$readyVersion}_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','39') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 37 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready && $v36Ready && $v37Ready) {
        ensure_v38_payroll_tax_autonomy_schema();
        $v38Status=payroll_tax_autonomy_schema_status();
        if(!$v38Status['ready'])throw new RuntimeException('Schema 38 Payroll/Tax Agent storage is incomplete: '.json_encode($v38Status,JSON_UNESCAPED_SLASHES));
        foreach(['34','35','36','37','38'] as $readyVersion)db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v{$readyVersion}_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','38') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 36 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready && $v36Ready) {
        ensure_v37_financial_analysis_schema();
        $v37Status=financial_analysis_schema_status();
        if(!$v37Status['ready'])throw new RuntimeException('Schema 37 Financial Analyst storage is incomplete: '.json_encode($v37Status,JSON_UNESCAPED_SLASHES));
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v37_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','37') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 36 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready && $v36Ready) {
        if (!$v34DataReady || !$v35DataReady || !$v36DataReady) {
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        }
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 35 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready && $v35Ready) {
        ensure_v36_native_ap_ar_schema();
        $v36Status=native_ap_ar_schema_status();
        if(!$v36Status['ready'])throw new RuntimeException('Schema 36 AP/AR storage is incomplete: '.json_encode($v36Status,JSON_UNESCAPED_SLASHES));
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','36') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 34 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready && $v34Ready) {
        ensure_v35_native_agent_schema();
        $v35Status=native_agent_schema_status();
        if(!$v35Status['ready'])throw new RuntimeException('Schema 35 native-agent storage is incomplete: '.json_encode($v35Status,JSON_UNESCAPED_SLASHES));
        ensure_v36_native_ap_ar_schema();
        $v36Status=native_ap_ar_schema_status();
        if(!$v36Status['ready'])throw new RuntimeException('Schema 36 AP/AR storage is incomplete: '.json_encode($v36Status,JSON_UNESCAPED_SLASHES));
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','36') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 33 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready && $v33Ready) {
        // Tegh 4.3 introduced Schema 34. Earlier builds incorrectly returned from
        // the Schema 33 fast path before creating the durable human-agent tables.
        // Repair that upgrade deterministically and idempotently here.
        ensure_v34_human_agent_schema();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','34') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        run_nonblocking_startup_maintenance('ensure_v4140_gifi_mapping_repair','startup_gifi_repair_failed');
        run_nonblocking_startup_maintenance('ensure_default_invoice_templates','startup_invoice_template_seed_failed');
        return;
    }
    if ($version >= 32 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready && $v32Ready) {
        ensure_v33_ai_learning_schema();
        ensure_v4140_gifi_mapping_repair();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','33') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v33_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 31 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready && $v31Ready) {
        ensure_v32_opening_document_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','32') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v32_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 30 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready && $v30Ready) {
        ensure_v31_accounting_import_schema($migrationActor);
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','31') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v31_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 29 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready && $v29Ready) {
        ensure_v30_master_import_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','30') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v30_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 28 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready && $v28Ready) {
        ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 27 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready && $v27Ready) {
        ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v28_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 26 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready && $v26Ready) {
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v27_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 25 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready && $v25Ready) {
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
            db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v26_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 24 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready && $v24Ready) {
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v25_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v26_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 23 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready && $v23Ready) {
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v24_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 22 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady && $v22Ready) {
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v23_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v24_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 21 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady
        && $v20Ready && $v20DataReady && $v21Ready && $v21DataReady) {
        ensure_v22_invoice_template_and_payroll_match_schema();
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v22_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v23_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v24_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 20 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady && $v20Ready && $v20DataReady) {
        ensure_v21_recurring_document_flags();
        ensure_v22_invoice_template_and_payroll_match_schema();
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v21_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 19 && $throughV17Ready && $v18Ready && $v18DataReady && $v19Ready && $v19DataReady) {
        ensure_v20_release_audit_schema();
        ensure_v21_recurring_document_flags();
        ensure_v22_invoice_template_and_payroll_match_schema();
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v20_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v21_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 18 && $throughV17Ready && $v18Ready && $v18DataReady) {
        ensure_v19_accounting_integrity_schema();
        ensure_v20_release_audit_schema();
        ensure_v21_recurring_document_flags();
        ensure_v22_invoice_template_and_payroll_match_schema();
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v19_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v20_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v21_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    if ($version >= 17 && $throughV17Ready) {
        ensure_v18_system_incident_schema();
        ensure_v19_accounting_integrity_schema();
        ensure_v20_release_audit_schema();
        ensure_v21_recurring_document_flags();
        ensure_v22_invoice_template_and_payroll_match_schema();
        ensure_v23_invoice_template_font_schema();
        ensure_v24_bill_product_service_schema();
        ensure_v25_bill_quantity_schema();
        ensure_v26_expense_tax_schema();
        ensure_v27_controls_currency_ai_schema();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
        ensure_default_invoice_templates();
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_version','29') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v18_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v19_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v20_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v21_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
        return;
    }
    // Schema 17: company-level multi-user access. Existing bookkeeper roles
    // become Editor. Membership rows are retained when access is suspended or
    // revoked so historical accounting attribution remains intact.
    if (schema_table_exists('company_members')) {
        db()->exec("ALTER TABLE company_members MODIFY role ENUM('owner','admin','editor','bookkeeper','viewer') NOT NULL DEFAULT 'owner'");
        db()->exec("UPDATE company_members SET role='editor' WHERE role='bookkeeper'");
        db()->exec("ALTER TABLE company_members MODIFY role ENUM('owner','admin','editor','viewer') NOT NULL DEFAULT 'owner'");
        schema_add_column('company_members','status',"ENUM('active','suspended','revoked') NOT NULL DEFAULT 'active' AFTER `role`");
        schema_add_column('company_members','status_reason','VARCHAR(500) NULL AFTER `status`');
        schema_add_column('company_members','updated_by','VARCHAR(64) NULL AFTER `status_reason`');
        schema_add_column('company_members','suspended_at','DATETIME NULL AFTER `updated_by`');
        schema_add_column('company_members','revoked_at','DATETIME NULL AFTER `suspended_at`');
        schema_add_column('company_members','updated_at','TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `created_at`');
        schema_add_index('company_members','company_members_user_status_idx','user_id,status,company_id');
    }
    if (schema_table_exists('company_invitations')) {
        db()->exec("ALTER TABLE company_invitations MODIFY role ENUM('owner','admin','editor','bookkeeper','viewer') NOT NULL DEFAULT 'editor'");
        db()->exec("UPDATE company_invitations SET role='editor' WHERE role='bookkeeper'");
        db()->exec("ALTER TABLE company_invitations MODIFY role ENUM('owner','admin','editor','viewer') NOT NULL DEFAULT 'editor'");
        if (schema_column_exists('company_invitations','scope')) db()->exec("ALTER TABLE company_invitations MODIFY scope ENUM('workspace','company') NOT NULL DEFAULT 'company'");
    }

    // Schema 10: public self-service accounts, direct email delivery,
    // support access, products/services and configurable ageing.
    schema_add_column('users', 'platform_role', "ENUM('platform_owner','member') NOT NULL DEFAULT 'member' AFTER `active`");
    schema_add_column('users', 'deleted_at', "DATETIME NULL AFTER `last_login_at`");
    schema_add_column('users', 'deleted_by', "VARCHAR(64) NULL AFTER `deleted_at`");
    schema_add_column('users', 'account_plan', "ENUM('free_preview') NOT NULL DEFAULT 'free_preview' AFTER `platform_role`");
    schema_add_column('users', 'signup_source', "ENUM('initial_setup','public_signup','invitation') NOT NULL DEFAULT 'public_signup' AFTER `account_plan`");
    schema_add_column('users', 'terms_accepted_at', 'DATETIME NULL AFTER `signup_source`');
    schema_add_column('company_invitations', 'outbound_email_id', 'VARCHAR(64) NULL AFTER `accepted_at`');
    schema_add_column('company_invitations', 'delivery_status', "ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending' AFTER `outbound_email_id`");
    schema_add_column('company_invitations', 'delivery_error', 'VARCHAR(500) NULL AFTER `delivery_status`');
    schema_add_column('company_invitations', 'last_sent_at', 'DATETIME NULL AFTER `delivery_error`');
    schema_add_column('company_invitations', 'scope', "ENUM('workspace','company') NOT NULL DEFAULT 'company' AFTER `email`");
    schema_add_column('companies', 'fiscal_year_end_date', 'DATE NULL AFTER `fiscal_year_end`');
    schema_add_column('companies', 'books_start_date', 'DATE NULL AFTER `fiscal_year_end_date`');
    schema_add_column('vendors', 'address', 'VARCHAR(500) NULL AFTER `email`');
    schema_add_column('vendors', 'default_terms_days', 'INT NOT NULL DEFAULT 30 AFTER `address`');
    schema_add_column('bills', 'payment_terms_days', 'INT NOT NULL DEFAULT 30 AFTER `category_account_id`');
    schema_add_column('invoice_lines', 'product_service_id', 'VARCHAR(64) NULL AFTER `invoice_id`');
    schema_add_column('invoice_lines', 'income_account_id', 'VARCHAR(64) NULL AFTER `product_service_id`');

    db()->exec("CREATE TABLE IF NOT EXISTS registration_attempts (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      email_hash CHAR(64) NOT NULL, ip_hash CHAR(64) NOT NULL,
      successful TINYINT(1) NOT NULL DEFAULT 0,
      attempted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY registration_attempts_ip_idx (ip_hash,attempted_at),
      KEY registration_attempts_email_idx (email_hash,attempted_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS outbound_emails (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NULL, recipient VARCHAR(254) NOT NULL,
      template_key VARCHAR(80) NOT NULL, subject VARCHAR(240) NOT NULL,
      status ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending', attempt_count INT NOT NULL DEFAULT 0,
      provider_message VARCHAR(500) NULL, created_by VARCHAR(64) NULL, sent_at DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY outbound_emails_company_idx (company_id,created_at), KEY outbound_emails_recipient_idx (recipient,created_at),
      CONSTRAINT outbound_emails_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
      CONSTRAINT outbound_emails_user_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS support_requests (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, requested_by VARCHAR(64) NOT NULL,
      subject VARCHAR(200) NOT NULL, message VARCHAR(2000) NOT NULL,
      status ENUM('pending','in_progress','resolved','closed') NOT NULL DEFAULT 'pending',
      grant_access TINYINT(1) NOT NULL DEFAULT 0, access_expires_at DATETIME NULL, assigned_to VARCHAR(64) NULL,
      resolution_note VARCHAR(2000) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, resolved_at DATETIME NULL,
      KEY support_requests_company_idx (company_id,status,created_at), KEY support_requests_assignee_idx (assigned_to,status),
      CONSTRAINT support_requests_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT support_requests_requester_fk FOREIGN KEY (requested_by) REFERENCES users(id),
      CONSTRAINT support_requests_assignee_fk FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS products_services (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, kind ENUM('product','service') NOT NULL DEFAULT 'service',
      code VARCHAR(60) NULL, name VARCHAR(180) NOT NULL, description VARCHAR(500) NULL,
      unit_price_cents BIGINT NOT NULL DEFAULT 0, taxable TINYINT(1) NOT NULL DEFAULT 1,
      income_account_id VARCHAR(64) NULL, active TINYINT(1) NOT NULL DEFAULT 1, created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY products_services_company_code_uq (company_id,code), KEY products_services_company_idx (company_id,active,name),
      CONSTRAINT products_services_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT products_services_income_fk FOREIGN KEY (income_account_id) REFERENCES accounts(id) ON DELETE SET NULL,
      CONSTRAINT products_services_user_fk FOREIGN KEY (created_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS aging_profiles (
      company_id VARCHAR(64) PRIMARY KEY, ar_cutoff_1 INT NOT NULL DEFAULT 30, ar_cutoff_2 INT NOT NULL DEFAULT 60, ar_cutoff_3 INT NOT NULL DEFAULT 90,
      ap_cutoff_1 INT NOT NULL DEFAULT 30, ap_cutoff_2 INT NOT NULL DEFAULT 60, ap_cutoff_3 INT NOT NULL DEFAULT 90,
      updated_by VARCHAR(64) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT aging_profiles_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT aging_profiles_user_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS opening_balance_drafts (
      company_id VARCHAR(64) NOT NULL, account_id VARCHAR(64) NOT NULL,
      amount_cents BIGINT NOT NULL DEFAULT 0, updated_by VARCHAR(64) NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id,account_id),
      CONSTRAINT opening_balance_drafts_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT opening_balance_drafts_account_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
      CONSTRAINT opening_balance_drafts_user_fk FOREIGN KEY (updated_by) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS client_error_events (
      id VARCHAR(64) PRIMARY KEY, company_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL,
      kind VARCHAR(40) NOT NULL, route VARCHAR(180) NULL, method VARCHAR(12) NULL,
      status INT NULL, code VARCHAR(100) NULL, message VARCHAR(1000) NOT NULL,
      request_id VARCHAR(100) NULL, duration_ms INT NULL, page_path VARCHAR(500) NULL,
      occurred_at DATETIME NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY client_error_events_company_idx (company_id,created_at),
      KEY client_error_events_user_idx (user_id,created_at),
      CONSTRAINT client_error_events_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
      CONSTRAINT client_error_events_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("UPDATE users SET platform_role='platform_owner', signup_source='initial_setup' WHERE id=(SELECT id FROM (SELECT id FROM users ORDER BY created_at,id LIMIT 1) x) AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM users WHERE platform_role='platform_owner' LIMIT 1) y)");

    // Invitations sent before v1.9.3 did not distinguish an independent
    // workspace from access to the sender's company. Preserve owners and
    // active collaborators, but detach unused invitation-created test users.
    if (!$v11DataReady) {
        db()->exec("UPDATE company_invitations ci
            LEFT JOIN users u ON u.id=ci.accepted_by
            SET ci.scope=CASE
              WHEN ci.role='owner' THEN 'company'
              WHEN u.id IS NOT NULL AND u.signup_source<>'invitation' THEN 'company'
              WHEN EXISTS (
                SELECT 1 FROM audit_log al
                WHERE al.company_id=ci.company_id AND al.actor_user_id=ci.accepted_by
                  AND al.action<>'company.invitation_accepted'
              ) THEN 'company'
              ELSE 'workspace'
            END");
        db()->exec("DELETE cm FROM company_members cm
            JOIN company_invitations ci ON ci.company_id=cm.company_id AND ci.accepted_by=cm.user_id
            JOIN users u ON u.id=cm.user_id
            JOIN (
              SELECT user_id,COUNT(*) AS membership_count
              FROM company_members GROUP BY user_id
            ) membership_totals ON membership_totals.user_id=cm.user_id
            WHERE ci.scope='workspace' AND ci.status='accepted'
              AND u.signup_source='invitation' AND cm.role<>'owner'
              AND membership_totals.membership_count=1
              AND NOT EXISTS (
                SELECT 1 FROM audit_log al
                WHERE al.company_id=cm.company_id AND al.actor_user_id=cm.user_id
                  AND al.action<>'company.invitation_accepted'
              )");
    }

    schema_add_column('companies', 'accounting_basis', "ENUM('accrual','cash') NOT NULL DEFAULT 'accrual' AFTER `currency`");

    schema_add_column('invoices', 'currency', "CHAR(3) NOT NULL DEFAULT 'CAD' AFTER `message`");
    schema_add_column('invoices', 'exchange_rate_micros', 'BIGINT NOT NULL DEFAULT 1000000 AFTER `currency`');
    schema_add_column('invoices', 'foreign_subtotal_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `exchange_rate_micros`');
    schema_add_column('invoices', 'foreign_tax_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `foreign_subtotal_cents`');
    schema_add_column('invoices', 'foreign_total_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `foreign_tax_cents`');
    schema_add_column('invoices', 'foreign_balance_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `foreign_total_cents`');

    schema_add_column('import_batches', 'currency', "CHAR(3) NOT NULL DEFAULT 'CAD' AFTER `duplicate_count`");
    schema_add_column('import_batches', 'exchange_rate_micros', 'BIGINT NOT NULL DEFAULT 1000000 AFTER `currency`');

    schema_add_column('bank_transactions', 'currency', "CHAR(3) NOT NULL DEFAULT 'CAD' AFTER `amount_cents`");
    schema_add_column('bank_transactions', 'foreign_amount_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `currency`');
    schema_add_column('bank_transactions', 'exchange_rate_micros', 'BIGINT NOT NULL DEFAULT 1000000 AFTER `foreign_amount_cents`');

    db()->exec("UPDATE invoices i JOIN companies c ON c.id = i.company_id
        SET i.currency = c.currency, i.exchange_rate_micros = 1000000,
            i.foreign_subtotal_cents = i.subtotal_cents, i.foreign_tax_cents = i.tax_cents,
            i.foreign_total_cents = i.total_cents, i.foreign_balance_cents = i.balance_cents
        WHERE i.foreign_total_cents = 0");
    db()->exec("UPDATE import_batches ib JOIN bank_accounts ba ON ba.id = ib.bank_account_id
        SET ib.currency = ba.currency, ib.exchange_rate_micros = 1000000");
    db()->exec("UPDATE bank_transactions bt JOIN bank_accounts ba ON ba.id = bt.bank_account_id
        SET bt.currency = ba.currency, bt.foreign_amount_cents = bt.amount_cents, bt.exchange_rate_micros = 1000000
        WHERE bt.foreign_amount_cents = 0");

    schema_add_column('companies', 'module_mode', "ENUM('accounting','payroll','both') NOT NULL DEFAULT 'both' AFTER `accounting_basis`");
    schema_add_column('companies', 'payroll_posting_mode', "ENUM('automatic','draft','none') NOT NULL DEFAULT 'draft' AFTER `module_mode`");
    schema_add_column('companies', 'tax_reporting_profile', "ENUM('gifi','t2125','none') NOT NULL DEFAULT 'none' AFTER `payroll_posting_mode`");
    schema_add_column('companies', 'test_mode', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `tax_rate_bps`');
    schema_add_column('companies', 'test_expires_at', 'DATETIME NULL AFTER `test_mode`');
    schema_add_column('companies', 'test_created_by', 'VARCHAR(64) NULL AFTER `test_expires_at`');
    schema_add_column('accounts', 'gifi_code', 'VARCHAR(10) NULL AFTER `is_control`');
    schema_add_column('accounts', 't2125_line', 'VARCHAR(30) NULL AFTER `gifi_code`');
    schema_add_column('accounts', 'reporting_group', 'VARCHAR(120) NULL AFTER `t2125_line`');
    schema_add_column('accounts', 'expense_category', 'VARCHAR(120) NULL AFTER `reporting_group`');
    schema_add_column('import_batches', 'preview_id', 'VARCHAR(64) NULL AFTER `source_path`');
    schema_add_column('reconciliations', 'period_start', 'DATE NULL AFTER `bank_account_id`');
    schema_add_column('reconciliations', 'notes', "VARCHAR(1000) NOT NULL DEFAULT '' AFTER `difference_cents`");
    schema_add_column('reconciliations', 'prepared_by', 'VARCHAR(64) NULL AFTER `status`');
    schema_add_column('reconciliations', 'reviewed_by', 'VARCHAR(64) NULL AFTER `prepared_by`');
    schema_add_column('reconciliations', 'reviewed_at', 'DATETIME NULL AFTER `reviewed_by`');
    schema_add_column('reconciliations', 'reopened_by', 'VARCHAR(64) NULL AFTER `reviewed_at`');
    schema_add_column('reconciliations', 'reopened_at', 'DATETIME NULL AFTER `reopened_by`');
    schema_add_column('reconciliations', 'reopen_reason', 'VARCHAR(1000) NULL AFTER `reopened_at`');
    schema_add_column('payroll_runs', 'rate_snapshot_json', 'LONGTEXT NULL AFTER `calculation_version`');
    schema_add_column('payroll_runs', 'employer_levy_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `employer_ei_cents`');
    schema_add_column('payroll_run_items', 'verification_status', "ENUM('unverified','formula_verified','official_verified','difference','manual_override') NOT NULL DEFAULT 'unverified' AFTER `verified_income_tax_cents`");

    // Create the new schema-6 tables only after all referenced legacy columns exist.
    // CREATE TABLE IF NOT EXISTS does not modify existing tables, so ALTERs remain below.
    schema_add_column('audit_log','previous_hash',"CHAR(64) NOT NULL DEFAULT '' AFTER `metadata_json`");
    schema_add_column('audit_log','entry_hash',"CHAR(64) NOT NULL DEFAULT '' AFTER `previous_hash`");
    schema_add_column('audit_log','request_id',"VARCHAR(80) NOT NULL DEFAULT '' AFTER `entry_hash`");
    schema_add_column('audit_log','ip_hash',"CHAR(64) NOT NULL DEFAULT '' AFTER `request_id`");
    schema_add_column('audit_log','user_agent_hash',"CHAR(64) NOT NULL DEFAULT '' AFTER `ip_hash`");
    initialize_schema();
    schema_add_column('ai_agent_incidents', 'resolution_note', 'TEXT NULL AFTER `error_count`');
    schema_add_column('ai_agent_incidents', 'resolved_at', 'DATETIME NULL AFTER `resolution_note`');
    schema_add_column('ai_agent_incidents', 'resolved_by', 'VARCHAR(64) NULL AFTER `resolved_at`');
    schema_add_column('party_payments', 'applied_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `amount_cents`');
    db()->exec("UPDATE party_payments SET applied_cents=amount_cents WHERE applied_cents=0");
    if (!schema_column_nullable('party_payments', 'document_id')) {
        db()->exec('ALTER TABLE party_payments MODIFY document_id VARCHAR(64) NULL');
    }
    schema_add_column('employer_levy_rates', 'rate_decimal', 'DECIMAL(12,8) NULL AFTER `rate_bps`');
    if (schema_column_exists('payroll_remittances','journal_entry_id') && !schema_column_nullable('payroll_remittances','journal_entry_id')) {
        db()->exec('ALTER TABLE payroll_remittances MODIFY journal_entry_id VARCHAR(64) NULL');
    }

    schema_add_column('recurring_journal_templates', 'anchor_day', "TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER `frequency`");
    schema_add_column('recurring_invoice_profiles', 'anchor_day', "TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER `frequency`");
    db()->exec("UPDATE recurring_journal_templates SET anchor_day = DAY(next_run_date) WHERE anchor_day = 1 AND DAY(next_run_date) <> 1");
    db()->exec("UPDATE recurring_invoice_profiles SET anchor_day = DAY(next_invoice_date) WHERE anchor_day = 1 AND DAY(next_invoice_date) <> 1");

    schema_add_column('customers', 'phone', 'VARCHAR(60) NULL AFTER `email`');
    schema_add_column('customers', 'billing_address', 'VARCHAR(500) NULL AFTER `phone`');
    schema_add_column('invoices', 'purchase_order', 'VARCHAR(80) NULL AFTER `foreign_balance_cents`');
    schema_add_column('invoices', 'template_id', 'VARCHAR(64) NULL AFTER `purchase_order`');
    schema_add_column('invoices', 'template_snapshot_json', 'LONGTEXT NULL AFTER `template_id`');
    schema_add_column('invoices', 'customer_snapshot_json', 'LONGTEXT NULL AFTER `template_snapshot_json`');
    schema_add_column('invoice_lines', 'foreign_unit_price_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `tax_cents`');
    schema_add_column('invoice_lines', 'foreign_amount_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `foreign_unit_price_cents`');
    schema_add_column('invoice_lines', 'foreign_tax_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER `foreign_amount_cents`');
    schema_add_column('invoice_lines', 'sort_order', 'INT NOT NULL DEFAULT 0 AFTER `foreign_tax_cents`');

    if (!schema_constraint_exists('invoices', 'invoices_template_fk')) {
        db()->exec('ALTER TABLE invoices ADD CONSTRAINT invoices_template_fk
            FOREIGN KEY (template_id) REFERENCES invoice_templates(id) ON DELETE SET NULL');
    }

    db()->exec("UPDATE invoice_lines il JOIN invoices i ON i.id = il.invoice_id
        SET il.foreign_unit_price_cents = ROUND(il.unit_price_cents * 1000000 / GREATEST(i.exchange_rate_micros, 1)),
            il.foreign_amount_cents = CASE WHEN i.subtotal_cents = 0 THEN 0 ELSE ROUND(i.foreign_subtotal_cents * il.amount_cents / i.subtotal_cents) END,
            il.foreign_tax_cents = CASE WHEN i.tax_cents = 0 THEN 0 ELSE ROUND(i.foreign_tax_cents * il.tax_cents / i.tax_cents) END
        WHERE il.foreign_unit_price_cents = 0 AND il.amount_cents > 0");

    ensure_v22_invoice_template_and_payroll_match_schema();
    ensure_v23_invoice_template_font_schema();
    ensure_v24_bill_product_service_schema();
    ensure_v25_bill_quantity_schema();
    ensure_v26_expense_tax_schema();
    ensure_default_invoice_templates();
    db()->exec("UPDATE invoices i
        JOIN invoice_templates t ON t.company_id = i.company_id AND t.is_default = 1 AND t.active = 1
        SET i.template_id = t.id WHERE i.template_id IS NULL");
    backfill_invoice_v4_snapshots();

    db()->exec("INSERT INTO document_sequences (company_id, document_type, next_number)
        SELECT c.id, 'invoice', GREATEST(1001, COALESCE(MAX(CASE WHEN i.number LIKE 'INV-%' THEN CAST(SUBSTRING(i.number, 5) AS UNSIGNED) END), 1000) + 1)
        FROM companies c LEFT JOIN invoices i ON i.company_id = c.id GROUP BY c.id
        ON DUPLICATE KEY UPDATE next_number = GREATEST(document_sequences.next_number, VALUES(next_number))");

    db()->exec("INSERT INTO company_currencies (company_id, currency_code, rate_to_base_micros, rate_date, active)
        SELECT id, currency, 1000000, CURRENT_DATE, 1 FROM companies
        ON DUPLICATE KEY UPDATE rate_to_base_micros = IF(currency_code = VALUES(currency_code), 1000000, rate_to_base_micros), active = 1");
    db()->exec("INSERT INTO accounting_controls (company_id)
        SELECT id FROM companies ON DUPLICATE KEY UPDATE company_id = VALUES(company_id)");
    ensure_fx_accounts();
    ensure_advanced_accounts();
    ensure_v6_seed_data();
    seed_voucher_sequence_rows();
    backfill_existing_vouchers();
    backfill_audit_hash_chain();
    db()->exec("UPDATE companies SET fiscal_year_end_date=STR_TO_DATE(CONCAT(YEAR(CURRENT_DATE),'-',fiscal_year_end),'%Y-%m-%d')
        WHERE fiscal_year_end_date IS NULL");
    if (schema_table_exists('ai_agent_incidents')) {
        $knownIncident = db()->prepare("UPDATE ai_agent_incidents
            SET status='resolved', resolution_note=?, resolved_at=UTC_TIMESTAMP(), resolved_by=NULL
            WHERE status IN ('open','investigating') AND context_json LIKE ?");
        $knownIncident->execute([
            'Fixed in Tegh 2.0.0. Tegh AI now checks that form controls exist before changing their disabled state, captures browser stacks, and suppresses duplicate error bursts.',
            "%Cannot set properties of null (setting 'disabled')%",
        ]);
    }
    ensure_v18_system_incident_schema();
    ensure_v19_accounting_integrity_schema();
    ensure_v20_release_audit_schema();
    ensure_v21_recurring_document_flags();
    ensure_v28_reporting_framework_schema();
    ensure_v29_ai_agent_schema();
    ensure_v30_master_import_schema();
    ensure_v31_accounting_import_schema($migrationActor);
    ensure_v32_opening_document_schema();
    ensure_v33_ai_learning_schema();
    ensure_v34_human_agent_schema();
    ensure_v35_native_agent_schema();
    ensure_v36_native_ap_ar_schema();
    ensure_v37_financial_analysis_schema();
    ensure_v38_payroll_tax_autonomy_schema();
    ensure_v39_delivery_collection_close_schema();
    ensure_v4140_gifi_mapping_repair();
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v22_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v23_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v24_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v25_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v26_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v27_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v28_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v29_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v30_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v31_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v32_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v33_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v34_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v35_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v36_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v37_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v38_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key,meta_value) VALUES ('schema_v39_data_ready','1') ON DUPLICATE KEY UPDATE meta_value=VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_version', '39')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v4_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v5_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v6_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v7_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v8_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v9_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v10_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v11_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v12_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v13_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v14_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v15_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v16_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v17_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v18_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v19_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v20_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
    db()->exec("INSERT INTO app_meta (meta_key, meta_value) VALUES ('schema_v21_data_ready', '1')
        ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)");
}
