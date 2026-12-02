// Tracks right-clicks: remembers the point for "Save this canvas" and shows the menu items only over a canvas.
function canvasUnder(x, y) {
  const seen = new Set();
  const search = (root) => {
    for (const el of root.elementsFromPoint(x, y)) {
      if (el instanceof HTMLCanvasElement) return true;
      if (el.shadowRoot && !seen.has(el)) {
        seen.add(el);
        if (search(el.shadowRoot)) return true;
      }
    }
    return false;
  };
  if (search(document)) return true;
  // elementsFromPoint skips pointer-events: none, so also check canvas boxes.
  return [...document.querySelectorAll("canvas")].some((c) => {
    const r = c.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  });
}

function onRightClick(e) {
  globalThis.canvasCapturePoint = { x: e.clientX, y: e.clientY };
  chrome.runtime.sendMessage({ type: "menu", visible: canvasUnder(e.clientX, e.clientY) }).catch(() => {});
}

// mousedown runs well before the menu opens on Windows, where it opens on mouseup; contextmenu covers the menu key.
addEventListener("mousedown", (e) => e.button === 2 && onRightClick(e), true);
addEventListener("contextmenu", onRightClick, true);
