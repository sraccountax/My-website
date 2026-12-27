# Q10: test passwords moved out of committed files; secret scan

- 297 committed tool files (295 `.mjs`, 2 `.sh`) held 17 synthetic passwords for the local test servers. Each literal is now an environment variable (`process.env.GATE_OWNER_PW`, `"$GATE_OWNER_PW"`, …; one leak check builds its regex from the variable). Rewritten with `tools/q10-move-test-passwords.py`; all 295 scripts pass `node --check`, both shell scripts `bash -n`.
- Variable names: `tools/test-creds.example.env`. The values are in `/srv/gate/t/test-creds.env` on the test machine (mode 600, not committed).
- `tools/secret-scan.py` checks every tracked file for test-server passwords, private keys, the Turnstile secret, GitHub/AWS/Stripe/Slack/API keys, the mail-helper password and password assignments; it prints file, line and kind, never the value. Result: 0 findings (one deliberately wrong password in the failed sign-in check is marked `secret-scan: allow`). It runs on every push (`.github/workflows/secret-scan.yml`).
- Not changed: git history still holds the old synthetic values. They only open the local test servers (gate.test), not IONOS staging or production. History is not rewritten (no force-push on this branch).
- Pending: the live copies in /srv/gate/t are rewritten once the running gate p2g2 has finished, with mfa-preload.mjs and the runners loading test-creds.env; then a check run.
