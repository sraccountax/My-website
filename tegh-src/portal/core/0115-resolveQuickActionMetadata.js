  function resolveQuickActionMetadata(action){
    const mode=quickActionMode(),modeLabels=action.mode_labels||{},modeShortLabels=action.mode_short_labels||{},modeRoutes=action.mode_routes||{};
    return {...action,label:String(modeLabels[mode]||action.label||action.name||''),short_label:String(modeShortLabels[mode]||action.short_label||modeLabels[mode]||action.label||action.name||''),route:String(modeRoutes[mode]||action.route||''),mode,keywords:Array.isArray(action.keywords)?action.keywords:[],sort_order:Number(action.sort_order||9999)};
  }
  function quickActionRegistryFilter(action){
    const modes=Array.isArray(action.supported_modes)?action.supported_modes:Array.isArray(action.mode)?action.mode:[];
    if(['nav.import_opening_customer_invoices','nav.import_opening_vendor_bills'].includes(String(action.action_id||'')))return false;
    if(action.quick_action_eligible!==true||!action.supports_navigation||action.financial_commit||action.destructive)return false;
    if(modes.length&&!modes.includes(quickActionMode()))return false;
    if(action.owner_only&&authCache?.user?.platformRole!=='platform_owner')return false;
    return permissionAllowed(String(action.permission||action.required_permission||''));
  }
