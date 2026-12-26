import sys
d = sys.argv[1]

def sub(f, a, b, n=1):
    p = d + '/' + f
    s = open(p).read()
    assert s.count(a) == n, (f, a[:70], s.count(a))
    open(p, 'w').write(s.replace(a, b))

sub('api/fixed_assets_r214.php', "$db = intdiv($nbv * $factorBps + 10000 * $months / 2, 10000 * $months);", "$db = intdiv($nbv * $factorBps + intdiv(10000 * $months, 2), 10000 * $months);")

f = 'api/advanced.php'
sub(f, "function handle_advanced(string $subroute): never\n{\n",
    "function handle_advanced(string $subroute): never\n{\n    require_once __DIR__ . '/fixed_assets_r214.php'; // R214\n    if ($subroute === 'assets/impair') handle_advanced_asset_impair_r214();\n")
# Creation: method choice and schedule.
sub(f, "    $depreciable = $cost - $salvage;\n    $base = intdiv($depreciable, $life);\n    $remainder = $depreciable % $life;\n    $assetId = new_id('asset');\n",
    "    // R214: straight-line or declining balance (factor in basis points of the straight-line rate, 200% = double declining).\n"
    "    $method = (string)($input['method'] ?? 'straight_line');\n"
    "    if (!in_array($method, ['straight_line', 'declining_balance'], true)) fail('Choose straight-line or declining-balance depreciation.', 422, 'asset_method_invalid');\n"
    "    $factor = $method === 'declining_balance' ? (int)($input['decliningFactorBps'] ?? 20000) : null;\n"
    "    if ($factor !== null && ($factor < 10000 || $factor > 30000)) fail('The declining-balance factor must be between 100% and 300% of the straight-line rate.', 422, 'asset_factor_invalid');\n"
    "    if ($method === 'declining_balance' && !tegh_r214_asset_schema()) fail('Declining-balance depreciation is unavailable on this database.', 503, 'asset_method_unavailable');\n"
    "    $amounts = tegh_r214_schedule($method, $cost, $salvage, $life, $factor ?? 20000);\n"
    "    $assetId = new_id('asset');\n")
sub(f, "            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'straight_line', ?, ?, ?, 'active', ?)\")\n            ->execute([$assetId, $companyId, $name, $acquisitionDate, $inServiceDate, $cost, $salvage, $life,\n                $assetAccount['id'], $expenseAccount['id'], $accumAccount['id'], $user['id']]);\n",
    "            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)\")\n            ->execute([$assetId, $companyId, $name, $acquisitionDate, $inServiceDate, $cost, $salvage, $life, $method,\n                $assetAccount['id'], $expenseAccount['id'], $accumAccount['id'], $user['id']]);\n"
    "        if ($factor !== null) db()->prepare('UPDATE fixed_assets SET declining_factor_bps=? WHERE id=? AND company_id=?')->execute([$factor, $assetId, $companyId]);\n")
sub(f, "        for ($index = 0; $index < $life; $index++) {\n            $amount = $base + ($index < $remainder ? 1 : 0);\n            $insert->execute([new_id('depline'), $assetId, $index + 1, advanced_month_end($inServiceDate, $index), $amount]);\n        }\n        audit_event($user, $companyId, 'asset.created', 'fixed_asset', $assetId, ['name' => $name, 'costCents' => $cost, 'salvageValueCents' => $salvage, 'usefulLifeMonths' => $life]);",
    "        foreach ($amounts as $index => $amount) {\n            $insert->execute([new_id('depline'), $assetId, $index + 1, advanced_month_end($inServiceDate, $index), $amount]);\n        }\n        audit_event($user, $companyId, 'asset.created', 'fixed_asset', $assetId, ['name' => $name, 'costCents' => $cost, 'salvageValueCents' => $salvage, 'usefulLifeMonths' => $life, 'method' => $method, 'decliningFactorBps' => $factor]);")
# Posting guard counts impairments.
sub(f, "        $remainingBase=(int)$line['original_cost_cents']-(int)$line['salvage_value_cents']-(int)$postedTotal->fetchColumn();",
    "        $remainingBase=(int)$line['original_cost_cents']-(int)$line['salvage_value_cents']-(int)$postedTotal->fetchColumn()-(function_exists('tegh_r214_impairment_total')?tegh_r214_impairment_total((string)$line['asset_id']):0); // R214: after impairment the base is lower")
# Workspace: book value after impairment, method shown.
sub(f, "        'bookValueCents' => (int)$row['original_cost_cents'] - (int)$row['posted_depreciation_cents'],",
    "        'impairmentCents' => function_exists('tegh_r214_impairment_total') ? tegh_r214_impairment_total((string)$row['id']) : 0,\n"
    "        'method' => (string)($row['method'] ?? 'straight_line'), 'decliningFactorBps' => isset($row['declining_factor_bps']) ? (int)$row['declining_factor_bps'] : null,\n"
    "        'bookValueCents' => (int)$row['original_cost_cents'] - (int)$row['posted_depreciation_cents'] - (function_exists('tegh_r214_impairment_total') ? tegh_r214_impairment_total((string)$row['id']) : 0),")
print('ok')
