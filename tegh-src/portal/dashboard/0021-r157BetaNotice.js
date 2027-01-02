  function r157BetaNotice(page,id){
    const head=$('.srp-page-head',page),h1=$('h1',head||page);if(!head||!h1)return;
    if(!$('.r157-beta-badge',h1)){const badge=document.createElement('span');badge.className='r157-beta-badge';badge.textContent='Beta';h1.appendChild(badge)}
    // The note sits at the top of the page body; the page may redraw its body, so it is put back when that happens.
    const body=$('.srp-page-body',page);if(!body)return;
    // On Upload Statement the note goes in the Bank Statement Converter card (the PDF reader); on Document Intake in
    // its upload card. Cards can be redrawn, so the note is put back when that happens.
    const target=()=>id==='bank-imports'?$$('.srp-card',body).find(card=>/Bank Statement Converter/i.test(card.querySelector('h2,h3')?.textContent||'')):$('.tegh-native-boundary',body)?.parentElement;
    const ensure=()=>{if(!page.isConnected){watch.disconnect();return}const card=target();if(!card||$('[data-r157-beta-note]',card))return;$$('[data-r157-beta-note]',body).forEach(node=>node.remove());
      const heading=card.querySelector('h2,h3');if(heading&&id==='bank-imports'&&!$('.r157-beta-badge',heading)){const badge=document.createElement('span');badge.className='r157-beta-badge';badge.textContent='Beta';heading.appendChild(badge)}
      const note=document.createElement('p');note.className='r157-beta-note';note.dataset.r157BetaNote='1';note.setAttribute('role','note');note.innerHTML=`<b>Beta.</b> ${esc(R157_BETA_NOTES[id])}`;
      const boundary=id==='document-intake'?$('.tegh-native-boundary',card):null,anchor=boundary||(heading?.closest('.srp-section-title')||heading?.parentElement);if(anchor&&anchor!==card)anchor.after(note);else card.insertBefore(note,card.firstChild)};
    const watch=new MutationObserver(ensure);ensure();watch.observe(body,{childList:true,subtree:true});
  }
