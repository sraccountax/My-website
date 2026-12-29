  /** @param {unknown} cents whole cents @param {string} [currency] @returns {string} */
  const money = (cents, currency=baseCur()) => {/* R241 V-77: rupee amounts always use Indian digit grouping (2,88,500), also for Indian companies outside the India Edition */const loc=currency==='INR'?'en-IN':numberLocale(),key=loc+'|'+currency;let f=moneyFormats.get(key);if(!f){f=new Intl.NumberFormat(loc,{style:'currency',currency});if((f.resolvedOptions().maximumFractionDigits??2)<2)f=new Intl.NumberFormat(loc,{style:'currency',currency,maximumFractionDigits:2});moneyFormats.set(key,f)}return f.format((Number(cents)||0)/100)};
  // R161: id lookups for row buttons; a register binding 5,000 rows searched the whole list once per button.
  const byIdIndex=new WeakMap();
  /** @template {{id?:unknown}} T @param {T[]|unknown} list @param {unknown} id @returns {T|undefined} */
  const findById=(list,id)=>{if(!Array.isArray(list))return undefined;let index=byIdIndex.get(list);if(!index||index.size>list.length||index.source!==list.length){index=new Map();index.source=list.length;for(const item of list)if(item&&!index.has(item.id))index.set(item.id,item);byIdIndex.set(list,index)}return index.get(id)};
  /** @param {unknown} cents @returns {string} */
  const formatCanadianAmount = cents => new Intl.NumberFormat(numberLocale(),{minimumFractionDigits:2,maximumFractionDigits:2}).format((Number(cents)||0)/100);
  // R231 V-67: amounts are read as decimal text, not through Number(): '0x10' and '1e3' are not amounts, and a half cent
  // rounds up (1.005 -> 1.01, -1.005 -> -1.01) instead of following the binary value (1.005*100 = 100.4999…).
  /** @param {unknown} text @returns {number} whole cents; 0 for empty text, NaN for text that is not an amount */
  const decimalTextToCents = text => { const t=String(text??'').trim().replace(/[$\s,]/g,''); if(!t)return 0; if(!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t))return NaN; const negative=t[0]==='-',[whole,fraction='']=t.replace(/^[-+]/,'').split('.'); const cents=BigInt(whole||'0')*100n+BigInt((fraction+'00').slice(0,2))+((fraction[2]||'0')>='5'?1n:0n); return Number(negative?-cents:cents)||0 };
  /** @param {unknown} value @returns {number} */
  const parseCanadianAmountCents = value => decimalTextToCents(value);
  // R237 V-75: the net of a tax-inclusive amount, exactly (amount x 100000 / (100000 + total rate in milli-percent), half away
  // from zero, as the server rounds); a float is not exact for amounts over about 90 million.
  /** @param {unknown} amountCents @param {unknown} totalMpct @returns {number} */
  const inclusiveNetCents = (amountCents,totalMpct) => { const a=BigInt(Math.trunc(Number(amountCents)||0)),d=100000n+BigInt(Math.trunc(Number(totalMpct)||0)),n=(a<0n?-a:a)*100000n,q=n/d+((n%d)*2n>=d?1n:0n); return Number(a<0n?-q:q) };
  /** @param {string} stepId */
  const workflowProgressKey = stepId => `tegh-bookkeeping-done:${authCache?.user?.id||'user'}:${companyId()||'company'}:${stepId}`;
  /** @param {string} stepId @returns {boolean} */
  const workflowManuallyDone = stepId => { try{return localStorage.getItem(workflowProgressKey(stepId))==='1'}catch{return false} };
  /** @param {string} stepId @param {boolean} [done] */
  const setWorkflowManuallyDone = (stepId,done=true) => { try{ if(done)localStorage.setItem(workflowProgressKey(stepId),'1'); else localStorage.removeItem(workflowProgressKey(stepId)); }catch{} };
  /** @param {unknown} value @param {Intl.DateTimeFormatOptions} [options] @returns {string} */
  const displayDate = (value,options) => {
    const raw=String(value??'').trim();if(!raw)return '—';
    const normalized=/^\d{4}-\d{2}-\d{2}$/.test(raw)?`${raw}T12:00:00Z`:raw.replace(' ','T');
    const parsed=new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw)||/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)?normalized:`${normalized}Z`);
    if(Number.isNaN(parsed.getTime()))return '—';
    const loc=numberLocale(),key=loc+'|'+(options?JSON.stringify(options):'');let f=dateFormats.get(key);
    if(!f){const o={...(options||{})};if(!o.dateStyle&&!o.timeStyle&&!('weekday' in o||'year' in o||'month' in o||'day' in o))Object.assign(o,{year:'numeric',month:'numeric',day:'numeric'});f=new Intl.DateTimeFormat(loc,o);dateFormats.set(key,f)}
    return f.format(parsed);
  };
  /** @param {unknown} value @returns {string} */
  const date = value => {const packDate=countryValue('shortDate',undefined,value);if(packDate!==undefined)return packDate;return displayDate(value,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})};
  /** @param {unknown} value @returns {string} */
  const longDate = value => displayDate(value,{month:'long',day:'numeric',year:'numeric'});
  /** @param {unknown} value @returns {string} */
  const formatDateTime = value => { try { if(!value)return '—'; const raw=String(value).replace(' ','T'), normalized=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:`${raw}Z`; const parsed=new Date(normalized); return Number.isNaN(parsed.getTime())?String(value):parsed.toLocaleString('en-CA'); } catch { return String(value||'—'); } };
