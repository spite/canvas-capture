# CanvasCapture

A Chrome extension that saves every `<canvas>` on the page as PNG, JPEG or WebP with one click, including WebGL canvases, canvases inside shadow DOM and canvases in iframes.

**[Website](https://spite.github.io/canvas-capture/)** · [Privacy policy](https://spite.github.io/canvas-capture/privacy.html)

## Usage

- **Toolbar button** or **Alt+Shift+S**: save every canvas on the page.
- **Right-click a canvas → Save this canvas**: save just that one. These items appear only when there is a canvas under the cursor. It finds the canvas under the cursor even when an overlay covers it.
- **Right-click → Copy this canvas**, or **Alt+Shift+C** for the largest canvas on the page: copy it to the clipboard as a PNG.

Shortcuts can be changed at `chrome://extensions/shortcuts`. Pages that block the right-click menu (some WebGL apps do) can still use the shortcuts and the toolbar button.

Files are saved to your downloads folder as `<site>-<date>-<time>-<n>.<ext>` by default; the name and folder can be changed in the options. The badge shows how many images were saved (✓ for a copy), or `!` if nothing could be captured (for example on `chrome://` pages and the Web Store).

Every capture produces an image:

- Canvases are saved at their full resolution when they can be read directly.
- A canvas that can't be read (tainted by cross-origin images, handed to an `OffscreenCanvas`, or a WebGL canvas whose buffer was already cleared) is cropped from a screenshot of the tab instead. That copy is at screen resolution, covers only the part of the canvas in view, and includes anything drawn over it.
- When the page has no usable canvas, the visible part of the tab is saved.

Empty (0×0) canvases and canvases inside cross-origin iframes that can't be read are skipped.

To exclude a canvas on your own page, give it a `skip-capture` attribute: `<canvas skip-capture></canvas>`.

## Options

Right-click the toolbar button → **Options**:

- **Format**: PNG, JPEG or WebP, with a quality setting for the last two.
- **Background**: fill transparent areas with a colour. JPEG is always filled.
- **File name**: a template with `{site}`, `{title}` (page title), `{date}`, `{time}`, `{size}` (width×height) and `{n}`; `/` makes folders inside Downloads, e.g. `CanvasCapture/{site}/{title}-{date}-{time}`. A number is added when several canvases are saved, unless the template uses `{n}`.
- **Source info** (on by default): stores the page title, URL, capture time, and whether the image is the full-resolution canvas or a screenshot crop, as XMP metadata (plus PNG text fields). Read it with `exiftool image.png`, Photoshop, Lightroom or most image viewers. Turn it off if you share images and don't want their source URL in them.
- **Skip small canvases**: ignore canvases narrower or shorter than a given size, such as stats meters.
- **Right-click menu**: show or hide Save / Copy this canvas.
- **Preserve WebGL buffers**: see below.

## WebGL and the "Preserve WebGL buffers" option

By default a WebGL canvas clears its drawing buffer after every frame is shown, so reading it at an arbitrary moment returns a blank image. CanvasCapture handles this two ways:

- **Preserve WebGL buffers** (on by default). A small script runs before page scripts and forces `preserveDrawingBuffer: true` on every WebGL context, so it can be read at any time. This can make WebGL pages slightly slower. Set it to on for every site or only for chosen sites in the options; with no sites chosen it is off. Changes apply when a page is reloaded.
- **Frame timing.** Without the option, for WebGPU canvases, and on pages that were open before the extension was installed, the capture happens right after the page's next animation frame, while the buffer still holds the image. This works for most animated pages; static WebGL pages without the option fall back to the screenshot copy.

## Permissions

- **Access to all sites:** to run the preserve script before page scripts, and to capture canvases inside cross-origin iframes.
- **Downloads:** to save the images without Chrome's "download multiple files" prompt.
- **Context menus:** for Save / Copy this canvas.
- **Clipboard:** for Copy this canvas.
- **Storage:** for the options.
- **Offscreen document:** to prepare the images for saving, so large captures aren't limited by URL length.

## Install from source

Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and select this folder. Requires Chrome 119 or later.

## Releasing

- `python3 build.py` packages the extension as `dist/canvas-capture-<version>.zip`.
- `python3 store/src/render.py` renders the icons into `assets/` and the store images into `store/`, with headless Chrome.
- `store/listing.md` has the text for every field of the Web Store dashboard; `PRIVACY.md` is the privacy policy.
- `docs/` is the landing page and privacy page for GitHub Pages (Settings → Pages → Deploy from a branch → `/docs`). Set `STORE_URL` in `docs/index.html` once the store listing is live.
