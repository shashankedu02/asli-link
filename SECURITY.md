# Security

Asli Link checks links and messages in the browser. The checker (`asli/`, `web/asli.js`) is offline: the text you paste is never sent anywhere. The optional API (`server/`) is stateless and stores nothing.

## Report a problem
Open a private security advisory on GitHub ("Security" tab, "Report a vulnerability"), or email shashank.edu02@gmail.com. Please do not file public issues for vulnerabilities. Expect a reply within a week. A wrong verdict on a real bank link is a bug, not a vulnerability: use a normal issue.

## What is protected
- **No tracking, no accounts, no secrets.** Nothing is stored; the web page makes no requests except for its own data files.
- **Browser page**: a strict Content-Security-Policy (scripts from the same origin only, no plugins, no external connections).
- **API**: security headers (CSP, nosniff, no-referrer, frame-ancestors none), input length limits, no file uploads.
- **Dependencies**: pinned in `requirements.txt` (runtime) and `requirements-dev.txt` (tests). Dependabot and `pip-audit` run in CI. FastAPI 0.115.x was replaced because it pinned a Starlette with CVE-2025-62727.
- **Registry data**: every bank domain needs a source and is checked by `scripts/validate_registry.py` in CI.

## Not covered
The verdict is advice, not a guarantee. A new phishing site that is not in the registry may be shown as "cannot confirm", never as "safe".
