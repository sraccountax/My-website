  let signOutPending=false;
  function notifySignedOutTabs(){
    const payload={type:'logout',at:Date.now()};
    try{localStorage.setItem('tegh:logout',JSON.stringify(payload))}catch{}
    try{const channel=new BroadcastChannel('tegh-session');channel.postMessage(payload);channel.close()}catch{}
  }
  async function triggerTeghSignOut(){
    if(signOutPending||!canLeaveClientScope('sign out'))return false;
    signOutPending=true;const buttons=$$('[data-r17-signout],[data-utility-signout],[data-utility-icon="signout"],[data-shell-signout]'),surface=document.createElement('div'),controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);surface.className='tegh-signout-surface';surface.setAttribute('role','status');surface.setAttribute('aria-live','polite');surface.innerHTML='<div><span class="tegh-signout-spinner" aria-hidden="true"></span><b>Signing out…</b><small>Closing this workspace securely.</small></div>';document.body.append(surface);$('.app')?.setAttribute('inert','');$('.app')?.setAttribute('aria-hidden','true');buttons.forEach(button=>{button.disabled=true;button.setAttribute('aria-busy','true')});
    try{
      const session=await auth();const response=await nativeFetch(apiUrl('auth/logout'),{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':session.csrfToken||''},signal:controller.signal});
      if(!response.ok)throw Error(response.status===401?'Your session has expired. Reload to sign in.':'Sign out could not be confirmed. Please try again.');
      clearClientScope();authCache=null;authLoadedAt=0;quickActionCatalogueCache={key:'',items:[],raw:[]};notifySignedOutTabs();surface.innerHTML='<div><b>Signed out</b><small>Opening sign in…</small></div>';if(document.documentElement.dataset.srSignInNavigation!=='pending')location.replace('/app.html?signed-out=1');return true;
    }catch(error){surface.remove();$('.app')?.removeAttribute('inert');$('.app')?.removeAttribute('aria-hidden');const message=error?.name==='AbortError'?'Sign out timed out. Check your connection and try again.':userFacingError(error);toast('Sign Out Unavailable',message,'error');return false}
    finally{clearTimeout(timeout);signOutPending=false;buttons.forEach(button=>{button.disabled=false;button.removeAttribute('aria-busy')})}
  }
