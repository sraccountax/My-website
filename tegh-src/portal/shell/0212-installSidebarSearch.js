  function installSidebarSearch(){
    const sidebar=$('.sidebar'),nav=sidebar?.querySelector('nav'),head=sidebar?.querySelector('.side-head');if(!sidebar||!nav||!head)return null;
    sidebar.querySelectorAll('.sr-nav-filter:not([data-tegh-search-owner="portal"])').forEach(node=>node.remove());
    let wrap=$('[data-srp-sidebar-search-shell]',sidebar);if(!wrap){wrap=document.createElement('div');wrap.className='srp-sidebar-search';wrap.dataset.srpSidebarSearchShell='1';wrap.dataset.teghSearchOwner='portal';wrap.innerHTML='<label><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg><span class="sr-only">Search Tegh</span><input type="search" data-srp-sidebar-search placeholder="Find a module or setting" autocomplete="off"><kbd>Ctrl K</kbd></label><section class="srp-sidebar-search-results" data-srp-sidebar-search-results hidden></section>';const company=$('.company',sidebar);(company||head).insertAdjacentElement('afterend',wrap)}
    const input=$('[data-srp-sidebar-search]',wrap),results=$('[data-srp-sidebar-search-results]',wrap);input.dataset.srpFindInteractive='5700';wireRegisteredActionSearch(input,results,{limit:14});return input;
  }

  // R162: the sidebar rows belong to the core app. When it re-renders a row (for example a Banking badge going from
  // 8 to 2 after posting) it replaces the row's onclick with its own empty handler, and the row stopped responding until
  // the page was reloaded. The handler is kept here and the document-level delegation below runs it when that happens.
  const navRowHandlers=new WeakMap();
  function setNavRowHandler(row,handler){navRowHandlers.set(row,handler);row.onclick=handler}
  function installNavigation(){
    const nav=$('.sidebar nav');if(!nav)return;
    window.TeghSitesShell?.removeLegacyExpenses?.(document);
    const mode=experienceMode()==='owner'?'guided':'full';
    document.documentElement.dataset.teghNavigationMode=mode;
    installSidebarBrandHome();
    const order=(mode==='guided'?guidedNavigationOrder:fullNavigationOrder); // IN-5: India payroll items are filtered per item (menuItemAllowed)
    // Settings has one owner: the existing sidebar footer utility. Remove any
    // previously generated top-level Settings row rather than hiding a duplicate.
    [...nav.querySelectorAll(':scope > button')].forEach(button=>{const label=navigationLabelFromButton(button)||button.dataset.srpLabel;if(label==='My account'){const sub=button.nextElementSibling;if(sub?.classList.contains('srp-subnav'))sub.remove();button.remove()}});
    installAgentCenterUtility();installSettingsUtility();installSideUtilityControls();installSidebarSearch();
    const accessSnapshot=companyAccess(authCache)||{};
    const navSignature=JSON.stringify([mode,countryValue('edition','CA'),companyId()||'',String(accessSnapshot.role||''),...(Array.isArray(accessSnapshot.permissions)?[...accessSnapshot.permissions].sort():[])]);
    const renderedParents=[...nav.querySelectorAll(':scope > button.srp-nav-parent[data-srp-nav="1"]')];
    const renderedLabels=new Set(renderedParents.map(button=>button.dataset.srpLabel).filter(Boolean));
    // R221 L-24: rows a role may not see are removed after rendering (R220 R-01); they do not make the navigation stale.
    // Before, a stock keeper's or viewer's sidebar was rebuilt on every screen update and an open submenu closed again.
    const navRowPruned=label=>(label==='Payroll'&&!permissionAllowed('payroll.view',accessSnapshot))||(label==='Advanced accounting'&&accessSnapshot.role==='viewer')||(!!accessSnapshot.role&&!!MODULE_VIEW_PERMISSION[label]&&!permissionAllowed(MODULE_VIEW_PERMISSION[label],accessSnapshot));
    const navigationAlreadyCurrent=nav.dataset.srpRenderSignature===navSignature&&order.every(label=>renderedLabels.has(label)||navRowPruned(label));
    if(navigationAlreadyCurrent){installAgentCenterUtility();installSettingsUtility();installSideUtilityControls();installSidebarSearch();installSidebarNavigator(nav);decorateKeyboardShortcuts(nav);fixLabelsAndVisibility(nav);return}
    nav.dataset.srpRenderSignature=navSignature;
    const aliases={'Inventory':['inventory','stock'],'Advanced accounting':['advanced accounting','advanced'],'My account':['settings','my account'],'Dashboard':['overview','dashboard','home','book pulse']};
    const existing=[...nav.querySelectorAll(':scope > button')];
    const byLabel=new Map();
    existing.forEach(button=>{const label=navigationLabelFromButton(button)||button.dataset.srpLabel;if(label&&!byLabel.has(label))byLabel.set(label,button)});
    const ensureParent=label=>{
      let parent=byLabel.get(label);
      if(!parent){parent=document.createElement('button');parent.type='button';parent.append(Object.assign(document.createElement('span'),{className:'nav-code'}));nav.append(parent);byLabel.set(label,parent)}
      navLabel(parent,label);parent.dataset.srpNav='1';parent.classList.add('srp-nav-parent');parent.hidden=false;const accesskey=topNavigationAccessKeys.get(label);if(accesskey)parent.setAttribute('accesskey',accesskey);return parent;
    };
    // Remove stale submenus first; this is the single navigation renderer. Open submenus stay open after a rebuild (L-24).
    const reopen=new Set(renderedParents.filter(button=>button.getAttribute('aria-expanded')==='true').map(button=>button.dataset.srpLabel));
    nav.querySelectorAll(':scope > .srp-subnav').forEach(node=>node.remove());
    existing.forEach(button=>{const label=navigationLabelFromButton(button)||button.dataset.srpLabel;button.hidden=!!label&&!order.includes(label)});

    const addSubmenu=(parent,label,items)=>{
      if(!items?.length){parent.removeAttribute('aria-controls');parent.removeAttribute('aria-expanded');parent.classList.remove('srp-nav-open');return}
      const sub=document.createElement('div');sub.className='srp-subnav';sub.id=`srp-subnav-${slug(label)}-${mode}`;sub.setAttribute('aria-hidden','true');parent.setAttribute('aria-controls',sub.id);parent.setAttribute('aria-expanded','false');
      items.forEach(item=>{
        if(item.heading){const h=document.createElement('small');h.className='srp-subnav-heading';h.textContent=item.heading;sub.append(h);return}
        const button=document.createElement('button');button.type='button';button.textContent=item.label;button.dataset.srpMenu=label;button.dataset.srpActionId=item.actionId||'';button.dataset.srpNavItem='1';if(item.group)button.dataset.srpGroup=item.group;button.title=item.description||moduleItemDescription(item.sourceName||item.label);button.setAttribute('aria-label',`${item.label} — ${button.title}`);button.onclick=e=>{e.preventDefault();e.stopPropagation();$$('.srp-subnav button.active').forEach(x=>x.classList.remove('active'));button.classList.add('active');navMenuPick={menu:label,at:Date.now()};item.action();closeMobileSidebar()};sub.append(button)
      });
      parent.insertAdjacentElement('afterend',sub);if(reopen.has(label))setMenuState(parent,true);
      setNavRowHandler(parent,e=>{
        e.preventDefault();e.stopImmediatePropagation();
        if(mobileNavigation()){collapseOther(null);moduleDashboard(label);closeMobileSidebar();return}
        const expanded=parent.getAttribute('aria-expanded')==='true',chevronClick=!!e.target.closest?.('.srp-chevron');
        // R153: the arrow opens or closes only this menu (others stay as they are) and the choice is remembered.
        if(chevronClick){setMenuState(parent,!expanded);rememberNavCollapsed(label,expanded);return}
        rememberNavCollapsed(label,false);collapseOther(parent);
        if(mode==='full'||label==='Banking'){setMenuState(parent,true);moduleDashboard(label);closeMobileSidebar();return}
        // Guided parent rows are category/navigation groups: a row click opens or closes the choices.
        setMenuState(parent,!expanded);
      });
    };

    if(mode==='guided'){
      const guidedItems={
        'Receivables':[
          {label:'Customers',sourceName:'Customers',description:'View customers, contact details and balances.',action:()=>openCustomers()},
          {label:'Invoices',sourceName:'Customer Invoice & Note Register',description:'Create and review customer invoices.',action:()=>openInvoices()},
          {label:'Payments Received',sourceName:'Customer Payments',description:'Record and review money received from customers.',action:()=>openPayments('customer')}
        ],
        'Payables':[
          {label:'Suppliers',sourceName:'Vendors',description:'View suppliers, contact details, terms and balances.',action:()=>openVendors()},
          {label:'Bills',sourceName:'Vendor Invoice & Note Register',description:'Create and review supplier bills.',action:()=>openBills()},
          {label:'Read Supplier Bills',sourceName:'Invoice Intelligence',description:'Upload supplier invoice PDFs; Tegh reads and checks them and prepares draft bills for you to review.',action:()=>openInvoiceIntelligence()},
          {label:'Payments',sourceName:'Vendor Payments',description:'Record and review payments to suppliers.',action:()=>openPayments('vendor')}
        ],
        'Banking':[
          {label:'Upload Statement',description:'Upload a bank or credit-card statement.',action:()=>openGuidedStatementUploadModal()},
          {label:'Match and Post',description:'Match bank transactions to book entries or post them to the General Ledger.',action:()=>openBankReconciliation()},
          {label:'Bank Accounts',description:'View existing bank and credit-card accounts or create a new account.',action:()=>openFinancialAccounts()},
          {label:'Bank General Ledger',description:'Review all posted movements affecting a selected bank ledger.',action:()=>openBankGeneralLedgerReport({returnModule:'Banking'})}
        ]
      };
      const makeDirect=(parent,action)=>{parent.removeAttribute('aria-controls');parent.removeAttribute('aria-expanded');parent.classList.add('srp-nav-direct');parent.querySelector('.srp-chevron')?.remove();setNavRowHandler(parent,e=>{e.preventDefault();e.stopImmediatePropagation();collapseOther(null);action();closeMobileSidebar()})};
      order.forEach(label=>{
        const parent=ensureParent(label);nav.append(parent);
        if(label==='Dashboard'){makeDirect(parent,()=>openGuidedBookkeeping());return}
        if(label==='Reports'){makeDirect(parent,()=>openReportsDashboard());return}
        if(label==='Inventory'){const access=companyAccess(authCache);if(!inventoryModuleAllowed(access)){parent.hidden=true;return}
          // R218: Guided Inventory uses the same items as Full mode, in plain words, filtered by role.
          const plain={'Stocked Items':['Stock Items','See what you stock, how many you have and where.'],'Stock Counts':['Count Stock','Record a stock count; differences are posted at cost.'],'Stock Transfers':['Move Stock','Move stock between locations.'],'Stock Adjustments':['Adjust Stock','Record damaged, lost or found stock.'],'Inventory Write-downs':['Write Down Stock','Reduce stock to what it can be sold for.'],'Purchase Orders':['Purchase Orders','Order from suppliers and receive the goods.'],'Sales Orders':['Sales Orders','Take customer orders and deliver the goods.'],'Inventory Settings':['Inventory Settings','Turn inventory on and choose how stock is costed.'],'Inventory Valuation':['Stock Value','What your stock is worth on a date.'],'Stock Movement History':['Stock Movements','Every receipt, sale, return and adjustment in a period.'],'Cost of Goods Sold and Gross Margin':['Cost of Sales and Margin','What the goods you sold cost and the margin you made.'],'Stock Movements Log':['Stock Ledger','The stock movement log with costs.'],'Product Activity':['Product Activity','Sales and purchases of each product.']};
          const actions=Object.fromEntries((menus.Inventory||[]).map(([n,f])=>[n,f]));const items=[];
          Object.entries(moduleSections.Inventory||{}).forEach(([section,names])=>{const ok=names.filter(n=>menuItemAllowed('Inventory',n,access)&&actions[n]);if(!ok.length)return;items.push({heading:section});ok.forEach(n=>items.push({label:plain[n]?.[0]||n,sourceName:n,description:plain[n]?.[1]||'',action:actions[n]}))});
          parent.classList.remove('srp-nav-direct');addSubmenu(parent,label,items);return}
        parent.classList.remove('srp-nav-direct');addSubmenu(parent,label,guidedItems[label]||[]);
      });
    }else{
      const makeDirect=(parent,action)=>{parent.removeAttribute('aria-controls');parent.removeAttribute('aria-expanded');parent.classList.add('srp-nav-direct');parent.querySelector('.srp-chevron')?.remove();setNavRowHandler(parent,e=>{e.preventDefault();e.stopImmediatePropagation();collapseOther(null);action();closeMobileSidebar()})};
      order.forEach(label=>{
        const parent=ensureParent(label);nav.append(parent);
        if(label==='Dashboard'){makeDirect(parent,()=>openDashboard());return}
        if(label==='Reports'){makeDirect(parent,()=>openReportsDashboard());return}
        parent.classList.remove('srp-nav-direct');
        const access=companyAccess(authCache);
        if(label==='Payroll'&&!permissionAllowed('payroll.view',access)){parent.hidden=true;return}
        if(label==='Advanced accounting'&&access?.role==='viewer'){parent.hidden=true;return}
        if(label==='Inventory'&&!inventoryModuleAllowed(access)){parent.hidden=true;return}
        const items=[];const sections=moduleSections[label]||{};
        Object.entries(sections).forEach(([section,names])=>{const allowed=names.filter(name=>menuItemAllowed(label,name,access));if(!allowed.length)return;items.push({heading:section});allowed.forEach(name=>items.push({label:label==='My account'?settingsDisplayName(name):menuItemDisplayName(name,label),sourceName:name,group:section,actionId:menuActionId(label,name),action:()=>{window.TeghWorkflowGroups?.setPreferredGroup?.(label,section);invokeMenuAction(label,menuActionId(label,name))}}))});
        if(!Object.keys(sections).length)(menus[label]||[]).filter(([name])=>menuItemAllowed(label,name,access)).forEach(([name])=>items.push({label:label==='My account'?settingsDisplayName(name):menuItemDisplayName(name,label),sourceName:name,actionId:menuActionId(label,name),action:()=>invokeMenuAction(label,menuActionId(label,name))}));
        addSubmenu(parent,label,items);
      });
    }
    // Any native top-level item not in the current presentation stays hidden.
    [...nav.querySelectorAll(':scope > button')].forEach(button=>{const label=button.dataset.srpLabel||navigationLabelFromButton(button);if(label&&!order.includes(label))button.hidden=true});
    const companyButton=$('.sidebar .company');if(companyButton)companyButton.hidden=true;
    installSidebarNavigator(nav);installFindInteractive();decorateKeyboardShortcuts(nav);fixLabelsAndVisibility();window.TeghSitesShell?.normalize?.();
    if(!dashboardOpened&&byLabel.get('Dashboard')?.classList.contains('active'))setTimeout(()=>{if(!customPage)(experienceMode()==='owner'?openGuidedBookkeeping():openDashboard())},180);
  }
  function installNavigationDelegation(){
    if(document.documentElement.dataset.srpNavDelegation)return;
    document.documentElement.dataset.srpNavDelegation='1';
    document.addEventListener('click',event=>{
      const rawButton=event.target.closest?.('.sidebar nav button,.sidebar .side-foot button');
      if(rawButton&&!rawButton.matches('.srp-nav-parent,[data-srp-label],[data-srp-menu],[data-srp-standalone]')){
        const rawLabel=navigationLabelFromButton(rawButton);
        if(rawLabel){
          installNavigation();
          const enhanced=$$('.srp-nav-parent,[data-srp-label="Dashboard"]').find(button=>button.dataset.srpLabel===rawLabel);
          if(enhanced){
            event.preventDefault();event.stopImmediatePropagation();
            enhanced.click();return;
          }
        }
      }
      const coreBack=event.target.closest?.('[data-srp-core-target],.stage > .content button.back,.stage > .content a.back,.stage main.content button.back,.stage main.content a.back');
      if(coreBack&&!coreBack.closest('.srp-page')){
        const target=coreBack.dataset.srpCoreTarget||moduleFromCorePage()||coreModule;
        if(target){
          event.preventDefault();event.stopImmediatePropagation();moduleDashboard(target);return;
        }
      }
      const profileAction=event.target.closest?.('.profile > div button');
      if(profileAction){
        const label=(profileAction.textContent||'').trim().toLowerCase();
        const action=label.includes('add company')?openCreateCompany:label.includes('business profile')?openCompanyDetails:label.includes('audit history')?openAuditHistory:null;
        if(action){event.preventDefault();event.stopImmediatePropagation();action();return}
      }
      const integrityAction=event.target.closest?.('.top-actions .help');
      if(integrityAction&&/integrity/i.test(integrityAction.textContent||'')){event.preventDefault();event.stopImmediatePropagation();openAuditHistory();return}
      const submenu=event.target.closest?.('.srp-subnav button[data-srp-menu]');
      if(submenu){
        // Generated submenu items own their action through the renderer above.
        // Do not intercept them again at capture phase (Guided items intentionally
        // use presentation-specific actions while Full Accounting may use IDs).
        if(submenu.dataset.srpNavItem==='1')return;
        event.preventDefault();event.stopImmediatePropagation();
        $$('.srp-subnav button.active').forEach(x=>x.classList.remove('active'));submenu.classList.add('active');
        invokeMenuAction(submenu.dataset.srpMenu,submenu.dataset.srpActionId||submenu.dataset.srpIndex);closeMobileSidebar();return;
      }
      const parent=event.target.closest?.('.srp-nav-parent,[data-srp-label="Dashboard"]');
      if(parent){
        if(parent.dataset.srpNativePass==='1'||parent.dataset.srpBypass==='1')return;
        // installNavigation() is the single owner of enhanced navigation rows.
        // Let the row's own handler run instead of overriding it at capture phase.
        if(parent.dataset.srpNav==='1'){const own=navRowHandlers.get(parent);if(own&&parent.onclick!==own){parent.onclick=own;own(event)}return}
        event.preventDefault();event.stopImmediatePropagation();
        const label=parent.dataset.srpLabel||'Dashboard';
        if(label==='Dashboard'){collapseOther(null);openDashboard();closeMobileSidebar();return}
        if(label==='My account'){collapseOther(parent);moduleDashboard('My account');closeMobileSidebar();return}
        if(mobileNavigation()){collapseOther(null);moduleDashboard(label);closeMobileSidebar();return}
        const expanded=parent.getAttribute('aria-expanded')==='true',chevronClick=!!event.target.closest?.('.srp-chevron');
        if(chevronClick){setMenuState(parent,!expanded);rememberNavCollapsed(label,expanded);return}
        rememberNavCollapsed(label,false);collapseOther(parent);
        setMenuState(parent,true);moduleDashboard(label);closeMobileSidebar();return;
      }
      const standaloneButton=event.target.closest?.('[data-srp-standalone]');
      if(standaloneButton){
        event.preventDefault();event.stopImmediatePropagation();collapseOther(null);
        standalone.find(([name])=>name===standaloneButton.dataset.srpAction)?.[1]?.();closeMobileSidebar();
      }
    },true);
  }
