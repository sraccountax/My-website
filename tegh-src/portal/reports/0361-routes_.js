  /* @area reports: routes (P1 registry) */
  teghRouteRegistry.add({
    'ledger-customer':()=>openLedgers('customer'),
    'aging-receivable':()=>openAgeing('receivable'),
    'ledger-vendor':()=>openLedgers('vendor'),
    'aging-payable':()=>openAgeing('payable'),
    'financial-accounts':()=>openFinancialAccounts(),
    'day-book':()=>openDayBook(),
    'trial-balance-general-ledger':()=>openPeriodTrialBalance('general-ledger','General ledger'),
    'trial-balance-receivables':()=>openPeriodTrialBalance('receivables','Receivables'),
    'trial-balance-payables':()=>openPeriodTrialBalance('payables','Payables'),
    'reports-centre':()=>openReportsDashboard(),
    'financial-analyst':()=>openFinancialAnalyst(),
    'financial-trial-balance':()=>openPeriodTrialBalance('general-ledger','Reports'),
    'cash-flow':()=>openCashFlow(),
    'cash-forecast':()=>openFlexibleCashForecast(),
    'report-gl-account-ledger':()=>openGlAccountLedger('','Reports'),
    'audit-history':()=>openAuditHistory()
  });
