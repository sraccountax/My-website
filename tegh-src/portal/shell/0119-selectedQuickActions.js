  async function selectedQuickActions(options={}){
    const catalogue=await getQuickActionCatalogue(options),byId=new Map(catalogue.map(item=>[item.action_id,item]));
    if(options.hydrate){
      const mode=quickActionMode(),scope=quickActionScope(mode),revision=quickActionPreferenceRevision;
      try{const response=await api('agent/interface-preferences',{noCache:true});const saved=response.quickActions?.[mode];if(scope===quickActionScope(mode)&&revision===quickActionPreferenceRevision&&saved?.source==='user'){
        const ids=uniqueQuickActionIds(saved.actionIds).filter(id=>byId.has(id));quickActionAuthoritative.set(scope,ids);try{localStorage.setItem(quickActionPreferenceKey(mode),JSON.stringify(ids))}catch{}
      }}catch(error){console.warn('Saved Quick Actions unavailable; using this device’s selection.',error)}
    }
    return quickActionIds().map(id=>byId.get(id)).filter(Boolean);
  }
  function quickActionTone(module){return ({Banking:'green',Receivables:'blue',Payables:'amber',Accounting:'blue',Reports:'green',Payroll:'blue',Settings:'amber','Data Import':'amber'}[module]||'blue')}
