// Asli Link checker, in the browser. A line-for-line port of the Python package in asli/.
//
// Rules this file keeps:
//   * no network access: links are parsed, never opened, and nothing here uses fetch or XMLHttpRequest;
//   * the default verdict is "not_recognised", never "safe";
//   * a malformed registry throws RegistryError (fail closed).
//
// The Python and JavaScript versions are held together by tests/vectors.json: both must produce the same
// output for every case in that file (see tests/test_vectors.py and tests/js/vectors.test.mjs).

import { COMBINING_RANGES, LETTER_RANGES, SCRIPT_WORDS } from "./unicode_tables.js";

export const MAX_TEXT_CHARS = 5000;
export const MAX_LINKS = 20;

export class LinkError extends Error {}
export class RegistryError extends Error {}
export class WordingRulesError extends Error {}

export const Verdict = Object.freeze({
  CANNOT_CHECK: "cannot_check",
  OFFICIAL: "official",
  IMPERSONATION: "impersonation_signals",
  NOT_RECOGNISED: "not_recognised",
});

const SEVERITY = {
  [Verdict.IMPERSONATION]: 0,
  [Verdict.CANNOT_CHECK]: 1,
  [Verdict.NOT_RECOGNISED]: 2,
  [Verdict.OFFICIAL]: 3,
};

const IMPERSONATION_SIGNALS = new Set([
  "userinfo_trick",
  "official_domain_in_path",
  "deceptive_suffix",
  "namespace_lookalike",
  "brand_token",
  "lookalike_label",
  "mixed_script",
  "claim_mismatch",
]);

// Hosts that legitimately show another site's address in their path (archives and translators). Mirrors asli/checker.py.
const PATH_EXEMPT_HOSTS = new Set(["web.archive.org", "archive.org", "archive.ph", "archive.is", "translate.goog", "translate.google.com"]);

const isWord = (c) => c !== "" && (/[a-z0-9]/.test(c) || c === "-");

/** True if the address in `text` ends at `end`: the next char is not a word char, and not a '.' that continues into more name. Mirrors _ends_address. */
function endsAddress(text, end) {
  const after = text[end] ?? "";
  if (isWord(after)) return false;
  return !(after === "." && end + 1 < text.length && /[a-z0-9]/.test(text[end + 1]));
}

/** True if `domain` appears in `path` as a whole address (not inside a longer word or domain). Mirrors path_mentions in asli/checker.py. */
function pathMentions(path, domain) {
  const text = path.toLowerCase();
  let start = text.indexOf(domain);
  while (start !== -1) {
    if (!isWord(start ? text[start - 1] : "") && endsAddress(text, start + domain.length)) return true;
    start = text.indexOf(domain, start + 1);
  }
  return false;
}

/** An address ending in a restricted namespace (for example www.incometax.gov.in) written in `path`, or null. Mirrors path_namespace_address. */
function pathNamespaceAddress(path, suffix) {
  const text = path.toLowerCase();
  const marker = `.${suffix}`;
  let start = text.indexOf(marker);
  while (start !== -1) {
    const end = start + marker.length;
    let labelStart = start;
    while (labelStart > 0 && (/[a-z0-9]/.test(text[labelStart - 1]) || "-.".includes(text[labelStart - 1]))) labelStart -= 1;
    if (labelStart < start && endsAddress(text, end)) return text.slice(labelStart, end).replace(/^\.+/, "");
    start = text.indexOf(marker, start + 1);
  }
  return null;
}

const NAMESPACE_LOOKALIKES = ["bankin", "bank-in", "bank_in", "govin", "gov-in", "gov_in", "nicin", "nic-in"];

// ---------------------------------------------------------------------------------------- punycode (RFC 3492)

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta, numPoints, first) {
  let k = 0;
  delta = first ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  for (; delta > ((BASE - T_MIN) * T_MAX) >> 1; k += BASE) delta = Math.floor(delta / (BASE - T_MIN));
  return Math.floor(k + ((BASE - T_MIN + 1) * delta) / (delta + SKEW));
}

const digitToBasic = (d) => String.fromCharCode(d + 22 + 75 * (d < 26));

export function punycodeEncode(input) {
  const cps = Array.from(input, (c) => c.codePointAt(0));
  let out = cps.filter((c) => c < 0x80).map((c) => String.fromCharCode(c));
  const basicLength = out.length;
  let handled = basicLength;
  if (basicLength) out.push("-");
  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;
  while (handled < cps.length) {
    let m = Infinity;
    for (const c of cps) if (c >= n && c < m) m = c;
    delta += (m - n) * (handled + 1);
    n = m;
    for (const c of cps) {
      if (c < n) delta++;
      if (c === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
          if (q < t) break;
          out.push(digitToBasic(t + ((q - t) % (BASE - t))));
          q = Math.floor((q - t) / (BASE - t));
        }
        out.push(digitToBasic(q));
        bias = adapt(delta, handled + 1, handled === basicLength);
        delta = 0;
        handled++;
      }
    }
    delta++;
    n++;
  }
  return out.join("");
}

export function punycodeDecode(input) {
  if (!input) throw new Error("bad punycode");
  const output = [];
  let basic = input.lastIndexOf("-");
  if (basic < 0) basic = 0;
  for (let j = 0; j < basic; j++) {
    if (input.charCodeAt(j) >= 0x80) throw new Error("bad punycode");
    output.push(input.charCodeAt(j));
  }
  let i = 0;
  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  for (let index = basic > 0 ? basic + 1 : 0; index < input.length; ) {
    const oldi = i;
    for (let w = 1, k = BASE; ; k += BASE) {
      if (index >= input.length) throw new Error("bad punycode");
      const code = input.charCodeAt(index++);
      const digit = code - 48 < 10 ? code - 22 : code - 65 < 26 ? code - 65 : code - 97 < 26 ? code - 97 : BASE;
      if (digit >= BASE) throw new Error("bad punycode");
      i += digit * w;
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const len = output.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff) throw new Error("bad punycode");
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
}

// ---------------------------------------------------------------------------------------- Unicode helpers

function inRanges(ranges, cp) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (cp < r[0]) hi = mid - 1;
    else if (cp > r[1]) lo = mid + 1;
    else return r;
  }
  return null;
}

const isCombining = (ch) => inRanges(COMBINING_RANGES, ch.codePointAt(0)) !== null;

/** Same as Python lookalike.scripts(): the first word of each letter's Unicode name. */
export function scripts(text) {
  const found = new Set();
  for (const ch of text) {
    const r = inRanges(LETTER_RANGES, ch.codePointAt(0));
    if (r) found.add(SCRIPT_WORDS[r[2]]);
  }
  return found;
}

export const isMixedScript = (label) => scripts(label).size > 1;

// Non-Latin or decorated characters that commonly impersonate Latin letters (same table as asli/lookalike.py).
const UNICODE_TO_LATIN = new Map(
  Object.entries({
    "а": "a", "в": "b", "е": "e", "ё": "e", "һ": "h", "і": "i", "ї": "i", "ј": "j", "к": "k", "ӏ": "l",
    "м": "m", "н": "h", "о": "o", "р": "p", "с": "c", "т": "t", "у": "y", "х": "x", "ԁ": "d", "ԛ": "q",
    "ԝ": "w", "ѕ": "s", "ь": "b", "ɡ": "g",
    "α": "a", "β": "b", "ε": "e", "η": "n", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t",
    "υ": "u", "χ": "x", "ω": "w",
    "ı": "i", "ł": "l", "ø": "o", "đ": "d", "ħ": "h",
  }),
);

const ASCII_SEQUENCES = [["rn", "m"], ["vv", "w"], ["cl", "d"]];
const ASCII_CHARS = new Map(
  Object.entries({ "0": "o", "1": "l", "3": "e", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "!": "i", "|": "l" }),
);

export function skeleton(text) {
  text = text.toLowerCase().normalize("NFKD");
  const out = [];
  for (const ch of text) {
    if (isCombining(ch)) continue;
    out.push(UNICODE_TO_LATIN.get(ch) ?? ch);
  }
  let result = out.join("").replaceAll("-", "").replaceAll("_", "");
  for (const [seq, rep] of ASCII_SEQUENCES) result = result.replaceAll(seq, rep);
  return Array.from(result, (ch) => ASCII_CHARS.get(ch) ?? ch).join("");
}

/** Optimal-string-alignment distance. Returns limit + 1 once the distance must exceed `limit`. */
export function editDistance(a, b, limit = null) {
  if (a === b) return 0;
  const A = Array.from(a);
  const B = Array.from(b);
  if (limit !== null && Math.abs(A.length - B.length) > limit) return limit + 1;
  let prev2 = [];
  let prev = Array.from({ length: B.length + 1 }, (_, k) => k);
  for (let i = 1; i <= A.length; i++) {
    const ca = A[i - 1];
    const cur = new Array(B.length + 1).fill(0);
    cur[0] = i;
    for (let j = 1; j <= B.length; j++) {
      const cb = B[j - 1];
      const cost = ca === cb ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && ca === B[j - 2] && A[i - 2] === cb) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    if (limit !== null && Math.min(...cur) > limit) return limit + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[prev.length - 1];
}

export function distanceLimit(length) {
  if (length < 5) return 0;
  if (length < 9) return 1;
  return 2;
}

// ---------------------------------------------------------------------------------------- Public Suffix List

export class PublicSuffixList {
  constructor(rules, exceptions, wildcards) {
    this.rules = rules;
    this.exceptions = exceptions;
    this.wildcards = wildcards;
  }

  static fromText(text) {
    const rules = new Set();
    const exceptions = new Set();
    const wildcards = new Set();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("//")) continue;
      const rule = line.split(/\s+/)[0].toLowerCase();
      if (rule.startsWith("!")) exceptions.add(rule.slice(1));
      else if (rule.startsWith("*.")) wildcards.add(rule.slice(2));
      else rules.add(rule);
    }
    return new PublicSuffixList(rules, exceptions, wildcards);
  }

  suffixOf(host) {
    const labels = host.split(".");
    const best = labels[labels.length - 1];
    for (let i = 0; i < labels.length; i++) {
      const candidate = labels.slice(i).join(".");
      if (this.exceptions.has(candidate)) return labels.slice(i + 1).join(".");
      if (this.rules.has(candidate)) return candidate;
      const parent = labels.slice(i + 1).join(".");
      if (parent && this.wildcards.has(parent)) return candidate;
    }
    return best;
  }

  isListed(suffix) {
    const dot = suffix.indexOf(".");
    const parent = dot < 0 ? "" : suffix.slice(dot + 1);
    return this.rules.has(suffix) || (parent !== "" && this.wildcards.has(parent));
  }

  split(host) {
    host = host.toLowerCase().replace(/\.+$/, "");
    const suffix = this.suffixOf(host);
    if (host === suffix) return { host, suffix, registrable: null, subdomain: "", label: null };
    const headLabels = host.slice(0, host.length - suffix.length - 1).split(".");
    const registrable = `${headLabels[headLabels.length - 1]}.${suffix}`;
    return {
      host,
      suffix,
      registrable,
      subdomain: headLabels.slice(0, -1).join("."),
      label: registrable.slice(0, registrable.length - suffix.length - 1),
    };
  }
}

// ---------------------------------------------------------------------------------------- registry

const KINDS = new Set(["bank", "government", "institution"]);

function cleanDomain(value, where) {
  if (typeof value !== "string" || !value || value !== value.trim().toLowerCase() || value.includes("/") || !value.includes(".")) {
    throw new RegistryError(`${where}: invalid domain ${JSON.stringify(value)}`);
  }
  return value;
}

function strList(item, key, where) {
  const value = item[key];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v.trim())) {
    throw new RegistryError(`${where}: '${key}' must be a list of non-empty strings`);
  }
  return value.map((v) => v.trim().toLowerCase());
}

/** Validate registry JSON (entities.json) and the optional observed_bank_in.json. Throws RegistryError. */
export function loadRegistry(data, observed = null) {
  if (!data || data.schema !== 1) throw new RegistryError("unsupported registry schema");
  const namespaces = (data.namespaces ?? []).map((ns, i) => {
    if (!["bank", "government"].includes(ns.kind)) throw new RegistryError(`namespace ${i}: unknown kind`);
    return { suffix: ns.suffix, kind: ns.kind, label: ns.label, basis: ns.basis };
  });
  if (!namespaces.length) throw new RegistryError("no namespaces defined");

  const entities = [];
  const byDomain = new Map();
  const ids = new Set();
  (data.entities ?? []).forEach((item, i) => {
    const where = `entity ${i} (${item.id ?? "?"})`;
    if (!KINDS.has(item.kind) || !item.id || !item.name) throw new RegistryError(`${where}: needs id, name and a known kind`);
    if (ids.has(item.id)) throw new RegistryError(`${where}: duplicate id`);
    ids.add(item.id);
    const bankIn = strList(item, "bank_in", where).map((d) => cleanDomain(d, where));
    if (bankIn.some((d) => !d.endsWith(".bank.in") || d.split(".").length - 1 !== 2)) {
      throw new RegistryError(`${where}: bank_in entries must look like <name>.bank.in`);
    }
    const other = strList(item, "other_official", where).map((d) => cleanDomain(d, where));
    const entity = {
      id: item.id,
      kind: item.kind,
      name: item.name,
      bankIn,
      otherOfficial: other,
      tokens: strList(item, "tokens", where),
      claims: strList(item, "claims", where),
    };
    for (const [domain, how] of [...bankIn.map((d) => [d, "bank_in"]), ...other.map((d) => [d, "other_official"])]) {
      if (byDomain.has(domain)) throw new RegistryError(`${where}: ${domain} already belongs to ${byDomain.get(domain)[0].id}`);
      byDomain.set(domain, [entity, how]);
    }
    entities.push(entity);
  });

  let observedDomains = new Set();
  if (observed) {
    if (!Array.isArray(observed.domains)) throw new RegistryError("observed_bank_in.json is malformed");
    observedDomains = new Set(observed.domains.map((d) => cleanDomain(d, "observed_bank_in")));
  }
  const officialLabels = new Map();
  for (const [domain, [entity]] of byDomain) {
    const label = domain.split(".")[0];
    if (!officialLabels.has(label)) officialLabels.set(label, entity);
  }
  return {
    version: String(data.registry_version ?? "unknown"),
    namespaces,
    entities,
    byDomain,
    officialLabels,
    observedBankIn: observedDomains,
    shorteners: new Set((data.shorteners ?? []).map((d) => d.toLowerCase())),
    lureKeywords: new Set((data.lure_keywords ?? []).map((k) => k.toLowerCase())),
  };
}

// ---------------------------------------------------------------------------------------- finding links

const TRAILING = ".,;:!?)]}>'\"’”";
const LEADING = "([{<'\"‘“";
const W = "[\\p{L}\\p{N}_]";
const CANDIDATE = new RegExp(
  `(?<!${W})[a-z][a-z0-9+.\\-]{1,15}://[^\\s<>"']+` +
    `|(?<![@\\p{L}\\p{N}_.\\-])(?:[\\p{L}\\p{N}_\\-]+\\.)+[\\p{L}\\p{N}_\\-]{2,}(?::[0-9]{1,5})?(?:/[^\\s<>"']*)?`,
  "giu",
);
const TLD_LIKE = /^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/;

function stripPunctuation(token) {
  let start = 0;
  const chars = Array.from(token);
  while (start < chars.length && LEADING.includes(chars[start])) start++;
  let end = chars.length;
  while (end > start && TRAILING.includes(chars[end - 1])) end--;
  return chars.slice(start, end).join("");
}

const isLower = (s) => s === s.toLowerCase() && s !== s.toUpperCase();

/** UTS 46 processing as done by the platform's own URL parser (maps, removes ignorable characters such as soft
 *  hyphens and zero-width spaces, and lower-cases). Returns the ASCII (xn--) form of one label, or null. */
function platformToAscii(label) {
  try {
    const hostname = new URL(`http://${label}.example`).hostname;
    return hostname.slice(0, hostname.length - ".example".length);
  } catch {
    return null;
  }
}

function decodeHost(host) {
  host = host.normalize("NFKC").toLowerCase().replace(/\.+$/, "");
  const length = Array.from(host).length;
  if (!host || length > 253) throw new LinkError("missing or over-long host name");
  const labels = host.split(".");
  if (labels.some((l) => !l)) throw new LinkError("empty label in host name");
  const asciiLabels = [];
  const unicodeLabels = [];
  for (const label of labels) {
    let ascii = label;
    let uni = label;
    if (!/^[\x00-\x7f]*$/.test(label)) {
      ascii = platformToAscii(label) ?? `xn--${punycodeEncode(label)}`;
      if (/^[\x00-\x7f]*$/.test(ascii) === false) throw new LinkError("host label cannot be encoded");
    }
    if (ascii.startsWith("xn--")) {
      try {
        const decoded = punycodeDecode(ascii.slice(4));
        if (`xn--${punycodeEncode(decoded)}` !== ascii) throw new Error("does not round-trip");
        uni = decoded;
      } catch {
        uni = ascii;
      }
    } else {
      uni = ascii;
    }
    asciiLabels.push(ascii);
    unicodeLabels.push(uni.toLowerCase());
  }
  return [unicodeLabels.join("."), asciiLabels.join(".")];
}

function isIp(host) {
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return v4.slice(1).every((p) => Number(p) <= 255 && (p === "0" || !p.startsWith("0")));
  return host.includes(":") && /^[0-9a-f:.]+$/i.test(host);
}

/** Parse one link-like string. Bare hosts ("example.in/path") are accepted. */
export function parseLink(raw) {
  const token = stripPunctuation(raw.trim());
  if (!token) throw new LinkError("empty link");
  const hasScheme = token.includes("://");
  let scheme = "";
  let rest = token;
  if (hasScheme) {
    const idx = token.indexOf("://");
    const candidate = token.slice(0, idx);
    if (!/^[a-z][a-z0-9+.\-]*$/i.test(candidate)) throw new LinkError(`unsupported scheme: ${candidate}`);
    scheme = candidate.toLowerCase();
    if (scheme !== "http" && scheme !== "https") throw new LinkError(`unsupported scheme: ${scheme}`);
    rest = token.slice(idx + 3);
  }
  const end = rest.search(/[/?#]/);
  const netloc = end < 0 ? rest : rest.slice(0, end);
  let pathPart = end < 0 ? "" : rest.slice(end);
  pathPart = pathPart.split("#")[0].split("?")[0];
  if (!netloc) throw new LinkError("no host name");
  const hasUserinfo = netloc.includes("@");
  const hostport = netloc.slice(netloc.lastIndexOf("@") + 1);

  let host = hostport;
  let port = null;
  if (hostport.startsWith("[")) {
    const close = hostport.indexOf("]");
    if (close < 0) throw new LinkError("invalid IPv6 literal");
    host = hostport.slice(1, close).toLowerCase();
    const after = hostport.slice(close + 1);
    if (after.startsWith(":") && after.length > 1) port = parsePort(after.slice(1));
    else if (after && after !== ":") throw new LinkError("invalid port");
    return { raw, scheme, host, asciiHost: host, isIp: true, hasUserinfo, port, path: pathPart, isIdn: false };
  }
  const colon = hostport.lastIndexOf(":");
  if (colon >= 0) {
    const p = hostport.slice(colon + 1);
    host = hostport.slice(0, colon);
    if (p) port = parsePort(p);
  }
  host = host.toLowerCase();
  if (isIp(host)) return { raw, scheme, host, asciiHost: host, isIp: true, hasUserinfo, port, path: pathPart, isIdn: false };
  const [unicodeHost, asciiHost] = decodeHost(host);
  if (!asciiHost.includes(".")) throw new LinkError("host has no domain suffix");
  return {
    raw,
    scheme,
    host: unicodeHost,
    asciiHost,
    isIp: false,
    hasUserinfo,
    port,
    path: pathPart,
    isIdn: unicodeHost !== asciiHost,
  };
}

function parsePort(text) {
  if (!/^[0-9]+$/.test(text) || Number(text) > 65535) throw new LinkError("invalid port");
  return Number(text);
}

function looksLikeDomain(asciiHost) {
  const labels = asciiHost.split(".");
  return labels.length >= 2 && TLD_LIKE.test(labels[labels.length - 1]) && !/^[0-9]+$/.test(labels[labels.length - 2]);
}

function looksLikeBareLink(raw, asciiHost) {
  if (!looksLikeDomain(asciiHost)) return false;
  const token = stripPunctuation(raw);
  const hostPart = token.split("/", 1)[0].split(":", 1)[0];
  if (token.toLowerCase().startsWith("www.") || token.includes("/")) return true;
  return isLower(hostPart.slice(hostPart.lastIndexOf(".") + 1));
}

/** Find up to MAX_LINKS distinct links in free text, with their [start, end) spans, in order. */
export function findLinks(text) {
  if (Array.from(text).length > MAX_TEXT_CHARS) throw new LinkError(`text is longer than ${MAX_TEXT_CHARS} characters`);
  const found = [];
  const seen = new Set();
  for (const match of text.matchAll(CANDIDATE)) {
    let link;
    try {
      link = parseLink(match[0]);
    } catch (e) {
      if (e instanceof LinkError) continue;
      throw e;
    }
    if (!link.scheme && !link.isIp && !looksLikeBareLink(match[0], link.asciiHost)) continue;
    const key = `${link.asciiHost}\u0000${link.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push([link, [match.index, match.index + match[0].length]]);
    if (found.length >= MAX_LINKS) break;
  }
  return found;
}

// ---------------------------------------------------------------------------------------- the checker

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------------------- wording signals
// Evidence about the text around a link, never a verdict. Mirrors asli/wording.py; the rules are the shared file
// data/wording/signals.json. A negation word just before a match switches that match off ("never share your OTP").

const MAX_SNIPPET_CHARS = 80;
const MAX_SNIPPETS_PER_SIGNAL = 3;

export function loadWordingRules(data) {
  try {
    const seen = new Set();
    const signals = data.signals.map((item) => {
      if (seen.has(item.id)) throw new WordingRulesError(`duplicate wording signal ${item.id}`);
      seen.add(item.id);
      if (!item.patterns.length) throw new WordingRulesError(`wording signal ${item.id} has no patterns`);
      return { id: item.id, label: item.label, explanation: item.explanation, patterns: item.patterns.map((p) => new RegExp(p, "gi")) };
    });
    return { version: String(data.version), negation: new RegExp(data.negation, "i"), negationWindow: Number(data.negation_window), signals };
  } catch (error) {
    if (error instanceof WordingRulesError) throw error;
    throw new WordingRulesError(`cannot load wording rules: ${error.message}`);
  }
}

export function analyzeWording(prose, rules) {
  const found = [];
  for (const { id, label, explanation, patterns } of rules.signals) {
    const snippets = [];
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (const m of prose.matchAll(pattern)) {
        const before = prose.slice(Math.max(0, m.index - rules.negationWindow), m.index);
        if (rules.negation.test(before)) continue;
        const snippet = m[0].split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_SNIPPET_CHARS);
        if (!snippets.some((x) => x.toLowerCase() === snippet.toLowerCase())) snippets.push(snippet);
      }
    }
    if (snippets.length) found.push({ id, label, explanation, matched: snippets.slice(0, MAX_SNIPPETS_PER_SIGNAL) });
  }
  return found;
}

export class Checker {
  constructor(registry, psl, wordingRules) {
    this.registry = registry;
    this.psl = psl;
    this.wordingRules = wordingRules;
    this.claimPatterns = registry.entities.flatMap((entity) =>
      entity.claims.map((alias) => [entity, new RegExp(`(?<![a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`, "iu")]),
    );
  }

  checkMessage(text) {
    const found = findLinks(text).filter(([link]) => link.scheme || link.isIp || this.#knownSuffix(link));
    let prose = text;
    for (const [, [start, end]] of [...found].sort((a, b) => b[1][0] - a[1][0])) {
      prose = `${prose.slice(0, start)} ${prose.slice(end)}`;
    }
    const claims = this.claimedEntities(prose);
    const wording = analyzeWording(prose, this.wordingRules);
    const results = found.map(([link]) => this.#check(link, claims));
    if (!results.length) {
      return {
        verdict: null,
        headline: "No link found in the text.",
        claims: claims.map((e) => e.name),
        links: [],
        registry_version: this.registry.version,
        wording,
      };
    }
    let worst = results[0];
    for (const r of results) if (SEVERITY[r.verdict] < SEVERITY[worst.verdict]) worst = r;
    return {
      verdict: worst.verdict,
      headline: results.length === 1 ? worst.headline : `${results.length} links checked. Most serious: ${worst.headline}`,
      claims: claims.map((e) => e.name),
      links: results,
      registry_version: this.registry.version,
      wording,
    };
  }

  checkLink(raw, claims = []) {
    return this.#check(parseLink(raw), claims);
  }

  claimedEntities(text) {
    const found = [];
    for (const [entity, pattern] of this.claimPatterns) if (!found.includes(entity) && pattern.test(text)) found.push(entity);
    return found;
  }

  #knownSuffix(link) {
    return this.psl.isListed(this.psl.suffixOf(link.asciiHost));
  }

  #newResult(link, host, registrable, verdict, headline) {
    return {
      link: link.raw,
      host,
      registrable,
      verdict,
      headline,
      official_for: null,
      official_basis: null,
      signals: [],
      notes: [],
    };
  }

  #check(link, claims) {
    if (link.isIp) {
      const result = this.#newResult(link, link.host, null, Verdict.NOT_RECOGNISED, "Not recognised: the link points to a bare IP address, not a named website.");
      result.signals.push({
        id: "raw_ip",
        message: "Banks and government sites use named domains, not bare IP addresses.",
        evidence: { ip: link.host },
      });
      this.#applyClaims(result, link, null, claims);
      if (result.signals.some((s) => IMPERSONATION_SIGNALS.has(s.id))) {
        result.verdict = Verdict.IMPERSONATION;
        const names = [...new Set(result.signals.filter((s) => "entity" in s.evidence).map((s) => s.evidence.entity))].sort().join(", ");
        result.headline = `Impersonation signals: the message mentions ${names}, but the link is a bare IP address, not an official domain.`;
      }
      return this.#finish(result, link);
    }

    const parts = this.psl.split(link.asciiHost);
    const result = this.#newResult(link, link.host, parts.registrable, Verdict.NOT_RECOGNISED, "");

    if (parts.registrable && this.registry.shorteners.has(parts.registrable)) {
      result.verdict = Verdict.CANNOT_CHECK;
      result.headline = `Cannot check: ${parts.registrable} is a link shortener that hides the real destination.`;
      result.notes.push(
        "Asli Link does not open links. Ask the sender for the full address, or go to the bank or department's site yourself instead of using this link.",
      );
      if (claims.length) {
        result.notes.push(`The message mentions ${claims.map((e) => e.name).join(", ")}; a shortened link is not how you should reach them.`);
      }
      return this.#finish(result, link);
    }

    const official = this.#official(parts);
    if (official) {
      const [name, basis, headline, notes] = official;
      result.verdict = Verdict.OFFICIAL;
      result.official_for = name;
      result.official_basis = basis;
      result.headline = headline;
      result.notes.push(...notes);
      if (link.hasUserinfo) {
        result.notes.push("The address contains text before an '@'. Browsers ignore that part; the site actually opened is the one shown here.");
      }
      const mismatched = claims.filter((e) => !this.#isOfficialFor(parts, e));
      if (mismatched.length && ["bank_in", "bank_namespace", "legacy_bank"].includes(basis)) {
        result.notes.push(`The message mentions ${mismatched.map((e) => e.name).join(", ")}, but this domain belongs to ${name}.`);
      }
      return this.#finish(result, link);
    }

    this.#impersonationSignals(result, link, parts);
    this.#applyClaims(result, link, parts, claims);
    // See the Python checker: a claim mismatch alone is not enough; the link itself must corroborate it. Message wording is never used.
    const lures = this.#lureWords(link);
    const strong = result.signals.some((s) => IMPERSONATION_SIGNALS.has(s.id) && s.id !== "claim_mismatch");
    const mismatch = result.signals.some((s) => s.id === "claim_mismatch");
    if (strong || (mismatch && lures.length)) {
      result.verdict = Verdict.IMPERSONATION;
      const targets = [...new Set(result.signals.filter((s) => "entity" in s.evidence).map((s) => s.evidence.entity))].sort();
      const who = targets.length ? ` ${targets.join(", ")}` : " an official bank or government site";
      result.headline = `Impersonation signals: this looks like${who}, but ${parts.registrable || link.host} is not an official domain.`;
      if (lures.length) {
        result.signals.push({
          id: "lure_words",
          message: `The address also uses words common in phishing lures: ${lures.join(", ")}.`,
          evidence: { words: lures },
        });
      }
    } else if (mismatch) {
      const targets = [...new Set(result.signals.filter((s) => s.id === "claim_mismatch").map((s) => s.evidence.entity))].sort();
      result.headline = `Not recognised: the message mentions ${targets.join(", ")}, but ${parts.registrable || link.host} is not that official domain. Nothing else about the link looks like impersonation. This does not mean it is safe: if you did not expect this link, do not open it.`;
    } else {
      result.headline = `Not recognised: ${parts.registrable || link.host} is not a bank or government domain that Asli Link knows. This does not mean it is safe.`;
    }
    return this.#finish(result, link);
  }

  #finish(result, link) {
    if (link.scheme === "http") result.notes.push("The link uses http:// (not encrypted).");
    return result;
  }

  #official(parts) {
    if (parts.registrable === null) return null;
    const curated = this.registry.byDomain.get(parts.registrable);
    if (curated) {
      const [entity, how] = curated;
      if (how === "bank_in") {
        return [entity.name, "bank_in", `Official: ${parts.registrable} is ${entity.name}'s .bank.in domain.`, ["Only RBI-regulated banks can register .bank.in domains."]];
      }
      if (entity.kind === "bank") {
        return [
          entity.name,
          "legacy_bank",
          `Official (older domain): ${parts.registrable} is an official ${entity.name} domain.`,
          ["RBI asked banks to move to .bank.in by 31 October 2025. Prefer the bank's .bank.in address or its official app."],
        ];
      }
      return [entity.name, "curated", `Official: ${parts.registrable} is the official domain of ${entity.name}.`, []];
    }
    const namespace = this.registry.namespaces.find((ns) => ns.suffix === parts.suffix);
    if (!namespace) return null;
    if (namespace.kind === "bank") {
      const note = [`${namespace.label}: ${namespace.basis}.`];
      if (this.registry.observedBankIn.size) {
        if (this.registry.observedBankIn.has(parts.registrable)) note.push("This domain appears in public Certificate Transparency logs.");
        else {
          note.push(
            "This domain was not in our latest Certificate Transparency snapshot. The namespace is still restricted, but check the bank name carefully.",
          );
        }
      }
      return [
        "a bank (name not in Asli Link's list)",
        "bank_namespace",
        `Official bank domain: ${parts.registrable} is inside the RBI-restricted .bank.in namespace.`,
        note,
      ];
    }
    return [
      namespace.label,
      "government_namespace",
      `Official government domain: ${parts.registrable} is under .${namespace.suffix}.`,
      [`${namespace.label}: ${namespace.basis}.`, "Government sites can still be compromised; never share an OTP or PIN because a page asks for it."],
    ];
  }

  #isOfficialFor(parts, entity) {
    if (!parts || parts.registrable === null) return false;
    const curated = this.registry.byDomain.get(parts.registrable);
    if (curated && curated[0].id === entity.id) return true;
    if (entity.kind === "government") {
      const namespace = this.registry.namespaces.find((ns) => ns.suffix === parts.suffix);
      return Boolean(namespace) && namespace.kind === "government";
    }
    return false;
  }

  #impersonationSignals(result, link, parts) {
    const host = link.asciiHost;
    const unicodeHost = link.host;
    const has = (id) => result.signals.some((s) => s.id === id);

    if (link.hasUserinfo) {
      result.signals.push({
        id: "userinfo_trick",
        message: "The address hides its real host after an '@'. Everything before the '@' is ignored by the browser.",
        evidence: { real_host: host },
      });
    }

    if (!PATH_EXEMPT_HOSTS.has(host) && link.path) {
      for (const domain of [...this.registry.byDomain.keys()].sort()) {
        if (parts.registrable !== domain && pathMentions(link.path, domain)) {
          const entity = this.registry.byDomain.get(domain)[0];
          result.signals.push({
            id: "official_domain_in_path",
            message: `The address path contains ${domain}, which belongs to ${entity.name}, but the site itself is ${parts.registrable ?? host}.`,
            evidence: { entity: entity.name, domain },
          });
          break;
        }
      }
      if (!has("official_domain_in_path")) {
        for (const ns of this.registry.namespaces) {
          const address = pathNamespaceAddress(link.path, ns.suffix);
          if (address && parts.suffix !== ns.suffix) {
            result.signals.push({
              id: "official_domain_in_path",
              message: `The address path contains ${address}, an address in the restricted .${ns.suffix} namespace, but the site itself is ${parts.registrable ?? host}.`,
              evidence: { namespace: ns.suffix, domain: address },
            });
            break;
          }
        }
      }
    }

    for (const ns of this.registry.namespaces) {
      const marker = `.${ns.suffix}`;
      if (`.${host}`.includes(`${marker}.`) || `.${host}`.includes(`${marker}-`)) {
        result.signals.push({
          id: "deceptive_suffix",
          message: `The address contains '${ns.suffix}' in the middle, but it really ends in .${parts.suffix} and belongs to ${parts.registrable}.`,
          evidence: { namespace: ns.suffix, real_domain: parts.registrable },
        });
        break;
      }
    }

    const flatLabels = host.replaceAll("_", "-").split(".");
    if (!has("deceptive_suffix")) {
      for (const label of flatLabels) {
        if (NAMESPACE_LOOKALIKES.some((m) => label.includes(m))) {
          result.signals.push({
            id: "namespace_lookalike",
            message: `'${label}' imitates an official namespace such as .bank.in or .gov.in.`,
            evidence: { label },
          });
          break;
        }
      }
    }

    const partsByHyphen = new Set(flatLabels.flatMap((label) => label.split("-")).filter(Boolean));
    const squashed = flatLabels.map((label) => label.replaceAll("-", ""));
    for (const entity of this.registry.entities) {
      for (const token of entity.tokens) {
        const plain = token.replaceAll("-", "");
        const matched = plain.length <= 3 ? partsByHyphen.has(plain) : squashed.some((lbl) => lbl.includes(plain));
        if (matched) {
          result.signals.push({
            id: "brand_token",
            message: `The address uses the name '${token}' of ${entity.name}, but ${parts.registrable} is not ${entity.name}'s domain.`,
            evidence: { entity: entity.name, token },
          });
          break;
        }
      }
    }

    const label = parts.label || "";
    if (label) {
      const skel = skeleton(label);
      for (const [officialLabel, entity] of this.registry.officialLabels) {
        if (result.signals.some((s) => s.id === "brand_token" && s.evidence.entity === entity.name)) continue;
        const officialSkel = skeleton(officialLabel);
        const limit = distanceLimit(Array.from(officialLabel).length);
        let dist;
        if (skel === officialSkel && label !== officialLabel) dist = 0;
        else if (limit) {
          dist = editDistance(skel, officialSkel, limit);
          if (dist > limit) continue;
        } else continue;
        result.signals.push({
          id: "lookalike_label",
          message: `'${label}' looks like '${officialLabel}' (${entity.name}).`,
          evidence: { entity: entity.name, looks_like: officialLabel, edits: dist },
        });
      }
    }

    if (link.isIdn) {
      const mixed = unicodeHost.split(".").filter((l) => isMixedScript(l));
      if (mixed.length) {
        result.signals.push({
          id: "mixed_script",
          message: "The address mixes writing systems (for example Latin and Cyrillic letters), a common way to imitate a known name.",
          evidence: { labels: mixed, punycode: host },
        });
      } else {
        result.notes.push(`This is an internationalised domain name (shown as ${host} in punycode).`);
      }
      const uniLabels = unicodeHost.split(".");
      const count = parts.registrable ? parts.registrable.split(".").length : 1;
      const unicodeLabel = uniLabels[uniLabels.length - count];
      const skel = skeleton(unicodeLabel);
      for (const entity of this.registry.entities) {
        if (entity.tokens.some((t) => Array.from(t).length > 3 && skel.includes(t.replaceAll("-", "")))) {
          if (!result.signals.some((s) => s.evidence.entity === entity.name)) {
            result.signals.push({
              id: "lookalike_label",
              message: `'${unicodeLabel}' reads like a name of ${entity.name} once look-alike letters are replaced.`,
              evidence: { entity: entity.name, skeleton: skel },
            });
          }
          break;
        }
      }
    }
  }

  #applyClaims(result, link, parts, claims) {
    for (const entity of claims) {
      if (this.#isOfficialFor(parts, entity)) continue;
      if (result.signals.some((s) => s.evidence.entity === entity.name)) continue;
      const domain = (parts && parts.registrable) || link.host;
      result.signals.push({
        id: "claim_mismatch",
        message: `The message mentions ${entity.name}, but this link goes to ${domain}, which is not ${entity.name}'s official domain.`,
        evidence: { entity: entity.name },
      });
    }
  }

  #lureWords(link) {
    const words = new Set(`${link.asciiHost} ${link.path}`.toLowerCase().split(/[^a-z0-9]+/));
    return [...words].filter((w) => this.registry.lureKeywords.has(w)).sort();
  }
}

/** Build a checker from already-parsed JSON and the PSL text. */
export function createChecker({ registryJson, observedJson = null, pslText, wordingJson }) {
  if (!wordingJson) throw new WordingRulesError("wording rules were not provided");
  return new Checker(loadRegistry(registryJson, observedJson), PublicSuffixList.fromText(pslText), loadWordingRules(wordingJson));
}
