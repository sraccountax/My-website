  // ---------------------------------------------------------------------------------------------------------------
  function userFacingError(error,fallback='Tegh could not complete this action. Try again.'){
    const raw=typeof error==='string'?error:error?.message,text=String(raw||'').trim();
    if(!text)return fallback;
    if(/failed to fetch|networkerror|network request failed|load failed|err_(?:network|connection)|sqlstate|pdoexception|stack trace|uncaught (?:typeerror|error)|cannot read propert(?:y|ies)|undefined is not|null is not|unexpected token .*json|^the request failed \(\d+\)\.?$|<html[\s>]/i.test(text))return fallback;
    return text;
  }
