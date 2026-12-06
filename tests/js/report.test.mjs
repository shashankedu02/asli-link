import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createChecker } from "../../web/asli.js";
import { ReportError, buildReport, escapeHtml, reportHtml } from "../../web/report.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const vectors = JSON.parse(read("tests/report_vectors.json"));
const checker = createChecker({
  registryJson: JSON.parse(read("data/registry/entities.json")),
  observedJson: JSON.parse(read("data/registry/observed_bank_in.json")),
  pslText: read("data/psl/public_suffix_list.dat"),
  wordingJson: JSON.parse(read("data/wording/signals.json")),
});

test("every report vector matches the Python report exactly", () => {
  for (const c of vectors.cases) {
    const result = JSON.parse(JSON.stringify(checker.checkMessage(c.text)));
    let actual;
    try {
      actual = { report: buildReport(result, c.index, vectors.created_at) };
    } catch (e) {
      if (!(e instanceof ReportError)) throw e;
      actual = { error: e.message };
    }
    assert.deepEqual(actual, "report" in c ? { report: c.report } : { error: c.error }, c.text);
  }
});

test("printable page escapes everything and has no scripts or external files", () => {
  const evil = { ...vectors.cases[0].report, headline: '<img src=x onerror=alert(1)> & "q"', address: "http://a/<script>" };
  const html = reportHtml(evil);
  assert.ok(!html.includes("<img") && !html.includes("<script"));
  assert.ok(html.includes("&lt;img") && html.includes("Lead, not proof"));
  assert.ok(!/<(script|link|img|iframe|object|embed)\b|<[a-z][^>]*\s(src|href|on[a-z]+)=/i.test(html));
  assert.equal(escapeHtml(`<>&"'`), "&lt;&gt;&amp;&quot;&#39;");
});
