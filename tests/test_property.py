"""Property tests over 10,000 generated messages: no crash, `official` only for registry or namespace hosts, JavaScript = Python."""

import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

from asli.checker import Checker
from asli.urls import LinkError

ROOT = Path(__file__).resolve().parent.parent
N = 10_000

BRANDS = [
    "sbi",
    "hdfc",
    "icici",
    "axis",
    "kotak",
    "pnb",
    "union",
    "rbi",
    "uidai",
    "epfo",
    "irctc",
    "npci",
    "income tax",
    "aadhaar",
    "paytm",
]
LURES = ["kyc", "update", "verify", "otp", "blocked", "suspended", "refund", "claim", "urgent", "login", "pan"]
TLDS = ["com", "in", "co.in", "gov.in", "bank.in", "xyz", "top", "net", "org", "nic.in", "tk", "click"]
OFFICIAL = [
    "sbi.bank.in",
    "www.hdfc.bank.in",
    "incometax.gov.in",
    "uidai.gov.in",
    "rbi.org.in",
    "onlinesbi.sbi",
    "icici.bank.in",
]
TRICKS = ["а", "ı", "​", "․", "．", "xn--"]


def host(rng):
    kind = rng.random()
    if kind < 0.15:
        return rng.choice(OFFICIAL)
    brand = rng.choice(BRANDS).replace(" ", "")
    label = rng.choice(
        [
            brand,
            f"{brand}-{rng.choice(LURES)}",
            f"{rng.choice(LURES)}{brand}",
            brand.replace("i", "1"),
            brand + "".join(rng.choices("abcdefghijklmnopqrstuvwxyz0123456789", k=rng.randint(0, 6))),
        ]
    )
    if rng.random() < 0.2:
        label = label[: rng.randint(1, len(label))] + rng.choice(TRICKS) + label[1:]
    tld = rng.choice(TLDS)
    sub = rng.choice(["", "www.", "secure.", "login.", "m.", f"{rng.choice(BRANDS).replace(' ', '')}.bank.in."])
    h = f"{sub}{label}.{tld}"
    return h.upper() if rng.random() < 0.1 else h


def link(rng):
    scheme = rng.choice(["https://", "http://", "", "hxxps://", "HTTPS://"])
    userinfo = rng.choice(["", "", "", "sbi.bank.in@", "user:pass@"])
    port = rng.choice(["", "", "", ":443", ":8080", ":99999"])
    path = rng.choice(
        [
            "",
            "/",
            "/login",
            f"/{rng.choice(OFFICIAL)}/netbanking",
            f"/x/{rng.choice(BRANDS)}/online/login",
            "/a?b=c#d",
            "/%E0%A4%85",
        ]
    )
    h = host(rng)
    if rng.random() < 0.05:
        h = ".".join(str(rng.randint(0, 300)) for _ in range(4))
    if rng.random() < 0.03:
        h += "."
    return f"{scheme}{userinfo}{h}{port}{path}"


def message(rng):
    parts = [link(rng)]
    if rng.random() < 0.6:
        parts.insert(0, f"Dear customer, your {rng.choice(BRANDS)} account: {rng.choice(LURES)} now.")
    if rng.random() < 0.15:
        parts.append(link(rng))
    return " ".join(parts)


@pytest.fixture(scope="module")
def generated():
    rng = random.Random(20261206)
    return [message(rng) for _ in range(N)]


@pytest.fixture(scope="module")
def python_results(generated):
    checker = Checker()
    out = []
    for text in generated:
        try:
            out.append({"result": json.loads(json.dumps(checker.check_message(text).to_dict()))})
        except LinkError:
            out.append({"error": "LinkError"})
    return out


def test_no_crash_and_official_only_for_registry_or_namespace_hosts(generated, python_results):
    checker = Checker()
    official_hosts = {d for d in checker.registry._by_domain}
    namespaces = {ns.suffix for ns in checker.registry.namespaces}
    official = 0
    for text, r in zip(generated, python_results, strict=True):
        if "result" not in r or r["result"].get("verdict") != "official":
            continue
        official += 1
        for link_result in r["result"]["links"]:
            registrable = link_result["registrable"] or ""
            ok = registrable in official_hosts or any(registrable.endswith("." + ns) for ns in namespaces)
            assert link_result["verdict"] == "official" and ok, f"{text!r} judged official"
    assert official > 200  # the generator reaches the official branch often enough for the check to mean something


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_javascript_and_python_agree_on_every_generated_message(tmp_path, generated, python_results):
    src, dst = tmp_path / "in.json", tmp_path / "out.json"
    src.write_text(json.dumps(generated), encoding="utf-8")
    subprocess.run(
        ["node", str(ROOT / "tests" / "tools" / "property_runner.mjs"), str(src), str(dst)], check=True, timeout=300
    )
    js = json.loads(dst.read_text(encoding="utf-8"))
    assert not [r for r in js if "crash" in r], "JavaScript crashed on a generated message"
    diffs = [i for i, (a, b) in enumerate(zip(js, python_results, strict=True)) if a != b]
    assert not diffs, f"{len(diffs)} of {N} differ; first: {generated[diffs[0]]!r}"
