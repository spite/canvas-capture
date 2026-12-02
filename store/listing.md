# Chrome Web Store listing: CanvasCapture 2.0

Everything the developer dashboard asks for, in the order it asks. Images are in this folder; regenerate them with `python3 store/src/render.py`.

## Package

`python3 build.py` → `dist/canvas-capture-2.0.zip`

## Store listing tab

**Name** (from the manifest): CanvasCapture

**Summary** (from the manifest, 110/132 characters):
Save any canvas as PNG, JPEG or WebP: WebGL, 2D, iframes and shadow DOM. One click, a shortcut or right-click.

**Category:** Developer Tools

**Language:** English

**Description:**

```
Save the canvases on any web page as images: generative art, WebGL demos, charts, games, maps, drawing apps.

Click the toolbar button (or press Alt+Shift+S) and every canvas on the page is saved to your Downloads folder at full resolution. Right-click a canvas to save or copy just that one, even when an overlay covers it.

WEBGL THAT DOESN'T COME OUT BLANK
WebGL canvases normally clear their image right after it is shown, so most ways of saving them return an empty picture. CanvasCapture keeps the WebGL image readable, on every site or only on the sites you choose, and times its capture to the page's own frames when it can't.

NEVER EMPTY-HANDED
Canvases that can't be read directly, such as those tainted by images from other sites or rendered from a worker, are cropped from a screenshot of the tab instead. With no canvas on the page, you get the visible part of the tab.

CANVASES IN HARD-TO-REACH PLACES
Canvases inside shadow DOM (web components) and inside iframes, including frames from other sites.

SAVED YOUR WAY
• PNG, JPEG or WebP, with a quality setting
• Fill transparent areas with a colour
• File name templates with folders: CanvasCapture/{site}/{title}-{date}-{time}
• Skip small canvases such as FPS meters
• Copy to the clipboard instead (Alt+Shift+C copies the largest canvas)

EVERY IMAGE REMEMBERS WHERE IT CAME FROM
The page title, URL and capture time are stored inside each file as standard XMP metadata, readable in exiftool, Photoshop, Lightroom and most image viewers. Turn it off in the options if you'd rather not keep it.

PRIVATE
No accounts, no analytics, no servers. Nothing leaves your computer: images go straight to your Downloads folder or clipboard.

For web developers: add a skip-capture attribute to a canvas to leave it out.
```

**Graphic assets:**

| Field | File |
|---|---|
| Store icon (128×128) | `icon-128.png` |
| Screenshots (1280×800) | `screenshot-1.png` … `screenshot-5.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560) | `promo-marquee-1400x560.png` |

## Privacy practices tab

**Single purpose:**
Save the contents of canvas elements on web pages as image files or to the clipboard.

**Permission justifications:**

- **scripting:** Runs the capture script in the page to read the pixels of its canvas elements, and registers the script that keeps WebGL canvases readable.
- **downloads:** Saves the captured images to the Downloads folder, under the file name and folder the user chose in the options.
- **storage:** Stores the user's options (format, file name template, sites, and so on).
- **offscreen:** Service workers have no DOM, so an offscreen document converts images to the chosen format, crops screenshot fallbacks, writes the metadata, and creates blob URLs for the downloads.
- **contextMenus:** Adds "Save this canvas" and "Copy this canvas" to the right-click menu over a canvas.
- **clipboardWrite:** "Copy this canvas" and the copy shortcut put the image on the clipboard.
- **Host permission (all sites):** Canvases can be on any site. The extension must run a script at document start, before the page creates its WebGL contexts, so their images stay readable; activeTab can't do that, since it only grants access after a click. All-sites access is also needed to capture canvases inside iframes from other origins, to take the screenshot used when a canvas can't be read, and to show the right-click items only when the cursor is over a canvas.

**Remote code:** No, I am not using remote code. All scripts are in the package.

**Data usage:** Collects none of the listed data types. Page titles and URLs are written only into the user's own image files, on the user's computer, and can be turned off; nothing is transmitted.

Tick all three certifications (no selling, no unrelated use, no creditworthiness use).

**Privacy policy URL:** `https://spite.github.io/canvas-capture/privacy.html` (the landing page's copy of `PRIVACY.md`).
