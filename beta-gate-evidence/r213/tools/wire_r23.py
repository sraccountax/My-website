import sys
f = sys.argv[1]
s = open(f).read()
pairs = [
    ("if(['invoice-register','bill-register'].includes(m.definitionKey))return ['number','documentKind',",
     "if(['invoice-register','bill-register','document-register'].includes(m.definitionKey))return ['number','documentKind',"),
    ("if(c.key==='number'&&s.m.definitionKey==='invoice-register')return button(",
     "if(c.key==='number'&&s.m.definitionKey==='document-register')return button(text,()=>{const P=window.TeghPortal,id=documentID(row);if(row.direction==='purchase')P?.openDocumentView?.('bill',id);else P?.openInvoiceDetails?.(id);},{'class':'r23-record-link','aria-label':'Open '+text,'data-tegh-route':(row.direction==='purchase'?'document-view:bill:':'invoice-detail:')+String(documentID(row)||''),title:'Ctrl+click to open in a new tab'}); /* R213 */if(c.key==='number'&&s.m.definitionKey==='invoice-register')return button("),
    ("open('note',String(row.noteId||row.id||''),{side:s.m.definitionKey==='bill-register'?'vendor':'customer'});",
     "open('note',String(row.noteId||row.id||''),{side:s.m.definitionKey==='bill-register'||row.direction==='purchase'?'vendor':'customer'});"),
    ("open(s.m.definitionKey==='bill-register'?'vendor':'customer',String(row.noteKind||''),'',String(row.noteId||row.id||''));",
     "open(s.m.definitionKey==='bill-register'||row.direction==='purchase'?'vendor':'customer',String(row.noteKind||''),'',String(row.noteId||row.id||''));"),
    ("    if(key==='invoice-register'||key==='bill-register'){\n      const vendor=key==='bill-register',side=vendor?'vendor':'customer';",
     "    if(key==='invoice-register'||key==='bill-register'||key==='document-register'){\n      const vendor=key==='bill-register'||(key==='document-register'&&one?.direction==='purchase'),side=vendor?'vendor':'customer'; // R213"),
]
for a, b in pairs:
    assert s.count(a) == 1, (a[:70], s.count(a))
    s = s.replace(a, b)
open(f, 'w').write(s)
print('ok')
