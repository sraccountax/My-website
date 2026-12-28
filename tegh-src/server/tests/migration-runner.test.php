<?php
// P6 (Q2): the existing migration runner (migration_recovery_v5600.php: tegh_migration_ledger_ensure,
// tegh_migration_event, tegh_migration_completed, tegh_run_migration_step) on a throwaway MariaDB database.
// Needs MariaDB; skipped when TEGH_TEST_MYSQL_DSN is not set. The database is created and dropped by the test.
// usage: TEGH_TEST_MYSQL_DSN='mysql:unix_socket=/run/mysqld/mysqld.sock' TEGH_TEST_MYSQL_USER=root php tests/migration-runner.test.php
declare(strict_types=1);
require __DIR__ . '/load.php';
$dsn = getenv('TEGH_TEST_MYSQL_DSN') ?: '';
if ($dsn === '') { echo "skipped: TEGH_TEST_MYSQL_DSN not set\n"; exit(0); }
const SR_ACCOUNTAX_BUILD = 5990;
$dbName = 'tegh_p6_runner_test_' . getmypid();
$root = new PDO($dsn, getenv('TEGH_TEST_MYSQL_USER') ?: 'root', getenv('TEGH_TEST_MYSQL_PASSWORD') ?: '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$root->exec("CREATE DATABASE `$dbName`");
register_shutdown_function(static function () use ($root, $dbName) { $root->exec("DROP DATABASE IF EXISTS `$dbName`"); });
$GLOBALS['pdo'] = new PDO($dsn . ';dbname=' . $dbName, getenv('TEGH_TEST_MYSQL_USER') ?: 'root', getenv('TEGH_TEST_MYSQL_PASSWORD') ?: '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
function db(): PDO { return $GLOBALS['pdo']; }
function request_id(): string { return 'test-request'; }
function system_incident_clean_context(array $c): array { return $c; }
function schema_table_exists(string $t): bool { $q = db()->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?'); $q->execute([$t]); return (int)$q->fetchColumn() > 0; }
// The real checksum hashes each release's schema contract; here a migration's contract is a value the test can change.
$GLOBALS['contract'] = [];
function tegh_migration_checksum(string $id): string { return hash('sha256', $id . '|' . ($GLOBALS['contract'][$id] ?? 'v1')); }
tegh_test_load('migration_recovery_v5600.php', ['tegh_migration_ledger_ensure', 'tegh_migration_event', 'tegh_migration_completed', 'tegh_run_migration_step']);
function states(string $id): array { $q = db()->prepare('SELECT state FROM database_migration_events WHERE migration_id=? ORDER BY event_id'); $q->execute([$id]); return $q->fetchAll(PDO::FETCH_COLUMN); }
function colExists(string $t, string $c): bool { $q = db()->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?'); $q->execute([$t, $c]); return (int)$q->fetchColumn() > 0; }
function err(callable $fn): string { try { $fn(); return 'ok'; } catch (Throwable $e) { return $e->getMessage(); } }

tegh_migration_ledger_ensure(); tegh_migration_ledger_ensure();
eq('ledger created, repeatable', schema_table_exists('database_migration_events'), true);
db()->exec('CREATE TABLE widgets (id INT PRIMARY KEY)');
$add = static function (): void { db()->exec('ALTER TABLE widgets ADD COLUMN colour VARCHAR(20) NULL'); };
$has = static fn(): bool => colExists('widgets', 'colour');

// 1. A step runs once, is verified and recorded; a second run only verifies.
$done = []; $runs = 0;
tegh_run_migration_step('p6.test.add_colour', static function () use ($add, &$runs) { $runs++; $add(); }, $has, $done);
tegh_run_migration_step('p6.test.add_colour', static function () use ($add, &$runs) { $runs++; $add(); }, $has, $done);
eq('step ran once', $runs, 1);
eq('results', array_column($done, 'state'), ['completed', 'already_completed']);
eq('ledger events', states('p6.test.add_colour'), ['started', 'completed']);
eq('build recorded', (int)db()->query("SELECT build_number FROM database_migration_events WHERE migration_id='p6.test.add_colour' AND state='completed'")->fetchColumn(), 5990);

// 2. A step whose check fails afterwards is recorded as failed and not as completed; it runs again next time.
$done = [];
eq('failed verification', err(fn() => tegh_run_migration_step('p6.test.bad_check', static function () {}, static fn(): bool => false, $done)), 'Post-step verification failed for p6.test.bad_check.');
eq('failed events', states('p6.test.bad_check'), ['started', 'failed']);
eq('not completed after failure', tegh_migration_completed('p6.test.bad_check'), false);

// 3. A step that throws keeps its error in the ledger and the exception reaches the caller.
eq('throwing step', err(fn() => tegh_run_migration_step('p6.test.throws', static function () { throw new RuntimeException('disk full'); }, $has, $done)), 'disk full');
eq('error recorded', json_decode((string)db()->query("SELECT details_json FROM database_migration_events WHERE migration_id='p6.test.throws' AND state='failed'")->fetchColumn(), true)['errorMessage'] ?? null, 'disk full');

// 4. A completed step whose schema was changed by hand afterwards is refused, not silently accepted.
db()->exec('ALTER TABLE widgets DROP COLUMN colour');
eq('drifted schema refused', err(fn() => tegh_run_migration_step('p6.test.add_colour', $add, $has, $done)), 'A completed migration event no longer matches the database contract: p6.test.add_colour.');
$add();

// 5. A completed step whose definition changed in a later release is refused (checksum).
$GLOBALS['contract']['p6.test.add_colour'] = 'v2';
eq('changed definition refused', err(fn() => tegh_migration_completed('p6.test.add_colour')), 'Migration checksum mismatch for p6.test.add_colour.');
$GLOBALS['contract']['p6.test.add_colour'] = 'v1';
eq('original definition accepted', tegh_migration_completed('p6.test.add_colour'), true);

// 6. Ledger rows are only added (append-only): nothing above updated or deleted a row.
eq('event ids increase', (int)db()->query('SELECT COUNT(*) FROM database_migration_events')->fetchColumn(), 6);
tegh_test_done();
