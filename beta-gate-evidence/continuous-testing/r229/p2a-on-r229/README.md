# P2a (India edition pack) on R229, first test server, 27 Dec 2026

- Portal: built from `tegh-src/portal` (P2a + V-61 + V-65) with `tools/build_portal.mjs`, token set to 5990-r229-fixes, sha256 bb2837fa…; the R229 package's other files unchanged. Installed on the first test server only, after gate r229d.
- Suites run (`tools/p2a-suites.sh`), 13:25–13:36 IST: 30-guided, 56-r182, 62..75, 76-r198, 80-r210, 84-r214, 88-r217, 92-r229.
- Result: 240 PASS, 0 FAIL, 0 BLOCKED. Each suite's counts equal those of gate r229d on the R229 portal (guided 23, r182 23, in1–in7 10/11/13/14/10/12/7, r189 10, r192–r198 7/7/5/3/7/8/11, r210 10, r214 13, r217 10, r229 6).
- India checks in shared screens: 0 (from 43). 35 Canada checks remain; they move in P2b.
- Not yet done for P2: full gate and gate2 crawl of the P2 milestone build.
