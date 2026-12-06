# False-alarm check on ordinary links: protocol and predictions (written before the first run)

**Source:** Citizen Lab `test-lists` at `d7a44556dedb3433a21ecc89b2a471eb25cc9cfd`, files `lists/in.csv` (India) and `lists/global.csv`: curated lists of ordinary, mostly well-known websites (news, government, culture, tools). MIT-style public data from GitHub.

**What this is:** a measure of how often Asli Link raises an impersonation signal on links that are, by selection, ordinary sites. **What it is not:** "typical traffic". The lists are chosen for censorship research, they skew to news, rights groups and adult/gambling sites, and they are not messages: each link is checked on its own, with no message text.

**Method:** read the `url` column of both files, drop exact duplicates, run `Checker.check_message(url)` on each, count verdicts, and **review every flagged link by hand**. A flag on a genuinely ordinary site counts as a false alarm; a flag that is correct (for example a real lookalike inside the list) is reported as such.

**Predictions (fixed now):**
- Links flagged `impersonation_signals`: **at most 5 in total** (at most 0.2%).
- Links judged `official`: not predicted; reported as is.
- Crashes: none.
- No link in these lists is judged `official` if its registrable domain is not in the registry (invariant).

**Rules:** the first run is recorded and never edited; a later fix is labelled tuned.
