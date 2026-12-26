  function openAdvancedTab(tab,returnModule='Advanced accounting'){return openAdvancedWorkspace(tab,returnModule)}
  function returnFromAdvanced(){
    const target=advancedReturnModule;advancedReturnModule='Advanced accounting';
    if(target==='Reports')openReportsDashboard();else openAdvancedDashboard();
  }

  /* @area core: P1 registries. Areas add their menu items and routes; the shell reads them. */
  const teghMenuRegistry=(()=>{const items=new Map();return {add(module,list){if(!items.has(module))items.set(module,[]);items.get(module).push(...list)},build(order){const menus={};for(const m of order)menus[m]=items.get(m)||[];for(const [m,list] of items)if(!(m in menus))menus[m]=list;return menus}}})();
  const teghRouteRegistry=(()=>{const table={};return {add(routes){Object.assign(table,routes)},table(){return table}}})();
