  function installSidebarNavigator(nav){
    $$('.srp-nav-tools',nav).forEach(node=>node.remove());
    if(nav.dataset.teghKeyboardNavigator==='5900')return;nav.dataset.teghKeyboardNavigator='5900';
    nav.addEventListener('keydown',event=>{
      const target=event.target.closest('button');if(!target||!nav.contains(target))return;
      const visible=$$('button',nav).filter(button=>!button.hidden&&!button.closest('[hidden]')&&button.getClientRects().length),index=visible.indexOf(target);
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();visible[(index+(event.key==='ArrowDown'?1:-1)+visible.length)%visible.length]?.focus();return}
      if(event.key==='Home'||event.key==='End'){event.preventDefault();visible[event.key==='Home'?0:visible.length-1]?.focus();return}
      if(event.key==='ArrowRight'&&target.classList.contains('srp-nav-parent')&&target.hasAttribute('aria-controls')){event.preventDefault();collapseOther(target);setMenuState(target,true);target.nextElementSibling?.querySelector('button')?.focus();return}
      if(event.key==='ArrowLeft'){const sub=target.closest('.srp-subnav'),parent=sub?.previousElementSibling;if(parent?.classList.contains('srp-nav-parent')){event.preventDefault();setMenuState(parent,false);parent.focus()}else if(target.classList.contains('srp-nav-parent')){event.preventDefault();setMenuState(target,false)}return}
      if(event.key==='Escape'){event.preventDefault();const sub=target.closest('.srp-subnav'),parent=sub?.previousElementSibling;if(parent?.classList.contains('srp-nav-parent')){setMenuState(parent,false);parent.focus()}else collapseOther(null)}
    });
  }

