<?php
// usage: php dash.php <api dir> <company id> <asOf>  -> dashboard peak memory and a hash of the dashboard output
declare(strict_types=1);
[$_, $api, $cid, $asOf] = $argv; ini_set('memory_limit', '1024M');
require $api . '/bootstrap.php';
preg_match_all("/require_once\s+__DIR__\s*\.\s*'\/([a-z0-9_]+\.php)'/", file_get_contents("$api/index.php"), $m);
foreach ($m[1] as $f) require_once "$api/$f";
foreach (['migrations.php','report_output_v5980.php','report_loaders_v5980.php','report_subledgers_v5980.php','financial_presentation_r214.php','financial_analysis_v5600.php'] as $f) if (is_file("$api/$f")) require_once "$api/$f";
$q = db()->prepare('SELECT * FROM companies WHERE id=?'); $q->execute([$cid]); $c = $q->fetch(PDO::FETCH_ASSOC); $c['role'] = 'owner';
memory_reset_peak_usage(); $m0 = memory_get_usage(); $t = microtime(true);
$d = financial5300_dashboard($c, $asOf === "today" ? canadian_today() : $asOf);
$peak = memory_get_peak_usage();
unset($d['generatedAt'], $d['requestId']);
echo json_encode(['ms' => (int)((microtime(true) - $t) * 1000), 'peakMB' => round(($peak) / 1048576, 1), 'hash' => substr(hash('sha256', json_encode($d)), 0, 16)]), "\n";
