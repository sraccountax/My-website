# P6 (Q1): exact check of tax_code_compute (100,000 seeded cases). Inclusive net = amount x 100000 / (100000 + total rate),
# rounded half away from zero; tax = amount - net; exclusive parts = amount x rate / 100000 rounded half away from zero.
# The parts must add up to the tax and net + tax = gross. usage: python3 tegh-src/server/tests/tax-code-compute-exact.py
import subprocess, sys, os
here = os.path.dirname(os.path.abspath(__file__))
def rh(n, d):
    s = -1 if n < 0 else 1; q, r = divmod(abs(n), d); return s * (q + (1 if 2 * r >= d else 0))
out = subprocess.run(['php', os.path.join(here, 'tax-code-compute.test.php'), '--print'], capture_output=True, text=True, check=True).stdout.split('\n')
bad = []; inv = []; n = 0
for line in out:
    if not line.strip(): continue
    mode, a, rates, net, tax, gross, parts = line.split(); a, net, tax, gross = int(a), int(net), int(tax), int(gross)
    rates = [int(x) for x in rates.split(',')]; parts = [int(x) for x in parts.split(',')] if parts else []; total = sum(rates); n += 1
    if total == 0: continue
    if mode == 'inclusive':
        wn = rh(a * 100000, 100000 + total)
        if (net, tax, gross) != (wn, a - wn, a): bad.append((mode, a, rates, (net, tax, gross), (wn, a - wn, a)))
    else:
        wp = [rh(a * r, 100000) for r in rates]
        if parts != wp or tax != sum(wp) or gross != a + sum(wp): bad.append((mode, a, rates, parts, wp))
    if sum(parts) != tax or net + tax != gross: inv.append((mode, a, rates))
print(f'{n} tax-code calculations checked: {len(bad)} differ from exact arithmetic, {len(inv)} break the totals')
for b in bad[:6]: print('  ', b)
sys.exit(1 if bad or inv else 0)
