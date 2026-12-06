# Evidence report (a lead for takedown, not proof)

For a link with **impersonation signals**, the page offers two buttons: *Download report (JSON)* and *Open printable report* (use the
browser's Print, Save as PDF). Built by `asli/report.py` (Python) and `web/report.js` (what the page runs). Nothing is sent anywhere.

## What is in it
Timestamp (UTC), registry version, the address as `scheme://host`, the registrable domain, the verdict and headline, the organisations the
message named, each signal's id and message, the **labels** of any wording notes, a plain statement that it is a lead and not proof, where to
report, and a list of what was left out.

## What is left out, on purpose
The message text; the wording quotes (they are the user's own words); the link's path, query and fragment (a query can carry the sender's
tokens or the user's details); screenshots or page content (the suspect site is never opened).

## How it is tested
- `tests/report_vectors.json` (8 cases from `scripts/make_report_vectors.py`) must be reproduced exactly by Python (`tests/test_report.py`) and
  JavaScript (`tests/js/report.test.mjs`).
- A planted token (`?token=SECRET123#frag`), the message wording and the path must not appear in the report.
- Reports are refused for official, not-recognised and shortened links; the printable page escapes all fields and has no scripts, images or external files.
- Real browser: the buttons appear only on flagged links, the download is the expected JSON, and nothing but `blob:` URLs is requested.

## Where to report (checked 6 Dec 2026, re-check before relying on it)
- **Sanchar Saathi, Chakshu** (sancharsaathi.gov.in): the government page for suspected fraud received by call, SMS or WhatsApp. The bank HDFC's
  own notice describes it as covering communication from the last 30 days.
- **National Cyber Crime Reporting Portal** (cybercrime.gov.in) and the **1930** helpline: for fraud that has already happened (money lost).
- The imitated organisation's own fraud contact, found through its official app or site, not through the message.

Checked against the Sanchar Saathi page and its published advisories; I did not submit a report to any of them.

## Limits
- The verdict can be wrong. A report on a legitimate site would be unfair to it, which is why the wording is "lead, not proof" and a person
  should confirm. The checker cannot see the page, who registered it, or when.
- Only the first signals the checker found are listed; a report is not a forensic record.
- The timestamp is the device's clock. The report is unsigned, so it can be edited after download.
- The PDF is made by the browser's print dialog; there is no server-side PDF. Tested in headless Chrome only (not on a phone or other browsers),
  and not under the production server's Content-Security-Policy.
- Reporting channels and their rules change; a human should check the current page.
