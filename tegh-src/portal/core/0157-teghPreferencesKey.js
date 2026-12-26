  function teghPreferencesKey(){return `tegh-shell-preferences-v2:${experienceModeUser()}:${companyId()||'global'}`}
  function teghPreferences(){const defaults={showAi:false,showNotificationBadge:true,compactNavigation:false,sidebarHidden:false,utilityRailCollapsed:true,navigationLayout:'side',textSize:'comfortable',theme:'auto',topRailCompactVersion:''};try{let raw=localStorage.getItem(teghPreferencesKey());if(!raw)raw=localStorage.getItem(`tegh-shell-preferences-v1:${experienceModeUser()}:${companyId()||'global'}`);return {...defaults,...JSON.parse(raw||'{}'),showAi:false}}catch{return defaults}}
  function saveTeghPreferenceCache(update){try{const next={...teghPreferences(),...update,showAi:false};localStorage.setItem(teghPreferencesKey(),JSON.stringify(next));localStorage.setItem('tegh-shell-paint-preference-v1',JSON.stringify({theme:['light','dark'].includes(next.theme)?next.theme:'auto',navigationLayout:next.navigationLayout==='top'?'top':'side'}))}catch{}}
  function removeGlobalTeghLauncher(root=document){
    const launchers=[];if(root.matches?.('.srt-launcher,.sr-tegh-launcher,.sr-ai-launcher,.tegh-ai-launcher'))launchers.push(root);root.querySelectorAll?.('.srt-launcher,.sr-tegh-launcher,.sr-ai-launcher,.tegh-ai-launcher').forEach(node=>launchers.push(node));launchers.forEach(node=>node.remove());
    document.documentElement.dataset.teghAiLauncher='removed';
  }
  function installGlobalTeghLauncherRemoval(){
    if(window.__teghGlobalLauncherRemovalInstalled)return;window.__teghGlobalLauncherRemovalInstalled=true;removeGlobalTeghLauncher();
  }
  function applyTopUtilityRailCollapsed(collapsed){
    const active=sidebarDesktop()&&teghPreferences().navigationLayout==='top'&&!!collapsed,label=active?'Expand sidebar':'Minimize sidebar';
    document.body.classList.toggle('tegh-utility-rail-collapsed',active);
    $$('[data-top-rail-toggle],[data-utility-rail-toggle]').forEach(toggle=>{toggle.setAttribute('aria-expanded',String(!active));toggle.setAttribute('aria-label',label);toggle.title=label;toggle.dataset.tooltip=label;const copy=$('[data-rail-toggle-label]',toggle);if(copy)copy.textContent=label});
  }
