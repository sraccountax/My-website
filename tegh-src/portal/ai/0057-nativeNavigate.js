  function nativeNavigate(route){
    if(String(route).replace(/^\//,'').toLowerCase()==='import'){openCurrentStatementImporter();return true}
    if(typeof window.TeghCoreNavigate==='function'){window.TeghCoreNavigate(route);return true}
    const moduleName=corePageModules[route]||Object.keys(coreRoutes).find(label=>coreRoutes[label]===route)||'';
    const parent=$$('.srp-nav-parent').find(button=>button.dataset.srpLabel===moduleName);
    if(!parent)return false;
    parent.dataset.srpNativePass='1';
    try{parent.click()}finally{delete parent.dataset.srpNativePass}
    return true;
  }
