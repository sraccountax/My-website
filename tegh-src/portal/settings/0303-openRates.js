  function openRates(){if(countryScreenBlocked('Payroll updates'))return;showPage('rates','Payroll updates','Check CRA payroll updates once for every company. Review any supported update here before choosing to use it.',async body=>{
    const a=await auth(true);if(a.user?.platformRole!=='platform_owner'){body.innerHTML='<section class="srp-card"><h2>Platform owner only</h2><p>Payroll updates are managed centrally by the Tegh Platform Owner. Each company automatically uses the approved rates for its pay date.</p></section>';return}
    let state=null,busy='',reviewedId='',errorMessage='',needsRefresh=false,notice='',cooldownWake=0,cooldownObserver=null,serverClockOffsetMs=0;
    const formatDate=value=>/^\d{4}-\d{2}-\d{2}/.test(String(value||''))?String(value).slice(0,10):'Date unavailable';
    const formatCheckedAt=value=>{
      if(!value)return'Never checked';
      const raw=String(value).trim().replace(' ','T'),normalized=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:`${raw}Z`,parsed=new Date(normalized);
      return Number.isNaN(parsed.getTime())?'Check time unavailable':`${parsed.toLocaleString('en-CA',{timeZone:'UTC',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})} UTC`;
    };
    const sourceLink=value=>{try{const url=new URL(String(value||''));if(url.protocol!=='https:'||url.username||url.password||!(url.hostname==='canada.ca'||url.hostname.endsWith('.canada.ca')))return'';return`<a class="srp-link" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">CRA source ↗</a>`}catch{return''}};
    const statusLabel=value=>({source_unavailable:'CRA source unavailable',source_wait:'Waiting as requested by CRA',restricted:'CRA request temporarily limited',timeout:'CRA response timed out',format_changed:'CRA publication format changed',software_update_needed:'Software update needed',unsupported_formula:'Software update needed',unknown_formula:'Software update needed',review_required:'Review required',ready:'Ready to review',available:'Ready to review',recent:'Checked moments ago',unchanged:'Rates are up to date',up_to_date:'Rates are up to date',no_updates:'Rates are up to date',activated:'Rates approved',applied:'Rates approved',scheduled:'Scheduled',active:'Approved',not_due:'Recently checked',verified:'Official source verified'}[value]||titleCasePhrase(String(value||'Not checked').replaceAll('_',' ')));
    const checkWindow=()=>state?.checkAvailability&&typeof state.checkAvailability==='object'?state.checkAvailability:{status:'available',canCheck:true,retryAfterSeconds:0,nextCheckAt:null};
    const acceptState=value=>{state=value;const serverAt=Date.parse(String(value?.serverTime||''));serverClockOffsetMs=Number.isFinite(serverAt)?serverAt-Date.now():0;return value};
    const checkSeconds=()=>{const availability=checkWindow(),next=Date.parse(String(availability.nextCheckAt||''));return availability.canCheck===false?Math.max(0,Number.isFinite(next)?Math.ceil((next-(Date.now()+serverClockOffsetMs))/1000):Math.ceil(Number(availability.retryAfterSeconds||0))):0};
    const checkCooling=()=>checkSeconds()>0;
    const stopCooldown=()=>{if(cooldownWake&&typeof clearTimeout==='function')clearTimeout(cooldownWake);cooldownWake=0;if(cooldownObserver){cooldownObserver.disconnect();cooldownObserver=null}};
    const canUse=release=>!needsRefresh&&release?.canActivate===true&&!!state?.lastCheck?.id&&typeof state?.revision==='string'&&state.revision.length>0;
    const effectiveRange=release=>`${formatDate(release.effectiveFrom)}${release.effectiveTo?` to ${formatDate(release.effectiveTo)}`:' onward'}`;
    const checkSummary=()=>{
      const check=state?.lastCheck;if(!check)return'No CRA check has been recorded yet.';
      if(check.status==='source_unavailable'){const message=check.message||'The CRA source could not be verified.';return /rates (?:were|are) retained/i.test(message)?message:`${message} Existing approved payroll rates are retained.`}
      if(['software_update_needed','unsupported_formula','unknown_formula'].includes(check.status))return`Software update needed. ${check.message||'This CRA formula needs a compatible software update before it can be used.'} Existing approved payroll rates are retained.`;
      return check.message||(['unchanged','up_to_date','no_updates'].includes(check.status)?'The latest checked rates are already in use.':statusLabel(check.status));
    };
    const render=()=>{
      const check=state?.lastCheck,candidates=Array.isArray(check?.releases)?check.releases:[],releases=Array.isArray(state?.releases)?[...state.releases].sort((x,y)=>String(y.effectiveFrom||'').localeCompare(String(x.effectiveFrom||''))):[],today=new Date().toISOString().slice(0,10),availability=checkWindow(),retry=checkSeconds(),cooling=!busy&&retry>0;
      body.innerHTML=`<section class="srp-card" aria-busy="${!!busy}"><div class="srp-section-title"><div><small>Platform Owner · all companies</small><h2>Payroll updates</h2><p>Tegh checks the official CRA source for you. Company details and employee information stay as they are. Income-tax verification is still required for each pay run.</p></div></div><div class="srp-actions"><button type="button" class="srp-btn" data-payroll-rate-check ${busy||cooling?'disabled':''}>${busy==='checking'?'Checking CRA…':cooling?`${availability.status==='source_wait'?'CRA wait':'Checked moments ago'} · ${retry}s`:'Check CRA updates'}</button>${errorMessage?`<button type="button" class="srp-btn secondary" data-payroll-rate-refresh ${busy?'disabled':''}>Refresh status</button>`:''}</div><p class="srp-note">Last checked: <b>${esc(formatCheckedAt(check?.checkedAt))}</b>${cooling?` · Next check: <b>${esc(formatCheckedAt(availability.nextCheckAt))}</b>. The saved result remains current.`:''}</p><div class="srp-rate-result" data-payroll-rate-status role="status" aria-live="polite" aria-atomic="true"><b>${esc(busy==='loading'?'Loading payroll updates…':busy==='checking'?'Checking CRA for updates…':busy==='activating'?'Saving your rate selection…':notice&&['recent','source_wait'].includes(state?.checkRequest?.status)?statusLabel(state.checkRequest.status):check?statusLabel(check.status):'Ready to check CRA')}</b><p>${esc(notice||checkSummary())}</p>${check?.sourceStatus?`<p>Official source check: <b>${esc(statusLabel(check.sourceStatus))}</b></p>`:''}${check?.detail?`<p>${esc(check.detail)}</p>`:''}</div>${errorMessage?`<p class="srp-note" role="alert">${esc(errorMessage)}</p>`:''}</section>
        ${state?`<section class="srp-card"><h2>Rates in use and scheduled</h2><p>All companies use the approved release that covers the pay date. A future release starts on its effective date.</p><div class="srp-table-wrap" tabindex="0" role="region" aria-label="Approved payroll releases"><table class="srp-table"><thead><tr><th scope="col">Release</th><th scope="col">Pay dates</th><th scope="col">Status</th></tr></thead><tbody>${releases.map(release=>{const from=formatDate(release.effectiveFrom),to=release.effectiveTo?formatDate(release.effectiveTo):'',period=({active:'Current',scheduled:'Scheduled',historical:'Historical'}[release.status]||(from==='Date unavailable'?statusLabel(release.status):from>today?'Scheduled':to&&to<today?'Historical':'Current'));return`<tr><td><b>${esc(release.label||release.id)}</b>${sourceLink(release.sourceUrl)?`<br>${sourceLink(release.sourceUrl)}`:''}</td><td>${esc(effectiveRange(release))}</td><td>${esc(period)}</td></tr>`}).join('')||'<tr><td colspan="3">No approved releases were returned. Check CRA updates or refresh the status.</td></tr>'}</tbody></table></div></section>`:''}
        ${candidates.length?`<section class="srp-card"><h2>Latest CRA check</h2>${candidates.map((release,index)=>`<article class="srp-rate-result"><h3>${esc(release.label||release.id)}</h3><p><b>${esc(statusLabel(release.status))}</b> · Pay dates ${esc(effectiveRange(release))}</p>${release.reason?`<p>${esc(release.reason)}</p>`:''}${sourceLink(release.sourceUrl)?`<p>${sourceLink(release.sourceUrl)}</p>`:''}${canUse(release)?`<button type="button" class="srp-btn secondary" data-payroll-rate-review="${index}" aria-expanded="${reviewedId===release.id}" aria-controls="payroll-rate-review-${index}" ${busy?'disabled':''}>Review update</button>${reviewedId===release.id?`<div id="payroll-rate-review-${index}" data-payroll-rate-review-panel><h3>Review update for all companies</h3><p><b>Effective pay dates: ${esc(effectiveRange(release))}.</b> These rates will apply automatically across all companies for those pay dates. Existing finalized pay runs keep their saved amounts.</p><div class="srp-table-wrap" tabindex="0" role="region" aria-label="Payroll rate changes"><table class="srp-table"><thead><tr><th scope="col">Rate or threshold</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>${(Array.isArray(release.changes)?release.changes:[]).map(change=>`<tr><td>${esc(change.label||'Rate')}</td><td>${esc(change.before??'—')}</td><td>${esc(change.after??'—')}</td></tr>`).join('')||'<tr><td colspan="3">No individual rate changes were supplied for this supported release.</td></tr>'}</tbody></table></div><div class="srp-actions"><button type="button" class="srp-btn" data-payroll-rate-activate="${index}" ${busy?'disabled':''}>${busy==='activating'?'Saving…':'Use these rates'}</button><button type="button" class="srp-btn secondary" data-payroll-rate-cancel ${busy?'disabled':''}>Cancel</button></div></div>`:''}`:''}</article>`).join('')}</section>`:''}`;
      $('[data-payroll-rate-check]',body).onclick=checkUpdates;
      const refresh=$('[data-payroll-rate-refresh]',body);if(refresh)refresh.onclick=load;
      $$('[data-payroll-rate-review]',body).forEach(button=>button.onclick=()=>{if(busy)return;const release=candidates[Number(button.dataset.payrollRateReview)];if(!canUse(release))return;reviewedId=reviewedId===release.id?'':release.id;render()});
      $$('[data-payroll-rate-cancel]',body).forEach(button=>button.onclick=()=>{if(busy)return;reviewedId='';render()});
      $$('[data-payroll-rate-activate]',body).forEach(button=>button.onclick=()=>activate(candidates[Number(button.dataset.payrollRateActivate)]));
      if(cooldownWake&&typeof clearTimeout==='function'){clearTimeout(cooldownWake);cooldownWake=0}
      if(cooling&&typeof setTimeout==='function')cooldownWake=setTimeout(()=>{cooldownWake=0;if('isConnected' in body&&!body.isConnected){stopCooldown();return}if(checkSeconds()<=0)state.checkAvailability={status:'available',canCheck:true,retryAfterSeconds:0,nextCheckAt:null};render()},1000);
    };
    const load=async()=>{if(busy)return;busy='loading';errorMessage='';notice='';reviewedId='';render();try{acceptState(await api('platform/payroll-rates'));needsRefresh=false}catch(error){needsRefresh=true;errorMessage=`Payroll update status could not be loaded. ${userFacingError(error)}`}finally{busy='';render()}};
    const checkUpdates=async()=>{if(busy||checkCooling())return;busy='checking';reviewedId='';errorMessage='';notice='';render();try{acceptState(await api('platform/payroll-rates/check',{method:'POST',json:{},allowConsolidated:true}));needsRefresh=false;const request=state.checkRequest||{},reused=['recent','source_wait'].includes(request.status);notice=reused?(request.message||'Tegh reused the saved CRA check result.'):'';toast(reused?'CRA result already current':state.lastCheck?.status==='source_unavailable'?'CRA source unavailable':'Payroll update check complete',notice||checkSummary(),state.lastCheck?.status==='source_unavailable'?'warning':'')}catch(error){needsRefresh=true;errorMessage=`CRA check did not complete. ${userFacingError(error)} Existing approved payroll rates are retained.`;toast('Payroll update check failed',userFacingError(error),'error')}finally{busy='';render()}};
    const activate=async release=>{
      if(busy||!canUse(release)||reviewedId!==release.id)return;
      const json={releaseId:release.id,checkId:state.lastCheck.id,expectedRevision:state.revision,confirmed:true};busy='activating';errorMessage='';notice='';render();
      try{acceptState(await api('platform/payroll-rates/activate',{method:'POST',json,allowConsolidated:true}));reviewedId='';needsRefresh=false;notice='Rates approved for all companies. Each pay date uses its effective release.';toast('Payroll rates approved',notice,'success')}
      catch(error){reviewedId='';needsRefresh=true;errorMessage=`${userFacingError(error)} Refresh status to confirm the current rates before trying again.`;toast('Payroll rate selection not confirmed',errorMessage,'error')}
      finally{busy='';render()}
    };
    const ratePage=body.closest?.('.srp-page'),ratePageHost=ratePage?.parentNode;
    if(typeof MutationObserver==='function'&&ratePageHost){cooldownObserver=new MutationObserver(()=>{if(!body.isConnected)stopCooldown()});cooldownObserver.observe(ratePageHost,{childList:true})}
    await load();
  },{module:'My account',back:openPlatformAdmin,cache:false})}

  function openSupport(){showPage('support','Support centre','Create incident reports in Tegh AI and review their progress here.',async body=>{
    const a=await auth();
    const isPlatform=a.user?.platformRole==='platform_owner';
    const canManageIncidents=['owner','admin'].includes(companyAccess(a)?.role||'');
    let activeTab='requests',incidentFilter='all',incidentDetail=null;

    const shell=content=>`<nav class="srp-support-tabs" aria-label="Support sections"><button type="button" data-support-tab="requests" class="${activeTab==='requests'?'active':''}">Support Requests</button><button type="button" data-support-tab="incidents" class="${activeTab==='incidents'?'active':''}">Incident Centre</button></nav><div data-support-content>${content}</div>`;
    const bindTabs=()=>{$$('[data-support-tab]',body).forEach(button=>button.onclick=()=>{activeTab=button.dataset.supportTab;if(activeTab==='incidents')loadIncidents();else loadRequests()})};
    const formatDateTime=value=>{try{if(!value)return '—';const raw=String(value).replace(' ','T'),normalized=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:`${raw}Z`;return new Date(normalized).toLocaleString('en-CA')}catch{return String(value||'—')}};

    const loadRequests=async()=>{
      activeTab='requests';
      try{
        const r=await api('portal/support',{params:isPlatform?{scope:'platform'}:{}});
        const content=`<div class="srp-grid">${!isPlatform?`<section class="srp-card third"><h2>Request support</h2><form class="srp-form" data-support><label class="full">Subject<input name="subject" required maxlength="200"></label><label class="full">What do you need help with?<textarea name="message" required maxlength="2000"></textarea></label><label class="full srp-check"><input type="checkbox" name="grantAccess"> Allow the platform owner temporary support access for seven days</label><div class="full"><button class="srp-btn">Send support request</button></div></form></section>`:''}<section class="srp-card" style="grid-column:span ${isPlatform?12:8}"><h2>${isPlatform?'All support requests':'Your support requests'}</h2><div class="srp-table-wrap"><table class="srp-table"><thead><tr>${isPlatform?'<th>Company</th><th>User</th>':''}<th>Subject</th><th>Message</th><th>Status</th><th>Support access</th><th>Action</th></tr></thead><tbody>${r.requests.length?r.requests.map(x=>`<tr data-id="${esc(x.id)}">${isPlatform?`<td>${esc(x.company)}</td><td>${esc(x.requestedBy)}<br><small>${esc(x.email)}</small></td>`:''}<td><b>${esc(x.subject)}</b><br><small>${date(x.createdAt)}</small></td><td>${esc(x.message)}</td><td><span class="srp-status ${esc(x.status)}">${esc(x.status)}</span>${x.resolutionNote?`<br><small>${esc(x.resolutionNote)}</small>`:''}</td><td>${x.grantAccess?`Granted until ${date(x.accessExpiresAt)}`:'Not granted'}</td><td>${isPlatform&&x.status==='pending'?'<button class="srp-btn secondary" data-start>Start</button>':''}${isPlatform&&['pending','in_progress'].includes(x.status)?' <button class="srp-btn" data-resolve>Resolve</button>':''}${!isPlatform&&x.grantAccess&&['pending','in_progress'].includes(x.status)?'<button class="srp-btn danger" data-revoke-access>Revoke access</button>':'—'}</td></tr>`).join(''):`<tr><td colspan="${isPlatform?7:5}"><div class="srp-support-empty"><b>No support requests yet</b><p>${isPlatform?'Requests sent by company users will appear here. Incident reports are available in the next tab.':'Requests you send will appear here with their status and support access.'}</p>${isPlatform?'<button type="button" class="srp-btn secondary" data-open-incident-centre>View Incident Centre</button>':''}</div></td></tr>`}</tbody></table></div></section></div>`;
        body.innerHTML=shell(content);bindTabs();
        $('[data-open-incident-centre]',body)?.addEventListener('click',()=>loadIncidents());
        $('[data-support]',body)?.addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,btn=$('button',f);if(!btn)return;btn.disabled=true;try{await api('portal/support',{method:'POST',json:{action:'create',subject:f.subject.value,message:f.message.value,grantAccess:f.grantAccess.checked}});toast('Support request sent','The platform support queue has been updated.','success');loadRequests()}catch(err){toast('Request not sent',err.message,'error');btn.disabled=false}});
        $$('[data-start]',body).forEach(b=>b.onclick=async()=>{await api('portal/support',{method:'POST',params:{scope:'platform'},json:{action:'start',id:b.closest('tr').dataset.id}});loadRequests()});
        $$('[data-resolve]',body).forEach(b=>b.onclick=async()=>{const note=prompt('Resolution note:','');if(note===null)return;await api('portal/support',{method:'POST',params:{scope:'platform'},json:{action:'resolve',id:b.closest('tr').dataset.id,resolutionNote:note}});loadRequests()});
        $$('[data-revoke-access]',body).forEach(b=>b.onclick=async()=>{await api('portal/support',{method:'POST',json:{action:'revoke_access',id:b.closest('tr').dataset.id}});loadRequests()});
      }catch(error){body.innerHTML=shell(`<section class="srp-card"><h2>Support requests did not load</h2><p>${esc(userFacingError(error))}</p><button class="srp-btn secondary" data-retry-support>Retry</button></section>`);bindTabs();$('[data-retry-support]',body).onclick=loadRequests}
    };

    const updateIncident=async(status)=>{
      if(!incidentDetail)return;
      const note=$('[name="incidentResolutionNote"]',body)?.value?.trim()||'';
      const button=$(`[data-incident-status="${status}"]`,body);if(button)button.disabled=true;
      try{await api('agent/incident-status',{method:'PUT',json:{incidentId:incidentDetail.id,status,resolutionNote:note}});toast('Incident updated',`Status changed to ${titleCasePhrase(status)}.`,'success');await loadIncidents(incidentDetail.id)}
      catch(error){toast('Incident not updated',error.message,'error');if(button)button.disabled=false}
    };

    const loadIncidents=async(selectedId='')=>{
      activeTab='incidents';
      try{
        if(selectedId){const detail=await api('agent/incidents',{params:{incidentId:selectedId}});incidentDetail=detail.incident||null}else if(!incidentDetail){incidentDetail=null}
        const result=await api('agent/incidents');
        const items=Array.isArray(result.incidents)?result.incidents:[];
        const counts={all:items.length,open:0,investigating:0,resolved:0,dismissed:0};items.forEach(item=>{if(counts[item.status]!==undefined)counts[item.status]++});
        let content='';
        if(incidentDetail){
          const item=incidentDetail,context=item.context||{};
          content=`<section class="srp-card srp-incident-detail"><div class="srp-incident-title"><button type="button" class="srp-btn secondary" data-back-incidents>← All incidents</button><div><span class="srp-status ${esc(item.status)}">${esc(item.statusLabel||titleCasePhrase(item.status))}</span><span class="srp-incident-severity ${esc(item.severity)}">${esc(item.severityLabel||titleCasePhrase(item.severity))}</span></div><h2>${esc(item.title)}</h2><small>${esc(item.categoryLabel||'Problem report')} · Reported ${esc(formatDateTime(item.createdAt))} by ${esc(item.reporterName||item.reporterEmail||'Unknown user')}</small></div><div class="srp-incident-copy"><h3>What was reported</h3><p>${esc(item.description||item.actualBehavior||'No description was recorded.')}</p><div class="srp-grid"><article><b>Screenshot</b><p>${context.screenshot?.attached?'Attached by the user':'Not attached'}</p></article><article><b>Screen</b><p>${esc([context.page?.module,context.page?.pageTitle].filter(Boolean).join(' · ')||'Not recorded')}</p></article><article><b>What the user was doing</b><p>${esc(item.stepsToReproduce||'Not recorded.')}</p></article><article><b>Expected result</b><p>${esc(item.expectedBehavior||'Not recorded.')}</p></article><article><b>Actual result</b><p>${esc(item.actualBehavior||'Not recorded.')}</p></article></div><details><summary>Technical evidence</summary><pre>${esc(JSON.stringify(context,null,2))}</pre></details></div><div class="srp-incident-resolution"><label>Resolution note<textarea name="incidentResolutionNote" rows="4" maxlength="3000" ${canManageIncidents?'':'disabled'}>${esc(item.resolutionNote||'')}</textarea></label>${item.resolvedAt?`<small>Completed ${esc(formatDateTime(item.resolvedAt))}${item.resolvedByName?` by ${esc(item.resolvedByName)}`:''}</small>`:''}${canManageIncidents?`<div class="srp-actions"><button class="srp-btn secondary" data-incident-status="investigating">Investigating</button><button class="srp-btn" data-incident-status="resolved">Resolve</button><button class="srp-btn secondary" data-incident-status="open">Reopen</button><button class="srp-btn danger" data-incident-status="dismissed">Dismiss</button></div>`:'<p>Company Owner or Admin access is required to change an incident.</p>'}</div></section>`;
        }else{
          const filtered=incidentFilter==='all'?items:items.filter(item=>item.status===incidentFilter);
          content=`<section class="srp-card"><div class="srp-incident-summary"><div><small>Incident Centre</small><h2>${counts.open+counts.investigating} active incident${counts.open+counts.investigating===1?'':'s'}</h2><p>Users can send a report from Tegh AI’s Report Issue tab, with an optional consent-based screenshot. Company Owners and Admins can review all company reports here; other users see only their own.</p></div><button type="button" class="srp-btn secondary" data-refresh-incidents>Refresh</button></div><div class="srp-incident-toolbar"><label>Status<select data-incident-filter><option value="all">All (${counts.all})</option><option value="open">Open (${counts.open})</option><option value="investigating">Investigating (${counts.investigating})</option><option value="resolved">Resolved (${counts.resolved})</option><option value="dismissed">Dismissed (${counts.dismissed})</option></select></label></div><div class="srp-incident-list">${filtered.length?filtered.map(item=>`<button type="button" data-incident-id="${esc(item.id)}"><span class="srp-status ${esc(item.status)}">${esc(item.statusLabel||titleCasePhrase(item.status))}</span><strong>${esc(item.title)}</strong><small>${esc(item.severityLabel||titleCasePhrase(item.severity))} · ${esc(formatDateTime(item.createdAt))}</small><em>›</em></button>`).join(''):`<div class="srp-empty">No incidents match this status.</div>`}</div></section>`;
        }
        body.innerHTML=shell(content);bindTabs();
        $('[data-back-incidents]',body)?.addEventListener('click',()=>{incidentDetail=null;loadIncidents()});
        $('[data-refresh-incidents]',body)?.addEventListener('click',()=>{incidentDetail=null;loadIncidents()});
        const filter=$('[data-incident-filter]',body);if(filter){filter.value=incidentFilter;filter.onchange=()=>{incidentFilter=filter.value;incidentDetail=null;loadIncidents()}}
        $$('[data-incident-id]',body).forEach(button=>button.onclick=()=>loadIncidents(button.dataset.incidentId));
        $$('[data-incident-status]',body).forEach(button=>button.onclick=()=>updateIncident(button.dataset.incidentStatus));
      }catch(error){body.innerHTML=shell(`<section class="srp-card"><h2>Incident Centre did not load</h2><p>${esc(userFacingError(error))}</p><button class="srp-btn secondary" data-retry-incidents>Retry</button></section>`);bindTabs();$('[data-retry-incidents]',body).onclick=()=>loadIncidents()}
    };

    await loadRequests();
  },{module:'My account',back:()=>openSettingsCategory('help'),backLabel:'Help'})}

  // R164 (revised): every sign-in asks for a code emailed to the registered address (or skips it on a trusted
  // device for 30 days). An authenticator app is optional; set it up here with a QR code.
  let qrLibrary=null;
  function loadQrLibrary(){if(window.qrcode)return Promise.resolve(window.qrcode);if(qrLibrary)return qrLibrary;qrLibrary=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/assets/qrcode-generator-2.0.4.js?v=5990-r164-tegh';s.onload=()=>window.qrcode?resolve(window.qrcode):reject(Error('QR code library missing'));s.onerror=()=>{qrLibrary=null;reject(Error('The QR code could not load. Use the setup key instead.'))};document.head.appendChild(s)});return qrLibrary}
  function qrSvg(text,size=200){const q=window.qrcode(0,'M');q.addData(text);q.make();const n=q.getModuleCount(),quiet=4,total=n+quiet*2,ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${total} ${total}`);svg.setAttribute('width',size);svg.setAttribute('height',size);svg.setAttribute('role','img');svg.setAttribute('aria-label','QR code for your authenticator app');svg.setAttribute('shape-rendering','crispEdges');svg.style.cssText=`width:${size}px;height:${size}px;max-width:100%;display:block`;const bg=document.createElementNS(ns,'rect');bg.setAttribute('width',total);bg.setAttribute('height',total);bg.setAttribute('fill','#fff');svg.appendChild(bg);let d='';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))d+=`M${c+quiet} ${r+quiet}h1v1h-1z`;const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('fill','#000');svg.appendChild(path);return svg}
  async function renderMfaCard(card){
    if(!card)return;
    let st;try{st=await api('auth/mfa/status')}catch(err){card.innerHTML='<h2>Two-step verification</h2><p class="srp-note">The sign-in settings could not load. Reload the page to try again.</p>';return}
    const recoveryLeft=Number(st.recoveryCodesRemaining||0),trusted=Number(st.trustedDevices||0),days=Number(st.trustDays||30);
    card.innerHTML=`<h2>Two-step verification</h2>
      <p><b>Code by email: on.</b> Every sign-in asks for a 6-digit code sent to <b data-mfa-hint></b>, except on a device you chose to trust for ${days} days.</p>
      <p>Trusted devices: <b>${trusted}</b> <button class="srp-btn secondary" data-mfa-forget ${trusted?'':'disabled'}>Forget trusted devices</button></p>
      <hr>
      ${st.enrolled?`<p><b>Authenticator app: on.</b> You can use it instead of the emailed code. Recovery codes left: <b>${recoveryLeft}</b>.</p>
        <div class="srp-actions"><button class="srp-btn secondary" data-mfa-recovery>New recovery codes</button><button class="srp-btn secondary" data-mfa-remove>Remove authenticator app</button></div>`
      :`<p><b>Authenticator app: optional.</b> Use Google Authenticator, Microsoft Authenticator, 1Password or a similar app instead of waiting for the email.</p>
        <div class="srp-actions"><button class="srp-btn" data-mfa-setup>Set up authenticator app</button></div>`}
      <div data-mfa-work hidden></div>`;
    $('[data-mfa-hint]',card).textContent=st.emailHint||'your email';
    const work=$('[data-mfa-work]',card);
    const showCodes=(codes,title)=>{work.hidden=false;work.innerHTML=`<p><b>${esc(title)}</b> Each code works once if you cannot use the app. They are shown only now; store them somewhere safe.</p><ul class="srp-mfa-codes"></ul><div class="srp-actions"><button class="srp-btn" data-mfa-done>I have saved them</button></div>`;const ul=$('ul',work);(codes||[]).forEach(c=>{const li=document.createElement('li');li.textContent=String(c);ul.appendChild(li)});$('[data-mfa-done]',work).onclick=()=>renderMfaCard(card)};
    $('[data-mfa-forget]',card)?.addEventListener('click',async()=>{const pw=await askStepUpPassword('Confirm your password to forget every trusted device. The next sign-in on each of them asks for a code.');if(!pw)return;try{const r=await api('auth/mfa/devices',{method:'POST',json:{password:pw}});toast('Trusted devices forgotten',r.message||'','success');renderMfaCard(card)}catch(err){toast('Not changed',err.message,'error')}});
    $('[data-mfa-recovery]',card)?.addEventListener('click',async()=>{const pw=await askStepUpPassword('Confirm your password to create new recovery codes. The old codes stop working.');if(!pw)return;try{const r=await api('auth/mfa/recovery-codes',{method:'POST',json:{password:pw}});showCodes(r.recoveryCodes,'New recovery codes.')}catch(err){toast('Not changed',err.message,'error')}});
    $('[data-mfa-remove]',card)?.addEventListener('click',async()=>{const pw=await askStepUpPassword('Confirm your password to remove the authenticator app. Sign-in codes will come by email.');if(!pw)return;try{const r=await api('auth/mfa/disable',{method:'POST',json:{password:pw}});toast('Authenticator app removed',r.message||'','success');renderMfaCard(card)}catch(err){toast('Not changed',err.message,'error')}});
    $('[data-mfa-setup]',card)?.addEventListener('click',async()=>{
      const pw=await askStepUpPassword('Confirm your password to set up an authenticator app.');if(!pw)return;
      let begin;try{begin=await api('auth/mfa/enroll-begin',{method:'POST',json:{password:pw}})}catch(err){toast('Setup not started',err.message,'error');return}
      work.hidden=false;$('[data-mfa-setup]',card).hidden=true;
      work.innerHTML=`<ol class="srp-mfa-steps"><li>Scan this QR code with your authenticator app.<div class="srp-mfa-qr" data-mfa-qr></div>Can't scan? Enter this key instead: <code class="srp-mfa-key" data-mfa-key></code></li>
        <li><label>Enter the 6-digit code the app shows<input data-mfa-code inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456"></label></li></ol>
        <div class="srp-actions"><button class="srp-btn" data-mfa-confirm>Turn on authenticator app</button><button class="srp-btn secondary" data-mfa-cancel>Cancel</button></div>`;
      $('[data-mfa-key]',work).textContent=String(begin.secret||'').replace(/(.{4})/g,'$1 ').trim();
      try{await loadQrLibrary();$('[data-mfa-qr]',work).appendChild(qrSvg(String(begin.otpauthUri||'')))}catch(err){$('[data-mfa-qr]',work).textContent=err.message}
      $('[data-mfa-code]',work).focus();
      $('[data-mfa-cancel]',work).onclick=()=>renderMfaCard(card);
      $('[data-mfa-confirm]',work).onclick=async()=>{const btn=$('[data-mfa-confirm]',work);btn.disabled=true;try{const r=await api('auth/mfa/enroll-confirm',{method:'POST',json:{code:$('[data-mfa-code]',work).value.trim()}});authCache=null;showCodes(r.recoveryCodes,'Authenticator app is on. Save these recovery codes.')}catch(err){btn.disabled=false;toast('Code not accepted',err.message,'error')}};
    });
  }
  function openAccount(){showPage('account-access','Account & Access','Manage your account, companies, security and users in one place.',async body=>{
    const a=await auth(true),companies=a.companies||[],isPlatformOwner=a.user?.platformRole==='platform_owner';
    const selected=companies.find(c=>c.id===companyId())||companies[0]||null,canManageUsers=['owner','admin'].includes(selected?.role||'');
    body.innerHTML=`<nav class="srp-support-tabs srp-account-tabs" aria-label="Account and access sections"><button type="button" data-account-tab="profile" class="active" aria-current="page">Your Account</button>${canManageUsers?'<button type="button" data-account-tab="users">Users</button>':''}</nav><div class="srp-grid">
      <section class="srp-card third">
        <h2>Profile</h2>
        <form class="srp-form" data-profile>
          ${uiBlocksOn()?uiField("Display name",`<input name="displayName" value="${esc(a.user?.displayName||'')}" autocomplete="name" required maxlength="160">`,"full"):`<label class="full">Display name<input name="displayName" value="${esc(a.user?.displayName||'')}" autocomplete="name" required maxlength="160"></label>`}
          <label class="full">Email address<input value="${esc(a.user?.email||'')}" disabled></label>
          <div class="full"><button class="srp-btn">Save profile</button></div>
        </form>
        <div class="srp-plan"><b>Active account</b><span>Role: ${esc(isPlatformOwner?'Platform owner':'Member')}</span></div>
      </section>
      <section class="srp-card" style="grid-column:span 8">
        <h2>Company access</h2>
        <p>Each company keeps its accounting records, users, backups, payroll and reports separate.</p>
        <div class="srp-table-wrap"><table class="srp-table"><thead><tr><th>Company</th><th>Role</th>${isPlatformOwner?'<th>Mode</th><th>Expiry</th>':''}<th>Action</th></tr></thead><tbody>${companies.length?companies.map(c=>`<tr data-account-company="${esc(c.id)}"><td><b>${esc(c.name)}</b>${c.id===selected?.id?'<br><small>Currently selected</small>':''}</td><td>${esc(c.roleLabel||titleCasePhrase(c.role))}</td>${isPlatformOwner?`<td>${c.isTestMode?'Test':'Standard'}</td><td>${c.testExpiresAt?date(c.testExpiresAt):'—'}</td>`:''}<td><div class="srp-row-actions">${c.id===selected?.id?'':`<button class="srp-btn secondary" data-switch-company="${esc(c.id)}">Open</button>`}<button class="srp-btn secondary" data-edit-account-company="${esc(c.id)}">Edit</button>${c.role==='owner'&&!c.isTestMode?`<button class="srp-btn secondary" data-archive-account-company="${esc(c.id)}">Archive</button><button class="srp-btn danger" data-delete-account-company="${esc(c.id)}">Request deletion</button>`:''}</div></td></tr>`).join(''):`<tr><td colspan="${isPlatformOwner?5:3}" class="srp-empty">No companies yet.</td></tr>`}</tbody></table></div>
        <div class="srp-actions"><button class="srp-btn" data-add-company>Add company or client file</button><button class="srp-btn secondary" data-company-details ${selected?'':'disabled'}>Company details</button><button class="srp-btn secondary" data-backup ${selected?'':'disabled'}>Backup & restore</button></div>
      </section>
      <section class="srp-card r159-archived" style="grid-column:span 8" data-r159-archived hidden></section>
      <section class="srp-card half">
        <h2>Password & security</h2>
        <form class="srp-form" data-password>
          ${uiBlocksOn()?uiField("Current password",`<input name="currentPassword" type="password" autocomplete="current-password" required>`,"full"):`<label class="full">Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label>`}
          ${uiBlocksOn()?uiField("New password",`<input name="newPassword" type="password" autocomplete="new-password" minlength="12" required>`):`<label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="12" required></label>`}
          ${uiBlocksOn()?uiField("Confirm new password",`<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required>`):`<label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required></label>`}
          <div class="full"><button class="srp-btn">Change password</button></div>
        </form>
      </section>
      <section class="srp-card half" data-mfa-card><h2>Two-step verification</h2><p>Loading…</p></section>
    </div>`;
    void renderMfaCard($('[data-mfa-card]',body));
    $('[data-account-tab="users"]',body)?.addEventListener('click',openUsers);
    $('[data-profile]',body).onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,btn=$('button',f);if(!btn)return;btn.disabled=true;try{await api('auth/profile',{method:'PUT',json:{displayName:f.displayName.value}});authCache=null;toast('Profile updated','Your display name was saved.','success');openAccount()}catch(err){toast('Profile not updated',err.message,'error');btn.disabled=false}};
    $('[data-password]',body).onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,btn=$('button',f);if(!btn)return;if(f.newPassword.value!==f.confirmPassword.value){toast('Passwords do not match','Enter the same new password in both fields.','error');return}btn.disabled=true;try{await api('auth/change-password',{method:'POST',json:{currentPassword:f.currentPassword.value,newPassword:f.newPassword.value}});f.reset();toast('Password changed','Other signed-in sessions were closed.','success')}catch(err){toast('Password not changed',err.message,'error')}finally{btn.disabled=false}};
    $$('[data-switch-company]',body).forEach(b=>b.onclick=()=>{localStorage.setItem('sr-accountax-company',b.dataset.switchCompany);(window.teghPlainReload||(()=>location.reload()))()});
    $$('[data-edit-account-company]',body).forEach(b=>b.onclick=()=>openCompanyDetails(b.dataset.editAccountCompany));
    $$('[data-delete-account-company]',body).forEach(b=>b.onclick=()=>openDeleteCompany(companies.find(c=>c.id===b.dataset.deleteAccountCompany)));
    $$('[data-archive-account-company]',body).forEach(b=>b.onclick=()=>r159ArchiveCompany(companies.find(c=>c.id===b.dataset.archiveAccountCompany),b));
    void r159ArchivedCard($('[data-r159-archived]',body));
    $('[data-add-company]',body).onclick=openCreateCompany;
    $('[data-company-details]',body).onclick=openCompanyDetails;
    $('[data-backup]',body).onclick=openBackup;
  })}

