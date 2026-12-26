  function installSidebarBrandHome(){
    const brand=$('.sidebar > .brand,.sidebar .srp-sites-brand,.sidebar .srp-restored-brand');if(!brand)return;
    brand.setAttribute('role','button');brand.setAttribute('tabindex','0');brand.setAttribute('aria-label',experienceMode()==='owner'?'Go to Guided Home':'Go to Dashboard');brand.title=experienceMode()==='owner'?'Guided Home':'Dashboard';brand.classList.add('tegh-sidebar-home-link');
    const goHome=event=>{event?.preventDefault?.();if(experienceMode()==='owner')openGuidedBookkeeping();else openDashboard();closeMobileSidebar()};
    brand.onclick=goHome;brand.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();goHome(event)}};
  }
  function ensureSidebarBrand(){
    const sidebar=$('.sidebar');if(!sidebar)return;
    if(window.TeghSitesShell?.enabled){window.TeghSitesShell.normalize();return}
    let brand=$(':scope > .brand',sidebar)||$('.brand',sidebar);
    if(!brand){
      brand=document.createElement('div');brand.className='brand brand-dark srp-restored-brand';
      brand.innerHTML='<img class="brand-mark tegh-brand-image" src="/assets/tegh-mark-v5990.svg?v=r210" alt=""><span class="brand-word"><strong>TEGH</strong><small>The Efficient General Ledger Hub</small></span>';
      sidebar.prepend(brand);
    }else{
      brand.hidden=false;brand.removeAttribute('aria-hidden');brand.classList.add('srp-restored-brand');
      if(!$('.brand-mark',brand))brand.insertAdjacentHTML('afterbegin','<img class="brand-mark tegh-brand-image" src="/assets/tegh-mark-v5990.svg?v=r210" alt="">');
      if(!$('.brand-word',brand))brand.insertAdjacentHTML('beforeend','<span class="brand-word"><strong>TEGH</strong><small>The Efficient General Ledger Hub</small></span>');
    }
    installSidebarBrandHome();
  }
