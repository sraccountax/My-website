  function downloadExcel(filename,title,headers,rows){try{if(!window.TeghProfessionalOutput?.reportXlsx)throw Error('The report exporter is unavailable. Reload this page and try again.');triggerDownload(window.TeghProfessionalOutput.reportXlsx(registerReportOutput(title,headers,rows)),filename.replace(/\.xls[x]?$/i,'')+'.xlsx')}catch(error){toast('Excel download unavailable',userFacingError(error),'error')}}

  // R203b: RFC 4180 reading. A quote opens a quoted field only at the start of a field; inside it, "" is a quote and the
  // closing quote must be followed by a comma or the end of the line. A quote elsewhere (an inch mark: Pipe 5") is kept
  // as text. Anything else stops validation with the row number, so one stray quote can never merge rows or shift columns.
  function parseDelimitedRows(text){
    const rows=[],source=String(text||'').replace(/^\uFEFF/,'');let row=[],cell='',quoted=false,closed=false,line=1,started=1;
    const fail=(at,why)=>{throw Error(`Line ${at} of the CSV file ${why} Correct the file and validate it again.`)};
    const endCell=()=>{row.push(closed?cell:cell.trim());cell='';closed=false};
    const endRow = () => {
      endCell();
      if (rows.length && row.slice(rows[0].length).some(value => value !== ''))
        fail(line, 'contains a value beyond the last header. Check for an unquoted comma or a missing column heading.');
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
    };
    for(let i=0;i<source.length;i++){const ch=source[i];
      if(quoted){if(ch==='"'){if(source[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else{if(ch==='\n'||(ch==='\r'&&source[i+1]!=='\n'))line++;cell+=ch}continue}
      if(closed&&ch!==','&&ch!=='\n'&&ch!=='\r'){if(ch===' '||ch==='\t')continue;fail(started,'has text after the closing quotation mark of a quoted field.')}
      if(ch==='"'&&cell.trim()===''){quoted=true;cell='';started=line;continue}
      if(ch===','){endCell();continue}
      if(ch==='\n'||ch==='\r'){if(ch==='\r'&&source[i+1]==='\n')i++;endRow();line++;started=line;continue}
      cell+=ch}
    if(quoted)fail(started,'has a quoted field that is missing its closing quotation mark.');
    endRow();return rows;
  }
  function normalizeHeader(value){return String(value??'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'')}
  function normalizeAccountType(value){const key=normalizeHeader(value);return ({asset:'asset',assets:'asset',liability:'liability',liabilities:'liability',equity:'equity',capital:'equity',income:'income',revenue:'income',revenues:'income',sales:'income',expense:'expense',expenses:'expense',costofgoodssold:'expense',cogs:'expense'}[key]||'')}
