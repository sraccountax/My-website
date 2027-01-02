  // R184: Report Builder (Site & Release Settings › Release › Report Builder decides who sees it).
  function reportBuilderAllowed(){/* R212: available to everyone */const mode='everyone';return mode==='everyone'||(mode==='owner'&&authCache?.user?.platformRole==='platform_owner')}
  function openReportBuilder(){
    if(!reportBuilderAllowed()){toast('Report Builder is off','A platform owner can switch it on in Site & Release Settings.','warning');return}
    showPage('report-builder','Report Builder','Build your own report from your books: choose the rows, what goes side by side, the amounts to add up and the filters. Reports only read the books; they never change them.',async body=>{
      body.innerHTML='<p class="srp-report-loading" role="status">Opening the Report Builder…</p>';
      await window.TeghLoadFeature('report-builder-r184');
      window.TeghReportBuilder.mount(body,{api,esc,toast,userFacingError,money:cents=>money(cents,baseCur()),canExport:()=>permissionAllowed('reports.export'),fiscalYearEnd:()=>String(companyAccess(authCache)?.fiscalYearEnd||'12-31')});
    },{module:'Reports',back:openReportsDashboard,route:'report-builder'});
  }
