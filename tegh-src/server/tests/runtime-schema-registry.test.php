<?php
// Stage 4 (Q2): every zero-argument function outside the migration files that creates or alters a table is a recorded
// step of the install and the protected upgrade (api/migration_runtime_p6.php), so a new add-on cannot bring back schema
// changes that only happen on first use during ordinary requests (V-58, V-59). usage: php tests/runtime-schema-registry.test.php
declare(strict_types=1);
require __DIR__ . '/load.php';
tegh_test_load('migration_runtime_p6.php', ['tegh_runtime_schema_registry']);
$registered = [];
foreach (tegh_runtime_schema_registry() as [$file, $fn]) $registered["$file|$fn"] = true;
// Functions that hold schema text but run no change themselves, or take request input: not steps.
$notSteps = ['entitlements_schema40_v5610.php|tegh_schema40_table_sql', 'site_settings_r174.php|handle_site_admin'];
$re = '/CREATE TABLE|ALTER TABLE|CREATE (UNIQUE )?INDEX|schema_add_column\(|schema_add_index\(|schema_try_add_check\(/i';
$found = [];
foreach (glob(__DIR__ . '/../api/*.php') as $path) {
    $f = basename($path);
    if (preg_match('/^migration(?!_runtime_p6)/', $f)) continue;
    $t = token_get_all(file_get_contents($path)); $n = count($t);
    for ($i = 0; $i < $n; $i++) {
        if (!is_array($t[$i]) || $t[$i][0] !== T_FUNCTION) continue;
        $j = $i + 1; while ($j < $n && is_array($t[$j]) && $t[$j][0] === T_WHITESPACE) $j++;
        if (!is_array($t[$j]) || $t[$j][0] !== T_STRING) continue;
        $name = $t[$j][1]; $code = ''; $depth = 0; $started = false; $params = ''; $pd = 0;
        for ($k = $j; $k < $n; $k++) {
            $x = is_array($t[$k]) ? $t[$k][1] : $t[$k]; $code .= $x;
            if (!$started) { if ($x === '(') { if ($pd++ > 0) $params .= $x; continue; } if ($x === ')') { if (--$pd > 0) $params .= $x; continue; } if ($pd > 0) $params .= $x; }
            if ($x === '{' || (is_array($t[$k]) && in_array($t[$k][0], [T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES], true))) { $depth++; $started = true; }
            elseif ($x === '}') { $depth--; if ($started && $depth === 0) break; }
        }
        if (!preg_match($re, $code)) continue;
        $required = 0; foreach (explode(',', $params) as $p) if (str_contains($p, '$') && !str_contains($p, '=')) $required++;
        if ($required === 0) $found["$f|$name"] = true;
    }
}
foreach (array_keys($found) as $k) if (!isset($registered[$k]) && !in_array($k, $notSteps, true)) eq("schema change outside the upgrade: $k", 'not registered', 'registered in api/migration_runtime_p6.php');
foreach (array_keys($registered) as $k) eq("registered step exists: $k", isset($found[$k]) || $k === 'migration_runtime_p6.php|tegh_runtime_p6_journal_txn_index', true);
eq('registry size', count($registered), 37);
tegh_test_done();
