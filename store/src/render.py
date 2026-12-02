#!/usr/bin/env python3
"""Renders the extension icons and the Chrome Web Store images with headless Chrome.

    python3 store/src/render.py            # icons and store images
    python3 store/src/render.py icons      # only assets/icon*.png
    python3 store/src/render.py store      # only store/*.png and the landing page's docs/img
    python3 store/src/render.py docs       # only docs/img, from the existing store images

Set CHROME to the browser binary if it isn't found. Works from WSL with Windows Chrome.
"""
import base64
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STORE = ROOT / "store"
WSL = shutil.which("wslpath") is not None and Path("/mnt/c").exists()
CHROME = os.environ.get("CHROME") or (
    "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" if WSL else shutil.which("google-chrome") or "chromium"
)

# name: (view, width, height)
VIEWS = {
    "screenshot-1": ("shot1", 1280, 800),
    "screenshot-2": ("shot2", 1280, 800),
    "screenshot-3": ("shot3", 1280, 800),
    "screenshot-4": ("shot4", 1280, 800),
    "screenshot-5": ("shot5", 1280, 800),
    "promo-small-440x280": ("small", 440, 280),
    "promo-marquee-1400x560": ("marquee", 1400, 560),
}
ICON_SIZES = (16, 32, 48, 128)


def host_path(p):
    return subprocess.check_output(["wslpath", "-w", str(p)], text=True).strip() if WSL else str(p)


if WSL:
    PROFILE = f"C:\\Temp\\claude-store-render-{os.getpid()}"
    PROFILE_DIR = Path(f"/mnt/c/Temp/claude-store-render-{os.getpid()}")
else:
    PROFILE_DIR = Path(tempfile.mkdtemp(prefix="claude-store-render-"))
    PROFILE = str(PROFILE_DIR)


def reap():
    """Stops any Chrome process still using this run's profile."""
    if WSL:
        ps = (
            "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | "
            f"Where-Object {{ $_.CommandLine -like '*user-data-dir={PROFILE}*' }} | "
            "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
        )
        subprocess.run(["powershell.exe", "-NoProfile", "-Command", ps], capture_output=True)
    else:
        subprocess.run(["pkill", "-f", f"user-data-dir={PROFILE}"], capture_output=True)


def chrome(url, *args):
    cmd = [
        CHROME, "--headless=new", f"--user-data-dir={PROFILE}", "--mute-audio", "--hide-scrollbars",
        "--force-device-scale-factor=1", "--virtual-time-budget=5000", "--no-first-run",
        # The pages are loaded from disk, and assets.html reads options.html.
        "--allow-file-access-from-files",
        *(["--use-angle=d3d11"] if WSL else []), *args, url,
    ]
    try:
        return subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=90)
    finally:
        reap()


def page_url(name, query=""):
    path = host_path(STORE / "src" / name).replace("\\", "/")
    return ("file:///" + path.lstrip("/") if WSL else "file://" + path) + query


def render_icons():
    preview = STORE / "src" / "icons-preview.png"
    out = chrome(page_url("icons.html"), "--enable-logging=stderr", "--v=0", "--window-size=760,820",
                 f"--screenshot={host_path(preview)}")
    found = dict(re.findall(r"ICON (\d+) data:image/png;base64,([A-Za-z0-9+/=]+)", out.stderr))
    missing = [s for s in ICON_SIZES if str(s) not in found]
    if missing:
        sys.exit(f"icons not rendered: {missing}\n{out.stderr[-2000:]}")
    for size in ICON_SIZES:
        data = base64.b64decode(found[str(size)])
        (ROOT / "assets" / f"icon{size}.png").write_bytes(data)
        if size == 128:
            (STORE / "icon-128.png").write_bytes(data)
    print(f"icons: assets/icon{{{','.join(map(str, ICON_SIZES))}}}.png, store/icon-128.png, preview {preview.name}")


def render_store():
    for name, (view, w, h) in VIEWS.items():
        target = STORE / f"{name}.png"
        chrome(page_url("assets.html", f"?view={view}"), f"--window-size={w},{h}", f"--screenshot={host_path(target)}")
        if not target.exists():
            sys.exit(f"failed to render {name}")
        print(f"store: {target.relative_to(ROOT)}")


def export_docs():
    """Copies the images into the landing page: WebP screenshots, the icon, and a JPEG for link previews."""
    from PIL import Image

    out = ROOT / "docs" / "img"
    out.mkdir(parents=True, exist_ok=True)
    for i in range(1, 6):
        Image.open(STORE / f"screenshot-{i}.png").convert("RGB").save(out / f"screenshot-{i}.webp", quality=86, method=6)
    # 1200x630 for link previews: the marquee scaled to that height, keeping the left side with the text.
    Image.open(STORE / "promo-marquee-1400x560.png").convert("RGB").resize((1575, 630), Image.LANCZOS).crop(
        (0, 0, 1200, 630)
    ).save(out / "og.jpg", quality=88)
    shutil.copyfile(STORE / "icon-128.png", out / "icon-128.png")
    print(f"docs: {out.relative_to(ROOT)} ({len(list(out.iterdir()))} files)")


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    try:
        if what in ("all", "icons"):
            render_icons()
        if what in ("all", "store"):
            render_store()
        if what in ("all", "store", "docs"):
            export_docs()
    finally:
        reap()
        shutil.rmtree(PROFILE_DIR, ignore_errors=True)


if __name__ == "__main__":
    main()
