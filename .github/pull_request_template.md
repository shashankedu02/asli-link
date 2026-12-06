## What changed
<!-- One entity or one fix per pull request, please. -->

## Evidence for registry changes
- [ ] Every new official domain has a `sources` entry I opened myself, or is a `.bank.in` domain in the CT snapshot
- [ ] `python scripts/validate_registry.py` passes
- [ ] `python scripts/make_vectors.py` run and `tests/vectors.json` committed
- [ ] `pytest` and `node --test tests/js/*.test.mjs` pass
