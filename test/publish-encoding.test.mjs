import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { readDrawing } from '../share.mjs';
import { encodeForPublish } from '../public/encode.js';

const webp = readFileSync(new URL('./fixtures/canvas.webp', import.meta.url));
const png = readFileSync(new URL('./fixtures/canvas.png', import.meta.url));
const request = (bytes, mime) => new Request('http://localhost/api/publish', { method: 'POST', headers: { 'Content-Type': mime }, body: bytes });
test('native WebP accepted', async () => {
  const bytes = webp;
  const result = await readDrawing(request(bytes, 'image/webp'));
  assert.equal(result.mime, 'image/webp'); assert.equal(result.buffer.byteLength, bytes.length);
});
test('PNG fallback accepted', async () => {
  const result = await readDrawing(request(png, 'image/png'));
  assert.equal(result.mime, 'image/png'); assert.equal(result.buffer.byteLength, png.length);
});
test('forced PNG fallback is encoded', async () => {
  const canvas = { toBlob: (cb, type) => cb(type === 'image/png' ? new Blob([png], { type }) : null) };
  const result = await encodeForPublish(canvas);
  assert.equal(result.type, 'image/png'); assert.ok(result.size <= 786432);
});
test('oversize WebP is rejected', async () => {
  const bytes = Buffer.alloc(897430); webp.copy(bytes);
  assert.equal(await readDrawing(request(bytes, 'image/webp')), null);
});
test('invalid MIME is rejected', async () => assert.equal(await readDrawing(request(webp, 'image/gif')), null));
test('invalid signature is rejected', async () => assert.equal(await readDrawing(request(png, 'image/webp')), null));
test('repeated encoding is deterministic for deterministic encoder', async () => {
  const canvas = { toBlob: cb => cb(new Blob([webp], { type: 'image/webp' })) };
  assert.equal((await encodeForPublish(canvas)).size, (await encodeForPublish(canvas)).size);
});
test('handler accepts and stores validated media type', async () => {
  let stored;
  const handler = async req => { stored = await readDrawing(req); return new Response(null, { status: stored ? 200 : 415 }); };
  assert.equal((await handler(request(webp, 'image/webp'))).status, 200);
  assert.equal(stored.mime, 'image/webp');
});


test('rejects truncated signatures, bad chunk lengths, and trailing data', async () => {
  for (const [bytes, mime] of [[png.subarray(0, 8), 'image/png'], [Buffer.from('RIFF0000WEBP'), 'image/webp'], [Buffer.concat([png, Buffer.from('x')]), 'image/png'], [webp.subarray(0, webp.length - 1), 'image/webp']]) {
    assert.equal(await readDrawing(request(bytes, mime)), null);
  }
});

test('accepted bytes are unchanged', async () => {
  for (const [bytes, mime] of [[png, 'image/png'], [webp, 'image/webp']]) {
    const result = await readDrawing(request(bytes, mime));
    assert.deepEqual(Buffer.from(result.buffer), bytes);
  }
});

const lossless = readFileSync(new URL('./fixtures/canvas-lossless.webp', import.meta.url));
function pngDimensions(width, height) {
  const b = Buffer.from(png);
  b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20);
  let crc = 0xffffffff;
  for (const byte of b.subarray(12, 29)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  b.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 29);
  return b;
}
function chunkOffset(bytes, type) {
  for (let i = 12; i + 8 <= bytes.length;) {
    const length = bytes.readUInt32LE(i + 4);
    if (bytes.toString('ascii', i, i + 4) === type) return i;
    i += 8 + length + (length & 1);
  }
  throw new Error(`missing ${type}`);
}
function webpDimensions(width, height) {
  const b = Buffer.from(webp);
  const x = chunkOffset(b, 'VP8X');
  b.writeUIntLE(width ? width - 1 : 0xffffff, x + 12, 3);
  b.writeUIntLE(height ? height - 1 : 0xffffff, x + 15, 3);
  const vp8 = chunkOffset(b, 'VP8 ');
  b.writeUInt16LE(width, vp8 + 14); b.writeUInt16LE(height, vp8 + 16);
  return b;
}
test('rejects zero and oversized PNG and VP8 dimensions', async () => {
  for (const [w, h] of [[0, 12], [16, 0], [821, 12], [16, 616]]) {
    assert.equal(await readDrawing(request(pngDimensions(w, h), 'image/png')), null, `PNG ${w}x${h}`);
    assert.equal(await readDrawing(request(webpDimensions(w, h), 'image/webp')), null, `WebP ${w}x${h}`);
  }
});
test('rejects WebP animation flags and animation chunks', async () => {
  const flag = Buffer.from(webp); flag[chunkOffset(flag, 'VP8X') + 8] |= 2;
  const variants = [flag];
  for (const type of ['ANIM', 'ANMF']) {
    const extra = Buffer.alloc(8); extra.write(type);
    const b = Buffer.concat([webp, extra]); b.writeUInt32LE(b.length - 8, 4); variants.push(b);
  }
  for (const b of variants) assert.equal(await readDrawing(request(b, 'image/webp')), null);
});
test('accepts real lossless VP8L and rejects malformed or oversized VP8L', async () => {
  const offset = chunkOffset(lossless, 'VP8L');
  const accepted = await readDrawing(request(lossless, 'image/webp'));
  assert.deepEqual(Buffer.from(accepted.buffer), lossless);
  const badSignature = Buffer.from(lossless); badSignature[offset + 8] = 0;
  const badVersion = Buffer.from(lossless); badVersion[offset + 12] |= 0xe0;
  const oversized = Buffer.from(lossless);
  const bits = oversized.readUInt32LE(offset + 9);
  oversized.writeUInt32LE(((bits & ~0x3fff) | 820) >>> 0, offset + 9);
  for (const b of [badSignature, badVersion, oversized, lossless.subarray(0, offset + 12)]) {
    assert.equal(await readDrawing(request(b, 'image/webp')), null);
  }
});
test('rejects bare PNG and RIFF signatures explicitly', async () => {
  assert.equal(await readDrawing(request(png.subarray(0, 8), 'image/png')), null);
  const stub = Buffer.from('RIFF\x04\x00\x00\x00WEBP', 'binary');
  assert.equal(await readDrawing(request(stub, 'image/webp')), null);
});
