  function encodeRouteContext(value){try{return encodeURIComponent(JSON.stringify(value||{}))}catch{return''}}
  function decodeRouteContext(value){try{const parsed=JSON.parse(decodeURIComponent(value||''));return parsed&&typeof parsed==='object'?parsed:{}}catch{return{}}}
