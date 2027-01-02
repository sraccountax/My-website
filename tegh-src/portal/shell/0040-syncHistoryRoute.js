  function syncHistoryRoute(route,replace=false){
    const clean=String(route||'').trim();if(!clean||historyRestoring)return;
    const hash=`#tegh=${encodeURIComponent(clean)}${companyHashSuffix()}`;if(currentRoute===clean&&location.hash===hash)return;
    const sameRoute=currentRoute===clean;currentRoute=clean;const state={...(history.state||{}),teghRoute:clean};
    try{history[replace||sameRoute?'replaceState':'pushState'](state,'',location.pathname+location.search+hash)}catch{}
  }
