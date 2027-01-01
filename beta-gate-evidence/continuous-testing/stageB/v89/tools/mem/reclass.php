<?php
// usage: php reclass.php <api dir> <company id> <end date>
declare(strict_types=1);
[$_, $api, $cid, $end] = $argv;
ini_set('memory_limit', '1024M');
require $api . '/bootstrap.php';
foreach (['migrations.php','report_output_v5980.php','report_loaders_v5980.php','report_subledgers_v5980.php','financial_presentation_r214.php'] as $f) if (is_file("$api/$f")) require_once "$api/$f";
$q = db()->prepare('SELECT * FROM companies WHERE id=?'); $q->execute([$cid]); $company = $q->fetch(PDO::FETCH_ASSOC) or exit("no company\n");
$GLOBALS['tegh_no_raise'] = true;
memory_reset_peak_usage(); $m0 = memory_get_usage(); $t = microtime(true);
$r = tegh_r214_party_reclass($company, $end);
echo json_encode(['result' => $r, 'ms' => (int)((microtime(true) - $t) * 1000), 'peakMB' => round((memory_get_peak_usage() - $m0) / 1048576, 1), 'limit' => ini_get('memory_limit')]), "\n";
