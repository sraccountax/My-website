  function installSidebarBrandHome(){
    const brand=$('.sidebar > .brand,.sidebar .srp-sites-brand,.sidebar .srp-restored-brand');if(!brand)return;
    brand.setAttribute('role','button');brand.setAttribute('tabindex','0');
    // V-90 (WCAG 2.5.3, label in name): the spoken name is the brand's own visible words, so a voice-control user who
    // says them reaches it; where it goes is the description (title), read after the name. "TEGH" and the tagline sit in
    // separate block boxes, so a space text node goes between them (nothing moves on screen). No aria-label (axe reads
    // the block boxes differently from any label we write) and no visually hidden text (layout checks read a 1px span as
    // clipped, r249a UI-01/UI-02).
    $$('.brand-word > strong',brand).forEach(s=>{if(s.nextSibling?.nodeType!==3)s.after(document.createTextNode(' '))});
    $$('[data-brand-home-hint]',brand).forEach(h=>h.remove());
    brand.removeAttribute('aria-label');
    brand.title=experienceMode()==='owner'?'Go to Guided Home':'Go to Dashboard';brand.classList.add('tegh-sidebar-home-link');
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
