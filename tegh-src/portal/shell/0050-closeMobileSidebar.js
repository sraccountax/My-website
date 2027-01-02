  function closeMobileSidebar(){
    if(window.innerWidth>820)return;
    const r19Close=$('[data-r19-drawer-close]'),r19Overlay=$('#r19-drawer-overlay');
    if(document.body.classList.contains('r19-drawer-open')){
      if(r19Close)r19Close.click();else r19Overlay?.click();
      return;
    }
    const sidebar=$('.sidebar'),scrim=$('.scrim');
    if(!sidebar||(!sidebar.classList.contains('open')&&!scrim))return;
    scrim?.click();
    sidebar.classList.remove('open');
    $$('.scrim,.sidebar-scrim,.mobile-scrim').forEach(node=>node.classList.remove('show','open'));
  }
  let navMenuPick=null;
  function setActiveNavigation(label){
    const aliases={'Home':'Dashboard','Money In':'Receivables','Money Out':'Payables','Settings':'My account','General Ledger':'General ledger','Advanced Accounting':'Advanced accounting'};
    const pick=navMenuPick;navMenuPick=null;const canonical=(pick&&Date.now()-pick.at<4000&&pick.menu)||aliases[String(label||'').trim()]||label; // R220 L-12: a page opened from a submenu highlights that submenu's module (Inventory > Cost of Goods Sold is not shown under Reports)
    $$('.sidebar nav button,.sidebar .side-foot button').forEach(button=>{button.classList.remove('active');button.removeAttribute('aria-current')});
    const target=$$('.sidebar [data-srp-label],.sidebar [data-srp-action],.sidebar .srp-nav-parent').find(button=>button.dataset.srpLabel===canonical||button.dataset.srpAction===canonical);
    target?.classList.add('active');target?.setAttribute('aria-current','page');
    const activeParent=target?.closest?.('.srp-subnav')?.previousElementSibling;
    if(activeParent?.classList.contains('srp-nav-parent'))activeParent.setAttribute('aria-current','location');
    if(target?.classList.contains('srp-nav-parent')&&target.nextElementSibling?.classList.contains('srp-subnav')&&!navCollapsed().has(canonical)){collapseOther(target);setMenuState(target,true)}
    $$('[data-top-module]',document).forEach(button=>{const active=button.dataset.topModule===canonical;button.classList.toggle('active',active);if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')});
    syncTopNavigationState();
  }
