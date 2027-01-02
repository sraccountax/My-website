# Round r251a: result

- Package: Tegh-test-r251.zip (sha256 1c793d237e688e04752d813e5cf5c324a18157029bfcd9833b10bfe132b7a04b, token 5990-r251-v91). Test server only; not shipped.
- Run: 1 Jan 2027, 02:52 to about 04:28 IST, on both servers (round-both.sh).

## Gate (automated checks on the test server)
- 1,413 PASS, 14 INFO, 0 FAIL (same as r250a).
- Tail: 45 path/header checks PASS, 20 UI runs with 0 screens with issues, 0 swipe traps at 390x844.

## Gate2 (crawl)
- 16 crawl runs, 0 findings. r250a had 2 "misaligned (24 px)" findings on Upload Statement in every run; R251 (V-91 completion) removed them.
- 0 server errors during crawls. V58: 80/80 (all 201).

## Open defects
None from this round.

These are test-server results only; nothing here was checked on the IONOS deployment.
