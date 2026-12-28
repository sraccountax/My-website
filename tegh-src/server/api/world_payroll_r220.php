<?php
declare(strict_types=1);

/*
 * R220: one simple payroll for every company and country (Canada and India included).
 * Earnings make up gross pay, deductions take it to net pay, and employer contributions are a cost that does not
 * change net pay. A pay run copies each employee's pay (or repeats the last run), can be edited while it is a draft,
 * and posts one journal for all employees:
 *   Dr earnings expense + employer contribution expense
 *   Cr deduction payables + employer contribution payables + net pay payable
 * Paying the run clears net pay payable from a bank account; a posted or paid run can be reversed. The user enters the
 * amounts and rates (statutory rates are the user's responsibility); Tegh does the arithmetic, the posting and the records.
 *
 * R222: employees have a pay basis (yearly salary or hourly rate), a pay frequency and a rate; regular pay per period
 * comes from them. Pay components have a category (regular pay, allowance, expense reimbursement, ...), say whether
 * they are taxable, and are either a fixed amount per pay period or a percentage of another component, of gross pay or
 * of taxable earnings. Every change to an employee or a component has an effective date and keeps the earlier version
 * (world_pay_history and the audit trail); a pay run uses the versions in effect on its period end. A pay run's period
 * must match its frequency, and two live runs of the same frequency cannot cover the same days. In a draft run every
 * amount and the hours can be overridden; percentages are recalculated from the amounts they depend on.
 */

const TEGH_WP_KINDS = ['earning', 'deduction', 'employer'];
const TEGH_WP_FREQUENCIES = ['weekly', 'biweekly', 'semimonthly', 'monthly'];
const TEGH_WP_PERIODS_PER_YEAR = ['weekly' => 52, 'biweekly' => 26, 'semimonthly' => 24, 'monthly' => 12];
const TEGH_WP_DEFAULT_HOURS = ['weekly' => 40.0, 'biweekly' => 80.0, 'semimonthly' => 86.67, 'monthly' => 173.33];
const TEGH_WP_CATEGORIES = [
    'earning' => ['regular' => 'Regular pay', 'overtime' => 'Overtime', 'allowance' => 'Allowance', 'bonus' => 'Bonus or commission', 'reimbursement' => 'Expense reimbursement', 'other' => 'Other earning'],
    'deduction' => ['tax' => 'Income tax', 'statutory' => 'Statutory deduction', 'benefit' => 'Benefit or pension', 'other' => 'Other deduction'],
    'employer' => ['statutory' => 'Statutory contribution', 'benefit' => 'Benefit or pension', 'other' => 'Other contribution'],
];

function tegh_wp_schema_ready(): void
{
    static $ready = false;
    if ($ready) return;
    $have = schema_table_exists('world_pay_components') && schema_table_exists('world_pay_employees') && schema_table_exists('world_pay_runs') && schema_table_exists('world_pay_history')
        && schema_column_exists('world_pay_components', 'calc_method') && schema_column_exists('world_pay_employees', 'pay_basis')
        && schema_column_exists('world_pay_runs', 'net_account_id') && schema_column_exists('world_pay_history', 'seq');
    if ($have) { $ready = true; return; }
    if (db()->inTransaction()) fail('Payroll is being prepared. Try again.', 409, 'world_payroll_schema_busy');
    db()->exec("CREATE TABLE IF NOT EXISTS world_pay_components (
        id VARCHAR(64) NOT NULL PRIMARY KEY, company_id VARCHAR(64) NOT NULL, kind ENUM('earning','deduction','employer') NOT NULL,
        name VARCHAR(120) NOT NULL, expense_account_id VARCHAR(64) NULL, payable_account_id VARCHAR(64) NULL,
        active TINYINT(1) NOT NULL DEFAULT 1, sort_order INT NOT NULL DEFAULT 0, created_by VARCHAR(64) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY world_pay_components_name_uq (company_id, kind, name), KEY world_pay_components_company_idx (company_id, active),
        CONSTRAINT fk_world_pay_components_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS world_pay_employees (
        id VARCHAR(64) NOT NULL PRIMARY KEY, company_id VARCHAR(64) NOT NULL, employee_number VARCHAR(40) NOT NULL, name VARCHAR(160) NOT NULL,
        active TINYINT(1) NOT NULL DEFAULT 1, structure_json LONGTEXT NOT NULL, created_by VARCHAR(64) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY world_pay_employees_number_uq (company_id, employee_number), KEY world_pay_employees_company_idx (company_id, active),
        CONSTRAINT fk_world_pay_employees_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    db()->exec("CREATE TABLE IF NOT EXISTS world_pay_runs (
        id VARCHAR(64) NOT NULL PRIMARY KEY, company_id VARCHAR(64) NOT NULL, run_number VARCHAR(20) NOT NULL,
        period_start DATE NOT NULL, period_end DATE NOT NULL, pay_date DATE NOT NULL, frequency VARCHAR(20) NOT NULL,
        status ENUM('draft','posted','paid','reversed') NOT NULL DEFAULT 'draft', lines_json LONGTEXT NOT NULL,
        gross_cents BIGINT NOT NULL DEFAULT 0, deductions_cents BIGINT NOT NULL DEFAULT 0, employer_cents BIGINT NOT NULL DEFAULT 0, net_cents BIGINT NOT NULL DEFAULT 0,
        journal_entry_id VARCHAR(64) NULL, payment_journal_entry_id VARCHAR(64) NULL, payment_date DATE NULL,
        reversal_json LONGTEXT NULL, created_by VARCHAR(64) NOT NULL, posted_by VARCHAR(64) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY world_pay_runs_number_uq (company_id, run_number), KEY world_pay_runs_company_idx (company_id, period_end),
        CONSTRAINT fk_world_pay_runs_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
        CONSTRAINT world_pay_runs_values_ck CHECK (gross_cents >= 0 AND deductions_cents >= 0 AND employer_cents >= 0 AND net_cents >= 0)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    // R222: every version of an employee's pay and of a pay component, by effective date. Rows are never updated or deleted.
    db()->exec("CREATE TABLE IF NOT EXISTS world_pay_history (
        id VARCHAR(64) NOT NULL PRIMARY KEY, company_id VARCHAR(64) NOT NULL, entity ENUM('employee','component') NOT NULL, entity_id VARCHAR(64) NOT NULL,
        effective_from DATE NOT NULL, data_json LONGTEXT NOT NULL, reason VARCHAR(300) NULL, changed_by VARCHAR(64) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY world_pay_history_entity_idx (company_id, entity, entity_id, effective_from),
        CONSTRAINT fk_world_pay_history_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    schema_add_column('world_pay_components', 'category', "VARCHAR(20) NOT NULL DEFAULT 'other' AFTER name");
    schema_add_column('world_pay_components', 'taxable', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER category');
    schema_add_column('world_pay_components', 'calc_method', "VARCHAR(10) NOT NULL DEFAULT 'fixed' AFTER taxable");
    schema_add_column('world_pay_components', 'default_amount_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER calc_method');
    schema_add_column('world_pay_components', 'default_percent', 'DECIMAL(9,4) NOT NULL DEFAULT 0 AFTER default_amount_cents');
    schema_add_column('world_pay_components', 'base_id', 'VARCHAR(64) NULL AFTER default_percent');
    schema_add_column('world_pay_components', 'effective_from', 'DATE NULL AFTER base_id');
    schema_add_column('world_pay_employees', 'pay_basis', "VARCHAR(10) NOT NULL DEFAULT 'salary' AFTER name");
    schema_add_column('world_pay_employees', 'pay_frequency', "VARCHAR(20) NOT NULL DEFAULT 'monthly' AFTER pay_basis");
    schema_add_column('world_pay_employees', 'rate_cents', 'BIGINT NOT NULL DEFAULT 0 AFTER pay_frequency');
    schema_add_column('world_pay_employees', 'hours_per_period', 'DECIMAL(8,2) NULL AFTER rate_cents');
    schema_add_column('world_pay_employees', 'effective_from', 'DATE NULL AFTER hours_per_period');
    // R223: the net pay account a run was posted to (its payment clears that account), and a version sequence so two changes on the same day keep their order.
    schema_add_column('world_pay_runs', 'net_account_id', 'VARCHAR(64) NULL AFTER payment_date');
    schema_add_column('world_pay_history', 'seq', 'BIGINT NOT NULL DEFAULT 0 AFTER effective_from');
    $ready = true;
}

/** One payroll for every company and country (R220). Earlier Canadian and India pay runs stay readable and reversible. */
function tegh_wp_available(array $company): bool
{
    return true;
}

/** Default accounts by role: by code first, then by name, so Canadian, India and worldwide charts all resolve. */
function tegh_wp_default_account(string $companyId, string $role): ?string
{
    $spec = ['earningExpense' => [['7000', '6000'], 'expense', 'salar|wage'], 'employerExpense' => [['7010'], 'expense', 'employer.*(contribution|payroll)|salar|wage'],
        'netPay' => [['2300'], 'liability', 'net pay|salar(y|ies) payable|wages payable'], 'deductionPayable' => [['2310'], 'liability', 'withholding|deduction|income tax payable'],
        'employerPayable' => [['2320'], 'liability', 'employer contribution|pension|social']][$role] ?? null;
    if (!$spec) return null;
    // R223: an account found by its code must also be named for the role (in an India chart 6000 is Salaries and Wages; a Canadian company with inventory can have 6000 Cost of Sales).
    // Liability codes are payroll payables in every chart; only expense codes can belong to something else.
    foreach ($spec[0] as $code) { $s = db()->prepare('SELECT id FROM accounts WHERE company_id=? AND code=? AND account_type=? AND active=1' . ($spec[1] === 'expense' ? ' AND LOWER(name) REGEXP ?' : '') . ' LIMIT 1'); $s->execute($spec[1] === 'expense' ? [$companyId, $code, $spec[1], $spec[2]] : [$companyId, $code, $spec[1]]); $id = $s->fetchColumn(); if ($id !== false) return (string)$id; }
    $s = db()->prepare('SELECT id FROM accounts WHERE company_id=? AND account_type=? AND active=1 AND LOWER(name) REGEXP ? ORDER BY code LIMIT 1'); $s->execute([$companyId, $spec[1], $spec[2]]); $id = $s->fetchColumn();
    return $id === false ? null : (string)$id;
}

/** Earlier pay runs from the former Canadian and India payroll screens (kept as history). */
function tegh_wp_legacy(string $companyId): array
{
    $out = ['canada' => 0, 'india' => 0];
    if (schema_table_exists('payroll_runs')) { $s = db()->prepare('SELECT COUNT(*) FROM payroll_runs WHERE company_id=?'); $s->execute([$companyId]); $out['canada'] = (int)$s->fetchColumn(); }
    if (schema_table_exists('india_pay_runs')) { $s = db()->prepare('SELECT COUNT(*) FROM india_pay_runs WHERE company_id=?'); $s->execute([$companyId]); $out['india'] = (int)$s->fetchColumn(); }
    return $out;
}

function tegh_wp_account(string $companyId, ?string $id, string $label, array $types): ?string
{
    $id = trim((string)$id);
    if ($id === '') return null;
    $s = db()->prepare('SELECT id, account_type FROM accounts WHERE company_id=? AND id=? AND active=1');
    $s->execute([$companyId, $id]);
    $row = $s->fetch(PDO::FETCH_ASSOC);
    if (!$row) fail($label . ' is not an active account of this company.', 422, 'world_payroll_account_invalid');
    if (!in_array((string)$row['account_type'], $types, true)) fail($label . ' must be ' . implode(' or ', $types) . ' account.', 422, 'world_payroll_account_type');
    return (string)$row['id'];
}

function tegh_wp_account_by_code(string $companyId, string $code): ?string
{
    $s = db()->prepare('SELECT id FROM accounts WHERE company_id=? AND code=? AND active=1 LIMIT 1');
    $s->execute([$companyId, $code]);
    $id = $s->fetchColumn();
    return $id === false ? null : (string)$id;
}

/** R222: all versions of every employee or component of a company, oldest first, keyed by entity id. */
function tegh_wp_versions(string $companyId, string $entity): array
{
    $s = db()->prepare('SELECT entity_id, effective_from, data_json, reason, changed_by, created_at FROM world_pay_history WHERE company_id=? AND entity=? ORDER BY effective_from, seq, created_at, id');
    $s->execute([$companyId, $entity]);
    $out = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $r) $out[(string)$r['entity_id']][] = ['effectiveFrom' => (string)$r['effective_from'], 'data' => json_decode((string)$r['data_json'], true) ?: [], 'reason' => $r['reason'], 'changedBy' => (string)$r['changed_by'], 'changedAt' => (string)$r['created_at']];
    return $out;
}

/** The version in effect on $asOf (the latest one starting on or before it); null when the first version starts later. */
function tegh_wp_version_at(array $versions, string $asOf): ?array
{
    $hit = null;
    foreach ($versions as $v) if ($v['effectiveFrom'] <= $asOf) $hit = $v;
    return $hit;
}

function tegh_wp_history_add(array $user, string $companyId, string $entity, string $id, string $effectiveFrom, array $data, ?string $reason): void
{
    // R223: versions are numbered in the order they are saved, so two changes on the same day keep that order.
    $q = db()->prepare('SELECT COALESCE(MAX(seq),0) FROM world_pay_history WHERE company_id=? AND entity=? AND entity_id=? FOR UPDATE'); $q->execute([$companyId, $entity, $id]);
    db()->prepare('INSERT INTO world_pay_history (id, company_id, entity, entity_id, effective_from, seq, data_json, reason, changed_by) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([new_id('wphist'), $companyId, $entity, $id, $effectiveFrom, (int)$q->fetchColumn() + 1, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $reason, $user['id']]);
}

function tegh_wp_component_row(array $r): array
{
    $kind = (string)$r['kind'];
    $category = (string)($r['category'] ?? 'other');
    if (!isset(TEGH_WP_CATEGORIES[$kind][$category])) $category = 'other';
    $method = (string)($r['calc_method'] ?? 'fixed');
    if ($category === 'regular') $method = 'rate';
    elseif (!in_array($method, ['fixed', 'percent'], true)) $method = 'fixed';
    return ['id' => (string)$r['id'], 'kind' => $kind, 'name' => (string)$r['name'], 'category' => $category, 'categoryLabel' => TEGH_WP_CATEGORIES[$kind][$category],
        'taxable' => $kind === 'earning' ? (bool)($r['taxable'] ?? 1) : false, 'method' => $method, 'amountCents' => (int)($r['default_amount_cents'] ?? 0),
        'percent' => round((float)($r['default_percent'] ?? 0), 4), 'base' => $r['base_id'] ?? null,
        'expenseAccountId' => $r['expense_account_id'], 'payableAccountId' => $r['payable_account_id'], 'active' => (bool)$r['active'],
        'effectiveFrom' => $r['effective_from'] ?? null, 'sortOrder' => (int)($r['sort_order'] ?? 0)];
}

/**
 * Components keyed by id. With $asOf, each component is the version in effect on that date (a component whose first
 * version starts later is left out); without it, the latest version.
 */
function tegh_wp_components(string $companyId, bool $activeOnly = false, ?string $asOf = null): array
{
    $s = db()->prepare('SELECT * FROM world_pay_components WHERE company_id=?' . " ORDER BY FIELD(kind,'earning','deduction','employer'), FIELD(category,'regular') DESC, sort_order, name");
    $s->execute([$companyId]);
    $versions = $asOf !== null ? tegh_wp_versions($companyId, 'component') : [];
    $out = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $c = tegh_wp_component_row($r);
        if ($asOf !== null && isset($versions[$c['id']])) {
            $v = tegh_wp_version_at($versions[$c['id']], $asOf);
            if ($v === null) continue;
            $c = array_merge($c, array_intersect_key($v['data'], array_flip(['name', 'category', 'categoryLabel', 'taxable', 'method', 'amountCents', 'percent', 'base', 'expenseAccountId', 'payableAccountId', 'active'])), ['effectiveFrom' => $v['effectiveFrom']]);
        }
        if ($activeOnly && !$c['active']) continue;
        $out[$c['id']] = $c;
    }
    return $out;
}

function tegh_wp_regular_component(array $components, bool $activeOnly = false): ?array
{
    foreach ($components as $c) if ($c['kind'] === 'earning' && $c['category'] === 'regular' && (!$activeOnly || $c['active'])) return $c;
    return null;
}

function tegh_wp_employee_row(array $r): array
{
    $frequency = in_array((string)($r['pay_frequency'] ?? ''), TEGH_WP_FREQUENCIES, true) ? (string)$r['pay_frequency'] : 'monthly';
    $basis = (string)($r['pay_basis'] ?? 'salary') === 'hourly' ? 'hourly' : 'salary';
    return ['id' => (string)$r['id'], 'employeeNumber' => (string)$r['employee_number'], 'name' => (string)$r['name'], 'active' => (bool)$r['active'],
        'payBasis' => $basis, 'payFrequency' => $frequency, 'rateCents' => (int)($r['rate_cents'] ?? 0),
        'hoursPerPeriod' => $basis === 'hourly' ? (float)($r['hours_per_period'] ?? TEGH_WP_DEFAULT_HOURS[$frequency]) : null,
        'effectiveFrom' => $r['effective_from'] ?? null, 'structure' => json_decode((string)$r['structure_json'], true) ?: []];
}

/** Employees keyed by id; with $asOf, the version of each in effect on that date (left out when hired later). */
function tegh_wp_employees(string $companyId, ?string $asOf = null): array
{
    $s = db()->prepare('SELECT * FROM world_pay_employees WHERE company_id=? ORDER BY active DESC, employee_number');
    $s->execute([$companyId]);
    $versions = $asOf !== null ? tegh_wp_versions($companyId, 'employee') : [];
    $out = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $e = tegh_wp_employee_row($r);
        if ($asOf !== null && isset($versions[$e['id']])) {
            $v = tegh_wp_version_at($versions[$e['id']], $asOf);
            if ($v === null) continue;
            $e = array_merge($e, array_intersect_key($v['data'], array_flip(['name', 'active', 'payBasis', 'payFrequency', 'rateCents', 'hoursPerPeriod', 'structure'])), ['effectiveFrom' => $v['effectiveFrom']]);
        }
        $out[$e['id']] = $e;
    }
    return $out;
}

/** Regular pay for one period: a yearly salary divided by the periods in a year, or the hourly rate times the hours. */
function tegh_wp_regular_cents(array $e, string $frequency, ?float $hours = null): int
{
    if ($e['rateCents'] <= 0) return 0;
    if ($e['payBasis'] === 'hourly') return (int)round($e['rateCents'] * ($hours ?? $e['hoursPerPeriod'] ?? TEGH_WP_DEFAULT_HOURS[$frequency]));
    return (int)round($e['rateCents'] / TEGH_WP_PERIODS_PER_YEAR[$frequency]);
}

/** Checks a percentage's base: another component (not itself; an earning only on earnings), gross pay or taxable earnings, with no circular reference. */
function tegh_wp_check_base(string $id, string $kind, ?string $base, array $components): void
{
    if ($base === null || $base === '') fail('Choose what the percentage is of.', 422, 'world_payroll_base_required');
    if (in_array($base, ['gross', 'taxable'], true)) {
        if ($kind === 'earning') fail('An earning cannot be a percentage of gross pay or taxable earnings, because it is part of them. Choose a component, for example Regular pay.', 422, 'world_payroll_base_invalid');
        return;
    }
    if (!isset($components[$base])) fail('Choose a pay component that already exists as the base of the percentage.', 422, 'world_payroll_base_invalid');
    if ($base === $id) fail('A component cannot be a percentage of itself.', 422, 'world_payroll_base_circular');
    if ($kind === 'earning' && $components[$base]['kind'] !== 'earning') fail('An earning can only be a percentage of another earning.', 422, 'world_payroll_base_invalid');
    $seen = [$id => true]; $at = $base;
    while (isset($components[$at]) && $components[$at]['method'] === 'percent' && !in_array((string)$components[$at]['base'], ['gross', 'taxable'], true)) {
        if (isset($seen[$at])) fail('These percentages refer to each other in a circle. Base the percentage on a fixed amount or on regular pay.', 422, 'world_payroll_base_circular');
        $seen[$at] = true; $at = (string)$components[$at]['base'];
        if ($at === $id) fail('These percentages refer to each other in a circle. Base the percentage on a fixed amount or on regular pay.', 422, 'world_payroll_base_circular');
    }
}

function tegh_wp_percent_value(mixed $v, string $who): float
{
    if (!is_numeric($v)) fail($who . ': enter the percentage as a number, for example 10 or 4.5.', 422, 'world_payroll_percent_invalid');
    $p = round((float)$v, 4);
    if ($p < 0 || $p > 100) fail($who . ': a percentage must be between 0 and 100.', 422, 'world_payroll_percent_invalid');
    return $p;
}

function tegh_wp_cents_value(mixed $amount, string $who): int
{
    if (!is_int($amount) && !(is_string($amount) && preg_match('/^\d+$/', $amount))) fail($who . ': amounts must be whole cents of zero or more.', 422, 'world_payroll_amount_invalid');
    $amount = (int)$amount;
    if ($amount < 0 || $amount > 100_000_000_000) fail($who . ': amounts must be zero or more and within the supported range.', 422, 'world_payroll_amount_invalid');
    return $amount;
}

/**
 * Validates an employee's pay structure [{componentId, method?, amountCents?, percent?}] against the components.
 * Regular pay comes from the pay rate, so it is not part of the structure. Zero fixed lines are dropped.
 */
function tegh_wp_clean_lines(mixed $lines, array $components, string $who): array
{
    if (!is_array($lines)) fail('Pay lines must be a list.', 422, 'world_payroll_lines_invalid');
    if (count($lines) > 60) fail('An employee can have at most 60 pay lines.', 422, 'world_payroll_lines_too_many');
    $out = []; $seen = [];
    foreach ($lines as $l) {
        $cid = (string)($l['componentId'] ?? '');
        if (!isset($components[$cid])) fail($who . ': choose a pay component from the list.', 422, 'world_payroll_component_invalid');
        if (isset($seen[$cid])) fail($who . ': each component can appear once.', 422, 'world_payroll_component_duplicate');
        $seen[$cid] = true;
        $c = $components[$cid];
        if ($c['method'] === 'rate') continue;
        $method = (string)($l['method'] ?? ($c['method'] === 'percent' && !array_key_exists('amountCents', $l) ? 'percent' : 'fixed'));
        if ($method === 'percent') {
            if ($c['method'] !== 'percent') fail($who . ': ' . $c['name'] . ' is a fixed amount. Change the component to a percentage first.', 422, 'world_payroll_method_invalid');
            $p = tegh_wp_percent_value($l['percent'] ?? $c['percent'], $who . ' · ' . $c['name']);
            $out[] = ['componentId' => $cid, 'method' => 'percent', 'percent' => $p];
        } else {
            $amount = tegh_wp_cents_value($l['amountCents'] ?? 0, $who);
            if ($amount > 0) $out[] = ['componentId' => $cid, 'method' => 'fixed', 'amountCents' => $amount];
        }
    }
    return $out;
}

/**
 * R222: works out one employee's lines for a pay period. Regular pay comes from the rate (and the hours for hourly
 * pay), fixed lines keep their amounts, and percentages are taken of their base: another line, gross pay (all earnings)
 * or taxable earnings. A line the user overrode keeps the amount they entered, and percentages based on it follow it.
 */
function tegh_wp_compute(array $emp, array $components, string $frequency, ?float $hours, array $lines): array
{
    $byId = [];
    foreach ($lines as $l) {
        $cid = (string)($l['componentId'] ?? '');
        if (!isset($components[$cid])) continue;
        $c = $components[$cid];
        $byId[$cid] = ['componentId' => $cid, 'method' => $l['method'] ?? ($c['method'] === 'rate' ? 'rate' : 'fixed'), 'amountCents' => (int)($l['amountCents'] ?? 0),
            'percent' => isset($l['percent']) ? (float)$l['percent'] : ($c['method'] === 'percent' ? $c['percent'] : null), 'base' => $c['method'] === 'percent' ? $c['base'] : null, 'overridden' => !empty($l['overridden'])];
        // R223: a percentage line whose component is now a fixed amount takes the component's usual amount (it no longer has a base).
        if ($byId[$cid]['method'] === 'percent' && $c['method'] !== 'percent') { $byId[$cid]['method'] = 'fixed'; if (!$byId[$cid]['overridden']) $byId[$cid]['amountCents'] = (int)$c['amountCents']; }
        if ($c['method'] === 'rate' && !$c['active']) unset($byId[$cid]);
    }
    $regular = tegh_wp_regular_component($components, true);
    if ($regular && $emp['rateCents'] > 0 && !isset($byId[$regular['id']])) $byId[$regular['id']] = ['componentId' => $regular['id'], 'method' => 'rate', 'amountCents' => 0, 'percent' => null, 'base' => null, 'overridden' => false];
    if ($regular && isset($byId[$regular['id']]) && !$byId[$regular['id']]['overridden']) { $byId[$regular['id']]['method'] = 'rate'; $byId[$regular['id']]['amountCents'] = tegh_wp_regular_cents($emp, $frequency, $hours); }
    $pending = array_keys(array_filter($byId, fn($l) => $l['method'] === 'percent' && !$l['overridden']));
    $done = array_fill_keys(array_diff(array_keys($byId), $pending), true);
    $sum = function (bool $taxableOnly) use (&$byId, $components): int { $t = 0; foreach ($byId as $cid => $l) if ($components[$cid]['kind'] === 'earning' && (!$taxableOnly || $components[$cid]['taxable'])) $t += $l['amountCents']; return $t; };
    // Earnings first (they can only depend on earnings), then deductions and employer contributions on gross or taxable pay.
    for ($pass = 0; $pending && $pass < 70; $pass++) {
        foreach ($pending as $i => $cid) {
            $base = (string)$byId[$cid]['base'];
            $earningsLeft = array_filter($pending, fn($p) => $components[$p]['kind'] === 'earning');
            if (in_array($base, ['gross', 'taxable'], true)) { if ($earningsLeft) continue; $b = $sum($base === 'taxable'); }
            elseif (isset($done[$base])) $b = $byId[$base]['amountCents'];
            elseif (!isset($byId[$base])) $b = 0;
            else continue;
            $byId[$cid]['amountCents'] = (int)round($b * (float)$byId[$cid]['percent'] / 100);
            $done[$cid] = true; unset($pending[$i]);
        }
    }
    foreach ($pending as $cid) $byId[$cid]['amountCents'] = 0;
    $order = array_flip(array_keys($components));
    uasort($byId, fn($a, $b) => ($order[$a['componentId']] ?? 0) <=> ($order[$b['componentId']] ?? 0));
    return array_values(array_filter($byId, fn($l) => $l['amountCents'] > 0 || $l['overridden'] || $l['method'] !== 'fixed'));
}

/** Totals of one employee's lines: gross (earnings), deductions, employer contributions, net, and taxable earnings. */
function tegh_wp_totals(array $lines, array $components): array
{
    $t = ['gross' => 0, 'deductions' => 0, 'employer' => 0, 'taxable' => 0];
    foreach ($lines as $l) {
        // R223: a line stored in a pay run keeps its component's type and taxable flag as they were for that run.
        $c = $components[$l['componentId']] ?? null;
        $kind = $l['kind'] ?? ($c['kind'] ?? null);
        $taxable = array_key_exists('taxable', $l) ? (bool)$l['taxable'] : (bool)($c['taxable'] ?? false);
        if ($kind === 'earning') { $t['gross'] += (int)$l['amountCents']; if ($taxable) $t['taxable'] += (int)$l['amountCents']; }
        elseif ($kind === 'deduction') $t['deductions'] += (int)$l['amountCents'];
        elseif ($kind === 'employer') $t['employer'] += (int)$l['amountCents'];
    }
    $t['net'] = $t['gross'] - $t['deductions'];
    return $t;
}

/** R222: a pay period must match its frequency. */
function tegh_wp_check_period(string $start, string $end, string $frequency): void
{
    $s = new DateTimeImmutable($start); $e = new DateTimeImmutable($end);
    $days = (int)$s->diff($e)->days + 1;
    $fmt = fn(DateTimeImmutable $d) => $d->format('j M Y');
    $label = $fmt($s) . ' to ' . $fmt($e) . ' is ' . $days . ' day' . ($days === 1 ? '' : 's');
    if ($frequency === 'weekly' && $days !== 7) fail('A weekly pay period is 7 days, for example ' . $fmt($s) . ' to ' . $fmt($s->modify('+6 days')) . '. ' . $label . '.', 422, 'world_payroll_period_frequency');
    if ($frequency === 'biweekly' && $days !== 14) fail('A pay period every two weeks is 14 days, for example ' . $fmt($s) . ' to ' . $fmt($s->modify('+13 days')) . '. ' . $label . '.', 422, 'world_payroll_period_frequency');
    if ($frequency === 'semimonthly') {
        $first = $s->format('j') === '1' && $e->format('Y-m-d') === $s->format('Y-m-15');
        $second = $s->format('j') === '16' && $e->format('Y-m-d') === $s->format('Y-m-t');
        if (!$first && !$second) fail('A twice-a-month pay period runs from the 1st to the 15th, or from the 16th to the last day of the month. ' . $label . '.', 422, 'world_payroll_period_frequency');
    }
    if ($frequency === 'monthly') {
        // One full month: the 1st to the last day, or any day to the day before the same day next month.
        $d = (int)$s->format('j');
        if ($d === 1) $expectedEnd = $s->format('Y-m-t');
        else { $next = $s->modify('first day of next month'); $expectedEnd = $next->setDate((int)$next->format('Y'), (int)$next->format('n'), min($d, (int)$next->format('t')))->modify('-1 day')->format('Y-m-d'); }
        if ($e->format('Y-m-d') !== $expectedEnd) fail('A monthly pay period is one full month, for example ' . $fmt($s) . ' to ' . $fmt(new DateTimeImmutable($expectedEnd)) . '. ' . $label . ': choose a shorter frequency, such as twice a month, or change the dates.', 422, 'world_payroll_period_frequency');
    }
}

function tegh_wp_run(string $companyId, string $runId, bool $lock = false): array
{
    $s = db()->prepare('SELECT * FROM world_pay_runs WHERE company_id=? AND id=?' . ($lock ? ' FOR UPDATE' : ''));
    $s->execute([$companyId, $runId]);
    $r = $s->fetch(PDO::FETCH_ASSOC);
    if (!$r) fail('Pay run not found.', 404, 'world_payroll_run_not_found');
    return $r;
}

function tegh_wp_run_out(array $r, array $components): array
{
    $lines = json_decode((string)$r['lines_json'], true) ?: [];
    foreach ($lines as &$e) $e['totals'] = tegh_wp_totals($e['lines'] ?? [], $components);
    unset($e);
    return ['id' => (string)$r['id'], 'number' => (string)$r['run_number'], 'periodStart' => (string)$r['period_start'], 'periodEnd' => (string)$r['period_end'], 'payDate' => (string)$r['pay_date'], 'frequency' => (string)$r['frequency'], 'status' => (string)$r['status'],
        'grossCents' => (int)$r['gross_cents'], 'deductionsCents' => (int)$r['deductions_cents'], 'employerCents' => (int)$r['employer_cents'], 'netCents' => (int)$r['net_cents'],
        'journalEntryId' => $r['journal_entry_id'], 'paymentJournalEntryId' => $r['payment_journal_entry_id'], 'paymentDate' => $r['payment_date'], 'reversal' => $r['reversal_json'] ? json_decode((string)$r['reversal_json'], true) : null, 'employees' => $lines];
}

/** Recomputes the stored run totals and refuses a negative net pay for any employee. */
function tegh_wp_store_lines(string $companyId, string $runId, array $employees, array $components): array
{
    $sum = ['gross' => 0, 'deductions' => 0, 'employer' => 0, 'net' => 0];
    // R223: each line keeps its component as it was for this run (name, type, category, taxable, accounts), so a later
    // change to the component does not change a posted run, its payslips or the register.
    foreach ($employees as &$emp) foreach ($emp['lines'] as &$line) {
        $c = $components[$line['componentId']] ?? null;
        if (!$c) fail(($emp['name'] ?? 'An employee') . ': a pay component in this run is not in effect on the period end.', 422, 'world_payroll_component_invalid');
        $line = array_merge($line, ['name' => $c['name'], 'kind' => $c['kind'], 'category' => $c['category'], 'categoryLabel' => $c['categoryLabel'], 'taxable' => $c['taxable'], 'expenseAccountId' => $c['expenseAccountId'], 'payableAccountId' => $c['payableAccountId']]);
    }
    unset($emp, $line);
    foreach ($employees as $e) {
        $t = tegh_wp_totals($e['lines'], $components);
        if ($t['net'] < 0) fail($e['name'] . ': deductions (' . number_format($t['deductions'] / 100, 2) . ') are more than gross pay (' . number_format($t['gross'] / 100, 2) . ').', 422, 'world_payroll_net_negative');
        foreach ($sum as $k => $_) $sum[$k] += $t[$k];
    }
    db()->prepare('UPDATE world_pay_runs SET lines_json=?, gross_cents=?, deductions_cents=?, employer_cents=?, net_cents=? WHERE company_id=? AND id=?')
        ->execute([json_encode(array_values($employees), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $sum['gross'], $sum['deductions'], $sum['employer'], $sum['net'], $companyId, $runId]);
    return $sum;
}

/** One employee's row in a pay run: who, how they are paid for this run, and the lines. */
function tegh_wp_run_row(array $emp, array $components, string $frequency, ?float $hours, array $lines): array
{
    $hours = $emp['payBasis'] === 'hourly' ? ($hours ?? $emp['hoursPerPeriod'] ?? TEGH_WP_DEFAULT_HOURS[$frequency]) : null;
    return ['employeeId' => $emp['id'], 'employeeNumber' => $emp['employeeNumber'], 'name' => $emp['name'], 'payBasis' => $emp['payBasis'], 'rateCents' => $emp['rateCents'], 'hours' => $hours,
        'lines' => tegh_wp_compute($emp, $components, $frequency, $hours, $lines)];
}

function tegh_wp_workspace(array $company): array
{
    $companyId = (string)$company['id'];
    $today = canadian_today();
    $components = tegh_wp_components($companyId);
    $runs = db()->prepare('SELECT * FROM world_pay_runs WHERE company_id=? ORDER BY period_end DESC, created_at DESC LIMIT 60');
    $runs->execute([$companyId]);
    $defaults = [];
    foreach (['earningExpense', 'employerExpense', 'netPay', 'deductionPayable', 'employerPayable'] as $k) $defaults[$k] = tegh_wp_default_account($companyId, $k);
    $empVersions = tegh_wp_versions($companyId, 'employee'); $compVersions = tegh_wp_versions($companyId, 'component');
    $current = tegh_wp_employees($companyId, $today);
    $todayComponents = tegh_wp_components($companyId, true, $today);
    $employees = [];
    foreach (tegh_wp_employees($companyId) as $id => $latest) {
        $e = $current[$id] ?? $latest;
        $e['history'] = array_reverse($empVersions[$id] ?? []);
        $e['upcoming'] = ($latest['effectiveFrom'] ?? '') > $today ? ['effectiveFrom' => $latest['effectiveFrom']] : null;
        $e['regularCents'] = tegh_wp_regular_cents($e, $e['payFrequency']);
        $e['periodLines'] = tegh_wp_compute($e, $todayComponents, $e['payFrequency'], null, array_values(array_filter($e['structure'], fn($l) => isset($todayComponents[$l['componentId']]))));
        $e['periodTotals'] = tegh_wp_totals($e['periodLines'], $components);
        $employees[] = $e;
    }
    $compsOut = [];
    foreach ($components as $id => $c) { $c['history'] = array_reverse($compVersions[$id] ?? []); $compsOut[] = $c; }
    return ['available' => true, 'currency' => (string)$company['currency'], 'today' => $today, 'booksStart' => (string)($company['books_start_date'] ?? ''), 'components' => $compsOut, 'employees' => $employees,
        'runs' => array_map(fn($r) => tegh_wp_run_out($r, $components), $runs->fetchAll(PDO::FETCH_ASSOC)), 'defaults' => $defaults, 'earlierPayroll' => tegh_wp_legacy($companyId), 'bankAccounts' => tegh_wp_bank_accounts($company), 'runCount' => (function () use ($companyId) { $c = db()->prepare('SELECT COUNT(*) FROM world_pay_runs WHERE company_id=?'); $c->execute([$companyId]); return (int)$c->fetchColumn(); })(),
        'earlierEmployees' => tegh_wp_earlier_employees($companyId, true),
        'frequencies' => TEGH_WP_FREQUENCIES, 'categories' => TEGH_WP_CATEGORIES, 'periodsPerYear' => TEGH_WP_PERIODS_PER_YEAR, 'defaultHours' => TEGH_WP_DEFAULT_HOURS];
}

/** R223: bank accounts that can pay net pay: active, in the company's home currency, with an active asset ledger account. */
function tegh_wp_bank_accounts(array $company): array
{
    $b = db()->prepare("SELECT b.id, b.name, b.currency, b.ledger_account_id FROM bank_accounts b JOIN accounts a ON a.id=b.ledger_account_id AND a.company_id=b.company_id AND a.active=1 AND a.account_type='asset' WHERE b.company_id=? AND b.active=1 ORDER BY b.name");
    $b->execute([(string)$company['id']]);
    $home = strtoupper((string)$company['currency']);
    return array_map(fn($r) => ['id' => (string)$r['id'], 'name' => (string)$r['name'], 'currency' => strtoupper((string)($r['currency'] ?: $home)), 'eligible' => strtoupper((string)($r['currency'] ?: $home)) === $home], $b->fetchAll(PDO::FETCH_ASSOC));
}

/** R223: active employees of the earlier Canadian payroll who are not yet in Payroll Set-up (by employee number). */
function tegh_wp_earlier_employees(string $companyId, bool $countOnly = false): array|int
{
    if (!schema_table_exists('payroll_employees')) return $countOnly ? 0 : [];
    $s = db()->prepare('SELECT p.* FROM payroll_employees p WHERE p.company_id=? AND p.active=1 AND NOT EXISTS (SELECT 1 FROM world_pay_employees w WHERE w.company_id=p.company_id AND w.employee_number=p.employee_number) ORDER BY p.employee_number');
    $s->execute([$companyId]);
    $rows = $s->fetchAll(PDO::FETCH_ASSOC);
    return $countOnly ? count($rows) : $rows;
}

/** R223: brings earlier Canadian payroll employees into Payroll Set-up (name, number, pay basis, frequency and rate; pay from their hire date). */
function tegh_wp_bring_earlier(array $user, array $company, ?array $only = null): array
{
    $companyId = (string)$company['id'];
    $added = [];
    foreach (tegh_wp_earlier_employees($companyId) as $p) {
        if ($only !== null && !in_array((string)$p['employee_number'], $only, true)) continue;
        $basis = (string)$p['pay_type'] === 'hourly' ? 'hourly' : 'salary';
        $frequency = in_array((string)$p['pay_frequency'], TEGH_WP_FREQUENCIES, true) ? (string)$p['pay_frequency'] : 'monthly';
        $rate = $basis === 'hourly' ? (int)$p['hourly_rate_cents'] : (int)$p['annual_salary_cents'];
        $hours = $basis === 'hourly' ? round(((int)$p['standard_hours_milli'] ?: (int)round(TEGH_WP_DEFAULT_HOURS[$frequency] * 1000)) / 1000, 2) : null;
        $name = trim((string)$p['first_name'] . ' ' . (string)$p['last_name']) ?: (string)$p['employee_number'];
        $effective = (string)($p['hire_date'] ?: ($company['books_start_date'] ?? canadian_today()));
        $id = new_id('wpemp');
        db()->prepare('INSERT INTO world_pay_employees (id, company_id, employee_number, name, pay_basis, pay_frequency, rate_cents, hours_per_period, effective_from, active, structure_json, created_by) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)')
            ->execute([$id, $companyId, (string)$p['employee_number'], $name, $basis, $frequency, $rate, $hours, $effective, '[]', $user['id']]);
        $snapshot = ['name' => $name, 'employeeNumber' => (string)$p['employee_number'], 'active' => true, 'payBasis' => $basis, 'payFrequency' => $frequency, 'rateCents' => $rate, 'hoursPerPeriod' => $hours, 'structure' => []];
        tegh_wp_history_add($user, $companyId, 'employee', $id, $effective, $snapshot, 'Brought over from the earlier Canadian payroll');
        audit_event($user, $companyId, 'payroll.employee.created', 'world_pay_employee', $id, ['effectiveFrom' => $effective, 'from' => 'payroll_employees', 'legacyId' => (string)$p['id'], 'after' => $snapshot]);
        $added[] = ['id' => $id, 'employeeNumber' => (string)$p['employee_number'], 'name' => $name];
    }
    if ($added && !tegh_wp_regular_component(tegh_wp_components($companyId)) && ($exp = tegh_wp_default_account($companyId, 'earningExpense'))) {
        $rid = new_id('wpcomp');
        db()->prepare("INSERT INTO world_pay_components (id, company_id, kind, name, category, taxable, calc_method, effective_from, expense_account_id, active, sort_order, created_by) VALUES (?,?,'earning','Regular pay','regular',1,'rate',?,?,1,-1,?)")->execute([$rid, $companyId, '2000-01-01', $exp, $user['id']]);
        tegh_wp_history_add($user, $companyId, 'component', $rid, '2000-01-01', ['name' => 'Regular pay', 'category' => 'regular', 'categoryLabel' => 'Regular pay', 'taxable' => true, 'method' => 'rate', 'amountCents' => 0, 'percent' => 0, 'base' => null, 'expenseAccountId' => $exp, 'payableAccountId' => null, 'active' => true], 'Created for pay worked out from each employee\'s pay rate');
    }
    return $added;
}

/**
 * R223: the payroll register for any period: every posted and paid run with its pay date in the period (no limit),
 * by employee and by run, from the lines as they were posted.
 */
function tegh_wp_register(array $company, string $from, string $to, ?string $employeeId): array
{
    $s = db()->prepare("SELECT * FROM world_pay_runs WHERE company_id=? AND status IN ('posted','paid') AND pay_date BETWEEN ? AND ? ORDER BY pay_date, run_number");
    $s->execute([(string)$company['id'], $from, $to]);
    $components = tegh_wp_components((string)$company['id']);
    $per = []; $runs = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $runTotals = ['gross' => 0, 'taxable' => 0, 'deductions' => 0, 'net' => 0, 'employer' => 0]; $count = 0;
        foreach (json_decode((string)$r['lines_json'], true) ?: [] as $e) {
            if ($employeeId && $e['employeeId'] !== $employeeId) continue;
            $t = tegh_wp_totals($e['lines'] ?? [], $components); $count++;
            $p = &$per[$e['employeeId']];
            $p ??= ['employeeId' => $e['employeeId'], 'employeeNumber' => $e['employeeNumber'] ?? '', 'name' => $e['name'] ?? '', 'runs' => 0, 'gross' => 0, 'taxable' => 0, 'deductions' => 0, 'net' => 0, 'employer' => 0];
            $p['runs']++; foreach (['gross', 'taxable', 'deductions', 'net', 'employer'] as $k) { $p[$k] += $t[$k]; $runTotals[$k] += $t[$k]; }
            unset($p);
        }
        if ($count) $runs[] = ['id' => (string)$r['id'], 'number' => (string)$r['run_number'], 'frequency' => (string)$r['frequency'], 'periodStart' => (string)$r['period_start'], 'periodEnd' => (string)$r['period_end'], 'payDate' => (string)$r['pay_date'], 'status' => (string)$r['status'], 'employees' => $count] + $runTotals;
    }
    $rows = array_values($per); usort($rows, fn($a, $b) => strcmp((string)$a['employeeNumber'], (string)$b['employeeNumber']));
    $total = ['gross' => 0, 'taxable' => 0, 'deductions' => 0, 'net' => 0, 'employer' => 0];
    foreach ($rows as $x) foreach ($total as $k => $_) $total[$k] += $x[$k];
    return ['from' => $from, 'to' => $to, 'employeeId' => $employeeId, 'currency' => (string)$company['currency'], 'employees' => $rows, 'runs' => $runs, 'totals' => $total];
}

/** The effective date of a change: required when an existing record changes, and not before its latest version. */
function tegh_wp_effective(array $input, ?array $versions, bool $existing, ?array $company = null): string
{
    $raw = $input['effectiveFrom'] ?? '';
    if ($raw === '' || $raw === null) {
        // R223: a change to an existing employee or component always needs its effective date, whoever sends it.
        if ($existing) fail('Enter the date this change takes effect.', 422, 'world_payroll_effective_required');
        // A new record with no date applies from the start of the books, so earlier pay periods can still be run.
        if (!$existing && $company && !empty($company['books_start_date'])) return (string)$company['books_start_date'];
        return canadian_today();
    }
    $date = safe_date($raw, 'Effective date');
    $last = $versions ? end($versions)['effectiveFrom'] : null;
    if ($existing && $last && $date < $last) fail('This record already has a change taking effect on ' . $last . '. A new change must take effect on or after that date.', 422, 'world_payroll_effective_order');
    return $date;
}

function handle_world_payroll(string $action): never
{
    $user = require_user(); $company = require_company($user);
    require_company_permission($company, 'payroll.view');
    tegh_wp_schema_ready();
    $companyId = (string)$company['id'];
    $method = request_method();
    if ($action === 'workspace' && $method === 'GET') json_response(['payroll' => tegh_wp_workspace($company)]);
    if ($action === 'register' && $method === 'GET') {
        $year = substr(canadian_today(), 0, 4);
        $from = safe_date((string)($_GET['from'] ?? $year . '-01-01'), 'From'); $to = safe_date((string)($_GET['to'] ?? $year . '-12-31'), 'To');
        if ($from > $to) fail('The period ends before it starts.', 422, 'world_payroll_register_dates');
        $emp = trim((string)($_GET['employeeId'] ?? '')) ?: null;
        json_response(['register' => tegh_wp_register($company, $from, $to, $emp)]);
    }
    if ($method === 'GET') fail('Payroll route not found.', 404, 'route_not_found');
    require_csrf(); require_company_role($company, 'owner', 'admin', 'bookkeeper');
    $input = request_json();

    if ($action === 'components') {
        $id = trim((string)($input['id'] ?? ''));
        $all = tegh_wp_components($companyId);
        $was = $id !== '' ? ($all[$id] ?? null) : null;
        if ($id !== '' && !$was) fail('Pay component not found.', 404, 'world_payroll_component_not_found');
        $kind = (string)($input['kind'] ?? ($was['kind'] ?? ''));
        if (!in_array($kind, TEGH_WP_KINDS, true)) fail('Choose earning, deduction or employer contribution.', 422, 'world_payroll_kind_invalid');
        if ($was && $was['kind'] !== $kind) fail('A component keeps its type. Add a new component instead.', 422, 'world_payroll_kind_locked');
        $name = clean_text($input['name'] ?? ($was['name'] ?? ''), 'Component name', 120);
        if (mb_strlen($name) < 2) fail('Give the component a name.', 422, 'world_payroll_name_required');
        $category = (string)($input['category'] ?? ($was['category'] ?? 'other'));
        if (!isset(TEGH_WP_CATEGORIES[$kind][$category])) fail('Choose a category for this ' . ['earning' => 'earning', 'deduction' => 'deduction', 'employer' => 'employer contribution'][$kind] . '.', 422, 'world_payroll_category_invalid');
        if ($category === 'regular') { $other = tegh_wp_regular_component($all); if ($other && $other['id'] !== $id) fail($other['name'] . ' is already the regular pay component. A company has one; it is worked out from each employee\'s pay rate.', 409, 'world_payroll_regular_exists'); }
        $taxable = $kind === 'earning' ? ($category === 'reimbursement' ? false : (array_key_exists('taxable', $input) ? (bool)$input['taxable'] : ($was['taxable'] ?? true))) : false;
        $calc = $category === 'regular' ? 'rate' : (string)($input['method'] ?? ($was['method'] ?? 'fixed'));
        if (!in_array($calc, ['fixed', 'percent', 'rate'], true) || ($calc === 'rate' && $category !== 'regular')) fail('Choose a fixed amount per pay period or a percentage.', 422, 'world_payroll_method_invalid');
        $amount = $calc === 'fixed' ? tegh_wp_cents_value($input['amountCents'] ?? ($was['amountCents'] ?? 0), $name) : 0;
        $percent = $calc === 'percent' ? tegh_wp_percent_value($input['percent'] ?? ($was['percent'] ?? null), $name) : 0.0;
        $base = $calc === 'percent' ? (string)($input['base'] ?? ($was['base'] ?? '')) : null;
        if ($calc === 'percent') tegh_wp_check_base($id !== '' ? $id : '__new__', $kind, $base, $all);
        $expense = $kind === 'deduction' ? null : (tegh_wp_account($companyId, $input['expenseAccountId'] ?? ($was['expenseAccountId'] ?? null), 'Expense account', ['expense']) ?? tegh_wp_default_account($companyId, $kind === 'earning' ? 'earningExpense' : 'employerExpense'));
        $payable = $kind === 'earning' ? null : (tegh_wp_account($companyId, $input['payableAccountId'] ?? ($was['payableAccountId'] ?? null), 'Payable account', ['liability']) ?? tegh_wp_default_account($companyId, $kind === 'deduction' ? 'deductionPayable' : 'employerPayable'));
        if ($kind !== 'deduction' && !$expense) fail('Choose the expense account for this component.', 422, 'world_payroll_account_required');
        if ($kind !== 'earning' && !$payable) fail('Choose the liability account this amount is owed to.', 422, 'world_payroll_account_required');
        $active = array_key_exists('active', $input) ? (bool)$input['active'] : ($was['active'] ?? true);
        if ($was) {
            $users = array_filter(tegh_wp_employees($companyId), fn($e) => $e['active']);
            // R223: regular pay is worked out from each employee's rate; it cannot be switched off while anyone is paid by a rate.
            if ($was['category'] === 'regular' && $was['active'] && !$active) {
                $paid = array_filter($users, fn($e) => $e['rateCents'] > 0);
                if ($paid) fail($was['name'] . ' cannot be made inactive: ' . count($paid) . ' active employee' . (count($paid) === 1 ? ' is' : 's are') . ' paid from a yearly salary or hourly rate (' . implode(', ', array_map(fn($e) => $e['name'], array_slice(array_values($paid), 0, 5))) . '). Change or deactivate those employees first.', 409, 'world_payroll_regular_in_use');
            }
            // R223: switching between a fixed amount and a percentage would silently change the pay of employees who have it.
            if ($was['method'] !== $calc && $was['method'] !== 'rate') {
                $using = array_filter($users, fn($e) => (bool)array_filter($e['structure'], fn($l) => ($l['componentId'] ?? '') === $id));
                if ($using) fail($was['name'] . ' is in the pay of ' . count($using) . ' employee' . (count($using) === 1 ? '' : 's') . ' (' . implode(', ', array_map(fn($e) => $e['name'], array_slice(array_values($using), 0, 5))) . '). Changing it from ' . ($was['method'] === 'percent' ? 'a percentage to a fixed amount' : 'a fixed amount to a percentage') . ' would change their pay without review. Add a new component for the new calculation and move each employee to it, or take it out of their pay first.', 409, 'world_payroll_method_in_use');
            }
        }
        $versions = $id !== '' ? (tegh_wp_versions($companyId, 'component')[$id] ?? []) : [];
        $effective = tegh_wp_effective($input, $versions, $was !== null, $company);
        $reason = isset($input['reason']) && trim((string)$input['reason']) !== '' ? clean_text($input['reason'], 'Reason', 300) : null;
        $snapshot = ['name' => $name, 'category' => $category, 'categoryLabel' => TEGH_WP_CATEGORIES[$kind][$category], 'taxable' => $taxable, 'method' => $calc, 'amountCents' => $amount, 'percent' => $percent, 'base' => $base, 'expenseAccountId' => $expense, 'payableAccountId' => $payable, 'active' => $active];
        try {
            db_transaction_retry(static function () use ($user, $companyId, &$id, $was, $kind, $name, $category, $taxable, $calc, $amount, $percent, $base, $expense, $payable, $active, $effective, $reason, $snapshot, $versions, $input): void {
                if ($was) {
                    // The record that existed before R222 has no history yet: keep it as the first version.
                    if (!$versions) tegh_wp_history_add($user, $companyId, 'component', $id, (string)($was['effectiveFrom'] ?? '2000-01-01'), array_diff_key($was, ['id' => 1, 'kind' => 1, 'history' => 1, 'effectiveFrom' => 1, 'sortOrder' => 1]), 'Version before effective-dated changes');
                    db()->prepare('UPDATE world_pay_components SET name=?, category=?, taxable=?, calc_method=?, default_amount_cents=?, default_percent=?, base_id=?, expense_account_id=?, payable_account_id=?, active=?, effective_from=? WHERE company_id=? AND id=?')
                        ->execute([$name, $category, $taxable ? 1 : 0, $calc, $amount, $percent, $base, $expense, $payable, $active ? 1 : 0, $effective, $companyId, $id]);
                } else {
                    $id = new_id('wpcomp');
                    db()->prepare('INSERT INTO world_pay_components (id, company_id, kind, name, category, taxable, calc_method, default_amount_cents, default_percent, base_id, effective_from, expense_account_id, payable_account_id, active, sort_order, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
                        ->execute([$id, $companyId, $kind, $name, $category, $taxable ? 1 : 0, $calc, $amount, $percent, $base, $effective, $expense, $payable, $active ? 1 : 0, (int)($input['sortOrder'] ?? 0), $user['id']]);
                }
                tegh_wp_history_add($user, $companyId, 'component', $id, $effective, $snapshot, $reason);
                audit_event($user, $companyId, $was ? 'payroll.component.changed' : 'payroll.component.created', 'world_pay_component', $id, ['effectiveFrom' => $effective, 'reason' => $reason, 'before' => $was ? array_diff_key($was, ['history' => 1]) : null, 'after' => $snapshot]);
            });
        } catch (PDOException $e) { if ((string)$e->getCode() === '23000') fail('There is already ' . ['earning' => 'an earning', 'deduction' => 'a deduction', 'employer' => 'an employer contribution'][$kind] . ' called ' . $name . '.', 409, 'world_payroll_component_exists'); throw $e; }
        json_response(['component' => ['id' => $id], 'payroll' => tegh_wp_workspace($company)], 201);
    }

    if ($action === 'employees') {
        $id = trim((string)($input['id'] ?? ''));
        $all = tegh_wp_employees($companyId);
        $was = $id !== '' ? ($all[$id] ?? null) : null;
        if ($id !== '' && !$was) fail('Employee not found.', 404, 'world_payroll_employee_not_found');
        $name = clean_text($input['name'] ?? '', 'Employee name', 160);
        if (mb_strlen($name) < 2) fail('Enter the employee name.', 422, 'world_payroll_name_required');
        $number = clean_text($input['employeeNumber'] ?? '', 'Employee number', 40);
        if ($number === '') fail('Enter an employee number.', 422, 'world_payroll_number_required');
        $basis = (string)($input['payBasis'] ?? ($was['payBasis'] ?? 'salary'));
        if (!in_array($basis, ['salary', 'hourly'], true)) fail('Choose a yearly salary or an hourly rate.', 422, 'world_payroll_basis_invalid');
        $frequency = (string)($input['payFrequency'] ?? ($was['payFrequency'] ?? 'monthly'));
        if (!in_array($frequency, TEGH_WP_FREQUENCIES, true)) fail('Choose how often this employee is paid: weekly, every two weeks, twice a month or monthly.', 422, 'world_payroll_frequency_invalid');
        $rate = tegh_wp_cents_value($input['rateCents'] ?? ($was['rateCents'] ?? 0), $name);
        $hours = null;
        if ($basis === 'hourly') {
            $h = $input['hoursPerPeriod'] ?? ($was['hoursPerPeriod'] ?? TEGH_WP_DEFAULT_HOURS[$frequency]);
            if (!is_numeric($h) || (float)$h <= 0 || (float)$h > 744) fail($name . ': enter the usual hours in one pay period, more than 0 and at most 744.', 422, 'world_payroll_hours_invalid');
            $hours = round((float)$h, 2);
            if ($rate <= 0) fail($name . ': enter the hourly rate.', 422, 'world_payroll_rate_required');
        }
        $components = tegh_wp_components($companyId);
        $active = array_key_exists('active', $input) ? (bool)$input['active'] : ($was['active'] ?? true);
        $structure = tegh_wp_clean_lines($input['structure'] ?? ($was['structure'] ?? []), array_filter($components, fn($c) => $c['active']), $name);
        $versions = $id !== '' ? (tegh_wp_versions($companyId, 'employee')[$id] ?? []) : [];
        $effective = tegh_wp_effective($input, $versions, $was !== null, $company);
        $reason = isset($input['reason']) && trim((string)$input['reason']) !== '' ? clean_text($input['reason'], 'Reason', 300) : null;
        $snapshot = ['name' => $name, 'employeeNumber' => $number, 'active' => $active, 'payBasis' => $basis, 'payFrequency' => $frequency, 'rateCents' => $rate, 'hoursPerPeriod' => $hours, 'structure' => $structure];
        try {
            db_transaction_retry(static function () use ($user, $companyId, &$id, $was, $name, $number, $active, $basis, $frequency, $rate, $hours, $structure, $effective, $reason, $snapshot, $versions, &$components): void {
                // Regular pay is worked out from the pay rate: the first employee with a rate gets the company a Regular pay component.
                if ($rate > 0 && !tegh_wp_regular_component($components)) {
                    $rid = new_id('wpcomp'); $exp = tegh_wp_default_account($companyId, 'earningExpense');
                    if (!$exp) fail('Add an expense account for wages and salaries first.', 409, 'world_payroll_account_required');
                    $taken = db()->prepare("SELECT COUNT(*) FROM world_pay_components WHERE company_id=? AND kind='earning' AND name='Regular pay'"); $taken->execute([$companyId]);
                    db()->prepare("INSERT INTO world_pay_components (id, company_id, kind, name, category, taxable, calc_method, effective_from, expense_account_id, active, sort_order, created_by) VALUES (?,?,'earning',?,'regular',1,'rate',?,?,1,-1,?)")
                        ->execute([$rid, $companyId, (int)$taken->fetchColumn() ? 'Regular pay (from pay rate)' : 'Regular pay', '2000-01-01', $exp, $user['id']]);
                    tegh_wp_history_add($user, $companyId, 'component', $rid, '2000-01-01', ['name' => 'Regular pay', 'category' => 'regular', 'categoryLabel' => 'Regular pay', 'taxable' => true, 'method' => 'rate', 'amountCents' => 0, 'percent' => 0, 'base' => null, 'expenseAccountId' => $exp, 'payableAccountId' => null, 'active' => true], 'Created for pay worked out from each employee\'s pay rate');
                    $components = tegh_wp_components($companyId);
                }
                $t = tegh_wp_totals(tegh_wp_compute(['rateCents' => $rate, 'payBasis' => $basis, 'hoursPerPeriod' => $hours], $components, $frequency, $hours, $structure), $components);
                if ($t['net'] < 0) fail($name . ': deductions are more than gross pay.', 422, 'world_payroll_net_negative');
                $json = json_encode($structure, JSON_UNESCAPED_SLASHES);
                if ($was) {
                    if (!$versions) tegh_wp_history_add($user, $companyId, 'employee', $id, (string)($was['effectiveFrom'] ?? '2000-01-01'), array_diff_key($was, ['id' => 1, 'history' => 1, 'effectiveFrom' => 1]), 'Version before effective-dated changes');
                    db()->prepare('UPDATE world_pay_employees SET name=?, employee_number=?, structure_json=?, active=?, pay_basis=?, pay_frequency=?, rate_cents=?, hours_per_period=?, effective_from=? WHERE company_id=? AND id=?')
                        ->execute([$name, $number, $json, $active ? 1 : 0, $basis, $frequency, $rate, $hours, $effective, $companyId, $id]);
                } else {
                    $id = new_id('wpemp');
                    db()->prepare('INSERT INTO world_pay_employees (id, company_id, employee_number, name, pay_basis, pay_frequency, rate_cents, hours_per_period, effective_from, active, structure_json, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
                        ->execute([$id, $companyId, $number, $name, $basis, $frequency, $rate, $hours, $effective, $active ? 1 : 0, $json, $user['id']]);
                }
                tegh_wp_history_add($user, $companyId, 'employee', $id, $effective, $snapshot, $reason);
                audit_event($user, $companyId, $was ? 'payroll.employee.changed' : 'payroll.employee.created', 'world_pay_employee', $id, ['effectiveFrom' => $effective, 'reason' => $reason, 'before' => $was ? array_diff_key($was, ['history' => 1]) : null, 'after' => $snapshot]);
            });
        } catch (PDOException $e) { if ((string)$e->getCode() === '23000') fail('Another employee already has number ' . $number . '.', 409, 'world_payroll_number_exists'); throw $e; }
        json_response(['employee' => ['id' => $id], 'payroll' => tegh_wp_workspace($company)], 201);
    }

    if ($action === 'employees/bring-earlier') {
        // R223: active employees of the earlier Canadian payroll are brought into Payroll Set-up when the user asks.
        $only = isset($input['employeeNumbers']) && is_array($input['employeeNumbers']) ? array_map('strval', $input['employeeNumbers']) : null;
        $added = db_transaction_retry(static fn() => tegh_wp_bring_earlier($user, $company, $only));
        json_response(['added' => $added, 'payroll' => tegh_wp_workspace($company)], 201);
    }

    if ($action === 'runs') {
        if (!empty($input['runId'])) {
            // Edit a draft: hours and amounts can be overridden; percentages follow the amounts they are based on.
            $runId = clean_text($input['runId'], 'Pay run', 64);
            $out = db_transaction_retry(static function () use ($user, $companyId, $runId, $input): array {
                $r = tegh_wp_run($companyId, $runId, true);
                if ((string)$r['status'] !== 'draft') fail('Only a draft pay run can be changed. Reverse it first.', 409, 'world_payroll_run_not_draft');
                $components = tegh_wp_components($companyId, false, (string)$r['period_end']);
                $people = tegh_wp_employees($companyId, (string)$r['period_end']) + tegh_wp_employees($companyId);
                $current = json_decode((string)$r['lines_json'], true) ?: [];
                $byId = []; foreach ($current as $e) $byId[$e['employeeId']] = $e;
                $changes = [];
                foreach ((array)($input['employees'] ?? []) as $e) {
                    $eid = (string)($e['employeeId'] ?? '');
                    if (!isset($byId[$eid])) fail('That employee is not in this pay run.', 422, 'world_payroll_employee_not_in_run');
                    if (!empty($e['remove'])) { unset($byId[$eid]); $changes[] = ['employeeId' => $eid, 'removed' => true]; continue; }
                    $row = $byId[$eid]; $who = (string)$row['name'];
                    $hours = $row['hours'] ?? null;
                    if (array_key_exists('hours', $e) && $e['hours'] !== null && $e['hours'] !== '') {
                        if (!is_numeric($e['hours']) || (float)$e['hours'] < 0 || (float)$e['hours'] > 744) fail($who . ': hours must be between 0 and 744.', 422, 'world_payroll_hours_invalid');
                        $hours = round((float)$e['hours'], 2);
                    }
                    $lines = [];
                    foreach ((array)($e['lines'] ?? []) as $l) {
                        $cid = (string)($l['componentId'] ?? '');
                        if (!isset($components[$cid])) fail($who . ': choose a pay component from the list.', 422, 'world_payroll_component_invalid');
                        $prev = null; foreach ($row['lines'] as $pl) if ($pl['componentId'] === $cid) $prev = $pl;
                        $amount = tegh_wp_cents_value($l['amountCents'] ?? 0, $who);
                        // A changed rate or percentage line becomes an override; a line added in the run is a one-off fixed amount.
                        // A percentage added in the run is worked out like any other (unless an amount is typed over it).
                        $method = $prev['method'] ?? ($components[$cid]['method'] === 'percent' && empty($l['overridden']) && $amount === 0 ? 'percent' : ($components[$cid]['method'] === 'rate' ? 'rate' : 'fixed'));
                        $overridden = $prev === null ? $method === 'fixed' : (!empty($l['overridden']) && empty($l['reset']));
                        $lines[] = ['componentId' => $cid, 'method' => $method, 'amountCents' => $amount, 'percent' => $prev['percent'] ?? ($method === 'percent' ? $components[$cid]['percent'] : null), 'overridden' => $overridden];
                    }
                    $emp = ($people[$eid] ?? null) ?: ['id' => $eid, 'employeeNumber' => $row['employeeNumber'] ?? '', 'name' => $who, 'payBasis' => $row['payBasis'] ?? 'salary', 'rateCents' => (int)($row['rateCents'] ?? 0), 'hoursPerPeriod' => $hours];
                    $emp['payBasis'] = $row['payBasis'] ?? $emp['payBasis']; $emp['rateCents'] = (int)($row['rateCents'] ?? $emp['rateCents']); $emp['employeeNumber'] = $row['employeeNumber'] ?? $emp['employeeNumber']; $emp['name'] = $who;
                    $byId[$eid] = tegh_wp_run_row($emp, $components, (string)$r['frequency'], $hours, $lines);
                    $changes[] = ['employeeId' => $eid, 'hours' => $hours, 'overrides' => array_values(array_map(fn($l) => ['componentId' => $l['componentId'], 'amountCents' => $l['amountCents']], array_filter($byId[$eid]['lines'], fn($l) => !empty($l['overridden']))))];
                }
                if (!$byId) fail('A pay run needs at least one employee.', 422, 'world_payroll_run_empty');
                $sum = tegh_wp_store_lines($companyId, $runId, array_values($byId), $components);
                if ($changes) audit_event($user, $companyId, 'payroll.run.edited', 'world_pay_run', $runId, ['run' => (string)$r['run_number'], 'changes' => $changes, 'totals' => $sum]);
                return $sum;
            });
            json_response(['run' => ['id' => $runId], 'totals' => $out, 'payroll' => tegh_wp_workspace($company)]);
        }
        $start = safe_date($input['periodStart'] ?? '', 'Period start'); $end = safe_date($input['periodEnd'] ?? '', 'Period end'); $pay = safe_date($input['payDate'] ?? '', 'Pay date');
        if ($start > $end || $end > $pay) fail('Dates must follow period start, then period end, then pay date.', 422, 'world_payroll_dates_order');
        $frequency = (string)($input['frequency'] ?? 'monthly');
        if (!in_array($frequency, TEGH_WP_FREQUENCIES, true)) fail('Choose weekly, every two weeks, twice a month or monthly.', 422, 'world_payroll_frequency_invalid');
        tegh_wp_check_period($start, $end, $frequency);
        $from = (string)($input['copyFrom'] ?? 'structure');
        if (!in_array($from, ['structure', 'last'], true)) fail('Start from each employee\'s pay or from the last pay run.', 422, 'world_payroll_copy_invalid');
        $components = tegh_wp_components($companyId, false, $end);
        $employees = tegh_wp_employees($companyId, $end);
        $freqName = ['weekly' => 'weekly', 'biweekly' => 'every two weeks', 'semimonthly' => 'twice a month', 'monthly' => 'monthly'][$frequency];
        $usable = fn(array $lines) => array_values(array_filter($lines, fn($l) => isset($components[$l['componentId']]) && $components[$l['componentId']]['active']));
        if (isset($input['employeeIds'])) {
            if (!is_array($input['employeeIds'])) fail('Employees must be a list.', 422, 'world_payroll_employees_invalid');
            $wanted = array_map('strval', $input['employeeIds']);
            // R223: an employee can be in a pay run once.
            if (count($wanted) !== count(array_unique($wanted))) fail('Each employee can be in a pay run once. The list names an employee more than once.', 422, 'world_payroll_employee_duplicate');
        } else {
            // Everyone who is active and paid at this frequency on the period end, new hires included.
            $wanted = array_keys(array_filter($employees, fn($e) => $e['active'] && $e['payFrequency'] === $frequency));
        }
        $prev = null; $notes = [];
        if ($from === 'last') {
            // R223: the last posted or paid run of this frequency that ended before this period starts.
            $last = db()->prepare("SELECT run_number, period_end, lines_json FROM world_pay_runs WHERE company_id=? AND frequency=? AND status IN ('posted','paid') AND period_end<? ORDER BY period_end DESC, created_at DESC LIMIT 1");
            $last->execute([$companyId, $frequency, $start]); $prev = $last->fetch(PDO::FETCH_ASSOC);
            if (!$prev) fail('There is no earlier posted ' . $freqName . ' pay run before ' . $start . ' to repeat. Start from each employee\'s pay.', 409, 'world_payroll_no_previous_run');
        }
        $prevRows = [];
        if ($prev) foreach (json_decode((string)$prev['lines_json'], true) ?: [] as $e) $prevRows[(string)$e['employeeId']] = $e;
        $carry = !empty($input['carryOneOffs']);
        $rows = [];
        foreach ($wanted as $eid) {
            if (!isset($employees[$eid])) fail('Choose employees of this company who are on the payroll by ' . $end . '.', 422, 'world_payroll_employee_invalid');
            $emp = $employees[$eid];
            if (!$emp['active']) continue;
            if ($emp['payFrequency'] !== $frequency) fail($emp['name'] . ' is paid ' . ['weekly' => 'weekly', 'biweekly' => 'every two weeks', 'semimonthly' => 'twice a month', 'monthly' => 'monthly'][$emp['payFrequency']] . ', not ' . $freqName . '.', 422, 'world_payroll_employee_frequency');
            // Pay comes from the employee's pay in effect on the period end. Repeating the last run carries over the hours
            // of hourly employees, and only with carryOneOffs its one-off amounts and overrides.
            $lines = $usable($emp['structure']); $hours = null;
            if (isset($prevRows[$eid])) {
                $pr = $prevRows[$eid];
                if ($emp['payBasis'] === 'hourly' && isset($pr['hours'])) $hours = (float)$pr['hours'];
                if ($carry) {
                    $have = array_flip(array_map(fn($l) => $l['componentId'], $lines));
                    foreach ($usable($pr['lines'] ?? []) as $pl) {
                        if (empty($pl['overridden']) && isset($have[$pl['componentId']])) continue;
                        if (($pl['method'] ?? 'fixed') === 'rate' && empty($pl['overridden'])) continue;
                        $lines = array_values(array_filter($lines, fn($l) => $l['componentId'] !== $pl['componentId']));
                        $lines[] = ['componentId' => $pl['componentId'], 'method' => $pl['method'] ?? 'fixed', 'amountCents' => (int)$pl['amountCents'], 'percent' => $pl['percent'] ?? null, 'overridden' => true];
                    }
                }
            } elseif ($prev) $notes[] = $emp['name'] . ' was not in ' . $prev['run_number'] . ' and is paid from their current pay';
            $rows[] = tegh_wp_run_row($emp, $components, $frequency, $hours, $lines);
        }
        if ($prev) foreach ($prevRows as $eid => $pr) if (!in_array($eid, $wanted, true)) $notes[] = ($pr['name'] ?? $eid) . ' was in ' . $prev['run_number'] . ' but is not active and paid ' . $freqName . ' on ' . $end;
        if (!$rows) {
            $any = array_filter(tegh_wp_employees($companyId), fn($e) => $e['active']);
            $later = array_filter($any, fn($e) => !isset($employees[$e['id']]) && $e['payFrequency'] === $frequency);
            if ($later) fail('No employee paid ' . $freqName . ' is on the payroll by ' . $end . '. Pay starts later for: ' . implode(', ', array_map(fn($e) => $e['name'] . ' (from ' . $e['effectiveFrom'] . ')', array_slice($later, 0, 5))) . '. Change the date their pay starts in Payroll Set-up if it should be earlier.', 422, 'world_payroll_run_empty');
            fail($any ? 'No active employee is paid ' . $freqName . ' on ' . $end . '. Check each employee\'s pay frequency in Payroll Set-up, or choose another frequency.' : 'Add employees and their pay in Payroll Set-up first.', 422, 'world_payroll_run_empty');
        }
        $runId = db_transaction_retry(static function () use ($user, $companyId, $start, $end, $pay, $frequency, $freqName, $rows, $components): string {
            // Two live pay runs of the same frequency cannot pay the same days twice.
            $o = db()->prepare("SELECT run_number, period_start, period_end FROM world_pay_runs WHERE company_id=? AND frequency=? AND status<>'reversed' AND period_start<=? AND period_end>=? LIMIT 1 FOR UPDATE");
            $o->execute([$companyId, $frequency, $end, $start]);
            if ($hit = $o->fetch(PDO::FETCH_ASSOC)) fail($hit['run_number'] . ' already pays the ' . $freqName . ' employees for ' . $hit['period_start'] . ' to ' . $hit['period_end'] . '. Delete that draft or reverse that run first, or choose dates that do not overlap.', 409, 'world_payroll_period_overlap');
            // R223: an employee cannot be paid twice for the same days by runs of different frequencies (for example after a change from weekly to monthly).
            $o = db()->prepare("SELECT run_number, period_start, period_end, lines_json FROM world_pay_runs WHERE company_id=? AND status<>'reversed' AND period_start<=? AND period_end>=? FOR UPDATE");
            $o->execute([$companyId, $end, $start]);
            $mine = array_flip(array_map(fn($r) => $r['employeeId'], $rows)); $clash = [];
            foreach ($o->fetchAll(PDO::FETCH_ASSOC) as $hit) foreach (json_decode((string)$hit['lines_json'], true) ?: [] as $e) if (isset($mine[$e['employeeId']])) $clash[] = ($e['name'] ?? $e['employeeId']) . ' (' . $hit['run_number'] . ', ' . $hit['period_start'] . ' to ' . $hit['period_end'] . ')';
            if ($clash) fail('These employees are already paid for some of these days: ' . implode('; ', array_slice($clash, 0, 6)) . '. Reverse or change that run, or choose dates that do not overlap.', 409, 'world_payroll_employee_overlap');
            // R223: run numbers follow the highest number used, so deleting a draft never gives a number twice.
            $n = db()->prepare("SELECT COALESCE(MAX(CAST(SUBSTRING(run_number, 5) AS UNSIGNED)), 0) FROM world_pay_runs WHERE company_id=? AND run_number LIKE 'PAY-%' FOR UPDATE"); $n->execute([$companyId]);
            $id = new_id('wprun'); $number = 'PAY-' . str_pad((string)((int)$n->fetchColumn() + 1), 4, '0', STR_PAD_LEFT);
            db()->prepare('INSERT INTO world_pay_runs (id, company_id, run_number, period_start, period_end, pay_date, frequency, status, lines_json, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)')->execute([$id, $companyId, $number, $start, $end, $pay, $frequency, 'draft', '[]', $user['id']]);
            $sum = tegh_wp_store_lines($companyId, $id, $rows, $components);
            audit_event($user, $companyId, 'payroll.run.created', 'world_pay_run', $id, ['run' => $number, 'periodStart' => $start, 'periodEnd' => $end, 'payDate' => $pay, 'frequency' => $frequency, 'employees' => count($rows), 'totals' => $sum]);
            return $id;
        });
        json_response(['run' => ['id' => $runId], 'notes' => $notes, 'payroll' => tegh_wp_workspace($company)], 201);
    }

    $runId = clean_text($input['runId'] ?? '', 'Pay run', 64);
    if ($action === 'runs/post') {
        $result = db_transaction_retry(static function () use ($user, $companyId, $runId): array {
            $r = tegh_wp_run($companyId, $runId, true);
            if ((string)$r['status'] !== 'draft') fail('This pay run is already posted.', 409, 'world_payroll_run_not_draft');
            // R223: a run posts with its components (and their accounts) as they are in effect on its period end.
            $components = tegh_wp_components($companyId, false, (string)$r['period_end']);
            $employees = json_decode((string)$r['lines_json'], true) ?: [];
            if (!$employees) fail('A pay run needs at least one employee.', 422, 'world_payroll_run_empty');
            $sum = tegh_wp_store_lines($companyId, $runId, $employees, $components);
            $employees = json_decode((string)tegh_wp_run($companyId, $runId)['lines_json'], true) ?: [];
            if ($sum['gross'] <= 0) fail('The pay run has no earnings to post.', 422, 'world_payroll_run_no_earnings');
            $netAccount = tegh_wp_default_account($companyId, 'netPay');
            if (!$netAccount) fail('Add a liability account for net pay owed to employees (for example 2300 Net Pay Payable).', 409, 'world_payroll_net_account_missing');
            $debits = []; $credits = [];
            foreach ($employees as $e) foreach ($e['lines'] as $l) {
                $c = ['kind' => $l['kind'], 'expenseAccountId' => $l['expenseAccountId'], 'payableAccountId' => $l['payableAccountId']]; $a = (int)$l['amountCents'];
                if ($c['kind'] === 'earning') $debits[$c['expenseAccountId']] = ($debits[$c['expenseAccountId']] ?? 0) + $a;
                elseif ($c['kind'] === 'deduction') $credits[$c['payableAccountId']] = ($credits[$c['payableAccountId']] ?? 0) + $a;
                else { $debits[$c['expenseAccountId']] = ($debits[$c['expenseAccountId']] ?? 0) + $a; $credits[$c['payableAccountId']] = ($credits[$c['payableAccountId']] ?? 0) + $a; }
            }
            if ($sum['net'] > 0) $credits[$netAccount] = ($credits[$netAccount] ?? 0) + $sum['net'];
            $lines = [];
            foreach ($debits as $acc => $a) if ($a > 0) $lines[] = ['accountId' => $acc, 'debitCents' => $a, 'creditCents' => 0, 'memo' => 'Payroll ' . $r['run_number']];
            foreach ($credits as $acc => $a) if ($a > 0) $lines[] = ['accountId' => $acc, 'debitCents' => 0, 'creditCents' => $a, 'memo' => 'Payroll ' . $r['run_number']];
            $entry = add_journal_entry($user, $companyId, (string)$r['pay_date'], 'world_pay_run', $runId, 'Payroll ' . $r['run_number'] . ' · ' . $r['period_start'] . ' to ' . $r['period_end'] . ' · ' . count($employees) . ' employees', $lines);
            db()->prepare("UPDATE world_pay_runs SET status='posted', journal_entry_id=?, posted_by=?, net_account_id=? WHERE company_id=? AND id=?")->execute([$entry, $user['id'], $netAccount, $companyId, $runId]);
            return ['journalEntryId' => $entry] + $sum;
        });
        json_response(['posted' => $result, 'payroll' => tegh_wp_workspace($company)]);
    }

    if ($action === 'runs/pay') {
        $date = safe_date($input['paymentDate'] ?? '', 'Payment date');
        $bankId = clean_text($input['bankAccountId'] ?? '', 'Bank account', 64);
        $result = db_transaction_retry(static function () use ($user, $company, $companyId, $runId, $date, $bankId): array {
            $r = tegh_wp_run($companyId, $runId, true);
            if ((string)$r['status'] !== 'posted') fail('Post the pay run before recording the payment.', 409, 'world_payroll_run_not_posted');
            if ($date < (string)$r['pay_date']) fail('The payment date cannot be before the pay date.', 422, 'world_payroll_payment_date');
            // R223: net pay is in the home currency, so it is paid from a bank account in that currency whose ledger account is an active asset.
            $bank = null; foreach (tegh_wp_bank_accounts($company) as $b) if ($b['id'] === $bankId) $bank = $b;
            if (!$bank) fail('Choose an active bank account of this company.', 422, 'world_payroll_bank_invalid');
            if (!$bank['eligible']) fail($bank['name'] . ' is a ' . $bank['currency'] . ' account. Net pay is ' . strtoupper((string)$company['currency']) . ', so pay it from a ' . strtoupper((string)$company['currency']) . ' bank account (or record a transfer between the accounts first).', 422, 'world_payroll_bank_currency');
            $ledger = db()->prepare('SELECT ledger_account_id FROM bank_accounts WHERE company_id=? AND id=?'); $ledger->execute([$companyId, $bankId]); $ledger = (string)$ledger->fetchColumn();
            $net = (int)$r['net_cents'];
            // R223: the payment clears the net pay account the run was posted to.
            $netAccount = (string)($r['net_account_id'] ?? '');
            if ($netAccount === '' && $r['journal_entry_id']) { $q = db()->prepare("SELECT jl.account_id FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id WHERE jl.journal_entry_id=? AND a.account_type='liability' AND jl.credit_cents=? LIMIT 1"); $q->execute([(string)$r['journal_entry_id'], $net]); $netAccount = (string)($q->fetchColumn() ?: ''); }
            if ($netAccount === '') $netAccount = (string)tegh_wp_default_account($companyId, 'netPay');
            $entry = $net > 0 ? add_journal_entry($user, $companyId, $date, 'world_pay_run_payment', $runId, 'Net pay paid · ' . $r['run_number'], [
                ['accountId' => $netAccount, 'debitCents' => $net, 'creditCents' => 0, 'memo' => 'Net pay ' . $r['run_number']],
                ['accountId' => (string)$ledger, 'debitCents' => 0, 'creditCents' => $net, 'memo' => 'Net pay ' . $r['run_number']]]) : null;
            db()->prepare("UPDATE world_pay_runs SET status='paid', payment_journal_entry_id=?, payment_date=? WHERE company_id=? AND id=?")->execute([$entry, $date, $companyId, $runId]);
            return ['paymentJournalEntryId' => $entry, 'netCents' => $net];
        });
        json_response(['paid' => $result, 'payroll' => tegh_wp_workspace($company)]);
    }

    if ($action === 'runs/reverse') {
        $date = safe_date($input['reversalDate'] ?? '', 'Reversal date');
        $reason = clean_text($input['reason'] ?? 'Reversed', 'Reason', 300);
        $result = db_transaction_retry(static function () use ($user, $companyId, $runId, $date, $reason): array {
            $r = tegh_wp_run($companyId, $runId, true);
            if (!in_array((string)$r['status'], ['posted', 'paid'], true)) fail('Only a posted or paid pay run can be reversed.', 409, 'world_payroll_run_not_posted');
            if ($date < (string)$r['pay_date'] || ($r['payment_date'] && $date < (string)$r['payment_date'])) fail('The reversal date cannot be before the pay or payment date.', 422, 'world_payroll_reversal_date');
            // R223: a payment or posting matched in Bank Reconciliation is unmatched there before the run can be reversed.
            foreach (array_filter([(string)$r['payment_journal_entry_id'], (string)$r['journal_entry_id']]) as $entryId) require_journal_unmatched_before_reversal($companyId, $entryId, 'pay run ' . $r['run_number']);
            $ids = [];
            // R229 V-63: a paid run has two entries to reverse; each reversal needs its own source type (journal_entries_source_uq), as the Canadian payroll does.
            foreach (array_filter([(string)$r['payment_journal_entry_id'], (string)$r['journal_entry_id']]) as $entryId) {
                $l = db()->prepare('SELECT jl.account_id, jl.debit_cents, jl.credit_cents FROM journal_lines jl JOIN journal_entries je ON je.id=jl.journal_entry_id WHERE je.company_id=? AND je.id=?');
                $l->execute([$companyId, $entryId]);
                $lines = array_map(fn($x) => ['accountId' => (string)$x['account_id'], 'debitCents' => (int)$x['credit_cents'], 'creditCents' => (int)$x['debit_cents'], 'memo' => 'Reversal · ' . $r['run_number']], $l->fetchAll(PDO::FETCH_ASSOC));
                if (count($lines) >= 2) $ids[] = add_journal_entry($user, $companyId, $date, $entryId === (string)$r['payment_journal_entry_id'] ? 'world_pay_run_payment_reversal' : 'world_pay_run_reversal', $runId, 'Reversal of payroll ' . $r['run_number'] . ' · ' . $reason, $lines, $entryId);
            }
            db()->prepare("UPDATE world_pay_runs SET status='reversed', reversal_json=? WHERE company_id=? AND id=?")->execute([json_encode(['date' => $date, 'reason' => $reason, 'journalEntryIds' => $ids, 'by' => $user['id']], JSON_UNESCAPED_UNICODE), $companyId, $runId]);
            return ['reversalJournalEntryIds' => $ids];
        });
        json_response(['reversed' => $result, 'payroll' => tegh_wp_workspace($company)]);
    }

    if ($action === 'runs/delete') {
        db_transaction_retry(static function () use ($companyId, $runId): void {
            $r = tegh_wp_run($companyId, $runId, true);
            if ((string)$r['status'] !== 'draft') fail('Only a draft pay run can be deleted. Reverse a posted run instead.', 409, 'world_payroll_run_not_draft');
            db()->prepare('DELETE FROM world_pay_runs WHERE company_id=? AND id=?')->execute([$companyId, $runId]);
        });
        json_response(['deleted' => true, 'payroll' => tegh_wp_workspace($company)]);
    }
    fail('Payroll route not found.', 404, 'route_not_found');
}
