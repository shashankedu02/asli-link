"""Validate data/registry/entities.json beyond what the loader checks. Run in CI; exits 1 on any error.

    python scripts/validate_registry.py [--registry data/registry]

Rules (each one exists because a wrong entry can mark an impostor as official):
  1. The loader must accept the file (fail closed).
  2. Ids are lower-case slugs; every domain is lower-case and is a registrable domain under the Public Suffix List.
  3. Every `.bank.in` domain must appear in the Certificate Transparency snapshot (observed_bank_in.json).
  4. Every `other_official` domain must be covered by a source: an entry in the entity's `sources` whose `domains` lists it,
     with an https URL, a kind from SOURCE_KINDS and a `confirmed_on` date that is a real date and not in the future.
     Domains that predate this rule are listed in `legacy_unsourced.txt` (one `entity_id domain` per line). That file may only
     shrink: a listed pair that is now sourced is an error (remove it), and an unsourced pair that is not listed is an error.
  5. A source URL's host must be the domain itself, a subdomain of it, or a regulator host from REGULATOR_HOSTS.
  6. No domain belongs to two entities (the loader checks this too) and no two entities' owner labels of 6+ characters are within edit distance 1.
The summary printed at the end is computed from the data file; nothing is typed by hand.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from asli import psl as psl_module  # noqa: E402
from asli.lookalike import edit_distance  # noqa: E402
from asli.registry import RegistryError, load_registry  # noqa: E402

SOURCE_KINDS = {"own-site", "regulator"}
REGULATOR_HOSTS = {
    "rbi.org.in",
    "www.rbi.org.in",
    "npci.org.in",
    "www.npci.org.in",
    "sebi.gov.in",
    "www.sebi.gov.in",
    "idrbt.ac.in",
    "www.idrbt.ac.in",
}
# Short real labels legitimately sit one edit apart (rbi / sbi), so only labels of this length or more are compared.
MIN_LABEL_FOR_DISTANCE_CHECK = 6
SLUG = re.compile(r"^[a-z][a-z0-9-]{1,30}$")


def _host_ok(url: str, domain: str, kind: str) -> bool:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or not host:
        return False
    if kind == "regulator":
        return host in REGULATOR_HOSTS
    return host == domain or host.endswith("." + domain)


def validate(directory: Path, today: date | None = None) -> tuple[list[str], dict]:
    today = today or date.today()
    errors: list[str] = []
    try:
        registry = load_registry(directory)
    except RegistryError as exc:
        return [f"loader refused the registry: {exc}"], {}
    raw = json.loads((directory / "entities.json").read_text(encoding="utf-8"))
    psl = psl_module.load()

    legacy: set[tuple[str, str]] = set()
    legacy_path = directory / "legacy_unsourced.txt"
    if legacy_path.exists():
        for line in legacy_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                parts = line.split()
                if len(parts) != 2:
                    errors.append(f"legacy_unsourced.txt: bad line {line!r}")
                else:
                    legacy.add((parts[0], parts[1]))

    counts = {
        "entities": len(registry.entities),
        "bank_in_domains": 0,
        "other_official_domains": 0,
        "sourced_domains": 0,
        "legacy_unsourced_domains": 0,
    }
    seen_pairs: set[tuple[str, str]] = set()

    for item in raw["entities"]:
        eid = item["id"]
        if not SLUG.match(eid):
            errors.append(f"{eid}: id must be a lower-case slug")
        for kind_key in ("bank_in", "other_official"):
            for domain in item[kind_key]:
                parts = psl.split(domain)
                if parts.registrable != domain:
                    errors.append(f"{eid}: {domain} is not a registrable domain (expected {parts.registrable})")

        for domain in item["bank_in"]:
            counts["bank_in_domains"] += 1
            if domain not in registry.observed_bank_in:
                errors.append(f"{eid}: {domain} is not in the Certificate Transparency snapshot")

        covered: dict[str, list[str]] = {}
        for n, source in enumerate(item.get("sources", [])):
            where = f"{eid} source {n}"
            kind = source.get("kind")
            if kind not in SOURCE_KINDS:
                errors.append(f"{where}: kind must be one of {sorted(SOURCE_KINDS)}")
            try:
                confirmed = date.fromisoformat(source.get("confirmed_on", ""))
                if confirmed > today:
                    errors.append(f"{where}: confirmed_on is in the future")
            except (TypeError, ValueError):
                errors.append(f"{where}: confirmed_on must be a real YYYY-MM-DD date")
            domains = source.get("domains")
            if not isinstance(domains, list) or not domains:
                errors.append(f"{where}: domains must list the domains this source confirms")
                continue
            for domain in domains:
                if domain not in item["other_official"]:
                    errors.append(f"{where}: {domain} is not an other_official domain of {eid}")
                elif not _host_ok(source.get("url", ""), domain, kind):
                    errors.append(
                        f"{where}: url {source.get('url')!r} must be https and on {domain} (or a listed regulator host)"
                    )
                else:
                    covered.setdefault(domain, []).append(kind)

        for domain in item["other_official"]:
            counts["other_official_domains"] += 1
            pair = (eid, domain)
            seen_pairs.add(pair)
            if domain in covered:
                counts["sourced_domains"] += 1
                if pair in legacy:
                    errors.append(f"{eid} {domain} is sourced now: remove it from legacy_unsourced.txt")
            elif pair in legacy:
                counts["legacy_unsourced_domains"] += 1
            else:
                errors.append(f"{eid}: {domain} has no source (add a `sources` entry; see CONTRIBUTING.md)")

    for pair in sorted(legacy - seen_pairs):
        errors.append(f"legacy_unsourced.txt lists {pair[0]} {pair[1]}, which is not in the registry")

    labels = sorted(registry.official_labels.items())
    for i, (la, ea) in enumerate(labels):
        for lb, eb in labels[i + 1 :]:
            if ea.id != eb.id and min(len(la), len(lb)) >= MIN_LABEL_FOR_DISTANCE_CHECK and edit_distance(la, lb) <= 1:
                errors.append(f"owner labels {la!r} ({ea.id}) and {lb!r} ({eb.id}) are within edit distance 1")
    return errors, counts


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--registry", type=Path, default=ROOT / "data" / "registry")
    args = parser.parse_args()
    errors, counts = validate(args.registry)
    for line in errors:
        print(f"ERROR: {line}")
    if counts:
        print(
            f"{counts['entities']} entities; {counts['bank_in_domains']} .bank.in domains (all checked against the CT snapshot); "
            f"{counts['other_official_domains']} other official domains: {counts['sourced_domains']} sourced, {counts['legacy_unsourced_domains']} still unsourced (legacy)."
        )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
