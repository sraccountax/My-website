#!/bin/bash
# Stage 4 upgrade test on the upgrade site (gate.test:8443, database tegh_upg). Synthetic data only.
# usage: s4-upgrade.sh <old release: zip path or git:<commit of tegh-app>> <label> <candidate package dir> <out dir>
OLD="$1"; L="$2"; CAND="$3"; OUT="$4"; mkdir -p "$OUT"
pgrep -f "^(/bin/)?bash (/srv/gate/t/)?(gate-run|gate-resume|gate-tail|gate2-round|run-all|crawl-par|e2e/run-e2e)\.sh" >/dev/null && { echo "refused: a round is running"; exit 2; }
cd /srv/gate/t; . ./test-creds.env
export NODE_EXTRA_CA_CERTS=/srv/gate/pki/ca.crt NODE_OPTIONS="--import /srv/gate/t/mfa-preload.mjs" GATE_SETUP_KEY_FILE=/srv/gate/t/.setup-key GATE_ORIGIN=https://gate.test:8443 GATE_DB=tegh_upg
rm -rf /srv/upg/www && mkdir -p /srv/upg/www
case "$OLD" in git:*) (cd /home/user/My-website/tegh-app && git archive "${OLD#git:}" | tar -x -C /srv/upg/www);; *) (cd /srv/upg/www && unzip -qo "$OLD");; esac
rm -rf /srv/upg/sr-accountax-private/storage/*; chown -R www-data:www-data /srv/upg/www /srv/upg/sr-accountax-private
mysql -e "DROP DATABASE IF EXISTS tegh_upg; CREATE DATABASE tegh_upg CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
service php8.3-fpm reload >/dev/null
node 11-upg-seed.mjs > "$OUT/seed.log" 2>&1; echo "seed rc=$? $(grep -c '' "$OUT/seed.log") lines"
mysql tegh_upg -N -e "select a.code,sum(jl.debit_cents)-sum(jl.credit_cents) from journal_lines jl join accounts a on a.id=jl.account_id group by a.code order by 1" > /srv/gate/ev/upg-tb-before.txt; cp /srv/gate/ev/upg-tb-before.txt "$OUT/tb-before.txt"
echo "old schema: $(mysql tegh_upg -N -e "SELECT meta_value FROM app_meta WHERE meta_key='schema_version'" 2>/dev/null) runtime rows before: $(mysql tegh_upg -N -e "SELECT COUNT(*) FROM database_migration_events WHERE migration_id LIKE 'runtime.p6.%'" 2>/dev/null || echo none)"
cp -a "$CAND"/. /srv/upg/www/ && chown -R www-data:www-data /srv/upg/www && service php8.3-fpm reload >/dev/null
node s4-migrate.mjs > "$OUT/migrate.log" 2>&1; cat "$OUT/migrate.log"
mysql tegh_upg -N -e "SELECT state,COUNT(*) FROM database_migration_events WHERE migration_id LIKE 'runtime.p6.%' GROUP BY state" | tr '\n' ' '; echo
node 12-upg-verify.mjs > "$OUT/verify.log" 2>&1; grep -E "^(PASS|FAIL)" "$OUT/verify.log" | cut -c1-150
q="SELECT CONCAT(TABLE_NAME,'.',COLUMN_NAME,' ',COLUMN_TYPE,' ',IS_NULLABLE,' ',IFNULL(COLUMN_DEFAULT,'~')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()"
qi="SELECT CONCAT(TABLE_NAME,' ',INDEX_NAME,' ',GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX),' ',NON_UNIQUE) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() GROUP BY TABLE_NAME,INDEX_NAME,NON_UNIQUE"
mysql tegh_upg -N -e "$q" | LC_ALL=C sort > "$OUT/cols.txt"; mysql tegh_upg -N -e "$qi" | LC_ALL=C sort > "$OUT/indexes.txt"
echo "columns of a fresh candidate install missing after this upgrade: $(LC_ALL=C comm -23 /srv/gate/s4-fresh-cols.txt "$OUT/cols.txt" | tee "$OUT/missing-cols.txt" | wc -l); indexes missing: $(LC_ALL=C comm -23 /srv/gate/s4-fresh-indexes.txt "$OUT/indexes.txt" | tee "$OUT/missing-indexes.txt" | wc -l)"
echo "done $L"
