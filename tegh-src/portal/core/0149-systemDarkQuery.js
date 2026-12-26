  // "System" is resolved to the device's light or dark setting and follows it when it changes.
  const systemDarkQuery=(()=>{try{return window.matchMedia('(prefers-color-scheme: dark)')}catch{return null}})();
  try{systemDarkQuery?.addEventListener('change',()=>{if(!['light','dark'].includes(teghPreferences().theme))applyTeghPreferences()})}catch{}
