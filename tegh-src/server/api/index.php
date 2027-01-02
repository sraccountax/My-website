<?php
declare(strict_types=1);

try {
    require_once __DIR__ . '/bootstrap.php';

    $route = trim((string)($_GET['route'] ?? ''), '/');
    if ($route === '' && isset($_SERVER['PATH_INFO'])) {
        $route = trim((string)$_SERVER['PATH_INFO'], '/');
    }
    // R229 V-62: a route that carries its own query string (world-payroll/register?from=...&to=...) is split, so the
    // action matches and its parameters reach $_GET. A parameter that was also sent on its own keeps that value.
    if (str_contains($route, '?')) {
        [$route, $routeQuery] = explode('?', $route, 2);
        $route = trim($route, '/');
        parse_str($routeQuery, $routeParams);
        foreach ($routeParams as $key => $value) {
            if (is_string($key) && $key !== 'route' && !array_key_exists($key, $_GET)) $_GET[$key] = $value;
        }
    }

    // R202: retired group routes are rejected before session checks, monitoring and lazy DDL.
    if ($route === 'group' || str_starts_with($route, 'group/')) {
        fail('API route not found.', 404, 'route_not_found', false);
    }

    // Health and authentication are intentionally dispatched before loading
    // accounting modules. A reporting/module problem must never hide sign-in.
    if ($route === 'health') {
        require_method('GET');
        json_response(['ok' => true, 'service' => 'Tegh', 'version' => SR_ACCOUNTAX_VERSION, 'build' => SR_ACCOUNTAX_BUILD, 'schemaVersion' => SR_ACCOUNTAX_SCHEMA_VERSION]);
    }

    // R156: operator details for the public Terms and Privacy pages (no sign-in needed).
    // R174: Site & Release Settings (owner-edited operator details, page wording and published policies) load first.
    require_once __DIR__ . '/site_settings_r174.php';
    require_once __DIR__ . '/legal_r156.php';
    require_once __DIR__ . '/routes.php'; // Stage B: the route map (every route, by stage and area)
    tegh_dispatch_routes('public', $route);

    require_once __DIR__ . '/migrations.php';
    require_once __DIR__ . '/captcha.php';
    require_once __DIR__ . '/edition_in1.php'; // IN-1: Canada / India edition
    require_once __DIR__ . '/india_gst_in3.php'; // IN-3: GST for India companies (inert for Canadian companies)
    require_once __DIR__ . '/auth.php';
    require_once __DIR__ . '/mfa_r164.php';
    require_once __DIR__ . '/monitoring_r164.php';
    tegh_monitor_opportunistic();
    require_once __DIR__ . '/company_profile_r153.php';
    require_once __DIR__ . '/migration_recovery_v5600.php';
    require_once __DIR__ . '/entitlements_v5610.php';
    require_once __DIR__ . '/migration_schema41_v5600.php';
    require_once __DIR__ . '/migration_schema42_v5900.php';
    require_once __DIR__ . '/migration_schema43_v5930.php';
    require_once __DIR__ . '/startup_schema43_v5930.php';
    require_once __DIR__ . '/migration_schema44_v5980.php';
    require_once __DIR__ . '/migration_schema45_v5990.php';
    require_once __DIR__ . '/migration_schema46_r20.php';
    require_once __DIR__ . '/migration_schema46_notes_r67.php';

    // Sign-in and R164 two-step verification routes stay reachable by an authenticated-but-unverified
    // session; the gate below blocks every other route for such a session.
    tegh_dispatch_routes('auth', $route);

    // Enforce two-step verification: an unverified privileged session may reach only the routes
    // allow-listed inside mfa_gate(); everything past this point requires a verified session.
    mfa_gate($route);

    tegh_dispatch_routes('startup', $route);

    // The authenticated home screen has a deliberately small dependency and
    // query surface. Dispatch it before loading unrelated accounting, Payroll,
    // OCR, AI, export, and administration handlers.
    tegh_r221_financial_route_guard($route); // R221 F-05: after the session and schema helpers are loaded
    tegh_dispatch_routes('home', $route);

    require_once __DIR__ . '/companies.php';
    require_once __DIR__ . '/imports.php';
    require_once __DIR__ . '/statement_xlsx_v5990.php';
    require_once __DIR__ . '/invoicing.php';
    require_once __DIR__ . '/master_data.php';
    require_once __DIR__ . '/accounting.php';
    require_once __DIR__ . '/bank_operations_v5980.php';
    require_once __DIR__ . '/interbank_v5990.php';
    require_once __DIR__ . '/bank_register_v5910.php';
    require_once __DIR__ . '/bank_categories_v5980.php';
    require_once __DIR__ . '/payments.php';
    require_once __DIR__ . '/advanced.php';
    require_once __DIR__ . '/financial_analysis_v5600.php';
    require_once __DIR__ . '/report_periods_v5600.php';
    require_once __DIR__ . '/backup.php';
    require_once __DIR__ . '/books.php';
    require_once __DIR__ . '/payroll_rates.php';
    require_once __DIR__ . '/payroll.php';
    require_once __DIR__ . '/operations.php';
    require_once __DIR__ . '/voids.php';
    require_once __DIR__ . '/ai_provider.php';
    require_once __DIR__ . '/ai.php';
    require_once __DIR__ . '/ai_agent.php';
    require_once __DIR__ . '/ai_research.php';
    require_once __DIR__ . '/portal.php';
    require_once __DIR__ . '/marketing.php';
    require_once __DIR__ . '/privacy_operations.php';
    require_once __DIR__ . '/data_imports.php';
    require_once __DIR__ . '/platform.php';
    require_once __DIR__ . '/native_agents.php';
    require_once __DIR__ . '/native_ap_ar_v5600.php';
    require_once __DIR__ . '/payroll_tax_agent.php';
    require_once __DIR__ . '/admin.php';
    require_once __DIR__ . '/command_centre_v5600.php';
    require_once __DIR__ . '/contextual_assistance_v5700.php';
    require_once __DIR__ . '/authorized_reconciliation_v5500.php';
    require_once __DIR__ . '/professional_output_v5710.php';
    require_once __DIR__ . '/professional_output_v5800.php';
    require_once __DIR__ . '/bank_preview_output_v5980.php';
require_once __DIR__ . '/report_output_v5980.php';
require_once __DIR__ . '/report_loaders_v5980.php';
require_once __DIR__ . '/report_subledgers_v5980.php';
require_once __DIR__ . '/report_comparison_r20.php';
    require_once __DIR__ . '/invoice_documents_r20.php';
    require_once __DIR__ . '/accounting_notes.php';
    require_once __DIR__ . '/documents_r151.php';
    require_once __DIR__ . '/intake_r152.php';
    require_once __DIR__ . '/tax_presets.php';
    require_once __DIR__ . '/tax_codes_r137.php';
    require_once __DIR__ . '/regions_r141.php';
    require_once __DIR__ . '/currencies_r181.php';
    require_once __DIR__ . '/ledger_currency_r211.php';
    require_once __DIR__ . '/trade_documents_r213.php'; // R213
    require_once __DIR__ . '/financial_presentation_r214.php'; // R214
    require_once __DIR__ . '/inventory_r214.php'; // R214
    require_once __DIR__ . '/orders_r216.php'; // R216: sales and purchase orders
    tegh_r211_schema_ready(); // R211: transaction-currency fields on ledger lines (added outside any transaction)
    require_once __DIR__ . '/banking_entries_r182.php';
    require_once __DIR__ . '/bank_unpost_r186.php';
    require_once __DIR__ . '/invoice_correction_r182.php';
    require_once __DIR__ . '/report_builder_r184.php';
    require_once __DIR__ . '/qa_guardian_v5820.php';

    // Password reset uses the shared Tegh mailer, so it is dispatched after
    // portal.php is loaded while remaining unauthenticated by design.
    // The scheduler is deliberately outside session authentication but is not
    // public: its handler requires HTTPS plus a long secret held in Tegh's
    // private configuration outside the deployment web root.
    tegh_dispatch_routes('unauthenticated', $route);

    // R202: only an authenticated session may reach these lazy schema checks.
    $prepareCompanySchema = $route !== '' && !str_starts_with($route, 'startup/') && !str_starts_with($route, 'auth/') && session_record() !== null;
    // R137: tax code tables/columns are created on first use (outside any transaction).
    if ($prepareCompanySchema) { try { tegh_tax_codes_ready(); } catch (Throwable $e) { error_log('Tegh R137 tax code setup: ' . $e->getMessage()); } }
    // R141: companies.country and wider province/state columns, created on first use.
    if ($prepareCompanySchema) { try { tegh_regions_ready(); } catch (Throwable $e) { error_log('Tegh R141 region setup: ' . $e->getMessage()); } }
    // R157: company onboarding (state, steps, chart template, tax code import, welcome tour).
    require_once __DIR__ . '/onboarding_r157.php';
    require_once __DIR__ . '/company_lifecycle_r159.php';
    tegh_dispatch_routes('company', $route);
    fail('API route not found.', 404, 'route_not_found');
} catch (Throwable $error) {
    $incidentId = function_exists('record_system_incident')
        ? record_system_incident(
            'The server could not complete this request. No accounting changes were confirmed.',
            500,
            'server_error',
            $error,
            ['source'=>'uncaught_exception'],
        )
        : 'unavailable';
    error_log('Tegh API error incident=' . $incidentId . ' request=' . (function_exists('request_id') ? request_id() : 'startup') . ' ' . $error::class . ': ' . $error->getMessage());
    if (!headers_sent() && function_exists('security_headers')) security_headers();
    if (function_exists('fail')) fail('The server could not complete this request. No accounting changes were confirmed.', 500, 'server_error', false);
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo '{"error":"The server could not start.","code":"server_start_failed"}';
    exit;
}
