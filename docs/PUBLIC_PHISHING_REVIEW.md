# Real-world phishing check: hand review

Numbers: [PUBLIC_PHISHING.md](PUBLIC_PHISHING.md). Protocol and predictions (committed before any run): [PUBLIC_PHISHING_PROTOCOL.md](PUBLIC_PHISHING_PROTOCOL.md).

## Predictions against what happened

| Prediction (written first) | Outcome |
|---|---|
| No link judged `official` | Held: 0 of 789,054, both before and after the change below. |
| 30-80% of links that contain a registry brand token are flagged | **Missed.** First run: 553 of 2,402 = 23.0%. The prediction was too optimistic. |

The first-run figure is the honest one. The generated file now shows the second run, which includes a change made after reading samples (below), so it is tuned on this data and is **not** a held-out result.

## What the review of 60 sampled links showed

Hand-read: 30 flagged links and 30 brand-token links that were "not recognised". Sixty links is a look, not a rate.

- **Flagged links** were mostly lookalikes of SBI and of non-Indian banks that happen to share a registry token. The flags were reasonable on the ones read.
- **Many "not recognised" brand-token hits are short tokens inside unrelated words.** The token match is loose by design for tokens of four or more letters, so these are noise, not misses.
- **Real misses:** Indian-brand lures where the brand sits only in the *path* of an unrelated domain, for example `check-acc6.tk/h/cib-infinity.icicibank.co.in/...` and `.../unionbank/online-banking/otp2.php`. The checker looked at the host, so these came back "not recognised".

## Change made after the review

New signal `official_domain_in_path`: a curated official domain (or an address in a restricted `.bank.in` / `.gov.in` namespace) written whole into the path of a different site is evidence of impersonation. Archive and translator hosts are exempt (short fixed list). It is tested on 16 new handwritten cases (8 impostors, 8 benign) and 924 shared vectors in both implementations. The cases were written *after* seeing the misses, so they check the code does what was intended, not that it generalises.

Effect on the real list: impersonation flags went from 1,996 to 2,002 (+6). That is small. Most of the missed path lures name domains the registry does not hold (`icicibank.co.in` is not in it), so the registry, not the rule, is the limit.

## Known cost

A harmless page that merely mentions an official domain in its path is flagged, for example `en.wikipedia.org/wiki/Icicibank.com`. This is recorded as a "flagged by design" case in the evaluation. The wording says the path *contains* the address; it does not say the link is phishing.

## Caveats

- List membership is the only label; the list is community-collected and noisy.
- Phishing aimed at brands outside the registry (most of it) is not recognised by design, so none of these shares is a miss rate.
- No benign sample was run on the real list, so this says nothing about real-world false alarms. The 1 in 56 benign false alarm comes from the handwritten set.
