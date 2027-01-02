#!/bin/bash
# gate2 mail sink (port 2588 -> /srv/gate2/mail). Run after a container restart too.
pgrep -f "smtptls2.py" >/dev/null && exit 0
sed 's/2587/2588/g' /srv/gate/smtptls.py > /srv/gate2/smtptls2.py
U=$(grep -o "'smtp_username' => '[^']*'" /srv/gate/sr-accountax-private/config.php | cut -d"'" -f4)
P=$(grep -o "'smtp_password' => '[^']*'" /srv/gate/sr-accountax-private/config.php | cut -d"'" -f4)
(cd /srv/gate && nohup python3 /srv/gate2/smtptls2.py /srv/gate2/mail pki/srv.crt pki/srv.key "$U" "$P" > /srv/gate2/smtp.log 2>&1 &)
