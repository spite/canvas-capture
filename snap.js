// Injected into the page's main world with chrome.scripting.executeScript({ func: snap }), so it must be self-contained.
// Resolves to [{ url, rect, px }]: a PNG data URL (or null if unreadable) and the visible area to crop from a screenshot.
function snap({ point = null, minSize = 0 } = {}) {
  // Context types that can be read at any time; WebGL counts only because preserve.js forces preserveDrawingBuffer.
  const READABLE = new Set(["2d", "bitmaprenderer", "webgl", "experimental-webgl", "webgl2"]);
  const NEVER_BLANK = new Set(["2d", "bitmaprenderer"]);
  const types = window[Symbol.for("canvas-capture")];

  function deepQuerySelectorAll(root, selector) {
    const res = root.querySelectorAll(selector);
    const nodes = [...root.querySelectorAll("*")].filter((n) => !!n.shadowRoot);
    const res2 = nodes.map((n) => deepQuerySelectorAll(n.shadowRoot, selector));
    return [...res].concat(...res2);
  }

  // The topmost canvas under a point, looking through overlays and into open shadow roots.
  function canvasAt(x, y) {
    const seen = new Set();
    const search = (root) => {
      for (const el of root.elementsFromPoint(x, y)) {
        if (el instanceof HTMLCanvasElement) return el;
        if (el.shadowRoot && !seen.has(el)) {
          seen.add(el);
          const found = search(el.shadowRoot);
          if (found) return found;
        }
      }
      return null;
    };
    const hit = search(document);
    if (hit) return hit;
    // elementsFromPoint skips pointer-events: none, so fall back to the last canvas whose box contains the point.
    return (
      deepQuerySelectorAll(document, "canvas")
        .filter((c) => {
          const r = c.getBoundingClientRect();
          return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
        })
        .pop() || null
    );
  }

  // Position of this frame's viewport inside the top viewport, or null when a cross-origin ancestor hides it.
  function frameOffset() {
    let x = 0;
    let y = 0;
    try {
      for (let w = window; w !== w.top; w = w.parent) {
        const el = w.frameElement;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const s = w.parent.getComputedStyle(el);
        x += r.left + el.clientLeft + parseFloat(s.paddingLeft);
        y += r.top + el.clientTop + parseFloat(s.paddingTop);
      }
    } catch {
      return null;
    }
    return { x, y };
  }

  // The canvas's visible area in top-viewport CSS pixels, for cropping it out of a tab screenshot.
  function visibleRect(c, offset) {
    if (!offset) return null;
    const r = c.getBoundingClientRect();
    const x0 = Math.max(r.left, 0);
    const y0 = Math.max(r.top, 0);
    const x1 = Math.min(r.right, window.innerWidth);
    const y1 = Math.min(r.bottom, window.innerHeight);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x: x0 + offset.x, y: y0 + offset.y, w: x1 - x0, h: y1 - y0 };
  }

  // A cleared WebGL/WebGPU buffer reads as all black, transparent or opaque.
  function looksBlank(c) {
    try {
      const probe = new OffscreenCanvas(32, 32).getContext("2d", { willReadFrequently: true });
      probe.drawImage(c, 0, 0, 32, 32);
      const d = probe.getImageData(0, 0, 32, 32).data;
      for (let i = 0; i < d.length; i += 4) if (d[i] || d[i + 1] || d[i + 2]) return false;
      return true;
    } catch {
      return true;
    }
  }

  function capture(c, offset) {
    const rect = visibleRect(c, offset);
    const fallback = { url: null, rect, px: c.width * c.height };
    if (!(types && NEVER_BLANK.has(types.get(c))) && looksBlank(c)) return Promise.resolve(fallback);
    return new Promise((resolve) => {
      try {
        c.toBlob((blob) => {
          if (!blob) return resolve(fallback);
          const reader = new FileReader();
          reader.onload = () => resolve({ ...fallback, url: reader.result });
          reader.onerror = () => resolve(fallback);
          reader.readAsDataURL(blob);
        });
      } catch {
        resolve(fallback);
      }
    });
  }

  const canvases = point
    ? [canvasAt(point.x, point.y)].filter((c) => c && c.width && c.height)
    : deepQuerySelectorAll(document, "canvas").filter(
        (c) =>
          c.width && c.height && c.width >= minSize && c.height >= minSize && !c.hasAttribute("skip-capture")
      );

  // Every canvas is read synchronously before any await, so all are read in the same frame.
  const captureAll = () => {
    const offset = frameOffset();
    return Promise.all(canvases.map((c) => capture(c, offset)));
  };

  if (!canvases.length) return Promise.resolve([]);
  if (types && canvases.every((c) => READABLE.has(types.get(c)))) return captureAll();

  // Otherwise capture right after the page's next frame callback, before the buffer is cleared.
  return new Promise((resolve) => {
    const rAF = window.requestAnimationFrame;
    let done = false;

    function finish() {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      if (window.requestAnimationFrame === hook) window.requestAnimationFrame = rAF;
      resolve(captureAll());
    }

    function hook(f) {
      window.requestAnimationFrame = rAF;
      return rAF.call(window, (t) => {
        try {
          f(t);
        } finally {
          finish();
        }
      });
    }

    window.requestAnimationFrame = hook;
    // Pages that never call rAF (static canvases) still get captured.
    const fallback = setTimeout(finish, 250);
  });
}
