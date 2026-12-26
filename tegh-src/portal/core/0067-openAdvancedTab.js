  function openAdvancedTab(tab,returnModule='Advanced accounting'){return openAdvancedWorkspace(tab,returnModule)}
  function returnFromAdvanced(){
    const target=advancedReturnModule;advancedReturnModule='Advanced accounting';
    if(target==='Reports')openReportsDashboard();else openAdvancedDashboard();
  }

