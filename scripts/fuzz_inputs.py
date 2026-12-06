"""Seeded hostile-input generator shared by tests/test_hardening.py and scripts/make_vectors.py (one source of fuzz inputs)."""

import random

FRAGMENTS = [
    "http://",
    "https://",
    "ftp://",
    "javascript:",
    "//",
    "@",
    ":",
    "/",
    "?",
    "#",
    ".",
    "-",
    "_",
    "%",
    "%00",
    "%2e",
    "[",
    "]",
    "::1",
    "0x7f.1",
    "sbi",
    "sbi.bank.in",
    "hdfcbank.com",
    "incometax.gov.in",
    "bank.in",
    "gov.in",
    "xn--",
    "xn--80ak6aa92e.com",
    "xn--a",
    "​",
    "­",
    "﻿",
    "‮",
    "а",
    "с",
    "ο",
    "ı",
    "．",
    "。",
    "․",
    "S̲",
    "\U0001f600",
    "\x00",
    "\n",
    "\t",
    " ",
    "a" * 70,
    "KYC",
    "OTP",
    "Dear customer",
    "your account will be blocked",
    "never share",
    "9999999999",
    "1" * 40,
    "..",
    "...",
    "a.b",
    "\\",
    '"',
    "<",
    ">",
]
ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789.-@:/?#%[]​а"


def random_text(rng: random.Random) -> str:
    parts = []
    for _ in range(rng.randint(1, 14)):
        parts.append(
            rng.choice(FRAGMENTS)
            if rng.random() < 0.75
            else "".join(rng.choice(ALPHABET) for _ in range(rng.randint(1, 30)))
        )
    return rng.choice(["", " ", "\n"]).join(parts)
