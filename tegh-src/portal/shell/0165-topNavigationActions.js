  const topNavigationActions=new Map;
  function topNavigationGroups(module){
    const access=companyAccess(authCache),groups=[];if(module==='Dashboard')return groups;
    const add=(group,name,action)=>{if(group!=='Workspace'&&!menuItemAllowed(module,name,access))return;let target=groups.find(item=>item.name===group);if(!target){target={name:group,items:[]};groups.push(target)}const id=`${slug(module)}:${slug(group)}:${slug(name)}`;topNavigationActions.set(id,action);target.items.push({id,name:module==='My account'?settingsDisplayName(name):titleCasePhrase(name)})};
    add('Workspace',`Open ${moduleDisplayName(module)} Dashboard`,()=>moduleDashboard(module));
    if(module==='My account'){settingsCategoriesForAccess(access).forEach(category=>add('Settings categories',category.name,()=>openSettingsCategory(category.id)));return groups}
    const sections=moduleSections[module];if(sections){Object.entries(sections).forEach(([group,names])=>names.forEach(name=>{const row=(menus[module]||[]).find(item=>item[0]===name);if(row)add(group,name,()=>invokeMenuAction(module,name))}));return groups}
    (menus[module]||[]).forEach(([name,action])=>add('Options',name,action));return groups;
  }
  function topNavigationModuleMark(module){return ({Dashboard:'OV',Banking:'BK',Receivables:'AR',Payables:'AP',Inventory:'IN','General ledger':'GL',Payroll:'PY',Reports:'RP','Advanced accounting':'AA','My account':'ST'})[module]||String(module||'T').slice(0,2).toUpperCase()}
  function topNavigationMenuMarkup(module,{overflow=false}={}){const groups=topNavigationGroups(module),tasks=groups.filter(group=>group.name!=='Workspace'),label=moduleDisplayName(module),settings=module==='My account';let workspace=groups.find(group=>group.name==='Workspace')?.items?.[0];if(!workspace){workspace={id:`${slug(module)}:workspace:open`};topNavigationActions.set(workspace.id,()=>moduleDashboard(module))}return `<section class="${overflow?'tegh-top-overflow-options':'tegh-top-module-menu'} ${settings?'tegh-settings-category-menu':''}" ${overflow?'data-top-overflow-options':''} role="menu" aria-label="${esc(label)} options" hidden><header class="tegh-nav-menu-head">${overflow?'<button type="button" class="tegh-nav-menu-back" role="menuitem" data-top-overflow-back aria-label="Back to all modules">←</button>':''}<span class="tegh-nav-menu-mark" aria-hidden="true">${esc(topNavigationModuleMark(module))}</span><span><small>${esc(label)}</small><b>${esc(label)}</b></span><button type="button" class="tegh-nav-open-workspace" role="menuitem" tabindex="-1" data-top-action="${esc(workspace.id)}"><span>${settings?'Settings home':'Open workspace'}</span><em aria-hidden="true">→</em></button></header>${tasks.map(group=>`<div role="group" aria-label="${esc(group.name)}"><small>${esc(group.name)}</small>${group.items.map(item=>`<button type="button" role="menuitem" tabindex="-1" data-top-action="${esc(item.id)}"><span>${esc(topMenuLabel(item.name))}</span><em aria-hidden="true">→</em></button>`).join('')}</div>`).join('')}</section>`}
  function positionTopNavigationMenu(menu){
    if(!menu||menu.hidden)return;
    const anchor=menu._teghAnchor||menu.previousElementSibling,rect=anchor?.getBoundingClientRect();if(!rect)return;
    if(window.TeghOverlayManager){
      if(window.TeghOverlayManager.active===menu)window.TeghOverlayManager.position(menu);
      else window.TeghOverlayManager.open({source:menu,trigger:anchor,panel:menu,align:'start',minWidth:280,preferredWidth:menu.classList.contains('tegh-top-more-menu')?440:600,closeOnSelect:!menu.classList.contains('tegh-top-more-menu'),onClose:()=>{menu.hidden=true;anchor.setAttribute('aria-expanded','false')}});
      return;
    }
    const gap=8,top=Math.min(rect.bottom+gap,innerHeight-80);
    const width=Math.min(menu.classList.contains('tegh-top-more-menu')?440:600,innerWidth-2*gap);
    Object.assign(menu.style,{position:'fixed',width:`${width}px`,maxWidth:`calc(100vw - ${gap*2}px)`,left:`${Math.max(gap,Math.min(rect.left,innerWidth-width-gap))}px`,right:'auto',top:`${top}px`,bottom:'auto',maxHeight:`${Math.max(64,innerHeight-top-gap)}px`});
  }
  function closeTopNavigationMenus(returnFocus=null){
    if(!returnFocus){const focusedMenu=document.activeElement?.closest?.('.tegh-top-module-menu,.tegh-top-more-menu');if(focusedMenu&&!focusedMenu.hidden)returnFocus=focusedMenu._teghAnchor||focusedMenu.previousElementSibling;}
    const activeOverlay=window.TeghOverlayManager?.active;if(activeOverlay?.matches?.('.tegh-top-module-menu,.tegh-top-more-menu'))window.TeghOverlayManager.close(activeOverlay,false);
    $$('.tegh-top-module-menu,.tegh-top-more-menu').forEach(menu=>menu.hidden=true);
    const more=$('.tegh-top-more-menu');if(more){const list=$('[data-top-more-list]',more),detail=$('[data-top-more-detail]',more);if(list)list.hidden=false;if(detail?.childNodes.length)detail.replaceChildren();}
    $$('[data-top-module],[data-top-more]').forEach(button=>button.setAttribute('aria-expanded','false'));
    if(returnFocus?.isConnected)returnFocus.focus();
  }
  function syncTopNavigationState(nav=$('.tegh-top-primary')){
    if(!nav)return;
    const buttons=$$('[data-top-module],[data-top-more]',nav),visible=buttons.filter(button=>!button.closest('[hidden]'));
    const active=$('[data-top-module].active',nav),more=$('[data-top-more]',nav),overflowActive=!!active?.closest('[hidden]');
    if(more){more.classList.toggle('active',overflowActive);if(overflowActive)more.setAttribute('aria-current','location');else more.removeAttribute('aria-current');more.title=overflowActive?`More modules · ${moduleDisplayName(active.dataset.topModule)}`:'More modules';}
    // One menubar tab stop. Arrow keys visit the other visible modules.
    const focused=visible.includes(document.activeElement)?document.activeElement:null,selected=focused||(overflowActive?more:active)||visible[0];
    buttons.forEach(button=>button.tabIndex=button===selected?0:-1);
    $$('[data-top-overflow-module]',nav).forEach(button=>{const selected=button.dataset.topOverflowModule===active?.dataset.topModule;button.classList.toggle('active',selected);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')});
  }
  function wireTopMenuKeyboard(menu,toggle){menu.addEventListener('keydown',event=>{
    const items=$$('[role="menuitem"]',menu).filter(item=>!item.disabled&&!item.closest('[hidden]')),current=items.indexOf(document.activeElement);
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeTopNavigationMenus(toggle)}
    else if(event.key==='Tab'){closeTopNavigationMenus(toggle)}
    else if(event.key==='ArrowDown'){event.preventDefault();items[(current+1+items.length)%items.length]?.focus()}
    else if(event.key==='ArrowUp'){event.preventDefault();items[(current-1+items.length)%items.length]?.focus()}
    else if(event.key==='Home'){event.preventDefault();items[0]?.focus()}
    else if(event.key==='End'){event.preventDefault();items.at(-1)?.focus()}
  })}
