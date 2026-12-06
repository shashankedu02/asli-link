# Real-world phishing check: protocol (committed BEFORE the first run)

Not edited after seeing results; any change goes in a dated note at the bottom.

## Source
`mitchellkrogza/Phishing.Database` (MIT licence), commit `87ffbb44977cf7cee2c324b66b92c6617dbb1e94`, file `phishing-links-ACTIVE.txt`
(about 789,000 community-reported phishing links). Nothing from it is copied here; the script clones the pinned commit.
Labels = membership of that list. The list is community-collected and noisy: some entries are compromised legitimate sites, some may be wrong.

## What is run
Every line, as a message, through the checker (Python). No network access beyond the clone. Counts per verdict; hosts are only ever written into the
report defanged (`example[.]com`) and at most 20 of them.

## Measures
1. **Verdict distribution** over all links.
2. **Safety invariant:** links judged `official`. Each one is reviewed by hand and explained (compromised official site, list error, or checker bug).
3. **Brand-targeting subset:** links whose host or path contains a registry organisation's brand token (the checker's own token list), and of those how many are flagged `impersonation_signals`.
4. **Hand review (me, limited):** 30 random flagged links and 30 random brand-token links judged `not_recognised`, to describe why. 60 links is not a rate.

## Predictions (written now)
- `not_recognised` is at least 90% of all links (most phishing names no Indian organisation: the intended abstention).
- Flagged `impersonation_signals` is between 0.2% and 5% of all links.
- `official` is at most 0.05% of links (under about 400) and those are mostly compromised or hosting-platform cases, not checker bugs.
- Of brand-token links, between 30% and 80% are flagged; the rest are brand words in paths of unrelated sites or names the checker abstains on.

## Limits stated in advance
- Phishing aimed at non-Indian brands is out of scope by design, so a low flagged share is expected and is not a miss rate.
- There is no matching sample of benign links here, so false-alarm rates are NOT measured by this run (see `docs/EVALUATION.md` for the small handwritten false-alarm sets).
- "Flagged" is evidence, not proof; list membership is not proof either.
