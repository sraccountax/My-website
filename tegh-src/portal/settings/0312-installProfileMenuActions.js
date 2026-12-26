  function installProfileMenuActions(){
    const candidates=[...document.querySelectorAll('.profile-menu,.account-menu,.profile [role="menu"],.top-actions .profile > div')];
    candidates.forEach(menu=>{
      if(menu.dataset.teghProfileShell==='4700')return;menu.dataset.teghProfileShell='4700';
      menu.querySelectorAll('[data-tegh-profile-action],.srp-profile-admin-action').forEach(node=>node.remove());
      const signout=[...menu.querySelectorAll('button,a,[role="menuitem"]')].find(x=>/sign\s*out/i.test(x.textContent||''));
      if(![...menu.querySelectorAll('button,a,[role="menuitem"]')].some(x=>/^my profile$/i.test((x.textContent||'').trim()))){const button=document.createElement('button');button.type='button';button.dataset.teghProfileAction='profile';button.className='srp-profile-admin-action';button.textContent='My Profile';button.onclick=e=>{e.preventDefault();e.stopPropagation();menu.hidden=true;openAccount()};if(signout)menu.insertBefore(button,signout);else menu.append(button)}
    });
  }

