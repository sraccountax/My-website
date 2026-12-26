  function wireR144Links(host,items){$$('[data-r144-brief-link]',host).forEach(b=>b.onclick=()=>r144OpenLink(items[Number(b.dataset.r144BriefLink)]?.link||{}))}
