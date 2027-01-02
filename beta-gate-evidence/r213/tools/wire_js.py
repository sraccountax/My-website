import sys
base = sys.argv[1]
page = open(base + '/page.js').read()

def patch(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old[:80], s.count(old))
        s = s.replace(old, new)
    open(path, 'w').write(s)

patch(base + '/work/assets/tegh-portal-v5990.js', [
    ("  function openWorkspaceReport(kind,initialContext='Reports'){\n", page + "  function openWorkspaceReport(kind,initialContext='Reports'){\n"),
    ("    {group:'Payables and Expenses',name:'Payable Ageing',", "    {group:'Receivables',name:'Sales & Purchase Document Register',desc:'Invoices, vendor bills and their credit and debit notes in one list, checked against the ledger.',action:()=>openTradeDocuments()},\n    {group:'Payables and Expenses',name:'Payable Ageing',"),
    ("'report-invoice-register':()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'}),", "'report-invoice-register':()=>openInvoices({returnModule:'Reports',route:'report-invoice-register'}),'report-document-register':()=>openTradeDocuments(),"),
    ("    openGuidedStatements,openGuidedMapping,openConnectAccountant,\n", "    openGuidedStatements,openGuidedMapping,openConnectAccountant,\n    openTradeDocuments, // R213\n"),
])
patch(base + '/work/assets/tegh-professional-output-v5990.js', [
    ("'report-invoice-register':'invoice-register',", "'report-invoice-register':'invoice-register','report-document-register':'document-register',"),
])
print('ok')
