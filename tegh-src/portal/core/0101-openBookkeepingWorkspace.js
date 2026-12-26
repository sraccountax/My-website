  function openBookkeepingWorkspace(){
    cancelCoreRouting();collapseOther(null);activeModule='';coreModule='';
    showPage('bookkeeping-workspace','Bookkeeping Workflow','A dedicated workspace for company setup, daily bookkeeping, banking, reconciliation, payroll and reporting.',async body=>{
      let w={};try{w=await workspace()}catch{}
      const steps=bookkeepingWorkflowSteps(w);
      body.innerHTML=bookkeepingWorkflowMarkup(steps);
      $$('[data-bookkeeping-action]',body).forEach(button=>button.onclick=()=>runBookkeepingWorkflowAction(button.dataset.bookkeepingAction));
      $$('[data-bookkeeping-mark-done]',body).forEach(button=>button.onclick=()=>{setWorkflowManuallyDone(button.dataset.bookkeepingMarkDone,true);toast('Workflow step completed','This step was marked complete manually. Tegh will still use actual bookkeeping activity when it is available.','success');openBookkeepingWorkspace()});
      $$('[data-bookkeeping-mark-undone]',body).forEach(button=>button.onclick=()=>{setWorkflowManuallyDone(button.dataset.bookkeepingMarkUndone,false);openBookkeepingWorkspace()});
      $('[data-open-bookkeeping-guide]',body).onclick=()=>openTutorial(0,false);
    },{module:'Dashboard',back:openDashboard,route:'bookkeeping-workspace'});
  }
  // Quick Actions v2. The authenticated Action Registry is the only catalogue
  // owner. This client stores stable action IDs, resolves current metadata at
  // render time, and revalidates availability before every navigation.
  const quickActionLimit=10;
  const quickActionLegacyIds={
    'customer-invoice':'nav.customer_invoice_create','customer-payment':'nav.customer_payments',
    'vendor-invoice':'nav.vendor_invoice_create','vendor-payment':'nav.vendor_payments',
    expense:'nav.expense_vouchers','bank-import':'nav.bank_import','bank-review':'nav.bank_review',
    reconcile:'nav.reconciliation',payroll:'nav.payroll',journal:'nav.journal_create',
    'day-book':'nav.day_book',reports:'nav.reports',customers:'nav.customers',vendors:'nav.vendors',
    products:'nav.products_services',opening:'nav.opening_balances'
  };
