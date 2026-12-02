// The CanvasCapture icon as SVG: a solid camera silhouette in teal, with a white lens ring and flash.
// "glyph" keeps the lens centre teal; "warm" fills it with the canvas orange.
// Sizes up to 38 use a version drawn on the 16 px grid (1 px = 6.25 units) so the toolbar icon stays crisp.
const ICON_STYLE = "warm";
const ICON_STYLES = ["glyph", "warm"];
const ICON_PADDING = { 16: 0, 19: 0, 32: 0, 38: 0, 48: 2, 128: 16 };

// Camera geometry in 100-unit coordinates.
const ICON_SHAPES = {
  large: {
    body: [0, 23, 100, 89, 8],
    hump: { base: [25, 74], top: [36.5, 63.5], y: [11, 24], r: 2.5 },
    shutter: [11, 15.5, 23.5, 25, 3],
    lens: [50, 55.5],
    ring: 27,
    glass: 19,
    flash: [84.5, 35.5, 3.9],
  },
  small: {
    body: [0, 25, 100, 87.5, 12.5],
    hump: { base: [25, 75], top: [37.5, 62.5], y: [12.5, 26], r: 2 },
    shutter: [12.5, 18.75, 25, 26, 2],
    lens: [50, 56.25],
    ring: 25,
    glass: 12.5,
    flash: null,
  },
};

function iconSvg(size, { padding = ICON_PADDING[size] ?? Math.round(size / 8), style = ICON_STYLE } = {}) {
  const d = ICON_SHAPES[size <= 38 ? "small" : "large"];
  const art = size - padding * 2;
  const k = art / 100;
  const s = (v) => +(v * k).toFixed(3);
  const p = (v) => +(padding + v * k).toFixed(3);
  const box = ([x0, y0, x1, y1, r], fill) =>
    `<rect x="${p(x0)}" y="${p(y0)}" width="${s(x1 - x0)}" height="${s(y1 - y0)}" rx="${s(r)}" fill="${fill}"/>`;

  // Viewfinder hump: sloped shoulders rising from the body to a flat, slightly rounded top.
  const { base: [b0, b1], top: [t0, t1], y: [yt, yb], r } = d.hump;
  const hump =
    `M${p(b0)} ${p(yb)}L${p(t0 - r * 0.5)} ${p(yt + r)}Q${p(t0)} ${p(yt)} ${p(t0 + r)} ${p(yt)}` +
    `H${p(t1 - r)}Q${p(t1)} ${p(yt)} ${p(t1 + r * 0.5)} ${p(yt + r)}L${p(b1)} ${p(yb)}Z`;

  const [lx, ly] = d.lens;
  const warm = style === "warm";
  const highlight = warm && d.flash
    ? `<circle cx="${p(lx - d.glass * 0.35)}" cy="${p(ly - d.glass * 0.35)}" r="${s(d.glass * 0.2)}" fill="#fff" opacity=".85"/>`
    : "";
  const flash = d.flash ? `<circle cx="${p(d.flash[0])}" cy="${p(d.flash[1])}" r="${s(d.flash[2])}" fill="#fff"/>` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="${padding}" y1="${padding}" x2="${size - padding}" y2="${size - padding}">
      <stop offset="0" stop-color="#25b6bf"/><stop offset="1" stop-color="#0e6a75"/>
    </linearGradient>
    <linearGradient id="lens" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffb45a"/><stop offset="1" stop-color="#ff5f6d"/>
    </linearGradient>
  </defs>
  <path d="${hump}" fill="url(#bg)"/>
  ${box(d.shutter, "url(#bg)")}
  ${box(d.body, "url(#bg)")}
  <circle cx="${p(lx)}" cy="${p(ly)}" r="${s(d.ring)}" fill="#fff"/>
  <circle cx="${p(lx)}" cy="${p(ly)}" r="${s(d.glass)}" fill="${warm ? "url(#lens)" : "url(#bg)"}"/>
  ${highlight}${flash}
</svg>`;
}

const iconUrl = (size, opts) => "data:image/svg+xml," + encodeURIComponent(iconSvg(size, opts));
