// Wording signals in the browser build: same rules, same behaviour as tests/test_wording.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { WordingRulesError, analyzeWording, createChecker, loadWordingRules } from "../../web/asli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const wordingJson = JSON.parse(read("data/wording/signals.json"));
const rules = loadWordingRules(wordingJson);
const make = (w = wordingJson) =>
  createChecker({
    registryJson: JSON.parse(read("data/registry/entities.json")),
    observedJson: JSON.parse(read("data/registry/observed_bank_in.json")),
    pslText: read("data/psl/public_suffix_list.dat"),
    wordingJson: w,
  });
const ids = (text) => analyzeWording(text, rules).map((s) => s.id);

test("signals fire on scam-style wording", () => {
  assert.ok(ids("Your SBI account will be blocked today").includes("account_block_threat"));
  assert.ok(ids("Your KYC is pending, update now").includes("kyc_or_pan_update"));
  assert.ok(ids("You have won a lucky draw").includes("prize_or_refund_lure"));
  assert.ok(ids("Verify within 2 hours").includes("pay_or_act_now"));
  assert.ok(ids("Please share your OTP").includes("asks_for_secret"));
  assert.ok(ids("apna otp bataiye").includes("asks_for_secret"));
});

test("genuine-style bank messages stay quiet", () => {
  for (const text of [
    "Never share your OTP, PIN or password with anyone. -SBI",
    "Do not share your OTP with anyone. OTP is 482913 for txn of Rs 500",
    "Your KYC was successfully updated. Thank you.",
    "Your refund of Rs 200 has been credited to your account ending 4321.",
    "OTP kisi se share na kare",
    "",
  ]) assert.deepEqual(ids(text), [], text);
});

test("wording never changes a verdict", () => {
  const withWords = make();
  const noRules = make({ ...wordingJson, signals: wordingJson.signals.map((s) => ({ ...s, patterns: ["(?!)"] })) });
  for (const text of [
    "Update KYC immediately: https://sbi.bank.in/kyc",
    "Your account will be blocked https://unknown-site.example",
    "Share your OTP https://bit.ly/x",
  ]) {
    const a = withWords.checkMessage(text);
    const b = noRules.checkMessage(text);
    assert.equal(a.verdict, b.verdict);
    assert.equal(a.headline, b.headline);
    assert.deepEqual(a.links, b.links);
  }
});

test("broken or missing rules fail closed", () => {
  assert.throws(() => make(null), WordingRulesError);
  assert.throws(() => loadWordingRules({ version: "x", negation: "(", negation_window: 5, signals: [] }), WordingRulesError);
});
