  async function clickCore(mainText,subText='',expectedPage=''){
    if(String(expectedPage).toLowerCase()==='import'||/import\s+(?:another\s+)?statement/i.test(String(subText))){openCurrentStatementImporter();return true}
    const wanted=String(mainText||'').trim().toLowerCase();
    const moduleName=Object.keys(coreRoutes).find(label=>label.toLowerCase()===wanted||label.toLowerCase().includes(wanted)||wanted.includes(label.toLowerCase()))||activeModule||'';
    const mainRoute=coreRoutes[moduleName]||'',finalRoute=expectedPage||mainRoute,token=++coreRouteToken;
    if(!moduleName||!mainRoute){reportUiIssue(mainText,'Tegh could not identify the selected destination.');toast('Page unavailable','This module does not have a valid destination.','error');return false}
    activeModule=moduleName;coreModule=moduleName;setCoreRouting(true,token);
    if($('.sra-overlay'))window.TeghAdvanced?.close?.(false);
    const directRouter=typeof window.TeghCoreNavigate==='function',initialRoute=directRouter?finalRoute:mainRoute;
    if(!nativeNavigate(initialRoute)){
      setCoreRouting(false,token);reportUiIssue(moduleName,'The application router did not accept the selected module.');toast('Page unavailable',`${moduleName} could not open. Refresh Tegh and try again.`,'error');return false;
    }
    let content=await waitForCoreRoute(initialRoute);
    if(token!==coreRouteToken)return false;
    if(!content){
      setCoreRouting(false,token);
      if(!customPage)moduleDashboard(moduleName);
      reportUiIssue(moduleName,'The selected screen did not replace the current dashboard.');toast('Page did not open',`${moduleName} stayed on its dashboard. Please try the link again.`,'error');
      return false;
    }
    if(!directRouter&&finalRoute!==mainRoute&&subText){
      const action=await waitForCoreAction(subText,2200);
      if(token!==coreRouteToken)return false;
      if(action){action.click();content=await waitForCoreRoute(finalRoute)}
      else content=null;
      if(!content){
        setCoreRouting(false,token);reportUiIssue(Array.isArray(subText)?subText[0]:subText,'The requested submodule was not rendered by the application.');if(!customPage)moduleDashboard(moduleName);toast('Page did not open',`${moduleName} stayed on its dashboard. Please try the link again.`,'error');return false;
      }
    }else if(subText&&finalRoute===mainRoute){
      const action=await waitForCoreAction(subText,2200);
      if(token!==coreRouteToken)return false;
      if(action){
        action.click();
        if(expectedPage&&expectedPage!==mainRoute)await waitForCoreRoute(expectedPage);
      }else toast('Option unavailable',`${Array.isArray(subText)?subText[0]:subText} is not available on this page yet.`,'error');
    }
    if(token!==coreRouteToken)return false;
    closeCustom();const current=coreContent();if(current){current.hidden=false;current.classList.remove('srp-core-routing');current.setAttribute('aria-busy','false')}
    setCoreRouting(false,token);coreModule=moduleFromCorePage()||moduleName;syncHistoryRoute(`core-${String(finalRoute||mainRoute).toLowerCase()}`);setActiveNavigation(coreModule);closeMobileSidebar();installCoreBack();setTimeout(installCoreBack,120);return true;
  }

  function openAdvancedWorkspace(tab,returnModule='Advanced accounting',focus='',title=''){
    const tabKey=String(tab||'dashboard').toLowerCase(),pageId=tabKey==='recurring'?'recurring-transactions':`advanced-${tabKey}`,pageTitle=title||({budgets:'Budgets',assets:'Fixed Assets',analytics:'Analytics',collections:'Collections',cashflow:'Cash Flow',recurring:'Recurring Transactions'}[tabKey]||'Advanced Accounting');
    const description=focus==='invoices'?'Create and run recurring customer invoice profiles without leaving Receivables.':focus==='bills'?'Create and run recurring vendor invoice profiles without leaving Payables.':'Plan, review and manage this work in your current company.';
    showPage(pageId,pageTitle,description,async body=>{if(tabKey==='budgets'&&isConsolidated())return budgetsMulti(body);if(oneCompanyNotice(body,`${pageTitle}: this workspace is kept separately for each company.`,tabKey==='assets'))return;if(typeof window.TeghAdvanced?.mount!=='function')throw Error('This workspace module did not load. Refresh Tegh and try again.');const host=document.createElement('section');host.className='srp-card srp-advanced-host';body.replaceChildren(host);await window.TeghAdvanced.mount(host,tabKey,{focus,showTabs:false})},{module:returnModule,back:()=>returnModule==='Reports'?openReportsDashboard():moduleDashboard(returnModule)});
  }
