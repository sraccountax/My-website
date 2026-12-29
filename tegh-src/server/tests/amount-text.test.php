<?php
// R241 V-77: tegh_amount_text groups rupees the Indian way and leaves every other currency as before.
require __DIR__ . '/load.php';
tegh_test_load('bootstrap.php', ['tegh_amount_text']);
$n = 0; $fails = 0;
$eq = function (string $label, $got, $want) use (&$n, &$fails) { $n++; if ($got !== $want) { $fails++; echo "FAIL $label: got " . var_export($got, true) . ' want ' . var_export($want, true) . "\n"; } };
$eq('INR lakh', tegh_amount_text(28850000, 'INR'), '2,88,500.00');
$eq('INR crore', tegh_amount_text(1234567890, 'INR'), '1,23,45,678.90');
$eq('INR under a thousand', tegh_amount_text(99999, 'INR'), '999.99');
$eq('INR thousand', tegh_amount_text(100000, 'INR'), '1,000.00');
$eq('INR ten thousand', tegh_amount_text(1000000, 'INR'), '10,000.00');
$eq('INR one lakh', tegh_amount_text(10000000, 'INR'), '1,00,000.00');
$eq('INR negative', tegh_amount_text(-12500000, 'INR'), '-1,25,000.00');
$eq('INR zero', tegh_amount_text(0, 'INR'), '0.00');
$eq('INR lower case', tegh_amount_text(28850000, 'inr'), '2,88,500.00');
$eq('CAD unchanged', tegh_amount_text(28850000, 'CAD'), '288,500.00');
$eq('USD unchanged', tegh_amount_text(123456789, 'USD'), '1,234,567.89');
$eq('CAD negative', tegh_amount_text(-5, 'CAD'), '-0.05');
$GLOBALS['tegh_company_currency'] = 'INR';
$eq('company INR default', tegh_amount_text(28850000), '2,88,500.00');
$GLOBALS['tegh_company_currency'] = 'CAD';
$eq('company CAD default', tegh_amount_text(28850000), '288,500.00');
unset($GLOBALS['tegh_company_currency']);
$eq('no company: CAD form', tegh_amount_text(28850000), '288,500.00');
// Each value matches the plain number_format for non-INR across a sweep, and the INR form drops only commas.
for ($c = -2000000003; $c <= 2000000003; $c += 7777777) {
    $eq("sweep CAD $c", tegh_amount_text($c, 'CAD'), ($c < 0 ? '-' : '') . number_format(abs($c) / 100, 2, '.', ','));
    $eq("sweep INR digits $c", str_replace(',', '', tegh_amount_text($c, 'INR')), str_replace(',', '', tegh_amount_text($c, 'CAD')));
}
echo "$n checks, $fails failures\n"; exit($fails ? 1 : 0);
