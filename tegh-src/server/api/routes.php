<?php
declare(strict_types=1);

/*
 * Stage B: the API route map. Every route the router dispatches is listed here, grouped by stage and area.
 *
 * index.php runs the stages in order, at the same points as before (some before sign-in and the two-step
 * verification gate, the company routes after every module is loaded). Within a stage the entries are checked
 * top to bottom and every matching entry is called, exactly as the earlier chain of `if ($route === ...)` lines
 * did. Handlers end the request, so in practice the first match wins; keep more specific entries above general
 * ones (for example `operations/authorized-match-post` above `operations`).
 *
 * Entry fields:
 *   route   exact route, or a list of exact routes
 *   prefix  the route starts with this text
 *   call    handler function name
 *   file    file (or list of files) in this folder to load first
 *   args    fixed arguments passed to the handler
 *   cut     pass substr($route, cut) as the last argument; with trim, also trim '/'
 *   pass    'route' passes the whole route
 *   rewrite / to   replace a leading `rewrite` with `to` and continue (old client paths)
 */

/** Base route or any sub-route; the handler gets the rest without slashes (payroll, payroll/run → '', 'run'). */
function tegh_route_area(string $base, string $call, string|array|null $file = null): array
{
    return ['route' => $base, 'prefix' => $base . '/', 'call' => $call, 'cut' => strlen($base), 'trim' => true, 'file' => $file];
}

/** Sub-routes only; the handler gets the text after the prefix (india/gst/returns → 'returns'). */
function tegh_route_sub(string $prefix, string $call, string|array|null $file = null): array
{
    return ['prefix' => $prefix, 'call' => $call, 'cut' => strlen($prefix), 'file' => $file];
}

/** One exact route. */
function tegh_route_exact(string $route, string $call, array $args = [], string|array|null $file = null): array
{
    return ['route' => $route, 'call' => $call, 'args' => $args, 'file' => $file];
}

/** @return array<string, list<array<string, mixed>>> */
function tegh_routes(): array
{
    static $map = null;
    if ($map !== null) return $map;
    $e = 'tegh_route_exact';
    $a = 'tegh_route_area';
    $s = 'tegh_route_sub';
    $map = [
        // Before sign-in; only site_settings_r174.php and legal_r156.php are loaded.
        'public' => [
            $e('public/operator', 'handle_public_operator'), // R156
            $e('site/public', 'handle_site_public'), // R174
            $e('site/policy', 'handle_site_policy_public'),
        ],

        // Sign-in and two-step verification (reachable before the verification gate).
        'auth' => [
            $e('auth/feature-catalog', 'handle_public_feature_catalog'),
            $e('auth/security', 'handle_auth_security'),
            $e('auth/setup', 'handle_setup'),
            $e('auth/login', 'handle_login'),
            $e('auth/register', 'handle_register'),
            $e('auth/me', 'handle_me'),
            $e('auth/client-incident', 'handle_client_incident'),
            $e('auth/logout', 'handle_logout'),
            $e('auth/profile', 'handle_update_profile'),
            $e('auth/change-password', 'handle_change_password'),
            // R164: reachable by an authenticated-but-unverified session.
            $e('auth/mfa/status', 'handle_mfa_status'),
            $e('auth/mfa/enroll-begin', 'handle_mfa_enroll_begin'),
            $e('auth/mfa/enroll-confirm', 'handle_mfa_enroll_confirm'),
            $e('auth/mfa/verify', 'handle_mfa_verify'),
            $e('auth/mfa/email-send', 'handle_mfa_email_send'),
            $e('auth/mfa/devices', 'handle_mfa_devices'),
            $e('auth/mfa/disable', 'handle_mfa_disable'),
            $e('auth/mfa/recovery-codes', 'handle_mfa_recovery_regenerate'),
        ],

        // Database readiness and upgrades (after the verification gate).
        'startup' => [
            $e('startup/migration-preflight', 'handle_tegh_notes_r67_preflight'),
            $e('startup/migration-diagnostic', 'handle_tegh_notes_r67_diagnostic'),
            $e('startup/migrate', 'handle_tegh_notes_r67_upgrade'),
            $e('startup/schema46-migrate', 'handle_tegh_schema46_upgrade'),
            ['route' => ['startup/status', 'startup/prepare'], 'call' => 'handle_startup_status', 'pass' => 'route', 'file' => 'startup_status.php'],
            $e('startup/ai-storage', 'handle_startup_ai_storage', [], 'startup_status.php'),
        ],

        // The home screen and bank register, dispatched before the other modules are loaded.
        'home' => [
            $e('workspace/summary', 'handle_tegh_workspace_summary', [], 'workspace_summary_v5610.php'),
            $e('bank-transactions/list', 'handle_tegh_bank_register', [], 'bank_register_v5910.php'),
        ],

        // Outside session sign-in by design (each handler does its own checks).
        'unauthenticated' => [
            $e('native-agent-scheduler', 'handle_native_agent_scheduler'),
            $e('qa-guardian-scheduler', 'handle_qa_guardian_scheduler'),
            $e('auth/password-reset-request', 'handle_password_reset_request'),
            $e('auth/password-reset-details', 'handle_password_reset_details'),
            $e('auth/password-reset-complete', 'handle_password_reset_complete'),
            // R133: client viewing links.
            ['route' => 'client-view', 'prefix' => 'client-view/', 'call' => 'handle_client_view', 'pass' => 'route', 'file' => 'client_view_r133.php'],
        ],

        // Company work, grouped by area. Order matters only where one entry's route starts another's.
        'company' => [
            // Set-up and company
            $a('onboarding', 'handle_onboarding'), // R157
            $e('tax-codes', 'handle_tax_codes'),
            $e('dashboard-mappings', 'handle_dashboard_mappings', [], 'dashboard_mappings_r141.php'),
            $a('insights', 'handle_insights', 'insights_r144.php'),
            $s('guided/', 'handle_guided_r163', ['workspace_summary_v5610.php', 'guided_r163.php']), // R163
            ['route' => ['companies/archived', 'companies/archive', 'companies/restore', 'companies/deletion-request', 'companies/deletion-request/cancel'], 'call' => 'handle_company_lifecycle', 'cut' => 10], // R159
            $e('companies', 'handle_companies'),
            $s('ledger-currency/', 'handle_ledger_currency_r211'), // R211

            // Sales, purchases and stock
            ['route' => 'documents/trade', 'prefix' => 'documents/trade/', 'call' => 'handle_trade_documents_r213', 'cut' => 15], // R213
            ['route' => 'orders', 'prefix' => 'orders/', 'call' => 'handle_orders_r216', 'cut' => 6], // R216
            ['route' => 'inventory', 'prefix' => 'inventory/', 'call' => 'handle_inventory_r214', 'cut' => 10, 'file' => 'inventory_api_r214.php'], // R214
            $e('workspace', 'handle_workspace'),
            $e('customers', 'handle_customers'),
            $e('party-opening-balance', 'handle_party_opening_balance'),
            $e('invoices/correction', 'handle_invoice_correction_r182', ['']),
            $s('invoices/correction/', 'handle_invoice_correction_r182'),
            $s('invoices/r20/', 'handle_invoice_documents_r20'),
            $e('invoices/lines', 'handle_invoice_lines'), // V-89
            $e('invoices', 'handle_invoices'),
            $e('accounting-notes', 'handle_accounting_notes'),
            $e('tax-presets', 'handle_company_invoice_tax_presets'),
            $e('invoice-templates', 'handle_invoice_templates'),
            $e('expenses', 'handle_expenses'),
            $e('vendors', 'handle_vendors'),
            $e('bills', 'handle_bills'),
            $e('payments', 'handle_party_payments'),
            $e('currencies', 'handle_currencies'),
            $s('currencies/', 'handle_currencies_r181'),

            // India and world payroll
            $e('india/party-address', 'handle_india_party_address_in7a'), // IN-7a
            $e('india/company', 'handle_india_company_in7a'), // IN-7a
            $s('india/gst/', 'handle_india_gst'), // IN-3
            $s('india/tds/', 'handle_india_tds', 'india_tds_in6.php'), // IN-6
            $s('world-payroll/', 'handle_world_payroll', 'world_payroll_r220.php'), // R220
            $s('india/payroll/', 'handle_india_payroll', 'india_payroll_in5.php'), // IN-5
            $s('india/setup/', 'handle_india_setup', 'india_setup_r196.php'), // R196
            $s('india/masters/', 'handle_india_masters', 'india_masters_in2.php'), // IN-2

            // Ledger and imports
            $e('journals', 'handle_manual_journals'),
            $e('journals/bulk', 'handle_bulk_manual_journals'),
            $e('setup/opening-balances', 'handle_opening_balances'),
            $e('period-close', 'handle_period_close'),
            $e('imports', 'handle_imports'),
            $e('imports/upload-start', 'handle_import_upload_start'),
            $e('imports/upload-chunk', 'handle_import_upload_chunk'),
            $e('imports/upload-finish', 'handle_import_upload_finish'),
            $e('imports/delete', 'handle_import_delete'),
            $e('requested-downloads', 'handle_requested_downloads', [], 'requested_downloads.php'),
            $e('attachments', 'handle_attachments'),

            // Banking
            $s('bank-post-operations/', 'handle_tegh_bank_operations'),
            $s('interbank-v5990/', 'handle_tegh_interbank_v5990'),
            $e('bank-transactions/post', 'handle_bank_transaction_post'),
            $e('bank-transactions/reassign', 'handle_bank_transaction_reassign'),
            $e('bank-transactions/categorize', 'handle_bank_transaction_categorize'),
            $e('bank-transactions/exclude', 'handle_bank_transaction_review_state', ['exclude']),
            $e('bank-transactions/restore', 'handle_bank_transaction_review_state', ['restore']),
            $e('bank-transactions/delete', 'handle_bank_transaction_delete'),
            $e('bank-transactions/edit', 'handle_bank_transaction_edit'),
            $e('bank-transactions/add', 'handle_bank_transaction_add'),
            $e('bank-transactions/unpost-preview', 'handle_bank_transaction_unpost_r186', ['preview']),
            $e('bank-transactions/unpost', 'handle_bank_transaction_unpost_r186', ['apply']),
            $s('report-builder/', 'handle_report_builder_r184'),
            $e('reconciliations', 'handle_reconciliations'),

            // Settings, accounts and payroll
            $e('settings', 'handle_settings'),
            $e('accounts', 'handle_accounts'),
            $e('bank-accounts', 'handle_bank_accounts'),
            $a('payroll', 'handle_payroll'),

            // Assistants and analysis
            $e('ai/categorize', 'handle_ai_categorize'),
            $a('ai-research', 'handle_ai_research'),
            $a('agent', 'handle_ai_agent'),
            $a('native-agent', 'handle_native_agent'),
            $a('native-ap-ar', 'handle_native_ap_ar'),
            $a('activity-feed', 'handle_activity_feed', 'activity_feed_r171.php'), // R171
            $a('invoice-intel', 'handle_invoice_intel', 'invoice_intel_r170.php'), // R170
            $e('dashboard/summary', 'handle_dashboard_summary', [], 'dashboard_summary_r177.php'), // R177
            $a('financial-analysis', 'handle_financial_analysis'),
            $a('reports/v5600', 'handle_report_periods_v5600'),
            $a('payroll-tax-agent', 'handle_payroll_tax_agent'),

            // Backup, portal, marketing, privacy and data imports
            $e('backup/export', 'handle_backup_export'),
            $e('backup/restore', 'handle_backup_restore'),
            $a('portal', 'handle_portal'),
            $a('marketing', 'handle_marketing'),
            $a('privacy-operations', 'handle_privacy_operations'),
            $s('data-imports/bank-transaction-categories/', 'handle_tegh_bank_categories'),
            $a('data-imports', 'handle_data_imports'),

            // Administration
            $a('site-admin', 'handle_site_admin'),
            $a('platform', 'handle_platform'),
            $a('admin', 'handle_admin'),
            $a('entitlements', 'handle_entitlements'),
            $a('command-centre', 'handle_command_centre'),
            $a('contextual-assistance', 'handle_contextual_assistance'),
            $a('operations/authorized-match-post', 'handle_authorized_reconciliation'),

            // Report output. A cached 5970 or 5990 client uses the current 5980 definition, never an old loader.
            ['rewrite' => 'professional-output/v5970/', 'to' => 'professional-output/v5980/'],
            ['rewrite' => 'professional-output/v5990/', 'to' => 'professional-output/v5980/'],
            $e('professional-output/v5980/statement-preview', 'handle_bank_preview_output_v5980'),
            $s('professional-output/v5980/', 'handle_report_output_5980'),
            $a('professional-output/v5710', 'handle_professional_output_v5710'),
            $a('professional-output/v5800', 'handle_professional_output_v5800'),

            // Checks, advanced tools, voids and operations
            $a('qa-guardian', 'handle_qa_guardian'),
            $a('advanced', 'handle_advanced'),
            $a('voids', 'handle_voids'),
            $a('operations', 'handle_operations'),
        ],
    ];
    return $map;
}

/**
 * Matches one entry against the route. Returns the handler arguments, or null when the entry does not match.
 * A rewrite entry changes $route (for the entries below it) and never matches.
 */
function tegh_route_match(array $entry, string &$route): ?array
{
    if (isset($entry['rewrite'])) {
        if (str_starts_with($route, $entry['rewrite'])) $route = $entry['to'] . substr($route, strlen($entry['rewrite']));
        return null;
    }
    $hit = (isset($entry['route']) && in_array($route, (array)$entry['route'], true))
        || (isset($entry['prefix']) && str_starts_with($route, $entry['prefix']));
    if (!$hit) return null;
    $args = $entry['args'] ?? [];
    if (($entry['pass'] ?? null) === 'route') $args[] = $route;
    if (isset($entry['cut'])) {
        $rest = substr($route, $entry['cut']);
        $args[] = empty($entry['trim']) ? $rest : trim($rest, '/');
    }
    return $args;
}

/** Runs one stage of the route map. Every matching entry is called, in order. */
function tegh_dispatch_routes(string $stage, string &$route): void
{
    foreach (tegh_routes()[$stage] as $entry) {
        $args = tegh_route_match($entry, $route);
        if ($args === null) continue;
        foreach ((array)($entry['file'] ?? []) as $file) require_once __DIR__ . '/' . $file;
        ($entry['call'])(...$args);
    }
}
