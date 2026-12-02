const $ = (id) => document.getElementById(id);
const preserveRadios = [...document.querySelectorAll("input[name=preserve]")];
const formatRadios = [...document.querySelectorAll("input[name=format]")];

$("version").textContent = `Version ${chrome.runtime.getManifest().version}`;

let settings = { ...DEFAULTS };

function parseSites(text) {
  return text
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase().replace(/^\*\./, ""))
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s.includes("://") ? s : "http://" + s).hostname.replace(/^www\./, "");
      } catch {
        return null;
      }
    })
    .filter((h) => h && /^[a-z0-9.-]+$/.test(h));
}

function renderSites() {
  $("sites-panel").classList.toggle("disabled", settings.preserve !== "sites");
  $("sites").replaceChildren(
    ...(settings.sites.length
      ? settings.sites.map((host) => {
          const li = document.createElement("li");
          const remove = document.createElement("button");
          remove.textContent = "Remove";
          remove.addEventListener("click", () => update({ sites: settings.sites.filter((h) => h !== host) }));
          li.append(host, remove);
          return li;
        })
      : [Object.assign(document.createElement("li"), { className: "empty", textContent: "No sites yet." })])
  );
}

// Reflects settings in the controls; text fields are left alone while being typed in.
function render() {
  preserveRadios.forEach((r) => (r.checked = r.value === settings.preserve));
  formatRadios.forEach((r) => (r.checked = r.value === settings.format));
  renderSites();
  const jpeg = settings.format === "jpeg";
  $("quality").value = settings.quality;
  $("quality-value").textContent = `${Math.round(settings.quality * 100)}%`;
  $("quality-row").classList.toggle("disabled", settings.format === "png");
  $("fill").checked = jpeg || settings.fill;
  $("fill").disabled = jpeg;
  $("fill-hint").hidden = !jpeg;
  $("fill-color").value = settings.fillColor;
  $("context-menu").checked = settings.contextMenu;
  if (document.activeElement !== $("name")) $("name").value = settings.name;
  $("metadata").checked = settings.metadata;
  renderPreview();
  if (document.activeElement !== $("min-size")) $("min-size").value = settings.minSize;
}

const EXT = { png: "png", jpeg: "jpg", webp: "webp" };
const SAMPLE_TAB = { url: "https://example.com/demos/aurora", title: "Aurora flow" };

// Shows what the template produces for an example page with two canvases.
function renderPreview() {
  const vars = { ...nameVars(SAMPLE_TAB), size: "1920x1080" };
  const name = fileName($("name").value, vars, 1, 2);
  $("name-preview").textContent = `Example: Downloads/${name}.${EXT[settings.format] || "png"}`;
}

let statusTimer;
function update(change) {
  settings = { ...settings, ...change };
  render();
  chrome.storage.sync.set(settings).then(() => {
    $("status").textContent = "Saved";
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => ($("status").textContent = ""), 2000);
  });
}

// Saves text fields shortly after typing stops, so closing the tab right away still keeps the edit.
function debounced(fn, ms = 400) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

preserveRadios.forEach((r) => r.addEventListener("change", () => update({ preserve: r.value })));
formatRadios.forEach((r) => r.addEventListener("change", () => update({ format: r.value })));
$("quality").addEventListener("input", (e) => update({ quality: Number(e.target.value) }));
$("fill").addEventListener("change", (e) => update({ fill: e.target.checked }));
$("context-menu").addEventListener("change", (e) => update({ contextMenu: e.target.checked }));
$("fill-color").addEventListener("input", debounced((e) => update({ fillColor: e.target.value }), 150));
const saveName = debounced(() => update({ name: $("name").value.trim() || NAME_DEFAULT }));
$("name").addEventListener("input", () => {
  renderPreview();
  saveName();
});
$("name").addEventListener("blur", () => ($("name").value = settings.name));
document.querySelectorAll("[data-token]").forEach((b) =>
  b.addEventListener("click", () => {
    const el = $("name");
    const at = el.selectionStart ?? el.value.length;
    el.setRangeText(b.dataset.token, at, el.selectionEnd ?? at, "end");
    el.focus();
    el.dispatchEvent(new Event("input"));
  })
);
$("name-reset").addEventListener("click", () => {
  $("name").value = NAME_DEFAULT;
  update({ name: NAME_DEFAULT });
});
$("metadata").addEventListener("change", (e) => update({ metadata: e.target.checked }));
$("min-size").addEventListener(
  "input",
  debounced((e) => update({ minSize: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))
);
$("min-size").addEventListener("blur", () => ($("min-size").value = settings.minSize));

$("add").addEventListener("submit", (e) => {
  e.preventDefault();
  const added = parseSites($("site").value);
  if (!added.length) return $("site").select();
  update({ sites: [...new Set([...settings.sites, ...added])].sort() });
  $("site").value = "";
});

const COMMAND_NAMES = { _execute_action: "Save all canvases", "copy-canvas": "Copy the largest canvas" };
chrome.commands.getAll().then((commands) => {
  $("shortcuts").replaceChildren(
    ...commands
      .filter((c) => c.name in COMMAND_NAMES)
      .flatMap((c) => [
        Object.assign(document.createElement("dt"), { textContent: c.shortcut || "Not set" }),
        Object.assign(document.createElement("dd"), { textContent: COMMAND_NAMES[c.name] }),
      ])
  );
});
$("edit-shortcuts").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

chrome.storage.sync.get(DEFAULTS).then((stored) => {
  settings = { ...stored, preserve: stored.preserve === "always" ? "always" : "sites" };
  render();
});
