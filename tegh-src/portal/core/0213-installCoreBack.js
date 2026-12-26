  function installCoreBack(){
    if(customPage||$('.sra-overlay')||coreTransitioning)return;
    const content=coreContent();if(!content)return;
    const page=String(content.dataset.page||'').toLowerCase();if(page==='home')return;
    const targetModule=moduleFromCorePage()||coreModule;if(!targetModule)return;coreModule=targetModule;
    content.hidden=false;
    let bar=$('.srp-core-backbar',content);
    if(!bar){bar=document.createElement('div');bar.className='srp-core-backbar';content.prepend(bar)}
    const targetLabel=`Back to ${titleCasePhrase(targetModule)} Dashboard`;
    let backButton=$('button',bar);
    if(!backButton||backButton.textContent!==targetLabel){bar.innerHTML=`<button class="srp-back" type="button">${esc(targetLabel)}</button>`;backButton=$('button',bar)}
    backButton.dataset.srpCoreTarget=targetModule;
    backButton.onclick=()=>moduleDashboard(targetModule);
    const legacyBacks=$$('button.back,a.back,button,a',content).filter(button=>{
      if(button.closest('.srp-core-backbar'))return false;
      const label=(button.textContent||'').trim();
      return button.matches('.back')||/^return to (?:the )?dashboard$/i.test(label);
    });
    legacyBacks.forEach(button=>{
      button.dataset.srpCoreBack=targetModule;
      button.dataset.srpCoreTarget=targetModule;
      if(button.textContent!==targetLabel)button.textContent=targetLabel;
      button.onclick=event=>{event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();moduleDashboard(targetModule)};
    });
  }
