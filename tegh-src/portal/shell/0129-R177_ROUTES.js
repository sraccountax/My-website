  const R177_ROUTES={
    banking:()=>openFinancialAccounts(),'bank-import':()=>openCurrentStatementImporter(),'bank-review':()=>openBankReview(),
    reconcile:()=>openBankReconciliationCompletion(),forecast:()=>openFlexibleCashForecast({weeks:13}),
    'aged-ar':()=>openAgeing('receivable','Dashboard'),'aged-ap':()=>openAgeing('payable','Dashboard'),bills:()=>openBills(),
    pl:(opts={})=>openFinancialReport('profit-loss',opts.start?{start:opts.start,end:opts.end}:{}),tax:()=>openWorkspaceReport('tax-summary','Dashboard'),
    'new-invoice':()=>openCustomerInvoice(),'new-bill':()=>invokeQuickAction('nav.vendor_invoice_create',{source:'dashboard'}),'new-expense':()=>invokeQuickAction('nav.expense_vouchers',{source:'dashboard'}),
    'opening-balances':()=>openOpeningBalances(),
    // R195: India set-up steps of the dashboard.
    'india-registrations':()=>openCompanyDetails(),'chart-of-accounts':()=>openChartOfAccounts(),'bank-accounts':()=>openFinancialAccounts(),
    'india-gst':()=>openIndiaTaxSetup('gst'),'india-tds':()=>openIndiaTaxSetup('tds'),
    'india-payroll':()=>openIndiaPayrollSetup()
  };
