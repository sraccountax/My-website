  function takeCustomPage(route){const key=scopedPageCacheKey(route),cached=pageRouteCache.get(key);if(!cached)return null;pageRouteCache.delete(key);if(Date.now()-cached.storedAt>=30000||!pageCacheEligible(cached.page)){cached.page.remove();return null}return cached.page}
  function clearPageRouteCache(){for(const cached of pageRouteCache.values())cached.page?.remove();pageRouteCache.clear();if(customPage)customPage.dataset.teghRouteCache='off'}
  function closeRouteOwnedOverlays(){
    $$('[data-tegh-route-owned-overlay]').forEach(node=>{
      if(typeof node.__teghClose==='function')node.__teghClose(false);
      else node.remove();
    });
    window.TeghOverlayManager?.close?.(undefined,false);
    repairScrollLock();
  }
