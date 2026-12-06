// A takedown lead built only from a check result. Mirrors asli/report.py; tests/report_vectors.json proves they agree.
// Left out on purpose: message text, matched wording quotes, and the link's path, query and fragment.
// Nothing is fetched. HTML is built with textContent-safe escaping (escapeHtml), never from raw input.

export const REPORT_VERSION = 1;
export const STATEMENT =
  "This report is a lead, not proof of fraud. It lists signals an automatic checker found in the address. " +
  "It did not open the site and cannot tell who runs it or what it does. A person should confirm before any action is taken against a site.";
export const WHERE_TO_REPORT = [
  { name: "Sanchar Saathi (Chakshu)", url: "https://sancharsaathi.gov.in", for: "a suspected fraud message received by call, SMS or WhatsApp" },
  { name: "National Cyber Crime Reporting Portal", url: "https://cybercrime.gov.in", for: "fraud that has already happened (money lost); the helpline is 1930" },
  { name: "The organisation being imitated", url: null, for: "its own fraud-reporting contact, found through its official app or website, not through the message" },
];
export const NOT_INCLUDED = ["the message text", "the wording quotes", "the link path, query and fragment", "any screenshot or page content of the site"];

export class ReportError extends Error {}

export function buildReport(result, index, createdAt) {
  const link = result.links[index];
  if (!link) throw new ReportError("no such link in the result");
  if (link.verdict !== "impersonation_signals") throw new ReportError("a report is offered only for links with impersonation signals");
  const match = /^[a-zA-Z][a-zA-Z0-9+.\-]*:\/\/[^/?#]*/.exec(link.link);
  return {
    report_version: REPORT_VERSION,
    created_at: createdAt,
    registry_version: result.registry_version,
    address: match ? match[0] : link.host,
    host: link.host,
    registrable_domain: link.registrable,
    verdict: link.verdict,
    headline: link.headline,
    entities_named_in_message: [...result.claims],
    signals: link.signals.map((s) => ({ id: s.id, message: s.message })),
    wording_notes: (result.wording || []).map((w) => w.label),
    statement: STATEMENT,
    where_to_report: WHERE_TO_REPORT,
    not_included: NOT_INCLUDED,
  };
}

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A self-contained printable page (no scripts, no external files). Use the browser's Print, Save as PDF. */
export function reportHtml(report) {
  const li = (items) => items.map((t) => `<li>${t}</li>`).join("");
  const e = escapeHtml;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Asli Link indicator report</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.4rem}h2{font-size:1.05rem;margin-top:1.6rem}
.lead{border:2px solid #111;padding:.8rem 1rem;border-radius:.4rem}code{background:#eee;padding:0 .25rem;word-break:break-all}dt{font-weight:600}@media print{a{color:#000}}</style></head><body>
<h1>Asli Link: indicator report</h1>
<p class="lead"><strong>Lead, not proof.</strong> ${e(report.statement)}</p>
<dl><dt>Created (UTC)</dt><dd>${e(report.created_at)}</dd><dt>Registry version</dt><dd>${e(report.registry_version)}</dd>
<dt>Address checked</dt><dd><code>${e(report.address)}</code> (path and query left out)</dd>
<dt>Domain owner (registrable)</dt><dd><code>${e(report.registrable_domain ?? "unknown")}</code></dd>
<dt>Result</dt><dd>${e(report.headline)}</dd>
<dt>Named in the message</dt><dd>${e(report.entities_named_in_message.join(", ") || "none")}</dd></dl>
<h2>Signals found</h2><ul>${li(report.signals.map((s) => `${e(s.id)}: ${e(s.message)}`))}</ul>
${report.wording_notes.length ? `<h2>Wording notes (labels only)</h2><ul>${li(report.wording_notes.map(e))}</ul>` : ""}
<h2>Where to report</h2><ul>${li(report.where_to_report.map((w) => `${e(w.name)}${w.url ? ` (${e(w.url)})` : ""}: ${e(w.for)}`))}</ul>
<h2>Not included</h2><ul>${li(report.not_included.map(e))}</ul>
</body></html>`;
}
