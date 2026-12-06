// Used by tests/test_property.py: checks every message in a JSON file and writes the results to another JSON file.
//   node tests/tools/property_runner.mjs IN.json OUT.json
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createChecker, LinkError } from "../../web/asli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const checker = createChecker({
  registryJson: JSON.parse(read("data/registry/entities.json")),
  observedJson: JSON.parse(read("data/registry/observed_bank_in.json")),
  pslText: read("data/psl/public_suffix_list.dat"),
  wordingJson: JSON.parse(read("data/wording/signals.json")),
});
const [input, output] = process.argv.slice(2);
const results = JSON.parse(readFileSync(input, "utf8")).map((text) => {
  try {
    return { result: JSON.parse(JSON.stringify(checker.checkMessage(text))) };
  } catch (e) {
    if (e instanceof LinkError) return { error: "LinkError" };
    return { crash: String(e) };
  }
});
writeFileSync(output, JSON.stringify(results));
