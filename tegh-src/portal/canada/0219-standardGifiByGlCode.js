  const standardGifiByGlCode=Object.freeze({
    '1000':'1002','1050':'1001','1100':'1066','1110':'1066','1200':'1062','1300':'1484','1500':'1740','1590':'1741',
    '2000':'2707','2050':'2621','2100':'2680','2110':'2680','2200':'2700','2300':'2624','2310':'2628','2320':'2627','2330':'2627','2340':'2627','2350':'2620',
    '3000':'3500','3100':'3600','3200':'3600','4000':'8000','4100':'8230','6000':'8518','7000':'9060','7010':'8622','7020':'8762',
    '6100':'8521','6200':'9150','6300':'9225','6400':'8811','6500':'9200','6600':'8523','6700':'8860','6800':'8710','6810':'8670','6850':'8231','6900':'9281','6950':'8690','6999':'9270'
  });
  const gifiNames=Object.freeze({'1001':'Cash','1002':'Deposits in Canadian banks – Canadian currency','1062':'Trade accounts receivable','1066':'Taxes receivable','1484':'Prepaid expenses','1740':'Machinery, equipment, furniture and fixtures','1741':'Accumulated amortization','2620':'Amounts payable and accrued liabilities','2621':'Trade payables','2624':'Wages payable','2627':'Employee deductions payable','2628':'Withholding taxes payable','2680':'Taxes payable','2700':'Short-term debt','2707':'Credit card loans','3500':'Common shares','3600':'Retained earnings/deficit','3700':'Dividends declared','8000':'Trade sales of goods and services','8230':'Other revenue','8231':'Foreign exchange gains/losses','8518':'Cost of sales','8521':'Advertising','8523':'Meals and entertainment','8622':"Employer's portion of employee benefits",'8670':'Amortization of tangible assets','8690':'Insurance','8710':'Interest and bank charges','8762':'Business taxes','8811':'Office stationery and supplies','8860':'Professional fees','9060':'Salaries and wages','9150':'Computer-related expenses','9200':'Travel expenses','9225':'Telephone and telecommunications','9270':'Other expenses','9281':'Vehicle expenses','8299':'Total revenue','9368':'Total expenses','9369':'Net non-farming income','2599':'Total assets','3499':'Total liabilities','3620':'Total shareholder equity','3640':'Total liabilities and shareholder equity'});
  async function ensureStandardGifiMappings(accounts){
    if(isConsolidated()||!canadaCompany())return 0;
    // R172: only accounts known to have no GIFI code get a standard one, and the server fills blanks only.
    const rows=(accounts||[]).filter(account=>account.gifiCode!==undefined&&!String(account.gifiCode||'').trim()&&standardGifiByGlCode[String(account.code||'').trim().toUpperCase()]).map(account=>({accountId:account.id,gifiCode:standardGifiByGlCode[String(account.code||'').trim().toUpperCase()]}));
    if(!rows.length)return 0;
    await api('operations/account-mappings',{method:'POST',json:{rows,onlyBlank:true}});
    const byId=new Map(rows.map(row=>[String(row.accountId),row.gifiCode]));(accounts||[]).forEach(account=>{if(byId.has(String(account.id)))account.gifiCode=byId.get(String(account.id))});return rows.length;
  }
