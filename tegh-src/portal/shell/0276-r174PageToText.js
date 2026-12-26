  // Turn a built-in policy page into editable text (## headings, paragraphs, lists).
  function r174PageToText(html){
    const doc=new DOMParser().parseFromString(html,'text/html'),main=doc.querySelector('main'),article=main?.querySelector('article.legal')||main;
    if(!article)return {title:'',lead:'',body:''};
    const inline=node=>[...node.childNodes].map(n=>{if(n.nodeType===3)return n.textContent;if(n.nodeName==='B'||n.nodeName==='STRONG')return `**${n.textContent.trim()}**`;if(n.nodeName==='A'){const href=n.getAttribute('href')||'';return /^(https:\/\/|mailto:|\/)/i.test(href)?`[${n.textContent.trim()}](${href})`:n.textContent}return inline(n)}).join('').replace(/\s+/g,' ').trim();
    const lines=[];
    const walk=node=>{for(const el of node.children){
      if(el.matches('.legal-meta'))continue;
      if(el.tagName==='SECTION'||el.tagName==='DIV'){walk(el);continue}
      if(el.tagName==='H2')lines.push('',`## ${inline(el)}`);
      else if(el.tagName==='H3')lines.push('',`### ${inline(el)}`);
      else if(el.tagName==='P')lines.push('',inline(el));
      else if(el.tagName==='UL'||el.tagName==='OL'){lines.push('');[...el.children].forEach((li,i)=>lines.push(`${el.tagName==='OL'?`${i+1}.`:'-'} ${inline(li)}`))}
      else if(el.tagName==='TABLE'){lines.push('');[...el.querySelectorAll('tr')].forEach(tr=>{const cells=[...tr.children].map(c=>inline(c)).filter(Boolean);if(cells.length)lines.push(`- ${cells.join(' — ')}`)})}
    }};
    walk(article);
    return {title:main.querySelector('.page-intro h1')?.textContent.trim()||'',lead:main.querySelector('.page-intro .lead')?.textContent.trim()||'',body:lines.join('\n').replace(/^\n+/,'').replace(/\n{3,}/g,'\n\n')};
  }
