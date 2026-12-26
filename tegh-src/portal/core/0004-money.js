  const money = (cents, currency=baseCur()) => {const loc=numberLocale(),key=loc+'|'+currency;let f=moneyFormats.get(key);if(!f){f=new Intl.NumberFormat(loc,{style:'currency',currency});if(f.resolvedOptions().maximumFractionDigits<2)f=new Intl.NumberFormat(loc,{style:'currency',currency,maximumFractionDigits:2});moneyFormats.set(key,f)}return f.format((Number(cents)||0)/100)};
  // R161: id lookups for row buttons; a register binding 5,000 rows searched the whole list once per button.
  const byIdIndex=new WeakMap();
  const findById=(list,id)=>{if(!Array.isArray(list))return undefined;let index=byIdIndex.get(list);if(!index||index.size>list.length||index.source!==list.length){index=new Map();index.source=list.length;for(const item of list)if(item&&!index.has(item.id))index.set(item.id,item);byIdIndex.set(list,index)}return index.get(id)};
  const formatCanadianAmount = cents => new Intl.NumberFormat(numberLocale(),{minimumFractionDigits:2,maximumFractionDigits:2}).format((Number(cents)||0)/100);
  const parseCanadianAmountCents = value => { const text=String(value??'').trim().replace(/[$\s,]/g,''); if(!text)return 0; const amount=Number(text); return Number.isFinite(amount)?Math.round(amount*100):NaN };
  const workflowProgressKey = stepId => `tegh-bookkeeping-done:${authCache?.user?.id||'user'}:${companyId()||'company'}:${stepId}`;
  const workflowManuallyDone = stepId => { try{return localStorage.getItem(workflowProgressKey(stepId))==='1'}catch{return false} };
  const setWorkflowManuallyDone = (stepId,done=true) => { try{ if(done)localStorage.setItem(workflowProgressKey(stepId),'1'); else localStorage.removeItem(workflowProgressKey(stepId)); }catch{} };
  const displayDate = (value,options) => {
    const raw=String(value??'').trim();if(!raw)return '—';
    const normalized=/^\d{4}-\d{2}-\d{2}$/.test(raw)?`${raw}T12:00:00Z`:raw.replace(' ','T');
    const parsed=new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw)||/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)?normalized:`${normalized}Z`);
    if(Number.isNaN(parsed.getTime()))return '—';
    const loc=numberLocale(),key=loc+'|'+(options?JSON.stringify(options):'');let f=dateFormats.get(key);
    if(!f){const o={...(options||{})};if(!o.dateStyle&&!o.timeStyle&&!('weekday' in o||'year' in o||'month' in o||'day' in o))Object.assign(o,{year:'numeric',month:'numeric',day:'numeric'});f=new Intl.DateTimeFormat(loc,o);dateFormats.set(key,f)}
    return f.format(parsed);
  };
  const date = value => {if(indiaEdition()){const raw=String(value??'').trim().slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return `${raw.slice(8,10)}-${raw.slice(5,7)}-${raw.slice(0,4)}`}return displayDate(value,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})};
  const longDate = value => displayDate(value,{month:'long',day:'numeric',year:'numeric'});
  const formatDateTime = value => { try { if(!value)return '—'; const raw=String(value).replace(' ','T'), normalized=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:`${raw}Z`; const parsed=new Date(normalized); return Number.isNaN(parsed.getTime())?String(value):parsed.toLocaleString('en-CA'); } catch { return String(value||'—'); } };
