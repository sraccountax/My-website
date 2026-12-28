# P6 (Q1): exact check of convert_to_base_cents on 200,000 seeded random cases printed by fx-convert.test.php --print.
# Exact: round half away from zero of amount x rate / 10^6. usage: python3 tegh-src/server/tests/fx-convert-exact.py
import subprocess, sys, os
here = os.path.dirname(os.path.abspath(__file__))
out = subprocess.run(['php', os.path.join(here, 'fx-convert.test.php'), '--print'], capture_output=True, text=True, check=True).stdout.split('\n')
bad = []; n = 0; refused = 0
for line in out:
    if not line.strip(): continue
    a, r, got = line.split(); a = int(a); r = int(r)
    p = a * r; q, rem = divmod(abs(p), 1_000_000); q += 1 if rem * 2 >= 1_000_000 else 0; want = q if p >= 0 else -q
    if want == 0 or abs(want) > 100_000_000_000:
        continue
    n += 1
    if got == 'refused': refused += 1; bad.append((a, r, got, want)); continue
    if int(got) != want: bad.append((a, r, int(got), want))
print(f'{n} conversions checked, {len(bad)} differ from exact arithmetic ({refused} refused)')
for b in bad[:8]: print('  amount %d cents x rate %d micros: got %s, exact %d' % b)
sys.exit(1 if bad else 0)
