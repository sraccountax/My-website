import fs from 'fs';
const src=fs.readFileSync(process.argv[2],'utf8');const a=src.indexOf('  function parseDelimitedRows(text){');const b=src.indexOf('  function normalizeHeader');
const parse=new Function(src.slice(a,b)+';return parseDelimitedRows;')();
const cases={evenAcrossRows:'Name,Type,Price\nPipe 5",Hardware,12.00\nBolt 3",Hardware,1.00\n',oddUnclosed:'Name,Price\n"Acme,10\nBeta,20\n',midQuoteLiteral:'Name,Price\nAcme "Big" Co,10\n',quotedOk:'Name,Note\n"Acme, Inc.","line1\nline2"\n',trailingAfterQuote:'Name,Price\n"Acme"x,10\n'};
for(const [k,v] of Object.entries(cases)){try{console.log(k,JSON.stringify(parse(v)))}catch(e){console.log(k,'ERROR',e.message)}}
