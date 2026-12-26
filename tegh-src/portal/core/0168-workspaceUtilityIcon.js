  function workspaceUtilityIcon(name){
    const paths={search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',assist:'<path d="m12 2 2.9 7.1L22 12l-7.1 2.9L12 22l-2.9-7.1L2 12l7.1-2.9Z" fill="currentColor" stroke="none"/>',profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',signout:'<path d="M12 2v10"/><path d="M6.3 5.3a9 9 0 1 0 11.4 0"/>',accountant:'<circle cx="9" cy="7" r="3.5"/><path d="M2.5 20v-1.5A5.5 5.5 0 0 1 8 13h2a5.5 5.5 0 0 1 5.5 5.5V20"/><path d="M16 4.5h5.5v6H19l-2 1.8v-1.8h-1z"/>'};
    return `<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]||''}</svg>`;
  }
  function installPersistentUtilityActions(){
    const host=$('.top-actions'),search=$('[data-global-search]',host);if(!host||!search)return;
    const definitions=[['assist','Tegh Assist',workspaceUtilityIcon('assist'),event=>openContextualTeghAssist({trigger:event.currentTarget})],['accountant','Connect with an accountant',workspaceUtilityIcon('accountant'),()=>openConnectAccountant()],['profile','Profile',workspaceUtilityIcon('profile'),()=>openAccount()],['signout','Sign out',workspaceUtilityIcon('signout'),()=>triggerTeghSignOut()]];
    let anchor=search;
    for(const [name,label,icon,action] of definitions){let button=$(`[data-shell-${name}]`,host);if(!button){button=document.createElement('button');button.type='button';button.className='tegh-shell-utility';button.setAttribute(`data-shell-${name}`,'1');button.setAttribute('aria-label',label);button.title=label;button.innerHTML=`${icon}<span class="tegh-shell-utility-label">${label}</span>`;button.onclick=action}
      if(name==='assist'||name==='accountant'){if(anchor.nextElementSibling!==button)anchor.after(button)}else if(!button.isConnected)host.append(button);anchor=button;
    }
  }
