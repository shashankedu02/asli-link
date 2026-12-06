"""Assemble the browser extension into dist/extension/ (load it unpacked in Chrome or Edge).

It reuses the web page's checker (web/asli.js, web/unicode_tables.js) and the same data files, so the extension and the site cannot drift
apart. Nothing is downloaded when it runs.

Run:  python scripts/build_extension.py [--out dist/extension]
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def build(out: Path) -> dict:
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for name in ("manifest.json", "popup.html", "popup.css", "popup.js"):
        shutil.copy2(ROOT / "extension" / name, out / name)
    for name in ("asli.js", "unicode_tables.js"):
        shutil.copy2(ROOT / "web" / name, out / name)
    (out / "icons").mkdir()
    shutil.copy2(ROOT / "web" / "icons" / "icon-192.png", out / "icons" / "icon-192.png")
    for sub in ("registry", "psl", "wording"):
        shutil.copytree(ROOT / "data" / sub, out / "data" / sub)
    files = sorted(p for p in out.rglob("*") if p.is_file())
    return {"files": len(files), "bytes": sum(p.stat().st_size for p in files)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "dist" / "extension"))
    args = parser.parse_args()
    info = build(Path(args.out))
    print(f"built {args.out}: {info['files']} files, {info['bytes']} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
