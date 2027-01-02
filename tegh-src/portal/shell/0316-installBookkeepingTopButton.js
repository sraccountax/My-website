  function installBookkeepingTopButton(){
    const host=document.querySelector('.top-actions');if(!host)return;
    host.querySelectorAll('[data-bookkeeping-mode-switcher],[data-top-bookkeeping]').forEach(node=>node.remove());
    const current=experienceMode();if(current)document.documentElement.dataset.bookkeepingMode=current==='owner'?'guided':'full-accounting';
    refreshNavigationHeader();
  }
