<?php
// usage: php ledger.php <api dir> <company id>  -> sha256 of the full AR and AP subledger output
declare(strict_types=1);
[$_, $api, $cid] = $argv; ini_set('memory_limit', '1024M');
require $api . '/bootstrap.php';
foreach (['migrations.php','report_output_v5980.php','report_loaders_v5980.php','report_subledgers_v5980.php'] as $f) if (is_file("$api/$f")) require_once "$api/$f";
$q = db()->prepare('SELECT * FROM companies WHERE id=?'); $q->execute([$cid]); $c = $q->fetch(PDO::FETCH_ASSOC);
$o = [];
foreach ([true, false] as $ar) {
  try { $l = tegh_report_internal_totals_5980(static fn(): array => tegh_subledger_events_5980(tegh_subledger_sources_5980($c, $ar), (string)$c['accounting_basis'], $ar)); $o[$ar ? 'ar' : 'ap'] = count($l['events']) . 'ev ' . count($l['items']) . 'it ' . count($l['exceptions']) . 'ex ' . substr(hash('sha256', serialize($l)), 0, 16); }
  catch (Throwable $e) { $o[$ar ? 'ar' : 'ap'] = 'ERR ' . $e->getMessage(); }
}
echo json_encode($o), "\n";
