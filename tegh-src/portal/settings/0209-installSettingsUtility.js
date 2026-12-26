  function installSettingsUtility(){
    const sideFoot=$('.sidebar .side-foot');if(!sideFoot)return null;
    const candidates=[...sideFoot.querySelectorAll(':scope > button')].filter(button=>{const label=navigationLabelFromButton(button)||button.dataset.srpLabel||button.dataset.srpAction||'';return label==='My account'||/\bsettings\b/i.test((button.textContent||'').trim())});
    let button=candidates[0]||null;candidates.slice(1).forEach(node=>node.remove());
    if(!button){button=document.createElement('button');button.type='button';button.innerHTML='<span class="nav-code">09</span><span class="nav-copy"><b>Settings</b></span>';sideFoot.prepend(button)}
    button.hidden=false;button.dataset.srpLabel='My account';button.dataset.srpSettingsUtility='1';button.setAttribute('accesskey','9');ensureSideUtilityVisual(button,'settings','Settings');
    button.onclick=event=>{event.preventDefault();event.stopImmediatePropagation();collapseOther(null);moduleDashboard('My account');closeMobileSidebar()};
    return button;
  }

