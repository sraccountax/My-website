# Round r252a: result

- Package: Tegh-test-r252.zip (sha256 326a13ac90da3caf7147ece4094be757fd814f59a9fd54a33093761e59839f1b, token 5990-r252-l3).
  It carries the V-92 label-in-name fixes and Stage A L3 (style-sheet flags from 2,168 to 21). Test server only; not shipped.
- Run: 1 Jan 2027, 07:36 to about 09:08 IST, on both servers (round-both.sh).

## Gate (automated checks on the test server)
- 1,413 PASS, 14 INFO, 0 FAIL (same as r251a).
- Tail: 45 path/header checks PASS, 20 UI runs with 0 screens with issues, 0 swipe traps at 390x844, 0 slow queries.

## Gate2 (crawl)
- 16 crawl runs, 0 findings.
- 0 server errors after seeding and during crawls. V58: 80/80 (all 201).

## Accessibility (Q8, axe, on gate2 with R252 installed)
- 56 screens each at light 1440 px, dark 1440 px and light 390 px (Limits company): 0 rules violated (`q8-r252/`).
- R251 had label-content-name-mismatch on 58 elements; V-92 in R252 closed it.

## Open defects
None from this round.

These are test-server results only; nothing here was checked on the IONOS deployment.
