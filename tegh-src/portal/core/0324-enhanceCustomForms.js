  function enhanceCustomForms(root=document){
    const forms=[];if(root.matches?.('.srp-page form.srp-form'))forms.push(root);root.querySelectorAll?.('.srp-page form.srp-form').forEach(form=>forms.push(form));forms.filter(form=>!form.matches('.srp-filter,[data-delete-form],[data-mail-test]')&&!form.dataset.srpCustomSafety).forEach(form=>{
      form.dataset.srpCustomSafety='1';bindDirtyForm(form);if(hasCancelControl(form))return;
      const submit=form.querySelector('button[type="submit"],button:not([type])');if(!submit)return;const button=document.createElement('button');button.type='button';button.className='srp-btn secondary';button.dataset.srpCancelEdit='1';button.textContent='Cancel';button.onclick=()=>{if(!confirmDiscard(form))return;form.reset();form.dataset.srpDirty='0'};(submit.parentElement||form).append(button);
    });
  }
  function applyTitleCase(root=document){
    const headingSelectors=['.srp-page-head h1','.srp-page h2','.srp-page h3','.srp-page h4','.stage > .content > header h1','.stage > .content > header h2'];
    const selectors=['.sidebar nav button','.sidebar .side-foot button','.srp-page button','.srp-page label','.srp-page th','.stage > .content button','.stage > .content label','.stage > .content th',...headingSelectors,...(uiBlocksOn()?['.srp-page label > .srp-label-text','.stage > .content label > .srp-label-text']:[])]; // P3.3: a field drawn by uiField has its text in .srp-label-text from the start; give it the same title case the bare label text got
    const elements=[];if(root.matches?.(selectors.join(',')))elements.push(root);root.querySelectorAll?.(selectors.join(',')).forEach(element=>elements.push(element));
    const headingSet=new Set(elements.filter(element=>headingSelectors.some(selector=>element.matches(selector))));
    elements.forEach(element=>{if(element.closest('option,[contenteditable="true"],[data-command-category],[data-preserve-case]'))return;if(element.tagName==='H1'&&element.closest('.srp-page')?.dataset.preserveTitle==='1')return;/* R224 V-27: a party ledger's title is the party name as entered */[...element.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE).forEach(node=>{const raw=node.nodeValue||'',trimmed=raw.trim();if(!trimmed||trimmed.length>80||/[.!?]$/.test(trimmed)||/@/.test(trimmed)||!/[A-Za-z]/.test(trimmed))return;const converted=headingSet.has(element)?headingCasePhrase(trimmed):titleCasePhrase(trimmed);if(converted!==trimmed)node.nodeValue=raw.replace(trimmed,converted)})});
  }
