  function closeCustom({preserve=true}={}){
    cancelPageViewTransition();
    closeRouteOwnedOverlays();
    if($('.sra-overlay'))window.TeghAdvanced?.close?.(false);
    window.TeghAdvanced?.unmount?.();
    if(customPage){if(preserve)rememberCustomPage(customPage);else customPage.remove()}customPage=null;const content=$('.stage > .content,.stage main.content');if(content)content.hidden=false;
    $$('.srp-subnav button.active').forEach(b=>b.classList.remove('active'));
    if(coreRefreshPending){
      coreRefreshPending=false;
      try{const refresh=window.TeghCoreRefreshWorkspace;if(typeof refresh==='function'){const pending=refresh({scope:'deferred-custom-page',companyId:companyId()});if(pending&&typeof pending.catch==='function')pending.catch(error=>console.warn('Deferred Tegh workspace refresh failed',error))}}catch(error){console.warn('Deferred Tegh workspace refresh failed',error)}
    }
  }
