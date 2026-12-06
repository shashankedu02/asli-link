"""Wording signals: each signal has positive cases, negative cases (genuine-style bank messages that must stay
quiet), and the rule that evidence never moves a verdict. Messages here are written for the test, not copied from
real people."""

import json

import pytest

from asli import wording
from asli.checker import Checker, Verdict


def ids(text):
    return [s["id"] for s in wording.analyze(text)]


POSITIVE = {
    "account_block_threat": [
        "Dear customer, your SBI account will be blocked today.",
        "Your account has been suspended due to inactivity",
        "Your UPI will be deactivated",
        "Aapka account band ho jayega, update karein",
    ],
    "kyc_or_pan_update": [
        "Your KYC is pending, update now",
        "Please update your PAN card immediately",
        "Dear user your PAN card will be blocked",
        "kyc update karein warna service band",
        "Complete KYC verification today",
    ],
    "prize_or_refund_lure": [
        "Congratulations! You have won Rs 50000",
        "Income tax refund pending, claim now",
        "Cashback of Rs 500 is waiting for you",
        "Your reward points will expire today",
        "Aapne inaam jeeta hai",
    ],
    "pay_or_act_now": [
        "Verify within 2 hours",
        "Act immediately",
        "This offer expires today",
        "abhi click karein",
    ],
    "asks_for_secret": [
        "Please share your OTP to continue",
        "Enter your card number and CVV",
        "Reply with your PIN",
        "Apna otp bataiye",
    ],
}


@pytest.mark.parametrize("signal,text", [(s, t) for s, texts in POSITIVE.items() for t in texts])
def test_signal_fires(signal, text):
    assert signal in ids(text)


# Messages of the kind banks and offices really send. None of them may trigger any signal.
GENUINE = [
    "Never share your OTP, PIN or password with anyone. -SBI",
    "Do not share your OTP with anyone. OTP is 482913 for txn of Rs 500",
    "Rs 5,000 debited from A/c XX1234 on 05-12-26. If not you, call 1800 1234",
    "Your account statement for November is ready. Login to the bank app to view.",
    "Dear customer, we will never ask for your PIN or CVV.",
    "Your EMI of Rs 4,500 is due on 10 Dec. Please maintain balance.",
    "Your KYC was successfully updated. Thank you.",
    "Bank will never ask you to share OTP, card number or password",
    "Your refund of Rs 200 has been credited to your account ending 4321.",
    "Your FD of Rs 1,00,000 matures on 15 Dec. Visit the branch or app to renew.",
    "OTP kisi se share na kare",
    "The meeting is today at 5",
    "I will pay you in 2 days",
    "",
    "   ",
]


@pytest.mark.parametrize("text", GENUINE)
def test_genuine_messages_stay_quiet(text):
    assert ids(text) == []


def test_negation_only_looks_just_before_the_match():
    far = "Do not worry. " + "x " * 40 + "Please share your OTP now"
    assert "asks_for_secret" in ids(far)


def test_snippets_are_short_and_capped():
    out = wording.analyze("urgent! immediately! within 2 hours! expires today! last chance! " * 5)
    assert out and all(len(snip) <= wording.MAX_SNIPPET_CHARS for s in out for snip in s["matched"])
    assert all(len(s["matched"]) <= wording.MAX_SNIPPETS_PER_SIGNAL for s in out)


def test_does_not_run_on_link_text():
    # The brand-style words inside the URL are not message wording.
    result = Checker().check_message("See https://example.com/urgent-kyc-update-immediately")
    assert result.wording == []


SCAMMY = "Dear customer your SBI account will be blocked today. Update KYC immediately: https://sbi-kyc.top"


@pytest.mark.parametrize(
    "text",
    [
        SCAMMY,
        "Update KYC: https://sbi.bank.in/kyc",
        "Your account will be blocked, visit https://sbi.bank.in",
        "Win cashback refund pending claim https://unknown-site.example",
        "Share your OTP at https://bit.ly/abc",
    ],
)
def test_wording_never_changes_the_verdict(text, monkeypatch):
    with_words = Checker().check_message(text)
    monkeypatch.setattr(wording, "analyze", lambda prose, rules=None: [])
    without_words = Checker().check_message(text)
    assert with_words.verdict == without_words.verdict
    assert with_words.headline == without_words.headline
    assert [r.to_dict() for r in with_words.links] == [r.to_dict() for r in without_words.links]


def test_wording_cannot_make_an_unknown_link_safe_or_official():
    result = Checker().check_message("Never share your OTP. Details: https://unknown-site.example/a")
    assert result.verdict == Verdict.NOT_RECOGNISED
    assert result.wording == []


def test_official_link_with_pressure_wording_stays_official_and_shows_evidence():
    result = Checker().check_message("Your KYC is pending, update immediately: https://sbi.bank.in/kyc")
    assert result.verdict == Verdict.OFFICIAL
    assert {"kyc_or_pan_update", "pay_or_act_now"} <= {s["id"] for s in result.wording}


def test_wording_present_even_with_no_link():
    result = Checker().check_message("Your account will be blocked today")
    assert result.verdict is None
    assert [s["id"] for s in result.wording] == ["account_block_threat"]


def test_payload_includes_wording():
    assert "wording" in Checker().check_message("hello").to_dict()


def test_rules_file_is_well_formed():
    raw = json.loads(wording.DEFAULT_RULES_PATH.read_text(encoding="utf-8"))
    sids = [s["id"] for s in raw["signals"]]
    assert len(sids) == len(set(sids))
    for s in raw["signals"]:
        assert s["label"] and s["explanation"] and s["patterns"]
        assert all(p.isascii() for p in s["patterns"]), "rules must be ASCII so Python and JS agree"


def test_broken_rules_fail_closed(tmp_path):
    bad = tmp_path / "signals.json"
    bad.write_text('{"version": "x", "negation": "(", "negation_window": 5, "signals": []}')
    with pytest.raises(wording.WordingRulesError):
        wording.load_rules(bad)
    missing = tmp_path / "nope.json"
    with pytest.raises(wording.WordingRulesError):
        wording.load_rules(missing)
