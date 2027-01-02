  /* @area banking: routes (P1 registry) */
  teghRouteRegistry.add({
    'bank-review':()=>openBankReconciliation('','','','post'),
    'bank-transactions':()=>openImportedTransactions(),
    'bank-reconciliation':()=>openBankReconciliation(),
    'bank-reconciliation-complete':()=>openBankReconciliationCompletion(),
    'bank-imports':()=>openCurrentStatementImporter(),
    'bank-transfers':()=>openBankTransfers(),
    'data-import':()=>openDataImport()
  });
