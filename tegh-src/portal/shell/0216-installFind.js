  function installFind(){const inputs=$$('input').filter(i=>/find a module|find module/i.test(i.placeholder||''));inputs.forEach(input=>{if(input.dataset.srpFind)return;input.dataset.srpFind='1';input.placeholder='Find Anything';input.setAttribute('aria-label','Find any menu, submenu or report');const box=document.createElement('div');box.className='srp-find-results';box.hidden=true;input.insertAdjacentElement('afterend',box);input.addEventListener('input',()=>{const q=input.value.trim().toLowerCase();if(!q){box.hidden=true;return}const rows=[];Object.entries(menus).forEach(([m,it])=>{if(m.toLowerCase().includes(q))rows.push([m,()=>moduleDashboard(m)]);it.forEach(([n,a])=>{if((m+' '+n).toLowerCase().includes(q))rows.push([m+' › '+n,a])})});reportCatalog.forEach(r=>{if((r.group+' '+r.name+' '+r.desc).toLowerCase().includes(q))rows.push(['Reports › '+r.name,r.action])});standalone.forEach(([n,a])=>{if(n==='Create User Account'&&!$('[data-srp-action="Create User Account"]'))return;if(n.toLowerCase().includes(q))rows.push([n,a])});const unique=rows.filter((row,index)=>rows.findIndex(x=>x[0]===row[0])===index);box.innerHTML=unique.slice(0,18).map((r,i)=>`<button data-find="${i}">${esc(titleCasePhrase(r[0]))}</button>`).join('')||'<span>No matching option</span>';box.hidden=false;$$('[data-find]',box).forEach(b=>b.onclick=()=>{unique[Number(b.dataset.find)]?.[1]();input.value='';box.hidden=true})})})}
  function installFindInteractiveLegacy5530(){
    const inputs=$$('input').filter(input=>!input.dataset.srpFindInteractive&&(/find a module|find module|find anything/i.test(input.placeholder||'')||input.matches('[data-dashboard-search]')));
    inputs.forEach(input=>{
      input.dataset.srpFindInteractive='1';input.placeholder='Find Anything';input.setAttribute('aria-label','Find any module, submenu, report, or task');
      const box=document.createElement('div');box.className='srp-find-results';box.hidden=true;box.setAttribute('role','listbox');const boxId=`srp-find-${Math.random().toString(36).slice(2)}`;box.id=boxId;input.setAttribute('aria-controls',boxId);input.insertAdjacentElement('afterend',box);
      let matches=[],activeIndex=-1;
      const updateActive=()=>{$$('[data-find-index]',box).forEach((button,index)=>{button.classList.toggle('active',index===activeIndex);button.setAttribute('aria-selected',String(index===activeIndex));if(index===activeIndex)button.scrollIntoView?.({block:'nearest'})})};
      const close=()=>{box.hidden=true;activeIndex=-1};
      const choose=index=>{const item=matches[index];if(!item)return;close();input.value='';item.action?.()};
      const render=()=>{
        const query=input.value.trim().toLowerCase();if(!query){close();return}
        matches=[];
        Object.entries(menus).forEach(([module,items])=>{
          if(module!=='Dashboard'&&module.toLowerCase().includes(query))matches.push({label:module,detail:moduleInfo[module]?.desc||'',action:()=>moduleDashboard(module)});
          items.forEach(([name])=>{const haystack=`${module} ${name} ${moduleItemDescription(name)}`.toLowerCase();if(haystack.includes(query)&&menuItemAllowed(module,name))matches.push({label:`${module} › ${name}`,detail:moduleItemDescription(name),action:()=>invokeMenuAction(module,name),id:menuActionId(module,name)})});
        });
        reportCatalog.forEach(item=>{if(`${item.group} ${item.name} ${item.desc}`.toLowerCase().includes(query))matches.push({label:`Reports › ${item.name}`,detail:item.desc,action:item.action})});
        standalone.forEach(([name,action])=>{if(name.toLowerCase().includes(query)&&!(name==='Create User Account'&&!$('[data-srp-action="Create User Account"]')))matches.push({label:name,detail:'Workspace utility',action})});
        const unique=[];const seen=new Set;matches.forEach(item=>{const key=item.id||item.label;if(!seen.has(key)){seen.add(key);unique.push(item)}});matches=unique.slice(0,18);activeIndex=matches.length?0:-1;
        box.innerHTML=matches.length?matches.map((item,index)=>`<button type="button" role="option" data-find-index="${index}" aria-selected="${index===activeIndex}"><b>${esc(titleCasePhrase(item.label))}</b><small>${esc(item.detail||'Open this workspace')}</small></button>`).join(''):'<span class="srp-find-empty">No matching option</span>';box.hidden=false;
        $$('[data-find-index]',box).forEach(button=>button.onclick=()=>choose(Number(button.dataset.findIndex)));updateActive();
      };
      input.addEventListener('input',render);input.addEventListener('focus',()=>{if(input.value.trim())render()});input.addEventListener('keydown',event=>{if(event.key==='Escape'){close();return}if(box.hidden||!matches.length)return;if(event.key==='ArrowDown'){event.preventDefault();activeIndex=(activeIndex+1)%matches.length;updateActive()}else if(event.key==='ArrowUp'){event.preventDefault();activeIndex=(activeIndex-1+matches.length)%matches.length;updateActive()}else if(event.key==='Enter'&&activeIndex>=0){event.preventDefault();choose(activeIndex)}});
    });
    if(!document.documentElement.dataset.srpFindKeyboard){document.documentElement.dataset.srpFindKeyboard='1';document.addEventListener('click',event=>{if(!event.target.closest?.('input[data-srp-find-interactive],.srp-find-results'))$$('.srp-find-results').forEach(box=>box.hidden=true)},true)}
  }
  function installFindInteractive(){
    const inputs=$$('input').filter(input=>!input.dataset.srpFindInteractive&&(/find a module|find module|find anything/i.test(input.placeholder||'')||input.matches('[data-dashboard-search]')));
    inputs.forEach(input=>{input.dataset.srpFindInteractive='5700';input.placeholder='Find anything';input.setAttribute('aria-label','Find any permitted module, submenu, report, or task');let box=input.nextElementSibling?.classList?.contains('srp-find-results')?input.nextElementSibling:null;if(!box){box=document.createElement('div');box.className='srp-find-results';box.hidden=true;input.insertAdjacentElement('afterend',box)}wireRegisteredActionSearch(input,box,{limit:18,emptyText:'No matching option.'})});
    installCanonicalSearchShortcut();
    if(!document.documentElement.dataset.teghSearchDismiss5700){document.documentElement.dataset.teghSearchDismiss5700='1';document.addEventListener('click',event=>{if(!event.target.closest?.('input[data-srp-find-interactive],.srp-find-results,[data-global-search],.tegh-utility-search'))$$('input[data-tegh-search-controller="5700"]').forEach(input=>input._teghSearchController?.close?.())},true)}
  }
  async function fixLabelsAndVisibility(root=document){
    const scope=root?.querySelectorAll?root:document,select=selector=>{const nodes=[];if(scope.matches?.(selector))nodes.push(scope);scope.querySelectorAll?.(selector).forEach(node=>nodes.push(node));return nodes},candidates=[];if(scope instanceof Element&&scope.children.length===0)candidates.push(scope);scope.querySelectorAll?.('h1,h2,h3,p,span,small,b,button').forEach(node=>{if(node.children.length===0)candidates.push(node)});
    candidates.filter(x=>/ledger today/i.test(x.textContent||'')).forEach(x=>x.textContent='Accounting activity');
    select('.prototype-pill').forEach(x=>{if(/prototype|persistent|mysql|preview/i.test(x.textContent||''))x.textContent='Live company books'});
    select('.side-foot p span b').forEach(x=>{if(x.textContent!=='Tegh')x.textContent='Tegh'});
    select('.side-foot p span small').forEach(x=>{if(x.textContent!=='Secure workspace')x.textContent='Secure workspace'});
    try{
      const a=await auth(),platform=a.user?.platformRole==='platform_owner',owner=['owner','admin'].includes(companyAccess(a)?.role);
      if(!platform){
        select('[data-test-mode],.sr-test-launcher,.sr-test-button,.sr-test-mode-button').forEach(x=>x.remove());
        select('[data-srp-menu="My account"],.srp-option-grid button,.srp-workflow-list button').filter(x=>/platform administration|system incident audit/i.test(x.textContent||'')).forEach(x=>x.remove());
      }
      if(!owner&&!platform){
        select('[data-srp-action="Create User Account"]').forEach(x=>x.remove());
        select('[data-srp-menu="My account"],.srp-option-grid button,.srp-workflow-list button').filter(x=>/create user account/i.test(x.textContent||'')).forEach(x=>x.remove());
      }
      const access=companyAccess(a);select('[data-srp-menu]').forEach(button=>{if(!menuItemAllowed(button.dataset.srpMenu,(button.textContent||'').trim(),access))button.remove()});
      if(!permissionAllowed('payroll.view',access)){const parent=select('.srp-nav-parent').find(x=>x.dataset.srpLabel==='Payroll');parent?.nextElementSibling?.classList.contains('srp-subnav')&&parent.nextElementSibling.remove();parent?.remove()}
      if(access?.role==='viewer'){const parent=select('.srp-nav-parent').find(x=>x.dataset.srpLabel==='Advanced accounting');parent?.nextElementSibling?.classList.contains('srp-subnav')&&parent.nextElementSibling.remove();parent?.remove()}
      if(access?.role)Object.entries(MODULE_VIEW_PERMISSION).forEach(([label,permission])=>{if(permissionAllowed(permission,access))return;select('.srp-nav-parent').filter(x=>x.dataset.srpLabel===label).forEach(parent=>{parent.nextElementSibling?.classList.contains('srp-subnav')&&parent.nextElementSibling.remove();parent.remove()})}); // R220 R-01
    }catch{}
  }

  function mergeNumericObjects(objects){const output={};new Set(objects.flatMap(item=>Object.keys(item||{}))).forEach(key=>{const values=objects.map(item=>item?.[key]).filter(value=>value!==undefined);output[key]=values.length&&values.every(value=>typeof value==='number')?values.reduce((sum,value)=>sum+value,0):values[0]});return output}
