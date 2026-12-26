  function profilePreferenceIcon(kind){
    if(kind==='bulb')return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M8.5 14.5A7 7 0 1 1 15.5 14.5C14.6 15.2 14 16 14 17h-4c0-1-.6-1.8-1.5-2.5Z"></path></svg>';
    if(kind==='top')return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M3 9h18"></path><path d="M7 6.5h3"></path></svg>';
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path><path d="M5.5 8h1"></path><path d="M5.5 12h1"></path></svg>';
  }
  function closeProfilePreferences(profile){const control=profile?.closest('details')||(window.TeghOverlayManager?.active?.matches?.('[data-r17-profile]')?window.TeghOverlayManager.active:null);if(control?.tagName==='DETAILS')control.open=false;window.TeghOverlayManager?.close?.(control,false)}
  function syncProfilePreferences(profile){
    if(!profile)return;
    profile.setAttribute('role','dialog');profile.setAttribute('aria-label','Profile and workspace preferences');$$(':scope > button[role="menuitem"]',profile).forEach(button=>button.removeAttribute('role'));
    let section=$('[data-profile-preferences]',profile);
    // R185: a class on the panel replaces the CSS test .r17-menu-panel:has(.r31-profile-preferences), which made the
    // browser re-check every menu panel on each page change (about 30% of style time when moving between pages).
    profile.classList.toggle('r31-has-profile-preferences',!!section);
    if(!section){
      section=document.createElement('section');section.className='r31-profile-preferences';section.dataset.profilePreferences='1';section.setAttribute('role','group');section.setAttribute('aria-label','Workspace preferences');
      section.innerHTML=`<header><b>Workspace preferences</b><small>Changes apply immediately</small></header><div class="r31-profile-preference"><span><b>Accounting mode</b><small data-profile-mode-status></small></span><div class="r31-profile-segmented" role="group" aria-label="Accounting mode"><button type="button" data-profile-mode="owner">Guided</button><button type="button" data-profile-mode="accountant">Full Accounting</button></div></div><div class="r31-profile-preference"><span><b>Appearance</b><small data-profile-theme-status></small></span><div class="r31-profile-segmented r157-profile-theme" role="group" aria-label="Colour theme">${['light','dark','auto'].map(value=>`<button type="button" data-theme-choice="${value}" title="${THEME_LABELS[value]}${value==='auto'?' (follows this device)':''}" aria-label="${THEME_LABELS[value]} theme">${THEME_ICONS[value]}<span>${THEME_LABELS[value]}</span></button>`).join('')}</div></div><div class="r31-profile-preference"><span><b>Navigation</b><small data-profile-navigation-status></small></span><div class="r31-profile-segmented" role="group" aria-label="Navigation layout"><button type="button" data-profile-navigation="top">${profilePreferenceIcon('top')}<span>Top</span></button><button type="button" data-profile-navigation="side">${profilePreferenceIcon('side')}<span>Side</span></button></div></div>`;
      profile.insertBefore(section,$('[data-r17-appearance]',profile));
      profile.classList.add('r31-has-profile-preferences');
      $$('[data-profile-mode]',section).forEach(button=>button.onclick=async event=>{event.preventDefault();event.stopPropagation();await switchBookkeepingMode(button.dataset.profileMode);syncProfilePreferences(profile)});
      // R157: light, dark and system appearance live here (the top-bar icons were removed).
      $$('[data-theme-choice]',section).forEach(button=>button.onclick=async event=>{event.preventDefault();event.stopPropagation();await setThemeChoice(button.dataset.themeChoice);syncProfilePreferences(profile)});
      $$('[data-profile-navigation]',section).forEach(button=>button.onclick=event=>{event.preventDefault();event.stopPropagation();const navigationLayout=button.dataset.profileNavigation==='top'?'top':'side';saveTeghPreferenceCache({navigationLayout});applyTeghPreferences();syncProfilePreferences(profile);api('agent/interface-preferences',{method:'PUT',json:{navigationLayout}}).catch(()=>toast('Navigation saved on this device','Tegh could not sync this display preference to another browser yet.','warning'))});
    }
    const prefs=teghPreferences(),mode=experienceMode(),systemDark=matchMedia('(prefers-color-scheme: dark)').matches,effectiveTheme=prefs.theme==='dark'||(prefs.theme==='auto'&&systemDark)?'dark':'light';
    $$('[data-profile-mode]',section).forEach(button=>{const active=button.dataset.profileMode===mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));/* R225: Guided is for Canadian companies only */if(button.dataset.profileMode==='owner'){const off=!guidedAllowed();button.disabled=off;button.title=off?guidedBlockedNote():''}});
    $('[data-profile-mode-status]',section).textContent=bookkeepingModeMeta(mode).label;
    const auto=prefs.theme==='auto';$$('[data-theme-choice]',section).forEach(button=>{const on=button.dataset.themeChoice===(['light','dark'].includes(prefs.theme)?prefs.theme:'auto');button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on))});
    $('[data-profile-theme-status]',section).textContent=auto?`System · ${effectiveTheme==='light'?'Light':'Dark'}`:`${effectiveTheme==='light'?'Light':'Dark'} mode`;
    $$('[data-profile-navigation]',section).forEach(button=>{const active=button.dataset.profileNavigation===prefs.navigationLayout;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active))});
    $('[data-profile-navigation-status]',section).textContent=prefs.navigationLayout==='top'?'Top navigation':`Side navigation · ${prefs.sidebarHidden?'Minimized':'Expanded'}`;
  }
