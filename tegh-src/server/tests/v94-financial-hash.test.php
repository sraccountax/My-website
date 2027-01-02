<?php
// V-94: financial_hash streams the canonical JSON; it must give the same digest as hashing financial_json's string.
// usage: php tegh-src/server/tests/v94-financial-hash.test.php
declare(strict_types=1);
require __DIR__ . '/../api/financial_analysis_v5600.php';
mt_srand(94);
$gen = function (int $depth) use (&$gen) {
    $r = mt_rand(0, 9);
    if ($depth > 3 || $r < 3) return [null, true, false, 0, -7, 123456789012, 1.5, 0.1, '', 'a/b', "é\"\\\n", '😀', '<b>'][mt_rand(0, 12)];
    $n = mt_rand(0, 5); $a = [];
    switch ($r % 4) {
        case 0: for ($i = 0; $i < $n; $i++) $a[] = $gen($depth + 1); break;                 // list
        case 1: for ($i = 0; $i < $n; $i++) $a['k' . mt_rand(0, 20)] = $gen($depth + 1); break; // string keys
        case 2: for ($i = $n - 1; $i >= 0; $i--) $a[$i] = $gen($depth + 1); break;          // int keys in reverse: a list after ksort
        default: for ($i = 0; $i < $n; $i++) $a[mt_rand(0, 12)] = $gen($depth + 1); $a['x'] = 1; // mixed keys
    }
    return $a;
};
$fail = 0;
for ($t = 0; $t < 5000; $t++) { $v = $gen(0); if (financial_hash($v) !== hash('sha256', financial_json($v))) { $fail++; if ($fail < 3) echo 'MISMATCH ', json_encode($v), "\n"; } }
$big = []; for ($i = 0; $i < 3; $i++) $big[] = ['id' => "e$i", 'expected' => ['projectedDate' => '2026-10-0' . $i, 'amountCents' => $i * 100, 'included' => true], 'sourceType' => 'invoice'];
if (financial_hash($big) !== hash('sha256', financial_json($big))) $fail++;
echo $fail ? "FAIL $fail\n" : "ok: 5001 structures, same digest\n"; exit($fail ? 1 : 0);
