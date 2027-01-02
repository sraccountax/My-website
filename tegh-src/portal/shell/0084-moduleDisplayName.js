  const moduleDisplayName=label=>(experienceMode()==='owner'?guidedModuleDisplayNames[label]:fullModuleDisplayNames[label])||fullModuleDisplayNames[label]||label;
  const menuActionId=(module,name)=>`${slug(module)}:${slug(name)}`;
  const menuActionRegistry=new Map();
  Object.entries(menus).forEach(([module,items])=>items.forEach(([name,action])=>menuActionRegistry.set(menuActionId(module,name),{module,name,action})));
  menuActionRegistry.set(menuActionId('Banking','Banking Workspace'),menuActionRegistry.get(menuActionId('Banking','Match And Post Transactions')));
  menuActionRegistry.set(menuActionId('Banking','Bank Accounts'),menuActionRegistry.get(menuActionId('Banking','Manage Bank Accounts')));
  // R119: earlier register names still open the combined invoice and note registers.
  [['Receivables','Customer Invoice '+'Register','Customer Invoice & Note Register'],['Receivables','Customer Note Register','Customer Invoice & Note Register'],['Payables','Vendor Invoice '+'Register','Vendor Invoice & Note Register'],['Payables','Supplier Note Register','Vendor Invoice & Note Register'],['Reports','Customer Invoice '+'Register','Customer Invoice & Note Register'],['Reports','Vendor Invoice '+'Register','Vendor Invoice & Note Register']].forEach(([module,oldName,newName])=>menuActionRegistry.set(menuActionId(module,oldName),menuActionRegistry.get(menuActionId(module,newName))));
  function invokeMenuAction(module,nameOrId){
    const id=String(nameOrId||'').includes(':')?String(nameOrId):menuActionId(module,nameOrId);
    const direct=menuActionRegistry.get(id);if(direct){const navButton=$$('.srp-subnav button[data-srp-action-id]').find(button=>button.dataset.srpActionId===id);if(navButton){$$('.sidebar [aria-current]').forEach(button=>button.removeAttribute('aria-current'));$$('.srp-subnav button.active').forEach(button=>button.classList.remove('active'));navButton.classList.add('active');navButton.setAttribute('aria-current','page');const parent=navButton.parentElement?.previousElementSibling;if(parent?.classList.contains('srp-nav-parent')){parent.setAttribute('aria-current','location');if(!navCollapsed().has(parent.dataset.srpLabel)){collapseOther(parent);setMenuState(parent,true)}}}return direct.action?.()}
    const legacy=menus[module]?.[Number(nameOrId)];return legacy?.[1]?.();
  }

  const moduleInfo={
    'Receivables':{icon:'AR',title:'Receivables',desc:'Create invoices, collect receipts, and manage customer balances.'},
    'Payables':{icon:'AP',title:'Payables',desc:'Track vendor invoices, payments, ledgers, and ageing.'},
    'Inventory':{icon:'IN',title:'Inventory',desc:'Stocked items, counts, transfers, adjustments and write-downs, orders, and stock valuation reports.'},
    'Payroll':{icon:'PL',title:'Payroll',desc:'Payroll calculations and accounting records: employees, pay runs, review, posting and history.'},
    'Banking':{icon:'▤',title:'Banking Workspace',desc:'Upload statements, match or post transactions, manage transfers, and review banking reports.'},
    'General ledger':{icon:'GL',title:'General ledger',desc:'Record journal entries, then review the Day Book, account ledgers and the period trial balance.'},
    'Advanced accounting':{icon:'AA',title:'Advanced accounting',desc:'Manage budgets, fixed assets, analytics, and collections.'},
    'Reports':{icon:'⌁',title:'Financial reports',desc:'Review, compare, and export current financial results.'},
    'My account':{icon:'⚙',title:'Company & workspace settings',desc:'Manage company setup, accounting setup, users, automation, data controls, and audit history.'}
  };
