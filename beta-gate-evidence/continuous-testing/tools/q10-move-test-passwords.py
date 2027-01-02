#!/usr/bin/env python3
"""Q10: replace the synthetic test-server passwords in tool files with environment variables.

The values live outside the repository in /srv/gate/t/test-creds.env (see test-creds.example.env); the Node preload
(mfa-preload.mjs) and the shell runners load that file. usage: q10-move-test-passwords.py <dir-or-file>... [--dry-run]
Prints one line per changed file and a total; never prints a password.
"""
import os, re, sys

NAMES = {  # literal account label -> variable
    'Gate!Owner': 'GATE_OWNER_PW', 'Gate!Member': 'GATE_MEMBER_PW', 'Gate!Public': 'GATE_PUBLIC_PW',
    'Beta!Tester': 'BETA_TESTER_PW', 'Beta!Reset': 'BETA_RESET_PW', 'Ftux!Owner': 'FTUX_OWNER_PW', 'Demo!Owner': 'DEMO_OWNER_PW',
}
LIT = re.compile(r"(['\"])([A-Za-z0-9]+![A-Za-z0-9]+)#2026pw\1")
REGEX = re.compile(r"/([A-Za-z0-9]+![A-Za-z0-9]+)#2026pw/")


def var(label):
    # an account a test creates for itself, e.g. R148!Invitee -> TEST_PW_R148_INVITEE
    return NAMES.get(label) or 'TEST_PW_' + re.sub(r'[^A-Z0-9]+', '_', label.upper()).strip('_')


def rewrite(path, text):
    if path.endswith(('.mjs', '.js')):
        text = LIT.sub(lambda m: f'process.env.{var(m.group(2))}', text)
        # a leak check written as a regex literal: build the same regex from the variable
        text = REGEX.sub(lambda m: f"new RegExp(String(process.env.{var(m.group(1))}).replace(/[.*+?^${{}}()|[\\]\\\\]/g,'\\\\$&'))", text)
    elif path.endswith('.sh'):
        text = LIT.sub(lambda m: f'"${var(m.group(2))}"', text)
    return text


def main(args):
    dry = '--dry-run' in args
    targets = [a for a in args if a != '--dry-run']
    files = []
    for t in targets:
        if os.path.isdir(t):
            for root, _, names in os.walk(t):
                files += [os.path.join(root, n) for n in names if n.endswith(('.mjs', '.js', '.sh'))]
        else:
            files.append(t)
    changed = 0
    for f in sorted(files):
        try:
            old = open(f, encoding='utf-8').read()
        except (UnicodeDecodeError, OSError):
            continue
        if '#2026pw' not in old:
            continue
        new = rewrite(f, old)
        if '#2026pw' in new:
            print(f'LEFT {f}: a password is still in this file (unhandled form)')
        if new != old:
            changed += 1
            print(('would change ' if dry else 'changed ') + f)
            if not dry:
                open(f, 'w', encoding='utf-8').write(new)
    print(f'{changed} files {"to change" if dry else "changed"}')


if __name__ == '__main__':
    main(sys.argv[1:])
