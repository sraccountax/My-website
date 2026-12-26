  function wireBookkeepingModeMenu(trigger,menu,choiceAttribute){
    if(!trigger||!menu)return;
    const utility=choiceAttribute==='data-utility-mode-choice';
    menu.id=utility?'tegh-utility-bookkeeping-menu':'tegh-top-bookkeeping-menu';
    menu.dataset.bookkeepingMenu='1';menu.setAttribute('aria-label','Bookkeeping mode');
    trigger.setAttribute('aria-controls',menu.id);
    $$(`[${choiceAttribute}]`,menu).forEach(button=>button.tabIndex=-1);
    if(trigger.dataset.bookkeepingMenuWired==='1')return;
    trigger.dataset.bookkeepingMenuWired='1';
    const options=()=>$$(`[${choiceAttribute}]`,menu).filter(button=>!button.disabled);
    const close=(restoreFocus=false)=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(restoreFocus&&trigger.isConnected)trigger.focus()};
    menu._teghCloseBookkeepingMenu=close;
    const open=(last=false)=>{
      $$('[data-bookkeeping-menu]').forEach(other=>{if(other!==menu)other._teghCloseBookkeepingMenu?.()});
      menu.hidden=false;trigger.setAttribute('aria-expanded','true');
      const buttons=options();(last?buttons.at(-1):buttons.find(button=>button.getAttribute('aria-checked')==='true')||buttons[0])?.focus();
    };
    trigger.onclick=event=>{event.preventDefault();event.stopPropagation();if(menu.hidden)open();else close(true)};
    trigger.onkeydown=event=>{if(!['ArrowDown','ArrowUp','Escape'].includes(event.key))return;event.preventDefault();event.stopPropagation();if(event.key==='Escape')close(true);else open(event.key==='ArrowUp')};
    menu.onclick=event=>{const button=event.target.closest?.(`[${choiceAttribute}]`);if(!button||!menu.contains(button))return;event.preventDefault();event.stopPropagation();const mode=button.getAttribute(choiceAttribute);close(true);void switchBookkeepingMode(mode)};
    menu.onkeydown=event=>{
      const buttons=options(),current=buttons.indexOf(document.activeElement);
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true)}
      else if(event.key==='Tab')close(true);
      else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();event.stopPropagation();const index=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowDown'?(current+1+buttons.length)%buttons.length:(current-1+buttons.length)%buttons.length;buttons[index]?.focus()}
    };
    if(!window.__teghBookkeepingMenuDismissInstalled){window.__teghBookkeepingMenuDismissInstalled=true;document.addEventListener('click',event=>{
      $$('[data-bookkeeping-menu]:not([hidden])').forEach(active=>{if(!active.parentElement?.contains(event.target))active._teghCloseBookkeepingMenu?.()});
    });document.addEventListener('keydown',event=>{if(event.key==='Escape')$$('[data-bookkeeping-menu]:not([hidden])').forEach(active=>active._teghCloseBookkeepingMenu?.(true))})}
  }
