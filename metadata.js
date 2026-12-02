// Writes the capture's source into PNG, JPEG and WebP files: XMP for all three, plus text chunks in PNG.
const utf8 = (s) => new TextEncoder().encode(s);

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function xmpPacket({ title, url, created, software, description }) {
  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const alt = (s) => `<rdf:Alt><rdf:li xml:lang="x-default">${esc(s)}</rdf:li></rdf:Alt>`;
  return (
    `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">` +
    `<dc:title>${alt(title)}</dc:title><dc:description>${alt(description)}</dc:description>` +
    `<dc:source>${esc(url)}</dc:source><xmp:CreateDate>${esc(created)}</xmp:CreateDate>` +
    `<xmp:CreatorTool>${esc(software)}</xmp:CreatorTool>` +
    `</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`
  );
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const body = concat([utf8(type), data]);
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(body, 4);
  view.setUint32(8 + data.length, crc32(body));
  return out;
}

// iTXt: keyword, no compression, no language, UTF-8 text.
const iTXt = (keyword, text) => pngChunk("iTXt", concat([utf8(keyword), new Uint8Array(5), utf8(text)]));

function pngWithMeta(bytes, meta) {
  const IHDR_END = 33;
  const chunks = [
    iTXt("Title", meta.title),
    iTXt("Description", meta.description),
    iTXt("URL", meta.url),
    iTXt("Creation Time", meta.created),
    iTXt("Software", meta.software),
    iTXt("XML:com.adobe.xmp", xmpPacket(meta)),
  ];
  return concat([bytes.subarray(0, IHDR_END), ...chunks, bytes.subarray(IHDR_END)]);
}

function jpegWithMeta(bytes, meta) {
  const payload = concat([utf8("http://ns.adobe.com/xap/1.0/\0"), utf8(xmpPacket(meta))]);
  if (payload.length + 2 > 0xffff) return bytes;
  const app1 = new Uint8Array(4 + payload.length);
  app1.set([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  app1.set(payload, 4);
  // After SOI, and after the JFIF APP0 segment when there is one.
  let at = 2;
  if (bytes[2] === 0xff && bytes[3] === 0xe0) at = 4 + ((bytes[4] << 8) | bytes[5]);
  return concat([bytes.subarray(0, at), app1, bytes.subarray(at)]);
}

const fourcc = (b, off) => String.fromCharCode(b[off], b[off + 1], b[off + 2], b[off + 3]);

// XMP needs the extended (VP8X) WebP layout; simple lossy/lossless files are converted to it.
function webpWithMeta(bytes, meta, w, h) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  for (let off = 12; off + 8 <= bytes.length; ) {
    const size = view.getUint32(off + 4, true);
    chunks.push({ id: fourcc(bytes, off), data: bytes.subarray(off + 8, off + 8 + size) });
    off += 8 + size + (size & 1);
  }
  let vp8x = chunks.find((c) => c.id === "VP8X");
  if (!vp8x) {
    const d = new Uint8Array(10);
    const first = chunks[0];
    if (first?.id === "VP8L" && (first.data[4] >> 4) & 1) d[0] |= 0x10;
    d.set([(w - 1) & 0xff, ((w - 1) >> 8) & 0xff, ((w - 1) >> 16) & 0xff], 4);
    d.set([(h - 1) & 0xff, ((h - 1) >> 8) & 0xff, ((h - 1) >> 16) & 0xff], 7);
    vp8x = { id: "VP8X", data: d };
    chunks.unshift(vp8x);
  } else {
    vp8x.data = vp8x.data.slice();
  }
  vp8x.data[0] |= 0x04;
  const kept = chunks.filter((c) => c.id !== "XMP ");
  kept.push({ id: "XMP ", data: utf8(xmpPacket(meta)) });

  const parts = kept.flatMap(({ id, data }) => {
    const head = new Uint8Array(8);
    head.set(utf8(id));
    new DataView(head.buffer).setUint32(4, data.length, true);
    return data.length & 1 ? [head, data, new Uint8Array(1)] : [head, data];
  });
  const body = concat([utf8("WEBP"), ...parts]);
  const riff = new Uint8Array(8);
  riff.set(utf8("RIFF"));
  new DataView(riff.buffer).setUint32(4, body.length, true);
  return concat([riff, body]);
}

async function withMetadata(blob, meta, w, h) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const out =
    blob.type === "image/png"
      ? pngWithMeta(bytes, meta)
      : blob.type === "image/jpeg"
        ? jpegWithMeta(bytes, meta)
        : blob.type === "image/webp"
          ? webpWithMeta(bytes, meta, w, h)
          : bytes;
  return new Blob([out], { type: blob.type });
}
