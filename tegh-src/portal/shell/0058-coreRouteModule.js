  function coreRouteModule(route){
    const key=String(route||'').trim().toLowerCase();
    return corePageModules[key]||Object.keys(coreRoutes).find(label=>coreRoutes[label]===key)||'';
  }
  async function navigateCoreRoute(route,moduleLabel=''){
    if(String(route).replace(/^\//,'')==='import')return openCurrentStatementImporter();
    const destination=String(route||'').trim().toLowerCase(),moduleName=moduleLabel||coreRouteModule(destination)||activeModule||'';
    if(!destination||!moduleName){reportUiIssue(destination,'Tegh could not identify the selected core destination.');toast('Page unavailable','The selected destination is not available in this workspace.','error');return false}
    if(typeof window.TeghCoreNavigate!=='function')return clickCore(moduleName,destination==='import'?['Import statement']:'',destination);
    const token=++coreRouteToken;activeModule=moduleName;coreModule=moduleName;setCoreRouting(true,token);
    if($('.sra-overlay'))window.TeghAdvanced?.close?.(false);
    if(!nativeNavigate(destination)){
      setCoreRouting(false,token);reportUiIssue(destination,'The application router did not accept the selected core route.');toast('Page unavailable','The selected screen could not be opened. The current screen was kept open.','error');return false;
    }
    const content=await waitForCoreRoute(destination,8000);
    if(token!==coreRouteToken)return false;
    if(!content){
      setCoreRouting(false,token);reportUiIssue(destination,'The core router did not render the requested route.');toast('Page did not open',`Could not open ${titleCasePhrase(destination)}. The current screen was kept open.`,'error');return false;
    }
    closeCustom();const current=coreContent();if(current){current.hidden=false;current.classList.remove('srp-core-routing');current.setAttribute('aria-busy','false')}
    setCoreRouting(false,token);coreModule=moduleFromCorePage()||moduleName;syncHistoryRoute(`core-${destination}`);setActiveNavigation(coreModule);closeMobileSidebar();installCoreBack();setTimeout(installCoreBack,120);return true;
  }
  const PAGE_ROUTE_CACHE_LIMIT=5,pageRouteCache=new Map();
  let activePageViewTransition=null;
  function cancelPageViewTransition(){
    // A new interaction must not wait for an old page's captured animation.
    const transition=activePageViewTransition;activePageViewTransition=null;
    if(transition)transition.skipTransition();
  }
  function pageCacheEligible(page){return !!page&&page.dataset.teghRouteCache!=='off'&&page.getAttribute('aria-busy')!=='true'&&page.dataset.teghScope===clientScopeKey()&&Number(page.dataset.teghDataGeneration)===clientDataGeneration&&!/^(?:report-|financial-|cash-|invoices$|bills$)/.test(page.dataset.srpPage||'')&&!page.querySelector('[data-tegh-authoritative-report],form,[contenteditable="true"],input:not([type="search"]),textarea,select')}
  function scopedPageCacheKey(route){return JSON.stringify([TEGH_DEPLOYMENT_REVISION,clientScopeKey(),clientDataGeneration,String(route)])}
