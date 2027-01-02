<?php
declare(strict_types=1);

// Stage B: Assistant user preferences and interface layout. Moved unchanged from ai_agent.php, which loads this file.

const TEGH_LEGACY_SIDEBAR_PREFERENCE_KEY = 'ui.sidebar';
const TEGH_INTERFACE_LAYOUT_PREFERENCE_KEY = 'interface.layout.v2';
const TEGH_REPORT_COLUMNS_PREFERENCE_PREFIX = 'report.columns.v1.';
const TEGH_QUICK_ACTION_PREFERENCE_PREFIX = 'quick-actions.v3.';
const TEGH_QUICK_ACTION_LIMIT = 10;
const TEGH_DASHBOARD_WIDGET_PREFERENCE_PREFIX = 'dashboard.widgets.v1.';

function agent_user_preferences(array $user, array $company): array
{
    if (!schema_table_exists('ai_agent_preferences')) return [];
    $stmt = db()->prepare("SELECT preference_key, preference_json FROM ai_agent_preferences WHERE company_id=? AND user_id=? AND active=1 ORDER BY updated_at DESC LIMIT 20");
    $stmt->execute([(string)$company['id'], (string)$user['id']]);
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        try {
            $value = json_decode((string)$row['preference_json'], true, 32, JSON_THROW_ON_ERROR);
            if (is_array($value)) $out[(string)$row['preference_key']] = agent_sanitize($value);
        } catch (Throwable) {}
    }
    return $out;
}

function agent_dashboard_widget_ids(): array
{
    return ['cash_outlook','bank_balances','receivables','profit_loss','financial_position'];
}

function agent_interface_layout_default(): array
{
    return [
        'sidebarHidden' => false,
        'utilityRailCollapsed' => false,
        'navigationLayout' => 'side',
        'textSize' => 'comfortable',
        'theme' => 'auto',
        'compactNavigation' => false,
        'showAi' => true,
        'showNotificationBadge' => true,
        'reconciliationPreview' => true,
        'dashboardForecastWeeks' => 4,
    ];
}

/**
 * Stable page identifiers that own multi-column tables in the Build 5100
 * interface registry. A table key is <page>.table.<one-based index>. Keeping
 * this allowlist on the server prevents clients from creating arbitrary
 * preference namespaces.
 */
function agent_report_page_registry(): array
{
    return array_fill_keys([
        'account-access','audit-history','bank-imports','bank-reconciliation','bank-review','bank-transactions','bank-transfers','bills','cash-flow','chart-of-accounts','company-details','currencies','customer-invoice','customer-payments','customers','day-book','expense-vouchers','financial-accounts','financial-analyst','financial-balance-sheet','financial-profit-loss','financial-trial-balance','gifi-mapping','gifi-report','gl-journal-entry','invoices','ledger-customer','ledger-vendor','month-end-close','opening-balances','payroll-employees','payroll-history','payroll-remittance','payroll-runs','payroll-verification','period-locking','platform-administration','products','rates','report-audit-trail','report-bank-reconciliation','report-bank-transactions','report-bill-register','report-currency-exposure','report-customer-balances','report-expense-register','report-general-ledger','report-gl-account-ledger','report-inventory','report-invoice-register','report-tax-summary','report-vendor-balances','support','system-incidents','trial-balance-general-ledger','trial-balance-payables','trial-balance-receivables','users','vendor-payments','vendors'
    ], true);
}

function agent_report_column_registry(): array
{
    return array_fill_keys([
        'accepted','access','account','account-code','account-name','account-type','accounting','accounting-transaction','action','actions','active','activity','actor-company','actual','administration','amount','amount-debit-credit','annual-salary','balance','bank','bank-account','bank-impact','bank-match','bank-total','bill','bill-date','book-balance','book-total','calculated-cpp','calculated-ei','calculated-tax','candidate','cash-movement','category','closing','closing-balance','code','company','company-access','compensation','component','confidence','contact','cpp','cpp-cpp2','credit','currency','customer','customer-vendor','date','date-time','days-overdue','debit','debits','deductions','description','detail','details','difference','direction','distribution','document','due','due-date','effective-date','ei','email','employee','employee-number','employees','entry','entry-no','evidence','expense','expiry','failures','favorable-adverse','financial-account','frequency','from','gifi','gifi-item-gl-accounts','gl','gl-detail','gl-status','gross','gross-pay','gst-hst','hire-date','hourly-rate','incident','income-gl','income-tax','inflows','intent','invoice','invoice-date','invited-by','journal','journal-id','last-activity','last-login','licence-rights','line','line-count','lines','link-expires','linked-accounting-transaction','matched','memo','members','message','mode','module','money-in','money-out','month','name','net','net-change','net-pay','normal','notes','number','occurred','occurrences','official-cpp','official-ei','official-tax','open','open-balance','open-documents','opening','opening-balance','original-amount','other','outflows','owners','paid','paid-from','pattern','pay-date','pay-frequency','pay-period','pay-type','payment-account','payment-date','payment-terms','payroll-status','period','period-end','planned','posted','previously-paid','price','problem','product','product-service','province','pst','qty-purchased','qty-sold','quantity','rate','reason','reconciliation','record-type','recurring','reference','regression-safety','remaining','role','route-status','row','running-balance','sales-activity','sales-lines','sales-price','sanitized-command','scope','sent','sequence','service','severity','source','source-row','standard-hours','start-of-books','statement','statement-balance','status','subject','subtotal','suggested-account','support-access','tax','tax-control','tax-estimate','tax-treatment','termination-date','terms','to','total','totals','transaction','type','type-key','unit-price','updated','user','validation','vacation-rate','vendor','vendor-activity','vendor-invoice','vendor-invoices','verification','version','void-details','voucher','change','check','closing-credit','closing-debit','current','fiscal-year-end','gl-account','net-movement','normal-balance','period-credit','period-debit','policy','previous','rate-date','rate-to-base','receipt','review-candidate','section','select','started','transactions','verified-zero-write-result','your-book-access'
    ], true);
}

function agent_report_preference_key(string $reportKey): string
{
    $reportKey = strtolower(trim($reportKey));
    if (!preg_match('/^([a-z0-9-]{2,80})\.table\.([1-9][0-9]?)$/', $reportKey, $match)) {
        fail('The report-column preference key is not recognized.', 422, 'invalid_report_preference');
    }
    if (!isset(agent_report_page_registry()[$match[1]])) {
        fail('This report is not registered for column preferences.', 422, 'invalid_report_preference');
    }
    return $reportKey;
}

function agent_report_columns(array $columns): array
{
    if (count($columns) < 1 || count($columns) > 80) {
        fail('Choose at least one and no more than 80 report columns.', 422, 'invalid_report_columns');
    }
    $registry = agent_report_column_registry();
    $out = [];
    foreach ($columns as $column) {
        if (!is_string($column)) fail('Report column identifiers must be text.', 422, 'invalid_report_columns');
        $column = strtolower(trim($column));
        if (!preg_match('/^([a-z0-9]+(?:-[a-z0-9]+)*)(?:-([2-9][0-9]?))?$/', $column, $match) || !isset($registry[$match[1]])) {
            fail('One or more report columns are not registered.', 422, 'invalid_report_columns');
        }
        $out[$column] = true;
    }
    return array_keys($out);
}

function agent_preference_read(string $companyId, string $userId, string $key): ?array
{
    $stmt = db()->prepare('SELECT preference_json FROM ai_agent_preferences WHERE company_id=? AND user_id=? AND preference_key=? AND active=1 LIMIT 1');
    $stmt->execute([$companyId, $userId, $key]);
    $raw = $stmt->fetchColumn();
    if (!is_string($raw) || $raw === '') return null;
    $decoded = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    return is_array($decoded) ? $decoded : null;
}

function agent_quick_actions_from_other_company(string $companyId, string $userId, string $mode): ?array
{
    try {
        $stmt = db()->prepare('SELECT p.preference_json FROM ai_agent_preferences p JOIN company_members m ON m.company_id=p.company_id AND m.user_id=p.user_id WHERE p.user_id=? AND p.preference_key=? AND p.active=1 AND p.company_id<>? ORDER BY p.updated_at DESC LIMIT 1');
        $stmt->execute([$userId, TEGH_QUICK_ACTION_PREFERENCE_PREFIX . $mode, $companyId]);
        $raw = $stmt->fetchColumn();
        if (!is_string($raw) || $raw === '') return null;
        $decoded = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
        return is_array($decoded) ? $decoded : null;
    } catch (Throwable) {
        return null;
    }
}

function agent_preference_write(string $companyId, string $userId, string $key, array $preference): void
{
    $json = json_encode($preference, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    db()->prepare("INSERT INTO ai_agent_preferences (id,company_id,user_id,preference_key,preference_json,source,active) VALUES (?,?,?,?,?,'user_approved',1) ON DUPLICATE KEY UPDATE preference_json=VALUES(preference_json),source='user_approved',active=1,updated_at=CURRENT_TIMESTAMP")
        ->execute([new_id('aipref'), $companyId, $userId, $key, $json]);
}

/**
 * Required-shell interface preferences. These values are scoped by the
 * authenticated user and company; the client may cache them but is never the
 * source of authority for cross-browser persistence.
 */
function agent_interface_preference(array $user, array $company): array
{
    $default = agent_interface_layout_default();
    if (!schema_table_exists('ai_agent_preferences')) {
        return ['preference' => $default, 'reportColumns' => [], 'source' => 'default', 'storageReady' => false];
    }
    try {
        $companyId = (string)$company['id'];
        $userId = (string)$user['id'];
        $decoded = agent_preference_read($companyId, $userId, TEGH_INTERFACE_LAYOUT_PREFERENCE_KEY);
        $source = $decoded === null ? 'default' : 'user';
        if ($decoded === null) {
            $legacy = agent_preference_read($companyId, $userId, TEGH_LEGACY_SIDEBAR_PREFERENCE_KEY);
            if ($legacy !== null && array_key_exists('sidebarHidden', $legacy)) {
                $decoded = ['sidebarHidden' => (bool)$legacy['sidebarHidden']];
                $source = 'legacy';
            } else $decoded = [];
        }
        $layout = $default;
        foreach (['sidebarHidden','utilityRailCollapsed','compactNavigation','showAi','showNotificationBadge','reconciliationPreview'] as $field) {
            if (array_key_exists($field, $decoded)) $layout[$field] = (bool)$decoded[$field];
        }
        if (in_array($decoded['navigationLayout'] ?? '', ['side','top'], true)) $layout['navigationLayout'] = $decoded['navigationLayout'];
        if (in_array($decoded['textSize'] ?? '', ['comfortable','large'], true)) $layout['textSize'] = $decoded['textSize'];
        if (in_array($decoded['theme'] ?? '', ['auto','light','dark'], true)) $layout['theme'] = $decoded['theme'];
        $layout['dashboardForecastWeeks']=max(1,min(52,(int)($decoded['dashboardForecastWeeks']??4)));
        $stmt = db()->prepare("SELECT preference_key,preference_json FROM ai_agent_preferences WHERE company_id=? AND user_id=? AND active=1 AND preference_key LIKE ? ORDER BY preference_key LIMIT 250");
        $stmt->execute([$companyId, $userId, TEGH_REPORT_COLUMNS_PREFERENCE_PREFIX . '%']);
        $reports = [];
        foreach ($stmt->fetchAll() as $row) {
            $key = substr((string)$row['preference_key'], strlen(TEGH_REPORT_COLUMNS_PREFERENCE_PREFIX));
            try {
                $saved = json_decode((string)$row['preference_json'], true, 8, JSON_THROW_ON_ERROR);
                if (is_array($saved) && is_array($saved['columns'] ?? null)) $reports[$key] = array_values($saved['columns']);
            } catch (Throwable) {}
        }
        $quickActions=[];
        foreach(['guided','full'] as $mode){
            $saved=agent_preference_read($companyId,$userId,TEGH_QUICK_ACTION_PREFERENCE_PREFIX.$mode);
            // R157: Quick Actions follow the person. A company where they have not chosen any yet uses their latest
            // choice from another company they belong to, so a new or another company does not start from the defaults.
            if($saved===null)$saved=agent_quick_actions_from_other_company($companyId,$userId,$mode);
            $ids=is_array($saved['actionIds']??null)?array_values(array_filter($saved['actionIds'],'is_string')):[];
            $quickActions[$mode]=['version'=>3,'actionIds'=>array_slice(array_values(array_unique($ids)),0,TEGH_QUICK_ACTION_LIMIT),'source'=>$saved===null?'default':'user'];
        }
        $dashboardWidgets=[];
        foreach(['guided','full'] as $mode){
            $saved=agent_preference_read($companyId,$userId,TEGH_DASHBOARD_WIDGET_PREFERENCE_PREFIX.$mode);$allowed=agent_dashboard_widget_ids();$ids=is_array($saved['widgetIds']??null)?array_values(array_filter($saved['widgetIds'],static fn($id):bool=>is_string($id)&&in_array($id,$allowed,true))):$allowed;
            $dashboardWidgets[$mode]=['version'=>1,'widgetIds'=>array_values(array_unique($ids)),'source'=>$saved===null?'default':'user'];
        }
        return [
            'preference' => $layout,
            'reportColumns' => $reports,
            'quickActions' => $quickActions,
            'dashboardWidgets' => $dashboardWidgets,
            'source' => $source,
            'storageReady' => true,
        ];
    } catch (Throwable $error) {
        error_log('Tegh interface preference read skipped: ' . $error::class);
        return ['preference' => $default, 'reportColumns' => [], 'source' => 'default', 'storageReady' => false];
    }
}

function agent_interface_preference_endpoint(array $user, array $company): never
{
    if (request_method() === 'PUT') {
        require_csrf();
        if (!schema_table_exists('ai_agent_preferences')) {
            fail('Interface preference storage is temporarily unavailable. Your local display remains usable.', 503, 'preference_storage_unavailable');
        }
        $input = request_json();
        $companyId = (string)$company['id'];
        $userId = (string)$user['id'];
        if (array_key_exists('dashboardWidgetMode', $input)) {
            if(array_diff(array_keys($input),['dashboardWidgetMode','widgetIds']))fail('Only Dashboard mode and ordered widget IDs are accepted.',422,'invalid_dashboard_widgets');
            $mode=(string)$input['dashboardWidgetMode'];$ids=$input['widgetIds']??null;$allowed=agent_dashboard_widget_ids();
            if(!in_array($mode,['guided','full'],true)||!is_array($ids)||count($ids)>count($allowed))fail('Choose a valid accounting mode and Dashboard widget list.',422,'invalid_dashboard_widgets');
            $validated=[];foreach($ids as $id){if(!is_string($id)||!in_array($id,$allowed,true))fail('One or more Dashboard widgets are invalid.',422,'invalid_dashboard_widgets');if(in_array($id,$validated,true))fail('A Dashboard widget cannot appear more than once.',422,'duplicate_dashboard_widget');$validated[]=$id;}
            $preference=['version'=>1,'mode'=>$mode,'widgetIds'=>$validated];$key=TEGH_DASHBOARD_WIDGET_PREFERENCE_PREFIX.$mode;agent_preference_write($companyId,$userId,$key,$preference);audit_event($user,$companyId,'interface.dashboard_widgets','ai_agent_preference',$key,['mode'=>$mode,'widgetIds'=>$validated]);json_response(['ok'=>true,'dashboardWidgets'=>$preference,'source'=>'user','storageReady'=>true]);
        }
        if (array_key_exists('quickActionMode', $input)) {
            if (array_diff(array_keys($input), ['quickActionMode','actionIds'])) fail('Only Quick Action mode and ordered action IDs are accepted.',422,'invalid_quick_actions');
            $mode=(string)$input['quickActionMode'];$ids=$input['actionIds']??null;
            if(!in_array($mode,['guided','full'],true)||!is_array($ids))fail('Choose a valid accounting mode and Quick Action list.',422,'invalid_quick_actions');
            if(count($ids)>TEGH_QUICK_ACTION_LIMIT)fail('Choose no more than ten Quick Actions.',422,'quick_action_limit_exceeded');
            $validated=[];
            foreach($ids as $id){
                if(!is_string($id)||!preg_match('/^[a-z0-9._-]{2,120}$/',$id))fail('One or more Quick Actions are invalid.',422,'invalid_quick_actions');
                if(in_array($id,$validated,true))fail('A Quick Action cannot occupy more than one slot.',422,'duplicate_quick_action');
                $action=tegh_action_get($id);
                if(empty($action['quick_action_eligible'])||empty($action['supports_navigation'])||!empty($action['financial_commit'])||!empty($action['destructive']))fail('That action cannot be used as a Quick Action.',403,'quick_action_not_eligible');
                tegh_action_assert_permission($company,$action,$user,$mode);$validated[]=$id;
            }
            $preference=['version'=>3,'mode'=>$mode,'actionIds'=>$validated];$key=TEGH_QUICK_ACTION_PREFERENCE_PREFIX.$mode;
            agent_preference_write($companyId,$userId,$key,$preference);
            audit_event($user,$companyId,'interface.quick_actions','ai_agent_preference',$key,['mode'=>$mode,'actionIds'=>$validated,'slotCount'=>count($validated)]);
            json_response(['ok'=>true,'quickActions'=>$preference,'source'=>'user','storageReady'=>true]);
        }
        if (array_key_exists('reportKey', $input)) {
            if (array_diff(array_keys($input), ['reportKey','columns'])) fail('Only registered report-column fields are accepted.', 422, 'invalid_report_preference');
            if (!is_string($input['reportKey']) || !is_array($input['columns'] ?? null)) fail('Choose the visible columns for a registered report.', 422, 'invalid_report_preference');
            $reportKey = agent_report_preference_key($input['reportKey']);
            $columns = agent_report_columns($input['columns']);
            $preference = ['version' => 1, 'columns' => $columns];
            $storageKey = TEGH_REPORT_COLUMNS_PREFERENCE_PREFIX . $reportKey;
            agent_preference_write($companyId, $userId, $storageKey, $preference);
            try { audit_event($user, $companyId, 'interface.report_columns', 'ai_agent_preference', $storageKey, ['reportKey'=>$reportKey,'columns'=>$columns]); }
            catch (Throwable $error) { error_log('Tegh report-column preference audit skipped: ' . $error::class); }
            json_response(['ok'=>true,'reportKey'=>$reportKey,'columns'=>$columns,'source'=>'user','storageReady'=>true]);
        }
        $allowed = ['sidebarHidden','utilityRailCollapsed','navigationLayout','textSize','theme','compactNavigation','showAi','showNotificationBadge','reconciliationPreview','dashboardForecastWeeks'];
        if (!$input || array_diff(array_keys($input), $allowed)) fail('Only registered interface preference fields are accepted.', 422, 'invalid_interface_preference');
        $preference = agent_interface_layout_default();
        $existing = agent_preference_read($companyId, $userId, TEGH_INTERFACE_LAYOUT_PREFERENCE_KEY);
        if (is_array($existing)) $preference = array_merge($preference, array_intersect_key($existing, array_flip($allowed)));
        foreach (['sidebarHidden','utilityRailCollapsed','compactNavigation','showAi','showNotificationBadge','reconciliationPreview'] as $field) {
            if (array_key_exists($field, $input)) {
                if (!is_bool($input[$field])) fail('The selected interface preference is invalid.', 422, 'invalid_interface_preference');
                $preference[$field] = $input[$field];
            }
        }
        if (array_key_exists('navigationLayout', $input)) {
            if (!is_string($input['navigationLayout']) || !in_array($input['navigationLayout'], ['side','top'], true)) fail('Choose Side Navigation or Top Navigation.', 422, 'invalid_interface_preference');
            $preference['navigationLayout'] = $input['navigationLayout'];
        }
        if (array_key_exists('textSize', $input)) {
            if (!is_string($input['textSize']) || !in_array($input['textSize'], ['comfortable','large'], true)) fail('Choose Comfortable or Large text.', 422, 'invalid_interface_preference');
            $preference['textSize'] = $input['textSize'];
        }
        if (array_key_exists('theme', $input)) {
            if (!is_string($input['theme']) || !in_array($input['theme'], ['auto','light','dark'], true)) fail('Choose Auto, Light or Dark theme.', 422, 'invalid_interface_preference');
            $preference['theme'] = $input['theme'];
        }
        if(array_key_exists('dashboardForecastWeeks',$input)){if(!is_int($input['dashboardForecastWeeks'])||$input['dashboardForecastWeeks']<1||$input['dashboardForecastWeeks']>52)fail('Choose 1 to 52 forecast weeks.',422,'invalid_interface_preference');$preference['dashboardForecastWeeks']=$input['dashboardForecastWeeks'];}
        agent_preference_write($companyId, $userId, TEGH_INTERFACE_LAYOUT_PREFERENCE_KEY, $preference);
        try {
            audit_event($user, $companyId, 'interface.layout_preference', 'ai_agent_preference', TEGH_INTERFACE_LAYOUT_PREFERENCE_KEY, ['updatedFields'=>array_keys($input),'preference'=>$preference]);
        } catch (Throwable $error) {
            error_log('Tegh interface preference audit skipped: ' . $error::class);
        }
        json_response(['ok' => true, 'preference' => $preference, 'source' => 'user', 'storageReady' => true]);
    }
    require_method('GET');
    json_response(agent_interface_preference($user, $company));
}
