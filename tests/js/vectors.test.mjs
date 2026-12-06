// Conformance: the JavaScript checker must reproduce every vector the Python checker produced.
// Run:  node --test tests/js/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createChecker, editDistance, LinkError, PublicSuffixList, RegistryError, loadRegistry, scripts, skeleton } from "../../web/asli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const vectors = JSON.parse(read("tests/vectors.json"));
const checker = createChecker({
  registryJson: JSON.parse(read("data/registry/entities.json")),
  observedJson: JSON.parse(read("data/registry/observed_bank_in.json")),
  pslText: read("data/psl/public_suffix_list.dat"),
  wordingJson: JSON.parse(read("data/wording/signals.json")),
});
const psl = PublicSuffixList.fromText(read("data/psl/public_suffix_list.dat"));

test("registry version matches the vectors", () => {
  assert.equal(checker.registry.version, vectors.registry_version);
});

test("every message vector matches the Python result", () => {
  const failures = [];
  for (const v of vectors.messages) {
    let actual;
    try {
      actual = { result: checker.checkMessage(v.text) };
    } catch (e) {
      if (!(e instanceof LinkError)) throw e;
      actual = { error: "LinkError" };
    }
    try {
      if ("error" in v) assert.deepEqual(actual, { error: v.error });
      else assert.deepEqual(JSON.parse(JSON.stringify(actual.result)), v.result);
    } catch (e) {
      failures.push(`${JSON.stringify(v.text.slice(0, 80))}\n${e.message.split("\n").slice(0, 14).join("\n")}`);
    }
  }
  assert.equal(failures.length, 0, `${failures.length} of ${vectors.messages.length} vectors differ:\n\n${failures.slice(0, 8).join("\n\n")}`);
});

test("public suffix splitting", () => {
  for (const v of vectors.psl) {
    const p = psl.split(v.host);
    assert.deepEqual(
      { suffix: p.suffix, registrable: p.registrable, subdomain: p.subdomain, label: p.label, listed: psl.isListed(p.suffix) },
      { suffix: v.suffix, registrable: v.registrable, subdomain: v.subdomain, label: v.label, listed: v.listed },
      v.host,
    );
  }
});

test("skeleton", () => {
  for (const v of vectors.skeleton) assert.equal(skeleton(v.text), v.skeleton, v.text);
});

test("scripts", () => {
  for (const v of vectors.scripts) assert.deepEqual([...scripts(v.text)].sort(), v.scripts, v.text);
});

test("edit distance", () => {
  for (const v of vectors.edit_distance) assert.equal(editDistance(v.a, v.b, v.limit), v.distance, `${v.a}/${v.b}/${v.limit}`);
});

test("a malformed registry is refused (fail closed)", () => {
  assert.throws(() => loadRegistry({ schema: 2 }), RegistryError);
  assert.throws(() => loadRegistry({ schema: 1, namespaces: [] }), RegistryError);
  const good = JSON.parse(read("data/registry/entities.json"));
  const bad = structuredClone(good);
  bad.entities[0].bank_in = ["not-a-bank-in.com"];
  assert.throws(() => loadRegistry(bad), RegistryError);
});

test("the checker never calls a link safe", () => {
  for (const v of vectors.messages) {
    if (!("result" in v)) continue;
    for (const link of v.result.links) assert.doesNotMatch(link.headline.toLowerCase().replace("does not mean it is safe", ""), /\bsafe\b|\bgenuine\b|\btrusted\b/);
  }
});

test("asli.js makes no network or storage calls", () => {
  const source = read("web/asli.js")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|import\s*\(/);
});
