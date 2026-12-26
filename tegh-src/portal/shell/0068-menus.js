  const menus={
    'Dashboard':[],
    'Receivables':[
      ['Create Customer',()=>openCustomers('new')],['Products and Services',()=>openProducts()],['Sales Orders',()=>openOrders('sales')],['Customer Invoices',()=>openCustomerInvoice()],['Customer Credit Notes',()=>openAccountingNotes('customer','customer_credit')],['Customer Debit Notes',()=>openAccountingNotes('customer','customer_debit')],['Customer Payments',()=>openPayments('customer')],['Collection Drafts',()=>openCollectionDrafts()],['Customers',()=>openCustomers()],['Customer Invoice & Note Register',()=>openInvoices()],['Customer Ledgers',()=>openLedgers('customer')],['Receivable Ageing',()=>openAgeing('receivable')],
      ['Period Trial Balance',()=>openPeriodTrialBalance('receivables','Receivables')]
    ],
    'Payables':[
      ['Create Vendor',()=>openVendors('new')],['Products and Services',()=>openProducts('Payables')],['Purchase Orders',()=>openOrders('purchase')],['Vendor Invoices',()=>openBills('new')],['Supplier Credit Notes',()=>openAccountingNotes('vendor','vendor_credit')],['Supplier Debit Notes',()=>openAccountingNotes('vendor','vendor_debit')],['Vendor Payments',()=>openPayments('vendor')],['TDS and TCS',()=>openIndiaTds()],['Document Intake',()=>openDocumentIntake()],['Invoice Intelligence',()=>openInvoiceIntelligence()],['Vendors',()=>openVendors()],['Vendor Invoice & Note Register',()=>openBills()],['Vendor Ledgers',()=>openLedgers('vendor')],['Payable Ageing',()=>openAgeing('payable')],
      ['Period Trial Balance',()=>openPeriodTrialBalance('payables','Payables')]
    ],
    'Payroll':[
      ['Payroll Set-up',()=>openWorldPayroll('people')],['Salary Structures',()=>openWorldPayroll('components')],['Pay Runs',()=>openWorldPayroll('runs')],['Payroll Registers',()=>openWorldPayroll('register')],
      ['Payroll & Tax Center',()=>openPayrollTaxCenter()],['Quick Calculation',()=>openPayrollQuickCalculator()],['Employees',()=>openPayrollManager('employees')],['Pay Run Register',()=>openPayrollManager('runs')],['Payroll Verification',()=>openPayrollVerification()],['CRA Remittance',()=>openPayrollRemittance()],['Payroll History',()=>openPayrollHistory()]
    ],
    'Banking':[
      ['Upload Statement',()=>experienceMode()==='owner'?openGuidedStatementUploadModal():openBankImports()],['Match And Post Transactions',()=>openBankReconciliation()],['Reconcile Bank Account',()=>openBankReconciliationCompletion()],['Manage Bank Accounts',()=>openFinancialAccounts()],['Bank Transaction Report',()=>openWorkspaceReport('bank-transactions',{returnModule:'Banking'})],['Bank General Ledger Report',()=>openBankGeneralLedgerReport({returnModule:'Banking'})],['Bank Reconciliation Report',()=>openWorkspaceReport('bank-reconciliation','Banking')]
    ],
    'General ledger':[
      ['Journal Entry',()=>openManualJournals()],['Day Book',()=>openDayBook()],['General Ledger Account Report',()=>openGlAccountLedger('','General ledger')],['Period Trial Balance',()=>openPeriodTrialBalance('general-ledger','General ledger')]
    ],
    // R218: Inventory is its own module (it was one item under Advanced accounting).
    'Inventory':[
      ['Stocked Items',()=>openInventory('items')],['Stock Counts',()=>openInventory('counts')],['Stock Transfers',()=>openInventory('transfers')],['Stock Adjustments',()=>openInventory('adjust')],['Inventory Write-downs',()=>openInventory('writedown')],['Purchase Orders',()=>openOrders('purchase')],['Sales Orders',()=>openOrders('sales')],['Inventory Settings',()=>openInventory('settings')],
      ['Inventory Valuation',()=>openInventoryReport('inventory-valuation')],['Stock Movement History',()=>openInventoryReport('inventory-movements')],['Cost of Goods Sold and Gross Margin',()=>openInventoryReport('inventory-cogs')],['Stock Movements Log',()=>openInventory('movements')],['Product Activity',()=>openProductActivityReport()]
    ],
    'Advanced accounting':[
      ['Budgets',()=>openAdvancedWorkspace('budgets')],['Fixed Assets',()=>openAdvancedWorkspace('assets')],['Recurring Transactions',()=>openAdvancedWorkspace('recurring')],['Analytics',()=>openAdvancedWorkspace('analytics')],['Collections',()=>openAdvancedWorkspace('collections')]
    ],
    'Reports':[
      ['Report Builder',()=>openReportBuilder()],['Financial Analyst',()=>openFinancialAnalyst()],['Cash Forecast',()=>openFlexibleCashForecast()],['Profit and Loss',()=>openFinancialReport('profit-loss')],['Balance Sheet',()=>openFinancialReport('balance-sheet')],['Trial Balance',()=>openPeriodTrialBalance('general-ledger','Reports')],['Cash Flow',()=>openCashFlow()],['General Ledger Account Report',()=>openGlAccountLedger('','Reports')],['General Ledger Detail',()=>openWorkspaceReport('general-ledger')],['Receivable Ageing',()=>openAgeing('receivable','Reports')],['Payable Ageing',()=>openAgeing('payable','Reports')],['GIFI Report',()=>openGifiReport()],['GST Summary',()=>openGstSummary()],['GST Returns',()=>openGstReturns()],['Customer Invoice & Note Register',()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'})],['Vendor Invoice & Note Register',()=>openBills('','',{returnModule:'Reports',route:'report-bill-register'})],['Expense Register',()=>openWorkspaceReport('expense-register')],['Pay Run Register',()=>openWorldPayroll('register')]
    ],
    'My account':[
      ['Tegh Command Centre',()=>openCommandCentre()],['Modules & Access',()=>openModulesAccess()],['Agent Center',()=>openAgentCenter({backToSettings:true})],['Document Intake',()=>openDocumentIntake()],['Collection Drafts',()=>openCollectionDrafts()],['Month-End Close',()=>openMonthEndClose()],['Native Agent Settings',()=>openNativeAgentSettings()],['Company Setup',()=>openCompanySetup()],['Bookkeeping Mode',()=>openBookkeepingModeSettings()],['Company Details',()=>openCompanyDetails()],['Tax Set-up',()=>openIndiaTaxSetup()],['India Masters',()=>openIndiaMasters()],['India Home',()=>openIndiaHome()],['India Help',()=>openIndiaHelp()],['Add Company or Client File',()=>openCreateCompany()],['Invoice Templates',()=>openInvoiceTemplates()],['Sales & Purchase Defaults',()=>openSalesPurchaseDefaults()],['My Account',()=>openAccount()],['User Management',()=>openUsers()],['Chart of Accounts & Opening Balances',()=>openOpeningBalances()],['Period Locking',()=>openPeriodLocks()],['Recurring Transactions',()=>openAdvancedWorkspace('recurring','My account','','Recurring Transactions')],['Payroll Rates',()=>openRates()],['Data Import',()=>openDataImport()],['Backup and Restore',()=>openBackup()],['Currency Exchange Rates',()=>openCurrencies()],['Audit History',()=>openAuditHistory('My account')],['Tegh Preferences',()=>openTeghPreferences()],['Open Source / AI Licences',()=>openTeghAiLicences()],['Tegh AI Learned Rules',()=>openTeghLearnedRules()],['Tegh AI Improvement Lab',()=>openTeghImprovementLab()],['Registration & Invitations',()=>openReleaseAdministration()],['Site & Release Settings',()=>openSiteReleaseSettings()],['Client Dashboard Demo',()=>openClientDashboardDemo()],['Platform Administration',()=>openPlatformAdmin()],['QA Centre',()=>openQaGuardian()],['Feature Control',()=>openPlatformFeatureControl()],['System Incident Audit',()=>openSystemIncidents()],['Bookkeeping Guide',()=>openTutorialHub()],['FAQ',()=>openFaq()],['Support',()=>openSupport()]
    ]
  };
  menus['My account'].push(['Client Viewing Links',()=>openClientViewLinks()],['Requested Downloads',()=>openRequestedDownloads()],['Dashboard & Reconciliation',()=>openWorkspacePreferences()],['Connections',()=>openTeghConnections()],['Notifications',()=>openTeghNotificationCenter()],['Keyboard Shortcuts',()=>openKeyboardShortcutHelp()]);
  menus['Reports'].push(['Month-End Close',()=>openMonthEndClose()]);
  // R157: onboarding and the Tegh tour in Settings.
  menus['My account'].push(['Onboarding',()=>openOnboarding()],['Take the Tegh Tour',()=>openTeghTour()]);
  const moduleSections={
    // R119: credit and debit notes are tabs of the invoice screen, and one register lists invoices and notes.
    'Receivables':{Activity:['Create Customer','Products and Services','Sales Orders','Customer Invoices','Customer Payments','Collection Drafts'],Reports:['Customers','Customer Invoice & Note Register','Customer Ledgers','Receivable Ageing','Period Trial Balance']},
    'Payables':{Activity:['Create Vendor','Products and Services','Purchase Orders','Vendor Invoices','Invoice Intelligence','Vendor Payments','TDS and TCS','Document Intake'],Reports:['Vendors','Vendor Invoice & Note Register','Vendor Ledgers','Payable Ageing','Period Trial Balance']},
    'Banking':{Activity:['Upload Statement','Match And Post Transactions','Reconcile Bank Account','Manage Bank Accounts'],Reports:['Bank Transaction Report','Bank General Ledger Report','Bank Reconciliation Report']},
    'General ledger':{Activity:['Journal Entry'],Reports:['Day Book','General Ledger Account Report','Period Trial Balance']},
    'Payroll':{Activity:['Payroll Set-up','Salary Structures','Pay Runs'],Reports:['Payroll Registers']},
    'Inventory':{Activity:['Stocked Items','Stock Counts','Stock Transfers','Stock Adjustments','Inventory Write-downs','Purchase Orders','Sales Orders','Inventory Settings'],Reports:['Inventory Valuation','Stock Movement History','Cost of Goods Sold and Gross Margin','Stock Movements Log','Product Activity']},
    'Advanced accounting':{Activity:['Budgets','Fixed Assets','Recurring Transactions'],Reports:['Analytics','Collections']}
  };
