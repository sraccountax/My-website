#!/bin/bash
# P2a check: run the India, guided and R2xx suites against the P2a portal on the first test server.
. /srv/gate/t/clock.env; cd /srv/gate/t; export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key
for t in 30-guided 56-r182 62-in1 63-in2 64-r189 65-in3 66-in4 67-in5 68-in6 69-in7 70-r192 71-r193 72-r194 73-r195 74-r196 75-r197 76-r198 80-r210 84-r214 88-r217 92-r229; do
  echo "=== $t"; mysql tegh_gate -e "DELETE FROM invitation_attempts; DELETE FROM login_attempts"
  timeout $([ "$t" = 30-guided ] && echo 1500 || echo 900) node $t.mjs 2>&1 | grep -v "^PASS" | tail -40
done
echo P2A-SUITES-DONE
