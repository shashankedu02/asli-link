"""Accessibility checks that need no browser: colour contrast of the design tokens, page structure, and plain-language limits on the text users read."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = (ROOT / "web" / "styles.css").read_text(encoding="utf-8")
TOKENS = dict(re.findall(r"--([a-z-]+):\s*(#[0-9a-fA-F]{6})", CSS))


def luminance(hex_colour: str) -> float:
    channels = [int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a: str, b: str) -> float:
    hi, lo = sorted((luminance(TOKENS[a]), luminance(TOKENS[b])), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


TEXT_PAIRS = [
    ("ink", "paper"), ("ink", "card"), ("ink-soft", "paper"), ("ink-soft", "card"), ("muted", "paper"), ("muted", "card"),
    ("official", "official-bg"), ("official", "card"), ("official", "paper"), ("danger", "danger-bg"), ("danger", "card"),
    ("unknown", "unknown-bg"), ("unknown", "card"), ("muted", "muted-bg"), ("ink", "muted-bg"),
]  # fmt: skip


def test_text_colour_pairs_meet_wcag_aa():
    failing = {f"{a} on {b}": round(contrast(a, b), 2) for a, b in TEXT_PAIRS if contrast(a, b) < 4.5}
    assert not failing, failing


def test_focus_ring_meets_non_text_contrast_against_the_page_and_cards():
    # WCAG 1.4.11 asks for 3:1. The ring was amber (1.8:1 on the page) until this test showed it; it is now the navy brand colour.
    assert contrast("focus", "paper") >= 3 and contrast("focus", "card") >= 3
    assert contrast("navy", "paper") >= 3 and contrast("navy", "card") >= 3


class Structure(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.labels_for, self.ids, self.fields, self.buttons, self.imgs = [], set(), set(), [], [], []
        self._button_text = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append(tag)
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "label" and "for" in a:
            self.labels_for.add(a["for"])
        if tag in {"textarea", "input", "select"} and a.get("type") != "hidden":
            self.fields.append(a)
        if tag == "img":
            self.imgs.append(a)
        if tag == "button":
            self._button_text = [a.get("aria-label", "")]
            self.buttons.append(self._button_text)

    def handle_data(self, data):
        if self._button_text is not None:
            self._button_text.append(data.strip())

    def handle_endtag(self, tag):
        if tag == "button":
            self._button_text = None


def test_page_structure():
    parser = Structure()
    html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
    parser.feed(html)
    assert re.search(r"<html[^>]+lang=\"en\"", html)
    assert parser.tags.count("h1") == 1 and "main" in parser.tags
    for field in parser.fields:
        assert field.get("id") in parser.labels_for or field.get("aria-label"), f"unlabelled field {field}"
    assert all("".join(b).strip() for b in parser.buttons), "a button has no accessible name"
    assert all("alt" in img for img in parser.imgs), "an image has no alt attribute"
    assert 'aria-live="polite"' in html and re.search(r"class=\"skip\" href=\"#\w+\"", html)
    assert re.search(r'name="viewport"[^>]+width=device-width', html)


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def test_user_facing_sentences_are_short():
    vectors = json.loads((ROOT / "tests" / "vectors.json").read_text(encoding="utf-8"))
    texts = set()
    for v in vectors["messages"]:
        result = v.get("result")
        if not result:
            continue
        texts.add(result["headline"])
        for link in result["links"]:
            texts.add(link["headline"])
            texts.update(link["notes"])
            texts.update(s["message"] for s in link["signals"])
    long_ones = sorted(
        {s for t in texts for s in sentences(re.sub(r"`[^`]*`|https?://\S+", "X", t)) if len(s.split()) > 30}
    )
    assert not long_ones, long_ones[:5]
    assert len(texts) > 40  # enough distinct messages were actually checked
