  // R171: company feed docked on the Dashboard and Guided Home (tegh-feed-r171.js). It shows the current company's
  // recent business activity from the audit trail and opens the record a post names.
  function mountCompanyFeed(){
    window.TeghLoadFeature?.('feed').then(()=>window.TeghCompanyFeed?.mount({api,companyId,
      companyName:()=>companyAccess(authCache)?.name||'',
      canSeePayroll:()=>['owner','admin','editor'].includes(String(companyAccess(authCache)?.role||'')),
      canSeeFeed:()=>{const a=companyAccess(authCache);return !a?.permissions?.length||permissionAllowed('audit.view',a)},
      openRecord:(type,id)=>type==='invoice_intel_job'?openInvoiceIntelligence({jobId:id}):openSourceRecord(type,id)})).catch(()=>{});
  }
