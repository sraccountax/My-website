  async function getRegisteredNavigationCatalogue(options={}){
    const force=!!options.force,key=quickActionCatalogueKey();if(force||quickActionCatalogueCache.key!==key||!quickActionCatalogueCache.raw.length)await getQuickActionCatalogue({force});
    const seen=new Set;return (quickActionCatalogueCache.raw||[]).filter(registeredNavigationFilter).map(resolveQuickActionMetadata).filter(item=>{if(!item.action_id||!item.route||!item.label||seen.has(item.action_id))return false;seen.add(item.action_id);return true}).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label));
  }
  async function invokeRegisteredNavigation(actionId){
    const catalogue=await getRegisteredNavigationCatalogue(),item=catalogue.find(row=>row.action_id===actionId);if(!item){toast('Action unavailable','Your current company, role or feature access no longer permits this destination.','error');return false}return navigateRegisteredAction(item.action_id,{});
  }
