# Q10: secret check (no rotation)

29 Dec 2026, IST. Owner rule: "Do not rotate existing secrets until you establish whether they encrypt stored data."
Nothing was rotated, and no secret value was read into this report or any log.

Evidence comes from three sources, kept separate:
- **Source review:** tegh-src/server/api.
- **Automated scan:** the repository, its full git history and the R239 package.
- **Local test servers:** gate, gate2, demo and the upgrade site. Nothing was checked on IONOS.

## 1. Secrets the app reads (all from the private config file, outside the web root)
| Setting | What it protects | Encrypts or signs stored data? | Safe to rotate? |
|---|---|---|---|
| `app.secret` | AES-256-GCM key (derived per purpose) for **MFA authenticator secrets** (mfa_r164), **payroll SIN/identity numbers** (payroll.php), the **invitation outbox** (invitations_v5980) and **invoice-intelligence evidence snippets** (invoice_intel_r170). It's also the HMAC key that signs **backups** (backup.php) and payroll evidence, hashes **session, reset, invitation and MFA tokens** (`secret_hash`) and signs bank-category tokens. | **Yes**, and heavily | **No.** Rotating it would make every stored MFA secret, SIN, pending invitation and evidence snippet undecryptable, invalidate every session and token, and fail signature checks on existing backups. Rotation needs a re-encryption migration first (not built; not planned). |
| `db.password` | Database login | No | Yes: change it in MariaDB and in config together. |
| `mail.smtp_password` | Outgoing mail | No | Yes: change it at the mail provider and in config. |
| `captcha.secret_key` | Turnstile server check | No | Yes: in the Cloudflare dashboard and in config. |
| `openai.api_key` | AI features (optional) | No | Yes. |
| `app.setup_key` | First-time install only | No | Yes. Not needed after install. |
| `native_agent.scheduler_secret`, `qa_guardian.scheduler_secret` | Authenticate the cron callers | No | Yes: update the cron command lines at the same time. |

The app already refuses to start when `app.secret` is shorter than 48 characters or still says REPLACE_WITH (bootstrap.php `config()`).
The monitoring sweep records only keyed hashes of security settings, never their values (monitoring_r164, R164).

## 2. Leaked secret values (tools/secret-scan.py; it prints only the file, line and kind)
| Scope | Result |
|---|---|
| Repository, all 4,134 tracked text files | 0 findings |
| Full git history (627 commits) | 2 pattern hits, both inside base64 data embedded in an OCR WebAssembly file (commit 44cab22, tegh-native-ocr). Not keys. |
| R239 package, 443 text files | 0 findings |
| Positive control (synthetic random key, sk- key, private-key header) | 4 of 4 detected |

## 3. File permissions and web exposure (local test servers)
- Over HTTP, `config.php` is outside the web root (404). `/api/*.php` internals, `/storage/`, `/release/` and `.htaccess` all answer 403.
- The app writes its incident log, deletion register and monitoring state as 600. The config file itself is created by the operator, and until now nothing checked it.
  - On the test servers, gate was 640, but gate2, demo and upg were 644 (readable by every account), from my own reset scripts.
  - Now all four are 640, and the scripts set 640.
- **New (R240), in monitoring_r164 `tegh_monitor_check_secrets`:** each monitoring sweep reads the config file's mode.
  - It alerts the operator (email plus a system incident) when the file is readable or writable by every account, or writable by the group.
  - It alerts once when the finding appears, not every sweep. It never changes the file or a secret.
  - The alert tells the operator to chmod 600/640 and not to change app.secret.
- **Gate test MO-11** (36-monitor.mjs) passed on the gate with the R240 files:
  - 644 → exactly one alert naming the mode;
  - 0 of 4 config secret values in the mail;
  - no repeat on the next sweep, and quiet after restoring 640.
  - All 10 earlier monitor checks still pass.

## 4. For IONOS (not checked; needs staging access)
- Confirm that `sr-accountax-private/config.php` is 600 or 640 and sits outside the web root.
- Confirm that the monitoring sweep (cron or the request fallback) reports no `secret_exposure`.
