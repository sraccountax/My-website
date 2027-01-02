// Loads Tegh's own client-side CSV parser and column mapping from the installed portal file (no copy of logic).
import fs from 'fs';
const src=fs.readFileSync('/srv/gate/www/assets/tegh-portal-v5990.js','utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);if(i<0||j<0)throw Error('cut '+a);return src.slice(i,j)};
const cfg=cut('  const DATA_IMPORT_CONFIG={','\n  const ',);
const fns=cut('  function parseDelimitedRows(text){','  function importMoneyCents');
const col=cut('  function importColumn(headers, aliases) {','  function importValidationPayload');
const dir=cut('  function dataImportRows(raw,config){','  function importTemplateLink');
export const {parseDelimitedRows,dataImportRows,DATA_IMPORT_CONFIG}=new Function(cfg+fns+col+dir+';return {parseDelimitedRows,dataImportRows,DATA_IMPORT_CONFIG};')();
export const rowsFromCsv=(type,text)=>dataImportRows(parseDelimitedRows(text),DATA_IMPORT_CONFIG[type]);
