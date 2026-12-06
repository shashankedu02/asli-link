"""Wording signals: evidence about the text around a link, never a verdict.

The rules live in data/wording/signals.json so the Python and JavaScript checkers read the same file. This
module only matches them. A match is reported with the words that triggered it so the reader can judge it.

What this must never do (tests/test_wording.py holds each of these):
  * change a link verdict, or turn "not recognised" into "safe" or "official" into anything;
  * fire on the standard bank warning "never share your OTP" (a negation word just before the match
    switches that match off);
  * run on the link text itself: the caller passes the message with its links removed.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DEFAULT_RULES_PATH = Path(__file__).resolve().parent.parent / "data" / "wording" / "signals.json"
MAX_SNIPPET_CHARS = 80
MAX_SNIPPETS_PER_SIGNAL = 3


class WordingRulesError(RuntimeError):
    """The rule file is missing or malformed. The checker fails closed: no wording evidence is invented."""


@dataclass(frozen=True)
class WordingRules:
    version: str
    negation: re.Pattern
    negation_window: int
    signals: tuple[tuple[str, str, str, tuple[re.Pattern, ...]], ...]  # id, label, explanation, patterns


@lru_cache(maxsize=4)
def load_rules(path: Path = DEFAULT_RULES_PATH) -> WordingRules:
    try:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        signals = []
        seen = set()
        for item in raw["signals"]:
            sid = item["id"]
            if sid in seen:
                raise WordingRulesError(f"duplicate wording signal {sid!r}")
            seen.add(sid)
            patterns = tuple(re.compile(p, re.IGNORECASE | re.ASCII) for p in item["patterns"])
            if not patterns:
                raise WordingRulesError(f"wording signal {sid!r} has no patterns")
            signals.append((sid, item["label"], item["explanation"], patterns))
        return WordingRules(
            version=str(raw["version"]),
            negation=re.compile(raw["negation"], re.IGNORECASE | re.ASCII),
            negation_window=int(raw["negation_window"]),
            signals=tuple(signals),
        )
    except WordingRulesError:
        raise
    except (OSError, KeyError, TypeError, ValueError, re.error) as exc:
        raise WordingRulesError(f"cannot load wording rules: {exc}") from exc


def analyze(prose: str, rules: WordingRules | None = None) -> list[dict]:
    """Return the wording signals found in `prose`, in the order the rule file lists them."""
    rules = rules or load_rules()
    found = []
    for sid, label, explanation, patterns in rules.signals:
        snippets: list[str] = []
        for pattern in patterns:
            for m in pattern.finditer(prose):
                before = prose[max(0, m.start() - rules.negation_window) : m.start()]
                if rules.negation.search(before):
                    continue
                snippet = " ".join(m.group(0).split())[:MAX_SNIPPET_CHARS]
                if snippet.lower() not in (s.lower() for s in snippets):
                    snippets.append(snippet)
        if snippets:
            found.append(
                {"id": sid, "label": label, "explanation": explanation, "matched": snippets[:MAX_SNIPPETS_PER_SIGNAL]}
            )
    return found
