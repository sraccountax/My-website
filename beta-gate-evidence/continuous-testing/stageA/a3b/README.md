# Stage A A3b: style coverage beyond the menu screens, and the flags it proves removable

Result: `!important` in `tegh-src/styles` goes from **2,901 to 2,168**: 727 removed first, then 6 more once the
Create-menu gap below was closed. Every check below was run on the
gate2 test server (https://gate.test:8445, synthetic companies only). None of it ran on IONOS.

## What was covered
- `tools/coverage.mjs` uses Chrome rule-usage tracking (CSS.startRuleUsageTracking). It covers the sign-in page and its
  panels, every menu screen, every top-bar panel, and the Create menu with each of its items. At phone width it also
  covers the side menu.
- It runs on 10 setups (`tools/cov-run.sh`):
  - Canada, light and dark, at 1440 and 390;
  - Canada light at 768 and 1920;
  - guided mode, light at 1440 and dark at 390;
  - UK and India edition, light at 1440.
- `coverage-report.json`: 4,625 of the 14,862 rules were used in at least one setup. Those rules hold 1,240 of the 2,901
  flags.
- The other 1,661 flags are in rules that no visited state uses, so they were left alone. They are not proven
  removable.
- **Gap closed (31 Dec):** the first coverage did not reach the Create items at 390 and 768, where the Create menu sits
  in the bottom bar (`#r19-mobile-nav`), not the top bar. The fixed tools:
  - open the menu there;
  - fall back to a direct click when the page is busy;
  - retry once;
  - click each item by its exact title.

  A second coverage run (`cov2`, on the trimmed styles) then opened all 10 Create items in every one of the 10 setups
  (`evidence/cov2-summary.txt`, `evidence/cov2-report.json`). `cov-run.sh` now holds a lock, so only one browser job
  runs at a time.

## How the removals were proven
1. Baseline `base3r247`: a computed-style snapshot of the A3a source on all 10 setups (`tools/style-snapshot2.mjs`), with
   the same extra states. All runs exited with rc=0.
2. Set probe `setp6` (`tools/style-setprobe2.mjs`):
   - It tested the 1,211 candidate declarations that sit in used rules.
   - It switched them all off together and found the culprits by bisection, until the styles matched the baseline on
     every state of every setup.
   - It was seeded with the 263 keeps from the earlier probe, mapped to the new ids (`evidence/setp5-keep-mapped.json`).
   - It kept 500 declarations (`evidence/setp6-kept.json`).
3. `tools/unmark3.js` removed the flags of the 711 used candidates that were not kept: 727 flags in the source
   (`{"removed":727,"left":2174,"keptBySetProbe":500}`).
4. Snapshot `cand6` on all 10 setups, compared against `base3r247` in `evidence/style-diff-base3r247-cand6.txt`:
   - `div.top-actions` margin-left flips on a few screens. This is a known flip of the baseline itself, and it moves
     between screens from run to run.
   - Transient elements at 390 and 768 show as "10 only in A/B". This is known noise.
   - On India edition, 6 screens had text spans about 3 px narrower. A fresh India baseline taken afterwards
     matches `cand6` on all 77 screens (`evidence/style-diff-ine-rebaseline-cand6.txt`). So that difference was
     time-dependent text, not styles.
5. Q7 screenshots of the server styles and of `cand6` were compared on 56 screens at each of 5 widths: all 280 are
   identical (`evidence/q7diff-c6-*.json`).
6. Q8 accessibility check: 0 rules violated, in light and in dark (`evidence/q8-c6-*.json`).
7. Local CI checks after applying the change:
   - the build and `node --check` passed;
   - all unit tests passed;
   - typecheck found 0 errors;
   - the secret scan found 0 findings.

## Follow-up: the 6 flags found by the second coverage run
1. `cov2` reached 474 candidate flags in used rules. 468 of them were already among the 500 proven keeps, which were
   carried to the new rule ids by `tools/map-keeps.js` (500 mapped, 0 unmapped).
2. A set probe (`setp7`) seeded with the 500 keeps tested the other 6 on all 10 setups. It kept none of them, and its
   keep list is identical to the earlier one (`evidence/setp7-summary.json`).
3. The 6 flags were removed into `cand7` (`tools/a7-chain.sh`). The baseline was a fresh snapshot of the current styles
   (`base4`), taken after a container restart. Comparing `base4` with `cand7` (`evidence/style-diff-base4-cand7.txt`)
   showed only the known noise: the `div.top-actions` margin flip (16 elements) and the transient "10 only in A/B"
   elements. Guided light 1440, UK and India were identical.
4. Q7: all 280 screens are identical (`evidence/q7diff-c7-*`).
5. Q8: 0 rules violated in light and in dark (`evidence/q8-c7-*.json`).
6. Local CI checks passed after the change was applied:
   - the build passed;
   - all unit tests passed;
   - typecheck found 0 errors;
   - the secret scan found 0 findings;
   - `php -l` passed.

**Performance check:** rule tracking makes the 390 runs slow (about 60 s per state). A/B timing without tracking found no
style regression. Old styles took 30.6 s and 31.1 s to open 12 screens; the trimmed styles took 30.9 s and 31.1 s. Style
work was 12.6–13.0 s for both, about 1 s per screen at 390. That 1 s is noted for the slow-screens work.
(`tools/perf-probe.mjs`)

## Files
- `tools/`: every script used, as run.
- `evidence/`:
  - the probe result;
  - the seed;
  - the snapshot diffs;
  - the Q7 and Q8 reports;
  - the chain log;
  - the last lines of each run log.
