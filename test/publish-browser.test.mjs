import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readDrawing } from '../share.mjs';

const playwrightPath = process.env.PLAYWRIGHT_MODULE;
test('browser publication encodes native, PNG fallback and oversized images without changing the canvas', { skip: !playwrightPath }, async () => {
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const source = await readFile(new URL('../public/encode.js', import.meta.url));
  const server = createServer((req, res) => {
    if (req.url === '/encode.js') { res.writeHead(200, { 'content-type':'text/javascript' }); res.end(source); }
    else { res.writeHead(200, { 'content-type':'text/html' }); res.end('<!doctype html><canvas id="paper" width="820" height="615"></canvas>'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROME_PATH || undefined });
  try {
    for (const [width, height] of [[320,844],[390,844],[430,932],[844,320],[844,390],[932,430]]) {
      const context = await browser.newContext({ viewport:{ width, height }, isMobile:true, hasTouch:true });
      try {
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        for (const mode of ['native', 'fallback', 'oversize']) {
          const result = await page.evaluate(async mode => {
            const { encodeForPublish } = await import('/encode.js');
            const canvas = document.querySelector('#paper'), ctx = canvas.getContext('2d');
            const pixels = ctx.createImageData(canvas.width, canvas.height);
            let seed = 123456;
            for (let i = 0; i < pixels.data.length; i += 4) {
              seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
              pixels.data[i] = seed >>> 24; pixels.data[i+1] = seed >>> 16;
              pixels.data[i+2] = seed >>> 8; pixels.data[i+3] = 255;
            }
            ctx.putImageData(pixels, 0, 0);
            const before = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            const native = HTMLCanvasElement.prototype.toBlob;
            let calls = 0;
            HTMLCanvasElement.prototype.toBlob = function(cb, type, quality) {
              calls++;
              if (mode === 'fallback') return native.call(this, cb, 'image/png');
              if (mode === 'oversize' && this === canvas) return cb(new Blob([new Uint8Array(897430)], { type:'image/webp' }));
              return native.call(this, cb, type, quality);
            };
            try {
              const blob = await encodeForPublish(canvas);
              const after = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
              const unchanged = before.every((value, i) => value === after[i]);
              return { type:blob?.type, size:blob?.size, data:blob ? Array.from(new Uint8Array(await blob.arrayBuffer())) : null, unchanged, calls };
            } finally { HTMLCanvasElement.prototype.toBlob = native; }
          }, mode);
          assert.ok(result.unchanged, `${width}x${height} ${mode}: original canvas`);
          assert.ok(result.size <= 768 * 1024, `${width}x${height} ${mode}: bounded`);
          if (mode === 'fallback') assert.equal(result.type, 'image/png');
          if (mode === 'oversize') assert.ok(result.calls > 1);
          const bytes = Buffer.from(result.data);
          const accepted = await readDrawing(new Request('http://localhost/api/publish', { method:'POST', headers:{'content-type':result.type}, body:bytes }));
          assert.ok(accepted, `${width}x${height} ${mode}: server acceptance`);
          assert.deepEqual(Buffer.from(accepted.buffer), bytes);
        }
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});
