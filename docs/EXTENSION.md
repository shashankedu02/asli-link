# The browser extension: what it can and cannot do

- **Permissions:** `activeTab` only. No host permissions, no background script, no content scripts, no web-accessible resources. A test (`tests/test_extension.py`) fails if any of those appear.
- **Network:** the shipped scripts contain no network call except reading the extension's own bundled files. The page CSP forbids remote code and any connection except to itself. Tests scan the scripts for `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `eval`, `new Function` and for any `chrome.tabs` call other than reading the active tab.
- **Reproducible zip:** `python -m scripts.package_extension` writes `dist/asli-link-extension.zip` with sorted entries and fixed timestamps and prints its SHA-256. Two builds from the same source give the same hash (tested), so you can rebuild it and compare. The hash changes whenever any source file changes, so none is written here.
- **Store listing wording:** it checks links in a message on your device and shows evidence. It does not say a link is safe or that it is a scam.
- **Not tested:** Firefox or Safari versions of the extension (it is Manifest V3 for Chrome and Edge); behaviour on a real device.
