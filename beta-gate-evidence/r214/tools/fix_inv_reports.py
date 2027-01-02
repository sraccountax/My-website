import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

sub('api/report_output_v5980.php',
    "        'document-register'=>['Sales & Purchase Document Register','invoices.view','documents','range','landscape'], // R213\n",
    "        'document-register'=>['Sales & Purchase Document Register','invoices.view','documents','range','landscape'], // R213\n"
    "        'inventory-valuation'=>['Inventory Valuation','inventory.account','inventory_r214','asOf','landscape'], // R214\n"
    "        'inventory-movements'=>['Inventory Movement History','inventory.account','inventory_r214','range','landscape'], // R214\n"
    "        'inventory-cogs'=>['Cost of Goods Sold and Gross Margin','inventory.account','inventory_r214','range','landscape'], // R214\n")
sub('api/report_loaders_v5980.php',
    "        case 'inventory':return tegh_report_inventory_5980($company,$d,$p);\n",
    "        case 'inventory':return tegh_report_inventory_5980($company,$d,$p);\n"
    "        case 'inventory_r214':require_once __DIR__.'/inventory_api_r214.php';require_once __DIR__.'/inventory_reports_r214.php';return tegh_report_inventory_r214($company,$d,$p); // R214\n")
sub('assets/tegh-professional-output-v5990.js',
    "'report-document-register':'document-register',",
    "'report-document-register':'document-register','report-inventory-valuation':'inventory-valuation','report-inventory-movements':'inventory-movements','report-inventory-cogs':'inventory-cogs',")
print('ok')
