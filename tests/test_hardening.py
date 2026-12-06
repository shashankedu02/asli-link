"""Hardening: hostile and random input must never crash the checker, hang it, or produce a 'safe' answer.

The fuzz inputs are generated from a fixed seed so a failure can be reproduced. They are made of the fragments an
attacker would use (userinfo tricks, homoglyphs, zero-width characters, punycode, huge labels, bracket and dot floods),
joined at random. This is evidence the code survives that input, not a proof that no input can break it.
"""

import random
import sys
import time
from pathlib import Path

import pytest

from asli.checker import Checker, Verdict
from asli.urls import MAX_LINKS, MAX_TEXT_CHARS, LinkError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from fuzz_inputs import random_text  # noqa: E402  (shared with scripts/make_vectors.py)


@pytest.fixture(scope="module")
def checker():
    return Checker()


def run(checker, text):
    """Return the result, or None if the text was refused with the documented LinkError."""
    try:
        return checker.check_message(text)
    except LinkError:
        return None


def test_fuzz_never_crashes_never_says_safe(checker):
    rng = random.Random(20261206)
    refused = checked = 0
    for _ in range(4000):
        text = random_text(rng)
        result = run(checker, text)  # any other exception fails the test
        if result is None:
            refused += 1
            continue
        checked += 1
        assert len(result.links) <= MAX_LINKS
        data = result.to_dict()
        assert "safe" not in (data["verdict"] or "").replace("not_recognised", "")
        for link in result.links:
            assert link.verdict in set(Verdict)
        # An official verdict is only ever reached through a registry entry.
        for link in result.links:
            if link.verdict is Verdict.OFFICIAL:
                assert link.official_for, text
    assert checked > 1500, (checked, refused)


def test_fuzz_every_call_is_fast(checker):
    rng = random.Random(7)
    slowest = 0.0
    for _ in range(1500):
        text = random_text(rng)
        start = time.perf_counter()
        run(checker, text)
        slowest = max(slowest, time.perf_counter() - start)
    assert slowest < 0.25, f"slowest call took {slowest:.3f}s"


PATHOLOGICAL = {
    "dot flood": "http://" + "." * 4000 + "com",
    "label flood": "http://" + ".".join(["a" * 63] * 60) + ".com",
    "single huge label": "http://" + "a" * 4900 + ".com",
    "at flood": "http://" + "@" * 4000 + "sbi.bank.in",
    "bracket flood": "http://" + "[" * 2000 + "]" * 2000,
    "slash flood": "http://sbi.bank.in" + "/" * 4900,
    "percent flood": "http://sbi.bank.in/" + "%" * 4900,
    "colon flood": "http://a.com" + ":" * 4900,
    "punycode flood": "http://" + "xn--" * 1200 + ".com",
    "zero width flood": "http://sbi​.bank.in" + "​" * 4900,
    "many links": " ".join(f"http://a{i}.example.com/x" for i in range(400))[:MAX_TEXT_CHARS],
    "repeated scheme": "http://" * 700,
    "dots and dashes": "http://" + "a-" * 2000 + ".com",
    "keyword soup": ("your account will be blocked, share OTP now, KYC pending. " * 90)[: MAX_TEXT_CHARS - 20]
    + " http://sbi.bank.in",
    "negation soup": ("never share never share never " * 160)[:MAX_TEXT_CHARS],
}


@pytest.mark.parametrize("name", sorted(PATHOLOGICAL))
def test_pathological_inputs_finish_quickly(checker, name):
    text = PATHOLOGICAL[name]
    assert len(text) <= MAX_TEXT_CHARS
    start = time.perf_counter()
    run(checker, text)
    assert time.perf_counter() - start < 1.0


def test_text_over_the_cap_is_refused_not_processed(checker):
    with pytest.raises(LinkError):
        checker.check_message("a" * (MAX_TEXT_CHARS + 1))


def test_link_count_is_capped(checker):
    text = " ".join(f"http://host{i}.example.com" for i in range(MAX_LINKS * 3))
    result = checker.check_message(text)
    assert len(result.links) == MAX_LINKS


@pytest.mark.parametrize(
    ("text", "must_not_be_official"),
    [
        ("http://sbi.bank.in@evil.example.com/", True),
        ("http://sbi.bank.in.evil.example.com/", True),
        ("http://sbi​.bank.in.evil.example.com/", True),
        ("http://evil.example.com/sbi.bank.in", True),
        ("http://evil.example.com?u=http://sbi.bank.in", True),
        ("http://evil.example.com#@sbi.bank.in", True),
        ("http://sbi.bank.in\\@evil.example.com", True),
        ("http://sbi%2ebank%2ein.evil.example.com", True),
        ("http://sbi.bank.in．evil.example.com", True),
        ("http://sbi.bank.in:80@evil.example.com", True),
        ("http://[sbi.bank.in]", True),
        ("http://0x7f000001/sbi.bank.in", True),
    ],
)
def test_known_tricks_never_come_back_official(checker, text, must_not_be_official):
    result = run(checker, text)
    if result is None:  # refusing to parse is an acceptable, safe outcome
        return
    for link in result.links:
        assert (link.verdict is not Verdict.OFFICIAL) == must_not_be_official, (
            text,
            link.verdict,
            link.host if hasattr(link, "host") else "",
        )


def test_homoglyph_in_bank_namespace_is_not_credited_to_the_real_bank(checker):
    """A look-alike label under .bank.in is a different name: the namespace is restricted, but it is not SBI."""
    result = checker.check_message("http://\u0455bi.bank.in")
    link = result.links[0]
    assert link.registrable == "xn--bi-doc.bank.in"
    assert link.official_for != "sbi"
