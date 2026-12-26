  function standardPeriod(key,fiscalYearEnd='12-31'){
    const today=todayIso(),now=new Date(`${today}T12:00:00`),year=now.getFullYear(),month=now.getMonth(),quarter=Math.floor(month/3);
    const first=(y,m,d=1)=>isoLocal(new Date(y,m,d)),last=(y,m)=>isoLocal(new Date(y,m+1,0));
    if(key==='this-month')return{start:first(year,month),end:today};
    if(key==='last-month'){const d=new Date(year,month-1,1);return{start:first(d.getFullYear(),d.getMonth()),end:last(d.getFullYear(),d.getMonth())}}
    if(key==='this-quarter')return{start:first(year,quarter*3),end:today};
    if(key==='last-quarter'){const d=new Date(year,quarter*3-3,1),q=Math.floor(d.getMonth()/3);return{start:first(d.getFullYear(),q*3),end:last(d.getFullYear(),q*3+2)}}
    if(key==='this-year')return{start:`${year}-01-01`,end:today};
    if(key==='last-year')return{start:`${year-1}-01-01`,end:`${year-1}-12-31`};
    const fy=String(fiscalYearEnd||'12-31').match(/^(\d{2})-(\d{2})$/),mm=Number(fy?.[1]||12),dd=Number(fy?.[2]||31);
    let end=new Date(year,mm-1,dd,12);if(now<=end)end=new Date(year-1,mm-1,dd,12);const start=new Date(end);start.setDate(start.getDate()+1);
    if(key==='fiscal-ytd')return{start:isoLocal(start),end:today};
    if(key==='all-time')return{start:'2000-01-01',end:today};
    if(key==='previous-fiscal'){const previousEnd=new Date(start);previousEnd.setDate(previousEnd.getDate()-1);const previousStart=new Date(previousEnd);previousStart.setFullYear(previousStart.getFullYear()-1);previousStart.setDate(previousStart.getDate()+1);return{start:isoLocal(previousStart),end:isoLocal(previousEnd)}}
    return{start:`${year}-01-01`,end:today};
  }
  function periodOptions(fiscalYearEnd='12-31'){
    const fy=indiaEdition()?'financial year':'fiscal year',F=indiaEdition()?'Financial year':'Fiscal year',d=v=>indiaEdition()?`${v.slice(8,10)}-${v.slice(5,7)}-${v.slice(0,4)}`:v;
    const items=[['fiscal-ytd',`${F} to date`],['this-month','This month'],['last-month','Last month'],['this-quarter','This quarter'],['last-quarter','Last quarter'],['this-year','This calendar year'],['last-year','Last calendar year'],['previous-fiscal',`Previous ${fy}`]];
    return items.map(([key,label])=>{const range=standardPeriod(key,fiscalYearEnd);return `<option value="${key}">${label} (${d(range.start)} to ${d(range.end)})</option>`}).join('')+'<option value="custom">Custom date range</option>';
  }
