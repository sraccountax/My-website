  /* @area purchases: Payables menu items (P1 registry) */
  teghMenuRegistry.add("Payables",[
    ['Create Vendor',()=>openVendors('new')],
    ['Products and Services',()=>openProducts('Payables')],
    ['Purchase Orders',()=>openOrders('purchase')],
    ['Vendor Invoices',()=>openBills('new')],
    ['Supplier Credit Notes',()=>openAccountingNotes('vendor','vendor_credit')],
    ['Supplier Debit Notes',()=>openAccountingNotes('vendor','vendor_debit')],
    ['Vendor Payments',()=>openPayments('vendor')],
    ['TDS and TCS',()=>openIndiaTds()],
    ['Document Intake',()=>openDocumentIntake()],
    ['Invoice Intelligence',()=>openInvoiceIntelligence()],
    ['Vendors',()=>openVendors()],
    ['Vendor Invoice & Note Register',()=>openBills()],
    ['Vendor Ledgers',()=>openLedgers('vendor')],
    ['Payable Ageing',()=>openAgeing('payable')],
    ['Period Trial Balance',()=>openPeriodTrialBalance('payables','Payables')]
  ]);
