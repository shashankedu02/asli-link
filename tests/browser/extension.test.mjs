// Loads the built extension in headless Chrome and checks it works and makes no network requests.
// Run: python scripts/build_extension.py && node --test tests/browser/extension.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";

import { createRequire } from "node:module";

// require() honours NODE_PATH, so a globally installed Playwright works too.
const { chromium } = createRequire(import.meta.url)("playwright");

const extensionPath = resolve("dist/extension");
let context;
let popup;
const requests = [];

before(async () => {
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "asli-ext-")), {
    executablePath: process.env.CHROME_PATH,
    headless: false,
    args: ["--headless=new", "--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  let [worker] = context.serviceWorkers();
  let id;
  if (worker) id = new URL(worker.url()).host;
  else {
    // No service worker in this extension: find the id from the extensions page.
    const page = await context.newPage();
    await page.goto("chrome://extensions");
    id = await page.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name.startsWith("Asli Link"))?.id);
    await page.close();
  }
  popup = await context.newPage();
  popup.on("request", (r) => requests.push(r.url()));
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.waitForFunction(() => !document.getElementById("check").disabled);
});

after(async () => context?.close());

async function check(text) {
  await popup.fill("#text", text);
  await popup.click("#check");
  return popup.locator("#result").innerText();
}

test("an official bank.in link is judged official", async () => {
  assert.match(await check("https://sbi.bank.in/login"), /Official domain/);
});

test("a lookalike is flagged and a bank mention beside an unrelated link is not", async () => {
  assert.match(await check("Update KYC: http://sbi.bank.in@evil.example.com/"), /Impersonation signals/);
  assert.match(await check("SBI mutual fund factsheet https://www.amfiindia.com/research-information/mf-data"), /Not recognised/);
});

test("text with no link says so, and bracket tricks do not crash it", async () => {
  assert.match(await check("hello there"), /No link found/);
  const out = await check("http://[sbi.bank.in]");
  assert.doesNotMatch(out, /Official domain/);
});

test("the popup never says a link is safe and made no request outside the extension", async () => {
  const out = await check("https://example.com/");
  // "safe" may appear only inside the stated negations ("does not mean it is safe", "not the same as safe").
  const claims = out.replace(/does not mean it is safe/gi, "").replace(/not the same as safe/gi, "").replace(/never says a link is safe/gi, "");
  assert.doesNotMatch(claims, /\bsafe\b/i);
  assert.ok(requests.every((u) => u.startsWith("chrome-extension://") || u.startsWith("data:")), requests.join(", "));
});

test("the page's own policy refuses a request to another site (not just: none was made)", async () => {
  const before = requests.length;
  const outcome = await popup.evaluate(() =>
    fetch("https://example.com/").then(
      () => "allowed",
      () => "refused",
    ),
  );
  assert.equal(outcome, "refused");
  assert.ok(requests.slice(before).every((u) => !u.startsWith("https://example.com")), "no request left the extension");
});

test("it can be used from the keyboard alone: type, Tab to Check, Enter", async () => {
  await popup.fill("#text", "");
  await popup.focus("#text");
  await popup.keyboard.type("http://sbi.bank.in@evil.example.com/");
  await popup.keyboard.press("Tab");
  assert.equal(await popup.evaluate(() => document.activeElement.id), "check");
  await popup.keyboard.press("Enter");
  await popup.waitForFunction(() => /Impersonation signals/.test(document.getElementById("result").innerText));
  assert.equal(await popup.evaluate(() => document.getElementById("text").labels.length), 1, "the text box has a label");
});
