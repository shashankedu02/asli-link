"""The shared conformance file must match what the Python checker produces right now.

tests/js/vectors.test.mjs then makes the JavaScript checker reproduce the same file, so a rule change in one
implementation cannot silently diverge from the other.
"""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_vectors_are_current():
    done = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "make_vectors.py"), "--check"], capture_output=True, text=True
    )
    assert done.returncode == 0, done.stderr


def test_vectors_cover_the_important_cases():
    data = json.loads((ROOT / "tests" / "vectors.json").read_text(encoding="utf-8"))
    verdicts = {v["result"]["verdict"] for v in data["messages"] if "result" in v}
    assert verdicts == {"official", "impersonation_signals", "not_recognised", "cannot_check", None}
    assert len(data["messages"]) >= 500
    signals = {
        s["id"] for v in data["messages"] if "result" in v for link in v["result"]["links"] for s in link["signals"]
    }
    assert {
        "userinfo_trick",
        "deceptive_suffix",
        "namespace_lookalike",
        "brand_token",
        "lookalike_label",
        "mixed_script",
        "claim_mismatch",
        "raw_ip",
        "lure_words",
    } <= signals
