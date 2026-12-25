# R224 defect register (new methodology, started 25 Dec 2026 IST)

Test server only (synthetic data). Nothing here was checked on IONOS. Status values: FIXED (fixed and retested), OPEN, EXPLAINED (not an app defect; the test was wrong, with the reason).

## Long-standing gate failures and MR-19

| ID | Expected | Actual | Root cause | Resolution | Status |
| --- | --- | --- | --- | --- | --- |
| RT-04 | Opening the GIFI report fills blank standard GIFI codes | 6810 stayed blank, no audit entry | The test opened the report from General Ledger; GIFI Report moved to Reports, so the call opened nothing. Opening it from Reports fills the code (checked by API and screen). | Test opens it from Reports (16/16). App side: 4 dead General Ledger links in the workflow strip fixed (see MR-66) | EXPLAINED + FIXED |
| DD-01 | The top bar menu opens in one place | Click timed out | Real defect: in top navigation the bar showed no module at 1280 px (two at 1440 px); Banking was behind More | TOP-01 below; test now opens the first module on the bar | FIXED (partly, see TOP-01) |
| BT-05 | Match and Post: ✎ beside the description | No ✎ | R186 replaced the ✎ with the line's Actions menu (owner request); an updated test existed but the gate ran the old file | Updated test in use (5/5) | EXPLAINED |
| UI-01 | Month-End Close opens without errors for a two-company user | 422 for period 2026-11 | The test's browser was not on the shifted test clock (server date 1 Oct, browser 25 Dec), so the default period was in the future. A real user with a wrong device clock sees the plain refusal | Test uses the shared clock shift (2/2) | EXPLAINED |
| DI-SCAN | Scanned PDFs are read by OCR | OCR works; the second condition (the old R144 reader still fails on Map.getOrInsertComputed) no longer holds because the newer Chromium supports it | Obsolete comparison | Only the current reader is checked; the old reader is recorded for information (45/45) | EXPLAINED |
| MR-19 | Stock keeper: Inventory submenu stays open; Stock Counts opens | Click timeouts (sidebar toggle; Stock Counts) | Not yet diagnosed | Next | OPEN |

## Defects found by the new checks

| ID | Area | Kind | Expected | Actual (R223) | Root cause | Fix | Regression | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TOP-01 | Top navigation | Layout | Modules on the bar at desktop widths | 0 modules at 1280, 2 at 1440 (all others behind More) | Long beta notice (234 px), 260 px company name, 160 px search box | Short beta label, capped company name, search as its icon button below 1800 px | MR-65 | OPEN: now 3 at 1280 and 4 at 1440; target 5 |
| NAV-01 | Workflow strip | Dead links | Every menu call opens a screen | 4 General Ledger calls (Journal Entries, Expense Vouchers, GL Account Ledger, GIFI Report) opened nothing | Menu items were renamed or moved; the strip kept the old names | Names corrected, GIFI opens its report | MR-66 | FIXED |
| NAV-02 | General Ledger page | Wording | Description matches the menu | Said "trial balance and GIFI report" (GIFI is in Reports) | Stale text | Reworded | (in MR-66) | FIXED |
| FT-02 | Invitation | Workflow | Ticking the terms and choosing Create account creates the account | "Read and accept the current Terms" with the box ticked, when Create account was chosen before the invitation check had answered | The form was on screen before the invitation details (terms versions) arrived; the accept request went without them | Create account waits for the check; a clear "still checking" message otherwise | FTUX FT-02 (fails on R223, passes 5/5 on R224) | FIXED |
| FT-03 | First company | Workflow | A new person always chooses the country first | Sometimes the old Canada-only "Add a company" form (no country) appeared instead | The core app could draw its company form a moment after reporting ready; the country step was then never installed | Wait up to 4 s for the form before choosing the flow | FTUX FT-03 (5/5) | FIXED |
| FT-V1 | First company screens | Contrast | Text readable (4.5:1) | "Where is the business?", "How would you like to keep your books?", the Country label 1.2:1; brand line, "Signed in as", hosting note 1.1:1 to 2.1:1 | R203 gave the card a light background but it kept the white text of the dark panel; the copper page kept the sign-in page's dark muted text | Text colours follow the background | FTUX FV-* (contrast check on every step) | FIXED |
| FT-V2 | Guided set-up form | Layout | Each question readable on its row | Time zone squeezed into the 44 px number column ("Ea"); Q5 checkbox text one word a line, running over Q6; "Change mode" white on cream; "Create My Company" wrapped | Three answers in a two-answer grid row; the checkbox label shrank to its box; button colour inherited | Grid placement and colours fixed | FTUX screenshot review | FIXED |
| FT-V3 | Province lists | Usability | Province names | Codes ("ON", "QC") in the Guided set-up and company forms | Lists built from codes | Names shown, codes kept as values | FTUX | FIXED (Guided set-up, Create Company) |
| FT-U1 | First company | Usability | Time zone after country | Time zone asked in the onboarding banner before the country | Banner built before the country step | Pending | - | OPEN |
| FT-U2 | First company | Layout | No large empty areas | ~130 px empty gap above the question card; hero text pushed far down beside long forms | Vertical centring of both columns | Pending | - | OPEN |
| FT-E1 | Company creation | Browser error | No browser error | "Transition was aborted because of invalid state" once in 6 runs while the page reloads after creation | Unhandled view-transition rejection | Pending | FTUX FT-05 | OPEN (intermittent) |
