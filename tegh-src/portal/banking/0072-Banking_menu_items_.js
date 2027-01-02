  /* @area banking: Banking menu items (P1 registry) */
  teghMenuRegistry.add("Banking",[
    ['Upload Statement',()=>experienceMode()==='owner'?openGuidedStatementUploadModal():openBankImports()],
    ['Match And Post Transactions',()=>openBankReconciliation()],
    ['Reconcile Bank Account',()=>openBankReconciliationCompletion()],
    ['Manage Bank Accounts',()=>openFinancialAccounts()],
    ['Bank Transaction Report',()=>openWorkspaceReport('bank-transactions',{returnModule:'Banking'})],
    ['Bank General Ledger Report',()=>openBankGeneralLedgerReport({returnModule:'Banking'})],
    ['Bank Reconciliation Report',()=>openWorkspaceReport('bank-reconciliation','Banking')]
  ]);
