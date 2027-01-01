# Open defects found in round r248

| ID | Where | What | Found | Plan |
|---|---|---|---|---|
| V-89 | Workspace load (`api/accounting.php`, `workspace_data`) | The workspace reads every invoice line of the company into memory. With about 43,000 invoices and 228,000 invoice lines, `/api/workspace` exhausts PHP's 256 MB limit and returns 500, so the company cannot be opened. The R161 volume companies (5,000 and 1,500 invoices) open normally. No accounting figures or company isolation are affected. | Round r248b, 31 Dec 2026, 20:44 IST, on a test-made limits company (a wrong seed script was copied in place of vol/seed.mjs; see RESULT.md) | Owner decision 31 Dec: fix in Stage B (server modules): load invoice lines on demand; proof is the 43,000-invoice company opening within the request-time budget |
| V-94 | Financial Analyst dashboard and balance sheet (`financial_analysis_v5600.php`, `financial_presentation_r214.php`, `report_output_v5980.php`) | Found while proving V-89. On the 42,900-invoice company the home-screen dashboard returned 500 (memory, building one canonical JSON copy of every forecast event to hash it), then 413 ("exceeds 25,000 rows"), and the balance sheet returned 500. The balance sheet's customer-credit and vendor-debit reclassification reads the whole AR/AP subledger through the 25,000-row report guard; `fail()` exits, so the surrounding `try/catch` never caught it. Small companies unaffected. | Stage B V-89 proof, 1 Jan 2027, about 23:55 IST, gate2 | Fixed in the working tree, 2 Jan; see stageB/v89/README.md. Speed (dashboard 12 s, balance sheet 5 s on 42,900 invoices) is carried to the slow-screens stage |

## Status, 2 Jan 2027 (IST)

- V-89: the 42,900-invoice company opens (workspace 200, about 41 MB, peak about 84 MB; it was 500 at 256 MB). Invoice lines load on demand. Not closed yet: opening still takes about 6 s on the server and 8.7 s in the browser. The target is under 2 s; see stageB/v89/README.md.
- V-93: fixed in `tegh-src/styles/tegh-r157.css` (R253 sheets); not yet in a full test round.
- V-94: fixed; not yet in a full test round.

