  function scheduleNativeAgentOpportunistic(){
    const id=companyId();if(!id||isConsolidated())return;const key=`tegh-native-agent-opportunistic-v5000:${id}`,last=Number(localStorage.getItem(key)||0);if(Date.now()-last<30*60*1000)return;localStorage.setItem(key,String(Date.now()));/* R161: the background check records agent findings only, so it no longer cancels screens that are still loading (a large company's Match and Post showed "The workspace changed while this request was loading"). */setTimeout(()=>api('native-agent/opportunistic',{method:'POST',json:{}}).then(result=>{if((result.supervisor?.runs||[]).some(run=>Number(run.findingCount||0)>0))refreshNotices()}).catch(()=>{}),6200);
  }

  let nativeAPARModulePromise=null,payrollTaxModulePromise=null;
  function nativeAPARAdapter(){
    return {$,$$,api,esc,money,date,toast,userFacingError,workspace,showPage,moduleDashboard,openBills,openCustomerInvoice,openInvoices,openCustomers,openVendors,isConsolidated,todayIso,titleCasePhrase,auth,companyId,selectCompany:(id)=>{const value=String(id||'');if(!value)return;localStorage.setItem('sr-accountax-company',value);localStorage.setItem('sr-accountax-companies',JSON.stringify([value]));authCache=null;invalidateWorkspaceState('company-switch')}};
  }
  function nativeAPARModule(){
    if(window.TeghNativeAPAR)return Promise.resolve(window.TeghNativeAPAR);
    if(nativeAPARModulePromise)return nativeAPARModulePromise;
    if(window.TeghLoadFeature){nativeAPARModulePromise=window.TeghLoadFeature('native-ap-ar').then(()=>{if(!window.TeghNativeAPAR)throw new Error('The Document workspace did not initialize.');return window.TeghNativeAPAR}).catch(error=>{nativeAPARModulePromise=null;throw error});return nativeAPARModulePromise}
    nativeAPARModulePromise=new Promise((resolve,reject)=>{
      const source='/assets/tegh-native-ap-ar-v5600.js?v=5990-r164-tegh',existing=document.querySelector(`script[src^="/assets/tegh-native-ap-ar-v5600.js"]`);
      const ready=()=>window.TeghNativeAPAR?resolve(window.TeghNativeAPAR):reject(new Error('The Native AP/AR workspace did not initialize.'));
      if(existing){existing.addEventListener('load',ready,{once:true});existing.addEventListener('error',()=>reject(new Error('The Native AP/AR workspace could not be loaded.')),{once:true});setTimeout(()=>window.TeghNativeAPAR&&resolve(window.TeghNativeAPAR),0);return}
      const script=document.createElement('script');script.src=source;script.async=true;script.onload=ready;script.onerror=()=>reject(new Error('The Native AP/AR workspace could not be loaded.'));document.head.append(script);
    }).catch(error=>{nativeAPARModulePromise=null;throw error});
    return nativeAPARModulePromise;
  }
