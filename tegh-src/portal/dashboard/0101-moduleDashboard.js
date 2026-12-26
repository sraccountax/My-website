  function moduleDashboard(label,section='Activity'){
    cancelCoreRouting();coreModule='';activeModule=label;if(label==='Dashboard')return openDashboard();if(label==='Reports')return openReportsDashboard();

    const allItems=menus[label]||[],info=moduleInfo[label]||{icon:'•',title:titleCasePhrase(moduleDisplayName(label)),desc:''},sections=moduleSections[label],slugName=label.toLowerCase().replace(/\s+/g,'-'),route=`module-${slugName}`,pageTitle=info.title||titleCasePhrase(moduleDisplayName(label)),pageDescription=info.desc;showPage(route,pageTitle,pageDescription,async body=>{
      let access=null;try{access=companyAccess(await auth())}catch{}const items=allItems.filter(([name])=>menuItemAllowed(label,name,access)),itemMap=new Map(items.map(item=>[item[0],item]));
      if(label==='My account'){
        renderSettingsDashboard(body,access);return;
      }
      if(sections){
        const allGroups=['Activity','Reports'].map(group=>({group,names:(sections[group]||[]).filter(name=>itemMap.has(name))})),filled=allGroups.filter(g=>g.names.length),groups=filled.length?filled:allGroups.slice(0,1);
        body.innerHTML=`<div class="srp-sites-module-sections r32-module-overview">${groups.map(({group,names})=>`<section class="srp-sites-module-section-card srp-card" data-module-section-card="${group}"><header class="srp-sites-module-section-head"><div><span class="srp-sites-eyebrow">${group==='Activity'?'Workflows':'Analysis'}</span><h2>${group}</h2></div><span class="srp-sites-section-count" data-r221-count>${names.length} ${names.length===1?'option':'options'}</span></header><nav class="srp-sites-module-menu-grid" aria-label="${esc(label)} ${group.toLowerCase()}">${names.map((name,index)=>dashboardMenuCardMarkup(label,name,String(index+1))).join('')||'<p class="srp-sites-empty">No options are available for your access level.</p>'}</nav></section>`).join('')}</div>`;
        $$('[data-module-action-id]',body).forEach(button=>button.onclick=()=>invokeMenuAction(label,button.dataset.moduleActionId));
        return;
      }
      body.innerHTML=`<section class="srp-sites-module-panel srp-card"><header class="srp-sites-module-toolbar"><div><span class="srp-sites-eyebrow">${esc(moduleDisplayName(label))} workspace</span><h2>${esc(info.title||moduleDisplayName(label))}</h2></div></header><div class="srp-sites-info-strip"><span>i</span><div><strong>Choose a workspace</strong><p>${esc(info.desc)}</p></div></div><section class="srp-option-grid srp-sites-workspace-options">${items.map(([name])=>moduleOptionMarkup(label,name)).join('')}</section></section>`;
      $$('[data-module-action-id]',body).forEach(button=>button.onclick=()=>invokeMenuAction(label,button.dataset.moduleActionId));
    },{module:label,back:openDashboard,backLabel:'Main Dashboard',route})
  }
