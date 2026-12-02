importScripts("settings.js", "snap.js");

const BADGE_MS = 4000;
const PNG_PREFIX = "data:image/png;base64,";
const FORMATS = {
  png: { type: "image/png", ext: "png" },
  jpeg: { type: "image/jpeg", ext: "jpg" },
  webp: { type: "image/webp", ext: "webp" },
};

chrome.action.setTitle({ title: `Capture canvas! (v${chrome.runtime.getManifest().version})` });

const badgeTimers = new Map();
function badge(tabId, text, color) {
  chrome.action.setBadgeBackgroundColor({ tabId, color });
  chrome.action.setBadgeText({ tabId, text });
  clearTimeout(badgeTimers.get(tabId));
  badgeTimers.set(
    tabId,
    setTimeout(() => {
      badgeTimers.delete(tabId);
      chrome.action.setBadgeText({ tabId, text: "" });
    }, BADGE_MS)
  );
}

// ISO 8601 local time with its UTC offset, as XMP dates expect.
function localIso(d) {
  const p = (n) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${off < 0 ? "-" : "+"}${p(off / 60)}:${p(off % 60)}`;
}

// The page controls snap()'s return value, so accept only well-formed images and rectangles.
function cleanItem(item) {
  const url = typeof item?.url === "string" && item.url.startsWith(PNG_PREFIX) ? item.url : null;
  const r = item?.rect;
  const ok = r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;
  const rect = ok ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
  const px = Number.isFinite(item?.px) && item.px > 0 ? item.px : 0;
  return url || rect ? { url, rect, px } : null;
}

const collect = (frames) =>
  frames
    .flatMap((f) => (Array.isArray(f.result) ? f.result : []))
    .map(cleanItem)
    .filter(Boolean);

function snapIn(tabId, target, opts) {
  return chrome.scripting.executeScript({ target: { tabId, ...target }, world: "MAIN", func: snap, args: [opts] });
}

async function captureFrames(tabId, opts) {
  try {
    return await snapIn(tabId, { allFrames: true }, opts);
  } catch {
    // A frame the extension can't access fails the whole call, so retry with just the top frame.
    try {
      return await snapIn(tabId, { frameIds: [0] }, opts);
    } catch (error) {
      console.error("CanvasCapture: could not inject into tab:", error);
      return [];
    }
  }
}

// The canvas under the point where the context menu was opened, as recorded by pick.js.
async function captureAt(tabId, frameId) {
  try {
    const [p] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      func: () => globalThis.canvasCapturePoint,
    });
    const point = p?.result;
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
    return await snapIn(tabId, { frameIds: [frameId] }, { point: { x: point.x, y: point.y } });
  } catch {
    return [];
  }
}

async function topViewport(tabId) {
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => ({ w: window.innerWidth, h: window.innerHeight }),
    });
    const v = r?.result;
    return v && Number.isFinite(v.w) && v.w > 0 ? v : null;
  } catch {
    return null;
  }
}

let offscreenUsers = 0;
let offscreenReady = null;

async function withOffscreen(fn) {
  offscreenUsers++;
  try {
    offscreenReady ??= chrome.offscreen
      .createDocument({
        url: "offscreen.html",
        reasons: ["BLOBS"],
        justification: "Create blob URLs for saving captured images",
      })
      .catch((e) => {
        // Left open by a previous service worker instance.
        if (!/single offscreen/i.test(e.message)) throw e;
      });
    await offscreenReady;
    return await fn();
  } finally {
    if (--offscreenUsers === 0) {
      offscreenReady = null;
      await chrome.offscreen.closeDocument().catch(() => {});
    }
  }
}

// Resolves true when the download finishes, false if it is interrupted or cancelled.
function settled(id) {
  return new Promise((resolve) => {
    const done = (state) => {
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(state === "complete");
    };
    const onChanged = (d) => {
      if (d.id === id && d.state && d.state.current !== "in_progress") done(d.state.current);
    };
    chrome.downloads.onChanged.addListener(onChanged);
    chrome.downloads.search({ id }).then(([d]) => d && d.state !== "in_progress" && done(d.state));
  });
}

async function save(files) {
  const results = await Promise.all(
    files.map(async ({ url, filename }) => {
      try {
        return await settled(await chrome.downloads.download({ url, filename, conflictAction: "uniquify" }));
      } catch (error) {
        console.error("CanvasCapture: download failed:", error);
        return false;
      }
    })
  );
  return results.filter(Boolean).length;
}

// Clipboard writes need a focused document, which the offscreen document never is, so write from the page.
async function copyToClipboard(tabId, frameId, dataUrl) {
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      args: [dataUrl],
      func: async (url) => {
        try {
          const bin = atob(url.slice(url.indexOf(",") + 1));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: "image/png" });
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          return "ok";
        } catch (e) {
          return String(e);
        }
      },
    });
    if (r?.result === "ok") return 1;
    console.error("CanvasCapture: could not copy:", r?.result);
  } catch (error) {
    console.error("CanvasCapture: could not copy:", error);
  }
  return 0;
}

// Saves (or copies) canvases: the one under the context menu when frameId is given, otherwise all of them.
async function run(tab, { copy = false, frameId } = {}) {
  const now = new Date();
  const settings = await chrome.storage.sync.get(DEFAULTS);
  let items = frameId === undefined ? [] : collect(await captureAt(tab.id, frameId));
  if (!items.length) items = collect(await captureFrames(tab.id, { minSize: Number(settings.minSize) || 0 }));
  if (copy && items.length > 1) items = [items.reduce((a, b) => (b.px > a.px ? b : a))];

  // Canvases that can't be read directly are cropped from a screenshot; with none usable, the whole tab is used.
  const viewport = await topViewport(tab.id);
  let jobs = items.map((i) => (i.url ? { type: "data", url: i.url } : { type: "crop", rect: i.rect }));
  if (!viewport) jobs = jobs.filter((j) => j.type === "data");
  if (!jobs.length) jobs = [{ type: "full" }];

  let shot = null;
  if (jobs.some((j) => j.type !== "data")) {
    try {
      shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    } catch (error) {
      console.error("CanvasCapture: could not screenshot tab:", error);
      jobs = jobs.filter((j) => j.type === "data");
    }
  }
  if (!jobs.length) return badge(tab.id, "!", "#c62828");

  const format = copy ? FORMATS.png : FORMATS[settings.format] || FORMATS.png;
  const fill = format.type === "image/jpeg" || settings.fill ? settings.fillColor : null;
  const output = { type: format.type, quality: Number(settings.quality) || 0.92, fill, dataUrl: copy };
  const meta =
    settings.metadata && !copy
      ? {
          title: tab.title || "",
          url: tab.url || "",
          created: localIso(now),
          software: `CanvasCapture ${chrome.runtime.getManifest().version}`,
        }
      : null;

  const done = await withOffscreen(async () => {
    const images = await chrome.runtime.sendMessage({ target: "offscreen", jobs, shot, viewport, output, meta });
    const ready = (Array.isArray(images) ? images : []).filter((i) => typeof i?.url === "string");
    if (copy) return ready.length ? copyToClipboard(tab.id, frameId ?? 0, ready[0].url) : 0;
    const vars = nameVars(tab, now);
    const files = ready.map(({ url, w, h }, i) => ({
      url,
      filename: `${fileName(settings.name, { ...vars, size: `${w}x${h}` }, i + 1, ready.length)}.${format.ext}`,
    }));
    const n = await save(files);
    const urls = ready.map((i) => i.url);
    chrome.runtime.sendMessage({ target: "offscreen", type: "revoke", urls }).catch(() => {});
    return n;
  });
  if (!done) return badge(tab.id, "!", "#c62828");
  badge(tab.id, copy ? "✓" : String(done), "#2e7d32");
}

const runSafely = (tab, opts) => run(tab, opts).catch((e) => console.error("CanvasCapture:", e));

chrome.action.onClicked.addListener((tab) => runSafely(tab));

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "copy-canvas" && tab) runSafely(tab, { copy: true });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || (info.menuItemId !== "save-canvas" && info.menuItemId !== "copy-canvas")) return;
  setMenuVisible(false);
  runSafely(tab, { copy: info.menuItemId === "copy-canvas", frameId: info.frameId });
});

const MENU_IDS = ["save-canvas", "copy-canvas"];
const MENU_HIDE_MS = 5000;
let menuVisible = false;
let menuHideTimer;

// pick.js reports on each right-click whether a canvas is under the cursor; the items show only then.
function setMenuVisible(visible) {
  clearTimeout(menuHideTimer);
  // Hidden again shortly after, so they don't linger in the toolbar button's menu.
  if (visible) menuHideTimer = setTimeout(() => setMenuVisible(false), MENU_HIDE_MS);
  if (visible === menuVisible) return;
  menuVisible = visible;
  for (const id of MENU_IDS) chrome.contextMenus.update(id, { visible }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === "menu" && sender.tab) setMenuVisible(!!msg.visible);
});

async function syncMenus() {
  const { contextMenu } = await chrome.storage.sync.get(DEFAULTS);
  await chrome.contextMenus.removeAll();
  menuVisible = false;
  if (!contextMenu) return;
  // Chrome matches a bare <canvas> only to "all", so visibility is switched per right-click instead.
  const contexts = ["all"];
  chrome.contextMenus.create({ id: "save-canvas", title: "Save this canvas", contexts, visible: false });
  chrome.contextMenus.create({ id: "copy-canvas", title: "Copy this canvas", contexts, visible: false });
}

let menusSyncing = Promise.resolve();
const queueMenus = () => {
  menusSyncing = menusSyncing.then(syncMenus).catch((e) => console.error("CanvasCapture: menu update failed:", e));
};

function preserveMatches({ preserve, sites }) {
  if (preserve === "always") return ["<all_urls>"];
  return sites.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]);
}

async function syncPreserve() {
  const settings = await chrome.storage.sync.get(DEFAULTS);
  await chrome.scripting.unregisterContentScripts({ ids: ["preserve"] }).catch(() => {});
  const matches = preserveMatches(settings);
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([
    {
      id: "preserve",
      js: ["preserve.js"],
      matches,
      runAt: "document_start",
      allFrames: true,
      matchOriginAsFallback: true,
      world: "MAIN",
    },
  ]);
}

// Serialized so quick successive setting changes can't race on the script id.
let syncing = Promise.resolve();
const queueSync = () => {
  syncing = syncing.then(syncPreserve).catch((e) => console.error("CanvasCapture: sync failed:", e));
};

chrome.runtime.onInstalled.addListener(async () => {
  queueMenus();
  // Older settings: "off" is "chosen sites" with none chosen, and the folder became part of the name template.
  const { preserve, folder } = await chrome.storage.sync.get(["preserve", "folder"]);
  if (preserve === "off") await chrome.storage.sync.set({ preserve: "sites", sites: [] });
  if (folder !== undefined) {
    const dir = cleanPath(folder);
    if (dir) await chrome.storage.sync.set({ name: `${dir}/${NAME_DEFAULT}` });
    await chrome.storage.sync.remove("folder");
  }
  queueSync();
});
chrome.runtime.onStartup.addListener(queueSync);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if ("preserve" in changes || "sites" in changes) queueSync();
  if ("contextMenu" in changes) queueMenus();
});
