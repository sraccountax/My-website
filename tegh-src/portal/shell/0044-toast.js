  function toast(title,message,type=''){
    $('.srp-toast')?.remove();const d=document.createElement('div'),visible=type==='error'?userFacingError(message):String(message??'');d.className=`srp-toast ${type}`;d.innerHTML=`<b>${esc(title)}</b><span>${esc(visible)}</span>`;document.body.append(d);setTimeout(()=>d.remove(),6200);
  }
  let teghActionDialog=null,teghDialogReplay=false,teghReplayPromptValue;
  function teghDialog({title,message,confirmLabel='Continue',danger=false,promptValue=null}){
    teghActionDialog?.cancel?.();
    return new Promise(resolve=>{
      const id=`tegh-action-${crypto.randomUUID()}`,scrim=document.createElement('div'),withInput=promptValue!==null,prior=document.activeElement;
      scrim.className='srp-modal-scrim tegh-action-dialog-scrim';
      scrim.innerHTML=`<section class="srp-modal tegh-action-dialog" role="${danger?'alertdialog':'dialog'}" aria-modal="true" aria-labelledby="${id}-title" aria-describedby="${id}-message"><header><div><small>${danger?'Protected action':'Review action'}</small><h2 id="${id}-title">${esc(title)}</h2></div><button type="button" data-tegh-dialog-cancel aria-label="Close">×</button></header><form><p id="${id}-message">${esc(message)}</p>${withInput?`${uiBlocksOn()?uiField("Required value",`<input name="value" value="${esc(promptValue)}" autocomplete="off" required>`):`<label>Required value<input name="value" value="${esc(promptValue)}" autocomplete="off" required></label>`}`:''}<div class="srp-actions"><button type="button" class="srp-btn secondary" data-tegh-dialog-cancel>Cancel</button><button type="submit" class="srp-btn ${danger?'danger':''}">${esc(confirmLabel)}</button></div></form></section>`;
      document.body.append(scrim);document.body.classList.add('srp-modal-open');const form=$('form',scrim),input=$('[name="value"]',scrim);let settled=false;
      const finish=value=>{if(settled)return;settled=true;scrim.remove();if(uiBlocksOn())repairScrollLock();else document.body.classList.remove('srp-modal-open');/* P3.4: keep the lock while another dialog is open */window.removeEventListener('keydown',onKey,true);teghActionDialog=null;try{prior?.focus?.()}catch{}resolve(value)};
      const onKey=event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();finish(withInput?null:false)}};teghActionDialog={cancel:()=>finish(withInput?null:false)};window.addEventListener('keydown',onKey,true);
      $$('[data-tegh-dialog-cancel]',scrim).forEach(button=>button.onclick=()=>finish(withInput?null:false));scrim.onclick=event=>{if(event.target===scrim)finish(withInput?null:false)};
      form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;finish(withInput?input.value:true)};requestAnimationFrame(()=>{(input||$('button[type="submit"]',scrim))?.focus()});
    });
  }
