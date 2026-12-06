# Wording signals

Asli Link's verdict is about the **link**. Wording signals are a second, separate note about the **text around the
link**: phrases that scam messages lean on. They appear in their own box under the verdict, and the box says it did
not change the result.

## What they can and cannot do

- They never change a verdict. Tests run every message with the rules switched off and require an identical verdict,
  headline and link results (`tests/test_wording.py`, `tests/js/wording.test.mjs`).
- They never make an unknown link "safe" or an official link anything else. An official domain with pressure wording
  stays *official*, and the wording is shown beside it.
- They run on the message with its links removed, so words inside a URL are not counted twice.
- They are a rule file, not a model. Nothing is learned from messages and nothing leaves the device.

## The five signals

| id | what it looks for |
|---|---|
| `account_block_threat` | account, card or UPI "will be blocked / suspended / closed" (and Hindi written in English letters, such as "band ho jayega") |
| `kyc_or_pan_update` | KYC, PAN or Aadhaar "pending / expired / update now / verify" |
| `prize_or_refund_lure` | "you have won", lucky draw, cashback, refund or reward points that are pending, waiting or expiring |
| `pay_or_act_now` | "immediately", "within 2 hours", "expires today", "abhi click karein" |
| `asks_for_secret` | share, send or enter an OTP, PIN, CVV or password ("apna otp bataiye") |

Rules live in `data/wording/signals.json`, in ASCII only, so Python and JavaScript read each pattern identically. The
shared vector file (`tests/vectors.json`) includes messages that exercise them, and both checkers must match it.

## Avoiding false alarms

Real banks send "Never share your OTP" and "OTP is 482913. Do not share it with anyone". A negation word in the 30
characters before a match (`never`, `do not`, `don't`, `mat`, `nahi`, `na kare` and a few more) switches that match
off. The tests include genuine-style messages (OTP notices, debit alerts, EMI reminders, "KYC successfully updated",
"refund credited") that must produce no signal at all.

## What this cannot detect

- **Other languages and scripts.** English and Hindi in English letters only. Hindi in Devanagari, Kannada, Tamil and
  others are not covered.
- **New wording.** A scam that avoids these phrases triggers nothing. No signal does not mean the message is safe.
- **Messages with no urgency words at all**, such as a polite "please log in to view your statement" with a fake link.
  That case is only caught, if at all, by the link checks.
- **Genuine messages that use the same words.** A real "refund pending" notice from a tax office or a real "KYC
  expires" notice from a bank will show the note. That is why it is shown as evidence with the matched words, so you
  can judge it.
- **Negation tricks.** A scammer who writes "do not delay, share your OTP" within 30 characters of the match would
  switch the `asks_for_secret` note off. The link checks still apply.
- **Meaning.** Matching is by phrase. The rules do not understand the message.

## How the rules were checked

Positive and negative cases for each signal are in `tests/test_wording.py`. The test messages were written for the
tests. They are **not** a sample of real messages, so they say the rules do what they were written to do, not how
often they are right in the wild. A real-message false-alarm review needs messages collected with consent; it has not
been done. Do not quote a detection rate for these signals.

## Adding a rule

1. Add a pattern to `data/wording/signals.json` (ASCII, case-insensitive, no lookbehind).
2. Add at least one positive case and one genuine-style negative case to `tests/test_wording.py`.
3. Run `python scripts/make_vectors.py`, then `pytest` and `node --test tests/js/`.
