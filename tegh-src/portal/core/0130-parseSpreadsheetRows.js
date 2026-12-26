  async function parseSpreadsheetRows(file){
    if(/\.csv$/i.test(file.name))return parseDelimitedRows(await file.text());
    const XLSX=await import('/assets/xlsx-Cl_0CZaL.js');
    const book=XLSX.read(await file.arrayBuffer(),{type:'array'});
    return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:'',raw:false,dateNF:'yyyy-mm-dd'}).map(row=>row.map(cell=>String(cell)));
  }
