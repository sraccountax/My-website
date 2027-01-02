  /* @area reports: Reports menu items (P1 registry) */
  teghMenuRegistry.add("Reports",[
    ['Report Builder',()=>openReportBuilder()],
    ['Financial Analyst',()=>openFinancialAnalyst()],
    ['Cash Forecast',()=>openFlexibleCashForecast()],
    ['Profit and Loss',()=>openFinancialReport('profit-loss')],
    ['Balance Sheet',()=>openFinancialReport('balance-sheet')],
    ['Trial Balance',()=>openPeriodTrialBalance('general-ledger','Reports')],
    ['Cash Flow',()=>openCashFlow()],
    ['General Ledger Account Report',()=>openGlAccountLedger('','Reports')],
    ['General Ledger Detail',()=>openWorkspaceReport('general-ledger')],
    ['Receivable Ageing',()=>openAgeing('receivable','Reports')],
    ['Payable Ageing',()=>openAgeing('payable','Reports')],
    ['GIFI Report',()=>openGifiReport()],
    ['GST Summary',()=>openGstSummary()],
    ['GST Returns',()=>openGstReturns()],
    ['Customer Invoice & Note Register',()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'})],
    ['Vendor Invoice & Note Register',()=>openBills('','',{returnModule:'Reports',route:'report-bill-register'})],
    ['Expense Register',()=>openWorkspaceReport('expense-register')],
    ['Pay Run Register',()=>openWorldPayroll('register')],
    ['Month-End Close',()=>openMonthEndClose()]
  ]);
