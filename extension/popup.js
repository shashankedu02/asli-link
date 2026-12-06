// Runs the same checker as the web page (asli.js) on packaged data. No network requests are made: the only fetches are for files
// inside this extension. Result text is inserted with textContent, never innerHTML.
import { createChecker, LinkError } from "./asli.js";

const $ = (id) => document.getElementById(id);
const BADGES = {
  official: ["Official domain", "is-official"],
  impersonation_signals: ["Impersonation signals", "is-danger"],
  not_recognised: ["Not recognised", "is-unknown"],
  cannot_check: ["Cannot check", "is-muted"],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let checker = null;
async function load() {
  const get = async (path, kind) => {
    const response = await fetch(chrome.runtime.getURL(path));
    if (!response.ok) throw new Error(`could not load ${path}`);
    return kind === "json" ? response.json() : response.text();
  };
  const [registryJson, observedJson, pslText, wordingJson] = await Promise.all([
    get("data/registry/entities.json", "json"),
    get("data/registry/observed_bank_in.json", "json").catch(() => null),
    get("data/psl/public_suffix_list.dat", "text"),
    get("data/wording/signals.json", "json"),
  ]);
  checker = createChecker({ registryJson, observedJson, pslText, wordingJson });
}

function render(result) {
  const out = $("result");
  out.replaceChildren();
  if (!result.links.length) {
    out.append(el("p", "muted", "No link found in that text."));
    return;
  }
  for (const link of result.links) {
    const box = el("div", "link");
    const [label, cls] = BADGES[link.verdict] ?? ["Unknown", "is-muted"];
    box.append(el("span", `badge ${cls}`, label), el("p", null, link.host || link.link || ""), el("p", null, link.headline));
    if (link.signals.length) {
      const ul = el("ul");
      for (const s of link.signals) ul.append(el("li", null, s.message));
      box.append(ul);
    }
    out.append(box);
  }
  if (result.wording?.length) {
    const box = el("div", "link");
    box.append(el("p", "muted", "Wording in the message (evidence only, does not change the result):"));
    const ul = el("ul");
    for (const w of result.wording) ul.append(el("li", null, `${w.label}: ${w.matched.map((m) => `\u201c${m}\u201d`).join(" ")}`));
    box.append(ul);
    out.append(box);
  }
}

function run() {
  try {
    render(checker.checkMessage($("text").value));
  } catch (error) {
    $("result").replaceChildren(el("p", "error", error instanceof LinkError ? error.message : "Could not check that text."));
  }
}

$("check").addEventListener("click", run);
$("tab").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https?:/i.test(tab.url)) {
    $("text").value = tab.url;
    run();
  } else {
    $("result").replaceChildren(el("p", "error", "This tab has no web address to check."));
  }
});

load().then(
  () => $("check").removeAttribute("disabled"),
  () => $("result").replaceChildren(el("p", "error", "The extension's data could not be loaded.")),
);
$("check").setAttribute("disabled", "");
