import fs from 'fs';
const src=fs.readFileSync(process.argv[2],'utf8');const a=src.indexOf('  function parseDelimitedRows(text){');const b=src.indexOf('  function normalizeHeader');
const parse=new Function(src.slice(a,b)+';return parseDelimitedRows;')();
const cases={evenAcrossRows:'Name,Type,Price\nPipe 5",Hardware,12.00\nBolt 3",Hardware,1.00\n',oddUnclosed:'Name,Price\n"Acme,10\nBeta,20\n',midQuoteLiteral:'Name,Price\nAcme "Big" Co,10\n',quotedOk:'Name,Note\n"Acme, Inc.","line1\nline2"\n',trailingAfterQuote:'Name,Price\n"Acme"x,10\n'};
for(const [k,v] of Object.entries(cases)){try{console.log(k,JSON.stringify(parse(v)))}catch(e){console.log(k,'ERROR',e.message)}}
const more={crlf:'A,B\r\n1,2\r\n',emptyQuoted:'A,B\n"",2\n',escaped:'A\n"He said ""hi"""\n',spacesAfterClose:'A,B\n"x" ,2\n',bomHeader:'﻿A,B\n1,2\n',lastNoNewline:'A,B\n1,2',quotedComma:'A,B\n"1,000.00",2\n',blankLines:'A,B\n\n1,2\n\n',lfInQuotedThenErrorRow:'A,B\n"ok\nok",1\n"bad"x,2\n'};
for(const [k,v] of Object.entries(more)){try{console.log(k,JSON.stringify(parse(v)))}catch(e){console.log(k,'ERROR',e.message)}}
