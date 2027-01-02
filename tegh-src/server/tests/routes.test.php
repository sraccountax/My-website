<?php
// Stage B: the route map (api/routes.php) sends every route to the same handler, with the same arguments, as the
// chain of `if ($route === ...)` checks it replaced. routes-expected.json was generated from that earlier router.
declare(strict_types=1);
require __DIR__ . '/../api/routes.php';
$api = __DIR__ . '/../api';
$n = 0; $fails = 0;
$eq = function (string $label, $got, $want) use (&$n, &$fails) { $n++; if ($got !== $want) { $fails++; echo "FAIL $label: got " . json_encode($got) . ' want ' . json_encode($want) . "\n"; } };
$first = function (string $route): ?array {
    foreach (['public', 'auth', 'startup', 'home', 'unauthenticated', 'company'] as $stage) {
        foreach (tegh_routes()[$stage] as $entry) {
            $args = tegh_route_match($entry, $route);
            if ($args !== null) return [$entry['call'], $args];
        }
    }
    return null;
};
foreach (json_decode((string)file_get_contents(__DIR__ . '/routes-expected.json'), true) as $case) {
    $eq('route ' . json_encode($case['route']), $first($case['route']), $case['expect']);
}
// Every handler is defined in the api folder, and every file an entry loads exists.
$source = '';
foreach (glob("$api/*.php") as $f) $source .= file_get_contents($f);
foreach (tegh_routes() as $stage => $entries) {
    foreach ($entries as $entry) {
        if (isset($entry['call'])) $eq("$stage handler {$entry['call']} defined", (bool)preg_match('/function ' . preg_quote($entry['call'], '/') . '\(/', $source), true);
        foreach ((array)($entry['file'] ?? []) as $file) $eq("$stage file $file exists", is_file("$api/$file"), true);
    }
}
// Unknown routes match nothing.
$eq('unknown route', $first('no-such-route'), null);
$eq('empty route', $first(''), null);
echo "$n checks, $fails failures\n"; exit($fails ? 1 : 0);
