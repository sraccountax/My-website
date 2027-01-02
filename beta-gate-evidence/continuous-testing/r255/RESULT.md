# Round r255a (2 Jan, 14:18 to 15:51 IST, test servers gate and gate2)

Package `/srv/pkg-r255a/Tegh-test-r255a.zip` (sha256 `39524fcc18993e7dc98f6842216f5ac8d6d693ac1188796b2bb04a9657138da6`,
token 5990-r255a-v96; not shipped). It adds the Stage B V-96 fix (batched imports) and the V-97 fix (opening-balance
line limit).

- Gate: 1,413 PASS, 14 INFO, 0 FAIL; results by area identical to r254c.
- Crawl: 0 findings on 16 setups; 0 server errors; v58 80 of 80 saved (201).
- Import checks on the installed package: see `../stageB/jobs/README.md`, section "Round r255a proof".

Evidence: `gate1-r255a/summary.json`, `gate2-r255a/{round.log, identity.txt, findings/}`.
