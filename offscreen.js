function decode(dataUrl) {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/png" });
}

function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// Screenshot pixels for a rect in top-viewport CSS pixels, clamped to the image.
function cropRect(bitmap, scale, { x, y, w, h }) {
  const sx = Math.max(0, Math.round(x * scale));
  const sy = Math.max(0, Math.round(y * scale));
  const sw = Math.min(bitmap.width, Math.round((x + w) * scale)) - sx;
  const sh = Math.min(bitmap.height, Math.round((y + h) * scale)) - sy;
  return sw > 0 && sh > 0 ? { x: sx, y: sy, w: sw, h: sh } : null;
}

function encode(source, r, { type, quality, fill }) {
  const canvas = new OffscreenCanvas(r.w, r.h);
  const ctx = canvas.getContext("2d");
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, r.w, r.h);
  }
  ctx.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return canvas.convertToBlob({ type, quality });
}

const whole = (img) => ({ x: 0, y: 0, w: img.width, h: img.height });

const KIND = { data: "Canvas", crop: "Screenshot of a canvas", full: "Visible part of the tab" };

// Turns each job into { url, w, h }: a blob URL for chrome.downloads, or a data URL for the clipboard.
async function render({ jobs, shot, viewport, output, meta }) {
  const shotBlob = shot && decode(shot);
  const bitmap = shotBlob && (await createImageBitmap(shotBlob));
  const scale = bitmap && viewport ? bitmap.width / viewport.w : 1;
  const asIs = output.type === "image/png" && !output.fill;

  async function produce(job) {
    if (job.type === "data") {
      const png = decode(job.url);
      if (asIs) {
        const ihdr = new DataView(await png.slice(16, 24).arrayBuffer());
        return { blob: png, w: ihdr.getUint32(0), h: ihdr.getUint32(4) };
      }
      const img = await createImageBitmap(png, { premultiplyAlpha: "none" });
      return { blob: await encode(img, whole(img), output), w: img.width, h: img.height };
    }
    if (!bitmap) return null;
    const r = job.type === "full" ? whole(bitmap) : cropRect(bitmap, scale, job.rect);
    if (!r) return null;
    const blob = job.type === "full" && asIs ? shotBlob : await encode(bitmap, r, output);
    return { blob, w: r.w, h: r.h };
  }

  return Promise.all(
    jobs.map(async (job) => {
      try {
        const out = await produce(job);
        if (!out) return null;
        let { blob, w, h } = out;
        if (meta) {
          const description = `${KIND[job.type]}, ${w}x${h}`;
          blob = await withMetadata(blob, { ...meta, description }, w, h);
        }
        const url = output.dataUrl ? await toDataUrl(blob) : URL.createObjectURL(blob);
        return { url, w, h };
      } catch (e) {
        console.error("CanvasCapture: could not prepare image:", e);
        return null;
      }
    })
  );
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.target !== "offscreen") return;
  if (msg.type === "revoke") {
    msg.urls.forEach((u) => URL.revokeObjectURL(u));
    return;
  }
  render(msg).then(reply, () => reply([]));
  return true;
});
