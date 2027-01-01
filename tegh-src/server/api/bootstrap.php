<?php
declare(strict_types=1);

const SR_ACCOUNTAX_VERSION = '5.9.9';
const SR_ACCOUNTAX_BUILD = 5990;
const SR_ACCOUNTAX_SCHEMA_VERSION = 46;
require_once __DIR__ . '/release_v5980.php';
require_once __DIR__ . '/bank_safety_v5980.php';
require_once __DIR__ . '/account_capabilities_v5990.php';

ini_set('display_errors', '0');
ini_set('log_errors', '1');

/**
 * R241 V-77: an amount as text with two decimals, for server-written messages, reminders and emails. Rupees use the Indian
 * grouping (2,88,500.00); every other currency keeps the R181 form (288,500.00). With no currency, the open company's.
 */
function tegh_amount_text(int|float $cents, string $currency = ''): string
{
    if ($currency === '') $currency = (string)($GLOBALS['tegh_company_currency'] ?? 'CAD');
    $plain = number_format(abs((float)$cents) / 100, 2, '.', ',');
    $sign = $cents < 0 && $plain !== '0.00' ? '-' : '';
    if (strtoupper($currency) !== 'INR') return $sign . $plain;
    [$whole, $fraction] = explode('.', number_format(abs((float)$cents) / 100, 2, '.', ''));
    if (strlen($whole) > 3) {
        $last = substr($whole, -3); $rest = substr($whole, 0, -3);
        $whole = ltrim(strrev(implode(',', str_split(strrev($rest), 2))), ',') . ',' . $last;
    }
    return $sign . $whole . '.' . $fraction;
}

function load_config(): array
{
    $configured = getenv('SR_ACCOUNTAX_CONFIG');
    $paths = array_values(array_filter([
        $configured !== false ? $configured : null,
        dirname(__DIR__, 2) . '/sr-accountax-private/config.php',
        __DIR__ . '/config.local.php',
    ]));
    foreach ($paths as $path) {
        if (is_file($path)) {
            // Q10: remembered so the monitoring sweep can check who can read the private file (no value is kept here).
            $GLOBALS['tegh_loaded_config_path'] = $path;
            $config = require $path;
            if (!is_array($config)) {
                throw new RuntimeException('The secure configuration file is invalid.');
            }
            return $config;
        }
    }
    throw new RuntimeException('Secure configuration is missing. Copy config.example.php outside the public web root.');
}

function config(?string $key = null): mixed
{
    static $config;
    if ($config === null) {
        $config = load_config();
        $secret = (string)($config['app']['secret'] ?? '');
        if (strlen($secret) < 48 || str_contains($secret, 'REPLACE_WITH')) {
            throw new RuntimeException('Set a unique application secret of at least 48 characters.');
        }
    }
    if ($key === null) {
        return $config;
    }
    if ($key === 'openai.api_key') {
        foreach (['SR_ACCOUNTAX_OPENAI_API_KEY', 'OPENAI_API_KEY'] as $environmentKey) {
            $runtimeValue = getenv($environmentKey);
            if ($runtimeValue !== false && trim($runtimeValue) !== '') {
                return trim($runtimeValue);
            }
        }
    }
    $value = $config;
    foreach (explode('.', $key) as $part) {
        if (!is_array($value) || !array_key_exists($part, $value)) {
            return null;
        }
        $value = $value[$part];
    }
    return $value;
}

function tegh_maintenance_flag_path(): string
{
    $configured=trim((string)(config('app.maintenance_flag_path')??''));
    return $configured!==''?$configured:rtrim((string)config('storage_path'),'/').'/runtime/maintenance.json';
}

function tegh_maintenance_mode_active(): bool
{
    return (bool)(config('app.maintenance_mode')??false)||is_file(tegh_maintenance_flag_path());
}

function tegh_maintenance_mode_begin(string $reason='database_upgrade'): string
{
    $token=bin2hex(random_bytes(24));$path=tegh_maintenance_flag_path();$directory=dirname($path);
    if(!is_dir($directory)&&!@mkdir($directory,0700,true)&&!is_dir($directory))throw new RuntimeException('Maintenance-mode storage is unavailable.');
    if(is_file($path)){
        $existing=json_decode((string)@file_get_contents($path),true);$started=is_array($existing)?strtotime((string)($existing['startedAt']??'')):false;
        $staleAfter=max(600,min(86400,(int)(config('app.maintenance_stale_after_seconds')??3600)));
        if($started===false||time()-$started<=$staleAfter)return '';
        // A crashed upgrade must be recoverable. Rename preserves forensic
        // evidence; the database advisory lock still serializes any live run.
        if(!@rename($path,$path.'.stale.'.gmdate('YmdHis').'.'.substr($token,0,8)))return '';
    }
    $payload=json_encode(['token'=>$token,'reason'=>$reason,'startedAt'=>gmdate('c')],JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
    $handle=@fopen($path,'xb');if($handle===false){if(is_file($path))return '';throw new RuntimeException('Maintenance-mode marker could not be created.');}
    try{if(fwrite($handle,$payload)!==strlen($payload))throw new RuntimeException('Maintenance-mode marker could not be written.');fflush($handle);if(function_exists('fsync'))fsync($handle);}finally{fclose($handle);}
    return $token;
}

function tegh_maintenance_mode_end(string $token): void
{
    if($token==='')return;
    $path=tegh_maintenance_flag_path();$payload=is_file($path)?json_decode((string)file_get_contents($path),true):null;
    if(is_array($payload)&&isset($payload['token'])&&hash_equals((string)$payload['token'],$token))@unlink($path);
}

/**
 * R158: every request leaves a marker in <maintenance flag folder>/active-requests while it runs, created BEFORE the
 * maintenance check. A host backup sets the flag and then waits until the markers are gone: requests that started
 * earlier have finished, and any that start later see the flag and stop. The marker is removed when the request ends,
 * also after an error. If it cannot be written, the request still runs, but the backup will then see no marker for it,
 * so the folder must be writable (the backup script checks that).
 */
function tegh_track_active_request(): void
{
    static $marker = null;
    if ($marker !== null) return;
    $directory = dirname(tegh_maintenance_flag_path()) . '/active-requests';
    // A command-line run (root) must not create the folder: the web server could then not write its markers.
    if (!is_dir($directory)) { if (PHP_SAPI === 'cli') { $marker = ''; return; } @mkdir($directory, 0770, true); }
    $marker = $directory . '/' . gmdate('YmdHis') . '-' . getmypid() . '-' . bin2hex(random_bytes(6));
    if (@file_put_contents($marker, (string)($_GET['route'] ?? '')) === false) { $marker = ''; return; }
    register_shutdown_function(static function () use ($marker): void { @unlink($marker); });
}

function tegh_assert_not_in_maintenance_mode(): void
{
    if(!tegh_maintenance_mode_active())return;
    $route=trim((string)($_GET['route']??($_SERVER['PATH_INFO']??'')),'/');
    // R156: a host backup (beta-ops/tegh-backup.sh) pauses changes the same way; say which it is.
    $marker=@json_decode((string)@file_get_contents(tegh_maintenance_flag_path()),true);
    $backup=is_array($marker)&&($marker['reason']??'')==='backup';
    // The upgrade routes run during an upgrade's own maintenance window, never during a backup (R158).
    if(!$backup&&in_array($route,['startup/migrate','startup/migration-preflight','startup/migration-diagnostic'],true))return;
    if($backup)fail('Tegh is making a backup. No request was processed; try again in a minute.',503,'maintenance_backup',false);
    fail('Tegh is completing a protected database upgrade. No accounting request was processed; try again shortly.',503,'maintenance_mode',false);
}

/* R214: a connection that can run checks just before a transaction commits. Inventory uses it to cost
   the stock on an invoice or bill inside the same transaction that posts the document: if the stock is
   short, the whole document is refused and nothing is saved. A hook that throws leaves the transaction
   open for the caller's rollback. Hooks are dropped on begin and on rollback. */
final class TeghPDO extends PDO
{
    /** @var array<string,callable> */
    private array $beforeCommit = [];
    public function beforeCommit(string $key, callable $hook): void
    {
        if (!$this->inTransaction()) { $hook(); return; }
        if (!isset($this->beforeCommit[$key])) $this->beforeCommit[$key] = $hook;
    }
    public function beginTransaction(): bool
    {
        $this->beforeCommit = [];
        return parent::beginTransaction();
    }
    public function commit(): bool
    {
        while ($this->beforeCommit !== []) {
            $key = array_key_first($this->beforeCommit);
            $hook = $this->beforeCommit[$key];
            unset($this->beforeCommit[$key]);
            $hook();
        }
        return parent::commit();
    }
    public function rollBack(): bool
    {
        $this->beforeCommit = [];
        return parent::rollBack();
    }
}

function db(): PDO
{
    static $pdo;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $pdo = new TeghPDO(
        (string)config('db.dsn'),
        (string)config('db.user'),
        (string)config('db.password'),
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 8,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4, time_zone = '+00:00'",
        ],
    );
    try {
        $pdo->exec('SET SESSION innodb_lock_wait_timeout = 8');
        $pdo->exec('SET SESSION lock_wait_timeout = 8');
    } catch (Throwable $ignored) {
        // Some shared-hosting database accounts do not permit session tuning.
    }
    return $pdo;
}


function db_driver_error_code(Throwable $error): ?int
{
    if (!$error instanceof PDOException) return null;
    $info = $error->errorInfo;
    if (is_array($info) && isset($info[1]) && is_numeric($info[1])) {
        return (int)$info[1];
    }
    if (preg_match('/\b(1205|1213)\b/', $error->getMessage(), $match)) {
        return (int)$match[1];
    }
    return null;
}

function is_transient_database_error(Throwable $error): bool
{
    if (!$error instanceof PDOException) return false;
    $sqlState = strtoupper((string)$error->getCode());
    $driverCode = db_driver_error_code($error);
    return $sqlState === '40001' || in_array($driverCode, [1205, 1213], true);
}

function db_transaction_retry(callable $callback, int $maxAttempts = 4): mixed
{
    if (db()->inTransaction()) {
        return $callback();
    }
    $attempt = 0;
    while (true) {
        $attempt++;
        db()->beginTransaction();
        try {
            $result = $callback();
            db()->commit();
            return $result;
        } catch (Throwable $error) {
            if (db()->inTransaction()) db()->rollBack();
            if ($attempt >= $maxAttempts || !is_transient_database_error($error)) {
                throw $error;
            }
            usleep(random_int(20_000, 70_000) * $attempt);
        }
    }
}

function request_id(): string
{
    static $requestId;
    if ($requestId === null) {
        $incoming = trim((string)($_SERVER['HTTP_X_REQUEST_ID'] ?? ''));
        $requestId = preg_match('/^[A-Za-z0-9._:-]{8,80}$/', $incoming)
            ? $incoming
            : bin2hex(random_bytes(8));
    }
    return $requestId;
}

function security_headers(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('X-SR-Request-ID: ' . request_id());
    header('Cache-Control: private, no-store, max-age=0');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: same-origin');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('X-Robots-Tag: noindex, nofollow, noarchive');
    header('Strict-Transport-Security: max-age=31536000');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
}

function json_response(mixed $body, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

function fail(string $message, int $status = 400, string $code = 'request_error', bool $recordIncident = true): never
{
    if (!empty($GLOBALS['tegh_service_exception_boundary'])) throw new TeghServiceFailure($message, $status, $code);
    $routineControlFlow = in_array($code, ['authentication_required','setup_required'], true);
    if ($recordIncident && !$routineControlFlow && function_exists('record_system_incident')) {
        $caller = debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 2)[1] ?? [];
        record_system_incident($message, $status, $code, null, [
            'source' => $status >= 500 ? 'server_error' : 'request_rejected',
            'originFile' => (string)($caller['file'] ?? ''),
            'originLine' => (int)($caller['line'] ?? 0),
        ]);
    }
    if ($code === 'authentication_required') header('X-Tegh-Auth-State: required');
    if ($code === 'session_expired') header('X-Tegh-Auth-State: expired');
    $body = ['error' => $message, 'code' => $code];
    if ($status >= 500) $body['requestId'] = request_id();
    json_response($body, $status);
}

function request_json(): array
{
    // Read at most one byte beyond the limit, rather than allocating an unbounded body.
    $raw = file_get_contents('php://input', false, null, 0, 2_000_001);
    if ($raw === false) {
        fail('The request body could not be read.');
    }
    if ($raw === '') return [];
    if (strlen($raw) > 2_000_000) {
        fail('The request is too large.', 413, 'request_too_large');
    }
    try {
        $decoded = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        fail('The request body is not valid JSON.');
    }
    // JSON arrays and objects both become PHP arrays with associative decoding.
    if (!is_array($decoded) || !str_starts_with(ltrim($raw), '{')) {
        fail('The request body must be an object.');
    }
    return $decoded;
}

function request_method(): string
{
    return strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

function require_method(string ...$allowed): void
{
    if (!in_array(request_method(), $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        fail('Method not allowed.', 405, 'method_not_allowed');
    }
}

function assert_same_origin(): void
{
    if (in_array(request_method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin === '') {
        return;
    }
    $base = rtrim((string)config('app.base_url'), '/');
    if (!hash_equals(strtolower($base), strtolower($origin))) {
        fail('Cross-site requests are not allowed.', 403, 'origin_rejected');
    }
}

function base64url_encode(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

function new_id(string $prefix): string
{
    return $prefix . '_' . bin2hex(random_bytes(16));
}

function secret_hash(string $value): string
{
    return hash_hmac('sha256', $value, (string)config('app.secret'));
}

// R164: the client address used for rate limits and bot checks. Forwarded headers are ignored unless
// the operator names a trusted proxy in config (security.trusted_proxy = 'cloudflare') AND the direct
// peer is inside that proxy's ranges; otherwise any caller could choose its own rate-limit bucket.
const TEGH_CLOUDFLARE_RANGES = [
    '173.245.48.0/20','103.21.244.0/22','103.22.200.0/22','103.31.4.0/22','141.101.64.0/18','108.162.192.0/18',
    '190.93.240.0/20','188.114.96.0/20','197.234.240.0/22','198.41.128.0/17','162.158.0.0/15','104.16.0.0/13',
    '104.24.0.0/14','172.64.0.0/13','131.0.72.0/22',
    '2400:cb00::/32','2606:4700::/32','2803:f800::/32','2405:b500::/32','2405:8100::/32','2a06:98c0::/29','2c0f:f248::/32',
];

function ip_in_cidr(string $ip, string $cidr): bool
{
    [$net, $bits] = array_pad(explode('/', $cidr, 2), 2, null);
    $ipBin = @inet_pton($ip); $netBin = @inet_pton((string)$net);
    if ($ipBin === false || $netBin === false || strlen($ipBin) !== strlen($netBin)) return false;
    $bits = $bits === null ? strlen($ipBin) * 8 : (int)$bits;
    $bytes = intdiv($bits, 8); $rem = $bits % 8;
    if (substr($ipBin, 0, $bytes) !== substr($netBin, 0, $bytes)) return false;
    if ($rem === 0) return true;
    $mask = (0xff << (8 - $rem)) & 0xff;
    return (ord($ipBin[$bytes]) & $mask) === (ord($netBin[$bytes]) & $mask);
}

function client_ip(): string
{
    $peer = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    if (strtolower(trim((string)(config('security.trusted_proxy') ?? ''))) !== 'cloudflare') return $peer !== '' ? $peer : 'unknown';
    $ranges = config('security.trusted_proxy_ranges');
    $ranges = is_array($ranges) && $ranges ? array_map('strval', $ranges) : TEGH_CLOUDFLARE_RANGES;
    $trusted = false;
    foreach ($ranges as $range) { if (ip_in_cidr($peer, $range)) { $trusted = true; break; } }
    $forwarded = trim((string)($_SERVER['HTTP_CF_CONNECTING_IP'] ?? ''));
    if ($trusted && $forwarded !== '' && filter_var($forwarded, FILTER_VALIDATE_IP)) return $forwarded;
    return $peer !== '' ? $peer : 'unknown';
}

function client_ip_hash(): string
{
    return secret_hash(client_ip());
}

function user_agent_hash(): string
{
    return secret_hash(substr((string)($_SERVER['HTTP_USER_AGENT'] ?? 'unknown'), 0, 500));
}

/**
 * Remove credentials and authentication material before diagnostic text is
 * written to the private owner-only incident trail. Request bodies are never
 * collected by this subsystem.
 */
function system_incident_redact_text(mixed $value, int $limit = 20000): string
{
    $text = str_replace("\0", '', (string)$value);
    $patterns = [
        '/\b(Bearer)\s+[A-Za-z0-9._~+\/=:-]+/i' => '$1 [REDACTED]',
        '/\bsk-[A-Za-z0-9_-]{12,}\b/' => '[REDACTED_KEY]',
        '/\b(authorization|cookie|set-cookie|password|passwd|token|secret|api[_-]?key|csrf)\b\s*[:=]\s*(?:"[^"]*"|\'[^\']*\'|[^\s,;&]+)/i' => '$1=[REDACTED]',
        '/([?&](?:token|key|secret|password|code)=)[^&\s]+/i' => '$1[REDACTED]',
    ];
    foreach ($patterns as $pattern => $replacement) {
        $text = preg_replace($pattern, $replacement, $text) ?? $text;
    }
    return mb_substr($text, 0, max(0, $limit));
}

function system_incident_clean_context(mixed $value, int $depth = 0): mixed
{
    if ($depth >= 5) return '[DEPTH_LIMIT]';
    if (is_array($value)) {
        $clean = [];
        $count = 0;
        foreach ($value as $key => $item) {
            if ($count++ >= 80) {
                $clean['_truncated'] = true;
                break;
            }
            $name = mb_substr((string)$key, 0, 120);
            if (preg_match('/password|passwd|token|secret|api[_-]?key|authorization|cookie|csrf/i', $name)) {
                $clean[$name] = '[REDACTED]';
            } else {
                $clean[$name] = system_incident_clean_context($item, $depth + 1);
            }
        }
        return $clean;
    }
    if (is_string($value)) return system_incident_redact_text($value, 5000);
    if (is_int($value) || is_float($value) || is_bool($value) || $value === null) return $value;
    return system_incident_redact_text((string)$value, 1000);
}

/** Return an append-only log path that is guaranteed to be outside webroot. */
function system_incident_log_path(): ?string
{
    static $resolved = false;
    static $path = null;
    if ($resolved) return $path;
    $resolved = true;
    try {
        $configured = trim((string)(config('incident_log_path') ?? ''));
    } catch (Throwable) {
        $configured = '';
    }
    $candidate = $configured !== ''
        ? $configured
        : dirname(__DIR__, 2) . '/sr-accountax-private/system-incidents.ndjson';
    if ($candidate === '' || $candidate[0] !== '/') return null;
    $directory = dirname($candidate);
    if (!is_dir($directory) && !@mkdir($directory, 0700, true) && !is_dir($directory)) return null;
    $realDirectory = realpath($directory);
    $webroot = realpath(dirname(__DIR__));
    if ($realDirectory === false || $webroot === false) return null;
    if ($realDirectory === $webroot || str_starts_with($realDirectory, $webroot . DIRECTORY_SEPARATOR)) return null;
    $path = $realDirectory . DIRECTORY_SEPARATOR . basename($candidate);
    return $path;
}

function system_incident_write_private_log(array $event): void
{
    $path = system_incident_log_path();
    if ($path === null) return;
    try {
        $line = json_encode($event, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR) . PHP_EOL;
        if (@file_put_contents($path, $line, FILE_APPEND | LOCK_EX) === false) {
            error_log('Tegh could not append the private system incident log.');
            return;
        }
        @chmod($path, 0600);
    } catch (Throwable $error) {
        error_log('Tegh could not encode the private system incident log: ' . $error->getMessage());
    }
}

/** Read only the newest private fallback records; callers must enforce owner access. */
function system_incident_private_events(int $limit = 500): array
{
    $path = system_incident_log_path();
    if ($path === null || !is_file($path) || !is_readable($path)) return [];
    $handle = @fopen($path, 'rb');
    if ($handle === false) return [];
    try {
        $size = @filesize($path);
        $window = 8 * 1024 * 1024;
        if (is_int($size) && $size > $window) {
            @fseek($handle, -$window, SEEK_END);
            @fgets($handle); // discard a partial first line
        }
        $rows = [];
        while (($line = fgets($handle)) !== false) {
            try {
                $row = json_decode($line, true, 64, JSON_THROW_ON_ERROR);
                if (!is_array($row) || empty($row['id'])) continue;
                $rows[] = $row;
                if (count($rows) > $limit) array_shift($rows);
            } catch (Throwable) {
                // A torn final line must not make the owner audit unavailable.
            }
        }
        return $rows;
    } finally {
        fclose($handle);
    }
}

function system_incident_severity(int $status, ?Throwable $exception, array $context): string
{
    $override = (string)($context['severity'] ?? '');
    if (in_array($override, ['info','warning','error','critical'], true)) return $override;
    if ($exception !== null) return 'critical';
    if ($status >= 500) return 'error';
    if (in_array($status, [401,403,429], true)) return 'warning';
    return 'info';
}

/**
 * Persist a diagnostic incident without ever changing the response outcome.
 * The private NDJSON file captures database/transaction failures; the database
 * copy powers the platform-owner audit UI when it is safe to insert one.
 */
function record_system_incident(
    string $publicMessage,
    int $status,
    string $code,
    ?Throwable $exception = null,
    array $context = [],
): string {
    static $recording = false;
    try {
        $id = 'sysincident_' . bin2hex(random_bytes(16));
    } catch (Throwable) {
        $id = 'sysincident_' . hash('sha256', microtime(true) . '|' . request_id());
    }
    if ($recording) return $id;
    $recording = true;
    try {
        $route = system_incident_redact_text((string)($context['route'] ?? ($_GET['route'] ?? ($_SERVER['PATH_INFO'] ?? 'startup'))), 180);
        $method = strtoupper(mb_substr((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'), 0, 12));
        $requestId = system_incident_redact_text((string)($context['requestId'] ?? request_id()), 80);
        $companyId = trim((string)($context['companyId'] ?? ($_SERVER['HTTP_X_COMPANY_ID'] ?? ($_GET['companyId'] ?? ''))));
        if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $companyId)) $companyId = '';
        $userId = '';
        $userEmail = '';
        try {
            if (function_exists('session_record')) {
                $session = session_record();
                if (is_array($session)) {
                    $userId = (string)($session['user_id'] ?? '');
                    $userEmail = (string)($session['email'] ?? '');
                }
            }
        } catch (Throwable) {}
        try { $ipHash = client_ip_hash(); } catch (Throwable) { $ipHash = ''; }
        try { $agentHash = user_agent_hash(); } catch (Throwable) { $agentHash = ''; }
        $source = preg_replace('/[^a-z0-9_-]/i', '', (string)($context['source'] ?? ($exception ? 'uncaught_exception' : 'request_rejected'))) ?: 'request_rejected';
        $source = mb_substr($source, 0, 40);
        $internalMessage = system_incident_redact_text((string)($context['internalMessage'] ?? ($exception?->getMessage() ?? $publicMessage)), 20000);
        $exceptionClass = system_incident_redact_text((string)($exception ? $exception::class : ($context['exceptionClass'] ?? '')), 200);
        $exceptionFile = system_incident_redact_text((string)($exception?->getFile() ?? ($context['originFile'] ?? '')), 1000);
        $exceptionLine = (int)($exception?->getLine() ?? ($context['originLine'] ?? 0));
        $stackTrace = system_incident_redact_text((string)($context['stackTrace'] ?? ($exception?->getTraceAsString() ?? '')), 30000);
        $cleanContext = system_incident_clean_context(array_diff_key($context, array_flip([
            'source','severity','route','requestId','internalMessage','exceptionClass','originFile','originLine','stackTrace',
        ])));
        $contextJson = json_encode($cleanContext, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $occurredAt = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
        $event = [
            'id'=>$id,'occurred_at'=>$occurredAt,'severity'=>system_incident_severity($status,$exception,$context),
            'source'=>$source,'route'=>$route,'method'=>$method,'http_status'=>$status > 0 ? $status : null,
            'error_code'=>mb_substr($code,0,120),'public_message'=>system_incident_redact_text($publicMessage,1000),
            'internal_message'=>$internalMessage,'exception_class'=>$exceptionClass,'exception_file'=>$exceptionFile,
            'exception_line'=>$exceptionLine > 0 ? $exceptionLine : null,'stack_trace'=>$stackTrace,
            'request_id'=>$requestId,'user_id'=>$userId !== '' ? $userId : null,'user_email'=>$userEmail !== '' ? $userEmail : null,
            'company_id'=>$companyId !== '' ? $companyId : null,'ip_hash'=>$ipHash,'user_agent_hash'=>$agentHash,
            'context_json'=>$contextJson,'created_at'=>$occurredAt,
        ];
        system_incident_write_private_log($event);
        if (function_exists('tegh_monitor_serious_error')) tegh_monitor_serious_error($event['severity'], $event['error_code'], (int)$status, $requestId);
        try {
            if (function_exists('schema_table_exists') && schema_table_exists('platform_incident_log')) {
                $pdo = db();
                if (!$pdo->inTransaction()) {
                    $pdo->prepare('INSERT INTO platform_incident_log
                        (id,occurred_at,severity,source,route,method,http_status,error_code,public_message,internal_message,exception_class,exception_file,exception_line,stack_trace,request_id,user_id,user_email,company_id,ip_hash,user_agent_hash,context_json)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([
                        $event['id'],$event['occurred_at'],$event['severity'],$event['source'],$event['route'],$event['method'],$event['http_status'],
                        $event['error_code'],$event['public_message'],$event['internal_message'],$event['exception_class'] ?: null,
                        $event['exception_file'] ?: null,$event['exception_line'],$event['stack_trace'] ?: null,$event['request_id'],
                        $event['user_id'],$event['user_email'],$event['company_id'],$event['ip_hash'],$event['user_agent_hash'],$event['context_json'],
                    ]);
                }
            }
        } catch (Throwable $storageError) {
            error_log('Tegh incident database copy failed request=' . $requestId . ' ' . $storageError->getMessage());
        }
    } catch (Throwable $loggingError) {
        error_log('Tegh incident recording failed: ' . $loggingError->getMessage());
    } finally {
        $recording = false;
    }
    return $id;
}

function clean_text(mixed $value, string $label, int $max = 160): string
{
    if ($value !== null && !is_scalar($value)) fail($label . ' must be text.', 422, 'invalid_text');
    $text = preg_replace('/\s+/u', ' ', trim((string)$value)) ?? '';
    if ($text === '') {
        fail($label . ' is required.');
    }
    if (mb_strlen($text) > $max) {
        fail($label . ' must be ' . $max . ' characters or fewer.');
    }
    return $text;
}

function optional_text(mixed $value, int $max = 500): ?string
{
    if ($value !== null && !is_scalar($value)) fail('A text value has an invalid type.', 422, 'invalid_text');
    $text = preg_replace('/\s+/u', ' ', trim((string)$value)) ?? '';
    if ($text === '') {
        return null;
    }
    if (mb_strlen($text) > $max) {
        fail('A text value is too long.');
    }
    return $text;
}

function safe_email(mixed $value): string
{
    $email = strtolower(trim((string)$value));
    if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        fail('Enter a valid email address.');
    }
    return $email;
}

function safe_date(mixed $value, string $label = 'Date'): string
{
    $text = trim((string)$value);
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $text, new DateTimeZone('UTC'));
    if (!$date || $date->format('Y-m-d') !== $text) {
        fail($label . ' must use YYYY-MM-DD.');
    }
    return $text;
}

function safe_cents(mixed $value, string $label, bool $allowZero = false): int
{
    if (is_int($value)) {
        $amount = $value;
    } elseif (is_numeric($value) && (string)(int)$value === trim((string)$value)) {
        $amount = (int)$value;
    } else {
        fail($label . ' must be an integer number of cents.');
    }
    if ((!$allowZero && $amount === 0) || abs($amount) > 100_000_000_000) {
        fail($label . ' is outside the supported range.');
    }
    return $amount;
}

function province_rate_bps(string $province): int
{
    return match (strtoupper($province)) {
        'ON' => 1300,
        'NS' => 1400,
        'NB', 'NL', 'PE' => 1500,
        default => 500,
    };
}

/* R136: the PST/QST/RST rate is stored exactly in thousandths of a percent
   (companies.pst_rate_mpct: 7% = 7000, QST 9.975% = 9975). The older whole
   basis-point column pst_rate_bps cannot hold 9.975% and is kept, rounded,
   only for older readers. The column is added on first write; until then the
   rate falls back to pst_rate_bps x 10, which is exact for every whole-bps rate. */
function company_pst_rate_mpct(array $company): int
{
    if (array_key_exists('pst_rate_mpct', $company) && $company['pst_rate_mpct'] !== null) return max(0, (int)$company['pst_rate_mpct']);
    return max(0, (int)($company['pst_rate_bps'] ?? 0) * 10);
}

function tegh_pst_rate_precision_ready(): bool
{
    static $ready = null;
    if ($ready === true) return true;
    if (!function_exists('schema_column_exists')) return false;
    if (!schema_column_exists('companies', 'pst_rate_mpct')) {
        if (db()->inTransaction()) return false; // DDL would commit an open transaction
        schema_add_column('companies', 'pst_rate_mpct', 'INT NULL DEFAULT NULL AFTER `pst_rate_bps`'); // R228 V-58: safe when a concurrent request adds it
        db()->exec('UPDATE companies SET pst_rate_mpct = pst_rate_bps * 10 WHERE pst_rate_mpct IS NULL');
    }
    return $ready = true;
}

/** Parse a PST rate from input: pstRateMpct (preferred), pstRatePercent, or legacy pstRateBps. */
function pst_rate_mpct_from_input(array $input, ?int $fallback = null): int
{
    if (isset($input['pstRateMpct']) && $input['pstRateMpct'] !== '') $v = filter_var($input['pstRateMpct'], FILTER_VALIDATE_INT);
    elseif (isset($input['pstRatePercent']) && $input['pstRatePercent'] !== '') $v = is_numeric($input['pstRatePercent']) ? (int)round((float)$input['pstRatePercent'] * 1000) : false;
    elseif (isset($input['pstRateBps']) && $input['pstRateBps'] !== '') $v = is_numeric($input['pstRateBps']) ? (int)round((float)$input['pstRateBps'] * 10) : false;
    else $v = $fallback ?? 0;
    if ($v === false || $v < 0 || $v > 25000) fail('PST rate must be between 0% and 25% (up to three decimals, for example 9.975).', 422, 'pst_rate_invalid');
    return (int)$v;
}

/** Keep same-second audit rows in insertion order under the company write lock. */
function audit_ordered_id(?array $last, string $candidate, string $createdAt): string
{
    if ($last === null || $createdAt > (string)$last['created_at']) return $candidate;
    if ($createdAt < (string)$last['created_at']) throw new RuntimeException('Audit clock moved backwards. Retry after the clock catches up.');
    if (strcmp($candidate, (string)$last['id']) > 0) return $candidate;
    // Existing audit IDs and IDs remapped by a signed restore both use a
    // 128-bit hex suffix. Increment the latest ID instead of allowing a random
    // lower ID to sort before its predecessor and fork the next chain link.
    if (!preg_match('/\A((?:audit|rest)_)([a-f0-9]{32})\z/', (string)$last['id'], $match)) throw new RuntimeException('Audit ordering requires review of the latest record ID.');
    $hex = $match[2];
    for ($i = 31; $i >= 0; $i--) {
        if ($hex[$i] === 'f') { $hex[$i] = '0'; continue; }
        $hex[$i] = '0123456789abcdef'[hexdec($hex[$i]) + 1];
        return $match[1].$hex;
    }
    throw new RuntimeException('Audit ID range exhausted for this second. Retry in a moment.');
}

function audit_event(array $user, string $companyId, string $action, string $entityType, string $entityId, array $metadata = []): void
{
    $pdo = db();
    $ownsTransaction = !$pdo->inTransaction();
    if ($ownsTransaction) {
        $pdo->beginTransaction();
    }
    try {
        // The company voucher-sequence row is also the company-level write lock for
        // audit ordering. It prevents concurrent requests from creating two audit
        // entries that both point to the same previous hash.
        if (function_exists('schema_table_exists') && schema_table_exists('voucher_sequences')) {
            // INSERT IGNORE can leave concurrent duplicate-key callers holding
            // shared record locks before both try to upgrade with FOR UPDATE.
            // A no-op duplicate update obtains the company row's exclusive lock
            // immediately, so audit writers queue in one order instead of
            // deadlocking during the subsequent lock read.
            $pdo->prepare('INSERT INTO voucher_sequences (company_id,next_serial) VALUES (?,1) ON DUPLICATE KEY UPDATE next_serial=next_serial')->execute([$companyId]);
            $lock = $pdo->prepare('SELECT next_serial FROM voucher_sequences WHERE company_id=? FOR UPDATE');
            $lock->execute([$companyId]);
            $lock->fetchColumn();
        }

        $id = new_id('audit');
        $json = json_encode($metadata, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        if (function_exists('schema_column_exists') && schema_column_exists('audit_log', 'entry_hash')) {
            $createdAt = gmdate('Y-m-d H:i:s');
            // A locking read sees the latest committed tail even when the
            // caller established a repeatable-read snapshot before the lock.
            $stmt = $pdo->prepare('SELECT id,entry_hash,created_at FROM audit_log WHERE company_id=? ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE');
            $stmt->execute([$companyId]);
            $last = $stmt->fetch() ?: null;
            $previous = (string)($last['entry_hash'] ?? '');
            $id = audit_ordered_id($last, $id, $createdAt);
            $rid = request_id();
            $entry = hash('sha256', implode('|', [$companyId,$previous,$id,(string)$user['id'],(string)$user['email'],$action,$entityType,$entityId,$json,$rid,$createdAt]));
            $pdo->prepare('INSERT INTO audit_log (id,company_id,actor_user_id,actor_email,action,entity_type,entity_id,metadata_json,previous_hash,entry_hash,request_id,ip_hash,user_agent_hash,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
                ->execute([$id,$companyId,$user['id'],$user['email'],$action,$entityType,$entityId,$json,$previous,$entry,$rid,client_ip_hash(),user_agent_hash(),$createdAt]);
        } else {
            $pdo->prepare('INSERT INTO audit_log (id,company_id,actor_user_id,actor_email,action,entity_type,entity_id,metadata_json) VALUES (?,?,?,?,?,?,?,?)')
                ->execute([$id,$companyId,$user['id'],$user['email'],$action,$entityType,$entityId,$json]);
        }

        if (function_exists('platform_voucher_from_audit')) {
            platform_voucher_from_audit($user,$companyId,$action,$entityType,$entityId,$metadata);
        }
        if ($ownsTransaction) {
            $pdo->commit();
        }
    } catch (Throwable $e) {
        if ($ownsTransaction && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

function password_algorithm(): string|int|null
{
    return defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
}

function validate_new_password(string $password): void
{
    if (strlen($password) < 12 || strlen($password) > 200) {
        fail('Password must contain between 12 and 200 characters.');
    }
    if (!preg_match('/[a-z]/', $password) || !preg_match('/[A-Z]/', $password) || !preg_match('/\d/', $password)) {
        fail('Password must include upper-case, lower-case, and numeric characters.');
    }
}

function set_session_cookie(string $token, int $expires): void
{
    setcookie((string)config('app.session_cookie'), $token, [
        'expires' => $expires,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function set_csrf_cookie(string $token, int $expires): void
{
    setcookie((string)config('app.session_cookie') . '_csrf', $token, [
        'expires' => $expires,
        'path' => '/',
        'secure' => true,
        'httponly' => false,
        'samesite' => 'Strict',
    ]);
}

function clear_session_cookie(): void
{
    setcookie((string)config('app.session_cookie'), '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    setcookie((string)config('app.session_cookie') . '_csrf', '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => false,
        'samesite' => 'Strict',
    ]);
}

function create_session(string $userId, bool $mfaVerified = true): array
{
    $token = base64url_encode(random_bytes(32));
    $csrf = base64url_encode(random_bytes(32));
    $hours = max(1, min(72, (int)(config('app.session_hours') ?? 12)));
    $expiresAt = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify('+' . $hours . ' hours');
    $sessionId = new_id('session');
    // R164: when the sessions table carries the MFA flag, record whether this session has
    // already cleared second-factor verification. Installs that predate the column behave
    // exactly as before (every session is implicitly verified).
    if (schema_column_exists('sessions', 'mfa_verified')) {
        $stmt = db()->prepare('INSERT INTO sessions (id, user_id, token_hash, csrf_hash, ip_hash, user_agent_hash, expires_at, last_seen_at, mfa_verified) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?)');
        $stmt->execute([
            $sessionId, $userId, secret_hash($token), secret_hash($csrf),
            client_ip_hash(), user_agent_hash(), $expiresAt->format('Y-m-d H:i:s'), $mfaVerified ? 1 : 0,
        ]);
    } else {
        $stmt = db()->prepare('INSERT INTO sessions (id, user_id, token_hash, csrf_hash, ip_hash, user_agent_hash, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
        $stmt->execute([
            $sessionId, $userId, secret_hash($token), secret_hash($csrf),
            client_ip_hash(), user_agent_hash(), $expiresAt->format('Y-m-d H:i:s'),
        ]);
    }
    set_session_cookie($token, $expiresAt->getTimestamp());
    set_csrf_cookie($csrf, $expiresAt->getTimestamp());
    // R164: mfa_verified lets auth_payload() tell the client at once whether two-step verification is still needed.
    // sessionId is for server use only (for example binding an emailed sign-in code to this session); never send it out.
    if (function_exists('tegh_session_store_edition')) tegh_session_store_edition($sessionId); // IN-1
    return ['csrfToken' => $csrf, 'expiresAt' => $expiresAt->format(DateTimeInterface::ATOM), 'mfa_verified' => $mfaVerified ? 1 : 0, 'sessionId' => $sessionId];
}

function csrf_cookie_value(): string
{
    return trim((string)($_COOKIE[(string)config('app.session_cookie') . '_csrf'] ?? ''));
}

function session_record(): ?array
{
    static $loaded = false;
    static $record = null;
    if ($loaded) {
        return $record;
    }
    $loaded = true;
    $token = trim((string)($_COOKIE[(string)config('app.session_cookie')] ?? ''));
    if ($token === '') {
        return null;
    }
    $mfaCol = schema_column_exists('sessions', 'mfa_verified') ? 's.mfa_verified,' : '1 AS mfa_verified,';
    $mfaCol .= schema_column_exists('sessions', 'edition') ? ' s.edition,' : " 'CA' AS edition,"; // IN-1
    $stmt = db()->prepare("SELECT s.id AS session_id, s.user_id, s.csrf_hash, s.ip_hash, s.user_agent_hash, s.expires_at, s.created_at AS authenticated_at, $mfaCol u.email, u.display_name
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.active = 1 LIMIT 1");
    $stmt->execute([secret_hash($token)]);
    $row = $stmt->fetch();
    if (!$row || !hash_equals((string)$row['user_agent_hash'], user_agent_hash())) {
        clear_session_cookie();
        return null;
    }
    if (tegh_deletion_registered('user', (string)$row['user_id'])) {
        // R164: a session restored together with a deleted login is never honoured.
        db()->prepare('DELETE FROM sessions WHERE user_id = ?')->execute([$row['user_id']]);
        tegh_deletion_reappeared('user', (string)$row['user_id']);
        clear_session_cookie();
        return null;
    }
    $record = $row;
    db()->prepare('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$row['session_id']]);
    return $record;
}

/*
 * R164 deletion register. A restore of an older database backup must not silently bring back a login or a company
 * that was deleted after that backup was taken. Every completed deletion is appended to a small file kept in the
 * private folder, outside the database and outside the backed-up storage folder, so a restore does not roll it back.
 * Sign-in, sessions and company selection refuse anything on the register, and monitoring alerts the operator.
 * Entries hold only the internal ID, type, time and (for logins) a hash of the email address.
 */
function tegh_deletion_register_path(): ?string
{
    $configured = trim((string)(config('deletion_register_path') ?? ''));
    if ($configured !== '') return $configured;
    $log = function_exists('system_incident_log_path') ? system_incident_log_path() : null;
    return $log !== null ? dirname($log) . DIRECTORY_SEPARATOR . 'deletion-register.ndjson' : null;
}

/** @return array<string,array<string,array>> type => id => entry */
function tegh_deletion_register(bool $reload = false): array
{
    static $cache = null;
    if ($cache !== null && !$reload) return $cache;
    $cache = ['user' => [], 'company' => []];
    $path = tegh_deletion_register_path();
    if ($path === null || !is_file($path)) return $cache;
    foreach (@file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $entry = json_decode($line, true);
        if (!is_array($entry) || !isset($cache[$entry['type'] ?? '']) || !is_string($entry['id'] ?? null)) continue;
        // A later "restored" entry (the platform owner deliberately restored a login) cancels the deletion entry.
        if (!empty($entry['restored'])) unset($cache[$entry['type']][$entry['id']]);
        else $cache[$entry['type']][$entry['id']] = $entry;
    }
    return $cache;
}

function tegh_deletion_registered(string $type, string $id): bool
{
    return $id !== '' && isset(tegh_deletion_register()[$type][$id]);
}

/** Call only after the deletion has been committed. A failure to write is logged loudly but does not undo the deletion. */
function tegh_deletion_register_add(string $type, string $id, array $extra = []): void
{
    $path = tegh_deletion_register_path();
    if ($path === null) { error_log('Tegh deletion register: no private folder; deletion of ' . $type . ' not registered'); return; }
    $entry = (!empty($extra['restored']) ? ['type' => $type, 'id' => $id, 'restored' => true, 'restoredAt' => gmdate('c')] : ['type' => $type, 'id' => $id, 'deletedAt' => gmdate('c')])
        + ['requestId' => request_id()] + array_intersect_key($extra, array_flip(['emailSha256', 'by']));
    if (@file_put_contents($path, json_encode($entry, JSON_UNESCAPED_SLASHES) . PHP_EOL, FILE_APPEND | LOCK_EX) === false) {
        error_log('Tegh deletion register could not be written for ' . $type . ' ' . $id);
        if (function_exists('record_system_incident')) record_system_incident('Deletion register could not be written.', 500, 'deletion_register_write_failed', null, ['source' => 'deletion_register', 'severity' => 'error', 'type' => $type, 'id' => $id]);
        return;
    }
    @chmod($path, 0600);
    tegh_deletion_register(true);
}

/** A deleted login or company is present in the database again (an older backup was restored). Refuse and record it once. */
function tegh_deletion_reappeared(string $type, string $id): void
{
    static $noted = [];
    if (isset($noted[$type . $id])) return;
    $noted[$type . $id] = true;
    if (function_exists('record_system_incident')) record_system_incident('A deleted ' . $type . ' is present again after a restore and was refused.', 410, 'deleted_' . $type . '_reappeared', null, ['source' => 'deletion_register', 'severity' => 'error', 'type' => $type, 'id' => $id]);
}

function require_user(): array
{
    $session = session_record();
    if (!$session) {
        fail('Sign in is required.', 401, 'authentication_required');
    }
    return [
        'id' => (string)$session['user_id'],
        'email' => (string)$session['email'],
        'displayName' => (string)$session['display_name'],
        'sessionId' => (string)$session['session_id'],
    ];
}

function require_csrf(): void
{
    if (in_array(request_method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $session = session_record();
    if (!$session) {
        fail('Sign in is required.', 401, 'authentication_required');
    }
    $provided = trim((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
    if ($provided === '' || !hash_equals((string)$session['csrf_hash'], secret_hash($provided))) {
        fail('The security token is missing or expired. Refresh and try again.', 403, 'csrf_rejected');
    }
}

function company_role_permissions(string $role): array
{
    $catalog = [
        'viewer' => [
            'company.view','customers.view','vendors.view','invoices.view','bills.view','banking.view',
            'journals.view','reports.view','attachments.view','audit.view',
        ],
        'editor' => [
            'company.view','customers.view','customers.write','vendors.view','vendors.write',
            'invoices.view','invoices.write','bills.view','bills.write','payments.write',
            'ar.credit_note.write','ar.debit_note.write','ap.credit_note.write','ap.debit_note.write',
            'banking.view','banking.import','banking.match','banking.reconcile',
            'journals.view','journals.write','reports.view','reports.export','attachments.view','attachments.write','audit.view','payroll.view','payroll.manage',
            'inventory.keep',
        ],
        'admin' => [
            'company.view','company.settings','customers.view','customers.write','vendors.view','vendors.write',
            'invoices.view','invoices.write','invoices.reverse','bills.view','bills.write','bills.reverse','payments.write','payments.reverse',
            'ar.credit_note.write','ar.debit_note.write','ap.credit_note.write','ap.debit_note.write',
            'banking.view','banking.import','banking.match','banking.reconcile','banking.reverse',
            'journals.view','journals.write','journals.reverse','reports.view','reports.export',
            'attachments.view','attachments.write','audit.view','users.view','users.invite','users.manage',
            'period.lock','period.unlock','payroll.view','payroll.manage','integrity.run','inventory.keep','inventory.account',
        ],
        // R214: a stock keeper counts and moves stock and sees quantities only.
        'stock_keeper' => ['company.view','inventory.keep'],
        'owner' => ['*'],
        'support' => [
            'company.view','customers.view','vendors.view','invoices.view','bills.view','banking.view',
            'journals.view','reports.view','attachments.view','audit.view',
        ],
    ];
    return $catalog[$role] ?? [];
}

// R221 F-05: routes that return ledger, report, payment or bank figures are refused, before their handlers run, for a
// role without report access (the stock keeper). Several of them checked only company.view. Roles that hold
// reports.view (owner, admin, editor, viewer, support) are not affected.
function tegh_r221_financial_route_guard(string $route): void
{
    $prefixes=['accounting-notes','advanced','operations/tax-report','payments','portal/aging','portal/financial-report','portal/trial-balance',
        'portal/day-book','portal/gl-account-ledger','portal/audit-history','financial-analysis','insights','journals','reports','bank-accounts','bank-transactions','ledger'];
    $hit=false;foreach($prefixes as $prefix)if($route===$prefix||str_starts_with($route,$prefix.'/')){$hit=true;break;}
    if(!$hit)return;
    $companyId=trim((string)($_SERVER['HTTP_X_COMPANY_ID']??$_GET['companyId']??''));
    if($companyId==='')return;
    $company=require_company(require_user());
    if(!company_role_can((string)($company['role']??''),'reports.view'))fail('Your company role does not permit this action.',403,'permission_forbidden');
}

// R221 F-05: a role without report access (the stock keeper: quantities only) gets no financial figures from the
// workspace or the home-screen summary. Lists the role may not view are emptied, totals are left out, and
// financialScope tells the browser to leave the money cards off the screen. Roles with reports.view are unchanged.
function tegh_r221_scope_workspace(array $data, array $company): array
{
    $role=(string)($company['role']??'');
    if(company_role_can($role,'reports.view'))return $data;
    $lists=['invoices'=>'invoices.view','bills'=>'bills.view','expenses'=>'bills.view','bankAccounts'=>'banking.view','bankTransactions'=>'banking.view',
        'importBatches'=>'banking.view','reconciliations'=>'banking.view','ledgerLines'=>'journals.view','manualJournals'=>'journals.view',
        'accounts'=>'journals.view','auditEvents'=>'audit.view','cashFlow'=>'reports.view'];
    foreach($lists as $key=>$permission)if(array_key_exists($key,$data)&&!company_role_can($role,$permission))$data[$key]=[];
    foreach(['customers'=>'customers.view','vendors'=>'vendors.view'] as $key=>$permission){
        if(!isset($data[$key])||!is_array($data[$key])||company_role_can($role,$permission))continue;
        $data[$key]=array_values(array_map(static fn($row)=>is_array($row)?['id'=>$row['id']??null,'name'=>$row['name']??'']:$row,$data[$key]));
    }
    // Same shape, no figures: the core screens read these objects, so numbers become 0 and lists become empty.
    $blank=static function($value)use(&$blank){if(is_array($value)){if(array_is_list($value))return [];foreach($value as $k=>$v)$value[$k]=$blank($v);return $value;}return is_int($value)||is_float($value)?0:$value;};
    foreach(['summary','receivableAging','payableAging','bankTransactionsMeta','openingBalanceStatus','workflowEvidence','performance'] as $key)if(isset($data[$key])&&is_array($data[$key]))$data[$key]=$blank($data[$key]);
    if(array_key_exists('lastCompletedReconciliation',$data))$data['lastCompletedReconciliation']=null;
    if(isset($data['productsServices'])&&is_array($data['productsServices'])&&!company_role_can($role,'invoices.view')&&!company_role_can($role,'bills.view'))
        $data['productsServices']=array_values(array_map(static function($row){if(!is_array($row))return $row;foreach(['salesValueCents','purchaseValueCents','salesLineCount','purchaseLineCount','salesQuantityMilli','purchaseQuantityMilli'] as $k)unset($row[$k]);return $row;},$data['productsServices']));
    $data['financialScope']='restricted';
    return $data;
}

// V-94 (Stage B): a read that builds a whole-company view (as the workspace has since R193) may use up to 256 MB, where the
// host allows it. It never lowers a higher limit.
function tegh_large_read_memory(): void
{
    $v = trim((string)ini_get('memory_limit'));
    if ($v === '-1') return;
    $n = (int)$v; $bytes = match (strtolower(substr($v, -1))) { 'g' => $n * 1073741824, 'm' => $n * 1048576, 'k' => $n * 1024, default => $n };
    if ($bytes < 268435456) @ini_set('memory_limit', '256M');
}

function company_role_can(string $role,string $permission): bool
{
    $permissions=company_role_permissions($role);
    return in_array('*',$permissions,true)||in_array($permission,$permissions,true);
}

function require_company_permission(array $company,string $permission): void
{
    if(!company_role_can((string)$company['role'],$permission)){
        fail('Your company role does not permit this action.',403,'permission_forbidden');
    }
    if(function_exists('tegh_enforce_current_route_feature'))tegh_enforce_current_route_feature($company);
}

function company_role_label(string $role): string
{
    return match($role){
        'owner'=>'Company Owner','admin'=>'Company Admin','editor'=>'Editor','viewer'=>'Viewer','support'=>'Support','stock_keeper'=>'Stock Keeper',default=>ucfirst($role),
    };
}

/** R157: the time zone of the company this request works on; Tegh's default is Toronto. */
function tegh_set_accounting_timezone(string $zone): void
{
    $GLOBALS['tegh_accounting_timezone'] = ($zone !== '' && in_array($zone, timezone_identifiers_list(), true)) ? $zone : 'America/Toronto';
}

function tegh_accounting_timezone(): string
{
    return (string)($GLOBALS['tegh_accounting_timezone'] ?? 'America/Toronto');
}

function require_company(array $user): array
{
    $companyId = trim((string)($_SERVER['HTTP_X_COMPANY_ID'] ?? $_GET['companyId'] ?? ''));
    if ($companyId === '') {
        fail('Choose a company first.', 409, 'company_required');
    }
    if (tegh_deletion_registered('company', $companyId)) {
        tegh_deletion_reappeared('company', $companyId);
        fail('This company was deleted and is not available.', 410, 'company_deleted', false);
    }
    $statusClause = schema_column_exists('company_members','status') ? " AND cm.status='active'" : '';
    $stmt = db()->prepare("SELECT c.*, cm.role FROM companies c
        JOIN company_members cm ON cm.company_id = c.id
        WHERE c.id = ? AND cm.user_id = ? AND c.active = 1".$statusClause." LIMIT 1");
    $stmt->execute([$companyId, $user['id']]);
    $company = $stmt->fetch();
    // Platform ownership grants administration controls, not implicit access
    // to another tenant's books. Company data requires membership or a current,
    // explicit support grant below.
    if (!$company && schema_table_exists('support_requests') && schema_column_exists('users','platform_role')) {
        $support = db()->prepare("SELECT c.*,'support' AS role FROM companies c JOIN support_requests sr ON sr.company_id=c.id JOIN users u ON u.id=sr.assigned_to WHERE c.id=? AND sr.assigned_to=? AND u.platform_role='platform_owner' AND sr.grant_access=1 AND sr.status IN ('pending','in_progress') AND (sr.access_expires_at IS NULL OR sr.access_expires_at>UTC_TIMESTAMP()) AND c.active=1 ORDER BY sr.created_at DESC LIMIT 1");
        $support->execute([$companyId,$user['id']]);
        $company=$support->fetch();
    }
    if (!$company) fail('The selected company is unavailable.',403,'company_forbidden');
    // IN-1: a company opens only in the edition (Canada or India) chosen at sign-in.
    if (function_exists('tegh_assert_company_edition')) tegh_assert_company_edition($company);
    // R157: the company's accounting date follows its time zone (Toronto when none is set).
    $companyZone = trim((string)($company['timezone'] ?? ''));
    if ($companyZone === '' && strtoupper((string)($company['edition'] ?? 'CA')) === 'IN') $companyZone = 'Asia/Kolkata';
    tegh_set_accounting_timezone($companyZone);
    $GLOBALS['tegh_company_currency'] = (string)($company['currency'] ?? 'CAD'); // R181: base currency for server-written text
    $GLOBALS['tegh_company_edition'] = (string)($company['edition'] ?? ''); // R192: edition of the open company, for server-written labels
    if ((string)($_SERVER['HTTP_X_SR_TEST_RUN'] ?? '') === '1') {
        $isCurrentTest = !empty($company['test_mode'])
            && ($company['test_expires_at'] === null || strtotime((string)$company['test_expires_at'].' UTC') > time());
        if (!$isCurrentTest) {
            fail('The intensive test request is restricted to an active Test Mode company.', 403, 'isolated_test_company_required');
        }
        $roleStmt = db()->prepare("SELECT platform_role FROM users WHERE id=? AND active=1 LIMIT 1");
        $roleStmt->execute([$user['id']]);
        if ((string)$roleStmt->fetchColumn() !== 'platform_owner') {
            fail('The intensive test request is restricted to the Tegh platform owner.', 403, 'test_owner_required');
        }
    }
    return $company;
}

function require_company_role(array $company, string ...$roles): void
{
    // Backward-compatible role gate used by existing accounting handlers.
    // Legacy "bookkeeper" means operational write access, now provided by Editor.
    // A request for owner-level administration also permits Admin, except where a
    // handler explicitly calls require_company_permission() for owner-only controls.
    $role=(string)$company['role'];
    // Temporary platform support grants are intentionally read-only. Support
    // may satisfy legacy viewer gates, but must never inherit bookkeeper/editor
    // write access through this compatibility helper.
    $allowed=($role==='support'&&in_array('viewer',$roles,true))
      ||in_array($role,$roles,true)
      ||($role==='admin'&&(in_array('owner',$roles,true)||in_array('bookkeeper',$roles,true)||in_array('viewer',$roles,true)))
      ||($role==='editor'&&(in_array('bookkeeper',$roles,true)||in_array('viewer',$roles,true)))
      ||($role==='viewer'&&in_array('viewer',$roles,true));
    if(!$allowed)fail('Your company role does not permit this action.', 403, 'role_forbidden');
    if(function_exists('tegh_enforce_current_route_feature'))tegh_enforce_current_route_feature($company);
}

function setup_required(): bool
{
    if (!schema_table_exists('users')) return true;
    $count = (int)db()->query('SELECT COUNT(*) FROM users')->fetchColumn();
    return $count === 0;
}

function initialize_schema(): void
{
    $sql = file_get_contents(__DIR__ . '/schema.sql');
    if ($sql === false) {
        throw new RuntimeException('The database schema file is missing.');
    }
    $statements = preg_split('/;\s*(?:\r?\n|$)/', $sql) ?: [];
    // MySQL and MariaDB implicitly commit many DDL statements. Running the
    // schema in an explicit PDO transaction would therefore fail on some
    // IONOS database versions when PDO later tries to commit it.
    foreach ($statements as $statement) {
        $statement = trim($statement);
        if ($statement !== '') {
            db()->exec($statement);
        }
    }
}

function cleanup_security_state(): void
{
    if (random_int(1, 100) !== 1) {
        return;
    }
    db()->exec("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()");
    db()->exec("DELETE FROM login_attempts WHERE attempted_at < UTC_TIMESTAMP() - INTERVAL 2 DAY");
}

tegh_track_active_request();
tegh_assert_not_in_maintenance_mode();
security_headers();
assert_same_origin();
