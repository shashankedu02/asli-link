# Second real-world phishing run: result against predictions

Numbers: [PUBLIC_PHISHING_RUN2.md](PUBLIC_PHISHING_RUN2.md). Protocol and predictions (committed first): [PUBLIC_PHISHING_RUN2_PROTOCOL.md](PUBLIC_PHISHING_RUN2_PROTOCOL.md). The checker was **not changed** between the protocol and this run. List: `phishing-links-INACTIVE.txt`, 129,553 lines, disjoint from the list the checker was tuned on.

| Prediction | Result | Verdict |
|---|---|---|
| 0 links judged `official` | 0 | held |
| 15-35% of brand-token links flagged | 33 of 265 = **12.5%** | **missed** (below the range) |
| 0.1-0.6% of all links flagged | 282 of 129,553 = 0.22% | held |
| No crash | none | held |

So the corrected expectation from the first run was still too high: on a list the checker had not been tuned on, about one brand-token link in eight was flagged, against one in four on the tuned list. That gap is the size of the tuning effect plus the difference between lists, and the two cannot be separated from these data.

## Hand look at 30 brand-token links that were not recognised
Sample seeded as in the first run; a look, not a rate.
- **Most are short tokens inside unrelated words** (`sbi` in `johnnysbikegarage`, `osbih`, `lkttollsbill`; `usps` look-alikes aimed at a brand outside the registry). Not misses.
- **Phishing aimed at brands outside the registry** (USPS, Colissimo, ING, Interac, Meta, webmail): not recognised by design.
- **A real Indian-brand gap:** compromised sites that host a bank's name as a *path folder*, for example `.../unionbank/online/login` on an unrelated host (three of the 30). The checker looks for registry **domains** in a path, not brand **words**, so these come back "not recognised".

## Decision on that gap
Not changed. A word in a path is weak evidence (news pages and blogs use bank names in paths), and tuning on this list would spoil the second run as a check. If added later it must be labelled tuned, tested against the ordinary-links list for false alarms (currently 1 in 2,496), and measured on a third list.

## Caveats
The INACTIVE list may skew older. Labels are the list's own membership and are noisy. No claim about phishing recall: most phishing targets brands outside the registry.
