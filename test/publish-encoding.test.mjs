import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDrawing } from '../share.mjs';
import { encodeForPublish } from '../public/encode.js';

const webp = Buffer.from('RIFF0000WEBP');
const png = Buffer.from([137,80,78,71,13,10,26,10]);
const request = (bytes, mime) => new Request('http://localhost/api/publish', { method: 'POST', headers: { 'Content-Type': mime }, body: bytes });
test('native WebP accepted', async () => {
  const bytes = Buffer.alloc(81472); webp.copy(bytes);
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
