# Second real-world phishing run: protocol and predictions (written before the run)

**Why a second run.** The first run ([PUBLIC_PHISHING_REVIEW.md](PUBLIC_PHISHING_REVIEW.md)) missed its prediction, and the checker was then changed (`official_domain_in_path`) after reading samples from it. That second state is tuned on the first list. This run uses a **different, disjoint list from the same repository and commit** and changes **nothing** in the checker beforehand.

- Source: `mitchellkrogza/Phishing.Database` at `87ffbb44977cf7cee2c324b66b92c6617dbb1e94`, file `phishing-links-INACTIVE.txt` (129,553 lines; links that were reported and are no longer live; disjoint from the ACTIVE file the first run used and the checker was tuned on).
- Same method as the first run: every link through `Checker.check_message`; "brand-token link" means the lowercase link contains a registry brand token of three or more letters.
- Caveat fixed in advance: the INACTIVE list may skew older, so its brands and path habits can differ.

## Predictions (fixed now, informed by the first run's corrected expectation)
- Links judged `official`: **0**.
- Brand-token links flagged: **between 15% and 35%** of brand-token links.
- All links flagged: **between 0.1% and 0.6%**.
- No crash.

## Rules
The result is written to `docs/PUBLIC_PHISHING_RUN2.md` as it comes, with prediction against outcome. It is not tuned afterwards; a later change is labelled.
