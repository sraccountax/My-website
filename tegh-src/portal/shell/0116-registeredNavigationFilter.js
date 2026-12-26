  function registeredNavigationFilter(action){
    const modes=Array.isArray(action.supported_modes)?action.supported_modes:Array.isArray(action.mode)?action.mode:[];
    if(!action?.action_id||!action.supports_navigation||action.financial_commit||action.destructive)return false;
    if(modes.length&&!modes.includes(quickActionMode()))return false;
    if(action.owner_only&&authCache?.user?.platformRole!=='platform_owner')return false;
    return permissionAllowed(String(action.permission||action.required_permission||''));
  }
