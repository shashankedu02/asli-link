"""Registry validator (scripts/validate_registry.py): bad entries are rejected, the shipped registry passes."""

from __future__ import annotations

import importlib.util
import json
import shutil
from datetime import date
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("validate_registry", ROOT / "scripts" / "validate_registry.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)

TODAY = date(2026, 12, 6)


@pytest.fixture
def reg(tmp_path):
    target = tmp_path / "registry"
    shutil.copytree(ROOT / "data" / "registry", target)
    return target


def load(reg):
    return json.loads((reg / "entities.json").read_text(encoding="utf-8"))


def save(reg, data):
    (reg / "entities.json").write_text(json.dumps(data), encoding="utf-8")


def errors(reg):
    return validator.validate(reg, TODAY)[0]


def entity(data, eid):
    return next(e for e in data["entities"] if e["id"] == eid)


def sourced(reg, **override):
    """Give hdfc's hdfcbank.com a valid source, drop it from the legacy list, and apply overrides to that source."""
    data = load(reg)
    src = {
        "kind": "own-site",
        "url": "https://www.hdfcbank.com/",
        "confirmed_on": "2026-12-01",
        "domains": ["hdfcbank.com"],
    } | override
    entity(data, "hdfc")["sources"] = [src]
    save(reg, data)
    legacy = (reg / "legacy_unsourced.txt").read_text(encoding="utf-8").splitlines()
    (reg / "legacy_unsourced.txt").write_text(
        "\n".join(x for x in legacy if x != "hdfc hdfcbank.com") + "\n", encoding="utf-8"
    )


def test_shipped_registry_passes_and_counts_come_from_the_data():
    errs, counts = validator.validate(ROOT / "data" / "registry", TODAY)
    assert errs == []
    data = load(ROOT / "data" / "registry")
    assert counts["entities"] == len(data["entities"])
    assert counts["bank_in_domains"] == sum(len(e["bank_in"]) for e in data["entities"])
    assert counts["other_official_domains"] == counts["sourced_domains"] + counts["legacy_unsourced_domains"]


def test_a_properly_sourced_domain_passes(reg):
    sourced(reg)
    assert errors(reg) == []


def test_new_unsourced_domain_is_rejected(reg):
    data = load(reg)
    entity(data, "yes")["other_official"].append("yesbank.com")
    save(reg, data)
    assert any("yesbank.com has no source" in e for e in errors(reg))


def test_sourced_domain_must_be_removed_from_the_legacy_list(reg):
    data = load(reg)
    entity(data, "axis")["sources"] = [
        {
            "kind": "own-site",
            "url": "https://www.axisbank.com/",
            "confirmed_on": "2026-12-01",
            "domains": ["axisbank.com"],
        }
    ]
    save(reg, data)
    assert any("remove it from legacy_unsourced.txt" in e for e in errors(reg))


def test_legacy_list_cannot_name_unknown_pairs(reg):
    with (reg / "legacy_unsourced.txt").open("a", encoding="utf-8") as f:
        f.write("hdfc example.com\n")
    assert any("not in the registry" in e for e in errors(reg))


@pytest.mark.parametrize(
    ("override", "needle"),
    [
        ({"url": "http://www.hdfcbank.com/"}, "must be https"),
        ({"url": "https://hdfcbank.evil.com/"}, "must be https and on hdfcbank.com"),
        ({"url": "https://nothdfcbank.com/"}, "must be https and on hdfcbank.com"),
        ({"kind": "blog"}, "kind must be one of"),
        ({"confirmed_on": "2027-01-01"}, "in the future"),
        ({"confirmed_on": "yesterday"}, "real YYYY-MM-DD date"),
        ({"confirmed_on": ""}, "real YYYY-MM-DD date"),
        ({"domains": []}, "must list the domains"),
        ({"domains": ["icicibank.com"]}, "not an other_official domain of hdfc"),
        ({"kind": "regulator"}, "must be https and on hdfcbank.com"),
    ],
)
def test_bad_sources_are_rejected(reg, override, needle):
    sourced(reg, **override)
    assert any(needle in e for e in errors(reg)), errors(reg)


def test_regulator_source_must_be_on_a_listed_regulator_host(reg):
    sourced(reg, kind="regulator", url="https://www.rbi.org.in/Scripts/bs_viewcontent.aspx?Id=1")
    assert errors(reg) == []
    sourced(reg, kind="regulator", url="https://rbi.org.in.evil.com/x")
    assert errors(reg)


def test_bank_in_domain_must_be_in_the_ct_snapshot(reg):
    data = load(reg)
    entity(data, "yes")["bank_in"].append("notseen.bank.in")
    save(reg, data)
    assert any("notseen.bank.in is not in the Certificate Transparency snapshot" in e for e in errors(reg))


def test_domain_must_be_registrable(reg):
    data = load(reg)
    entity(data, "yes")["other_official"].append("www.yesbank.in")
    save(reg, data)
    assert any("is not a registrable domain" in e for e in errors(reg))


def test_duplicate_domain_across_entities_is_refused_by_the_loader(reg):
    data = load(reg)
    entity(data, "yes")["other_official"].append("hdfcbank.com")
    save(reg, data)
    assert any("loader refused" in e for e in errors(reg))


def test_bad_slug_and_close_labels_are_rejected(reg):
    data = load(reg)
    entity(data, "yes")["id"] = "Yes Bank"
    save(reg, data)
    assert any("lower-case slug" in e for e in errors(reg))

    data = load(reg)
    data["entities"].append(
        {
            "id": "hdfcbanl",
            "kind": "bank",
            "name": "Impostor",
            "bank_in": [],
            "other_official": ["hdfcbanl.com"],
            "tokens": ["hdfcbanl"],
            "claims": ["hdfcbanl"],
        }
    )
    save(reg, data)
    found = errors(reg)
    assert any("within edit distance 1" in e for e in found)
    assert any("hdfcbanl.com has no source" in e for e in found)


def test_short_labels_one_edit_apart_are_allowed():
    assert validator.MIN_LABEL_FOR_DISTANCE_CHECK == 6  # rbi / sbi are genuinely different institutions
