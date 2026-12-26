  function taxRatePctText(mpct){const v=Number(mpct||0)/1000;return Math.round(v*100)===v*100?String(Number(v.toFixed(2))):String(v)}
  function taxCodeStarter(province){
    const code=String(province||'').toUpperCase(),p=SALES_TAX_PROVINCES[code];if(!p)return null;
    const gst={name:'GST',ratePercent:'5',sales:'2100',purchase:'1100',recoverable:true};
    if(p.kind==='hst')return {code,name:`${p.name.replace(/^the /,'')} HST`,components:[{name:'HST',ratePercent:taxRatePctText(p.hst*10),sales:'2100',purchase:'1100',recoverable:true}]};
    if(p.kind==='gst')return {code,name:`${p.name.replace(/^the /,'')} GST`,components:[gst]};
    const pstName=salesTaxPstName(code);return {code,name:`${p.name} GST + ${pstName}`,components:[gst,{name:pstName,ratePercent:taxRatePctText(p.pst*10),sales:code==='QC'?'2115':'2110',purchase:code==='QC'?'1115':(p.recoverable?'1110':''),recoverable:!!p.recoverable}]};
  }
  function taxRegionLabel(region){const r=String(region||'').toUpperCase();if(!r)return 'Chosen by hand';if(CA_PROVINCE_CODES.includes(r))return `${r} · Canada`;const [cc,...rest]=r.split('-'),name=(TEGH_COUNTRIES.find(([c])=>c===cc)||[cc,cc])[1];return rest.length?`${rest.join('-')} · ${name}`:name}
