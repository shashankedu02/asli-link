"""Build dist/extension and zip it reproducibly (sorted entries, fixed timestamps), then print the SHA-256.

    python scripts/package_extension.py [--out dist/asli-link-extension.zip]

Two runs on the same source give the same bytes, so anyone can rebuild the zip and compare hashes.
"""

from __future__ import annotations

import argparse
import hashlib
import tempfile
import zipfile
from pathlib import Path

from scripts.build_extension import build

ROOT = Path(__file__).resolve().parent.parent
FIXED_TIME = (2026, 1, 1, 0, 0, 0)


def package(out: Path) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "extension"
        build(src)
        out.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for path in sorted(p for p in src.rglob("*") if p.is_file()):
                info = zipfile.ZipInfo(path.relative_to(src).as_posix(), FIXED_TIME)
                info.external_attr = 0o644 << 16
                info.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(info, path.read_bytes())
    return hashlib.sha256(out.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "dist" / "asli-link-extension.zip"))
    args = parser.parse_args()
    print(f"{package(Path(args.out))}  {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
