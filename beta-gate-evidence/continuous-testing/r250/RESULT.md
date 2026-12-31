# Round r250a (R250, sha256 25b54871…, token 5990-r250-v90b)

Started 01:09 IST on 1 Jan 2027 on both test servers, and finished at about 02:45 IST.

## Gate (first server)

- **Checks:** 1,413 PASS, 14 INFO, 0 FAIL. r249a had 1,410 PASS and 3 FAIL.
- **BN-01, UI-01 and UI-02 now pass.** These were the V-90 follow-up.
- **Final stage:** 45 path and header checks pass. 20 UI-matrix runs found 0 screens with issues. 0 swipe traps at 390×844. The upgrade suite ran.

## Gate2 (crawl)

- 0 server errors during crawls. V58 passed 80/80.
- **New: 16 crawl runs, each with 2 layout findings on Banking › Upload Statement**, at 1440 and 1920 px.
  - The findings: "fields in one row start at different heights (24 px): Bank or Credit Account / Statement File" and the same for "PDF Statement".
- **Cause: the first V-91 fix was incomplete.** It lined up the field labels but not the inputs.
  - The drop zone's 15 px padding and 1.5 px border put its file input 24 px below the account picker.
  - Under R249 the inputs were 42 px apart. That is far enough that the crawler did not group them as one row, so desktop went unreported, and only a transient 768 px state was caught.

The completed fix is in R251 (see `../r251/R251-CHANGES.md`).
