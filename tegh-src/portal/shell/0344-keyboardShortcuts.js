  const keyboardShortcuts=[
    ['New Customer','Ctrl/Cmd+Shift+C',()=>clickCore('Receivables',['New customer'],'customer')],
    ['New Invoice','Ctrl/Cmd+Shift+I',()=>openCustomerInvoice()],
    ['New Vendor','Ctrl/Cmd+Shift+V',()=>openVendors('new')],
    ['New Vendor Invoice','Ctrl/Cmd+Shift+B',()=>openBills('new')],
    ['Import Bank Statement','Ctrl/Cmd+Shift+S',()=>openCurrentStatementImporter()],
    ['Financial Reports','Ctrl/Cmd+Shift+R',()=>openReportsDashboard()],
    ['Manual Journal','Ctrl/Cmd+Shift+J',()=>openManualJournals()],
    ['Find Anything','Ctrl/Cmd+Shift+K',()=>openWorkspaceSearch()]
  ];
  // The top-of-page Quick Actions control was withdrawn in 2.2.5. The eight
  // keyboard shortcuts it listed are unchanged and still handled by
  // installQuickKeys(); only the crowded header control is gone. Any control
  // left over from a cached earlier build is removed here.
  // The core bundle renders an "IONOS ledger" build pill and an "Integrity
  // centre" shortcut in the header. Both were withdrawn from the header in
  // 2.2.5 to leave the company selector, notifications and the account menu.
  // Accounting audit and integrity are consolidated in Audit History. Technical incident
  // diagnostics remain in the separate Platform Owner-only system area. The header is also hidden by
  // CSS until this runs, so neither control can flash on screen first.
  function pruneTopBar(){
    const host=document.querySelector('.top-actions');
    if(!host)return;
    host.querySelectorAll('.prototype-pill,.sr-density-toggle,.sr-test-mode-button,[data-test-mode].sr-test-mode-button,[data-top-bookkeeping]').forEach(node=>node.remove());
    host.querySelectorAll('button.help').forEach(node=>{
      if(/integrity/i.test((node.textContent||'')))node.remove();
    });
    // Company management belongs in Settings. Keep the top-right account menu
    // focused on the signed-in user and sign-out only.
    document.querySelectorAll('.profile button,.profile [role="menuitem"],.profile-menu button,.profile-menu [role="menuitem"],.account-menu button,.account-menu [role="menuitem"]').forEach(node=>{
      const text=(node.textContent||'').replace(/\s+/g,' ').trim();
      if(/^(add company|business profile|audit history)$/i.test(text))node.remove();
    });
    host.dataset.srpPruned='1';
  }

