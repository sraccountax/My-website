#!/bin/bash
# Assemble the theme file from the generated layer, R203 base and fixes, then copy every changed file to the gate host.
T=$(dirname "$0"); W=$T/../work
python3 $T/gen_theme_overrides.py $W > $T/overrides.css 2>/dev/null && cat $T/overrides.css $T/theme-base.css $T/theme-fixes.css > $W/assets/tegh-theme-r203.css || exit 1
cd $W && for f in $(git diff --name-only HEAD; git ls-files --others --exclude-standard); do cp "$f" "/srv/gate/www/$f"; done; echo "built $(wc -c < assets/tegh-theme-r203.css) bytes; deployed $(git diff --name-only HEAD | wc -l) files"
