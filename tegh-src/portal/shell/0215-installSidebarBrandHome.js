  function installSidebarBrandHome(){
    const brand=$('.sidebar > .brand,.sidebar .srp-sites-brand,.sidebar .srp-restored-brand');if(!brand)return;
    brand.setAttribute('role','button');brand.setAttribute('tabindex','0');
    // V-90 (WCAG 2.5.3, label in name): the spoken name is the brand's visible words followed by where it goes, so a
    // voice-control user who says the words reaches it. The name comes from the content (no aria-label to drift from the
    // visible text): a space between "TEGH" and the tagline, which sit in separate block boxes (nothing moves on screen),
    // and a visually hidden ", go to Dashboard".
    $$('.brand-word > strong',brand).forEach(s=>{if(s.nextSibling?.nodeType!==3)s.after(document.createTextNode(' '))});
    brand.removeAttribute('aria-label');
    let hint=$('[data-brand-home-hint]',brand);if(!hint){hint=document.createElement('span');hint.className='sr-only';hint.dataset.brandHomeHint='1';brand.append(hint)}
    hint.textContent=experienceMode()==='owner'?', go to Guided Home':', go to Dashboard';
    brand.title=experienceMode()==='owner'?'Guided Home':'Dashboard';brand.classList.add('tegh-sidebar-home-link');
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
