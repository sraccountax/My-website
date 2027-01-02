  function r157TaxRows(text){
    const rows=r157ParseCsv(text);if(rows.length<2)throw Error('The file needs a header row and at least one tax row.');
    const norm=v=>String(v||'').toLowerCase().replace(/[^a-z%]/g,'');
    const map={code:['code','taxcode'],name:['name','codename','description'],region:['region','province'],taxName:['taxname','tax'],ratePercent:['rate%','rate','ratepercent','rate(%)'],salesAccountCode:['salesglcode','salesgl','salesaccount','salesaccountcode'],purchaseAccountCode:['purchaseglcode','purchasegl','purchaseaccount','purchaseaccountcode'],recoverable:['recoverable','itc']};
    const head=rows[0].map(norm),index={};for(const [key,names] of Object.entries(map))index[key]=head.findIndex(h=>names.includes(h));
    if(index.code<0||index.taxName<0||index.ratePercent<0)throw Error('The header must include Code, Tax name and Rate %. Download the template to see every column.');
    return rows.slice(1).map(r=>Object.fromEntries(Object.entries(index).filter(([,i])=>i>=0).map(([key,i])=>[key,String(r[i]??'').trim()])));
  }
