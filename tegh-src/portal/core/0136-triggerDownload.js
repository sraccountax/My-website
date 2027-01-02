  function triggerDownload(blob,filename){if(window.TeghDownloads)return window.TeghDownloads.save(blob,filename);const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1800)}
  // R164: spreadsheet formula injection guard. A cell that would start a formula (=, +, @, tab, CR, or - not followed
  // by a plain number) is prefixed with an apostrophe so Excel and Sheets show it as text.
  function csvSafeCell(value){let text=String(value??'');if(/^[\s\uFEFF]*[=+@\t\r]/.test(text)||(/^[\s\uFEFF]*-/.test(text)&&!/^\s*-(?:\d+(?:\.\d+)?|-*)\s*$/.test(text)))text="'"+text;return `"${text.replaceAll('"','""')}"`}
  function downloadCsv(filename,headers,rows){const csv='\ufeff'+[headers,...rows].map(row=>row.map(csvSafeCell).join(',')).join('\n');triggerDownload(new Blob([csv],{type:'text/csv;charset=utf-8'}),filename)}
