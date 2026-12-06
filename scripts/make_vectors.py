"""Build tests/vectors.json: the shared conformance file for the Python and JavaScript checkers.

Each vector is an input and the output the *Python* checker gives for it. Both implementations must reproduce
every vector exactly (tests/test_vectors.py and tests/js/vectors.test.mjs). A change to the rules therefore means:
change Python, rerun this script, then make the JavaScript pass again. Inputs come from three places:

  1. the 189 evaluation cases in eval/cases.csv (so the two checkers agree on everything the evaluation covers);
  2. hand-written edge cases (Unicode, punycode, ports, IP addresses, punctuation, userinfo tricks, shorteners);
  3. seeded, deterministic mutations of registry domains (typosquats, hyphen and namespace tricks, homoglyphs).

Run:  python scripts/make_vectors.py          (writes the file)
      python scripts/make_vectors.py --check  (fails if the committed file is stale)
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from asli import lookalike  # noqa: E402
from asli.checker import Checker  # noqa: E402
from asli.psl import load as load_psl  # noqa: E402
from asli.urls import LinkError  # noqa: E402
from scripts.fuzz_inputs import random_text  # noqa: E402

OUT = ROOT / "tests" / "vectors.json"

EDGE_CASES = [
    "",
    "no links in this sentence at all",
    "Rs.500 credited. Call customer.Click here",
    "Visit https://sbi.bank.in/login now",
    "Visit https://SBI.BANK.IN/Login now",
    "https://sbi.bank.in@evil.example/login",
    "http://sbi.bank.in.secure-login.xyz/verify",
    "incometax.gov.in.refund-status.co/claim",
    "https://incometax.gov.in-refund.com",
    "Dear SBI customer, update KYC: https://sbi-yono-kyc.top/login",
    "Your HDFC card is blocked: https://random-shop.in",
    "Your HDFC card is blocked: https://hdfc.bank.in/unblock",
    "bit.ly/3abcdef is your SBI refund",
    "Refund from Income Tax: https://tinyurl.com/xyz",
    "http://192.168.0.1/login",
    "SBI alert http://203.0.113.9:8080/kyc",
    "https://[2001:db8::1]/bank",
    "https://[2001:db8::1]:8443/",
    "https://01.02.03.04/",
    "https://256.1.1.1/x",
    "https://example.com:99999/",
    "https://example.com:/path",
    "https://example.com:abc/",
    "ftp://sbi.bank.in/file",
    "javascript://sbi.bank.in/%0Aalert(1)",
    "https://аxisbank.com",  # Cyrillic a
    "https://xn--xisbank-5nf.com",
    "https://хdfcbank.com",
    "https://hdfcbаnk.com/login",
    "https://ηdfcbank.com",
    "https://münchen.de/path",
    "https://bücher.example/",
    "https://xn--bcher-kva.example/",
    "https://xn--zzz.example/",
    "https://xn--.example/",
    "https://भारत.example",
    "https://डाक.भारत",
    "https://नमस्ते.com",
    "https://日本語.jp/",
    "https://ｓｂｉ.bank.in",  # fullwidth
    "https://sbi.bank.in.",
    "https://sbi..bank.in",
    "https://-sbi.bank.in",
    "https://a.b",
    "https://localhost/",
    "https://sbi",
    "www.sbi-kyc.top, then www.hdfcbnak.com.",
    "(https://icicibank.com/login)",
    "“https://sbi.bank.in”",
    "<https://onlinesbi.sbi>",
    "click https://sbi.bank.in/a?b=c#d https://sbi.bank.in/a?b=c#e",
    "https://sbi.bank.in/a https://sbi.bank.in/a https://hdfc.bank.in/a",
    "https://hdfc-bank-in.com/login",
    "https://sbi-bankin.top",
    "https://nic-in-portal.com",
    "https://rbi.org.in/Scripts/Home.aspx",
    "https://www.rbi.org.in",
    "https://epfindia.gov.in/site_en",
    "Dear PF member, claim at https://epfo-claim.in",
    "Income Tax refund of Rs 4,567: https://incometax-refund.co.in/claim",
    "https://paytm.com https://paytm-kyc.in",
    "https://rn.example.com https://vvv.example.com",
    "https://sbl.co.in/",
    "https://onlinesbi.sbi.evil.xyz/verify-otp",
    "https://kyc-update.verify-refund.top/login",
    "https://UPPER.CASE.EXAMPLE.COM/PATH",
    "https://example.COM/x",
    "mail me at foo@bar.com or file.txt",
    "version 1.2.3 released",
    "e.g. i.e. U.S.A. etc.",
    "SBI https://sbi.bank.in@hdfc.bank.in/",
    "http://user:pass@sbi.bank.in@evil.example/",
    "https://sbi.bank.in​.evil.xyz",
    "https://sbi­.bank.in",
    "x" * 4990 + " https://sbi.bank.in",
    "x" * 5001,
    "https://" + "a" * 70 + ".com",
    "https://" + ".".join(["a"] * 130) + ".com",
    "HDFC Bank: http://hdfcbank.com/netbanking and https://hdfc.bank.in",
    "State Bank of India alert https://sbi.co.in https://sbi.bank.in https://sbl.bank.in",
    "Kotak https://kotak.bank.in https://kotak.com https://k0tak.com",
    "हिन्दी SBI https://sbi-kyc.top अपडेट",
    # wording signals (evidence beside the verdict; see docs/WORDING.md)
    "Dear customer your SBI account will be blocked today. Update KYC immediately: https://sbi-kyc.top",
    "Your KYC is pending, update immediately: https://sbi.bank.in/kyc",
    "Never share your OTP, PIN or password with anyone. https://sbi.bank.in",
    "Do not share your OTP with anyone. Rs 500 debited from A/c XX1234. https://hdfc.bank.in",
    "Congratulations! You have won a cashback of Rs 5000. Claim now: https://rewards-hdfc.top/claim",
    "Aapka account band ho jayega, abhi click karein https://sbi-yono.top",
    "Please share your OTP within 10 minutes https://bit.ly/x1",
    "Your account will be blocked, update PAN card",
    "Your refund of Rs 200 has been credited to your account ending 4321. https://incometax.gov.in",
    "URGENT!!! KYC EXPIRES TODAY - SHARE OTP https://sbi-kyc.top",
    "Never\tshare\nyour   OTP https://x.example",
]

SUFFIXES = [".com", ".in", ".top", ".xyz", ".co.in", ".net", ".online", ".bank.in", ".gov.in"]
MUTATIONS = ("swap", "drop", "dup", "homoglyph", "hyphen", "suffix_trick", "digit")


def mutate(rng: random.Random, domain: str) -> str:
    name = domain.split(".")[0]
    kind = rng.choice(MUTATIONS)
    if kind == "swap" and len(name) > 2:
        i = rng.randrange(len(name) - 1)
        name = name[:i] + name[i + 1] + name[i] + name[i + 2 :]
    elif kind == "drop" and len(name) > 3:
        i = rng.randrange(len(name))
        name = name[:i] + name[i + 1 :]
    elif kind == "dup":
        i = rng.randrange(len(name))
        name = name[:i] + name[i] + name[i:]
    elif kind == "homoglyph":
        table = {"a": "а", "e": "е", "o": "о", "c": "с", "p": "р", "x": "х", "i": "і", "l": "ӏ"}
        options = [i for i, ch in enumerate(name) if ch in table]
        if options:
            i = rng.choice(options)
            name = name[:i] + table[name[i]] + name[i + 1 :]
    elif kind == "hyphen":
        name = rng.choice(
            [f"{name}-kyc", f"{name}-secure", f"my-{name}", f"{name}-verify-account", f"{name}bank-login"]
        )
    elif kind == "digit":
        swaps = {"o": "0", "l": "1", "i": "1", "e": "3", "s": "5"}
        options = [i for i, ch in enumerate(name) if ch in swaps]
        if options:
            i = rng.choice(options)
            name = name[:i] + swaps[name[i]] + name[i + 1 :]
    elif kind == "suffix_trick":
        return rng.choice(
            [f"{domain}.{rng.choice(['login-portal', 'secure-kyc', 'refund-help'])}.top", f"{domain}-verify.com"]
        )
    return name + rng.choice(SUFFIXES)


def build_inputs() -> list[str]:
    checker = Checker()
    inputs: list[str] = []
    with (ROOT / "eval" / "cases.csv").open(encoding="utf-8") as fh:
        inputs += [row["text"] for row in csv.DictReader(fh)]
    inputs += EDGE_CASES
    rng = random.Random(20261126)
    domains = sorted(checker.registry._by_domain)  # noqa: SLF001 - build script, fixed order
    templates = [
        "Dear customer, update KYC: https://{d}/login",
        "{d}/verify",
        "Your account is blocked. Click http://{d}",
        "https://www.{d}/account?id=1",
    ]
    for _ in range(300):
        inputs.append(rng.choice(templates).format(d=mutate(rng, rng.choice(domains))))
    # Hostile random input (fixed seed): Python and JavaScript must agree on these too, including on refusing them.
    fuzz_rng = random.Random(20261207)
    inputs += [random_text(fuzz_rng) for _ in range(250)]
    seen: set[str] = set()
    unique = []
    for text in inputs:
        if text not in seen:
            seen.add(text)
            unique.append(text)
    return unique


def message_vector(checker: Checker, text: str) -> dict:
    try:
        return {"text": text, "result": checker.check_message(text).to_dict()}
    except LinkError:
        return {"text": text, "error": "LinkError"}


def build() -> dict:
    checker = Checker()
    psl = load_psl()
    hosts = [
        "sbi.bank.in",
        "www.sbi.bank.in",
        "a.b.sbi.bank.in",
        "bank.in",
        "gov.in",
        "incometax.gov.in",
        "eportal.incometax.gov.in",
        "example.co.in",
        "a.example.co.in",
        "co.in",
        "sbi.bank.in.secure-login.xyz",
        "foo.bar.ck",
        "www.ck",
        "city.kobe.jp",
        "a.city.kobe.jp",
        "x.blogspot.com",
        "localhost",
        "com",
        "x.unknowntld",
    ]
    labels = [
        "sbi",
        "hdfcbank",
        "hdfc-bank",
        "hdfc_bank",
        "аxis",
        "hdfcbаnk",
        "paypal",
        "rnicrosoft",
        "vvhatsapp",
        "cloudflare",
        "g00gle",
        "pаytm",
        "ɡoogle",
        "ŁÓDŹ",
        "café",
        "ｓｂｉ",
        "कन्नड",
        "ẞ",
        "i̇",
        "áb",
    ]
    pairs = [
        ("sbi", "sbl"),
        ("hdfcbank", "hdfcbnak"),
        ("icicibank", "icicbank"),
        ("kotak", "kotek"),
        ("abc", "abd"),
        ("", "abc"),
        ("abcdef", "abcfed"),
        ("axisbank", "axsibank"),
        ("pnb", "pnp"),
        ("ab", "ba"),
    ]
    return {
        "about": "Generated by scripts/make_vectors.py from the Python checker. Do not edit by hand.",
        "registry_version": checker.registry.version,
        "messages": [message_vector(checker, t) for t in build_inputs()],
        "psl": [
            {
                "host": h,
                "suffix": (p := psl.split(h)).suffix,
                "registrable": p.registrable,
                "subdomain": p.subdomain,
                "label": p.label,
                "listed": psl.is_listed(p.suffix),
            }
            for h in hosts
        ],
        "skeleton": [{"text": t, "skeleton": lookalike.skeleton(t)} for t in labels],
        "scripts": [{"text": t, "scripts": sorted(lookalike.scripts(t))} for t in labels],
        "edit_distance": [
            {"a": a, "b": b, "limit": limit, "distance": lookalike.edit_distance(a, b, limit)}
            for a, b in pairs
            for limit in (None, 1, 2)
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail if tests/vectors.json is not up to date")
    args = parser.parse_args()
    text = json.dumps(build(), ensure_ascii=False, indent=None, separators=(",", ":"), sort_keys=True) + "\n"
    if args.check:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            print("tests/vectors.json is stale: run python scripts/make_vectors.py", file=sys.stderr)
            return 1
        print("tests/vectors.json is up to date")
        return 0
    OUT.write_text(text, encoding="utf-8")
    n = json.loads(text)["messages"]
    kinds: dict[str, int] = {}
    for v in n:
        k = v["result"]["verdict"] if "result" in v else v["error"]
        kinds[str(k)] = kinds.get(str(k), 0) + 1
    print(f"wrote {OUT.relative_to(ROOT)}: {len(n)} message vectors {kinds}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
