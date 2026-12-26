  function setCoreRouting(busy,token){
    if(token!==undefined&&token!==coreRouteToken)return;
    coreTransitioning=busy;
    const content=coreContent();content?.classList.toggle('srp-core-routing',busy);if(content)content.setAttribute('aria-busy',String(busy));
    customPage?.classList.toggle('srp-page-routing',busy);if(customPage)customPage.setAttribute('aria-busy',String(busy));
  }
  function cancelCoreRouting(){
    coreRouteToken+=1;coreTransitioning=false;
    const content=coreContent();content?.classList.remove('srp-core-routing');if(content)content.setAttribute('aria-busy','false');
    customPage?.classList.remove('srp-page-routing');if(customPage)customPage.setAttribute('aria-busy','false');
  }
