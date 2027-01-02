  function r177DashboardAllowed(){const mode=authCache?.site?.newDashboard;return !isConsolidated()&&(mode==='everyone'||(mode==='owner'&&authCache?.user?.platformRole==='platform_owner'))}
  function r177DashboardChoice(){try{return localStorage.getItem(R177_CHOICE_KEY)||''}catch{return ''}}
  function r177SetDashboardChoice(value){try{localStorage.setItem(R177_CHOICE_KEY,value)}catch{}}
  function r177UseNewDashboard(){return r177DashboardAllowed()&&r177DashboardChoice()!=='classic'}
