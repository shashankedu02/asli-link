"""Writes tests/report_vectors.json: fixed messages, a fixed timestamp, the report Python builds. JS must match exactly."""

import json
from pathlib import Path

from asli.checker import Checker
from asli.report import ReportError, build_report

MESSAGES = [
    "SBI KYC expiring click http://sbi-kyc.example.com/login?token=SECRET123#x now",
    "Dear customer your HDFC account will be blocked https://hdfcbank.in.secure-login.xyz/verify",
    "https://onlinesbl.co.in/netbanking",
    "Visit https://www.onlinesbi.sbi/ for statements",
    "Pay now http://bit.ly/abc123",
    "Hello, see https://example.org/page",
    "Your SBI card: https://account.sbi.bank.in/ and also http://sbi-rewards.top/claim",
]
CREATED = "2026-12-06T12:00:00Z"


def main() -> None:
    checker = Checker()
    cases = []
    for text in MESSAGES:
        result = checker.check_message(text)
        for index in range(len(result.links)):
            try:
                outcome = {"report": build_report(result, index, CREATED)}
            except ReportError as error:
                outcome = {"error": str(error)}
            cases.append({"text": text, "index": index, **outcome})
    Path("tests/report_vectors.json").write_text(
        json.dumps({"created_at": CREATED, "cases": cases}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"{len(cases)} report vectors")


if __name__ == "__main__":
    main()
