# P6 (Q1): exact check of calculate_tax_components on 200,000 seeded cases (printed by tax-components.test.php --print).
# Exclusive: tax = round half up(amount x rate / 100000) per tax. Inclusive: net = round half up(amount x 100000 /
# (100000 + total rate)), total tax = amount - net, GST/HST = round half up(total tax x g / total rate), PST = the rest.
# Invariant for both: net + GST/HST + PST = gross. usage: python3 tegh-src/server/tests/tax-components-exact.py
import subprocess, sys, os
here = os.path.dirname(os.path.abspath(__file__))
def rh(n, d):  # round half away from zero, n >= 0, d > 0
    q, r = divmod(n, d); return q + (1 if 2 * r >= d else 0)
out = subprocess.run(['php', os.path.join(here, 'tax-components.test.php'), '--print'], capture_output=True, text=True, check=True).stdout.split('\n')
bad = []; inv = []; n = 0
for line in out:
    if not line.strip(): continue
    mode, a, g, p, net, gst, pst, gross = line.split(); a, g, p, net, gst, pst, gross = map(int, (a, g, p, net, gst, pst, gross)); n += 1
    G = g * 10
    if G + p == 0: want = (a, 0, 0, a)
    elif mode == 'exclusive':
        wg, wp = rh(a * G, 100000), rh(a * p, 100000); want = (a, wg, wp, a + wg + wp)
    else:
        wn = rh(a * 100000, 100000 + G + p); t = a - wn; wg = 0 if G == 0 else rh(t * G, G + p); want = (wn, wg, t - wg, a)
    if (net, gst, pst, gross) != want: bad.append((mode, a, g, p, (net, gst, pst, gross), want))
    if net + gst + pst != gross: inv.append((mode, a, g, p))
print(f'{n} tax splits checked: {len(bad)} differ from exact arithmetic, {len(inv)} break net + taxes = gross')
for b in bad[:6]: print('  ', b)
sys.exit(1 if bad or inv else 0)
