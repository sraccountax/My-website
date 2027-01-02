<?php
// P6 (Q1): multi-component tax codes (api/tax_codes_r137.php tax_code_compute), inclusive and exclusive. --print gives
// 100,000 seeded cases for the exact check in tests/tax-code-compute-exact.py; parts must always add up to the tax.
declare(strict_types=1);
require __DIR__ . '/load.php';
tegh_test_load('tax_codes_r137.php', ['tax_code_compute', 'tax_allocate']);
$code = fn(array $rates) => ['components' => array_map(fn($r) => ['rateMpct' => $r], $rates)];
if (($argv[1] ?? '') === '--print') {
    mt_srand(20261230);
    for ($i = 0; $i < 100000; $i++) {
        $rates = []; $k = mt_rand(1, 3); for ($j = 0; $j < $k; $j++) $rates[] = [0, 5000, 7000, 9975, 13000, 18000, mt_rand(0, 28000)][mt_rand(0, 6)];
        $mode = mt_rand(0, 1) ? 'inclusive' : 'exclusive'; $a = mt_rand(0, 3) === 0 ? mt_rand(-1000, 1000) : mt_rand(-100_000_000_000, 100_000_000_000);
        $r = tax_code_compute($code($rates), $a, $mode);
        echo $mode, ' ', $a, ' ', implode(',', $rates), ' ', $r['net'], ' ', $r['tax'], ' ', $r['gross'], ' ', implode(',', $r['parts']), "\n";
    }
    exit(0);
}
$r = tax_code_compute($code([5000, 9975]), 11498, 'inclusive'); eq('QC 114.98 incl', [$r['net'], $r['tax'], array_sum($r['parts'])], [10000, 1498, 1498]);
$r = tax_code_compute($code([13000]), 10000, 'exclusive'); eq('ON 100 + 13 %', [$r['tax'], $r['gross']], [1300, 11300]);
$r = tax_code_compute($code([13000]), -11300, 'inclusive'); eq('credit -113.00 incl', [$r['net'], $r['tax']], [-10000, -1300]);
tegh_test_done();
