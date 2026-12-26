  function clientBookkeepingModeKey(){
    const user=authCache?.user?.id||authCache?.user?.email||'user',company=companyId()||'new-company';
    try{return normalizeExperienceMode(localStorage.getItem(`tegh-experience-mode-v2:${user}:${company}`)||localStorage.getItem(`tegh-experience-mode-v1:${user}`))||'accountant'}catch{return 'accountant'}
  }
