  function applyFinancialTableSemantics(root=document){
    const financialHeader=/\b(amount|balance|debit|credit|total|subtotal|tax|net|gross|price|cost|income|expense|cash|payable|receivable|variance|difference|budget|forecast|rate|wages?|deductions?|remittance|open balance)\b/i;
    const tables=[];if(root.matches?.('table'))tables.push(root);root.querySelectorAll?.('table').forEach(table=>tables.push(table));tables.forEach(table=>{
      if(table.matches('[data-r23-table]'))return; // Authored column/row semantics already set.
      const headers=[...table.querySelectorAll('thead tr:first-child th')];if(!headers.length)return;
      const indexes=[];headers.forEach((header,index)=>{header.setAttribute('scope','col');if(financialHeader.test((header.textContent||'').trim()))indexes.push(index)});
      if(!indexes.length)return;table.classList.add('tegh-financial-table');
      // R121: a header word such as "Budget" or "Tax" does not make a column numeric by itself
      // (the Budgets name column was right-aligned). When the body has values, most must look like amounts.
      const numericLike=/^[\s(−-]*[A-Z]{0,3}\s*[$€£¥]?\s*[-−(]?\d[\d,\s]*(\.\d+)?\)?\s*%?\s*([A-Z]{3})?$|^[—–-]$/;
      const numericIndexes=indexes.filter(index=>{const values=[...table.querySelectorAll('tbody tr')].map(row=>(row.cells?.[index]?.textContent||'').trim()).filter(Boolean);if(!values.length)return true;return values.filter(v=>numericLike.test(v)).length/values.length>=0.6});
      table.querySelectorAll('tr').forEach(row=>indexes.forEach(index=>{const cell=row.cells?.[index];if(cell)cell.classList.toggle('tegh-financial-number',numericIndexes.includes(index))}));
    });
  }
