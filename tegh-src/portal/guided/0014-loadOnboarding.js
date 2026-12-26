  async function loadOnboarding(force=false){
    const id=companyId();if(!id)return null;
    if(!force&&r157Cache.companyId===id&&r157Cache.state)return r157Cache.state;
    if(!force&&r157Cache.companyId===id&&r157Cache.loading)return r157Cache.loading;
    r157Cache.companyId=id;
    r157Cache.loading=api('onboarding',{noCache:true,companyId:id}).then(result=>{if(r157Cache.companyId!==id)return null;r157Cache.state=result?.onboarding||null;r157Apply();
      // A page opened before the state arrived (for example a bookmarked report) is replaced by the onboarding page.
      if(r157Locked()&&customPage&&!r157Allowed(customPage?.dataset?.srpPage))openOnboarding({blocked:customPage?.dataset?.srpTitle||''});
      return r157Cache.state}).catch(error=>{console.warn('Tegh onboarding state unavailable.',error);r157Cache.state=null;return null}).finally(()=>{r157Cache.loading=null});
    return r157Cache.loading;
  }
  /** At sign-in and on Home: open onboarding instead while it is incomplete. Returns true when it took over. */
  function onboardingGate(retry){
    const id=companyId();if(!id)return false;
    if(r157Cache.companyId!==id||!r157Cache.state){void loadOnboarding().then(state=>{if(state?.locked)openOnboarding();else retry?.()});
      // Until the state is known, keep the neutral loader instead of flashing the dashboard.
      return !!retry}
    if(r157Locked()){openOnboarding();return true}
    return false;
  }
