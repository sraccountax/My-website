  function quickActionSearchText(item){return [item.label,item.short_label,item.name,item.module,item.section,item.route,item.description,...(item.keywords||[]),...(Array.isArray(item.aliases)?item.aliases:[])].join(' ')}
  function normalizeQuickActionSearch(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim()}
  function quickActionSearchScore(item,query){
    const q=normalizeQuickActionSearch(query);if(!q)return 1;
    const titles=[item.label,item.short_label,item.name].map(normalizeQuickActionSearch).filter(Boolean),phrases=[...(Array.isArray(item.aliases)?item.aliases:[]),...(item.keywords||[])].map(normalizeQuickActionSearch).filter(Boolean),tokens=q.split(/\s+/);
    // Relevance tiers are deliberately separate from menu order, pins and usage.
    // A whole page name or registered alias must always beat a broad Tegh match.
    if(titles.some(title=>title===q))return 1000;
    if(phrases.some(phrase=>phrase===q))return 950;
    if(titles.some(title=>title.startsWith(q)))return 900;
    if(titles.some(title=>tokens.every(token=>title.split(' ').some(word=>word.startsWith(token)))))return 850;
    if(titles.some(title=>title.includes(q)))return 800;
    if(phrases.some(phrase=>phrase.startsWith(q)))return 750;
    // Keep short abbreviations strict; tolerate one edit in a full title word.
    const nearWord=(token,word)=>{if(token===word)return true;if(Math.min(token.length,word.length)<4||Math.abs(token.length-word.length)>1)return false;let i=0,j=0,edits=0;while(i<token.length&&j<word.length){if(token[i]===word[j]){i++;j++;continue}if(++edits>1)return false;if(token.length===word.length){if(token[i]===word[j+1]&&token[i+1]===word[j]){i+=2;j+=2}else{i++;j++}}else if(token.length>word.length)i++;else j++}return edits+(token.length-i)+(word.length-j)<=1};
    if(titles.some(title=>tokens.every(token=>title.split(' ').some(word=>word.startsWith(token)||nearWord(token,word)))))return 700;
    const aliases={pnl:'profit loss income statement','p l':'profit loss income statement',bill:'bill vendor invoice supplier invoice',bills:'bills vendor invoices supplier invoices',coa:'chart accounts',aging:'ageing aging',reconcile:'reconciliation reconcile',opening:'opening starting beginning'};
    const expanded=aliases[q]?`${q} ${aliases[q]}`:q,hay=normalizeQuickActionSearch(quickActionSearchText(item));
    if(hay.includes(q))return 650-Math.min(40,hay.indexOf(q));
    const expandedTokens=expanded.split(/\s+/).filter(Boolean),matches=expandedTokens.filter(token=>hay.includes(token));
    if(matches.length===expandedTokens.length)return 500+Math.min(40,expandedTokens.length);
    const subsequence=token=>{let at=0;for(const ch of hay){if(ch===token[at])at++;if(at===token.length)return true}return false};
    if(expandedTokens.every(token=>token.length>2&&subsequence(token)))return 200;
    return matches.length&&matches.length>=Math.ceil(expandedTokens.length*.6)?100+Math.min(40,matches.length):0;
  }
  function searchQuickActionCatalogue(catalogue,query){
    const order=item=>Number.isFinite(Number(item.sort_order))?Number(item.sort_order):9999;
    return (catalogue||[]).map(item=>({item,score:quickActionSearchScore(item,query)})).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||order(a.item)-order(b.item)||String(a.item.label||'').localeCompare(String(b.item.label||''))||String(a.item.action_id||a.item.actionId||'').localeCompare(String(b.item.action_id||b.item.actionId||''))).map(row=>row.item);
  }
