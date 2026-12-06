# Contributing to the registry

Asli Link calls a domain "official" only if it is in `data/registry/entities.json`. A wrong entry can make an impostor look
official, so entries are checked by a validator in CI and reviewed by hand.

## Proposing an entry
Open an issue with the "Propose a registry entry" form, or a pull request that edits `data/registry/entities.json`.
Every official domain needs evidence a reviewer can open:

- **`.bank.in` domains** are accepted only if they appear in the Certificate Transparency snapshot
  (`data/registry/observed_bank_in.json`, refreshed by `scripts/build_observed_bank_in.py`). The validator checks this.
- **Any other official domain** (`other_official`) needs a `sources` entry:

```json
"sources": [
  {"kind": "own-site", "url": "https://www.example-bank.com/", "confirmed_on": "2026-12-01", "domains": ["example-bank.com"]}
]
```

`kind` is `own-site` (the page is on the domain itself, an https URL, and identifies the organisation) or `regulator` (a page on a listed
regulator host, such as rbi.org.in, naming the organisation and the domain). `confirmed_on` is the day you looked, as `YYYY-MM-DD`.
Do not copy a source from memory: open it, check it, then record it.

## Rules the validator enforces (`python scripts/validate_registry.py`)
1. The loader accepts the file (it fails closed).
2. Ids are lower-case slugs; every domain is lower-case and registrable under the Public Suffix List.
3. Every `.bank.in` domain is in the CT snapshot.
4. Every `other_official` domain has a valid source, unless it is on the legacy list (`legacy_unsourced.txt`), which may only shrink.
5. Source URLs are https and on the domain (or a listed regulator host); dates are real and not in the future.
6. No domain belongs to two entities, and no two owner labels of 6 or more characters are one edit apart.

`tokens` and `claims` only ever raise impersonation signals; they never make a domain official.

## Before you open the pull request
```bash
python scripts/validate_registry.py
python scripts/make_vectors.py          # regenerates tests/vectors.json if the registry changed
pytest && node --test tests/js/*.test.mjs
```
Commit the regenerated `tests/vectors.json` with your change. Please keep commits small, with one entity per commit.

## What the validator cannot do
It cannot tell whether a source page is genuine or whether the organisation really owns the domain. That is the reviewer's job.
It checks form (https, host, date, duplicates, CT presence), not truth.
