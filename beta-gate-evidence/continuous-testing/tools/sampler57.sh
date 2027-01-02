#!/bin/bash
# V-57 sampler: every second, real UTC time, InnoDB history list length, oldest open transaction, and queries running 2 s or more.
while true; do
  t=$(date -u +%T)
  h=$(mysql -e 'SHOW ENGINE INNODB STATUS\G' 2>/dev/null | grep -o 'History list length [0-9]*' | grep -o '[0-9]*$')
  o=$(mysql -N -e "SELECT CONCAT(trx_mysql_thread_id,'/',TIMESTAMPDIFF(SECOND,trx_started,NOW()),'s/',trx_state,'/',IFNULL(LEFT(REPLACE(trx_query,'\n',' '),70),'idle')) FROM information_schema.innodb_trx ORDER BY trx_started LIMIT 1" 2>/dev/null)
  echo "$t HLL=$h OLDEST=$o"
  mysql -N -e "SELECT id,user,time,state,LEFT(REPLACE(info,'\n',' '),120) FROM information_schema.processlist WHERE command<>'Sleep' AND info IS NOT NULL AND info NOT LIKE '%processlist%' AND info NOT LIKE '%innodb_trx%' AND time>=2" 2>/dev/null | sed "s/^/$t Q /"
  sleep 1
done
