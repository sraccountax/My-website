  function rememberCustomPage(page){
    if(!page)return;const route=String(page.dataset.teghRoute||'');
    if(!route||!pageCacheEligible(page)){page.remove();return}
    const key=scopedPageCacheKey(route);page.remove();pageRouteCache.delete(key);pageRouteCache.set(key,{page,storedAt:Date.now()});
    while(pageRouteCache.size>PAGE_ROUTE_CACHE_LIMIT){const oldest=pageRouteCache.keys().next().value;pageRouteCache.get(oldest)?.page?.remove();pageRouteCache.delete(oldest)}
  }
