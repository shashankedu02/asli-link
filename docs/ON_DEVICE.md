# Checking on the device

The web page runs the checker in the browser (`web/asli.js`). A pasted message is not sent to any server.
The Python package (`asli/`) stays as the reference implementation and powers the optional HTTP API.

## What is and is not sent

| When | Requests made |
|---|---|
| Page load | The page's own files, `registry/entities.json`, `registry/observed_bank_in.json` and the Public Suffix List, once, from the same origin. |
| Checking a message | **None.** Links are parsed in the page and never opened. |

`tests/browser/ui.test.mjs` proves this in headless Chrome. It listens to every request after load, checks a message,
and fails if any request appears. A second test cuts the network after load and checks again. A third fails if the page
touches any other origin. The first test was confirmed to fail when a request was deliberately added to the checking
code.

## Keeping two implementations honest

`tests/vectors.json` holds 568 inputs and the output the **Python** checker gives for each. They come from the 189
evaluation cases, hand-written edge cases (IDN, punycode, ports, IP literals, userinfo tricks, soft hyphens,
zero-width spaces) and 300 seeded mutations of registry domains. Both implementations must reproduce all of it:

```
python scripts/make_vectors.py --check   # file is current for the Python checker (also run by pytest)
node --test tests/js/*.test.mjs          # JavaScript reproduces every vector
```

A rule change therefore means: change Python, rerun `python scripts/make_vectors.py`, make the JavaScript pass again.
CI runs both. Two Unicode facts are not available the same way in browsers, so `scripts/gen_unicode_tables.py`
generates `web/unicode_tables.js` from Python (which letters count as which script; which characters are combining
marks), and CI fails if the generated file is stale.

**A real divergence the vectors caught.** The Python checker removes invisible characters from host names before
reading them (a soft hyphen or zero-width space inside `sbi.bank.in`). A first JavaScript version did not, and so called
`https://sbi­.bank.in` an unknown bank domain. The JavaScript now uses the browser's own host-name processing for
non-ASCII labels, and those two inputs are vectors.

## Measured cost

Taken with `tests/browser/measure.mjs` on one machine: headless Chrome 153 on Linux, a local server on the same
machine, no throttling. Treat the times as a rough guide, not a phone benchmark.

| Measure | Value |
|---|---|
| Everything the page loads | 437,445 bytes (about 427 KB), of which the Public Suffix List is the large part |
| Same files compressed with gzip (computed locally, not measured over a network) | 121,949 bytes |
| Time from navigation until the checker is ready, median of 7 runs | 225 ms (range 193 to 304 ms) |
| Time for one check of a two-link message, mean of 200 runs | 0.17 ms |

Not measured: a real phone, a slow network, a hosted server.

## Limits

- Browsers older than ES2022 (no `#private` methods or `matchAll` with Unicode properties) cannot run it; the page says so instead of falling back to a server.
- The JavaScript and Python versions agree on the 568 vectors. That is evidence, not proof, that they agree on every input.
- Host-name processing for non-ASCII labels uses each browser's own implementation, so a very new or very old browser could differ on rare characters.
