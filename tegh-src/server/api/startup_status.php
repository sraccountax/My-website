<?php
declare(strict_types=1);

// Stage B: the startup readiness routes, moved unchanged out of index.php (see routes.php, stage "startup").

// Startup access must never make an established accounting workspace unavailable
// merely because additive AI schema maintenance is pending. Normal sign-in performs
// a read-only readiness check. Schema mutation is explicit through startup/migrate.
function handle_startup_status(string $route): void
{
    require_method($route === 'startup/status' ? 'GET' : 'POST');
    $user = require_user();
    if ($route === 'startup/prepare') require_csrf();
    $schemaVersion = function_exists('current_database_schema_version') ? current_database_schema_version() : 0;
    $coreReady = function_exists('core_accounting_schema_ready') && core_accounting_schema_ready();
    $aiReady = function_exists('ai_additive_schema_ready') && ai_additive_schema_ready();
    $deliveryReviewReady = function_exists('tegh_schema39_contract_status') && tegh_schema39_contract_status()['ready'];
    $nativeAgentReady = function_exists('native_agent_schema_status') && native_agent_schema_status()['ready']
        && function_exists('native_ap_ar_schema_status') && native_ap_ar_schema_status()['ready']
        && $deliveryReviewReady;
    $financialAnalysisReady = function_exists('financial_analysis_schema_status') && financial_analysis_schema_status()['ready'];
    $payrollTaxAgentReady = function_exists('payroll_tax_autonomy_schema_status') && payroll_tax_autonomy_schema_status()['ready'];
    $entitlementReady = $schemaVersion >= 40 && function_exists('tegh_schema40_status') && tegh_schema40_status()['ready'];
    $vendorLearningReady = $schemaVersion >= 41 && function_exists('tegh_schema41_status') && tegh_schema41_status()['ready'];
    $transactionControlsReady = $schemaVersion >= 42 && function_exists('tegh_schema42_status') && tegh_schema42_status()['ready'];
    if ($schemaVersion > SR_ACCOUNTAX_SCHEMA_VERSION) fail('This database requires a newer Tegh release. Restore compatible application files before opening the workspace.',503,'newer_schema_unsupported');
    $schema44Ready=$schemaVersion>=44&&tegh_schema44_status()['ready'];
    $schema45Ready=$schemaVersion>=45&&tegh_schema45_status()['ready'];
    $schema46Ready=$schemaVersion>=46&&tegh_schema46_status()['ready'];
    $notesReady=tegh_notes_r67_ready() && tegh_notes_r69_invoice_tax_columns_ready() && tegh_notes_r70_settlements_ready()
        && tegh_notes_r69_unclassified_invoice_tax_count()===0;
    $taxPresetsReady=tegh_tax_r71_presets_ready();
    $schema43Contract = tegh_schema43_status();
    $schema43Ledger = tegh_schema43_ledger_status($schemaVersion,$schema43Contract);
    $bankAccountProfilesReady = $schemaVersion >= 43 && $schema43Contract['ready'] && $schema43Ledger['safe'] && !$schema43Ledger['pending'];
    if (!$coreReady) {
        fail('Tegh cannot safely open this accounting database yet. A Platform Owner must run the database upgrade.', 503, 'core_schema_upgrade_required');
    }
    $degraded = $schemaVersion < SR_ACCOUNTAX_SCHEMA_VERSION || !$aiReady || !$nativeAgentReady || !$financialAnalysisReady || !$payrollTaxAgentReady || !$entitlementReady || !$vendorLearningReady || !$transactionControlsReady || !$bankAccountProfilesReady || !$schema44Ready || !$schema45Ready || !$schema46Ready || !$notesReady || !$taxPresetsReady;
    $warningCode = $schemaVersion < SR_ACCOUNTAX_SCHEMA_VERSION ? 'schema_upgrade_pending' : (!$aiReady ? 'ai_storage_maintenance_required' : (!$nativeAgentReady?'native_agent_storage_maintenance_required':(!$financialAnalysisReady?'financial_analysis_storage_maintenance_required':(!$payrollTaxAgentReady?'payroll_tax_agent_storage_maintenance_required':null))));
    if (!$bankAccountProfilesReady && $warningCode === null) $warningCode='schema_upgrade_pending';
    json_response([
        'ok' => true,
        'version' => SR_ACCOUNTAX_VERSION,
        'build' => SR_ACCOUNTAX_BUILD,
        'schemaVersion' => $schemaVersion,
        'expectedSchemaVersion' => SR_ACCOUNTAX_SCHEMA_VERSION,
        'userId' => (string)$user['id'],
        'coreReady' => true,
        'aiReady' => $aiReady,
        'nativeAgentReady'=>$nativeAgentReady,
        'deliveryReviewReady'=>$deliveryReviewReady,
        'financialAnalysisReady'=>$financialAnalysisReady,
        'payrollTaxAgentReady'=>$payrollTaxAgentReady,
        'entitlementReady'=>$entitlementReady,
        'vendorLearningReady'=>$vendorLearningReady,
        'transactionControlsReady'=>$transactionControlsReady,
        'bankAccountProfilesReady'=>$bankAccountProfilesReady,'releaseStorageReady'=>$schema44Ready,
        'accountingFoundationReady'=>$schema45Ready,
        'invoiceDocumentsReady'=>$schema46Ready,
        'accountingNotesReady'=>$notesReady,
        'companyTaxPresetsReady'=>$taxPresetsReady,
        'accountingAvailable' => true,
        'runtimeSchemaPending' => (static function (): ?int { try { require_once __DIR__ . '/migration_runtime_p6.php'; return count(tegh_runtime_schema_pending()); } catch (Throwable) { return null; } })(),
        'degraded' => $degraded,
        'warningCode' => $warningCode,
    ]);
}

function handle_startup_ai_storage(): void
{
    require_method('GET','POST');
    $user=require_user();$status=ai_additive_schema_status();$coreReady=core_accounting_schema_ready();
    if(request_method()==='GET'){
        json_response(['ok'=>true,'coreReady'=>$coreReady,'aiReady'=>$status['ready'],'accountingUnaffected'=>$coreReady,'status'=>$status,'schemaVersion'=>current_database_schema_version(),'expectedSchemaVersion'=>SR_ACCOUNTAX_SCHEMA_VERSION]);
    }
    require_csrf();
    $ownerStmt=db()->prepare("SELECT platform_role FROM users WHERE id=? AND active=1 LIMIT 1");$ownerStmt->execute([(string)$user['id']]);
    if((string)($ownerStmt->fetchColumn()?:'')!=='platform_owner')fail('Only the Platform Owner can prepare Tegh AI storage.',403,'platform_owner_required');
    if(!$coreReady)fail('Core accounting storage is not safe enough for AI-only maintenance. Run the protected database upgrade first.',503,'core_schema_upgrade_required');
    $lockAcquired=null;
    try{
        try{$lockStmt=db()->query("SELECT GET_LOCK('tegh_schema34_ai_storage_repair', 2)");$lockAcquired=(int)$lockStmt->fetchColumn();}catch(Throwable $ignored){}
        if($lockAcquired===0)fail('Another Tegh AI storage repair is still running. Retry shortly.',409,'ai_storage_repair_busy');
        $result=ensure_schema34_ai_storage($user);$after=$result['after'];
        if(empty($after['ready']))fail('Tegh AI storage repair is incomplete. Accounting remains available; review the reported missing AI structures.',503,'ai_storage_repair_incomplete');
        json_response(['ok'=>true,'coreReady'=>true,'aiReady'=>true,'accountingUnaffected'=>true,'repair'=>$result]);
    } finally {
        if($lockAcquired===1){try{db()->query("SELECT RELEASE_LOCK('tegh_schema34_ai_storage_repair')");}catch(Throwable $ignored){}}
    }
}
