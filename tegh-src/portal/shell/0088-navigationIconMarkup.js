  function navigationIconMarkup(label){
    const icon=(experienceMode()==='owner'?(guidedNavCodes[label]||navCodes[label]):navCodes[label])||'circle';
    const attrs='viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
    const body={
      home:'<path d="M3 10.7 12 3l9 7.7"></path><path d="M5.5 9.5V21h13V9.5"></path><path d="M9.5 21v-7h5v7"></path>',
      banking:'<path d="M3 9h18"></path><path d="M5 9v8m4-8v8m6-8v8m4-8v8"></path><path d="M2 21h20M12 3 2.5 7h19L12 3Z"></path>',
      receivables:'<path d="M5 5h9a4 4 0 0 1 4 4v10"></path><path d="m14 15 4 4 4-4"></path><path d="M4 9h7"></path>',
      payables:'<path d="M19 19h-9a4 4 0 0 1-4-4V5"></path><path d="m10 9-4-4-4 4"></path><path d="M13 15h7"></path>',
      inventory:'<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"></path><path d="m3 8 9 5 9-5"></path><path d="M12 13v8"></path>',
      ledger:'<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z"></path><path d="M7 4v16M10 8h6M10 12h6M10 16h4"></path>',
      payroll:'<circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><path d="M17 7v8m-2-2h4"></path>',
      reports:'<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"></path>',
      advanced:'<path d="M4 6h16M4 12h16M4 18h16"></path><circle cx="8" cy="6" r="2"></circle><circle cx="15" cy="12" r="2"></circle><circle cx="11" cy="18" r="2"></circle>',
      settings:'<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"></path>',
      circle:'<circle cx="12" cy="12" r="8"></circle>'
    }[icon]||'<circle cx="12" cy="12" r="8"></circle>';
    return `<svg ${attrs}>${body}</svg>`;
  }
