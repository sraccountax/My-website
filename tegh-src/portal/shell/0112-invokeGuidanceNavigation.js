  async function invokeGuidanceNavigation(actionId,context={}){
    const id=canonicalGuidanceAction(actionId),catalogue=await getRegisteredNavigationCatalogue();
    if(!id||!catalogue.some(action=>action.action_id===id)){toast('Workflow unavailable','This destination is not available for your current company, role or software build. No action was taken.','warning');return false}
    const opened=await navigateRegisteredAction(id,context);if(!opened)toast('Workflow unavailable','This registered destination could not be opened. Your question is still available.','warning');return opened;
  }
  async function navigateRegisteredAction(actionId,context={}){
    const guided=quickActionMode()==='guided',id=canonicalGuidanceAction(actionId),importType=quickActionImportType(id);
    if(importType){openDataImport(importType);return true}
    const openFocusedBankMatch=commandId=>{
      const bankIds=Array.isArray(context.bankTransactionIds)?context.bankTransactionIds:Array.isArray(context.targetIds)?context.targetIds:[];
      if(!bankIds.length){toast('Select bank statement items first','Choose one or more unmatched Bank Statement rows, then open Tegh Assist again. Nothing was changed.','warning');return}
      return openContextualTeghAssist({route:context.screen||context.route||'bank-reconciliation',actionId:commandId,parameters:{accountId:context.accountId||context.bankAccountId,periodStart:context.periodStart||context.period?.start,periodEnd:context.periodEnd||context.period?.end,bankTransactionIds:bankIds}});
    };
    const handlers={
      'nav.home':()=>guided?openGuidedBookkeeping():openDashboard(),
      'nav.advanced_accounting':()=>openAdvancedDashboard(),
      'nav.guided_home':()=>openGuidedBookkeeping(),
      'nav.financial_analyst':()=>openFinancialAnalyst(context),
      'nav.payroll_tax_center':()=>openPayrollTaxCenter(context),
      'nav.agent_center':()=>openAgentCenter(),
      'nav.month_end_close':()=>openMonthEndClose(),
      'nav.native_agent_settings':()=>openNativeAgentSettings(),
      'nav.document_intake':()=>openDocumentIntake(context),
      'nav.collection_drafts':()=>openCollectionDrafts(context),
      'nav.banking':()=>moduleDashboard('Banking'),'nav.bank_import':()=>guided?openGuidedStatementUploadModal():openBankImports(),
      'nav.bank_review':()=>openBankReconciliation(String(context.accountId||context.bankAccountId||''),'','','post'),'nav.bank_transactions':()=>openImportedTransactions(),
      'nav.reconciliation':()=>openBankReconciliation(String(context.accountId||context.bankAccountId||''),String(context.periodStart||context.period?.start||''),String(context.periodEnd||context.period?.end||'')),'nav.bank_accounts':()=>openFinancialAccounts(),
      'nav.find_imported_deposit':()=>openPayments('customer',{openBankPicker:true}),
      'nav.receivables':()=>moduleDashboard('Receivables'),'nav.customer_create':()=>openCustomers('new'),'nav.customers':()=>openCustomers(),
      'nav.products_services':()=>openProducts(),'nav.customer_invoice_create':()=>openCustomerInvoice(context),'nav.customer_invoices':()=>openInvoices(),
      'nav.customer_payments':()=>openPayments('customer',context),'nav.customer_ledgers':()=>openLedgers('customer'),
      'nav.payables':()=>moduleDashboard('Payables'),'nav.vendor_create':()=>openVendors('new'),'nav.vendors':()=>openVendors(),
      'nav.vendor_invoice_create':()=>openBills('new','',context),'nav.vendor_invoices':()=>openBills(),'nav.vendor_payments':()=>openPayments('vendor',context),
      'nav.vendor_ledgers':()=>openLedgers('vendor'),'nav.recurring_vendor_bills':()=>openAdvancedWorkspace('recurring','Payables','bills','Recurring Vendor Bills'),
      'nav.gl':()=>moduleDashboard('General ledger'),'nav.journal_create':()=>openManualJournals(),'nav.journal_entries':()=>openManualJournals(),
      'nav.expense_vouchers':()=>openExpenseVouchers(),'nav.day_book':()=>openDayBook(),'nav.trial_balance':()=>openPeriodTrialBalance('general-ledger',guided?'Reports':'General ledger'),
      'nav.account_ledger':()=>openGlAccountLedger('',guided?'Reports':'General ledger'),'nav.chart_of_accounts':()=>openChartOfAccounts(),
      'nav.opening_balances':()=>openOpeningBalances(),'nav.gifi_report':()=>openGifiReport(),
      'nav.reports':()=>openReportsDashboard(),'report.profit_loss':()=>openFinancialReport('profit-loss',context),'report.balance_sheet':()=>openFinancialReport('balance-sheet',context),
      'report.cash_flow':()=>openCashFlow(context),'report.ar_aging':()=>openAgeing('receivable','Reports',context),'report.ap_aging':()=>openAgeing('payable','Reports',context),
      'report.trial_balance':()=>openPeriodTrialBalance('general-ledger','Reports'),'report.account_ledger':()=>openGlAccountLedger('','Reports'),
      'report.general_ledger_detail':()=>openWorkspaceReport('general-ledger'),'report.inventory':()=>openProductActivityReport(),
      'report.customer_balances':()=>openWorkspaceReport('customer-balances'),'report.vendor_balances':()=>openWorkspaceReport('vendor-balances'),
      'report.expense_register':()=>openWorkspaceReport('expense-register'),'report.bank_reconciliation_summary':()=>openWorkspaceReport('bank-reconciliation'),
      'report.bank_transactions':()=>openWorkspaceReport('bank-transactions'),'report.bank_general_ledger':()=>openBankGeneralLedgerReport(),'report.tax_summary':()=>openWorkspaceReport('tax-summary'),
      'report.pay_run_register':()=>openPayrollManager('runs'),'report.currency_exposure':()=>openWorkspaceReport('currency-exposure'),
      'report.budget_actual':()=>openAdvancedWorkspace('budgets','Reports'),'report.fixed_assets':()=>openAdvancedWorkspace('assets','Reports'),
      'analysis.cash_forecast':()=>openFlexibleCashForecast(context),'analysis.budget_variance':()=>openFinancialAnalyst({...context,tab:'budget'}),'analysis.financial_scenario':()=>openFinancialAnalyst({...context,tab:'scenarios'}),
      'nav.payroll':()=>moduleDashboard('Payroll'),'nav.payroll_calculator':()=>openWorldPayroll('runs'),
      'nav.payroll_employees':()=>openWorldPayroll('people'),'nav.payroll_runs':()=>openWorldPayroll('runs'),'payroll.run.start':()=>openWorldPayroll('runs'),'payroll.register.open':()=>openWorldPayroll('register'),'payroll.verification.open':()=>openPayrollVerification(),
      'nav.payroll_verification':()=>openPayrollVerification(),'nav.payroll_remittance':()=>openPayrollRemittance(),'nav.payroll_history':()=>openPayrollHistory(),
      'nav.settings':()=>moduleDashboard('My account'),'nav.company_setup':()=>openCompanySetup(),'nav.company_details':()=>openCompanyDetails(),
      'nav.tax_settings':()=>openCompanyDetails(),'nav.invoice_templates':()=>openInvoiceTemplates(),'nav.users':()=>openUsers(),
      'nav.audit_history':()=>openAuditHistory('My account'),'nav.data_import':()=>openDataImport(),'nav.bookkeeping_mode':()=>openBookkeepingModeSettings(),
      'nav.sales_purchase_defaults':()=>openSalesPurchaseDefaults(),'nav.tegh_preferences':()=>openTeghPreferences(),'nav.tegh_learned_rules':()=>openTeghLearnedRules(),'nav.tegh_improvement_lab':()=>openTeghImprovementLab(),'nav.backup':()=>openBackup(),
      'nav.currencies':()=>openCurrencies(),'nav.period_locking':()=>openPeriodLocks(),
      'nav.recurring_transactions':()=>openAdvancedWorkspace('recurring','My account','','Recurring Transactions'),'nav.company_create':()=>openCreateCompany(),
      'nav.my_account':()=>openAccount(),'nav.bookkeeping_guide':()=>openTutorialHub(),'nav.faq':()=>openFaq(),'nav.support':()=>openSupport(),
      'nav.payroll_rates':()=>openRates(),'nav.platform_administration':()=>openPlatformAdmin(),'nav.qa_guardian':()=>openQaGuardian(),'nav.system_incidents':()=>openSystemIncidents(),'nav.modules_access':()=>openModulesAccess(),'nav.command_centre':()=>openCommandCentre(),
      'nav.budgets':()=>openAdvancedWorkspace('budgets'),'nav.fixed_assets':()=>openAdvancedWorkspace('assets'),
      'nav.analytics':()=>openAdvancedWorkspace('analytics'),'nav.collections':()=>openAdvancedWorkspace('collections'),
      'bank.transactions.query':()=>openBankReview(),'bank.transactions.select':()=>openBankReview(),
      'bank.transactions.categorize':()=>openBankReview(context),'bank.transactions.post':()=>openBankReview(),
      'bank.transactions.exclude':()=>openBankReview(),'bank.transactions.delete':()=>openBankReview(),'bank.transactions.match_post':()=>openAdvancedReconciliation(context),
      'bank.matches.analyze':()=>openFocusedBankMatch('bank.matches.analyze'),
      'bank.matches.review_exact':()=>openFocusedBankMatch('bank.matches.review_exact'),
      'bank.matches.match_selected':()=>openAdvancedReconciliation(context),'bank.postings.prepare_selected':()=>openAdvancedReconciliation(context),
      'bank.reconciliation.open':()=>openBankReconciliation(String(context.accountId||context.bankAccountId||''),String(context.period?.start||context.periodStart||''),String(context.period?.end||context.periodEnd||'')),
      'customer.create':()=>openCustomers('new',context),'customer.find':()=>openCustomers(),'customer.balance':()=>openLedgers('customer'),'customer.edit':()=>openCustomers(),
      'vendor.create':()=>openVendors('new',context),'vendor.find':()=>openVendors(),'vendor.balance':()=>openLedgers('vendor'),'vendor.edit':()=>openVendors(),
      'invoice.create':()=>openCustomerInvoice(context),'bill.create':()=>openBills('new','',context),
      'payment.customer':()=>openPayments('customer',context),'payment.vendor':()=>openPayments('vendor',context),
      'journal.prepare':()=>openManualJournals(),'journal.post':()=>openManualJournals(),
      'bank.reconcile':()=>openBankReconciliation(),'payroll.calculate':()=>openWorldPayroll('runs'),'payroll.finalize':()=>openWorldPayroll('runs')
      ,'native_agent.run_all':()=>openAgentCenter({autoRun:'all'}),'native_agent.run_bookkeeping':()=>openAgentCenter({autoRun:'bookkeeping'}),'native_agent.run_reconciliation':()=>openAgentCenter({autoRun:'reconciliation'}),'native_agent.run_month_end_close':()=>openMonthEndClose({autoRun:true}),'native_agent.run_accounts_payable':()=>openAgentCenter({autoRun:'accounts_payable'}),'native_agent.run_accounts_receivable':()=>openAgentCenter({autoRun:'accounts_receivable'}),'native_agent.run_financial_analyst':()=>openFinancialAnalyst({autoRun:true}),'native_agent.run_payroll_tax':()=>openPayrollTaxCenter({autoRun:true}),'native_agent.finding_snooze':()=>openPayrollTaxCenter({tab:'autonomy'}),'native_agent.finding_assign':()=>openPayrollTaxCenter({tab:'autonomy'}),'native_agent.finding_task':()=>openPayrollTaxCenter({tab:'autonomy'}),'native_agent.scan_refresh':()=>openPayrollTaxCenter({tab:'autonomy'}),'native_agent.finding_resolved_dismiss':()=>openPayrollTaxCenter({tab:'autonomy'}),'collections.prepare':()=>openCollectionDrafts(context)
    };
    const handler=handlers[id];if(!handler)return false;await handler();return true;
  }
