#!/bin/bash
# P2a fast check: Back, Forward and refresh on every route, R228 (installed) against the P2a portal file (served to the browser), for a Canadian and an India-edition company.
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
export KEYS=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad/p1-route-keys.json OLD_FILE=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad/p2/pkg/assets/tegh-portal-v5990.js
for c in ca:company_b1eee97cc0062f3287890f81c9f5a30f in:company_6bb489e8ecc1e28fbccb22eb6da11f39; do k=${c%%:*}; export CO=${c#*:}
  OUT=/srv/gate/p2a/nav-r228-$k.json timeout 3600 node p1-nav.mjs > /srv/gate/p2a/nav-r228-$k.log 2>&1; echo "R228 $k rc=$?" >> /srv/gate/p2a/nav-r228-$k.log
  OLD=1 OUT=/srv/gate/p2a/nav-p2a-$k.json timeout 3600 node p1-nav.mjs > /srv/gate/p2a/nav-p2a-$k.log 2>&1; echo "P2a $k rc=$?" >> /srv/gate/p2a/nav-p2a-$k.log
done
echo NAV-DONE > /srv/gate/p2a/nav.done
