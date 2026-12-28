<?php
// P6 (Q1): sales tax split (api/accounting.php calculate_tax_components). Fixed cases and invariants here; with --print,
// 200,000 seeded cases are printed for an exact check with Python integers (tests/tax-components-exact.py).
declare(strict_types=1);
require __DIR__ . '/load.php';
tegh_test_load('accounting.php', ['calculate_tax_components', 'split_tax_inclusive']);
if (($argv[1] ?? '') === '--print') {
    mt_srand(20261229);
    for ($i = 0; $i < 200000; $i++) {
        $mode = mt_rand(0, 1) ? 'exclusive' : 'inclusive';
        $g = [0, 500, 1300, 1500, 1800, mt_rand(0, 2500)][mt_rand(0, 5)]; $p = [0, 6000, 7000, 9975, mt_rand(0, 25000)][mt_rand(0, 4)];
        $amount = mt_rand(0, 3) === 0 ? mt_rand(0, 1000) : mt_rand(0, 100_000_000_000);
        $r = calculate_tax_components($amount, $mode, $g, $p);
        echo "$mode $amount $g $p {$r['netCents']} {$r['gstHstCents']} {$r['pstCents']} {$r['grossCents']}\n";
    }
    exit(0);
}
// fixed cases (Ontario HST 13 %, BC GST 5 % + PST 7 %, Quebec GST 5 % + QST 9.975 %)
$c = calculate_tax_components(10000, 'exclusive', 1300); eq('ON 100.00 + HST', [$c['gstHstCents'], $c['grossCents']], [1300, 11300]);
$c = calculate_tax_components(11300, 'inclusive', 1300); eq('ON 113.00 incl HST', [$c['netCents'], $c['gstHstCents']], [10000, 1300]);
$c = calculate_tax_components(10000, 'exclusive', 500, 7000); eq('BC 100.00 + GST + PST', [$c['gstHstCents'], $c['pstCents'], $c['grossCents']], [500, 700, 11200]);
$c = calculate_tax_components(10000, 'exclusive', 500, 9975); eq('QC 100.00 + GST + QST', [$c['gstHstCents'], $c['pstCents'], $c['grossCents']], [500, 998, 11498]);
$c = calculate_tax_components(1, 'exclusive', 1300); eq('one cent + HST rounds to 0', $c['gstHstCents'], 0);
$c = calculate_tax_components(4, 'exclusive', 1300); eq('4 cents + 13 % = 0.52 -> 1', $c['gstHstCents'], 1);
$c = calculate_tax_components(5000, 'none', 1300); eq('no tax mode', [$c['taxCents'], $c['grossCents']], [0, 5000]);
foreach ([[-1, 'exclusive', 1300, 0], [100, 'x', 1300, 0], [100, 'exclusive', 2600, 0], [100, 'exclusive', 0, 25001]] as $bad) { try { calculate_tax_components(...$bad); eq('refused ' . json_encode($bad), 'accepted', 'refused'); } catch (RuntimeException $e) { eq('refused ' . json_encode($bad), 'refused', 'refused'); } }
$s = split_tax_inclusive(11300, 1300); eq('split inclusive', [$s['subtotalCents'], $s['taxCents']], [10000, 1300]);
tegh_test_done();
