#!/usr/bin/env python3
"""Q10 secret scan (no rotation). Fails (exit 1) when a file holds a credential.
Prints the file, line and KIND of each finding only; never prints the matched value.

usage:
  secret-scan.py                 scan the files git tracks in the current repository (CI, every push)
  secret-scan.py <dir> [--git]   scan a directory, e.g. an unpacked release package; --git: only files git tracks there
  secret-scan.py <file>...       scan the given files
Allow a deliberate example line (documentation of a fake value) by putting `secret-scan: allow` on it.
"""
import math, os, re, subprocess, sys
from collections import Counter

RULES = [
    ('test-server password', re.compile(rb"[A-Za-z0-9]+![A-Za-z0-9]+#20\d\dpw")),
    ('mail helper password', re.compile(rb"okleV9[A-Za-z0-9]{6,}")),
    ('private key', re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----')),
    ('Cloudflare Turnstile secret', re.compile(rb'\b0x4AAAAAAA[A-Za-z0-9_-]{10,}')),
    ('GitHub token', re.compile(rb'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}')),
    ('AWS access key', re.compile(rb'\bAKIA[0-9A-Z]{16}\b')),
    ('Stripe live key', re.compile(rb'\b[sr]k_live_[A-Za-z0-9]{16,}')),
    ('Anthropic/OpenAI key', re.compile(rb'\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}')),
    ('Slack token', re.compile(rb'\bxox[abposr]-[A-Za-z0-9-]{10,}')),
    ('password assignment', re.compile(rb"""(?i)\b(?:db_?pass(?:word)?|smtp_?pass(?:word)?|mysql_pwd|password)\s*[:=]\s*['"](?![$%{<])(?=[^'"\s]*[0-9!#@$%^&*])[^'"\s]{10,}['"]""")),
    ('config secret assignment', re.compile(rb"""['"](?:secret|secret_key|password|smtp_password|api_key|setup_key|scheduler_secret)['"]\s*=>\s*['"]([^'"]{12,})['"]""")),
]
# A config value that looks like a placeholder or has low entropy is not a secret.
PLACEHOLDER = re.compile(rb'(?i)change|replace|example|your[_-]|xxx|placeholder|\*\*\*|<|\$|getenv|env\(|dummy|test|sample|fake|redact')
SKIP_DIRS = {'.git', 'node_modules', 'vendor'}
SKIP_EXT = ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.zip', '.woff', '.woff2', '.ttf', '.ico', '.tegh', '.gz')


def entropy(b):
    if not b:
        return 0
    c = Counter(b); n = len(b)
    return -sum(v / n * math.log2(v / n) for v in c.values())


def git_files(root):
    out = subprocess.run(['git', '-C', root, 'ls-files', '-z'], capture_output=True, check=True).stdout.split(b'\0')
    return [os.path.join(root, f.decode()) for f in out if f]


def walk(root):
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP_DIRS]
        for f in fs:
            yield os.path.join(d, f)


def targets(args):
    git = '--git' in args
    paths = [a for a in args if a != '--git']
    if not paths:
        return '.', git_files('.')
    if len(paths) == 1 and os.path.isdir(paths[0]):
        return paths[0], (git_files(paths[0]) if git else list(walk(paths[0])))
    return '.', paths


def scan(root, paths):
    found = scanned = 0
    for p in paths:
        if p.lower().endswith(SKIP_EXT):
            continue
        try:
            if os.path.getsize(p) > 8_000_000:
                continue
            data = open(p, 'rb').read()
        except OSError:
            continue
        if b'\0' in data[:4096]:
            continue
        scanned += 1
        for n, line in enumerate(data.split(b'\n'), 1):
            if b'secret-scan: allow' in line:
                continue
            for kind, rx in RULES:
                m = rx.search(line)
                if not m:
                    continue
                if m.groups() and (PLACEHOLDER.search(m.group(1)) or entropy(m.group(1)) < 3.5):
                    continue
                print(f'{os.path.relpath(p, root)}:{n}: {kind} (value withheld)')
                found += 1
    print(f'secret scan: scanned {scanned} text files, {found} finding(s)')
    return found


if __name__ == '__main__':
    root, paths = targets(sys.argv[1:])
    sys.exit(1 if scan(root, paths) else 0)
