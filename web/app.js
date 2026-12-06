// The checker runs here, in the browser (asli.js). Pasted text is never sent anywhere: the only requests this page
// makes are for the page's own files and the registry / Public Suffix List data, once, when it loads.
// All user-controlled text is inserted with textContent, never innerHTML.

import { createChecker, LinkError } from "./asli.js";
import { buildReport, reportHtml } from "./report.js";

const form = document.getElementById("check");
const textarea = document.getElementById("text");
const submit = document.getElementById("submit");
const result = document.getElementById("result");
const template = document.getElementById("link-template");

const BADGES = {
  official: { label: "Official domain", cls: "is-official" },
  impersonation_signals: { label: "Impersonation signals", cls: "is-danger" },
  not_recognised: { label: "Not recognised", cls: "is-unknown" },
  cannot_check: { label: "Cannot check", cls: "is-muted" },
};

const SIGNAL_TITLES = {
  userinfo_trick: "Hidden real address",
  deceptive_suffix: "Official name in the wrong place",
  namespace_lookalike: "Fake namespace",
  brand_token: "Uses an official name",
  lookalike_label: "Lookalike spelling",
  mixed_script: "Mixed alphabets",
  claim_mismatch: "Message and link disagree",
  official_domain_in_path: "Official address inside another site",
  lure_words: "Phishing-style words",
  raw_ip: "Bare IP address",
};

const ADVICE = {
  impersonation_signals: [
    "Do not open the link or enter any details.",
    "Reach your bank or the department through its official app or by typing its address yourself.",
    "Report the message on Sanchar Saathi (Chakshu). If you have lost money, call 1930 now.",
  ],
  cannot_check: [
    "Do not open shortened links from unexpected messages.",
    "Go to the organisation's official site or app yourself.",
  ],
  not_recognised: [
    "Not recognised is not the same as safe. Do not enter bank details, OTPs or PINs on this site.",
    "If the message claims to be from a bank or government office, reach them through their official app instead.",
  ],
  official: [
    "The address belongs to the organisation shown. Still, no bank or department asks for your OTP, PIN or password.",
  ],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setBusy(busy) {
  result.setAttribute("aria-busy", String(busy));
  submit.disabled = busy;
  submit.textContent = busy ? "Checking…" : "Check";
}

function renderMessage(cls, title, body) {
  result.replaceChildren();
  const box = el("div", `card notice ${cls}`);
  box.append(el("p", "notice-title", title));
  if (body) box.append(el("p", "hint", body));
  result.append(box);
}

function renderLink(link) {
  const node = template.content.firstElementChild.cloneNode(true);
  const badge = BADGES[link.verdict] || BADGES.not_recognised;
  node.classList.add(badge.cls);
  node.querySelector(".badge").textContent = badge.label;
  node.querySelector(".link-headline").textContent = link.headline;

  const host = link.host || "";
  const owner = link.registrable || host;
  const ownerAt = owner ? host.lastIndexOf(owner) : -1;
  node.querySelector(".host-sub").textContent = ownerAt > 0 ? host.slice(0, ownerAt) : "";
  node.querySelector(".host-owner").textContent = ownerAt >= 0 ? host.slice(ownerAt) : host;
  node.querySelector(".owner-note").textContent = link.registrable
    ? `The part in bold, ${link.registrable}, is who actually owns this address.`
    : "";

  const signals = node.querySelector(".signals");
  for (const signal of link.signals) {
    const item = el("li", `signal signal-${signal.id}`);
    item.append(el("strong", null, SIGNAL_TITLES[signal.id] || signal.id), el("span", null, signal.message));
    signals.append(item);
  }
  if (!signals.children.length) signals.remove();

  const notes = node.querySelector(".notes");
  for (const note of link.notes) notes.append(el("li", null, note));
  if (!notes.children.length) notes.remove();
  return node;
}

/** Wording evidence sits beside the verdict and says so. It never changes the verdict above it. */
function renderWording(items) {
  const card = el("div", "card wording");
  card.append(
    el("h3", "wording-title", "Wording in the message"),
    el("p", "hint", "Phrases often used in scam messages. This is a note on the wording, not a verdict, and it did not change the result above."),
  );
  const list = el("ul", "wording-list");
  for (const item of items) {
    const li = el("li", `wording-item wording-${item.id}`);
    li.append(el("strong", null, item.label), el("span", "wording-quote", item.matched.map((m) => `\u201c${m}\u201d`).join("  ")), el("span", "wording-why", item.explanation));
    list.append(li);
  }
  card.append(list);
  return card;
}

/** Report buttons for a flagged link. The report is built here from the result alone; nothing is sent anywhere. */
function reportActions(data, index) {
  const box = el("div", "report-actions");
  const note = el("p", "hint", "Make a report you can send to the bank or Sanchar Saathi. It is a lead, not proof, and leaves out your message and the link's path and query.");
  const make = () => buildReport(JSON.parse(JSON.stringify(data)), index, new Date().toISOString().replace(/\.\d+Z$/, "Z"));
  const json = el("button", "ghost", "Download report (JSON)");
  json.type = "button";
  json.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(make(), null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "asli-link-report.json" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const print = el("button", "ghost", "Open printable report");
  print.type = "button";
  print.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([reportHtml(make())], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
  box.append(note, json, print);
  return box;
}

function renderResult(data) {
  result.replaceChildren();
  if (!data.links.length) {
    renderMessage("is-muted", "No link found.", "Paste a full address (for example https://…) or the whole message.");
    return;
  }
  const badge = BADGES[data.verdict] || BADGES.not_recognised;
  const summary = el("div", `card summary ${badge.cls}`);
  summary.append(el("p", "summary-label", badge.label), el("h2", "summary-headline", data.headline));
  if (data.claims.length) {
    summary.append(el("p", "hint", `The message mentions: ${data.claims.join(", ")}.`));
  }
  const advice = ADVICE[data.verdict] || [];
  if (advice.length) {
    const list = el("ul", "advice");
    for (const line of advice) list.append(el("li", null, line));
    summary.append(list);
  }
  result.append(summary);
  if (data.wording && data.wording.length) result.append(renderWording(data.wording));
  for (const [index, link] of data.links.entries()) {
    const card = renderLink(link);
    if (link.verdict === "impersonation_signals") card.append(reportActions(data, index));
    // With one link the summary already carries the verdict; the card keeps only the evidence.
    if (data.links.length === 1) card.classList.add("single");
    result.append(card);
  }
  summary.setAttribute("tabindex", "-1");
  summary.focus({ preventScroll: false });
}

let checker = null;

async function loadData(name) {
  const response = await fetch(new URL(`./data/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return name.endsWith(".json") ? response.json() : response.text();
}

async function startEngine() {
  const status = document.getElementById("engine-status");
  submit.disabled = true;
  try {
    const [registryJson, observedJson, pslText, wordingJson] = await Promise.all([
      loadData("registry/entities.json"),
      loadData("registry/observed_bank_in.json"),
      loadData("psl/public_suffix_list.dat"),
      loadData("wording/signals.json"),
    ]);
    checker = createChecker({ registryJson, observedJson, pslText, wordingJson });
    document.getElementById("registry-version").textContent = checker.registry.version;
    status.textContent = "Checks run on this device.";
    document.documentElement.dataset.engine = "ready";
  } catch (error) {
    status.textContent = "The checker could not load.";
    renderMessage("is-muted", "The checker could not load.", "Reload the page. If it keeps failing, your browser may be too old.");
  } finally {
    submit.disabled = false;
  }
}

function check(text) {
  if (!checker) {
    renderMessage("is-muted", "The checker is still loading.", "Try again in a moment.");
    return;
  }
  setBusy(true);
  try {
    renderResult(checker.checkMessage(text));
  } catch (error) {
    if (error instanceof LinkError) renderMessage("is-muted", "Could not check that.", error.message);
    else renderMessage("is-muted", "The check could not be completed.", "Please try again in a moment.");
  } finally {
    setBusy(false);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = textarea.value.trim();
  if (!text) {
    renderMessage("is-muted", "Paste a link or a message first.");
    textarea.focus();
    return;
  }
  check(text);
});

for (const chip of document.querySelectorAll("[data-sample]")) {
  chip.addEventListener("click", () => {
    textarea.value = chip.dataset.sample;
    check(textarea.value);
  });
}

/** A message shared to the installed app arrives as ?title=&text=&url=. Read it, then remove it from the address bar. */
export function sharedText(search) {
  const params = new URLSearchParams(search);
  return ["title", "text", "url"]
    .map((k) => (params.get(k) || "").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 5000);
}

async function start() {
  await startEngine();
  const shared = sharedText(location.search);
  if (location.search) history.replaceState(null, "", location.pathname + location.hash);
  if (shared) {
    textarea.value = shared;
    check(shared);
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

start();
