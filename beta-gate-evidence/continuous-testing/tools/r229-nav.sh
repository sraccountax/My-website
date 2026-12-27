#!/bin/bash
# R229 V-61 check: Back, Forward and refresh for an India company with the R229 portal file served to the browser.
cd /srv/gate/t && . ./clock.env && export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs"
export KEYS=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad/p1-route-keys.json OLD_FILE=/tmp/claude-0/-home-user-My-website/834fb1bf-17e8-5e8f-899f-8d592ddf4b34/scratchpad/r229/portal-notoken.js CO=company_6bb489e8ecc1e28fbccb22eb6da11f39
OLD=1 OUT=/srv/gate/p2a/nav-r229-in.json timeout 3600 node p1-nav.mjs > /srv/gate/p2a/nav-r229-in.log 2>&1; echo "R229 in rc=$?" >> /srv/gate/p2a/nav-r229-in.log
