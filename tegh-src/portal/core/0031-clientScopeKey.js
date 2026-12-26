  function clientScopeKey(){
    const ids=[...selectedCompanyIds()].sort(),companies=(authCache?.companies||[]).filter(row=>ids.includes(String(row.id))).map(row=>[String(row.id),String(row.role||''),[...(row.permissions||[])].sort(),Number(clientEntitlementEpochs.get(String(row.id))||0)]).sort(([a],[b])=>a.localeCompare(b));
    return JSON.stringify([String(authCache?.user?.id||''),String(authCache?.user?.platformRole||''),ids,companies,clientBookkeepingModeKey()]);
  }
  function staleClientRead(){return Object.assign(Error('The workspace changed while this request was loading. Refresh the current screen.'),{code:'stale_workspace_response',status:409})}
  function canLeaveClientScope(label){
    const dirty=!!window.TeghWorkflowNavigation?.hasUnsaved?.()||$$('form[data-srp-dirty="1"],form[data-tegh-workflow-dirty="1"]').length>0;
    if(!dirty)return true;
    if(!window.confirm(`You have unsaved changes. Continue to ${label} without saving?`))return false;
    $$('form[data-srp-dirty="1"],form[data-tegh-workflow-dirty="1"]').forEach(form=>{form.dataset.srpDirty='0';form.dataset.teghWorkflowDirty='0'});return true;
  }
  function invalidateClientReads(){
    clientDataGeneration++;apiResponseCache.clear();apiRequestsInFlight.clear();
    for(const controller of clientReadControllers)controller.abort();clientReadControllers.clear();
    productsCache=null;clearPageRouteCache();
  }
  function clearClientScope({hide=true}={}){
    clientScopeGeneration++;authRequestGeneration++;invalidateClientReads();
    recentImportBatch=null;reportColumnPreferences={};
    for(const key of Object.keys(quickCreatedEntities))quickCreatedEntities[key]=[];
    for(const key of Object.keys(quickEntitySelections))quickEntitySelections[key]='';invoiceLineProductSelections.length=0;
    if(hide){
      customPage?.remove();customPage=null;
      const content=$('.stage > .content,.stage main.content');if(content){content.hidden=true;content.setAttribute('aria-busy','true')}
      $$('.srp-modal-scrim,.tegh-assist-scrim').forEach(node=>node.remove());
      document.body.classList.remove('srp-modal-open');
      const stage=$('.stage');if(stage&&!$('[data-scope-notice]',stage)){const notice=document.createElement('div');notice.className='srp-card';notice.dataset.scopeNotice='1';notice.setAttribute('role','status');notice.innerHTML='<p>The workspace changed. Reload to load the current company and access.</p><button type="button" class="srp-btn">Reload workspace</button>';$('button',notice).onclick=()=>location.assign('/app.html');stage.append(notice)}
    }
    knownClientScope=clientScopeKey();
    knownClientUser=String(authCache?.user?.id||'');
    try{window.dispatchEvent(new CustomEvent('tegh:client-scope-cleared'))}catch{}
  }
  function observeClientScope(){
    const key=clientScopeKey(),user=String(authCache?.user?.id||''),firstIdentity=!knownClientUser&&!!user;
    // Initial authentication may adopt the already-mounted neutral loader. No prior user's DOM exists.
    if(knownClientScope&&knownClientScope!==key&&!firstIdentity)clearClientScope();
    knownClientScope=key;knownClientUser=user;return key;
  }
