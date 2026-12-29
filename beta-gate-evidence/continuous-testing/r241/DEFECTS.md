# R241 defects

## V-77: the new dashboard formats rupees with Western grouping (existing; found 29 Dec 2026 while checking the Stage 5 demo)
- **Where:**
  - `assets/tegh-dashboard-r177.js`: `fmt()` uses `Intl.NumberFormat('en-CA', …)`.
  - `assets/tegh-charts-r177.js`: `setCurrency()` uses `en-CA`, and `moneyShort()` only knows k and M.
- **Who sees it:** India-edition companies that switch on the new dashboard (Site & Release Settings › New Dashboard), and the Client Dashboard Demo in India.
- **Symptom:**
  - **Figures:** ₹2,892,600 instead of ₹28,92,600.
  - **Chart axes:** ₹2.9M instead of ₹29L, and ₹25M instead of ₹2.5Cr.
  - Every other screen uses en-IN for India-edition companies (`numberLocale()`).
- **Reproduced:**
  - `tegh-src/tests/v77-inr-format.test.mjs` on the R240 asset gives 6 of 13 checks failing.
  - The demo screenshot `stage5/demo/demo-0-1440.png` shows ₹2,892,600.
- **Fix (R241, bug-fix release separate from Stage 5):**
  - The dashboard's money formatter and the charts' currency formatter use `en-IN` for INR.
  - Chart short labels for INR use L (lakh) and Cr (crore).
  - Every other currency keeps its exact output.
- **Verified so far:**
  - The same test now passes 13 of 13 (CAD and EUR unchanged).
  - A browser check after the R241 install and the R241 round are still to come.
