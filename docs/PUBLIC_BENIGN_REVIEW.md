# False-alarm check on ordinary links: review

Numbers: [PUBLIC_BENIGN.md](PUBLIC_BENIGN.md). Protocol and predictions: [PUBLIC_BENIGN_PROTOCOL.md](PUBLIC_BENIGN_PROTOCOL.md). This is the first run; nothing was changed afterwards.

## Result against predictions

| Prediction | Result |
|---|---|
| At most 5 links flagged | **Held.** 1 of 2,496 unique links flagged (0.04%). |
| No crash | Held: 0 errors. |
| No non-registry domain judged `official` | Held: see below. |

## What was found
- **1 flag, reviewed by hand:** `rethinkaadhaar[.]in`, signal `brand_token`. The host contains the token for the national ID programme. The site is an ordinary civil-society page, so by the protocol this is a **false alarm**. It is the same weakness the phishing run shows from the other side: a brand word inside an unrelated domain is evidence, not proof, and the report says "lookalike evidence", never "phishing".
- **35 links judged `official`:** all are `.gov.in` or `.nic.in` hosts (for example `eci.gov.in`, `india.gov.in`, `www.mohfw.gov.in`). That verdict means "inside a restricted government namespace", which is the rule, so these are correct by design. It is **not** a claim the page is safe.
- **5 `cannot_check`:** link shorteners (`bit.ly`, `t.co`, `tinyurl.com`, `tiny.cc`, `ow.ly`), as designed: the real destination is hidden.
- The other 2,455 were "not recognised", which says nothing either way.

## Caveats
One list family, ordinary-by-selection, links checked without message text. 1 in about 2,500 is a small count; its confidence interval is wide (roughly 0.01% to 0.2%). It does not cover messages that name a bank next to an unrelated link; the handwritten evaluation covers that case (0 of 9).
