import sys
f = sys.argv[1]
s = open(f).read()
pairs = [
    ("    $makeRow = static function (array $cells, array $labels) use ($colKeys, $bucketList, $valueMeta): array {\n        $row = $labels;\n        foreach ($colKeys as [$key, $bi, $j, $kind]) {\n            $type = $valueMeta[$j][1];\n",
     "    // R213: an amount in its own currency is only added up within one currency. A subtotal or\n"
     "    // total that would mix currencies is left blank; home-currency amounts are always added.\n"
     "    $ownMeasure = []; foreach ($spec['values'] as $j => $k) if (defined('TEGH_R212_TXN_MEASURES') && in_array($k, TEGH_R212_TXN_MEASURES, true)) $ownMeasure[$j] = true;\n"
     "    $curRow = null; foreach ($spec['rows'] as $i => $k) if (in_array($k, ['txnCurrency', 'currency'], true)) { $curRow = $i; break; }\n"
     "    $curCol = in_array((string)($spec['columns'] ?? ''), ['txnCurrency', 'currency'], true) && count($bucketList) > 1;\n"
     "    $makeRow = static function (array $cells, array $labels, bool $mixed = false) use ($colKeys, $bucketList, $valueMeta, $ownMeasure, $curCol): array {\n        $row = $labels;\n        foreach ($colKeys as [$key, $bi, $j, $kind]) {\n            $type = $valueMeta[$j][1];\n            if (isset($ownMeasure[$j]) && ($mixed || ($curCol && $kind !== 'value'))) { $row[$key] = null; continue; }\n"),
    ("    $flush = static function (?array $acc, ?string $label) use (&$rows, &$layout, $makeRow, $spec) {\n        if ($acc === null) return;\n        $labels = ['d0' => 'Subtotal: ' . $label]; for ($i = 1; $i < count($spec['rows']); $i++) $labels[\"d$i\"] = '';\n        $row = $makeRow($acc, $labels);",
     "    $flush = static function (?array $acc, ?string $label, bool $mixed = false) use (&$rows, &$layout, $makeRow, $spec) {\n        if ($acc === null) return;\n        $labels = ['d0' => 'Subtotal: ' . $label]; for ($i = 1; $i < count($spec['rows']); $i++) $labels[\"d$i\"] = '';\n        $row = $makeRow($acc, $labels, $mixed);"),
    ("    $acc = null; $accLabel = null; $grand = [];\n    foreach ($entries as $e) {\n        if ($withSubtotals && $acc !== null && $accLabel !== $e['labels']['d0']) { $flush($acc, $accLabel); $acc = null; }\n",
     "    $acc = null; $accLabel = null; $grand = []; $accCur = []; $allCur = [];\n    foreach ($entries as $e) {\n        if ($withSubtotals && $acc !== null && $accLabel !== $e['labels']['d0']) { $flush($acc, $accLabel, count($accCur) > 1); $acc = null; $accCur = []; }\n        if ($curRow !== null) { $accCur[(string)$e['keys'][$curRow]] = true; $allCur[(string)$e['keys'][$curRow]] = true; }\n"),
    ("    if ($withSubtotals) $flush($acc, $accLabel);\n    $totalRow = $makeRow($grand, []);\n    $totals = [];\n    foreach ($colKeys as [$key, , $j, $kind]) if ($kind !== 'percent' && in_array($valueMeta[$j][1], ['money', 'integer'], true)) $totals[$key] = (int)($totalRow[$key] ?? 0);",
     "    if ($withSubtotals) $flush($acc, $accLabel, count($accCur) > 1);\n    $totalRow = $makeRow($grand, [], $curRow !== null && count($allCur) > 1);\n    $totals = [];\n    foreach ($colKeys as [$key, , $j, $kind]) if ($kind !== 'percent' && in_array($valueMeta[$j][1], ['money', 'integer'], true) && $totalRow[$key] !== null) $totals[$key] = (int)($totalRow[$key] ?? 0);"),
]
for a, b in pairs:
    assert s.count(a) == 1, (a[:90], s.count(a))
    s = s.replace(a, b)
open(f, 'w').write(s)
print('ok')
