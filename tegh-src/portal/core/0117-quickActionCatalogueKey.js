  function quickActionCatalogueKey(){return JSON.stringify([clientScopeKey(),quickActionMode()])}
  function peekQuickActionCatalogue(){const key=quickActionCatalogueKey();return quickActionCatalogueCache.key===key?quickActionCatalogueCache.items.slice():[]}
  async function getQuickActionCatalogue(options={}){
    const force=!!options.force;await auth(force);const key=quickActionCatalogueKey();
    if(!force&&quickActionCatalogueCache.key===key)return quickActionCatalogueCache.items.slice();
    if(!force&&quickActionLoad?.scopeKey===key)return (await quickActionLoad).slice();
    const scopeGeneration=clientScopeGeneration;
    const request=(async()=>{
      const response=await api('agent/action-registry'),raw=Array.isArray(response.actions)?response.actions:[];
      if(scopeGeneration!==clientScopeGeneration||key!==quickActionCatalogueKey())throw staleClientRead();
      const items=raw.filter(quickActionRegistryFilter).map(resolveQuickActionMetadata).filter(item=>item.action_id&&item.route&&item.label).sort((a,b)=>Number(b.learned_usage_count||0)-Number(a.learned_usage_count||0)||a.sort_order-b.sort_order||a.label.localeCompare(b.label));
      quickActionCatalogueCache={key,items,raw};window.dispatchEvent(new CustomEvent('tegh:action-registry-updated',{detail:{key,count:raw.length}}));return items;
    })();request.scopeKey=key;quickActionLoad=request;
    try{return (await request).slice()}finally{if(quickActionLoad===request)quickActionLoad=null}
  }
