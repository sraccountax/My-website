  function sideUtilityIconMarkup(name){
    const attrs='viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
    const body={
      agent:'<path d="M12 3v3M5.6 5.6l2.1 2.1M3 12h3m-.4 6.4 2.1-2.1M12 18v3m6.4-2.6-2.1-2.1M18 12h3m-2.6-6.4-2.1 2.1"></path><circle cx="12" cy="12" r="4"></circle>',
      notifications:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path><path d="M10 21h4"></path>',
      profile:'<circle cx="12" cy="8" r="4"></circle><path d="M4.5 21a7.5 7.5 0 0 1 15 0"></path>',
      power:'<path d="M12 2v10"></path><path d="M18.4 6.6a9 9 0 1 1-12.8 0"></path>',
    }[name]||'<circle cx="12" cy="12" r="8"></circle>';
    return `<svg ${attrs}>${body}</svg>`;
  }
  function ensureSideUtilityVisual(button,name,label){
    $$(':scope > .label',button).forEach(n=>n.remove());
    let code=$('.nav-code',button);if(!code){code=document.createElement('span');code.className='nav-code';button.prepend(code)}code.classList.add('tegh-nav-icon');code.innerHTML=name==='settings'?navigationIconMarkup('My account'):sideUtilityIconMarkup(name);
    let copy=$('.nav-copy',button);if(!copy){copy=document.createElement('span');copy.className='nav-copy';button.append(copy)}let strong=$('b',copy);if(!strong){strong=document.createElement('b');copy.append(strong)}strong.textContent=label;
    button.dataset.teghFullLabel=label;button.setAttribute('aria-label',label);button.title=label;button.dataset.tooltip=label;
  }
