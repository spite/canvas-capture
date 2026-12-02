#!/usr/bin/env python3
"""Packages the extension for the Chrome Web Store: dist/canvas-capture-<version>.zip."""
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = [
    "manifest.json",
    "background.js",
    "settings.js",
    "snap.js",
    "preserve.js",
    "pick.js",
    "metadata.js",
    "offscreen.html",
    "offscreen.js",
    "options.html",
    "options.js",
    "assets/icon16.png",
    "assets/icon32.png",
    "assets/icon48.png",
    "assets/icon128.png",
]


def referenced():
    """Files that the manifest and the extension's own pages point to, to catch a missing entry in FILES."""
    manifest = (ROOT / "manifest.json").read_text()
    refs = set(re.findall(r'"([\w/.-]+\.(?:js|html|png))"', manifest))
    for page in ("options.html", "offscreen.html"):
        refs |= set(re.findall(r'src="([\w/.-]+)"', (ROOT / page).read_text()))
    refs |= set(re.findall(r'importScripts\(([^)]*)\)', (ROOT / "background.js").read_text())[0].replace('"', "").replace(" ", "").split(","))
    refs |= set(re.findall(r'"([\w-]+\.html)"', (ROOT / "background.js").read_text()))
    return refs


def main():
    missing = sorted(f for f in FILES if not (ROOT / f).is_file())
    unlisted = sorted(referenced() - set(FILES))
    if missing or unlisted:
        sys.exit(f"missing files: {missing}\nreferenced but not packaged: {unlisted}")

    version = json.loads((ROOT / "manifest.json").read_text())["version"]
    out = ROOT / "dist" / f"canvas-capture-{version}.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in FILES:
            z.write(ROOT / f, f)
    print(f"{out.relative_to(ROOT)}: {len(FILES)} files, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
