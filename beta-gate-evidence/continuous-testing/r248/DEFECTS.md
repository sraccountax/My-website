# Open defects found in round r248

| ID | Where | What | Found | Plan |
|---|---|---|---|---|
| V-89 | Workspace load (`api/accounting.php`, `workspace_data`) | The workspace reads every invoice line of the company into memory. With about 43,000 invoices and 228,000 invoice lines, `/api/workspace` exhausts PHP's 256 MB limit and returns 500, so the company cannot be opened. The R161 volume companies (5,000 and 1,500 invoices) open normally. No accounting figures or company isolation are affected. | Round r248b, 31 Dec 2026, 20:44 IST, on a test-made limits company (a wrong seed script was copied in place of vol/seed.mjs; see RESULT.md) | Owner decision 31 Dec: fix in Stage B (server modules): load invoice lines on demand; proof is the 43,000-invoice company opening within the request-time budget |
