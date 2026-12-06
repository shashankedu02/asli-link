"""Extension audit: permissions cannot grow, no remote code or network calls, and the zip is reproducible."""

import json
import re
import zipfile
from pathlib import Path

from scripts.package_extension import package

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "extension" / "manifest.json").read_text(encoding="utf-8"))
SOURCES = [ROOT / "extension" / "popup.js", ROOT / "web" / "asli.js"]


def test_permissions_are_exactly_active_tab_and_nothing_else_is_requested():
    assert MANIFEST["permissions"] == ["activeTab"]
    for key in (
        "host_permissions",
        "optional_permissions",
        "optional_host_permissions",
        "content_scripts",
        "background",
        "web_accessible_resources",
        "externally_connectable",
        "commands",
        "devtools_page",
        "chrome_url_overrides",
    ):
        assert key not in MANIFEST, f"{key} would widen what the extension can do"
    assert MANIFEST["manifest_version"] == 3


def test_csp_forbids_remote_code_and_connections():
    csp = MANIFEST["content_security_policy"]["extension_pages"]
    assert "script-src 'self'" in csp and "connect-src 'self'" in csp and "object-src 'none'" in csp
    assert not re.search(r"https?:|unsafe-eval|unsafe-inline|\*", csp)


def test_no_network_or_dynamic_code_in_the_scripts_that_ship():
    banned = re.compile(
        r"\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|eval)\s*\(|new\s+Function\b|\bchrome\.(scripting|storage|cookies|history|webRequest|runtime\.sendMessage)\b"
    )
    for path in SOURCES:
        text = path.read_text(encoding="utf-8")
        text = re.sub(r"//[^\n]*|/\*.*?\*/", "", text, flags=re.S)  # comments may mention the words
        assert not banned.findall(text), f"{path.name} uses a banned API"
        # the only fetch is of the extension's own bundled files; the only tabs call reads the active tab (what activeTab allows)
        for call in re.findall(r"fetch\(([^)]*\)?)", text):
            assert "chrome.runtime.getURL" in call, f"{path.name}: fetch of something other than a bundled file: {call}"
        for call in re.findall(r"chrome\.tabs\.(\w+)\(([^)]*)", text):
            assert call[0] == "query" and "active: true" in call[1], f"{path.name}: unexpected chrome.tabs call {call}"


def test_popup_loads_only_local_files():
    html = (ROOT / "extension" / "popup.html").read_text(encoding="utf-8")
    assert not re.search(r"(src|href)=[\"']https?:", html)
    assert '<script src="popup.js"' in html or "popup.js" in html


def test_zip_is_reproducible_and_contains_no_unexpected_files(tmp_path):
    a = package(tmp_path / "a.zip")
    b = package(tmp_path / "b.zip")
    assert a == b
    names = zipfile.ZipFile(tmp_path / "a.zip").namelist()
    assert "manifest.json" in names and names == sorted(names)
    assert not [n for n in names if n.endswith((".map", ".py", ".md")) or ".." in n or n.startswith("/")]
