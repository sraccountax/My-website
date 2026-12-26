  function r15Dialog(title,markup){
    const prior=document.activeElement,scrim=document.createElement('div');scrim.className='srp-modal-scrim';
    scrim.innerHTML=`<section class="srp-modal r15-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button type="button" data-close aria-label="Close">×</button></header>${markup}</section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');
    const close=()=>{scrim.remove();repairScrollLock();prior?.focus?.()};
    $$('[data-close]',scrim).forEach(b=>b.onclick=close);scrim.onclick=e=>{if(e.target===scrim)close()};
    scrim.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close()}if(e.key==='Tab'){const items=$$('button,input,select,textarea,a[href]',scrim).filter(x=>!x.disabled&&!x.hidden&&x.getClientRects().length),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};requestAnimationFrame(()=>$('button,input',scrim)?.focus());return {scrim,close};
  }
