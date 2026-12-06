"""Assemble the static site (for GitHub Pages or any static host) into site/.

The page runs the checker in the browser, so the site is just files:

    site/index.html
    site/static/          app.js, asli.js, unicode_tables.js, styles.css, sw.js, manifest, icons
    site/static/data/     registry/ and psl/ (with the PSL licence)

Run:  python scripts/build_site.py [--out site]
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = ROOT / "data"
ROOT_FILES = ("sw.js", "manifest.webmanifest")


def build(out: Path) -> dict:
    if out.exists():
        shutil.rmtree(out)
    (out / "static").mkdir(parents=True)
    shutil.copy2(WEB / "index.html", out / "index.html")
    for root_file in ROOT_FILES:  # these must sit at the site root so their scope covers the whole site
        shutil.copy2(WEB / root_file, out / root_file)
    for item in WEB.iterdir():
        if item.name == "index.html" or item.name in ROOT_FILES or item.is_dir():
            continue
        shutil.copy2(item, out / "static" / item.name)
    for sub in WEB.iterdir():
        if sub.is_dir():
            shutil.copytree(sub, out / "static" / sub.name)
    shutil.copytree(DATA / "registry", out / "static" / "data" / "registry")
    shutil.copytree(DATA / "psl", out / "static" / "data" / "psl")
    shutil.copytree(DATA / "wording", out / "static" / "data" / "wording")
    (out / ".nojekyll").write_text("", encoding="utf-8")
    files = sorted(p for p in out.rglob("*") if p.is_file())
    manifest = {str(p.relative_to(out)): p.stat().st_size for p in files}
    return {"files": len(files), "bytes": sum(manifest.values()), "manifest": manifest}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "site"))
    args = parser.parse_args()
    info = build(Path(args.out))
    print(f"built {args.out}: {info['files']} files, {info['bytes']:,} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
