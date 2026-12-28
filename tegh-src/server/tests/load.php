<?php
// P6 (Q1): load named server functions for a unit test without running the server (no database, no request).
// Each function's source is taken from the api/ file with PHP's own tokenizer and defined here; fail() throws.
declare(strict_types=1);
if (!function_exists('fail')) { function fail(string $message, int $status = 422, string $code = 'error'): never { throw new RuntimeException($message); } }
function tegh_test_load(string $file, array $names): void {
    $src = file_get_contents(__DIR__ . '/../api/' . $file); $tokens = token_get_all($src); $n = count($tokens);
    for ($i = 0; $i < $n; $i++) {
        if (!is_array($tokens[$i]) || $tokens[$i][0] !== T_FUNCTION) continue;
        $j = $i + 1; while ($j < $n && is_array($tokens[$j]) && $tokens[$j][0] === T_WHITESPACE) $j++;
        if (!is_array($tokens[$j]) || $tokens[$j][0] !== T_STRING || !in_array($tokens[$j][1], $names, true)) continue;
        $depth = 0; $code = ''; $started = false;
        for ($k = $i; $k < $n; $k++) { $t = $tokens[$k]; $text = is_array($t) ? $t[1] : $t; $code .= $text;
            if ($text === '{' || (is_array($t) && in_array($t[0], [T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES], true))) { $depth++; $started = true; }
            elseif ($text === '}') { $depth--; if ($started && $depth === 0) break; } }
        if (!function_exists($tokens[$j][1])) eval($code);
    }
    foreach ($names as $name) if (!function_exists($name)) throw new RuntimeException("function $name not found in $file");
}
$GLOBALS['tegh_test'] = ['n' => 0, 'fail' => 0];
function eq(string $label, mixed $got, mixed $want): void { $GLOBALS['tegh_test']['n']++; if ($got !== $want) { $GLOBALS['tegh_test']['fail']++; echo "FAIL $label: got " . var_export($got, true) . ' want ' . var_export($want, true) . "\n"; } }
function tegh_test_done(): void { $t = $GLOBALS['tegh_test']; echo "{$t['n']} checks, {$t['fail']} failures\n"; exit($t['fail'] ? 1 : 0); }
