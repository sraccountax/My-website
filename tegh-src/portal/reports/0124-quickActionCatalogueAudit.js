  function quickActionCatalogueAudit(){
    const raw=quickActionCatalogueCache.raw||[],expected=raw.filter(quickActionRegistryFilter).map(item=>item.action_id),actual=new Set((quickActionCatalogueCache.items||[]).map(item=>item.action_id)),missing=expected.filter(id=>!actual.has(id)),duplicates=(quickActionCatalogueCache.items||[]).filter((item,index,all)=>all.findIndex(row=>row.action_id===item.action_id)!==index).map(item=>item.action_id);
    return {pass:missing.length===0&&duplicates.length===0,eligible:expected.length,catalogue:actual.size,missing,duplicates};
  }
