# Stage A A3b: style coverage beyond the menu screens, and the flags it proves removable

Result: `!important` in `tegh-src/styles` goes from **2,901 to 2,174** (727 removed). Every check below was run on the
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
- **Known gap:** at 390 and 768 the Create items are not reached; the Create button is icon-only at those widths. Those
  setups cover 67 states, against 77 at desktop widths.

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

## Files
- `tools/`: every script used, as run.
- `evidence/`:
  - the probe result;
  - the seed;
  - the snapshot diffs;
  - the Q7 and Q8 reports;
  - the chain log;
  - the last lines of each run log.
