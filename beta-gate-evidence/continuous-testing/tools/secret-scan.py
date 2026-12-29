#!/usr/bin/env python3
"""Q10 secret scan (no rotation). Usage: secret-scan.py <dir> [--git]
Reports file:line and the KIND of finding only; never prints the matched value."""
import os, re, sys, subprocess, math
PATS = {
 'private-key-block': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----'),
 'openai-key': re.compile(rb'\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}'),
 'github-token': re.compile(rb'\bgh[pousr]_[A-Za-z0-9]{30,}'),
 'aws-key': re.compile(rb'\bAKIA[0-9A-Z]{16}\b'),
 'slack-token': re.compile(rb'\bxox[abposr]-[A-Za-z0-9-]{10,}'),
 'turnstile-secret': re.compile(rb'\b0x4AAAAAAA[A-Za-z0-9_-]{20,}'),
 'stripe-key': re.compile(rb'\b[rs]k_live_[A-Za-z0-9]{16,}'),
 'config-assignment': re.compile(rb"""['"](?:secret|secret_key|password|smtp_password|api_key|setup_key|scheduler_secret)['"]\s*=>\s*['"]([^'"]{12,})['"]"""),
}
PLACEHOLDER = re.compile(rb'(?i)change|replace|example|your[_-]|xxx|placeholder|\*\*\*|<|\$|getenv|env\(|dummy|test|sample|fake|redact')
SKIP_DIRS = {'.git', 'node_modules', 'vendor'}
def entropy(b):
    if not b: return 0
    from collections import Counter
    c = Counter(b); n = len(b); return -sum(v/n*math.log2(v/n) for v in c.values())
def files(root, git):
    if git:
        out = subprocess.run(['git', '-C', root, 'ls-files', '-z'], capture_output=True).stdout.split(b'\0')
        for f in out:
            if f: yield os.path.join(root, f.decode())
    else:
        for d, ds, fs in os.walk(root):
            ds[:] = [x for x in ds if x not in SKIP_DIRS]
            for f in fs: yield os.path.join(d, f)
root = sys.argv[1]; git = '--git' in sys.argv
found = 0; scanned = 0
for p in files(root, git):
    try:
        if os.path.getsize(p) > 8_000_000: continue
        data = open(p, 'rb').read()
    except OSError: continue
    if b'\0' in data[:4096]: continue
    scanned += 1
    for kind, rx in PATS.items():
        for m in rx.finditer(data):
            val = m.group(1) if m.groups() else m.group(0)
            if kind == 'config-assignment' and (PLACEHOLDER.search(val) or entropy(val) < 3.5): continue
            if kind == 'private-key-block' and re.search(rb'(?i)(test|fixture|example)', p.encode()): pass
            line = data.count(b'\n', 0, m.start()) + 1
            print(f'{os.path.relpath(p, root)}:{line}: {kind} (value withheld)'); found += 1
print(f'scanned {scanned} text files, {found} finding(s)')
