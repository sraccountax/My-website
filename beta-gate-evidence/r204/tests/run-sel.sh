#!/bin/bash
cd /srv/gate/t; . ./clock.env; export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key
for t in "$@"; do echo "=== $t $(date +%H:%M)"; mysql tegh_gate -e "DELETE FROM login_attempts; DELETE FROM invitation_attempts" 2>/dev/null; timeout 1800 node $t.mjs 2>&1 | grep -v "^PASS" | tail -30; done; echo SEL-DONE
