<?php
// P6 (Q1): currency conversion to the base currency (api/books.php convert_to_base_cents) against exact integer arithmetic
// (round half away from zero on the exact quotient of amount × rate / 10^6). usage: php tegh-src/server/tests/fx-convert.test.php
declare(strict_types=1);
require __DIR__ . '/load.php';
tegh_test_load('currencies_r181.php', ['tegh_r181_convert_exact']);
tegh_test_load('books.php', ['convert_to_base_cents']);
// fixed cases
foreach ([[100, 1_000_000, 100], [12345, 1_350_000, 16666], [1, 500_000, 1], [-1, 500_000, -1], [3, 1_500_000, 5], [-12345, 734_000, -9061]] as [$a, $r, $want]) eq("fixed $a x $r", convert_to_base_cents($a, $r), $want);
// random amounts and rates across the whole supported range (result up to 10^11 cents), seeded; printed for an exact check
// with Python integers by tests/fx-convert-exact.py (PHP here has no big-number extension)
if (($argv[1] ?? '') === '--print') {
    mt_srand(20261228);
    for ($i = 0; $i < 200000; $i++) {
        $r = mt_rand(1, 3) === 1 ? mt_rand(1, 999_999) : mt_rand(1_000_000, 400_000_000_000);
        $maxA = intdiv(100_000_000_000 * 1_000_000, max(1, $r)); $a = mt_rand(1, (int)min($maxA, 9_000_000_000_000)); if (mt_rand(0, 1)) $a = -$a;
        try { $got = convert_to_base_cents($a, $r); } catch (RuntimeException $e) { $got = 'refused'; }
        echo "$a $r $got\n";
    }
    exit(0);
}
tegh_test_done();
