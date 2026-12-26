  /* @area sales: Receivables menu items (P1 registry) */
  teghMenuRegistry.add("Receivables",[
    ['Create Customer',()=>openCustomers('new')],
    ['Products and Services',()=>openProducts()],
    ['Sales Orders',()=>openOrders('sales')],
    ['Customer Invoices',()=>openCustomerInvoice()],
    ['Customer Credit Notes',()=>openAccountingNotes('customer','customer_credit')],
    ['Customer Debit Notes',()=>openAccountingNotes('customer','customer_debit')],
    ['Customer Payments',()=>openPayments('customer')],
    ['Collection Drafts',()=>openCollectionDrafts()],
    ['Customers',()=>openCustomers()],
    ['Customer Invoice & Note Register',()=>openInvoices()],
    ['Customer Ledgers',()=>openLedgers('customer')],
    ['Receivable Ageing',()=>openAgeing('receivable')],
    ['Period Trial Balance',()=>openPeriodTrialBalance('receivables','Receivables')]
  ]);
