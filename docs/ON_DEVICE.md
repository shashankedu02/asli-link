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

`tests/vectors.json` holds 871 inputs and the output the **Python** checker gives for each. They come from the 234
evaluation cases, hand-written edge cases (IDN, punycode, ports, IP literals, userinfo tricks, soft hyphens,
zero-width spaces), 300 seeded mutations of registry domains and 250 seeded hostile random inputs. Both implementations must reproduce all of it:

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

## Installing it and sharing a message to it

The page is an installable web app: `manifest.webmanifest` (standalone display, 192, 512 and maskable icons) and a
service worker (`sw.js`) that caches the page, the script files and the registry and Public Suffix List data on first
visit. After one visit it opens and checks with the network off. Requests go to the network first so updates arrive
when you are online, and fall back to the cache.

The manifest also declares a **share target**: on a browser that supports it, "Share" in a messaging app lists Asli Link,
and the shared text is checked on arrival. The shared text comes in on the address (`?text=`), so the page removes it from
the address bar immediately and the service worker never stores it (both are tested).

What is tested: the manifest and icons, a shared message being checked and removed from the address bar, opening and
checking offline after one visit, and the cache holding no shared text, all in headless Chrome.
**What is not tested:** installing on a real Android phone and sharing from a real SMS or WhatsApp app. Share targets
work on Chrome for Android and not on iOS Safari. Until someone tries it on a device, treat the share feature as
"implemented and tested in a browser engine, not verified on a phone".

## Limits

- Browsers older than ES2022 (no `#private` methods or `matchAll` with Unicode properties) cannot run it; the page says so instead of falling back to a server.
- The JavaScript and Python versions agree on the 871 shared. That is evidence, not proof, that they agree on every input.
- Host-name processing for non-ASCII labels uses each browser's own implementation, so a very new or very old browser could differ on rare characters.
