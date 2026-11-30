"""Build the WordPress plugin zip (M4-02, ADR-0017): codura-docs-chat-<version>.zip in dist/.

Bundles the current Widget build (web/apps/widget/dist/widget.js) as assets/widget.js, so the
plugin doesn't depend on the API serving it. Run after `pnpm -C web -r build`:

    python scripts/build_wp_zip.py
"""

from __future__ import annotations

import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "wordpress" / "codura-docs-chat"
WIDGET = ROOT / "web" / "apps" / "widget" / "dist" / "widget.js"
OUT = ROOT / "dist"


def main() -> int:
    header = (PLUGIN / "codura-docs-chat.php").read_text(encoding="utf-8")
    match = re.search(r"^\s*\*\s*Version:\s*(\S+)", header, re.MULTILINE)
    if not match:
        print("no Version: header in codura-docs-chat.php", file=sys.stderr)
        return 1
    version = match.group(1)
    if not WIDGET.exists():
        print(f"missing {WIDGET}; run `pnpm -C web -r build` first", file=sys.stderr)
        return 1
    OUT.mkdir(exist_ok=True)
    target = OUT / f"codura-docs-chat-{version}.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(PLUGIN.rglob("*")):
            rel = path.relative_to(PLUGIN)
            if path.is_dir() or rel.parts[0] == "assets":
                continue
            zf.write(path, f"codura-docs-chat/{rel.as_posix()}")
        zf.write(WIDGET, "codura-docs-chat/assets/widget.js")
    print(f"built {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
