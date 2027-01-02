  function importMoneyCents(value){
    if(value===null||value===undefined||String(value).trim()==='')return null;let text=String(value).trim(),negative=false;if(/^\(.*\)$/.test(text)){negative=true;text=text.slice(1,-1)}text=text.replace(/(?:CAD|USD|EUR|GBP|AUD|NZD|INR)/ig,'').replace(/[$£€₹,%\s,]/g,'');if(text==='')return null;const amount=Number(text);if(!Number.isFinite(amount))throw Error(`Opening balance "${String(value)}" is not a valid amount.`);return Math.round((negative?-amount:amount)*100);
  }
