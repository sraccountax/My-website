# Source this to point the test tools at gate2.
. /srv/gate/t/clock.env 2>/dev/null
export GATE_ORIGIN=https://gate.test:8445 GATE_DB=tegh_gate2 GATE_MAIL_DIR=/srv/gate2/mail GATE_IDS=/srv/gate2/ids.json GATE_LIMITS_DIR=/srv/gate2 \
  GATE_STATIC=/srv/gate2/inventory/static.json GATE_INV_BASE=/srv/gate2/inventory GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key \
  NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
