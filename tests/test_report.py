import json
from pathlib import Path

import pytest

from asli.checker import Checker
from asli.report import STATEMENT, ReportError, build_report

VECTORS = json.loads((Path(__file__).parent / "report_vectors.json").read_text(encoding="utf-8"))
CHECKER = Checker()
SPOOF = "SBI KYC expiring click http://sbi-kyc.example.com/login?token=SECRET123#frag now"


def report():
    return build_report(CHECKER.check_message(SPOOF), 0, VECTORS["created_at"])


def test_every_vector_reproduces():
    for case in VECTORS["cases"]:
        result = CHECKER.check_message(case["text"])
        try:
            actual = {"report": build_report(result, case["index"], VECTORS["created_at"])}
        except ReportError as error:
            actual = {"error": str(error)}
        assert actual == {k: case[k] for k in actual}, case["text"]


def test_deterministic():
    assert report() == report()


def test_says_lead_not_proof():
    assert "lead, not proof" in STATEMENT
    assert report()["statement"] == STATEMENT


def test_no_message_text_query_or_quotes_leak():
    text = json.dumps(report())
    for leaked in ("SECRET123", "token=", "#frag", "KYC expiring", "/login", "click"):
        assert leaked not in text
    assert report()["address"] == "http://sbi-kyc.example.com"


def test_only_for_impersonation_links():
    for message in ("https://example.org/page", "https://www.onlinesbi.sbi/", "http://bit.ly/abc123"):
        with pytest.raises(ReportError):
            build_report(CHECKER.check_message(message), 0, "2026-12-06T00:00:00Z")


def test_bad_index():
    with pytest.raises(ReportError):
        build_report(CHECKER.check_message(SPOOF), 5, "2026-12-06T00:00:00Z")


def test_wording_is_labels_only():
    assert report()["wording_notes"] == ["KYC, PAN or Aadhaar update demand"]
