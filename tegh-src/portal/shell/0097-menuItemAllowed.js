  function menuItemAllowed(module,name,access=companyAccess(authCache)){
    if(indiaEdition()&&(INDIA_HIDDEN_ITEMS.has(name)||(module==='Payroll'&&!INDIA_PAYROLL_ITEMS.has(name))))return false;
    if((name==='GIFI Report'||name==='GIFI Mapping'||name==='CRA Remittance'||name==='GST/HST/PST Summary')&&!canadaCompany())return false; // R220 W-07; R222: the GST/HST/PST Summary is Canadian
    if(module==='Payroll'&&!INDIA_PAYROLL_ITEMS.has(name))return false; // R220: one payroll for every country (set-up, pay structures, pay runs, register)
    if((name==='Tax Set-up'||name==='India Masters'||name==='India Home'||name==='India Help'||name==='TDS and TCS')&&!indiaEdition())return false; // IN-2, IN-6
    if((name==='GST Summary'||name==='GST Returns')&&!indiaEdition())return false; // IN-3, IN-4
    if(module==='Payroll'&&!permissionAllowed('payroll.view',access))return false;
    if(module==='Advanced accounting'&&access?.role==='viewer')return false;
    if(access?.role&&MODULE_VIEW_PERMISSION[module]&&!permissionAllowed(MODULE_VIEW_PERMISSION[module],access))return false; // R220 R-01: a role that cannot view a module does not see its menu (a stock keeper sees Inventory only)
    if(module==='Inventory'&&!inventoryModuleAllowed(access))return false; // R218
    if(name==='Report Builder')return reportBuilderAllowed()&&experienceMode()!=='owner';
    if(name==='Registration & Invitations'||name==='Site & Release Settings'||name==='Client Dashboard Demo')return authCache?.user?.platformRole==='platform_owner';
    if(name==='Platform Administration'||name==='QA Centre'||name==='Feature Control'||name==='System Incident Audit'||name==='Payroll Rates'||name==='Tegh AI Improvement Lab')return authCache?.user?.platformRole==='platform_owner';
    if((name==='Sales Orders'||name==='Purchase Orders')&&permissionAllowed('inventory.keep',access))return true;
    return permissionAllowed(menuPermissionRules[name],access);
  }
  const moduleOptionMarkup=(label,name)=>`<button data-module-action-id="${esc(menuActionId(label,name))}"><span>${esc(name==='CRA Remittance'?'Remittance Records':titleCasePhrase(name))}</span><small>${esc(moduleItemDescription(name))}</small><b>→</b></button>`;
