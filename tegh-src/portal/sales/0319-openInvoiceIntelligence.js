  // R170: Invoice Intelligence. The screen itself is in tegh-invoice-intel-r170.js; the portal gives it the page,
  // the API client and the navigation it needs. Route "invoice-intel:<job>" reopens one invoice after refresh.
  function openInvoiceIntelligence(options={}){
    const jobId=/^[A-Za-z0-9_-]{1,64}$/.test(String(options.jobId||''))?String(options.jobId):'';
    showPage('invoice-intel','Invoice Intelligence','Read supplier invoice PDFs, check every figure and prepare draft vendor invoices. A draft posts nothing until it is issued.',async(body,page)=>{
      await Promise.all([window.TeghLoadFeature?.('invoice-intel'),window.TeghLoadFeature?.('ocr')]);
      if(!window.TeghInvoiceIntel)throw Error('Invoice Intelligence did not load. Refresh the page.');
      await window.TeghInvoiceIntel.render(body,{api,toast,esc,page,jobId,filter:options.filter||{},upload:!!options.upload,
        openJob:id=>openInvoiceIntelligence({jobId:id}),openQueue:filter=>openInvoiceIntelligence({filter}),
        openRegisterAt:billId=>openBills('view',billId),openNote:id=>openDocumentView('note',id,{side:'vendor'}),openBill:id=>openDocumentView('bill',id,{side:'vendor'}),openVendors:()=>openVendors(),openNewVendor:()=>openVendors('new')});
    },{route:jobId?`invoice-intel:${jobId}`:'invoice-intel',module:'Payables',cache:false});
  }
