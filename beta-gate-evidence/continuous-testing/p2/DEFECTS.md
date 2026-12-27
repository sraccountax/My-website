# P2 (country packs): defects and test gaps

| ID | What happened | Fix | Status |
|---|---|---|---|
| G-31 | The container was restored around 14:38 IST on 27 Dec with an /etc/hosts that had lost the `gate.test` entry, and without the mail helpers. The gate p2a1g and gate2 round p2a1g that had just started reached no server from their API checks (ENOTFOUND from 01-install on; the gate2 seed and crawl ran against nothing). Nothing was counted from that run. | `round-both-resume.sh` now refuses to start unless gate.test resolves, both mail helpers run and both servers answer 200; `run-all.sh` restores the hosts entry before each suite and logs it. The round was restarted as p2g1 on the P2 build (which contains P2a). | Fixed in the test tools |
| G-32 | When the invalid p2a1g gate was stopped at 14:47 IST, its parent script survived and, after the new round p2g1 had started, ran its own tail (end-to-end, journeys, matrix, trap scan, upgrade) on the first server at the same time, and recorded those steps as done in `ev/.tail-state`. The p2g1 gate then skipped them and reported 6 end-to-end failures written at 14:52 IST by the old run. The p2g1 first-server result is not counted. | `gate-resume.sh` clears `ev/.tail-state` when it resets; the round scripts also refuse to start while `gate-tail.sh` or the end-to-end runner is running; new `gate-only-resume.sh` reruns only the first-server gate with the same preflight. The first-server gate was rerun as p2g2 on the same P2 build from 15:59 IST. | Fixed in the test tools |

## P2 test build (R229 package + P2 portal, ZIP sha256 5cda96ce…)
- gate2 round p2g1 (valid; the second server has its own database and files): 0 server errors during seeding and crawls; v58 80/80 returned 201; 2458 screens, as in r229d; no new browser errors or missing routes. Country wording on Company Setup, Tax Codes, the dashboard tax tile and the GIFI menus is the same as in r229d for the Canada, United Kingdom and India-edition crawls.
- Differences from r229d, both explained: (1) Tegh Intelligence has 18 fewer controls in every Canada crawl, because the server listed 142 items instead of 151; the count text and list come from `api/insights_r144.php`, which P2 does not change (G-24, seeded data). (2) One "slow screen" note, Audit History in the editor crawl; opened alone it took 5–9 ms (G-28).
- First-server gate: rerun as p2g2 (G-32).

## Suggestions
- The demo dashboard ("Cedar & Co. (Sample)") is a Canadian sample business in CAD, so it says "GST/HST you owe" for every viewer. A UK or India company could see a sample in its own country, currency and tax name. For the feature release after P2, with Q3.

## App defects found in P2 testing
| ID | Where | Expected | Actual | Cause | Fix | Evidence | Status |
|---|---|---|---|---|---|---|---|
| V-66 | Sidebar, light theme: the count badge on the open menu group (e.g. Banking "2500") | Badge text readable (WCAG AA 4.5:1) | Near-white #fffdfa on amber #f7bd62, 1.66:1 (found by the new axe check, Q8). Dark theme was fine (dark text). | `tegh-theme-r203.css` gives every element inside the active menu item `color: var(--on-copper) !important`, which reaches the badge. | R231: a more specific rule keeps the badge text dark (#231913, 10.17:1) on an active item in both themes. | `q8-axe/axe-canada.json` (before: 1 rule, 7 screens); with the fix on gate2: 0 violations in 6 runs (Canada light/dark/390 px, UK, India, India edition), `q8-axe/axe-*-*.json`. Already present in R229, so not caused by P2. | Fixed for R231 (in test) |
| V-67 | Every amount field read by the browser (`centsFromInput`, 45 uses; `parseCanadianAmountCents`); 8 free-text amount fields accept any text | "0x10" or "1e3" refused; a half cent rounds up (1.005 → 1.01) | "0x10" taken as $16.00, "1e3" as $1,000.00; 1.005 → 1.00, 0.145 → 0.14; "$1,234.56" and "1 000" refused | The text went through JavaScript `Number()` and `Math.round(amount*100)` on the binary value | R231: `decimalTextToCents` reads decimal text digit by digit, refuses anything else, rounds half up; two-decimal amounts give the same cents as before | `tegh-src/tests/money.test.mjs` 2,075 checks: 0 failures (old code: 16). Found by the new unit tests (Q1). Already present in R229 | Fixed for R231 (in test) |

## Q8 accessibility check (axe-core 4.10.2, WCAG 2.0/2.1 A and AA)
- `tools/q8-axe.mjs` opens every menu screen (56–57 per company) on gate2 and runs axe on the screen as it first opens. It does not yet open dialogs, filled-in forms or every tab; those come with Q7 (visual regression) and the workflow tests.
- Before the fix: 1 rule (color-contrast, the V-66 badge). With the fix: 0 violations in all 6 runs.

## Q11 random entries and ledger invariants (gate2, after round p2g1)
- Before any random data: all 2802 journal entries on gate2 balance; no company's trial balance is off; no line has both a debit and a credit, a negative amount, or an account of another company; no entry is without lines.
- `tools/q11-fuzz.mjs` (seeded, so a failure can be replayed): 200 random balanced entries per company (2–6 lines, amounts from 1 cent to $10,000,000, memos with HTML, accents, ₹ € £, apostrophes and 200 characters, dates in open periods), then 13 invalid entries (unbalanced, all zero, negative, both sides on a line, fractional cents, amounts as text, one line, another company's account, unknown account, 9.3e18 cents, 30 February, no date, 2099).
- Canada (seed 31): 151 posted, 49 refused because they used Accounts Receivable, Accounts Payable or the opening-balance control account, which take no manual journals (correct). UK (seed 42): 144 posted, 56 refused for the same reason. India edition (seed 53): 157 posted, 43 refused (Trade Receivables, Trade Payables, opening-balance control).
- Every invalid entry: 400, nothing stored. Every posted entry is stored with exactly the lines sent. All five invariants 0 after the runs.
- Test bug found and fixed (G-33): the first run looked up memos through the mysql client in latin1, so the 19 entries with accented memos seemed missing although they were stored correctly; the fuzz test now uses a UTF-8 client.

## Q7 visual regression: R229 portal against the P2 portal on gate2 (same data, same clock)
- `tools/q7-shots.mjs` photographs every menu screen; `tools/q7-diff.mjs` compares two sets pixel by pixel (pixelmatch, anti-aliasing ignored; a screen "differs" above 0.1 % of its pixels).
- Noise check: the P2 portal photographed twice: 56/56 screens identical.
- R229 against P2, 282 screens: Canada light 1440 px 55/56 identical, Canada dark 56/56, Canada 390 px 56/56, United Kingdom 56/56, India edition 57/57. The one difference (Banking › Upload Statement, 0.28 % of pixels) is a focus ring on the file field (`q7/crop-r229.png`, `q7/crop-p2.png`). Repeated three times with each portal, it appeared once with R229 and never with P2: a timing effect of the field taking focus late, not a P2 change (G-34). The tool now clears focus again just before each picture.
- So P2 (the country packs) changes no menu screen, in either theme, at desktop or phone width, for Canada, the UK or the India edition.

| ID | What happened | Fix |
|---|---|---|
| G-34 | The Upload Statement file field sometimes takes focus after the screen has settled, so one screenshot showed a focus ring the other did not. | `q7-shots.mjs` clears focus again 300 ms later, just before the picture. |

## P2 test build: first-server gate p2g2 (rerun after G-32), 15:59–17:23 IST
- 1400 PASS, 14 INFO, 0 FAIL, 0 BLOCKED; every suite's counts equal gate r229d on R229 (0 differences, E2E 53); 45 path/header checks pass; no ENOTFOUND. Evidence `gate1-p2g2/`.
- With gate2 round p2g1 (clean) and the screenshot comparison (no change), the P2 country packs are verified on the test servers.
