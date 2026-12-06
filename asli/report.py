"""A takedown lead built only from a check result: what was found, never proof of fraud.

Deterministic: the same result and timestamp give the same report (mirrored by web/report.js, same vectors).
Left out on purpose: the message text, the matched wording quotes, and the link's path, query and fragment (a query
can carry the sender's own tokens or the user's details). Nothing is fetched; the suspect site is never opened.
Reporting channels were checked against sancharsaathi.gov.in and cybercrime.gov.in on 6 Dec 2026; re-check before relying on them.
"""

from __future__ import annotations

import re

from .checker import MessageResult, Verdict

REPORT_VERSION = 1
STATEMENT = (
    "This report is a lead, not proof of fraud. It lists signals an automatic checker found in the address. "
    "It did not open the site and cannot tell who runs it or what it does. A person should confirm before any action is taken against a site."
)
WHERE_TO_REPORT = [
    {
        "name": "Sanchar Saathi (Chakshu)",
        "url": "https://sancharsaathi.gov.in",
        "for": "a suspected fraud message received by call, SMS or WhatsApp",
    },
    {
        "name": "National Cyber Crime Reporting Portal",
        "url": "https://cybercrime.gov.in",
        "for": "fraud that has already happened (money lost); the helpline is 1930",
    },
    {
        "name": "The organisation being imitated",
        "url": None,
        "for": "its own fraud-reporting contact, found through its official app or website, not through the message",
    },
]
NOT_INCLUDED = [
    "the message text",
    "the wording quotes",
    "the link path, query and fragment",
    "any screenshot or page content of the site",
]
_ORIGIN = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.\-]*://[^/?#]*")


class ReportError(ValueError):
    pass


def build_report(result: MessageResult, index: int, created_at: str) -> dict:
    """`created_at` is passed in (ISO 8601, UTC) so the function stays pure."""
    if not 0 <= index < len(result.links):
        raise ReportError("no such link in the result")
    link = result.links[index]
    if link.verdict is not Verdict.IMPERSONATION:
        raise ReportError("a report is offered only for links with impersonation signals")
    match = _ORIGIN.match(link.link)
    return {
        "report_version": REPORT_VERSION,
        "created_at": created_at,
        "registry_version": result.registry_version,
        "address": match.group(0) if match else link.host,
        "host": link.host,
        "registrable_domain": link.registrable,
        "verdict": link.verdict.value,
        "headline": link.headline,
        "entities_named_in_message": list(result.claims),
        "signals": [{"id": s.id, "message": s.message} for s in link.signals],
        "wording_notes": [w["label"] for w in result.wording],
        "statement": STATEMENT,
        "where_to_report": WHERE_TO_REPORT,
        "not_included": NOT_INCLUDED,
    }
