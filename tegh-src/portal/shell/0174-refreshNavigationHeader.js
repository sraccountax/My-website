  function refreshNavigationHeader(){
    const bar=$('.topbar');if(!bar)return;
    document.documentElement.dataset.teghNavigationRevision='r24';
    const width=bar.getBoundingClientRect().width,density=width<600?'mobile':width<1100?'compact':'full';
    if(bar.dataset.r24Density!==density)bar.dataset.r24Density=density;
    const mode=bookkeepingModeMeta(experienceMode()).label,company=$('.srp-company-trigger',bar);
    if(company){const fullName=$('b',company)?.textContent?.trim();if(fullName&&company.title!==fullName)company.title=fullName;let copy=$('[data-r24-compact-mode]',company);if(!copy){copy=document.createElement('small');copy.dataset.r24CompactMode='1';($('span:not(.srp-company-icon)',company)||company).append(copy)}if(copy.textContent!==mode)copy.textContent=mode;}
    const profile=$('[data-r17-profile] .r17-menu-panel',bar);profile&&$$('[data-r24-mode-entry]',profile).forEach(node=>node.remove());syncProfilePreferences(profile);
    if(profile&&!$('[data-r24-assist-entry]',profile)){const assist=document.createElement('button');assist.type='button';assist.dataset.r24AssistEntry='1';assist.setAttribute('role','menuitem');assist.innerHTML='<b>Tegh Assist</b><small>Help with this workspace</small>';assist.onclick=event=>{closeProfilePreferences(profile);openContextualTeghAssist({trigger:event.currentTarget})};profile.insertBefore(assist,$('[data-r17-signout]',profile));}
    if(!bar._r24ResizeObserver&&typeof ResizeObserver==='function'){
      bar._r24ResizeObserver=new ResizeObserver(()=>{refreshNavigationHeader();const nav=$('.tegh-top-primary',bar);if(nav)observeTopNavigationFit(nav,nav._teghFitAllowed||[])});bar._r24ResizeObserver.observe(bar);
    }
    if(!bar.dataset.r24Dismiss){bar.dataset.r24Dismiss='1';bar.addEventListener('click',event=>{const trigger=event.target.closest('[data-top-module],[data-top-more],summary,[data-bookkeeping-mode-trigger],.srp-company-trigger,[data-shell-search],[data-shell-assist],.bell');if(!trigger)return;if(!trigger.closest('.tegh-top-primary'))closeTopNavigationMenus();$$('details.r17-menu[open]',bar).forEach(control=>{if(!control.contains(trigger))control.open=false});$$('[data-bookkeeping-menu]:not([hidden])',bar).forEach(menu=>{if(!menu.parentElement?.contains(trigger))menu._teghCloseBookkeepingMenu?.()});const companyMenu=$('.srp-company-menu',bar);if(companyMenu&&!companyMenu.parentElement.contains(trigger)){companyMenu.hidden=true;$('.srp-company-trigger',bar)?.setAttribute('aria-expanded','false')}},true);}
  }
  function applyNavigationLayout(layout){
    const app=$('.app');if(!app)return;const top=layout==='top';
    document.documentElement.dataset.teghNavigationLayout=top?'top':'side';document.body.classList.toggle('tegh-top-navigation-mode',top);
    window.TeghActivityShell?.navigation(layout);$('.tegh-utility-rail',app)?.remove();
    if(!top){const nav=$('.tegh-top-primary',app);nav?._teghResizeObserver?.disconnect();nav?.remove();}
    else buildTopPrimaryNavigation(app);
    refreshNavigationHeader();
  }
  function sidebarDesktop(){return window.matchMedia('(min-width:821px)').matches}
  function updateSidebarToggle(){const toggle=$('.sidebar .sr-sidebar-toggle[data-tegh-required-sidebar]'),hidden=sidebarDesktop()&&sidebarHiddenPreference;if(!toggle)return;const label=hidden?'Expand sidebar':'Minimize sidebar';toggle.setAttribute('aria-expanded',String(!hidden));toggle.setAttribute('aria-label',label);toggle.title=label;toggle.dataset.tooltip=label}
  function applySidebarHidden(hidden,{cache=true}={}){
    sidebarHiddenPreference=!!hidden;
    document.body.classList.toggle('sr-sidebar-collapsed',sidebarDesktop()&&sidebarHiddenPreference);
    if(cache&&authCache)saveTeghPreferenceCache({sidebarHidden:sidebarHiddenPreference});
    updateSidebarToggle();refreshNavigationHeader();
  }
  function cachedSidebarPreference(){
    try{const raw=JSON.parse(localStorage.getItem(teghPreferencesKey())||'{}');if(raw&&Object.prototype.hasOwnProperty.call(raw,'sidebarHidden'))return{found:true,hidden:!!raw.sidebarHidden}}
    catch{}
    try{const legacy=localStorage.getItem('tegh.ui.sidebarCollapsed');if(legacy==='1'||legacy==='0')return{found:true,hidden:legacy==='1'}}catch{}
    return{found:false,hidden:false};
  }
  async function syncSidebarPreference(){
    if(interfacePreferenceLoad)return interfacePreferenceLoad;sidebarPreferenceSyncStarted=true;
    interfacePreferenceLoad=(async()=>{try{
      await auth();const cached=teghPreferences();applySidebarHidden(!!cached.sidebarHidden);applyTeghPreferences();reportColumnPreferences=loadReportColumnCache();
      const state=await api('agent/interface-preferences');
      if(state?.source==='user'||state?.source==='legacy'){
        saveTeghPreferenceCache(state.preference||{});applySidebarHidden(!!state.preference?.sidebarHidden,{cache:false});applyTeghPreferences();
        if(state.source==='legacy'&&state.storageReady)await api('agent/interface-preferences',{method:'PUT',json:{...state.preference}});
        try{localStorage.removeItem('tegh.ui.sidebarCollapsed')}catch{}
      }else if(state?.storageReady){
        await api('agent/interface-preferences',{method:'PUT',json:{sidebarHidden:!!cached.sidebarHidden,utilityRailCollapsed:!!cached.utilityRailCollapsed,navigationLayout:cached.navigationLayout==='top'?'top':'side',textSize:cached.textSize==='large'?'large':'comfortable',theme:['light','dark'].includes(cached.theme)?cached.theme:'auto',compactNavigation:!!cached.compactNavigation,showAi:false,showNotificationBadge:cached.showNotificationBadge!==false}});
      }
      for(const mode of ['guided','full']){const saved=state?.quickActions?.[mode];if(saved?.source!=='user')continue;const ids=uniqueQuickActionIds(saved.actionIds);quickActionAuthoritative.set(quickActionScope(mode),ids);try{localStorage.setItem(quickActionPreferenceKey(mode),JSON.stringify(ids))}catch{}}
      reportColumnPreferences={...reportColumnPreferences,...(state?.reportColumns||{})};saveReportColumnCache();if(customPage){delete customPage.dataset.reportColumnsEnhanced;enhanceReportColumns(customPage)}window.dispatchEvent(new CustomEvent('tegh:interface-preferences-ready',{detail:state}));return state;
    }catch{updateSidebarToggle();return null}})();return interfacePreferenceLoad;
  }
  function installRequiredSidebarToggle(){
    const sidebar=$('.sidebar'),head=sidebar&&$('.side-head',sidebar);if(!sidebar||!head)return;
    // The frozen optional modern layer uses this marker only to decide whether
    // it should restore its legacy localStorage rail state. The required shell
    // owns that state in 4700 and still allows the optional layer to add its
    // unrelated search/skip-link enhancements.
    sidebar.dataset.srModern='required-shell';
    if(!sidebar.id)sidebar.id='tegh-primary-sidebar';
    let toggle=$('.sr-sidebar-toggle',head);
    if(toggle&&!toggle.dataset.teghRequiredSidebar){const clean=toggle.cloneNode(false);toggle.replaceWith(clean);toggle=clean}
    if(!toggle){toggle=document.createElement('button');toggle.type='button';toggle.className='sr-sidebar-toggle';head.append(toggle)}
    if(!toggle.dataset.teghRequiredSidebar){
      toggle.dataset.teghRequiredSidebar='1';toggle.setAttribute('aria-controls',sidebar.id);toggle.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"></path></svg>';
      toggle.addEventListener('click',()=>{if(!sidebarDesktop())return;const hidden=!sidebarHiddenPreference;applySidebarHidden(hidden);api('agent/interface-preferences',{method:'PUT',json:{sidebarHidden:hidden}}).catch(()=>toast('Menu preference saved on this device','Tegh could not sync this display preference to another browser yet.','warning'))});
    }
    updateSidebarToggle();
    if(!document.documentElement.dataset.teghSidebarResize){document.documentElement.dataset.teghSidebarResize='1';addEventListener('resize',()=>{applySidebarHidden(sidebarHiddenPreference,{cache:false});applyNavigationLayout(teghPreferences().navigationLayout)},{passive:true})}
    syncSidebarPreference();
  }
