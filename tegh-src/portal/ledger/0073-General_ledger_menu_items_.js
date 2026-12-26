  /* @area ledger: General ledger menu items (P1 registry) */
  teghMenuRegistry.add("General ledger",[
    ['Journal Entry',()=>openManualJournals()],
    ['Day Book',()=>openDayBook()],
    ['General Ledger Account Report',()=>openGlAccountLedger('','General ledger')],
    ['Period Trial Balance',()=>openPeriodTrialBalance('general-ledger','General ledger')]
  ]);
