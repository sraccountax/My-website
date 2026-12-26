  /* @area shell: the menus, in the original module order */
  const menus=teghMenuRegistry.build(["Dashboard","Receivables","Payables","Payroll","Banking","General ledger","Inventory","Advanced accounting","Reports","My account"]);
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
