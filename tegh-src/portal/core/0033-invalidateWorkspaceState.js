  // Build 4700: one owner for client-side workspace invalidation. Server mutation
  // success is authoritative; cache/refresh failures never relabel a completed write.
  function invalidateWorkspaceState(scope='workspace'){
    if(scope==='company-switch'){clearClientScope();authCache=null;authLoadedAt=0}else invalidateClientReads();
    productsCache=null;
    let refreshError=null;
    try{window.dispatchEvent(new CustomEvent('tegh:workspace-invalidated',{detail:{scope,companyId:companyId(),at:Date.now()}}))}catch(error){refreshError=error}
    try{
      const refresh=window.TeghCoreRefreshWorkspace;
      // Custom Tegh pages are appended beside the legacy React-owned .content
      // under .stage. Asking React to refresh while a custom page is mounted can
      // make React reconcile away that sibling while the legacy content remains
      // hidden, producing the observed white screen after a successful POST.
      if(customPage?.isConnected){coreRefreshPending=true}
      else if(typeof refresh==='function'){const pending=refresh({scope,companyId:companyId()});if(pending&&typeof pending.catch==='function')pending.catch(error=>console.warn('Tegh workspace shell refresh failed after a completed operation',error))}
    }catch(error){refreshError=refreshError||error}
    return refreshError;
  }
  async function refreshAfterCommittedMutation(refreshFn=null,scope='workspace'){
    let refreshError=invalidateWorkspaceState(scope);
    if(typeof refreshFn==='function'){try{await refreshFn()}catch(error){refreshError=refreshError||error}}
    if(refreshError){console.warn('Tegh screen refresh failed after a completed operation',refreshError);toast('Operation completed, but the screen could not refresh.','Reload this page to view the latest records.','warning')}
    return !refreshError;
  }
  const quickCreatedEntities={customer:[],vendor:[],item:[]},quickEntitySelections={invoiceCustomer:'',billVendor:''},invoiceLineProductSelections=[];
