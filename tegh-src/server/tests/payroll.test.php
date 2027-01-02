<?php
// P6 (Q1): worldwide payroll gross-to-net (world_payroll_r220.php): regular pay from the rate, fixed and percentage
// components, employer contributions, overrides, circular bases, totals and pay-period rules. Synthetic employees only.
// usage: php tegh-src/server/tests/payroll.test.php
declare(strict_types=1);
final class TeghTestFail extends RuntimeException { public string $errCode = ''; }
function fail(string $message, int $status = 422, string $code = 'error', mixed $_ = null): never { $e = new TeghTestFail($message); $e->errCode = $code; throw $e; }
require __DIR__ . '/load.php';
// The file's constants (TEGH_WP_*), taken from its own source.
preg_match_all('/^const TEGH_WP_\w+ = .*?;\s*$/ms', file_get_contents(__DIR__ . '/../api/world_payroll_r220.php'), $m);
foreach ($m[0] as $c) eval($c);
tegh_test_load('world_payroll_r220.php', ['tegh_wp_component_row', 'tegh_wp_regular_component', 'tegh_wp_regular_cents', 'tegh_wp_check_base', 'tegh_wp_percent_value', 'tegh_wp_cents_value', 'tegh_wp_clean_lines', 'tegh_wp_compute', 'tegh_wp_totals', 'tegh_wp_check_period']);
function code(callable $fn): string { try { $fn(); return 'ok'; } catch (TeghTestFail $e) { return $e->errCode; } }
$comp = fn(string $id, string $kind, string $cat, string $method = 'fixed', int $amt = 0, float $pct = 0, ?string $base = null, int $taxable = 1, int $active = 1) =>
    tegh_wp_component_row(['id' => $id, 'kind' => $kind, 'name' => $id, 'category' => $cat, 'calc_method' => $method, 'default_amount_cents' => $amt, 'default_percent' => $pct, 'base_id' => $base, 'taxable' => $taxable, 'expense_account_id' => 'x', 'payable_account_id' => 'y', 'active' => $active]);
$C = [];
foreach ([$comp('reg', 'earning', 'regular'), $comp('ot', 'earning', 'overtime'), $comp('allow', 'earning', 'allowance', 'percent', 0, 10, 'reg'),
    $comp('reimb', 'earning', 'reimbursement', 'fixed', 0, 0, null, 0), $comp('tax', 'deduction', 'tax', 'percent', 0, 20, 'taxable'),
    $comp('pf', 'deduction', 'statutory', 'percent', 0, 12, 'reg'), $comp('loan', 'deduction', 'other', 'fixed', 5000),
    $comp('er_pf', 'employer', 'statutory', 'percent', 0, 12, 'reg'), $comp('er_ins', 'employer', 'benefit', 'percent', 0, 3.25, 'gross')] as $c) $C[$c['id']] = $c;

// 1. Component rows: regular pay is always rate-based; unknown categories and methods fall back.
eq('regular uses rate', $C['reg']['method'], 'rate');
eq('deduction never taxable', $C['tax']['taxable'], false);
eq('unknown category', $comp('z', 'earning', 'nonsense')['category'], 'other');
eq('unknown method', $comp('z', 'earning', 'bonus', 'magic')['method'], 'fixed');

// 2. Regular pay for each frequency and basis.
$sal = ['rateCents' => 7_800_000, 'payBasis' => 'salary', 'hoursPerPeriod' => null];
foreach (['weekly' => 150000, 'biweekly' => 300000, 'semimonthly' => 325000, 'monthly' => 650000] as $f => $w) eq("salary $f", tegh_wp_regular_cents($sal, $f), $w);
$hr = ['rateCents' => 2550, 'payBasis' => 'hourly', 'hoursPerPeriod' => 37.5];
eq('hourly own hours', tegh_wp_regular_cents($hr, 'weekly'), 95625);
eq('hourly entered hours', tegh_wp_regular_cents($hr, 'weekly', 10.25), 26138);
eq('hourly default hours', tegh_wp_regular_cents(['rateCents' => 2000, 'payBasis' => 'hourly', 'hoursPerPeriod' => null], 'monthly'), 346660);
eq('zero rate', tegh_wp_regular_cents(['rateCents' => 0, 'payBasis' => 'salary'], 'monthly'), 0);

// 3. Gross to net for a monthly salaried employee with fixed, percentage and employer lines.
$emp = $sal + ['id' => 'e1'];
$lines = tegh_wp_compute($emp, $C, 'monthly', null, [['componentId' => 'ot', 'method' => 'fixed', 'amountCents' => 40000], ['componentId' => 'allow', 'method' => 'percent', 'percent' => 10],
    ['componentId' => 'reimb', 'method' => 'fixed', 'amountCents' => 12345], ['componentId' => 'tax', 'method' => 'percent', 'percent' => 20], ['componentId' => 'pf', 'method' => 'percent', 'percent' => 12],
    ['componentId' => 'loan', 'method' => 'fixed', 'amountCents' => 5000], ['componentId' => 'er_pf', 'method' => 'percent', 'percent' => 12], ['componentId' => 'er_ins', 'method' => 'percent', 'percent' => 3.25]]);
$amt = array_column($lines, 'amountCents', 'componentId');
// regular 6,500.00; allowance 10 % of regular 650.00; gross 6,500+400+650+123.45 = 7,673.45; taxable excludes the reimbursement (7,550.00)
eq('regular', $amt['reg'], 650000); eq('allowance 10% of regular', $amt['allow'], 65000);
eq('tax 20% of taxable', $amt['tax'], 151000); eq('PF 12% of regular', $amt['pf'], 78000); eq('employer PF', $amt['er_pf'], 78000);
eq('employer insurance 3.25% of gross', $amt['er_ins'], (int)round(767345 * 3.25 / 100));
$t = tegh_wp_totals($lines, $C);
eq('gross', $t['gross'], 767345); eq('taxable', $t['taxable'], 755000); eq('deductions', $t['deductions'], 151000 + 78000 + 5000);
eq('net = gross - deductions', $t['net'], 767345 - 234000); eq('employer kept out of net', $t['employer'], 78000 + 24939);
eq('lines follow component order', array_keys($amt), array_keys(array_intersect_key($C, $amt)));

// 4. An overridden line keeps its amount and percentages based on it follow it.
$o = array_column(tegh_wp_compute($emp, $C, 'monthly', null, [['componentId' => 'reg', 'method' => 'rate', 'amountCents' => 500000, 'overridden' => true], ['componentId' => 'pf', 'method' => 'percent', 'percent' => 12], ['componentId' => 'tax', 'method' => 'percent', 'percent' => 20, 'amountCents' => 99, 'overridden' => true]]), 'amountCents', 'componentId');
eq('override regular kept', $o['reg'], 500000); eq('PF follows override', $o['pf'], 60000); eq('override tax kept', $o['tax'], 99);

// 5. Percentages on percentages resolve in order; a missing base gives zero; an inactive regular component is not paid.
$C2 = $C; $C2['bonus'] = $comp('bonus', 'earning', 'bonus', 'percent', 0, 50, 'allow');
$b = array_column(tegh_wp_compute($emp, $C2, 'monthly', null, [['componentId' => 'bonus', 'method' => 'percent', 'percent' => 50], ['componentId' => 'allow', 'method' => 'percent', 'percent' => 10]]), 'amountCents', 'componentId');
eq('chained percentage', $b['bonus'], 32500);
$C3 = $C; $C3['reg'] = $comp('reg', 'earning', 'regular', 'rate', 0, 0, null, 1, 0);
eq('inactive regular not paid', array_column(tegh_wp_compute($emp, $C3, 'monthly', null, []), 'amountCents', 'componentId'), []);
eq('zero fixed line dropped', array_key_exists('ot', array_column(tegh_wp_compute($emp, $C, 'monthly', null, [['componentId' => 'ot', 'method' => 'fixed', 'amountCents' => 0]]), 'amountCents', 'componentId')), false);

// 6. Base rules: required, no earning on gross, existing component, not itself, no circle.
eq('base required', code(fn() => tegh_wp_check_base('n', 'deduction', null, $C)), 'world_payroll_base_required');
eq('earning on gross', code(fn() => tegh_wp_check_base('n', 'earning', 'gross', $C)), 'world_payroll_base_invalid');
eq('deduction on gross ok', code(fn() => tegh_wp_check_base('n', 'deduction', 'gross', $C)), 'ok');
eq('unknown base', code(fn() => tegh_wp_check_base('n', 'deduction', 'nope', $C)), 'world_payroll_base_invalid');
eq('self base', code(fn() => tegh_wp_check_base('allow', 'earning', 'allow', $C)), 'world_payroll_base_circular');
eq('earning on deduction', code(fn() => tegh_wp_check_base('n', 'earning', 'loan', $C)), 'world_payroll_base_invalid');
$Cc = $C; $Cc['p1'] = $comp('p1', 'earning', 'bonus', 'percent', 0, 5, 'p2'); $Cc['p2'] = $comp('p2', 'earning', 'bonus', 'percent', 0, 5, 'p1');
eq('two-step circle', code(fn() => tegh_wp_check_base('p1', 'earning', 'p2', $Cc)), 'world_payroll_base_circular');
$circle = array_column(tegh_wp_compute($emp, $Cc, 'monthly', null, [['componentId' => 'p1', 'method' => 'percent', 'percent' => 5], ['componentId' => 'p2', 'method' => 'percent', 'percent' => 5]]), 'amountCents', 'componentId');
eq('stored circle computes to zero, not a loop', [$circle['p1'], $circle['p2']], [0, 0]);

// 7. Input values.
foreach ([['10', 10.0], [4.5, 4.5], [0, 0.0], [100, 100.0], ['12.34567', 12.3457]] as [$v, $w]) eq("percent $v", tegh_wp_percent_value($v, 'x'), $w);
foreach (['abc', -1, 100.01, ''] as $v) eq("bad percent $v", code(fn() => tegh_wp_percent_value($v, 'x')), 'world_payroll_percent_invalid');
foreach ([[0, 0], ['12345', 12345], [100_000_000_000, 100_000_000_000]] as [$v, $w]) eq("cents $v", tegh_wp_cents_value($v, 'x'), $w);
foreach (['12.50', -5, 100_000_000_001, '1e5', 12.5] as $v) eq("bad cents $v", code(fn() => tegh_wp_cents_value($v, 'x')), 'world_payroll_amount_invalid');
eq('lines not a list', code(fn() => tegh_wp_clean_lines('x', $C, 'E')), 'world_payroll_lines_invalid');
eq('too many lines', code(fn() => tegh_wp_clean_lines(array_fill(0, 61, ['componentId' => 'ot']), $C, 'E')), 'world_payroll_lines_too_many');
eq('duplicate component', code(fn() => tegh_wp_clean_lines([['componentId' => 'ot', 'amountCents' => 1], ['componentId' => 'ot', 'amountCents' => 2]], $C, 'E')), 'world_payroll_component_duplicate');
eq('unknown component', code(fn() => tegh_wp_clean_lines([['componentId' => 'zz']], $C, 'E')), 'world_payroll_component_invalid');
eq('percent on fixed component', code(fn() => tegh_wp_clean_lines([['componentId' => 'loan', 'method' => 'percent', 'percent' => 5]], $C, 'E')), 'world_payroll_method_invalid');
eq('clean lines', tegh_wp_clean_lines([['componentId' => 'reg'], ['componentId' => 'ot', 'amountCents' => 0], ['componentId' => 'loan', 'amountCents' => '2500'], ['componentId' => 'pf']], $C, 'E'),
    [['componentId' => 'loan', 'method' => 'fixed', 'amountCents' => 2500], ['componentId' => 'pf', 'method' => 'percent', 'percent' => 12.0]]);

// 8. Pay periods must match their frequency.
foreach ([['2026-12-07', '2026-12-13', 'weekly', 'ok'], ['2026-12-07', '2026-12-14', 'weekly', 'world_payroll_period_frequency'], ['2026-12-07', '2026-12-20', 'biweekly', 'ok'],
    ['2026-12-01', '2026-12-15', 'semimonthly', 'ok'], ['2026-02-16', '2026-02-28', 'semimonthly', 'ok'], ['2026-12-02', '2026-12-16', 'semimonthly', 'world_payroll_period_frequency'],
    ['2026-02-01', '2026-02-28', 'monthly', 'ok'], ['2028-02-01', '2028-02-29', 'monthly', 'ok'], ['2026-01-31', '2026-02-27', 'monthly', 'ok'], ['2026-01-15', '2026-02-14', 'monthly', 'ok'],
    ['2026-12-01', '2026-12-15', 'monthly', 'world_payroll_period_frequency'], ['2026-12-27', '2027-01-02', 'weekly', 'ok']] as [$s, $e, $f, $w]) eq("period $s..$e $f", code(fn() => tegh_wp_check_period($s, $e, $f)), $w);

// 9. Random structures: net always equals gross minus deductions, employer never enters net, rounding is half up per line.
mt_srand(20261228);
for ($i = 0; $i < 3000; $i++) {
    $e = ['id' => "r$i", 'rateCents' => mt_rand(0, 30_000_000), 'payBasis' => mt_rand(0, 1) ? 'salary' : 'hourly', 'hoursPerPeriod' => mt_rand(0, 1) ? mt_rand(1, 200) / 2 : null];
    $f = TEGH_WP_FREQUENCIES[mt_rand(0, 3)]; $ls = [];
    foreach (['ot', 'reimb', 'loan'] as $k) if (mt_rand(0, 1)) $ls[] = ['componentId' => $k, 'method' => 'fixed', 'amountCents' => mt_rand(0, 2_000_000)];
    foreach (['allow', 'tax', 'pf', 'er_pf', 'er_ins'] as $k) if (mt_rand(0, 1)) $ls[] = ['componentId' => $k, 'method' => 'percent', 'percent' => mt_rand(0, 10000) / 100];
    $out = tegh_wp_compute($e, $C, $f, null, $ls); $t = tegh_wp_totals($out, $C); $a = array_column($out, 'amountCents', 'componentId');
    if ($t['net'] !== $t['gross'] - $t['deductions']) eq("random $i net", $t['net'], $t['gross'] - $t['deductions']);
    $reg = $a['reg'] ?? 0;
    $p = array_column($ls, 'percent', 'componentId');
    if (isset($p['pf']) && ($a['pf'] ?? 0) !== (int)round($reg * $p['pf'] / 100)) eq("random $i pf", $a['pf'] ?? 0, (int)round($reg * $p['pf'] / 100));
    if (isset($p['tax']) && ($a['tax'] ?? 0) !== (int)round($t['taxable'] * $p['tax'] / 100)) eq("random $i tax", $a['tax'] ?? 0, (int)round($t['taxable'] * $p['tax'] / 100));
    if (isset($p['er_ins']) && ($a['er_ins'] ?? 0) !== (int)round($t['gross'] * $p['er_ins'] / 100)) eq("random $i er_ins", $a['er_ins'] ?? 0, (int)round($t['gross'] * $p['er_ins'] / 100));
    foreach ($a as $v) if ($v < 0) eq("random $i negative line", $v, 0);
}
eq('random structures checked', true, true);
tegh_test_done();
