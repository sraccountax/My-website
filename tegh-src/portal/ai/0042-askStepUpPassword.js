  // R164: sensitive admin actions need a recent sign-in. When the server asks for it, collect the
  // password in a small dialog and retry the same request once with it; the password is never stored.
  function askStepUpPassword(message){
    return new Promise(resolve=>{
      const dlg=document.createElement('dialog');dlg.className='tegh-stepup';dlg.setAttribute('aria-labelledby','tegh-stepup-title');
      dlg.innerHTML='<form method="dialog"><h2 id="tegh-stepup-title">Confirm your password</h2><p></p><label>Password<input type="password" name="password" autocomplete="current-password" required></label><div class="tegh-stepup-actions"><button type="button" value="cancel">Cancel</button><button type="submit" value="ok">Confirm</button></div></form>';
      dlg.querySelector('p').textContent=message||'For security, confirm your password before making this change.';
      const input=dlg.querySelector('input'),done=v=>{dlg.close();dlg.remove();resolve(v)};
      dlg.querySelector('button[value=cancel]').addEventListener('click',()=>done(''));
      dlg.addEventListener('cancel',e=>{e.preventDefault();done('')});
      dlg.querySelector('form').addEventListener('submit',e=>{e.preventDefault();const v=input.value;input.value='';if(v)done(v)});
      document.body.appendChild(dlg);dlg.showModal();input.focus();
    });
  }
