  let coreRouteReadyObserver=null,lastCoreReadyRoute='';
  function emitCoreRouteReady(){
    const content=coreContent(),route=String(content?.dataset.page||'').toLowerCase();
    if(!content||!route||route===lastCoreReadyRoute)return;
    lastCoreReadyRoute=route;
    window.dispatchEvent(new CustomEvent('tegh:core-route-ready',{detail:{route,content}}));
  }
  function installCoreRouteReadyBridge(){
    if(coreRouteReadyObserver)return;
    const stage=$('.stage');if(!stage)return;
    coreRouteReadyObserver=new MutationObserver(()=>queueMicrotask(emitCoreRouteReady));
    coreRouteReadyObserver.observe(stage,{subtree:true,childList:true,attributes:true,attributeFilter:['data-page']});
    emitCoreRouteReady();
  }
  function waitForCoreRoute(route,timeout=8000){
    const expected=String(route||'').toLowerCase(),current=coreContent();
    if(current&&String(current.dataset.page||'').toLowerCase()===expected)return Promise.resolve(current);
    installCoreRouteReadyBridge();
    return new Promise(resolve=>{
      let timer=0;const done=value=>{window.removeEventListener('tegh:core-route-ready',onReady);clearTimeout(timer);resolve(value)};
      const onReady=event=>{if(String(event.detail?.route||'').toLowerCase()===expected)done(event.detail.content||coreContent())};
      window.addEventListener('tegh:core-route-ready',onReady);timer=setTimeout(()=>done(null),timeout);
    });
  }
