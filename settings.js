// Shared by the service worker (importScripts) and the options page.
const NAME_DEFAULT = "{site}-{date}-{time}";

const DEFAULTS = {
  preserve: "always",
  sites: [],
  format: "png",
  quality: 0.92,
  fill: false,
  fillColor: "#ffffff",
  name: NAME_DEFAULT,
  metadata: true,
  minSize: 0,
  contextMenu: true,
};

const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

// One folder or file name that Windows, macOS and Linux all accept.
function cleanSegment(s) {
  s = s.replace(/[<>:"|?*\x00-\x1f]/g, "_").replace(/^[\s.]+|[\s.]+$/g, "");
  if (RESERVED_NAME.test(s)) s = "_" + s;
  return s.slice(0, 120).trim();
}

const cleanPath = (p) => String(p || "").split(/[\\/]+/).map(cleanSegment).filter(Boolean).join("/");

// Values for the name template that are the same for every image of one capture.
function nameVars(tab, date = new Date()) {
  let site = "";
  try {
    site = new URL(tab.url).hostname.replace(/^www\./, "");
  } catch {}
  const p = (n) => String(n).padStart(2, "0");
  return {
    site: site || "canvas",
    title: (tab.title || "").trim().slice(0, 80) || "untitled",
    date: `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}`,
    time: `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`,
  };
}

// Fills the template; "/" in it makes folders, and a number is added when several images share one name.
function fileName(template, vars, n, count) {
  const t = String(template || "").trim() || NAME_DEFAULT;
  const filled = t.replace(/\{(\w+)\}/g, (m, k) =>
    k === "n" ? String(n) : k in vars ? String(vars[k]).replace(/[\\/]/g, "_") : m
  );
  const path = cleanPath(filled) || "canvas";
  return count > 1 && !t.includes("{n}") ? `${path}-${n}` : path;
}
