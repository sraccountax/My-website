# P2 (country packs): defects and test gaps

| ID | What happened | Fix | Status |
|---|---|---|---|
| G-31 | The container was restored around 14:38 IST on 27 Dec with an /etc/hosts that had lost the `gate.test` entry, and without the mail helpers. The gate p2a1g and gate2 round p2a1g that had just started reached no server from their API checks (ENOTFOUND from 01-install on; the gate2 seed and crawl ran against nothing). Nothing was counted from that run. | `round-both-resume.sh` now refuses to start unless gate.test resolves, both mail helpers run and both servers answer 200; `run-all.sh` restores the hosts entry before each suite and logs it. The round was restarted as p2g1 on the P2 build (which contains P2a). | Fixed in the test tools |
