  function legacyGlobalSearchItems(){
    if(quickActionCatalogueCache.items.length)return quickActionCatalogueCache.items.map(item=>({label:item.label,group:item.module,description:item.description||item.section||'',action:()=>invokeQuickAction(item.action_id,{source:'global-search'})}));
    const items=[];
    const add=(label,group,action,description='')=>items.push({label,group,action,description});
    if(experienceMode()==='owner'){
      add('Home','Navigation',()=>openGuidedBookkeeping(),'Guided bookkeeping home');
      add('Customers','Money In',()=>openCustomers(),'View customers, contacts and balances');
      add('Invoices','Money In',()=>openInvoices(),'Create and review customer invoices');
      add('Payments Received','Money In',()=>openPayments('customer'),'Record and review customer payments');
      add('Suppliers','Money Out',()=>openVendors(),'View suppliers, terms and balances');
      add('Bills','Money Out',()=>openBills(),'Create and review supplier bills');
      add('Payments','Money Out',()=>openPayments('vendor'),'Record and review supplier payments');
      add('Upload Statement','Banking',()=>openCurrentStatementImporter(),'Upload a bank or credit-card statement');
      add('Match And Post Transactions','Banking',()=>openBankReconciliation(),'Post imported transactions or match them to existing books');
      add('Complete Bank Reconciliation','Banking',()=>openBankReconciliationCompletion(),'Save an auditable statement-to-book reconciliation snapshot');
      add('Reports','Navigation',()=>openReportsDashboard(),'Financial and business reports');
      add('Settings','Navigation',()=>moduleDashboard('My account'),'Company and Tegh settings');
      (menus['My account']||[]).forEach(([name,action])=>{if(menuItemAllowed('My account',name))add(settingsDisplayName(name),'Settings',action,moduleItemDescription(name))});
      return items;
    }
    add('Dashboard','Navigation',()=>openDashboard(),'Overview and financial position');
    ['Banking','Receivables','Payables','Inventory','General ledger','Payroll','Reports','Advanced accounting','My account'].forEach(module=>add(moduleDisplayName(module),'Module',()=>moduleDashboard(module),moduleInfo[module]?.desc||''));
    Object.entries(menus).forEach(([module,rows])=>rows.forEach(([name,action])=>{if(menuItemAllowed(module,name))add(titleCasePhrase(name),moduleDisplayName(module),action,moduleItemDescription(name))}));
    return items;
  }
  async function globalSearchItems(){
    const catalogue=await getRegisteredNavigationCatalogue();
    return catalogue.map(item=>({...item,actionId:item.action_id,label:item.label,group:item.module||item.section||'Tegh',description:item.description||item.section||'',keywords:item.keywords||[],aliases:[...(Array.isArray(item.aliases)?item.aliases:[]),item.module==='Settings'?settingsDisplayName(item.label):''].filter(Boolean),action:()=>invokeRegisteredNavigation(item.action_id)}));
  }
  function installGlobalSearch(){
    getQuickActionCatalogue().catch(()=>{});
    const host=document.querySelector('.top-actions'),bell=host?.querySelector('.bell');if(!host||!bell)return;
    let wrap=host.querySelector('[data-global-search]');
    if(!wrap){wrap=document.createElement('div');wrap.className='srp-global-search';wrap.dataset.globalSearch='1';wrap.innerHTML='<button type="button" data-shell-search aria-label="Search Tegh" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">'+workspaceUtilityIcon('search')+'</button><input type="search" aria-label="Search Tegh" placeholder="Search Tegh…" autocomplete="off"><kbd>Ctrl K</kbd><section class="srp-global-search-results" hidden></section>';bell.before(wrap)}
    installPersistentUtilityActions();const searchButton=$('[data-shell-search]',wrap);if(searchButton&&!searchButton.querySelector('svg'))searchButton.innerHTML=workspaceUtilityIcon('search');if(searchButton)searchButton.onclick=event=>{event.stopPropagation();openWorkspaceSearch(event.currentTarget)};const input=$('input',wrap),results=$('.srp-global-search-results',wrap);const controller=wireRegisteredActionSearch(input,results,{limit:12});installCanonicalSearchShortcut();if(wrap.dataset.teghSearchShell==='5700')return;wrap.dataset.teghSearchShell='5700';
    wrap.addEventListener('click',e=>{if(e.target===wrap||e.target.closest?.(':scope > span'))input.focus()});
    document.addEventListener('click',e=>{if(!wrap.contains(e.target))controller?.close?.()});
  }
