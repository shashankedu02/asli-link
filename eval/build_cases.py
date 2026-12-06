"""Builds eval/cases.csv deterministically. Run: python eval/build_cases.py

Every case carries its provenance, because where a case comes from decides how much a result on it means:

- registry_official   official domains taken from the registry. A consistency check, not a test of detection.
- synthetic_impostor  generated from the registry with documented mutation rules. These mirror the signals the
                      checker looks for, so results on them are OPTIMISTIC and are reported separately.
- handwritten         written by hand to be awkward: benign links that contain brand words, deep lookalikes,
                      shorteners, and phishing the checker is not built to catch.

Ground truth classes: official, impostor, benign, hidden (shortener), out_of_scope (phishing with no link to any
known entity: undetectable by design, reported as abstention and never as a catch).
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "cases.csv"
FIELDS = ["id", "text", "truth", "category", "provenance", "note"]


# Handwritten false-alarm set: ordinary links and messages that mention banks, taxes or payments but are not impersonation. Written for
# this evaluation (not collected from real messages), to measure how often the checker raises a flag it should not.

# Batch 2 (7 Dec): written by hand BEFORE running the checker on them, in styles seen in public scam warnings, and not adjusted afterwards.
# Whatever the checker does with them is reported as it came out, misses included. Still written by the tool's author, so not independent.
BATCH2_IMPOSTOR = [
    ("https://icici-netbanking-login.com/", "brand_in_hyphen_domain"),
    ("http://hdfcbank-rewards.in/redeem", "brand_in_hyphen_domain"),
    ("https://axisbank.com.kyc-update.in/", "deceptive_suffix"),
    ("https://login.sbi.co.in.verify-id.net/", "deceptive_suffix"),
    ("http://incometax.gov.in.refund-status.top/", "deceptive_suffix"),
    ("https://uidai.gov.in.aadhaar-update.xyz/", "deceptive_suffix"),
    ("https://www.epfindia-claim.com/", "brand_in_hyphen_domain"),
    ("https://parivahan-challan-pay.in/", "brand_in_hyphen_domain"),
    ("http://sbi.bank.in@evil-collector.site/", "userinfo_trick"),
    ("https://kotak.bank.in:secure@pay-now.top/", "userinfo_trick"),
    ("https://s\u0430i.bank.in.example.org/", "homoglyph_label"),
    ("https://\u0430xisbank.example.com/login", "homoglyph_label"),
    ("https://pnb-bank-in.com/", "namespace_lookalike"),
    ("https://canarabankin.com/", "namespace_lookalike"),
    ("https://yesbank.govin.com/", "namespace_lookalike"),
    ("https://digilocker-verify.in/", "brand_in_hyphen_domain"),
    ("https://passportseva-appointment.com/", "brand_in_hyphen_domain"),
    ("https://pmkisan-registration.online/", "brand_in_hyphen_domain"),
    ("https://npci-upi-refund.com/", "brand_in_hyphen_domain"),
    ("http://rbi-grievance-portal.top/", "brand_in_hyphen_domain"),
]
BATCH2_BENIGN = [
    "https://docs.python.org/3/library/ipaddress.html",
    "https://stackoverflow.com/questions/1/how-to-parse-a-url",
    "https://www.nytimes.com/section/business",
    "https://www.hindustantimes.com/business/sbi-shares-1.html",
    "https://www.business-standard.com/finance/news/rbi-policy-2.html",
    "https://www.youtube.com/watch?v=abc123",
    "https://maps.google.com/?q=bank+near+me",
    "https://www.amazon.in/dp/B000000001",
    "https://www.flipkart.com/offers-store",
    "https://github.com/rbi-open-data/dataset",
    "Meet me at the axis of the road; map: https://www.openstreetmap.org/#map=15/12.9/77.6",
    "The kotak pattern in sewing: https://en.wikipedia.org/wiki/Quilting",
    "Reading about UPI: https://en.wikipedia.org/wiki/Unified_Payments_Interface",
    "https://www.sbicard.com/",
]

# Batch 3 (added AFTER the real-phishing review showed official addresses written into another site's path, so this is tuned on what was seen, not a blind test).
# Impostors use registry domains in the path; benign cases include the honest cost: a page that merely mentions a bank domain in its path is flagged.
BATCH3_IMPOSTOR = [
    "http://check-acc6.example/h/netbanking.icicibank.com/NetbankingUpdateSession/index.html",
    "http://evil.example/www.sbi.bank.in/login",
    "https://secure-update.example/hdfc.bank.in/netbanking",
    "https://login-portal.example/axis.bank.in/verify",
    "http://kyc-now.example/www.incometax.gov.in/refund",
    "https://track.example/r/uidai.gov.in/aadhaar-update",
    "http://pay.example/kotak.bank.in/otp",
    "https://x.example/pnb.bank.in/signin?next=1",
]
BATCH3_BENIGN = [
    ("https://web.archive.org/web/2020/https://www.icicibank.com/", "benign"),
    ("https://translate.google.com/translate?u=https://www.icicibank.com/", "benign"),
    ("https://blog.example.com/best-icicibank.com-tips", "benign"),
    ("https://example.com/posts/notsbi.bank.in-story", "benign"),
    ("https://example.com/sbi.bank.in.pdf-guide", "benign"),
    ("https://example.com/articles/how-banks-work", "benign"),
    ("https://www.thehindu.com/business/sbi-news/article1.ece", "benign"),
    ("https://en.wikipedia.org/wiki/Icicibank.com", "benign_but_flagged_by_design"),
]

OFFICIAL_BY_REGISTRY = {"www.irctc.co.in"}
BENIGN_HAND = [
    "https://en.wikipedia.org/wiki/Reserve_Bank_of_India",
    "https://en.wikipedia.org/wiki/Axis_Bank",
    "https://en.wikipedia.org/wiki/Kotak_Mahindra_Bank",
    "https://en.wikipedia.org/wiki/Punjab_National_Bank",
    "https://www.thehindu.com/business/Economy/rbi-keeps-repo-rate-unchanged/article1.ece",
    "https://economictimes.indiatimes.com/industry/banking/finance/banking/sbi-q2-results/articleshow/1.cms",
    "https://www.livemint.com/money/personal-finance/how-to-file-itr-11.html",
    "https://www.moneycontrol.com/news/business/hdfc-bank-shares-rise-1.html",
    "https://www.ndtv.com/business/rbi-new-rules-for-digital-lending",
    "https://timesofindia.indiatimes.com/business/india-business/sbi-hikes-fd-rates/articleshow/2.cms",
    "My bank is SBI and I like their app, see https://play.google.com/store/apps/details?id=com.sbi.lotusintouch",
    "I read about the HDFC merger here https://www.bbc.com/news/business-61000000",
    "Our company account is with ICICI. Invoice is at https://docs.google.com/document/d/abc123/edit",
    "Tax filing guide for beginners https://www.youtube.com/watch?v=abc123",
    "Tutorial: how UPI works https://www.youtube.com/watch?v=def456",
    "Thread about NPCI and UPI limits https://twitter.com/user/status/123456789",
    "Meeting notes on the PNB audit https://notion.so/team/audit-notes-1234",
    "Slides for the Kotak case study https://www.slideshare.net/user/kotak-case-study",
    "Check the RBI circular summary on https://www.linkedin.com/pulse/rbi-circular-summary",
    "SBI mutual fund factsheet https://www.amfiindia.com/research-information/mf-data",
    "https://www.google.com/search?q=sbi+branch+near+me",
    "https://www.google.com/maps/search/hdfc+atm",
    "https://github.com/numpy/numpy/issues/1",
    "https://stackoverflow.com/questions/1/how-to-parse-rbi-csv",
    "https://www.flipkart.com/apple-iphone/p/itm1",
    "https://www.amazon.in/dp/B000000000",
    "https://www.swiggy.com/restaurants/abc",
    "https://www.irctc.co.in/nget/train-search",
    "https://www.makemytrip.com/flights/",
    "https://www.zomato.com/bangalore/restaurants",
    "https://www.netflix.com/in/",
    "https://www.nptel.ac.in/courses/106",
    "https://vtu.ac.in/en/",
    "https://www.iitb.ac.in/",
    "https://www.isro.gov.in/",
    "Lunch at 1pm? https://maps.app.goo.gl/abc123",
    "Call me later. Photos: https://photos.app.goo.gl/xyz789",
    "Rent receipt template: https://www.templateroller.com/rent-receipt",
    "Please review the PR https://github.com/org/repo/pull/12",
    "Interview prep for banking exams https://www.testbook.com/ibps-po",
    "https://ncert.nic.in/textbook.php",
    "https://www.india.gov.in/",
    "https://www.mygov.in/",
    "https://uidai.gov.in/",
    "https://www.epfindia.gov.in/",
]


def typo(label: str) -> str:
    """Swap the last two characters of a label (a one-edit typo)."""
    return label[:-2] + label[-1] + label[-2] if len(label) > 3 else label + label[-1]


def homoglyph(label: str) -> str | None:
    for a, b in (("o", "0"), ("l", "1"), ("i", "1"), ("s", "5")):
        if a in label:
            return label.replace(a, b, 1)
    return None


def build() -> list[dict]:
    data = json.loads((ROOT / "data/registry/entities.json").read_text(encoding="utf-8"))
    rows: list[dict] = []

    def add(text, truth, category, provenance, note=""):
        rows.append(
            {
                "id": f"C{len(rows) + 1:04d}",
                "text": text,
                "truth": truth,
                "category": category,
                "provenance": provenance,
                "note": note,
            }
        )

    for e in data["entities"]:
        for d in e.get("bank_in", []) + e.get("other_official", []):
            add(f"Open https://{d}/login to continue", "official", "official_domain", "registry_official", e["id"])
    for e in data["entities"]:
        official = (e.get("bank_in") or e.get("other_official") or [None])[0]
        tok = e["tokens"][0]
        add(f"https://{tok}-kyc-update.com/verify", "impostor", "brand_in_hyphen_domain", "synthetic_impostor", e["id"])
        add(f"http://{tok}.secure-login.xyz/", "impostor", "brand_as_subdomain", "synthetic_impostor", e["id"])
        if official:
            label = official.split(".")[0]
            add(
                f"https://{official}@secure-check.example/login",
                "impostor",
                "userinfo_trick",
                "synthetic_impostor",
                e["id"],
            )
            add(f"https://{official}.verify-now.com/", "impostor", "deceptive_suffix", "synthetic_impostor", e["id"])
            # Not under .bank.in: that namespace is restricted to authorised banks, so a typo inside it is not an impostor.
            add(f"https://{typo(label)}.co.in/", "impostor", "typo_of_official", "synthetic_impostor", e["id"])
            g = homoglyph(label)
            if g:
                add(f"https://{g}.bank.in.example.com/", "impostor", "homoglyph_label", "synthetic_impostor", e["id"])
        add(f"https://{tok}.bankin.com/", "impostor", "namespace_lookalike", "synthetic_impostor", e["id"])

    hand = [
        ("https://www.python.org/downloads/", "benign", "plain_benign"),
        ("https://en.wikipedia.org/wiki/State_Bank_of_India", "benign", "benign_with_brand_in_path"),
        ("Read about HDFC history at https://en.wikipedia.org/wiki/HDFC_Bank", "benign", "benign_bank_mention"),
        ("https://github.com/shashankedu02/asli-link", "benign", "plain_benign"),
        ("https://www.rbi.org.in/", "official", "official_domain"),
        ("http://sbi.com.verify-account.in/x", "impostor", "brand_then_tld_trick"),
        ("SBI alert: your account is blocked. Update PAN at http://hdfc-help.top", "impostor", "claim_mismatch"),
        ("Dear customer, income tax refund pending. Claim http://refund-claim.top/in", "impostor", "claim_mismatch"),
        ("https://sbi.bank.in.account-review.top/signin", "impostor", "deceptive_suffix"),
        # Honest cost of the claim-mismatch rule: a bank named beside a bland, unbranded address is no longer flagged.
        ("Your HDFC card is blocked, verify: https://random-shop.in/x", "impostor", "claim_mismatch_bland_domain"),
        (
            "SBI alert: your account is suspended. Open https://secure.example.in/a",
            "impostor",
            "claim_mismatch_bland_domain",
        ),
        ("http://xn--sb-pia.bank.in.example/", "impostor", "punycode_lookalike"),
        (
            "Your electricity will be cut tonight. Pay now http://secure-login-portal.xyz/auth",
            "out_of_scope",
            "unbranded_phishing",
        ),
        ("You won a prize! Collect at http://winner-prize-claim.top/x", "out_of_scope", "unbranded_phishing"),
        ("Pay the courier fee at http://delivery-fee-pay.live/c", "out_of_scope", "unbranded_phishing"),
        ("http://bit.ly/3xYz9Ab", "hidden", "shortener"),
        ("Verify here: https://tinyurl.com/yk2w9", "hidden", "shortener"),
    ]
    for text, truth, cat in hand:
        add(text, truth, cat, "handwritten")
    for text, cat in BATCH2_IMPOSTOR:
        add(text, "impostor", "batch2_" + cat, "handwritten")
    for text in BATCH2_BENIGN:
        add(text, "benign", "batch2_benign", "handwritten")
    # Label corrected AFTER the run: I wrote this as "benign", but hdfcbank.com is HDFC's own domain and is in the registry, so "official" is right.
    add(
        "https://netbanking.hdfcbank.com/netbanking/",
        "official",
        "official_domain",
        "handwritten",
        "label corrected after the run (my mistake)",
    )
    for text in BATCH3_IMPOSTOR:
        add(text, "impostor", "batch3_official_domain_in_path", "handwritten")
    for text, cat in BATCH3_BENIGN:
        add(text, "benign", "batch3_" + cat, "handwritten")
    brands = ("sbi", "hdfc", "rbi", "kotak", "axis", "pnb", "punjab", "icici", "npci")
    for text in BENIGN_HAND:
        outside_url = re.sub(r"https?://\S+", "", text).lower()
        host = re.sub(r"^https?://", "", re.search(r"https?://\S+", text).group(0)).split("/")[0]
        if host.endswith((".gov.in", ".nic.in")) or host in OFFICIAL_BY_REGISTRY:
            # Inside an official namespace or the registry: "official" is the correct and intended answer (who owns the domain).
            add(text, "official", "official_domain", "handwritten", "namespace_or_registry")
        elif any(re.search(rf"\b{b}\b", outside_url) for b in brands):
            add(text, "benign", "benign_bank_mention", "handwritten")
        elif any(b in text.lower() for b in brands):
            add(text, "benign", "benign_with_brand_in_path", "handwritten")
        else:
            add(text, "benign", "plain_benign", "handwritten")
    return rows


def main() -> None:
    rows = build()
    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {len(rows)} cases to {OUT}")


if __name__ == "__main__":
    main()
