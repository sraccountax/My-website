  // R122: short sidebar labels that fit on one line. Internal menu keys (routing, permissions, search) are unchanged.
  const menuItemDisplayNames={'Match And Post Transactions':'Match and Post','Reconcile Bank Account':'Reconcile Account','Manage Bank Accounts':'Bank Accounts','Bank Transaction Report':'Transactions Report','Bank General Ledger Report':'Bank General Ledger','Bank Reconciliation Report':'Bank Reconciliation','Customer Invoice & Note Register':'Invoice Register','Vendor Invoice & Note Register':'Invoice Register','General Ledger Account Report':'General Ledger','Products and Services':'Products','Customer Payments':'Payments','Vendor Payments':'Payments','Period Trial Balance':'Trial Balance','Payroll & Tax Center':'Payroll Center','Payroll Verification':'Verification','CRA Remittance':'Remittance Records','Recurring Transactions':'Recurring'};
  // R167: the module's own trial balance is named after it, so the three sidebar entries are not read as duplicates.
  const menuItemDisplayName=(name,module='')=>name==='Period Trial Balance'&&module==='Receivables'?'AR Trial Balance':name==='Period Trial Balance'&&module==='Payables'?'AP Trial Balance':menuItemDisplayNames[name]||titleCasePhrase(name);
  // R126: top navigation uses the same short names as the sidebar.
  const menuItemDisplayLookup=Object.fromEntries(Object.entries(menuItemDisplayNames).map(([key,value])=>[key.toLowerCase(),value]));
  const topMenuLabel=name=>menuItemDisplayLookup[String(name||'').toLowerCase()]||name;
  // "My account" is the internal key used throughout routing/lookups below;
  // it now functions as the consolidated Settings hub (Chart of Accounts,
  // Tutorial, FAQ and Support moved in from the old standalone sidebar
  // buttons - see `standalone` further down). Redirecting just the two
  // visible-text render sites through this map avoids a much riskier rename
  // of all ~20 internal references to the 'My account' string.
  const fullModuleDisplayNames={'Dashboard':'Dashboard','Banking':'Banking','Receivables':'Receivables','Payables':'Payables','Inventory':'Inventory','General ledger':'General Ledger','Payroll':'Payroll','Reports':'Reports','Advanced accounting':'Advanced Accounting','My account':'Settings'};
