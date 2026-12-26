  function openWorkspaceSearch(trigger=document.activeElement){
    cancelPageViewTransition();
    const current=$('[data-workspace-search-dialog]');if(current){$('input',current)?.focus();return}
    const scrim=document.createElement('div');scrim.className='srp-modal-scrim tegh-workspace-search-scrim';scrim.dataset.workspaceSearchDialog='1';
    scrim.innerHTML='<section class="srp-modal tegh-workspace-search-dialog" role="dialog" aria-modal="true" aria-labelledby="tegh-search-title"><header><h2 id="tegh-search-title">Search Tegh</h2><button type="button" data-search-close aria-label="Close search">×</button></header><label class="r27-sr-only" for="tegh-workspace-search-input">Find a page or task</label><input id="tegh-workspace-search-input" type="search" autocomplete="off" placeholder="Try invoices, payroll or bank accounts" aria-keyshortcuts="Control+K Meta+K"><p data-search-hint>Type a name. Use ↑ ↓ to choose, then Enter to open.</p><section data-search-results hidden></section></section>';
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const input=$('input',scrim),results=$('[data-search-results]',scrim);let controller;
    const close=()=>{controller?.destroy();scrim.remove();repairScrollLock();if(trigger?.isConnected)trigger.focus?.();window.removeEventListener('tegh:client-scope-cleared',close)};
    controller=wireRegisteredActionSearch(input,results,{limit:20,onChoose:close});
    $('[data-search-close]',scrim).onclick=close;scrim.onclick=event=>{if(event.target===scrim)close()};
    scrim.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return}if(event.key!=='Tab')return;const controls=$$('button,input',scrim).filter(node=>!node.hidden&&!node.closest('[hidden]')),first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}};
    window.addEventListener('tegh:client-scope-cleared',close);input.focus();void getQuickActionCatalogue().catch(()=>{});
  }
