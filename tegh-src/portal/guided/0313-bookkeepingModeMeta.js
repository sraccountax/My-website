  function bookkeepingModeMeta(mode=experienceMode()){
    return ({
      owner:{label:'Guided',compact:'Guided',icon:'G',detail:'Simple bookkeeping with Tegh guidance.'},
      accountant:{label:'Full Accounting',compact:'Full',icon:'A',detail:'Complete professional accounting workspace.'}
    })[mode]||{label:'Choose Mode',compact:'Mode',icon:'M',detail:'Choose how Tegh should present your bookkeeping workspace.'};
  }
  let bookkeepingModeSaving=false;
  async function switchBookkeepingMode(mode){
    // R193: an India company always uses Full Accounting (IN-1: the guided screens are written for Canadian rules). Choosing
    // Guided there used to report "Guided mode is now active" while nothing changed; it now says so instead.
    if(mode==='owner'&&!guidedAllowed()){toast('Guided mode is for Canadian companies',guidedBlockedNote(),'info');return false}
    if(bookkeepingModeSaving||!['owner','accountant'].includes(mode)||!canLeaveClientScope('another bookkeeping mode'))return false;
    const previous=experienceMode(),meta=bookkeepingModeMeta(mode);if(previous===mode)return true;
    bookkeepingModeSaving=true;const controls=$$('[data-bookkeeping-mode-trigger],[data-utility-mode],[data-settings-mode],[data-profile-mode]');controls.forEach(button=>{button.disabled=true;button.setAttribute('aria-busy','true')});
    const status=document.createElement('span');status.className='srp-mode-saving';status.setAttribute('role','status');status.textContent='Saving…';controls[0]?.after(status);
    try{
      setExperienceMode(mode);invalidateClientReads();quickActionCatalogueCache={key:'',items:[],raw:[]};knownClientScope=clientScopeKey();
      installBookkeepingTopButton();installNavigation();applyNavigationLayout(teghPreferences().navigationLayout);window.TeghSitesShell?.schedule?.();window.dispatchEvent(new CustomEvent('tegh:bookkeeping-mode-changed',{detail:{mode,previous,companyId:companyId()}}));
      refreshNavigationHeader();setActiveNavigation(activeModule);toast('Bookkeeping mode changed',`${meta.label} mode is now active. Your accounting data and General Ledger are unchanged.`,'success');/* R182: go to that mode's home and review what is done and what is left. */setTimeout(()=>{try{mode==='owner'?openGuidedBookkeeping():openDashboard()}catch(error){console.error('Mode home did not open',error)}r182ShowModeReview(mode)},0);return true;
    }catch(error){if(previous){try{setExperienceMode(previous)}catch{document.documentElement.dataset.bookkeepingMode=previous==='owner'?'guided':'full-accounting'}}installBookkeepingTopButton();toast('Mode not changed',userFacingError(error),'error');return false}
    finally{bookkeepingModeSaving=false;status.remove();controls.forEach(button=>{button.disabled=(button.dataset.settingsMode==='owner'||button.dataset.profileMode==='owner')&&!guidedAllowed();button.removeAttribute('aria-busy')})}
  }
