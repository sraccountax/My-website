  function installThemeSwitch(){
    // R157: the theme switch moved into the profile menu. Remove the R153 top-bar group if an older page left one.
    $$('.topbar [data-r153-theme]').forEach(group=>group.remove());
    const profile=$('.topbar details.r17-profile-menu [data-profile-preferences]')?.parentElement;if(profile)syncProfilePreferences(profile);
    return !!$('.topbar');
  }
  async function setThemeChoice(value){
    const theme=['light','dark'].includes(value)?value:'auto';saveTeghPreferenceCache({theme});applyTeghPreferences();
    $$('input[name="theme"]').forEach(input=>{input.checked=input.value===theme});
    const next=teghPreferences();
    try{await api('agent/interface-preferences',{method:'PUT',allowConsolidated:true,json:{showAi:false,showNotificationBadge:next.showNotificationBadge,compactNavigation:next.compactNavigation,navigationLayout:next.navigationLayout,textSize:next.textSize,theme,utilityRailCollapsed:next.utilityRailCollapsed}})}catch{}
  }
