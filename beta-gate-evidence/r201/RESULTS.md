# R201: Group & Intercompany removed: results

Package: `Tegh-5_9_9-Build-5990-Schema-46-Sites-R117-Hotfix-R201-PRIVATE-BETA.zip`, SHA-256 `7c5fb2592bcb80643b54bb558abf5665135e6ce113ea90657c3187c125b44540`, 459 files. Release token `5990-r201-simple`. Source commit `c224add`, manifests `f96880f`.

Nothing was deployed to IONOS or books-test, and no existing company was changed.

## What was checked, and where
| Check | Where | Result |
|---|---|---|
| Suite 78-r200, which checks that the feature is gone (every `group/` route answers 404 and creates no tables; no menu item or sections for a person with two companies; no page errors) | Gate host, with the same code installed, before the ZIP was built | 2/2 PASS |
| `sha256sum -c FILE-MANIFEST.sha256` on the extracted package | This container | All 458 entries OK |
| `php -l` on every PHP file, `node --check` on every JS file | This container | No errors |
| Every file compared with the R199 package source (`145fc08`) | Git | See below |

**Comparison with R199.** Every code file is byte-for-byte identical to R199. That covers every PHP, JS and CSS file, and also `app.html`, `.htaccess`, `tegh-gate-v5990.js` and `tegh-preflight-v5990.js` once the release token is set aside. The only other differences are documents: the change notes, the deployment notes and the manifests.

## Not done
- **The full regression has not been run on this exact ZIP.**
- **Why:** the container was replaced, and the gate host (`/srv/gate`: database, web server, TLS keys, test clock) went with it.
- **What stands in for it:** R199's code, which this ZIP repeats exactly, passed its full gate on the R199 ZIP (`beta-gate-evidence/r199/`).
- **What that does not cover:** it is not a test of this ZIP. Rebuilding the gate host from `beta-gate-evidence/scripts` and the per-release test copies, then running the full gate on this ZIP, is still open.
