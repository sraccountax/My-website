  // R192: India says "financial year". Shared screens written for Canada say "fiscal year"; in India the words are
  // rewritten wherever they appear (text, option labels, placeholders, titles). Typed values are never touched.
  const IN_TERMS=[[/\bFiscal [Yy]ear-end\b/g,'Financial year end'],[/\bfiscal year-end\b/g,'financial year end'],[/\bFiscal Year\b/g,'Financial Year'],[/\bFiscal year\b/g,'Financial year'],[/\bfiscal year\b/g,'financial year'],[/\bfiscal-year\b/g,'financial-year'],[/GST\/HST/g,'GST'],[/\bgst Hst\b/gi,'GST']];
  const inTerm=t=>{for(const[r,v]of IN_TERMS)t=t.replace(r,v);return t};
  function inRewrite(root){if(!indiaEdition()||!root)return;
    if(root.nodeType===3){const p=root.parentElement;if(p&&!p.closest('textarea,script,style,[contenteditable]')&&/[Ff]iscal|GST\/HST|gst Hst/i.test(root.nodeValue)){const v=inTerm(root.nodeValue);if(v!==root.nodeValue)root.nodeValue=v}return}
    if(root.nodeType!==1)return;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;const hit=[];while(n=w.nextNode())if(/[Ff]iscal|GST\/HST|gst Hst/i.test(n.nodeValue))hit.push(n);hit.forEach(inRewrite);
    [root,...root.querySelectorAll('[placeholder],[title],[aria-label]')].forEach(el=>['placeholder','title','aria-label'].forEach(a=>{const v=el.getAttribute?.(a);if(v&&/[Ff]iscal|GST\/HST|gst Hst/i.test(v))el.setAttribute(a,inTerm(v))}))}
  try{new MutationObserver(list=>{if(!indiaEdition())return;for(const m of list){if(m.type==='characterData')inRewrite(m.target);else for(const n of m.addedNodes)inRewrite(n)}}).observe(document.documentElement,{childList:true,subtree:true,characterData:true})}catch{}
