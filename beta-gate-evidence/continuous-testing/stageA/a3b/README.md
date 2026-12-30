# Stage A A3b: style coverage beyond the menu screens (in progress)

Source review and tooling only so far; nothing in `tegh-src/styles` has changed in A3b yet.

- `tools/coverage.mjs`: Chrome rule-usage tracking (CSS.startRuleUsageTracking) on gate2 over the sign-in page and its panels,
  every menu screen, every top-bar panel, the Create menu and each of its items, and the side menu at phone width.
- 10 setups (`tools/cov-run.sh`): Canada light/dark at 1440, 390, plus light 768 and 1920, guided light 1440 and dark 390,
  UK and India edition at 1440.
- `coverage-report.json`: of 14,862 rules, 4,625 were used in at least one setup; they hold 1,240 of the 2,901 `!important`
  flags. The other 1,661 flags sit in rules no visited state uses, so they cannot be proven removable yet.
- Tool fixes found while building it: the Create menu is a `<details>` toggle that Escape does not close (the second click
  closed it), and its items were matched by full text, which never matched (now by their title line).
- Next: baseline snapshot `base3r247` (`tools/style-snapshot2.mjs`, same extra states), set probe `setp6`
  (`tools/style-setprobe2.mjs`) over the 1,211 candidates in used rules, then remove only used, unkept flags and prove it
  (snapshot diff, Q7, Q8).
