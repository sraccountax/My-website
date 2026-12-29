<?php
// Stage 5: future-dated tax rates (api/tax_codes_r137.php tegh_tax_code_at). The rate used for a document is the latest
// change on or before the document date, else the original rate; tax is then computed with tax_code_compute.
declare(strict_types=1);
require __DIR__ . '/load.php';
function canadian_today(): string { return '2026-10-01'; }
tegh_test_load('tax_codes_r137.php', ['tegh_tax_code_at', 'tegh_tax_today', 'tegh_tax_as_of', 'tegh_tax_set_as_of', 'tax_code_compute', 'tax_allocate']);

$code = ['id' => 't1', 'code' => 'NS', 'components' => [['name' => 'HST', 'rateMpct' => 15000], ['name' => 'Levy', 'rateMpct' => 500]], 'totalRateMpct' => 15500];
$changes = [
    ['name' => 'hst', 'rateMpct' => 14000, 'effectiveFrom' => '2026-04-01'],   // already in effect (name case differs)
    ['name' => 'HST', 'rateMpct' => 13000, 'effectiveFrom' => '2027-04-01'],   // scheduled
    ['name' => 'Levy', 'rateMpct' => 0, 'effectiveFrom' => '2027-04-01'],
    ['name' => 'HST', 'rateMpct' => 12500, 'effectiveFrom' => '2028-01-01'],
];
$at = fn(string $d) => tegh_tax_code_at($code, $changes, $d);
$rates = fn(array $c) => array_map(fn($x) => $x['rateMpct'], $c['components']);

eq('before any change: original rates', $rates($at('2026-03-31')), [15000, 500]);
eq('change takes effect on its date (not the day after)', $rates($at('2026-04-01')), [14000, 500]);
eq('day before the scheduled change', $rates($at('2027-03-31')), [14000, 500]);
eq('scheduled change, both taxes', $rates($at('2027-04-01')), [13000, 0]);
eq('later change replaces only HST', $rates($at('2028-06-30')), [12500, 0]);
eq('total follows the date', [$at('2026-03-31')['totalRateMpct'], $at('2027-04-01')['totalRateMpct'], $at('2028-01-01')['totalRateMpct']], [15500, 13000, 12500]);
eq('original rate kept for display', array_map(fn($x) => $x['originalRateMpct'], $at('2028-01-01')['components']), [15000, 500]);
eq('no changes: code unchanged', $rates(tegh_tax_code_at($code, [], '2030-01-01')), [15000, 500]);
eq('a change for another tax name is ignored', $rates(tegh_tax_code_at($code, [['name' => 'PST', 'rateMpct' => 7000, 'effectiveFrom' => '2020-01-01']], '2030-01-01')), [15000, 500]);

$list = $at('2026-10-01')['rateChanges'];
eq('changes grouped by date, oldest first', array_map(fn($x) => $x['effectiveFrom'], $list), ['2026-04-01', '2027-04-01', '2028-01-01']);
eq('in effect relative to today (2026-10-01)', array_map(fn($x) => $x['inEffect'], $list), [true, false, false]);
eq('components of one date together', $list[1]['components'], [['name' => 'HST', 'rateMpct' => 13000], ['name' => 'Levy', 'rateMpct' => 0]]);
eq('ratesAsOf recorded', $at('2027-04-01')['ratesAsOf'], '2027-04-01');

// Tax on a $1,000.00 sale on either side of the change: 14% + 0.5% before, 13% after.
eq('tax before the change', tax_code_compute($at('2027-03-31'), 100000, 'exclusive')['tax'], 14500);
eq('tax from the change', tax_code_compute($at('2027-04-01'), 100000, 'exclusive')['tax'], 13000);
eq('inclusive $1,130 from the change', [tax_code_compute($at('2027-04-01'), 113000, 'inclusive')['net'], tax_code_compute($at('2027-04-01'), 113000, 'inclusive')['tax']], [100000, 13000]);

// As-of date: set by the code that saves a dated document; invalid values mean "today".
tegh_tax_set_as_of('2027-04-01'); eq('as-of set', tegh_tax_as_of(), '2027-04-01');
tegh_tax_set_as_of('01/04/2027'); eq('invalid as-of falls back to today', tegh_tax_as_of(), null);
tegh_tax_set_as_of(null); eq('as-of cleared', tegh_tax_as_of(), null);
eq('today comes from canadian_today', tegh_tax_today(), '2026-10-01');

// 2,000 random schedules: the chosen rate always equals a brute-force "latest change on or before the date".
mt_srand(20261231);
for ($i = 0; $i < 2000; $i++) {
    $n = mt_rand(0, 6); $ch = [];
    for ($k = 0; $k < $n; $k++) $ch[] = ['name' => 'HST', 'rateMpct' => mt_rand(0, 50000), 'effectiveFrom' => sprintf('20%02d-%02d-%02d', mt_rand(25, 30), mt_rand(1, 12), mt_rand(1, 28))];
    usort($ch, fn($a, $b) => strcmp($a['effectiveFrom'], $b['effectiveFrom']));
    $d = sprintf('20%02d-%02d-%02d', mt_rand(24, 31), mt_rand(1, 12), mt_rand(1, 28));
    $want = 15000; foreach ($ch as $c) if ($c['effectiveFrom'] <= $d) $want = $c['rateMpct'];
    $got = tegh_tax_code_at(['components' => [['name' => 'HST', 'rateMpct' => 15000]]], $ch, $d)['components'][0]['rateMpct'];
    if ($got !== $want) { eq("random schedule $i on $d", $got, $want); break; }
}
eq('2,000 random schedules match brute force', true, true);
tegh_test_done();
