  function guardLegacyDashboard(){
    if(customPage||$('.sra-overlay')||coreTransitioning)return;
    const content=coreContent();if(!content)return;
    const isLegacy=String(content.dataset.page||'').toLowerCase()==='home'||/your books,\s*at a glance/i.test(content.textContent||'');
    if(!isLegacy)return;
    // R162: in Guided mode the home is Guided Home. This guard runs at sign-in and could beat the Guided-aware start-up
    // path, so a Guided user sometimes landed on the Dashboard.
    const target=coreModule;if(target&&target!=='Dashboard')moduleDashboard(target);else if(experienceMode()==='owner')openGuidedBookkeeping();else openDashboard();
  }
