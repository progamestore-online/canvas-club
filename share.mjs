import { UNNAMED } from './artist-name.mjs';

const MAX_ART = 768 * 1024;
export const artId = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;

export function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

// Publication copies originate from the 820 x 615 studio canvas. Downscaling is allowed.
const dimensionsOK = (w, h) => w > 0 && h > 0 && w <= 820 && h <= 615;
const fourCC = (b, i) => String.fromCharCode(...b.subarray(i, i + 4));
const u24 = (b, i) => b[i] + b[i + 1] * 256 + b[i + 2] * 65536;

function validPng(b) {
  if (b.length < 57 || ![137,80,78,71,13,10,26,10].every((v, i) => b[i] === v)) return false;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let offset = 8, ihdr = false, idat = false, afterIdat = false, palette = false, color;
  while (offset + 12 <= b.length) {
    const length = view.getUint32(offset), end = offset + 12 + length;
    if (end > b.length) return false;
    const type = fourCC(b, offset + 4);
    if (!/^[A-Za-z]{4}$/.test(type) || type[2] !== type[2].toUpperCase()) return false;
    let crc = 0xffffffff;
    for (let i = offset + 4; i < end - 4; i++) {
      crc ^= b[i];
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    if ((crc ^ 0xffffffff) >>> 0 !== view.getUint32(end - 4)) return false;
    if (!ihdr) {
      if (type !== 'IHDR' || length !== 13) return false;
      const w = view.getUint32(offset + 8), h = view.getUint32(offset + 12);
      const depth = b[offset + 16]; color = b[offset + 17];
      const depths = {0:[1,2,4,8,16], 2:[8,16], 3:[1,2,4,8], 4:[8,16], 6:[8,16]};
      if (!dimensionsOK(w, h) || !depths[color]?.includes(depth) || b[offset + 18] || b[offset + 19] || b[offset + 20] > 1) return false;
      ihdr = true;
    } else if (type === 'IHDR' || type === 'acTL' || type === 'fcTL' || type === 'fdAT') return false;
    else if (type === 'PLTE') {
      if (palette || idat || color === 0 || color === 4 || !length || length > 768 || length % 3) return false;
      palette = true;
    }
    else if (type === 'IDAT') { if (afterIdat || !length || (color === 3 && !palette)) return false; idat = true; }
    else if (type === 'IEND') return idat && length === 0 && end === b.length;
    else {
      if (type[0] === type[0].toUpperCase() && type !== 'PLTE') return false;
      if (idat) afterIdat = true;
    }
    offset = end;
  }
  return false;
}

function validWebp(b) {
  if (b.length < 30 || fourCC(b, 0) !== 'RIFF' || fourCC(b, 8) !== 'WEBP') return false;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (view.getUint32(4, true) !== b.length - 8) return false;
  let offset = 12, extended = false, image = false, width, height;
  while (offset + 8 <= b.length) {
    const type = fourCC(b, offset), length = view.getUint32(offset + 4, true);
    const start = offset + 8, end = start + length, next = end + (length & 1);
    if (next > b.length || (length & 1 && b[end] !== 0)) return false;
    if (type === 'VP8X') {
      if (offset !== 12 || length !== 10 || b[start] & 0xc3 || b[start + 1] || b[start + 2] || b[start + 3]) return false;
      extended = true; width = u24(b, start + 4) + 1; height = u24(b, start + 7) + 1;
      if (!dimensionsOK(width, height)) return false;
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (image) return false;
      let w, h;
      if (type === 'VP8 ') {
        if (length < 10 || (b[start] & 1) || b[start + 3] !== 0x9d || b[start + 4] !== 1 || b[start + 5] !== 0x2a) return false;
        w = view.getUint16(start + 6, true) & 0x3fff; h = view.getUint16(start + 8, true) & 0x3fff;
        if ((u24(b, start) >>> 5) + 10 > length) return false;
      } else {
        if (length < 5 || b[start] !== 0x2f || b[start + 4] & 0xe0) return false;
        const bits = view.getUint32(start + 1, true); w = (bits & 0x3fff) + 1; h = ((bits >>> 14) & 0x3fff) + 1;
      }
      if (!dimensionsOK(w, h) || (extended && (w !== width || h !== height))) return false;
      image = true;
    } else if (type === 'ANIM' || type === 'ANMF' || !extended) return false;
    offset = next;
  }
  return image && offset === b.length;
}

export async function readDrawing(request) {
  const mime = request.headers.get('Content-Type');
  if (mime !== 'image/webp' && mime !== 'image/png') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ART) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let cursor = 0;
  for (const chunk of chunks) { bytes.set(chunk, cursor); cursor += chunk.byteLength; }
  if (!(mime === 'image/png' ? validPng(bytes) : validWebp(bytes))) return null;
  return { buffer: bytes.buffer, mime };
}

export async function publishCommunity(fetcher, secret, drawing) {
  const path = '/?drawing=' + drawing.id;
  const previewPath = '/art/' + drawing.id + '.webp';
  const response = await fetcher('https://mcp.progamestore.online/v1/community/posts?game=canvas-club', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceId: drawing.id, topic: 'drawing', text: drawing.title, author: drawing.artist ?? UNNAMED,
      path, previewPath,
    }),
    redirect: 'error',
  });
  return response.ok;
}
