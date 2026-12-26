  function registerReportOutput(title,headers,rows){
    const monetary=/^(?:total|open balance|balance|amount|gross|net|subtotal|tax|tax estimate|cpp|ei|other deductions)(?: \([^)]*\))?$/i;
    const parseMoney=value=>{const text=String(value??'').replace(/[\u00a0\u202f]/g,' ').trim(),match=text.match(/^(\()?(-)?(?:(?:CA\$|C\$|\$|CAD)\s*)?(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})(\))?$/);if(!match||!!match[1]!==!!match[5])return null;const cents=Number(match[3].replaceAll(',',''))*100+Number(match[4]);return Number.isSafeInteger(cents)?(match[1]||match[2]?-cents:cents):null};
    const columns=headers.map((label,index)=>({key:`c${index}`,label:String(label),type:monetary.test(label)&&rows.length&&rows.every(row=>parseMoney(row[index])!==null)?'money':'text'}));
    const records=rows.map(row=>Object.fromEntries(columns.map((column,index)=>[column.key,column.type==='money'?parseMoney(row[index]):String(row[index]??'')])));
    return screenReportOutput(title,{label:'Supplied register rows — current selected scope'},columns,records,{},companyAccess(authCache)?.currency||baseCur(),{orientation:columns.length>5?'landscape':'portrait',parameters:{scope:'Exactly the rows supplied by this register; no additional date range inferred.'}});
  }
