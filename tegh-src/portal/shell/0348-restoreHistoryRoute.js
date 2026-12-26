  async function restoreHistoryRoute(route){
    const clean=String(route||'').trim();if(!clean)return;historyRestoring=true;currentRoute=clean;
    try{
      if(clean==='dashboard')return openDashboard();
      if(clean.startsWith('invoice-detail:'))return openInvoiceDetails(clean.slice('invoice-detail:'.length));
      if(/^(customer|vendor)-document(:|$)/.test(clean)){const [base,mode,a,...rest]=clean.split(':'),side=base.startsWith('customer')?'customer':'vendor';return mode==='edit'?openDocumentEditor(side,{editType:a,editId:rest.join(':')}):openDocumentEditor(side,{kind:a||'invoice'})}
      if(clean==='gifi-report')return openGifiReport();
      if(clean==='tax-code-report')return openTaxCodeReport();
      if(/^(customers|vendors):/.test(clean)){const [base,...rest]=clean.split(':');return base==='customers'?openCustomers(rest.join(':')):openVendors(rest.join(':'))}
      if(clean.startsWith('document-view:')){const [,type,...rest]=clean.split(':');return openDocumentView(type,rest.join(':'))}
      if(clean==='bookkeeping-workspace')return openBookkeepingWorkspace();
      if(clean==='agent-center')return openAgentCenter();
      if(clean==='payroll-tax-center')return openPayrollTaxCenter();
      if(clean==='month-end-close')return openMonthEndClose();
      if(clean==='native-agent-settings')return openNativeAgentSettings();
      if(clean==='document-intake')return openDocumentIntake();
      if(clean==='invoice-intel'||clean.startsWith('invoice-intel:'))return openInvoiceIntelligence({jobId:clean.slice(14)});
      if(clean==='collection-drafts')return openCollectionDrafts();
      if(clean==='guided-bookkeeping')return openGuidedBookkeeping();
      if(clean==='guided-review')return openGuidedTransactionQueue();
      if(clean==='guided-month-end')return openGuidedMonthEnd();
      if(clean==='guided-statements')return openGuidedStatements();
      if(clean.startsWith('settings-category-'))return openSettingsCategory(clean.slice('settings-category-'.length),{restoreFocus:false});
      if(clean.startsWith('module-')){const reports=clean.endsWith('-reports'),key=clean.slice(7,reports?-8:undefined).replace(/-/g,' '),label=Object.keys(menus).find(x=>x.toLowerCase()===key);if(label)return moduleDashboard(label,reports?'Reports':'Activity')}
      const direct={
        customers:()=>openCustomers(),'customer-invoice':()=>openCustomerInvoice(),invoices:()=>openInvoices(),'customer-notes':()=>openAccountingNotes('customer'),'customer-payments':()=>openPayments('customer'),products:()=>openProducts(),'ledger-customer':()=>openLedgers('customer'),'aging-receivable':()=>openAgeing('receivable'),
        vendors:()=>openVendors(),bills:()=>openBills(),'vendor-notes':()=>openAccountingNotes('vendor'),'vendor-payments':()=>openPayments('vendor'),'ledger-vendor':()=>openLedgers('vendor'),'aging-payable':()=>openAgeing('payable'),
        'expense-register':()=>openExpenseVouchers(),'expense-vouchers':()=>openExpenseVouchers(),'report-invoice-register':()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'}),'report-document-register':()=>openTradeDocuments(),'report-bill-register':()=>openBills('','',{returnModule:'Reports',route:'report-bill-register'}),'bank-review':()=>openBankReconciliation('','','','post'),'bank-transactions':()=>openImportedTransactions(),'financial-accounts':()=>openFinancialAccounts(),'bank-reconciliation':()=>openBankReconciliation(),'bank-reconciliation-complete':()=>openBankReconciliationCompletion(),'bank-imports':()=>openCurrentStatementImporter(),'bank-transfers':()=>openBankTransfers(),'gl-journal-entry':()=>openManualJournals(),
        'opening-balances':()=>openOpeningBalances(),'data-import':()=>openDataImport(),'day-book':()=>openDayBook(),'trial-balance-general-ledger':()=>openPeriodTrialBalance('general-ledger','General ledger'),'trial-balance-receivables':()=>openPeriodTrialBalance('receivables','Receivables'),'trial-balance-payables':()=>openPeriodTrialBalance('payables','Payables'),
        'payroll-quick-calculator':()=>openWorldPayroll('runs'),'payroll-employees':()=>openWorldPayroll('people'),'payroll-runs':()=>openWorldPayroll('runs'),'payroll-run-edit':()=>openWorldPayroll('runs'),'payroll-history':()=>openPayrollHistory(),'payroll-verification':()=>openPayrollVerification(),'payroll-remittance':()=>openPayrollRemittance(),
        'bookkeeping-workspace':()=>openBookkeepingWorkspace(),'guided-bookkeeping':()=>openGuidedBookkeeping(),'guided-review':()=>openGuidedTransactionQueue(),'guided-month-end':()=>openGuidedMonthEnd(),'guided-statements':()=>openGuidedStatements(),'guided-financial-statements':()=>openGuidedFinancialStatements(),'agent-center':()=>openAgentCenter(),'payroll-tax-center':()=>openPayrollTaxCenter(),'document-intake':()=>openDocumentIntake(),'collection-drafts':()=>openCollectionDrafts(),'month-end-close':()=>openMonthEndClose(),'native-agent-settings':()=>openNativeAgentSettings(),'reports-centre':()=>openReportsDashboard(),'financial-analyst':()=>openFinancialAnalyst(),'financial-trial-balance':()=>openPeriodTrialBalance('general-ledger','Reports'),'cash-flow':()=>openCashFlow(),'cash-forecast':()=>openFlexibleCashForecast(),'report-gl-account-ledger':()=>openGlAccountLedger('','Reports'),'report-inventory':()=>openProductActivityReport(),'account-access':()=>openAccount(),'bookkeeping-mode-settings':()=>openBookkeepingModeSettings(),'requested-downloads':()=>openRequestedDownloads(),'workspace-preferences':()=>openWorkspacePreferences(),'tegh-preferences':()=>openTeghPreferences(),'tegh-connections':()=>openTeghConnections(),'tegh-ai-licences':()=>openTeghAiLicences(),'tegh-learned-rules':()=>openTeghLearnedRules(),'tegh-improvement-lab':()=>openTeghImprovementLab(),'sales-purchase-defaults':()=>openSalesPurchaseDefaults(),'company-setup':()=>openCompanySetup(),'insights':()=>openInsights(),'company-details':()=>openCompanyDetails(),'india-masters':()=>openIndiaMasters(),'gst-summary':()=>openGstSummary(),'gst-returns':()=>openGstReturns(),'india-payroll':()=>openIndiaPayroll(),'india-tds':()=>openIndiaTds(),'india-home':()=>openIndiaHome(),'india-help':()=>openIndiaHelp(),'sales-tax-rates':()=>openSalesTaxRates(),'tax-codes':()=>openTaxCodes(),'invoice-templates':()=>openInvoiceTemplates(),'company-create':()=>openCreateCompany(),'company-delete':()=>openAccount(),backup:()=>openBackup(),users:()=>openUsers(),rates:()=>openRates(),currencies:()=>openCurrencies(),'period-locking':()=>openPeriodLocks(),support:()=>openSupport(),faq:()=>openFaq(),'tutorial-hub':()=>openTutorialHub(),'audit-history':()=>openAuditHistory(),
        'advanced-budgets':()=>openAdvancedWorkspace('budgets'),'advanced-assets':()=>openAdvancedWorkspace('assets'),'advanced-analytics':()=>openAdvancedWorkspace('analytics'),'advanced-collections':()=>openAdvancedWorkspace('collections'),'recurring-transactions':()=>openAdvancedWorkspace('recurring','My account','','Recurring Transactions'),
        'release-administration':()=>openReleaseAdministration(),'site-release-settings':()=>openSiteReleaseSettings(),'client-dashboard-demo':()=>openClientDashboardDemo(),'platform-administration':()=>openPlatformAdmin(),'qa-guardian':()=>openQaGuardian(),'system-incidents':()=>openSystemIncidents(),'modules-access':()=>openModulesAccess(),'platform-feature-control':()=>openPlatformFeatureControl()
      };
      if(direct[clean])return direct[clean]();
      if(clean.startsWith('world-payroll-run:'))return openWorldPayroll('runs',clean.slice(18)); // R223
      if(clean.startsWith('world-payroll-')){const v=clean.slice(14);if(['people','components','runs','register'].includes(v))return openWorldPayroll(v)}
      if(clean.startsWith('india-payroll-')){const v=clean.slice(14);if(['runs','structures','registers'].includes(v))return openIndiaPayroll(v)} // R226 V-49: each India payroll page has its own route
      if(clean.startsWith('financial-'))return openFinancialReport(clean.slice(10));
      if(clean.startsWith('report-')){
        if(clean.startsWith('report-gl-account-ledger-context:')){const context=decodeRouteContext(clean.slice('report-gl-account-ledger-context:'.length));return openGlAccountLedger(context.initialAccountId||'',context.returnModule||'Reports')}
        if(clean.startsWith('report-bank-general-ledger-context:'))return openBankGeneralLedgerReport(decodeRouteContext(clean.slice('report-bank-general-ledger-context:'.length)));
        if(clean.startsWith('report-bank-transactions-context:'))return openWorkspaceReport('bank-transactions',decodeRouteContext(clean.slice('report-bank-transactions-context:'.length)));
        if(clean.startsWith('report-bank-general-ledger:')){const [,bankAccountId='',currency='']=clean.split(':');return openBankGeneralLedgerReport({bankAccountId,currency,returnModule:'Banking'})}
        if(clean.startsWith('report-bank-transactions:')){const [,bankAccountId='',currency='']=clean.split(':');return openWorkspaceReport('bank-transactions',{bankAccountId,currency,returnModule:'Banking'})}
        if(clean==='report-audit-trail')return openAuditHistory('Reports');
        if(clean==='report-bank-reconciliation-reports')return openBankReconciliationReport('Reports');
        if(clean==='report-bank-reconciliation')return openBankReconciliationReport('Banking');
        if(clean==='report-bank-general-ledger')return openBankGeneralLedgerReport({returnModule:'Banking'});
        if(clean==='report-bank-transactions')return openWorkspaceReport('bank-transactions','Banking');
        return openWorkspaceReport(clean.slice(7),'Reports');
      }
      if(clean==='core-audit')return openAuditHistory();
      const core=clean.startsWith('core-')?clean.slice(5):'';
      if(core){if(core==='invoice')return openCustomerInvoice();const map={sales:'Receivables',customer:'Receivables',invoice:'Receivables',payables:'Payables',expenses:'General ledger',payroll:'Payroll',banking:'Banking',import:'Banking',review:'Banking',reconcile:'Banking',accounting:'General ledger',reports:'Reports',settings:'My account'};const module=map[core];if(module){if(core==='accounting'||core==='expenses')return moduleDashboard('General ledger');if(core==='reports')return openReportsDashboard();if(core==='settings')return moduleDashboard('My account');return await clickCore(module,'',core)}}
      experienceMode()==='owner'?openGuidedBookkeeping():openDashboard();
    }finally{setTimeout(()=>{historyRestoring=false;
      // R168: the address shows the screen that was restored (and this tab's company), so a second refresh lands there too.
      try{const hash=`#tegh=${encodeURIComponent(clean)}${companyHashSuffix()}`;if(location.hash!==hash)history.replaceState({...(history.state||{}),teghRoute:clean},'',location.pathname+location.search+hash)}catch{}},0)}
  }
  function installHistoryRouting(){
    if(document.documentElement.dataset.srpHistoryRouting)return;document.documentElement.dataset.srpHistoryRouting='1';
    addEventListener('popstate',()=>restoreHistoryRoute(history.state?.teghRoute||historyRouteFromLocation()||'dashboard'));
    const initial=historyRouteFromLocation();if(initial)setTimeout(()=>restoreHistoryRoute(initial),220);
    const openId=(location.hash.match(/(?:^#|&)tegh-open=([^&]+)/)||[])[1],openMenuEntry=()=>{try{invokeMenuAction('',decodeURIComponent(openId))}catch{openDashboard()}};
    // R168: start-up can still open the Dashboard (for example after the workspace finishes loading) over the screen
    // the address asked for. If that happens before the person clicks or types anything, restore the screen once more.
    const reopen=initial&&initial!=='dashboard'?()=>restoreHistoryRoute(initial):(!initial&&openId?openMenuEntry:null);
    if(reopen){let touched=false,retried=false;const started=Date.now(),touch=()=>{touched=true};addEventListener('pointerdown',touch,{capture:true,once:true});addEventListener('keydown',touch,{capture:true,once:true});
      const watch=()=>setTimeout(()=>{const page=[...document.querySelectorAll('.srp-page')].pop();if(!retried&&!touched&&Date.now()-started<15000&&page?.dataset.srpPage==='dashboard'){retried=true;reopen()}},50);
      addEventListener('tegh:page-rendered',watch);setTimeout(()=>removeEventListener('tegh:page-rendered',watch),15000)}
    // R168: a tab opened from a menu entry (Ctrl/Cmd-click or middle-click) runs that entry once it is ready.
    if(!initial&&openId)setTimeout(openMenuEntry,220);
    installNewTabLinks();
  }
