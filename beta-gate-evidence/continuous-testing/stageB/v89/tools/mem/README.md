# Memory harness (gate and gate2 test servers, CLI only)

Each script runs the app's own functions against a test-server DB, from a copy of an `api/` folder, so installed
server files are never touched. It reads only.

- `reclass.php <api> <company> <date>`: balance-sheet party reclassification, peak memory and result.
- `ledger.php <api> <company>`: hash of the full AR and AP subledger (items, events, exceptions).
- `dash.php <api> <company> today`: dashboard peak memory and a hash of its output (generatedAt removed).

Run with `SR_ACCOUNTAX_CONFIG=/srv/<server>/sr-accountax-private/config.php php <script> ...`, once with a copy of the
installed `api/` (base) and once with the changed files copied over it (cand).
