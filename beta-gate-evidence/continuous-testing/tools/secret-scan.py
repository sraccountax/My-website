#!/usr/bin/env python3
"""Q10 secret scan: fail if a committed file holds a credential. Scans the files git tracks (or the paths given).
Prints the file, line and kind, never the matched value. Exit code 1 when anything is found.
usage: secret-scan.py [path...]
Allow a deliberate example line by putting `secret-scan: allow` on it (for documentation of a fake value).
"""
import re, subprocess, sys

RULES = [
    ('test-server password', re.compile(r"[A-Za-z0-9]+![A-Za-z0-9]+#20\d\dpw")),
    ('private key', re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----")),
    ('Cloudflare Turnstile secret', re.compile(r"\b0x4AAAAAAA[A-Za-z0-9_-]{10,}")),
    ('GitHub token', re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}")),
    ('AWS access key', re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ('Stripe live key', re.compile(r"\b[sr]k_live_[A-Za-z0-9]{20,}")),
    ('Anthropic/OpenAI key', re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{30,}")),
    ('Slack token', re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ('mail helper password', re.compile(r"okleV9[A-Za-z0-9]{6,}")),
    ('password assignment', re.compile(r"""(?i)\b(?:db_?pass(?:word)?|smtp_?pass(?:word)?|mysql_pwd|password)\s*[:=]\s*['"](?![$%{<])(?=[^'"\s]*[0-9!#@$%^&*])[^'"\s]{10,}['"]""")),
]
SKIP_EXT = ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.zip', '.woff', '.woff2', '.ttf', '.ico', '.tegh', '.gz')


def files(paths):
    if paths:
        return paths
    return subprocess.run(['git', 'ls-files'], capture_output=True, text=True, check=True).stdout.splitlines()


def main(paths):
    found = 0
    for f in files(paths):
        if f.lower().endswith(SKIP_EXT):
            continue
        try:
            lines = open(f, encoding='utf-8', errors='strict').read().splitlines()
        except (UnicodeDecodeError, OSError):
            continue
        for n, line in enumerate(lines, 1):
            if 'secret-scan: allow' in line:
                continue
            for kind, rx in RULES:
                if rx.search(line):
                    found += 1
                    print(f'{f}:{n}: {kind}')
    print(f'secret scan: {found} finding(s)')
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
