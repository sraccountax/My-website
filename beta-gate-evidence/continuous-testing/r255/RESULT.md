# Round r255a (2 Jan, 14:18 to 15:51 IST, test servers gate and gate2)

Package `/srv/pkg-r255a/Tegh-test-r255a.zip` (sha256 `39524fcc18993e7dc98f6842216f5ac8d6d693ac1188796b2bb04a9657138da6`,
token 5990-r255a-v96; not shipped). It adds the Stage B V-96 fix (batched imports) and the V-97 fix (opening-balance
line limit).

- Gate: 1,413 PASS, 14 INFO, 0 FAIL; results by area identical to r254c.
- Crawl: 0 findings on 16 setups; 0 server errors; v58 80 of 80 saved (201).
- Import checks on the installed package: see `../stageB/jobs/README.md`, section "Round r255a proof".

Evidence: `gate1-r255a/summary.json`, `gate2-r255a/{round.log, identity.txt, findings/}`.

# Round r255b (2 Jan, 16:05 to 17:38 IST, test servers gate and gate2)

Package `/srv/pkg-r255b/Tegh-test-r255b.zip` (sha256 `7955f5f555c263e2f7c54935d471183ce1c7d6cbd0d23170377a42d89dcbda4e`,
token 5990-r255b-v98; not shipped). It adds the V-98 fix (statement approval and voucher numbering).

- Gate: 1,413 PASS, 14 INFO, 0 FAIL; results by area identical to r255a.
- Crawl: 0 findings on 16 setups; 0 server errors; v58 80 of 80 saved (201). FILE-MANIFEST: all 505 entries OK.
- Load checks on the installed package: see `../stageB/jobs/README.md`, section "Round r255b proof".

Evidence: `gate1-r255b/summary.json`, `gate2-r255b/{round.log, identity.txt, findings/}`.
