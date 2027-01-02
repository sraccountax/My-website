  function installBetaNotice(){
    const text=String(authCache?.betaNotice||'').trim(),label=String(authCache?.site?.notice?.label||'Private beta · sample data only').trim(),bar=$('.topbar'),actions=$('.top-actions',bar);let note=$('[data-r155-beta-notice]');
    if(!text){note?.remove();return}
    if(!bar||!actions){setTimeout(installBetaNotice,300);return}
    if(!note){note=document.createElement('button');note.type='button';note.className='r155-beta-notice';note.dataset.r155BetaNotice='1';
      note.innerHTML='<span class="r155-beta-long"></span><span class="r155-beta-short"></span>';
      note.addEventListener('click',()=>toast(note.dataset.label||'Notice',note.dataset.full,'warning'))}
    // R174: the label comes from Site & Release Settings. Phones show a short form: "Beta" for a beta notice, the
    // label's first part when it is short, otherwise "Notice".
    const first=label.split(/\s*[·|:]\s*/)[0].trim(),short=/\bbeta\b/i.test(first)?'Beta':first.length<=10&&first?first:'Notice';
    $('.r155-beta-long',note).textContent=label;$('.r155-beta-short',note).textContent=short;note.dataset.label=label;
    // Between the company selector and the top-bar actions, where the bar has free space.
    if(note.nextElementSibling!==actions)bar.insertBefore(note,actions);
    note.dataset.full=text;note.title=text;// V-90: the spoken name starts with the words on the button (label, or its short form on phones), then the full notice.
    let spoken=text.toLowerCase().startsWith(label.toLowerCase())?text:`${label}. ${text}`;if(!spoken.toLowerCase().includes(short.toLowerCase()))spoken=`${short}: ${spoken}`;
    note.setAttribute('aria-label',spoken);
  }
