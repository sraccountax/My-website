  /* @area guided: routes (P1 registry) */
  teghRouteRegistry.add({
    'guided-bookkeeping':()=>openGuidedBookkeeping(),
    'guided-review':()=>openGuidedTransactionQueue(),
    'guided-month-end':()=>openGuidedMonthEnd(),
    'guided-statements':()=>openGuidedStatements(),
    'guided-financial-statements':()=>openGuidedFinancialStatements(),
    'bookkeeping-mode-settings':()=>openBookkeepingModeSettings(),
    'tutorial-hub':()=>openTutorialHub()
  });
