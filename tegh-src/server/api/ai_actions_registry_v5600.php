<?php
declare(strict_types=1);

// Stage B: The assistant action registry (features, categories, parameter schemas, aliases, capability and mutation rules). Moved unchanged from ai_actions_v5600.php, which loads this file.

function tegh_action_required_feature(string $actionId,string $module,string $route): string
{
    if($actionId==='nav.command_centre')return 'tegh.command_centre';
    if($actionId==='bank.transactions.match_post')return 'banking.reconciliation.match_post';
    if($actionId==='bank.matches.match_selected')return 'banking.reconciliation.bulk_match';
    if($actionId==='bank.postings.prepare_selected')return 'banking.reconciliation.match_post';
    if(str_starts_with($actionId,'bank.matches.')||$actionId==='bank.duplicates.find')return 'banking.reconciliation.advanced';
    $text=strtolower($actionId.' '.$module.' '.$route);
    if(str_contains($text,'payroll'))return 'module.payroll';
    if(str_contains($text,'document')||str_contains($text,'ocr'))return 'module.document_intake';
    if(str_contains($text,'collection'))return 'module.collections';
    if(str_contains($text,'financial-analyst')||str_contains($text,'forecast')||str_contains($text,'scenario'))return 'module.financial_analysis';
    if(str_contains($text,'research'))return 'tegh.ai.advanced';
    return 'core.accounting';
}

function tegh_action_command_category(string $module,string $route): string
{
    $text=strtolower($module.' '.$route);
    return match(true){
        str_contains($text,'bank')||str_contains($text,'reconcil')=>'Banking',
        str_contains($text,'receivable')||str_contains($text,'customer')||str_contains($text,'sales')=>'Receivables',
        str_contains($text,'payable')||str_contains($text,'vendor')||str_contains($text,'bill')=>'Payables',
        str_contains($text,'payroll')=>'Payroll',
        str_contains($text,'report')||str_contains($text,'analysis')=>'Reports',
        str_contains($text,'document')||str_contains($text,'attachment')=>'Documents',
        str_contains($text,'month-end')||str_contains($text,'period-close')=>'Month-End',
        str_contains($text,'setting')||str_contains($text,'setup')||str_contains($text,'accounting')=>'Setup',
        default=>'Today',
    };
}

/** @return array<string,mixed> */
function tegh_action_parameter_schema(array $required,array $optional): array
{
    $properties=[];
    foreach(array_unique(array_merge($required,$optional)) as $name){
        $name=(string)$name;$lower=strtolower($name);$type=str_ends_with($lower,'ids')||in_array($lower,['employees','lines','decisions'],true)?'array':(str_ends_with($lower,'cents')||str_ends_with($lower,'count')?'integer':(str_starts_with($lower,'is')||str_starts_with($lower,'include')?'boolean':'string'));
        $properties[$name]=['type'=>$type];if(str_ends_with($lower,'date')||str_contains($lower,'periodstart')||str_contains($lower,'periodend')||in_array($lower,['start','end','from','to','asof'],true))$properties[$name]['format']='date';
        if(str_ends_with($lower,'ids'))$properties[$name]+=['items'=>['type'=>'string','minLength'=>1,'maxLength'=>64],'minItems'=>1,'maxItems'=>100,'uniqueItems'=>true];
        if(in_array($lower,['accountid','account','customerid','vendorid','reportid'],true))$properties[$name]+=['minLength'=>1,'maxLength'=>120];
        if($lower==='count')$properties[$name]+=['minimum'=>1,'maximum'=>260];
    }
    return ['type'=>'object','additionalProperties'=>false,'required'=>array_values($required),'properties'=>$properties];
}

/** Compatibility is explicit; empty targets have no implemented destination. */
function tegh_guidance_action_aliases(): array
{
    return [
        'open_advanced'=>'nav.advanced_accounting','open_audit_history'=>'nav.audit_history',
        'open_bank_review'=>'nav.bank_review','open_banking'=>'nav.banking',
        'open_bill_new'=>'nav.vendor_invoice_create','open_bills'=>'nav.vendor_invoices',
        'open_company_setup'=>'nav.company_setup','open_customer_invoices'=>'nav.customer_invoices',
        'open_customer_payments'=>'nav.customer_payments','open_customers'=>'nav.customers',
        'open_day_book'=>'nav.day_book','open_expense_vouchers'=>'nav.expense_vouchers',
        'open_inventory_report'=>'report.inventory','open_invoice_new'=>'nav.customer_invoice_create',
        'open_invoice_templates'=>'nav.invoice_templates','open_invoices'=>'nav.customer_invoices',
        'open_levy'=>'','open_opening_setup'=>'nav.company_setup','open_payroll'=>'nav.payroll',
        'open_payroll_quick'=>'nav.payroll_calculator','open_payroll_remittance'=>'nav.payroll_remittance',
        'open_payroll_verification'=>'nav.payroll_verification','open_products'=>'nav.products_services',
        'open_rates'=>'nav.payroll_rates','open_reconciliation'=>'nav.reconciliation',
        'open_reports'=>'nav.reports','open_statement_preview'=>'nav.bank_import','open_tax_reporting'=>'',
        'open_vendor_invoices'=>'nav.vendor_invoices','open_vendor_payments'=>'nav.vendor_payments','open_vendors'=>'nav.vendors',
    ];
}

function tegh_guidance_canonical_action_id(string $id): string
{
    $id=tegh_guidance_action_aliases()[$id]??$id;
    return $id!==''&&isset(tegh_action_registry()[$id])?$id:'';
}

/** Features required by the actual continuation, without granting dependencies. */
function tegh_action_continuation_features(array $action): array
{
    $features=[(string)($action['required_feature_key']??'core.accounting')];
    if(in_array((string)$action['action_id'],['bank.matches.analyze','bank.matches.review_exact'],true))$features[]='tegh.command_centre';
    // These entries use the existing combined protected preview/confirm workflow.
    if(in_array((string)$action['action_id'],['bank.matches.match_selected','bank.postings.prepare_selected','bank.transactions.match_post'],true))$features=array_merge($features,['banking.reconciliation.advanced','banking.reconciliation.match_post']);
    return array_values(array_unique($features));
}

function tegh_action_registry(): array
{
    // R123: the registry is static data; build it once per request.
    static $cached=null;if($cached!==null)return $cached;
    $a = static function(
        string $id,string $name,string $description,string $module,string $route,string $type,string $permission,
        array $modes=['guided','full'],array $required=[],array $optional=[],bool $companyScoped=true,string $validation='',string $execution='',
        string $confirmation='none',bool $financial=false,bool $destructive=false,bool $navigate=true,bool $execute=true,string $successRoute='',bool $audit=true,
        array $quick=[]
    ): array {
        $requiredFeature=tegh_action_required_feature($id,$module,$route);$category=tegh_action_command_category($module,$route);
        $risk=$destructive?'Destructive':($financial?'Approval required':($type==='prepare'?'Prepares a draft':($type==='navigation'?'Opens workflow':'Read only')));
        return [
            'action_id'=>$id,'name'=>$name,'description'=>$description,'module'=>$module,'route'=>$route,'action_type'=>$type,
            'required_permission'=>$permission,'supported_modes'=>$modes,'required_inputs'=>$required,'optional_inputs'=>$optional,
            'company_scoped'=>$companyScoped,'validation_service'=>$validation,'execution_service'=>$execution,
            'confirmation_requirement'=>$confirmation,'financial_commit'=>$financial,'destructive'=>$destructive,
            'supports_navigation'=>$navigate,'supports_ai_execution'=>$execute,'success_route'=>$successRoute ?: $route,'audit_required'=>$audit,
            // Quick Actions consume this metadata directly from the authenticated
            // Action Registry. The UI never owns a second catalogue.
            'label'=>(string)($quick['label']??$name),
            'short_label'=>(string)($quick['short_label']??$name),
            'section'=>(string)($quick['section']??$module),
            'icon'=>(string)($quick['icon']??'→'),
            'keywords'=>array_values(array_filter(array_map('strval',(array)($quick['keywords']??[])))),
            'mode'=>$modes,
            'permission'=>$permission,
            'owner_only'=>(bool)($quick['owner_only']??false),
            'quick_action_eligible'=>(bool)($quick['eligible']??false),
            'sort_order'=>(int)($quick['sort_order']??9999),
            'mode_labels'=>(array)($quick['mode_labels']??[]),
            'mode_short_labels'=>(array)($quick['mode_short_labels']??[]),
            'mode_routes'=>(array)($quick['mode_routes']??[]),
            'command_eligible'=>true,'command_category'=>$category,'plain_label'=>(string)($quick['label']??$name),
            'plain_description'=>$description,'risk_label'=>$risk,'required_feature_key'=>$requiredFeature,
            'parameter_schema'=>tegh_action_parameter_schema($required,$optional),
            'preview_service'=>$validation,'result_renderer'=>$type==='read'?'table':($financial?'receipt':'workflow'),
            'empty_state'=>'No eligible company records were found for this command.',
            'recommended_screens'=>array_values(array_unique(array_filter(array_merge(
                [$route,$successRoute],
                array_map('strval',(array)($quick['recommended_screens']??[]))
            )))),
        ];
    };
    $nav = static function(
        string $id,string $name,string $description,string $module,string $route,string $permission,
        array $quick=[],array $modes=['guided','full'],string $type='navigation'
    ) use ($a): array {
        $quick=array_merge(['eligible'=>true,'section'=>$module],$quick);
        return $a($id,$name,$description,$module,$route,$type,$permission,$modes,[],[],true,'existing route validation','existing navigation service','none',false,false,true,true,$route,true,$quick);
    };
    $report = static function(
        string $id,string $name,string $description,string $route,array $required=[],array $optional=[],array $quick=[]
    ) use ($a): array {
        $service=match($id){
            'report.profit_loss','report.balance_sheet'=>'portal/financial-report',
            'report.cash_flow'=>'advanced/cash-flow',
            'report.trial_balance'=>'portal/trial-balance',
            'report.ar_aging','report.ap_aging'=>'portal/aging',
            'report.account_ledger'=>'portal/gl-account-ledger',
            default=>'existing report service',
        };
        return $a($id,$name,$description,'Reports',$route,'read','reports.view',['guided','full'],$required,$optional,true,'existing report validation',$service,'none',false,false,true,true,$route,true,$quick);
    };
    $items = [
        // Canonical navigation and workflow-entry destinations. Quick Actions,
        // Ask Tegh and the shell all resolve these stable action IDs.
        $nav('nav.home','Home','Open the current bookkeeping home.','Home','home','company.view',[
            'icon'=>'HM','keywords'=>['dashboard','overview','guided home','home page'],'sort_order'=>10,
            'mode_labels'=>['guided'=>'Guided Home','full'=>'Dashboard'],
            'mode_short_labels'=>['guided'=>'Home','full'=>'Dashboard'],
            'mode_routes'=>['guided'=>'guided-home','full'=>'dashboard'],
        ]),
        // Kept for Ask Tegh command compatibility; nav.home is the single
        // logical Quick Action across Guided and Full Accounting.
        $a('nav.guided_home','Guided Home','Open Guided Mode home.','Home','guided-home','navigation','company.view'),
        $nav('nav.agent_center','Agent Center','Open proactive Native Agent findings, evidence and review work.','Agent Center','agent-center','company.view',[
            'icon'=>'AC','keywords'=>['native agents','needs attention','ready for review','proactive accounting','today'],'sort_order'=>20,
        ]),
        $nav('nav.month_end_close','Month-End Close','Open the deterministic month-end close readiness workspace.','Agent Center','month-end-close','reports.view',[
            'icon'=>'MC','keywords'=>['close checklist','month end','period readiness','closing books'],'sort_order'=>30,
        ]),
        $nav('nav.financial_analyst','Financial Analyst','Open deterministic cash forecasts, budget variance, scenarios and management alerts.','Reports','financial-analyst','reports.view',[
            'icon'=>'FA','keywords'=>['cash forecast','budget variance','financial scenario','management alerts','planning'],'sort_order'=>505,
        ]),
        $nav('nav.payroll_tax_center','Payroll & Tax Center','Open deterministic payroll and tax readiness, company review thresholds, evidence and bounded-autonomy controls.','Agent Center','payroll-tax-center','payroll.view',[
            'icon'=>'PT','keywords'=>['payroll tax agent','payroll compliance','tax readiness','source deductions','remittance review','bounded autonomy'],'sort_order'=>506,
        ]),
        $nav('nav.native_agent_settings','Native Agent Settings','Open company-wide Native Agent policy and privacy controls.','Settings','native-agent-settings','company.settings',[
            'icon'=>'NA','keywords'=>['agent settings','connected intelligence opt in','scan cadence','materiality'],'sort_order'=>970,
        ]),

        $nav('nav.banking','Banking','Open the Banking workspace.','Banking','banking','banking.view',['icon'=>'BK','keywords'=>['bank dashboard','financial accounts'],'sort_order'=>100]),
        $nav('nav.bank_import','Upload Bank Statement','Open the existing statement import workflow.','Banking','bank-import','banking.import',[
            'icon'=>'⇩','keywords'=>['import bank statement','statement upload','csv','xlsx','pdf'],'sort_order'=>110,
            'mode_labels'=>['guided'=>'Upload Statement','full'=>'Upload Bank Statement'],
        ],['guided','full'],'prepare'),
        $nav('nav.bank_review','Match and Post','Open Match and Post to post or match bank transactions.','Banking','bank-review','banking.view',['icon'=>'BR','keywords'=>['bank review','categorize transactions','match transactions','review bank'],'sort_order'=>120]),
        $nav('nav.bank_transactions','Bank Transactions','Open imported bank transactions.','Banking','bank-transactions','banking.view',['icon'=>'BT','keywords'=>['imported transactions','statement lines','bank register'],'sort_order'=>130]),
        $nav('nav.reconciliation','Reconciliation','Open Bank Reconciliation.','Banking','bank-reconciliation','banking.reconcile',['icon'=>'✓','keywords'=>['reconcile bank','bank reconciliation','matching'],'sort_order'=>140]),
        $nav('nav.bank_accounts','Bank Accounts','Open financial bank and credit-card accounts.','Banking','bank-accounts','banking.view',['icon'=>'BA','keywords'=>['financial accounts','credit card accounts','cash accounts'],'sort_order'=>150]),
        $nav('nav.find_imported_deposit','Find Imported Deposit','Open Customer Payments and search imported deposits.','Banking','find-imported-deposit','invoices.view',['icon'=>'FD','keywords'=>['match receipt','customer deposit','bank deposit'],'sort_order'=>160]),
        $nav('nav.bank_transfers','Bank Transfers','Open transfers between financial accounts.','Banking','bank-transfers','banking.view',['icon'=>'⇄','keywords'=>['transfer between accounts','cash transfer'],'sort_order'=>170]),

        $nav('nav.receivables','Receivables','Open the Receivables workspace.','Receivables','receivables','invoices.view',['icon'=>'AR','keywords'=>['money in','accounts receivable','sales'],'sort_order'=>200]),
        $nav('nav.customer_create','Create Customer','Open the protected new-customer form.','Receivables','customer-create','customers.write',['icon'=>'C+','keywords'=>['add customer','new customer','client'],'sort_order'=>210]),
        $nav('nav.customers','Customers','Open the Customer Register.','Receivables','customers','customers.view',['icon'=>'CU','keywords'=>['customer list','client directory','customer register'],'sort_order'=>220]),
        $nav('nav.products_services','Products & Services','Open reusable products and services.','Receivables','products-services','invoices.view',['icon'=>'PS','keywords'=>['items','inventory items','services','sales products'],'sort_order'=>230]),
        $nav('nav.customer_invoice_create','Create Customer Invoice','Open the normal customer invoice workflow.','Receivables','customer-invoice','invoices.write',[
            'icon'=>'CI','keywords'=>['new invoice','sales invoice','invoice customer'],'sort_order'=>240,
            'mode_labels'=>['guided'=>'Create Invoice','full'=>'Create Customer Invoice'],
        ]),
        $nav('nav.customer_invoices','Customer Invoice Register','Open customer invoices and their current status.','Receivables','invoices','invoices.view',['icon'=>'IR','keywords'=>['customer invoices','sales invoice register','invoice list'],'sort_order'=>250]),
        $nav('nav.customer_payments','Customer Payments','Open customer receipts, allocations and bank matching.','Receivables','customer-payments','invoices.view',['icon'=>'CP','keywords'=>['customer receipts','payments received','receive payment'],'sort_order'=>260]),
        $nav('nav.customer_ledgers','Customer Ledgers','Open customer-by-customer account activity.','Receivables','customer-ledgers','customers.view',['icon'=>'CL','keywords'=>['customer ledger','receivable ledger','client activity'],'sort_order'=>270]),

        $nav('nav.payables','Payables','Open the Payables workspace.','Payables','payables','bills.view',['icon'=>'AP','keywords'=>['money out','accounts payable','purchases'],'sort_order'=>300]),
        $nav('nav.vendor_create','Create Vendor','Open the protected new-vendor form.','Payables','vendor-create','vendors.write',['icon'=>'V+','keywords'=>['add vendor','new supplier','create supplier'],'sort_order'=>310]),
        $nav('nav.vendors','Vendors','Open the Vendor Register.','Payables','vendors','vendors.view',['icon'=>'VE','keywords'=>['supplier list','vendor directory','vendor register'],'sort_order'=>320]),
        $nav('nav.vendor_invoice_create','Create Vendor Invoice','Open the normal vendor invoice workflow.','Payables','vendor-invoice','bills.write',[
            'icon'=>'VI','keywords'=>['add bill','create bill','supplier invoice','purchase invoice'],'sort_order'=>330,
            'mode_labels'=>['guided'=>'Add Bill','full'=>'Create Vendor Invoice'],
        ]),
        $nav('nav.vendor_invoices','Vendor Invoice Register','Open vendor invoices and their current status.','Payables','bills','bills.view',['icon'=>'VR','keywords'=>['vendor invoices','bill register','supplier bills','purchase invoices'],'sort_order'=>340]),
        $nav('nav.vendor_payments','Vendor Payments','Open vendor payments, allocations and bank matching.','Payables','vendor-payments','bills.view',['icon'=>'VP','keywords'=>['pay bills','supplier payments','payments made'],'sort_order'=>350]),
        $nav('nav.vendor_ledgers','Vendor Ledgers','Open vendor-by-vendor account activity.','Payables','vendor-ledgers','vendors.view',['icon'=>'VL','keywords'=>['supplier ledger','payable ledger','vendor activity'],'sort_order'=>360]),
        $nav('nav.recurring_vendor_bills','Recurring Vendor Bills','Open recurring vendor invoice profiles.','Payables','recurring-vendor-bills','bills.write',['icon'=>'RB','keywords'=>['recurring bills','scheduled vendor invoices','repeat bills'],'sort_order'=>370]),

        $nav('nav.gl','General Ledger','Open the General Ledger workspace.','Accounting','general-ledger','journals.view',['icon'=>'GL','keywords'=>['accounting','general ledger dashboard'],'sort_order'=>400],['full']),
        $nav('nav.journal_create','Create Journal Entry','Open the controlled manual journal workflow.','Accounting','journal-create','journals.write',['icon'=>'J+','keywords'=>['new journal','manual journal','gl entry','adjustment'],'sort_order'=>410],['full']),
        $nav('nav.journal_entries','Journal Entries','Open journal entry records and recurring journal options.','Accounting','journal-entries','journals.view',['icon'=>'JE','keywords'=>['journal register','manual journals','general journal'],'sort_order'=>420],['full']),
        $nav('nav.expense_vouchers','Expense Vouchers','Open the normal expense voucher workflow.','Accounting','expense-vouchers','attachments.write',['icon'=>'EX','keywords'=>['record expense','cash expense','expense register','receipt'],'sort_order'=>425],['full']),
        $nav('nav.day_book','Day Book','Open chronological source vouchers and GL lines.','Accounting','day-book','journals.view',['icon'=>'DB','keywords'=>['journal history','source entries','voucher register'],'sort_order'=>430],['full']),
        $nav('nav.trial_balance','Trial Balance','Open the period Trial Balance.','Accounting','trial-balance','reports.view',['icon'=>'TB','keywords'=>['trial balance report','debits credits'],'sort_order'=>440]),
        $nav('nav.account_ledger','Account Ledger','Open the General Ledger account activity report.','Accounting','account-ledger','journals.view',['icon'=>'AL','keywords'=>['gl account ledger','account activity','running balance'],'sort_order'=>450]),
        $nav('nav.chart_of_accounts','Chart of Accounts','Open the active company Chart of Accounts.','Accounting','chart-of-accounts','company.view',['icon'=>'CO','keywords'=>['coa','account list','gl accounts'],'sort_order'=>460]),
        $nav('nav.opening_balances','Opening Balances','Open manual opening balance setup.','Accounting','opening-balances','company.view',['icon'=>'OB','keywords'=>['opening trial balance','starting balances','beginning balances'],'sort_order'=>470]),
        $nav('nav.gifi_report','GIFI Report','Open GIFI-mapped account balances.','Accounting','gifi-report','reports.view',['icon'=>'GF','keywords'=>['tax mapping','gifi accounts'],'sort_order'=>480],['full']),

        $nav('nav.advanced_accounting','Advanced Accounting','Open advanced accounting workspaces.','Accounting','advanced-accounting','company.view',['icon'=>'GL','keywords'=>['advanced accounting'],'sort_order'=>490],['full']),
        $nav('nav.reports','Reports','Open the current Reports Centre.','Reports','reports','reports.view',[
            'icon'=>'RP','keywords'=>['financial reports','management reports','how is my business doing'],'sort_order'=>500,
            'mode_labels'=>['guided'=>'How Is My Business Doing?','full'=>'Reports'],
        ]),

        // Query/report actions.
        $a('bank.transactions.query','Find Bank Transactions','Filter imported bank transactions using structured server-side criteria.','Banking','bank-review','read','banking.view',['guided','full'],[],['description','direction','amount','date','bankAccount','batch','status','category','tax','reconciled'],true,'server-side transaction query','bank transaction query service','none',false,false,true,true,'bank-review'),
        $a('bank.transactions.select','Select Bank Transactions','Change selection inside the current transaction result set.','Banking','bank-review','read','banking.view',['guided','full'],['resultSetId'],['selectionFilter'],true,'result-set ownership','result-set selection service','none'),
        $report('report.profit_loss','Profit & Loss','Income, expenses and net income for a typed preset, trailing or custom reporting period.','profit-loss',[],['mode','preset','count','unit','start','end','comparison'],['eligible'=>true,'icon'=>'P&L','keywords'=>['p&l','pnl','income statement','profit and loss','earnings'],'sort_order'=>510]),
        $report('report.balance_sheet','Balance Sheet','Assets, liabilities and equity at one authoritative as-of date.','balance-sheet',[],['mode','asOf'],['eligible'=>true,'icon'=>'BS','keywords'=>['statement of financial position','assets liabilities equity'],'sort_order'=>520]),
        $report('report.cash_flow','Cash Flow','Historical operating, investing and financing cash movements for a typed range.','cash-flow',[],['mode','preset','count','unit','start','end'],['eligible'=>true,'icon'=>'CF','keywords'=>['cashflow','cash movement','operating investing financing'],'sort_order'=>530]),
        $a('analysis.cash_forecast','Cash Forecast','Build a deterministic forward cash forecast by weeks, months, years or custom dates.','Reports','cash-forecast','forecast','reports.view',['guided','full'],[],['mode','count','unit','start','end','bucketUnit','scenarioId'],true,'current_company_typed_forecast_period','financial_cash_forecast','none',false,false,true,true,'cash-forecast'),
        $a('analysis.budget_variance','Budget Variance Analysis','Compare an existing current-company budget with posted actual results.','Reports','financial-analyst','compare','reports.view',['guided','full'],[],['budgetId'],true,'current_company_budget','financial_budget_variance','none',false,false,true,true,'financial-analyst'),
        $a('analysis.financial_scenario','Financial Scenario','Open saved cash-planning assumptions for review or controlled editing.','Reports','financial-analyst','prepare','reports.view',['guided','full'],[],['scenarioId'],true,'current_company_scenario_revision','financial_scenario_update','none',false,false,true,true,'financial-analyst'),
        $report('report.trial_balance','Trial Balance','Run the Trial Balance for a typed preset, trailing or custom range.','trial-balance',[],['mode','preset','count','unit','start','end']),
        $report('report.ar_aging','Receivable Ageing','Open customer invoices grouped by overdue period.','ar-aging',[],['asOf'],[
            'eligible'=>true,'icon'=>'AR','keywords'=>['ar aging','ar ageing','customer aging','customer ageing','money owed to me','receivables aging'],'sort_order'=>540,
            'mode_labels'=>['guided'=>'Money Owed To Me','full'=>'Receivable Ageing'],
        ]),
        $report('report.ap_aging','Payables Ageing','Open vendor invoices grouped by overdue period.','ap-aging',[],['asOf'],[
            'eligible'=>true,'icon'=>'AP','keywords'=>['ap aging','ap ageing','vendor aging','supplier ageing','money i owe','payables aging'],'sort_order'=>550,
            'mode_labels'=>['guided'=>'Money I Owe','full'=>'Payables Ageing'],
        ]),
        $report('report.account_ledger','Account Ledger','Run the existing account ledger report.','account-ledger',['account'],['from','to']),
        $nav('report.general_ledger_detail','General Ledger Detail','Open posted account activity with entry references.','Reports','report-general-ledger','reports.view',['icon'=>'GL','keywords'=>['detailed ledger','posted account activity'],'sort_order'=>560]),
        $nav('report.inventory','Product Activity','Open sales and purchase invoice activity by product (not stock on hand or inventory value).','Reports','report-inventory','reports.view',['icon'=>'IN','keywords'=>['product activity','product report','inventory report','inventory items','stock'],'sort_order'=>570]),
        $nav('report.customer_balances','Customer Balances','Open outstanding balances summarized by customer.','Reports','report-customer-balances','reports.view',['icon'=>'CB','keywords'=>['customer balance summary','receivable balances'],'sort_order'=>580]),
        $nav('report.vendor_balances','Vendor Balances','Open outstanding balances summarized by vendor.','Reports','report-vendor-balances','reports.view',['icon'=>'VB','keywords'=>['supplier balance summary','payable balances'],'sort_order'=>590]),
        $nav('report.expense_register','Expense Register','Open posted costs by vendor, category and payment account.','Reports','report-expense-register','reports.view',['icon'=>'EX','keywords'=>['expenses','cost register','purchase costs'],'sort_order'=>600]),
        $nav('report.bank_reconciliation_summary','Bank Reconciliation Summary','Open book, statement and reconciliation differences.','Reports','report-bank-reconciliation','reports.view',['icon'=>'RS','keywords'=>['reconciliation report','bank difference'],'sort_order'=>610]),
        $nav('report.bank_transactions','Bank Transaction Report','Open imported bank activity and review status.','Reports','report-bank-transactions','reports.view',['icon'=>'BT','keywords'=>['bank report','statement transactions'],'sort_order'=>620]),
        $nav('report.tax_summary','Tax Summary','Open GST/HST/PST control balances and net tax position.','Reports','report-tax-summary','reports.view',['icon'=>'TX','keywords'=>['gst hst pst','sales tax report','tax payable'],'sort_order'=>630]),
        $nav('report.pay_run_register','Payroll Reports','Open the Pay Run Register and payroll reporting records.','Reports','report-payroll-runs','payroll.view',['icon'=>'PR','keywords'=>['payroll report','pay run register','payroll runs'],'sort_order'=>640]),
        $nav('report.currency_exposure','Currency Exposure','Open active currencies and exchange-rate exposure.','Reports','report-currency-exposure','reports.view',['icon'=>'FX','keywords'=>['foreign exchange','currency report','fx exposure'],'sort_order'=>650]),
        $nav('report.budget_actual','Budget Versus Actual','Open planned and actual results by account.','Reports','report-budget-actual','reports.view',['icon'=>'BA','keywords'=>['budget vs actual','variance report'],'sort_order'=>660]),
        $nav('report.fixed_assets','Fixed Asset Register','Open asset cost, depreciation and book value.','Reports','report-fixed-assets','reports.view',['icon'=>'FA','keywords'=>['asset register','depreciation report'],'sort_order'=>670]),

        $nav('nav.payroll','Payroll Support','Open Payroll Support: payroll calculations and accounting records.','Payroll','payroll','payroll.view',['icon'=>'PL','keywords'=>['payroll dashboard','pay employees'],'sort_order'=>700],['full']),
        $nav('nav.payroll_calculator','Payroll Calculator','Open the no-record Quick Payroll Calculator.','Payroll','payroll-calculator','payroll.view',['icon'=>'PC','keywords'=>['quick calculation','pay calculator','payroll estimate'],'sort_order'=>710],['full']),
        $nav('nav.payroll_employees','Employees','Open payroll employee records.','Payroll','payroll-employees','payroll.view',['icon'=>'EM','keywords'=>['staff','employee setup','payroll people'],'sort_order'=>720],['full']),
        $nav('nav.payroll_runs','Payroll Runs','Open the Pay Run Register.','Payroll','payroll-runs','payroll.view',['icon'=>'PR','keywords'=>['pay runs','pay run register','run payroll'],'sort_order'=>730],['full']),
        $nav('nav.payroll_verification','Payroll Verification','Open retained payroll calculation checks.','Payroll','payroll-verification','payroll.view',['icon'=>'PV','keywords'=>['verify deductions','official calculator check'],'sort_order'=>740],['full']),
        $nav('nav.payroll_remittance','Payroll Remittance Records','Record payroll source-deduction remittances paid outside Tegh.','Payroll','payroll-remittance','payroll.view',['icon'=>'CR','keywords'=>['cra remittance','source deductions','payroll tax payment'],'sort_order'=>750],['full']),
        $nav('nav.payroll_history','Payroll History','Open completed, reversed and deleted pay-run history.','Payroll','payroll-history','payroll.view',['icon'=>'PH','keywords'=>['payroll reports','completed pay runs','pay history'],'sort_order'=>760],['full']),

        $nav('nav.settings','Settings','Open Company & Workspace Settings.','Settings','settings','company.view',['icon'=>'ST','keywords'=>['preferences','setup','configuration'],'sort_order'=>800]),
        $nav('nav.company_setup','Company Setup','Open manual company accounting setup.','Settings','company-setup','company.view',['icon'=>'CS','keywords'=>['accounting setup','company configuration'],'sort_order'=>810]),
        $nav('nav.company_details','Company Details','Open company identity, calendar and tax details.','Settings','company-details','company.settings',['icon'=>'CD','keywords'=>['business details','fiscal year','gst number'],'sort_order'=>820]),
        $nav('nav.tax_codes','Tax Codes','Set up tax codes: GST, HST, PST, QST and other taxes, their rates, provinces and GL accounts.','Settings','tax-codes','company.settings',['icon'=>'TX','keywords'=>['tax codes','tax code','sales tax setup','gst setup','qst','pst setup','hst setup','tax rates','cgst','sgst'],'sort_order'=>821]),
        $nav('nav.tax_settings','Tax Settings','Open company GST/HST/PST settings.','Settings','tax-settings','company.settings',['icon'=>'TX','keywords'=>['gst hst pst settings','sales tax setup','tax accounts'],'sort_order'=>830]),
        $nav('nav.invoice_templates','Invoice Templates','Open customer invoice layout and branding settings.','Settings','invoice-templates','company.settings',['icon'=>'IT','keywords'=>['invoice design','logo template','invoice branding'],'sort_order'=>840]),
        $nav('nav.users','Users & Permissions','Open company users, roles and permissions.','Settings','users','users.manage',['icon'=>'US','keywords'=>['user management','access roles','company admin editor viewer'],'sort_order'=>850]),
        $nav('nav.audit_history','Audit History','Open company accounting and access history.','Settings','audit-history','audit.view',['icon'=>'AH','keywords'=>['audit trail','integrity','history'],'sort_order'=>860]),
        $nav('nav.data_import','Data Import','Open the company Data Import Centre.','Data Import','data-import','customers.write',['icon'=>'DI','keywords'=>['import centre','import center','spreadsheet imports'],'sort_order'=>870]),
        $nav('nav.bookkeeping_mode','Bookkeeping Mode','Choose Guided or Full Accounting presentation.','Settings','bookkeeping-mode-settings','company.view',['icon'=>'BM','keywords'=>['guided mode','full accounting','experience mode'],'sort_order'=>880]),
        $nav('nav.sales_purchase_defaults','Sales & Purchase Defaults','Open customer, vendor and payment-term defaults.','Settings','sales-purchase-defaults','company.view',['icon'=>'SP','keywords'=>['sales defaults','purchase defaults','payment terms'],'sort_order'=>890]),
        $nav('nav.tegh_preferences','Tegh Preferences','Open interface and Ask Tegh preferences.','Settings','tegh-preferences','company.view',['icon'=>'TP','keywords'=>['interface preferences','notification badge','navigation density'],'sort_order'=>900]),
        $nav('nav.tegh_learned_rules','Tegh AI Learned Rules','Review, disable or retire company-specific Tegh AI learned suggestions.','Settings','tegh-learned-rules','company.view',['icon'=>'LR','keywords'=>['ai learned rules','learning memory','category suggestions'],'sort_order'=>905]),
        $nav('nav.tegh_improvement_lab','Tegh AI Improvement Lab','Review sanitized failure clusters, regression-gated behavior candidates and rollback history.','Settings','tegh-improvement-lab','company.view',['icon'=>'AI','keywords'=>['ai improvement lab','self improvement','agent qa','agent performance'],'owner_only'=>true,'sort_order'=>907]),
        $nav('nav.backup','Backup & Restore','Open company backup and restore controls.','Settings','backup','company.settings',['icon'=>'BK','keywords'=>['download backup','restore tegh archive'],'sort_order'=>910]),
        $nav('nav.currencies','Currency Exchange Rates','Open company currency and exchange-rate settings.','Settings','currencies','company.settings',['icon'=>'FX','keywords'=>['foreign currency','exchange rate','multi currency'],'sort_order'=>920]),
        $nav('nav.period_locking','Period Locking','Open accounting period controls.','Settings','period-locking','company.view',['icon'=>'LK','keywords'=>['close period','lock books','unlock period'],'sort_order'=>930]),
        $nav('nav.recurring_transactions','Recurring Transactions','Open recurring invoice, bill and journal profiles.','Settings','recurring-transactions','company.view',['icon'=>'RT','keywords'=>['scheduled entries','repeat invoices','recurring bills'],'sort_order'=>940]),
        $nav('nav.company_create','Add Company or Client File','Open the normal new-company setup workflow.','Settings','company-create','company.view',['icon'=>'C+','keywords'=>['new company','add client file','create business'],'sort_order'=>950]),
        $nav('nav.my_account','My Account','Open signed-in account and company access controls.','Settings','my-account','company.view',['icon'=>'ME','keywords'=>['profile','password','account access'],'sort_order'=>960]),
        $nav('nav.bookkeeping_guide','Bookkeeping Guide','Open Tegh tutorials and bookkeeping workflow guidance.','Settings','tutorial-hub','company.view',['icon'=>'BG','keywords'=>['tutorial','help guide','guided work'],'sort_order'=>970]),
        $nav('nav.faq','FAQ','Open the Tegh Help Centre.','Settings','faq','company.view',['icon'=>'?','keywords'=>['frequently asked questions','help centre','knowledge base'],'sort_order'=>980]),
        $nav('nav.support','Support','Open support requests and temporary-access controls.','Settings','support','company.view',['icon'=>'SU','keywords'=>['contact support','report problem','help'],'sort_order'=>990]),
        $nav('nav.payroll_rates','Payroll Rates','Open statutory payroll-rate maintenance.','Settings','rates','payroll.view',['icon'=>'RR','keywords'=>['statutory rates','cpp ei tax tables'],'owner_only'=>true,'sort_order'=>1000]),
        $nav('nav.platform_administration','Platform Administration','Open tenant and platform controls.','Settings','platform-administration','company.view',['icon'=>'PA','keywords'=>['platform owner','tenant administration'],'owner_only'=>true,'sort_order'=>1010]),
        $nav('nav.qa_guardian','QA Centre','Run protected read-only deployment checks and inspect isolated synthetic QA evidence.','Settings','qa-guardian','company.view',['icon'=>'QA','keywords'=>['qa centre','quality assurance','release checks','deployment checks','stress evidence'],'owner_only'=>true,'sort_order'=>1015]),
        $nav('nav.system_incidents','System Incident Audit','Open restricted technical incident history.','Settings','system-incidents','company.view',['icon'=>'SI','keywords'=>['platform incidents','technical audit','errors'],'owner_only'=>true,'sort_order'=>1020]),

        $nav('nav.import_customers','Import Customers','Open the Customer Import card.','Data Import','data-import-customers','customers.write',['icon'=>'CU','keywords'=>['customer spreadsheet','customer csv'],'sort_order'=>1100]),
        $nav('nav.import_vendors','Import Vendors','Open the Vendor Import card.','Data Import','data-import-vendors','vendors.write',['icon'=>'VE','keywords'=>['supplier import','vendor spreadsheet'],'sort_order'=>1110]),
        $nav('nav.import_products','Import Products & Services','Open the Products & Services Import card.','Data Import','data-import-products','invoices.write',['icon'=>'PS','keywords'=>['item import','service import','product csv'],'sort_order'=>1120]),
        $nav('nav.import_customer_invoices','Import Customer Invoices','Open the Customer Invoice Import card.','Data Import','data-import-customer-invoices','invoices.write',['icon'=>'CI','keywords'=>['sales invoice import','customer invoice spreadsheet'],'sort_order'=>1130]),
        $nav('nav.import_vendor_invoices','Import Vendor Invoices','Open the Vendor Invoice Import card.','Data Import','data-import-vendor-invoices','bills.write',['icon'=>'VI','keywords'=>['import vendor bills','supplier invoice import','purchase invoice spreadsheet'],'sort_order'=>1140]),
        $nav('nav.import_chart_of_accounts','Import Chart of Accounts','Open the Chart of Accounts Import card.','Data Import','data-import-chart-of-accounts','company.settings',['icon'=>'CO','keywords'=>['import coa','gl account import'],'sort_order'=>1150]),
        $nav('nav.import_opening_balances','Import Opening Balances','Open the Opening Balances Import card.','Data Import','data-import-opening-balances','company.settings',['icon'=>'OB','keywords'=>['opening trial balance import','starting balances import'],'sort_order'=>1160]),
        $nav('nav.import_coa_opening_balances','Import Chart of Accounts and Opening Balances','Open the combined Chart of Accounts and Opening Balances Import card.','Data Import','data-import-coa-opening-balances','company.settings',['icon'=>'CB','keywords'=>['combined coa opening import','chart and balances import'],'sort_order'=>1170]),
        $nav('nav.import_opening_customer_invoices','Import Opening Customer Invoices','Open the cutover-only unpaid customer invoice Import card.','Data Import','data-import-opening-customer-invoices','invoices.write',['icon'=>'OI','keywords'=>['opening ar invoices','cutover customer invoices','historical receivables'],'sort_order'=>1180]),
        $nav('nav.import_opening_vendor_bills','Import Opening Vendor Bills','Open the cutover-only unpaid vendor bill Import card.','Data Import','data-import-opening-vendor-bills','bills.write',['icon'=>'OV','keywords'=>['opening ap bills','cutover vendor invoices','historical payables'],'sort_order'=>1190]),

        $nav('nav.budgets','Budgets','Open the budget and variance workspace.','Advanced Accounting','advanced-budgets','reports.view',['icon'=>'BU','keywords'=>['planning','budget variance'],'sort_order'=>1200],['full']),
        $nav('nav.fixed_assets','Fixed Assets','Open the fixed-asset and depreciation workspace.','Advanced Accounting','advanced-assets','reports.view',['icon'=>'FA','keywords'=>['asset register','depreciation schedules'],'sort_order'=>1210],['full']),
        $nav('nav.analytics','Analytics','Open management analytics.','Advanced Accounting','advanced-analytics','reports.view',['icon'=>'AN','keywords'=>['management analysis','dimensions'],'sort_order'=>1220],['full']),
        $nav('nav.collections','Collections','Open customer invoice follow-up.','Advanced Accounting','advanced-collections','invoices.view',['icon'=>'CL','keywords'=>['overdue follow up','customer collections'],'sort_order'=>1230],['full']),
        $nav('nav.document_intake','Document Intake','Review private vendor-bill and customer-invoice documents using fully local extraction.','Agent Center','document-intake','attachments.write',['icon'=>'DI','keywords'=>['scan invoice','scan bill','ocr document','upload document','document inbox'],'sort_order'=>35],['guided','full'],'navigation'),
        $nav('nav.collection_drafts','Collection Drafts','Review, edit, approve and explicitly send overdue-invoice follow-up drafts.','Receivables','collection-drafts','invoices.view',['icon'=>'CD','keywords'=>['collection messages','overdue email drafts','customer follow up drafts'],'sort_order'=>280]),

        // Build 5420 curated Command Centre aliases. These live in the same
        // server registry as Ask Tegh and Quick Actions; the browser receives
        // labels and typed parameters, never a second executable catalogue.
        $a('bank.matches.analyze','Analyze possible matches','Read deterministic matching and posting candidates for explicitly selected statement rows.','Banking','authorized-match-post','read','banking.view',['guided','full'],['accountId','periodStart','periodEnd','bankTransactionIds'],[],true,'current company account, period and selected rows','tegh_recon_analysis','none',false,false,true,true,'authorized-match-post',true,['recommended_screens'=>['bank-review','bank-reconciliation']]),
        $a('bank.matches.review_exact','Review exact matches','Show only canonical one-to-one source links from the current deterministic proposal set.','Banking','authorized-match-post','read','banking.view',['guided','full'],['accountId','periodStart','periodEnd','bankTransactionIds'],[],true,'current company exact-source relationships','tegh_recon_analysis','none',false,false,true,true,'authorized-match-post',true,['recommended_screens'=>['bank-review','bank-reconciliation']]),
        $a('bank.matches.match_selected','Match selected posted transactions','Open the protected review path for selected bank and already-posted book records.','Banking','authorized-match-post','financial_commit','banking.match',['guided','full'],['accountId','periodStart','periodEnd','bankTransactionIds'],['journalEntryIds'],true,'fresh signed proposal required','operations_reconciliation_match_service','explicit',true,false,true,false,'bank-reconciliation',true,['recommended_screens'=>['bank-review']]),
        $a('bank.postings.prepare_selected','Prepare postings for selected bank lines','Open deterministic account, tax and document choices without posting anything.','Banking','authorized-match-post','prepare','banking.match',['guided','full'],['accountId','periodStart','periodEnd','bankTransactionIds'],[],true,'current company selected pending rows','tegh_recon_analysis','none',false,false,true,false,'authorized-match-post',true,['recommended_screens'=>['bank-review','bank-reconciliation']]),
        $a('bank.duplicates.find','Find duplicates','Read imported bank lines with repeated source fingerprints in the selected account and period.','Banking','bank-review','read','banking.view',['guided','full'],['accountId','periodStart','periodEnd'],[],true,'current company source fingerprints','tegh_command_bank_duplicates','none',false,false,true,true,'bank-review'),
        $a('bank.reconciliation.open','Open reconciliation','Open the existing statement/period proof workspace.','Banking','bank-reconciliation','navigation','banking.reconcile',['guided','full'],[],[],true,'existing reconciliation permission','existing reconciliation workflow','none',false,false,true,true,'bank-reconciliation'),
        $a('receivables.overdue','Show overdue customer invoices','Read current open customer invoices whose due date has passed.','Receivables','ar-aging','read','invoices.view',['guided','full'],[],['asOf'],true,'current company open invoices','tegh_command_aging_data','none',false,false,true,true,'ar-aging'),
        $a('receivables.expected_collections','Expected collections','Read open customer invoices expected in a selected due-date window.','Receivables','financial-analyst','read','invoices.view',['guided','full'],[],['from','to'],true,'current company open invoices','tegh_command_due_items','none',false,false,true,true,'financial-analyst'),
        $a('collections.reminders.prepare','Prepare collection reminders','Open deterministic overdue-invoice reminder drafts for explicit review and send approval.','Receivables','collection-drafts','prepare','invoices.write',['guided','full'],[],[],true,'current company overdue invoices','native_collection_prepare','none',false,false,true,false,'collection-drafts'),
        $a('payables.overdue','Show overdue vendor invoices','Read current open vendor invoices whose due date has passed.','Payables','ap-aging','read','bills.view',['guided','full'],[],['asOf'],true,'current company open bills','tegh_command_aging_data','none',false,false,true,true,'ap-aging'),
        $a('payables.upcoming','Upcoming payments','Read open vendor invoices due in a selected date window.','Payables','ap-aging','read','bills.view',['guided','full'],[],['from','to'],true,'current company open bills','tegh_command_due_items','none',false,false,true,true,'ap-aging'),
        $a('payables.payment_history','Vendor payment history','Read posted vendor payments in the selected date window.','Payables','vendor-payments','read','bills.view',['guided','full'],[],['from','to'],true,'current company posted vendor payments','tegh_command_vendor_payment_history','none',false,false,true,true,'vendor-payments'),
        $a('payroll.readiness','Check Payroll readiness','Read settings, employee eligibility and draft verification state without finalizing or posting.','Payroll','payroll','read','payroll.view',['guided','full'],[],[],true,'current company payroll workspace','payroll_workspace_data','none',false,false,true,true,'payroll'),
        $a('payroll.run.start','Start a new Pay Run','Open the native protected draft Pay Run form. No General Ledger entry is created.','Payroll','payroll-runs','prepare','payroll.manage',['guided','full'],[],[],true,'active company employees and payroll settings','handle_payroll_run_create','none',false,false,true,false,'payroll-runs'),
        $a('payroll.register.open','Open Pay Run Register','Open current-company Pay Run drafts and history.','Payroll','payroll-runs','navigation','payroll.view',['guided','full'],[],[],true,'current company payroll permission','payroll_workspace_data','none',false,false,true,true,'payroll-runs'),
        $a('payroll.verification.open','Open Payroll verification','Open retained official-deduction verification controls.','Payroll','payroll-verification','navigation','payroll.view',['guided','full'],[],[],true,'current company payroll permission','existing payroll verification workflow','none',false,false,true,true,'payroll-verification'),
        $a('report.current.explain','Explain current report','Explain the selected report using its verified period and current company records.','Reports','reports','read','reports.view',['guided','full'],['reportId'],['mode','preset','count','unit','start','end','asOf','comparison'],true,'current company report permission','existing deterministic report services','none',false,false,true,true,'reports'),
        $a('month_end.checks','Run Month-End checks','Open deterministic period locks, reconciliations, balances and close-readiness evidence.','Month-End','month-end-close','read','reports.view',['guided','full'],[],['period'],true,'current company close evidence','native_agent_month_end_close_collect','none',false,false,true,true,'month-end-close'),

        // Native Agent scans write only company-scoped run/finding/notification
        // metadata. They never cross the existing accounting commit boundary.
        $a('native_agent.run_all','Run Native Agent Supervisor','Run every enabled deterministic specialist scan.','Agent Center','agent-center','prepare','company.view',['guided','full'],[],['period'],true,'native_agent_policy_and_company_scope','native_agent_supervisor_run','none',false,false,true,true,'agent-center'),
        $a('native_agent.run_bookkeeping','Run Bookkeeping Agent','Scan current-company bookkeeping exceptions without posting.','Agent Center','agent-center','prepare','banking.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','native_agent_bookkeeping_collect','none',false,false,true,true,'agent-center'),
        $a('native_agent.run_reconciliation','Run Reconciliation Agent','Build read-only candidates using the existing reconciliation engine.','Agent Center','agent-center','prepare','banking.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','operations_reconciliation_suggestions_data','none',false,false,true,true,'agent-center'),
        $a('native_agent.run_month_end_close','Run Month-End Close Agent','Build a deterministic close-readiness checklist for a supported period.','Agent Center','month-end-close','prepare','reports.view',['guided','full'],[],['period'],true,'native_agent_policy_and_company_scope','native_agent_month_end_close_collect','none',false,false,true,true,'month-end-close'),
        $a('native_agent.run_accounts_payable','Run Accounts Payable Agent','Scan current-company bills, vendors and private document state without posting or paying.','Agent Center','agent-center','prepare','bills.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','native_agent_accounts_payable_collect','none',false,false,true,true,'agent-center'),
        $a('native_agent.run_accounts_receivable','Run Accounts Receivable Agent','Scan current-company invoices, customers and follow-up state without issuing or settling.','Agent Center','agent-center','prepare','invoices.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','native_agent_accounts_receivable_collect','none',false,false,true,true,'agent-center'),
        $a('native_agent.run_financial_analyst','Run Financial Analyst','Scan deterministic liquidity and budget-variance conditions without changing accounting records.','Agent Center','financial-analyst','prepare','reports.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','native_agent_financial_analyst_collect','none',false,false,true,true,'financial-analyst'),
        $a('native_agent.run_payroll_tax','Run Payroll/Tax Agent','Scan current-company payroll, source-deduction, rate, levy, sales-tax and period-lock evidence without filing, paying or posting.','Agent Center','payroll-tax-center','prepare','payroll.view',['guided','full'],[],[],true,'native_agent_policy_and_company_scope','payroll_tax_agent_collect','none',false,false,true,true,'payroll-tax-center'),
        $a('native_agent.finding_snooze','Auto-snooze Finding','Apply an owner-approved bounded snooze to one current low-risk finding.','Agent Center','payroll-tax-center','metadata','company.settings',['guided','full'],['findingId'],['days'],true,'autonomy_policy_and_fresh_evidence','payroll_tax_autonomy_execute','none',false,false,false,false,'payroll-tax-center'),
        $a('native_agent.finding_assign','Auto-assign Finding','Assign one current low-risk finding to the owner-approved active company member.','Agent Center','payroll-tax-center','metadata','company.settings',['guided','full'],['findingId'],['userId'],true,'autonomy_policy_and_fresh_evidence','payroll_tax_autonomy_execute','none',false,false,false,false,'payroll-tax-center'),
        $a('native_agent.finding_task','Auto-prepare Finding Task','Prepare a normal user-scoped review task from one current low-risk finding without committing accounting.','Agent Center','payroll-tax-center','metadata','company.settings',['guided','full'],['findingId'],[],true,'autonomy_policy_and_fresh_evidence','payroll_tax_autonomy_execute','none',false,false,false,false,'payroll-tax-center'),
        $a('native_agent.scan_refresh','Auto-refresh Specialist','Rerun the finding specialist under current company policy without changing accounting records.','Agent Center','payroll-tax-center','metadata','company.settings',['guided','full'],['findingId'],[],true,'autonomy_policy_and_fresh_evidence','payroll_tax_autonomy_execute','none',false,false,false,false,'payroll-tax-center'),
        $a('native_agent.finding_resolved_dismiss','Auto-dismiss Resolved Notice','Dismiss only the notification for a deterministically resolved informational finding.','Agent Center','payroll-tax-center','metadata','company.settings',['guided','full'],['findingId'],[],true,'autonomy_policy_and_fresh_evidence','payroll_tax_autonomy_execute','none',false,false,false,false,'payroll-tax-center'),
        $a('collections.prepare','Prepare Collection Draft','Prepare a deterministic customer follow-up draft from a current overdue invoice for human review.','Receivables','collection-drafts','prepare','invoices.write',['guided','full'],['invoice'],['level'],true,'current_company_invoice_and_customer_snapshot','native_collection_prepare','none',false,false,true,true,'collection-drafts'),

        // Executable record/accounting actions.
        $a('customer.create','Create Customer','Prepare and create a customer using the existing customer service.','Receivables','customers','prepare','customers.write',['guided','full'],['name'],['email','phone','billingAddress','province'],true,'customer_record_values','create_customer_record','explicit',false,false,true,true,'customers'),
        $a('customer.find','Find Customer','Find an active customer in the current company.','Receivables','customers','read','customers.view',['guided','full'],['query'],[],true,'company scoped lookup','company-scoped customer lookup','none'),
        $a('customer.balance','Customer Balance','Read current posted customer subledger balances.','Receivables','ledger-customer','read','customers.view',['guided','full'],[],['query'],true,'company scoped posted-document lookup','company-scoped customer balance lookup','none'),
        $a('customer.edit','Edit Customer','Open the existing protected customer edit workflow.','Receivables','customers','prepare','customers.write',['guided','full'],['customer'],[],true,'existing customer edit protections','existing customer PUT workflow','context',false,false,true,false,'customers'),
        $a('vendor.create','Create Vendor','Prepare and create a vendor using the existing vendor service.','Payables','vendors','prepare','vendors.write',['guided','full'],['name'],['email','address','defaultTermsDays','defaultExpenseAccountId','currency'],true,'vendor_record_values','create_vendor_record','explicit',false,false,true,true,'vendors'),
        $a('vendor.find','Find Vendor','Find an active vendor in the current company.','Payables','vendors','read','vendors.view',['guided','full'],['query'],[],true,'company scoped lookup','company-scoped vendor lookup','none'),
        $a('vendor.balance','Vendor Balance','Read current posted vendor subledger balances.','Payables','ledger-vendor','read','vendors.view',['guided','full'],[],['query'],true,'company scoped posted-document lookup','company-scoped vendor balance lookup','none'),
        $a('vendor.edit','Edit Vendor','Open the existing protected vendor edit workflow.','Payables','vendors','prepare','vendors.write',['guided','full'],['vendor'],[],true,'existing vendor edit protections','existing vendor PUT workflow','context',false,false,true,false,'vendors'),
        $a('invoice.create','Create Customer Invoice','Open/prepare the existing customer invoice workflow.','Receivables','customer-invoice','prepare','invoices.write',['guided','full'],['customer','invoiceDetails'],['lines','date','tax'],true,'existing invoice validation','existing invoice service','context',false,false,true,false,'customer-invoice'),
        $a('bill.create','Create Vendor Invoice','Open/prepare the existing vendor invoice workflow.','Payables','bills','prepare','bills.write',['guided','full'],['vendor','billDetails'],['amount','date','tax'],true,'existing bill validation','existing bill service','context',false,false,true,false,'bills'),
        $a('payment.customer','Record Customer Payment','Open/prepare the existing customer payment workflow.','Receivables','customer-payments','financial_commit','payments.write',['guided','full'],[],['customer','invoice','amount'],true,'existing payment validation','existing payment service','explicit',true,false,true,false,'customer-payments'),
        $a('payment.vendor','Record Vendor Payment','Open/prepare the existing vendor payment workflow.','Payables','vendor-payments','financial_commit','payments.write',['guided','full'],[],['vendor','bill','amount'],true,'existing payment validation','existing payment service','explicit',true,false,true,false,'vendor-payments'),
        $a('journal.prepare','Prepare Journal','Use the Tegh Journal Copilot to infer and preview a genuine GL adjustment.','General Ledger','manual-journal','prepare','journals.write',['guided','full'],['businessEvent'],['date','memo'],true,'agent_resolve_posting_payload','agent/journal-compose + posting-preview','explicit',false,false,true,true,'manual-journal'),
        $a('journal.post','Post Journal','Post an authorized journal using the existing journal posting service.','General Ledger','manual-journal','financial_commit','journals.write',['guided','full'],['authorizationId'],[],true,'agent_resolve_posting_payload','agent/posting-authorize','explicit',true,false,true,true,'day-book'),
        $a('bank.transactions.categorize','Categorize Bank Transactions','Apply an account/tax category without posting.','Banking','bank-review','prepare','banking.match',['guided','full'],['resultSetId','account'],['taxTreatment'],true,'pending/result-set/account validation','bank_transaction_categorize_service','none',false,false,true,true,'bank-review'),
        $a('bank.transactions.post','Post Bank Transactions','Post eligible result-set transactions through the existing bank posting engine.','Banking','bank-review','financial_commit','banking.match',['guided','full'],['resultSetId'],['account','taxTreatment'],true,'fresh status/account/tax/period/control validation','bank_transaction_post_service','explicit',true,false,true,true,'bank-review'),
        $a('bank.transactions.exclude','Exclude Bank Transactions','Exclude eligible pending bank rows.','Banking','bank-review','destructive','banking.match',['guided','full'],['resultSetId'],[],true,'pending/result-set validation','bank_transaction_review_state_service','explicit',false,true,true,true,'bank-review'),
        $a('bank.transactions.delete','Delete Imported Bank Transactions','Delete eligible unposted imported rows.','Banking','bank-review','destructive','banking.match',['guided','full'],['resultSetId'],[],true,'existing delete protections','bank_transaction_delete_service','explicit',false,true,true,true,'bank-review'),
        $a('bank.reconcile','Reconcile Bank','Use the existing reconciliation workflow.','Banking','bank-reconciliation','financial_commit','banking.reconcile',['guided','full'],[],['bankAccount','period'],true,'existing reconciliation validation','existing reconciliation service','explicit',true,false,true,false,'bank-reconciliation'),
        $a('bank.transactions.match_post','Match & Post Selected','Prepare and atomically confirm selected bank matches and postings.','Banking','bank-reconciliation','financial_commit','banking.match',['guided','full'],['accountId','periodStart','periodEnd','bankTransactionIds'],['decisions'],true,'authorized bank proposal snapshot validation','operations/authorized-match-post','explicit',true,false,true,true,'bank-reconciliation',true,['recommended_screens'=>['bank-review','authorized-match-post']]),
        $a('payroll.calculate','Calculate Payroll','Open/use the existing payroll calculation workflow.','Payroll','payroll','prepare','payroll.manage',['guided','full'],[],['period','employees'],true,'existing payroll validation','existing payroll calculator','context',false,false,true,false,'payroll'),
        $a('payroll.finalize','Finalize Payroll','Finalize through the existing payroll service.','Payroll','payroll','financial_commit','payroll.manage',['guided','full'],[],['runId'],true,'existing payroll validation','existing payroll service','explicit',true,false,true,false,'payroll'),
    ];
    $out=[];
    foreach($items as $item){
        $capability=tegh_action_ai_capability($item);
        $item['ai_capability']=$capability;
        $out[$item['action_id']]=$item;
    }
    return $cached=$out;
}

/**
 * Tegh 4.7.0 Ask Tegh capability boundary. This classification is evaluated
 * server-side from registry metadata, never trusted from the model/client.
 */
function tegh_action_ai_capability(array $action): string
{
    if(!empty($action['financial_commit'])||!empty($action['destructive']))return 'authorize';
    $type=(string)($action['action_type']??'');
    if(in_array($type,['financial_commit','destructive','reverse','void','reconcile','finalize','delete'],true))return 'authorize';
    if($type==='read')return str_starts_with((string)($action['action_id']??''),'report.')?'analyze':'read';
    if($type==='analysis'||$type==='diagnose'||$type==='forecast'||$type==='compare')return 'analyze';
    if($type==='prepare'||$type==='navigation')return 'prepare';
    return 'read';
}

function tegh_ai_mutation_blocked(array $action): bool
{
    return tegh_action_ai_capability($action)==='authorize';
}

function tegh_ai_human_commit_guidance(array $action, array $context=[]): array
{
    $route=(string)($action['success_route']??$action['route']??'home');
    $name=(string)($action['name']??'this action');
    $steps=match((string)($action['action_id']??'')){
        'invoice.create'=>['Open Receivables → Customer Invoices and choose New Invoice.','Choose the customer, invoice date and due date, then add the products/services or invoice lines.','Review quantities, rates, GST/HST/PST treatment and the invoice total.','Use Save as Draft if it still needs review, or click Record and Post yourself when it is ready.'],
        'bill.create'=>['Open Payables → Vendor Invoices and choose New Vendor Invoice.','Choose the vendor, invoice date/due date, expense or asset coding and tax treatment.','Review the bill total and any duplicate warning.','Use Save as Draft if it still needs review, or click Record and Post yourself when it is approved.'],
        'bank.transactions.post'=>['Review the selected transaction categories and tax.','Deselect anything you do not want to post.','Click Post Selected.','Review Tegh’s posting preview and confirm in the normal workflow.'],
        'bank.transactions.exclude'=>['Open Review Transactions.','Select the transactions you want to exclude.','Use the normal Exclude action and review the scope before confirming.'],
        'bank.transactions.delete'=>['Open Review Transactions.','Select only the eligible unposted imported rows.','Use the normal Delete action and confirm the displayed scope.'],
        'journal.post'=>['Review the drafted debit and credit lines.','Open Manual Journal.','Enter or review the prepared fields.','Use the normal Record and Post control when you are satisfied.'],
        'customer.create'=>['Open New Customer.','Review the prepared customer details.','Complete any required fields.','Click Save Customer yourself.'],
        'customer.edit'=>['Open Customers and select the customer.','Review the existing details and the change you need.','Update only the intended fields.','Click Save yourself after review.'],
        'vendor.create'=>['Open New Vendor.','Review the prepared vendor details.','Complete any required fields.','Click Save Vendor yourself.'],
        'vendor.edit'=>['Open Vendors and select the vendor.','Review the existing details and the change you need.','Update only the intended fields.','Click Save yourself after review.'],
        'payment.customer'=>['Open Customer Payments.','Select the customer and open invoice, then enter the receipt date, amount and receiving account.','Review the allocation and accounting effect.','Complete the payment through the normal Tegh workflow yourself.'],
        'payment.vendor'=>['Open Vendor Payments.','Select the vendor and open bill, then enter the payment date, amount and bank account.','Review the allocation and accounting effect.','Complete the payment through the normal Tegh workflow yourself.'],
        'bank.reconcile'=>['Open Bank Reconciliation.','Review Tegh’s suggested matches and outstanding differences.','Resolve any exceptions.','Complete reconciliation yourself in the normal workflow.'],
        'payroll.finalize'=>['Open Payroll.','Review the calculated payroll and employee results.','Resolve any warnings.','Use the normal Finalize control yourself.'],
        default=>['Open the indicated Tegh screen.','Review the prepared information.','Complete the final committing action yourself using the normal Tegh controls.'],
    };
    return ['recognized'=>true,'kind'=>'guided_commit','actionId'=>(string)($action['action_id']??''),'navigation'=>$route,'message'=>'This is guidance for '.$name.' and changes nothing. If this action has a verified Ask Tegh adapter, a separate request will produce one explicit confirmation before any protected change; otherwise Tegh opens the existing protected workflow.','steps'=>$steps,'posted'=>false,'humanCommitOnly'=>true,'context'=>$context];
}
