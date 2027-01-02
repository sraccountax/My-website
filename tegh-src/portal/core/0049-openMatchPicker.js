  function openMatchPicker({title='Find a Match',items=[],onSelect}){
    const scrim=document.createElement('div');scrim.className='srp-modal-scrim srp-match-scrim';scrim.setAttribute('role','presentation');
    scrim.innerHTML=`<section class="srp-modal srp-match-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><div><small>Search and filter</small><h2>${esc(title)}</h2></div><button type="button" data-match-close aria-label="Close">×</button></header><form class="srp-match-filters"><label class="grow">Customer, Vendor or Reference<input name="q" type="search" autocomplete="off" placeholder="Name, number, description or reference"></label><label>Minimum Amount<input name="min" type="number" min="0" step="0.01"></label><label>Maximum Amount<input name="max" type="number" min="0" step="0.01"></label><label>From Date<input name="from" type="date"></label><label>To Date<input name="to" type="date"></label><button class="srp-btn secondary" type="button" data-match-clear>Clear</button></form><div class="srp-table-wrap"><table class="srp-table"><thead><tr><th>Date</th><th>Customer / Vendor</th><th>Reference</th><th class="srp-money">Amount</th><th>Action</th></tr></thead><tbody data-match-results></tbody></table></div><p class="srp-dashboard-empty" data-match-empty hidden>No matching entries. Clear one or more filters and try again.</p></section>`;
    document.body.append(scrim);document.body.classList.add('srp-modal-open');const form=$('.srp-match-filters',scrim),results=$('[data-match-results]',scrim),empty=$('[data-match-empty]',scrim);
    const close=()=>{scrim.remove();document.removeEventListener('keydown',onKey);repairScrollLock()};const onKey=e=>{if(e.key==='Escape'&&[...document.querySelectorAll('.srp-modal-scrim')].pop()===scrim)close()}; /* R234 V-73: only the top dialog; keep the lock for a dialog underneath */document.addEventListener('keydown',onKey);scrim.onclick=e=>{if(e.target===scrim)close()};$('[data-match-close]',scrim).onclick=close;
    const render=()=>{const data=Object.fromEntries(new FormData(form)),q=String(data.q||'').trim().toLowerCase(),min=data.min===''?null:centsFromInput(data.min),max=data.max===''?null:centsFromInput(data.max);const visible=items.filter(item=>{const hay=[item.party,item.reference,item.number,item.description].join(' ').toLowerCase(),amount=Math.abs(Number(item.amountCents||0)),day=String(item.date||'').slice(0,10);return(!q||hay.includes(q))&&(min===null||amount>=min)&&(max===null||amount<=max)&&(!data.from||day>=data.from)&&(!data.to||day<=data.to)});results.innerHTML=visible.map(item=>`<tr><td>${date(item.date)}</td><td><b>${esc(item.party||'—')}</b>${item.description?`<br><small>${esc(item.description)}</small>`:''}</td><td>${esc(item.number||item.reference||'—')}</td><td class="srp-money">${money(Math.abs(item.amountCents||0),item.currency||baseCur())}</td><td><button type="button" class="srp-btn ${item.disabled?'secondary':''}" data-match-pick="${esc(item.id)}" ${item.disabled?'disabled':''}>${item.disabled?esc(item.reason||'Unavailable'):'Select'}</button></td></tr>`).join('');empty.hidden=visible.length>0;$$('[data-match-pick]',results).forEach(button=>button.onclick=()=>{const selected=items.find(item=>String(item.id)===button.dataset.matchPick);if(!selected||selected.disabled)return;onSelect?.(selected);close()})};
    form.oninput=render;$('[data-match-clear]',form).onclick=()=>{form.reset();render()};render();requestAnimationFrame(()=>$('[name="q"]',form)?.focus());
  }
  function wireMatchPicker(select,items,config={}){
    if(!select||select.dataset.srpMatchPicker)return;select.dataset.srpMatchPicker='1';const button=document.createElement('button');button.type='button';button.className='srp-btn secondary srp-match-picker-button';button.textContent=config.buttonLabel||'Search / Filter';button.onclick=()=>openMatchPicker({title:config.title||'Find a Match',items:typeof items==='function'?items():items,onSelect:item=>{select.value=String(item.id);select.dispatchEvent(new Event('change',{bubbles:true}));config.onSelect?.(item)}});select.insertAdjacentElement('afterend',button);
  }
  function applyRequiredMarkers(root=document){
    // R120: idempotent. Earlier builds removed and re-created every marker on
    // each enhancement pass, which other observers saw as new content.
    const wanted=new Set();
    $$('input[required],select[required],textarea[required]',root).filter(control=>!control.disabled&&!control.closest('[hidden]')).forEach(control=>{
      if(control.getAttribute('aria-required')!=='true')control.setAttribute('aria-required','true');const label=control.closest('label')||(control.id?root.querySelector(`label[for="${CSS.escape(control.id)}"]`):null);if(!label)return;
      wanted.add(label);if(label.querySelector('.srp-required-marker'))return;
      const marker=document.createElement('span');marker.className='srp-required-marker';marker.textContent='•';marker.title='Mandatory field';marker.setAttribute('aria-label','Mandatory field');
      // The dot follows the label text (not the far edge of the field); text and
      // dot share one wrapper so grid/flex labels keep them on one line.
      const text=[...label.childNodes].find(node=>(node.nodeType===3&&node.textContent.trim())||(node.nodeType===1&&node.matches('span,b,strong')&&!node.matches('.r27-sr-only,.srp-required-marker')&&node.textContent.trim()&&!node.contains(control)));
      if(text?.nodeType===3){const wrap=document.createElement('span');wrap.className='srp-label-text';text.replaceWith(wrap);wrap.append(text,marker)}
      else if(text)text.append(marker);
      else label.insertBefore(marker,control.parentNode===label?control:label.firstChild);
    });
    $$('.srp-required-marker',root).forEach(marker=>{const label=marker.closest('label');if(!label||!wanted.has(label))marker.remove()});
  }
  const smallTitleWords=new Set(['a','an','and','as','at','but','by','for','from','in','into','of','on','or','per','the','to','via','with']);
  const preservedWords=new Set(['ai','ap','ar','cad','cpp','cpp2','cra','csv','ei','faq','gl','gst/hst','mfa','sr','ytd']);
  function titleCasePhrase(value){
    const words=String(value||'').split(/(\s+)/),visible=words.filter(word=>word.trim());
    return words.map((word,index)=>{
      if(!word.trim())return word;
      const parts=word.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9/]*)$/);if(!parts)return word;
      const core=parts[2],lower=core.toLowerCase(),position=visible.indexOf(word);
      if(preservedWords.has(lower))return parts[1]+lower.toUpperCase()+parts[3];
      if(position>0&&position<visible.length-1&&smallTitleWords.has(lower))return parts[1]+lower+parts[3];
      if(!/[A-Za-z]/.test(core)||/^[A-Z0-9/&.-]{2,}$/.test(core))return word;
      return parts[1]+core.charAt(0).toUpperCase()+core.slice(1).toLowerCase()+parts[3];
    }).join('');
  }
  function headingCasePhrase(value){
    const words=String(value||'').split(/(\s+)/),visible=words.filter(word=>word.trim());let position=0;
    return words.map(word=>{
      if(!word.trim())return word;
      const parts=word.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9/]*)$/);if(!parts)return word;
      const core=parts[2],lower=core.toLowerCase(),index=position++;
      if(preservedWords.has(lower))return parts[1]+lower.toUpperCase()+parts[3];
      if(index>0&&index<visible.length-1&&smallTitleWords.has(lower)&&!/[:\u2013\u2014-]$/.test(visible[index-1]||''))return parts[1]+lower+parts[3]; // R220: 'Cost of Goods Sold and Gross Margin', not 'Cost Of … And …'
      if(!/[A-Za-z]/.test(core)||/^[A-Z0-9/&.-]{2,}$/.test(core))return word;
      return parts[1]+core.charAt(0).toUpperCase()+core.slice(1).toLowerCase()+parts[3];
    }).join('');
  }
