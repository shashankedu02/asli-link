# Threat model and what we tried to break

Asli Link reads a message and reports evidence about each link. This page says what it defends against, what it does not, and what was
tried. It is a record of tests that were run, not a security certification.

## What is protected

1. **The verdict must not be fooled by how a link is written.** An attacker controls the link text, not the registry.
2. **The checker must not crash or hang on hostile input.** A crash in the API would be a denial of service; in the on-device page it would
   leave the user with no answer.
3. **The answer is never "safe".** The strongest result is "official" (a restricted namespace or a registry entry), and "not recognised"
   is the default.
4. **Nothing the user pastes leaves the device** in the on-device page (tested: zero network requests while checking).

## Not protected (known limits)

- A **legitimate-looking but malicious page on a domain nobody has registered as bad** comes back "not recognised", which is a statement
  about the registry, not about the page.
- **Content on an official domain** (an open redirect, a compromised site) is not seen: only the host name is judged.
- **Look-alike names inside `.bank.in`**: the namespace is restricted to banks, so a look-alike label there is reported as "official: a bank
  (name not in the list)", with a note to check the name. It is not credited to the real bank (tested).
- **Wording signals are rules, not a classifier**; they miss paraphrases, other languages and scripts, and are evidence only.
- The server has input caps (5,000 characters, 20 links) but **no rate limiting**; put it behind a proxy that has one before exposing it.
- Dependencies were not audited with a vulnerability scanner in this environment (no network package tools).

## What was tried, and what happened

| Attack | Result |
|---|---|
| `sbi.bank.in@evil.example.com`, `sbi.bank.in:80@evil…`, backslash and `#@` variants | never "official" (tests in `tests/test_hardening.py`) |
| Official name as a prefix, a path, or a query on another host | never "official" |
| Zero-width and soft-hyphen characters inside the host | never "official"; an earlier JavaScript gap with invisible characters had already been found and fixed |
| Percent-encoded dots, full-width and ideographic dots | never "official" |
| IP literals, hex IPs, bracketed hosts | never "official" |
| Unbalanced brackets (`http://[sbi.bank.in]`, bracket floods) | **found a real bug**: Python's URL parser raised an uncaught `ValueError`, so the checker would have crashed instead of refusing. Fixed: the link is refused as malformed. Regression test added. |
| 4,000 seeded random hostile inputs for crashes and 1,500 more for speed (fragments of the attacks above joined at random) | no crash, no "safe", every call under 0.25 s on the test machine |
| 15 pathological 5,000-character inputs (dot, label, `@`, bracket, slash, percent, colon, punycode and zero-width floods; 400 links; keyword and negation soup) | each finishes under 1 s |
| 250 of the same random inputs added to the shared vectors | Python and JavaScript produce identical results on all of them |

Timings are from one machine and prove only that nothing is pathologically slow there. The fuzz inputs come from a fixed seed, so any failure
can be reproduced; they cover the fragments listed in `scripts/fuzz_inputs.py` and nothing else.

## Reproduce

```
python -m pytest tests/test_hardening.py
python scripts/make_vectors.py && node --test tests/js/
```
