import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

sub('api/accounting.php',
    "            ->execute([new_id('japproval'),$companyId,$entryId,$sourceType,$sourceId,$debits,$contentHash,$user['id']]);\n    }\n    return $entryId;\n",
    "            ->execute([new_id('japproval'),$companyId,$entryId,$sourceType,$sourceId,$debits,$contentHash,$user['id']]);\n    }\n"
    "    // R214: a posted invoice, bill or note moves its stocked items in the same transaction.\n"
    "    if(!$requiresApproval&&function_exists('tegh_r214_inv_on_entry'))tegh_r214_inv_on_entry($user,$companyId,$sourceType,$sourceId,$reversalOfId);\n"
    "    return $entryId;\n")
sub('api/voids.php',
    "        $voidedEntryIds = [];$datedReversalIds=[];\n",
    "        $voidedEntryIds = [];$datedReversalIds=[];\n"
    "        if(function_exists('tegh_r214_inv_on_void'))tegh_r214_inv_on_void($user,$companyId,$entityType,$entityId,$voidMode,$voidDate); // R214: stock moves back on the void date\n")
sub('api/bootstrap.php',
    "            'journals.view','journals.write','reports.view','reports.export','attachments.view','attachments.write','audit.view','payroll.view','payroll.manage',\n        ],",
    "            'journals.view','journals.write','reports.view','reports.export','attachments.view','attachments.write','audit.view','payroll.view','payroll.manage',\n            'inventory.keep',\n        ],")
sub('api/bootstrap.php',
    "            'period.lock','period.unlock','payroll.view','payroll.manage','integrity.run',\n        ],",
    "            'period.lock','period.unlock','payroll.view','payroll.manage','integrity.run','inventory.keep','inventory.account',\n        ],\n"
    "        // R214: a stock keeper counts and moves stock and sees quantities only.\n"
    "        'stock_keeper' => ['company.view','inventory.keep'],")
sub('api/bootstrap.php',
    "'owner'=>'Company Owner','admin'=>'Company Admin','editor'=>'Editor','viewer'=>'Viewer','support'=>'Support',",
    "'owner'=>'Company Owner','admin'=>'Company Admin','editor'=>'Editor','viewer'=>'Viewer','support'=>'Support','stock_keeper'=>'Stock Keeper',")
sub('api/index.php', "    require_once __DIR__ . '/financial_presentation_r214.php'; // R214\n",
    "    require_once __DIR__ . '/financial_presentation_r214.php'; // R214\n    require_once __DIR__ . '/inventory_r214.php'; // R214\n")
sub('api/index.php', "handle_trade_documents_r213(substr($route, 15)); // R213\n",
    "handle_trade_documents_r213(substr($route, 15)); // R213\n"
    "    if ($route === 'inventory' || str_starts_with($route, 'inventory/')) { require_once __DIR__ . '/inventory_api_r214.php'; handle_inventory_r214(substr($route, 10)); } // R214\n")
# Invitations and member role changes accept the stock keeper role.
sub('api/invitations_v5980.php', "!in_array($role,['admin','editor','viewer'],true)", "!in_array($role,['admin','editor','viewer','stock_keeper'],true)")
sub('api/platform.php', "if(!in_array($role,['admin','editor','viewer'],true))fail('Choose Company Admin, Editor or Viewer for company access.",
    "if($role==='stock_keeper'&&function_exists('tegh_r214_role_enum'))tegh_r214_role_enum();if(!in_array($role,['admin','editor','viewer','stock_keeper'],true))fail('Choose Company Admin, Editor or Viewer for company access.")
sub('api/platform.php', "$role=(string)($input['role']??'viewer');if(!in_array($role,['admin','editor','viewer'],true))",
    "$role=(string)($input['role']??'viewer');if($role==='stock_keeper'&&function_exists('tegh_r214_role_enum'))tegh_r214_role_enum();if(!in_array($role,['admin','editor','viewer','stock_keeper'],true))")
print('ok')
