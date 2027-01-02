  let r157Cache={companyId:'',state:null,loading:null},r157FocusStep='';
  const r157Allowed=id=>R157_ALLOWED_PAGES.has(String(id||''))||String(id||'').startsWith('settings-category-')||String(id||'')==='module-my-account';
  function r157Locked(){return !!(r157Cache.state&&r157Cache.companyId===companyId()&&r157Cache.state.locked)}
  function r157LockBadges(){
    const locked=r157Locked();
    $$('.sidebar .srp-nav-parent[data-srp-label]').forEach(button=>{const lockable=button.dataset.srpLabel!=='My account';button.toggleAttribute('data-r157-lockable',locked&&lockable);
      let badge=$('.r157-lock-badge',button);if(locked&&lockable&&!badge){badge=document.createElement('span');badge.className='r157-lock-badge';badge.title='Opens when setup is finished';badge.innerHTML=r157Icon('lock');const chevron=[...button.children].find(el=>el.matches('svg:last-child,.srp-nav-chevron,[data-chevron]'));button.insertBefore(badge,chevron||null)}else if(!(locked&&lockable))badge?.remove()});
  }
  function r157Apply(){
    const locked=r157Locked();try{accountingTimeZone()}catch{}document.documentElement.toggleAttribute('data-r157-locked',locked);r157LockBadges();setTimeout(r157LockBadges,800);
    window.TeghOnboarding={locked,state:r157Cache.state};r157ReturnBar();
  }
