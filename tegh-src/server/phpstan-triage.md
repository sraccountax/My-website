# PHPStan level 1: triage of the 52 baseline findings (28 Dec 2026)

Every finding was read in the source. **None of the 52 changes what a user sees or what gets posted.** All stay in `phpstan-baseline.neon`. Server code was not changed: a change with no effect is not worth a new package and test round. The findings are reviewed again when the level is raised in Stage 4.

| Findings | Where | Verdict | Why |
|---|---|---|---|
| 33 × "might not be defined" | `accounting.php` 1228–1295 (`create_invoice_record`) | False positive | The variables come from `extract(prepare_invoice_record_r20(...))`, which PHPStan cannot follow. |
| 4 × offset '1100'/'1200'/'2050'/'2100' does not exist | `accounting.php` 741, 747, 826 | False positive | `$accountByCode` is keyed by each company's own account codes. The `?? 0` covers a missing account. |
| 1 × `$periodEnd` might not be defined | `accounting.php` 1746 | False positive | It is used only when `$itcCents > 0`, which is set only inside the block that defines `$periodEnd`. |
| 3 × `$advanceKey` might not be defined | `report_subledgers_v5980.php` 394–395 | False positive | Each use is guarded by `if($wasOriginallyOpen)`, the same condition that sets it. |
| 1 × `$acct` might not be defined | `orders_r216.php` 427 | False positive | The block before it, with the same condition (`purchase` and an account), always sets `$acct` or fails. |
| 1 × `$input` on the left of `??` is never defined | `interbank_v5990.php` 312 (adopt) | Dead code, no effect | The closure has no `$input`, so `remarks` falls back to the bank line's remarks or the journal memo. The only caller, Bank Reconciliation (`banking/0260`), never sends remarks, so nothing typed is lost. Remove the dead read when the file is next changed. |
| 4 × variable on the left of `??` always exists | `advanced.php` 1138, `india_tds_in6.php` 136, `operations.php` 1300, `platform.php` 703 | Harmless | A defensive `??` that is never needed. |
| 3 × unused `use` variable in a closure | `admin.php` 138, `interbank_v5990.php` 246, 301 | Harmless | An extra captured variable. |
| 2 × duplicate array key | `professional_output_v5800.php` 99 | Harmless | Both copies of each key hold the same value. |

Result: 0 real defects, 1 piece of dead code to tidy later, and 51 false positives or harmless items.

## Levels 2 to 4 (Stage 4, 29 Dec 2026)
CI now runs **level 4**. All 211 findings at that level (levels 1 to 4) are in `phpstan-baseline.neon`, so only a new finding fails the check. Every finding added by levels 2 to 4 was read in the source.

| Level | New findings | Verdict |
|---|---|---|
| 2 | 5 | Documentation comments that do not match the native types (`ai_provider`, `operations`, `workspace_summary`). `++` on a counter whose key is always set first (`guided_r163` 630). In `report_builder_r184` 496, `$y.'-Q'.intdiv(..)+1`: PHP 8 applies `+` before `.`, so it gives `2026-Q2` (checked). No defects. |
| 3 | 23 | Array shapes PHPStan infers from documentation comments, narrower than the real arrays (`books`, `imports`, `insights`, `entitlements`). Account-code maps keyed by numeric strings (`payroll.php` 668: the keys are built from the same list). No defects. |
| 4 | 131 | Conditions that look always true or false, unreachable code, `??` on keys that always exist. All read; none is a real defect. The causes: |

Level-4 causes:
- Rows filled through PHP references (`$row = &$by[...]`, `$p = &$per[...]`), which PHPStan does not follow. This covers `report_subledgers_v5980` 536 and 592, `world_payroll_r220` 549, `guided_r163` 645–662 and `india_payroll_in5` 284. PHPStan therefore believes the totals stay 0.
- `if($pdo->inTransaction())$pdo->rollBack()` in a `catch` after a commit inside the `try` (backup, operations, reports, forecast, bootstrap).
- Defensive `??` and `isset` on keys that documentation comments declare as always present (journal lines in `accounting`, `books` and `imports`).
- Regex match arrays and `getimagesize()` results.
- Redundant conditions:
  - `payments` 437: `!$unapplied` inside an `elseif` that already excludes it;
  - `voids` 557 and 563: the sum is 0 when the list is empty;
  - `interbank` 88: the count was checked just before.
- `report_builder_r184` 480 and 494: a `match` with no default arm, but its value is first checked against the four period keys (line 410).

Result: 0 real defects across levels 2 to 4.
