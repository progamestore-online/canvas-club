import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(specifier, context);
} });
const { default: worker, Drawing } = await import('../worker.mjs');
const id = '018789ab-cdef-4123-a567-123456789abc';
const base = 'http://localhost';
const png = readFileSync(new URL('./fixtures/canvas.png', import.meta.url));
const webp = readFileSync(new URL('./fixtures/canvas.webp', import.meta.url));
function setup(initial = {}) {
  const entries = new Map(Object.entries(initial));
  const storage = {
    async get(key) { return Array.isArray(key) ? new Map(key.filter(k => entries.has(k)).map(k => [k, entries.get(k)])) : entries.get(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) entries.set(k, v); else entries.set(key, value); },
    async transaction(fn) { return fn(this); },
  };
  const drawing = new Drawing({ storage }, {});
  const artist = { async artistName() { return 'Sunny Otter'; } };
  const env = { DEVELOPMENT: '1', DRAWINGS: { getByName(name) { if (name.startsWith('artist:')) return artist; assert.equal(name, id); return drawing; } } };
  return { env, entries };
}
test('legacy WebP and new PNG are served with their actual types at the canonical URL', async () => {
  for (const [image, meta, type] of [[webp, { id, owner:'artist' }, 'image/webp'], [png, { id, owner:'artist', mime:'image/png' }, 'image/png']]) {
    const { env } = setup({ image, meta });
    const response = await worker.fetch(new Request(`${base}/art/${id}.webp`), env);
    assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), type);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), image);
  }
});
test('local publishing stores PNG once and retries preserve the original image', async () => {
  const { env, entries } = setup();
  const publish = body => worker.fetch(new Request(`${base}/api/publish?id=${id}&title=Test`, {
    method: 'POST', headers: { origin: base, 'content-type': body === png ? 'image/png' : 'image/webp' }, body,
  }), env);
  assert.equal((await publish(png)).status, 201);
  assert.equal((await publish(webp)).status, 201);
  assert.equal(entries.get('meta').mime, 'image/png');
  const result = await worker.fetch(new Request(`${base}/art/${id}.webp`), env);
  assert.equal(result.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), png);
});

const playwrightPath = process.env.PLAYWRIGHT_MODULE;
test('browser retries a lost acknowledgement and reloads the PNG draft and saved gallery', { skip: !playwrightPath }, async () => {
  const { createRequire } = await import('node:module');
  const { createServer } = await import('node:http');
  const { readFile } = await import('node:fs/promises');
  const { extname, join } = await import('node:path');
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const records = new Map();
  const env = { DEVELOPMENT: '1', DRAWINGS: { getByName(name) {
    if (!records.has(name)) {
      const items = new Map();
      const storage = {
        async get(key) { return Array.isArray(key) ? new Map(key.filter(k => items.has(k)).map(k => [k, items.get(k)])) : items.get(key); },
        async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) items.set(k, v); else items.set(key, value); },
        async transaction(fn) { return fn(this); },
      };
      records.set(name, new Drawing({ storage }, {}));
    }
    return records.get(name);
  } } };
  let attempts = 0; const ids = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/api/publish') {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const url = new URL(req.url, 'http://localhost'); ids.push(url.searchParams.get('id')); attempts++;
        const response = await worker.fetch(new Request(url, { method:'POST', headers:{origin:'http://localhost', 'content-type':req.headers['content-type']}, body:Buffer.concat(chunks) }), env);
        const body = await response.text();
        if (attempts === 1) { res.writeHead(503, {'content-type':'application/json'}); res.end('{"error":"Lost acknowledgement"}'); }
        else { res.writeHead(response.status, {'content-type':'application/json'}); res.end(body); }
      } else {
        const file = join(process.cwd(), 'public', path === '/' ? 'index.html' : path.slice(1));
        const body = await readFile(file); res.writeHead(200, { 'content-type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[extname(file)] || 'application/octet-stream' }); res.end(body);
      }
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless:true, executablePath:process.env.CHROME_PATH || undefined });
  try {
    const context = await browser.newContext({ viewport:{width:390,height:844}, acceptDownloads:true });
    await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function(type, ...args) { return original.call(this, type === 'image/webp' ? 'image/png' : type, ...args); };
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('[data-panel="actions-panel"]').click();
    await page.locator('#compose').click();
    const original = await page.locator('#paper').evaluate(canvas => canvas.toDataURL('image/png'));
    assert.match(await page.evaluate(() => localStorage.getItem('canvas-club-draft-v1')), /^data:image\/png/);
    await page.locator('#publish').click();
    await page.locator('[name="title"]').fill('Synthetic test');
    await page.locator('#submit-post').click();
    await page.getByText('Lost acknowledgement').waitFor();
    await page.locator('#submit-post').click();
    await page.locator('#post-dialog').waitFor({state:'hidden'});
    assert.equal(attempts, 2); assert.equal(ids[0], ids[1]); assert.equal(records.size, 1);
    assert.ok(await page.locator('#paper').evaluate((canvas, source) => canvas.toDataURL('image/png').length > 0 && source.length > 0, original));
    const download = page.waitForEvent('download'); await page.locator('#export').evaluate(button => button.click()); await download;
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#paper').getContext('2d').getImageData(410, 307, 1, 1).data.some((v, i) => i < 3 && v < 245));
    const difference = await page.locator('#paper').evaluate(async (canvas, source) => {
      const image = new Image(); image.src = source; await image.decode();
      const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height;
      const ctx = copy.getContext('2d'); ctx.drawImage(image, 0, 0);
      const a = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const b = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let total = 0; for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i]);
      return total / a.length;
    }, original);
    assert.ok(difference < 1, `draft pixel difference ${difference}`);
    await page.locator('a[href="#gallery"]').click();
    assert.equal(await page.locator('#saved-drawings .gallery-card').count(), 1);
    assert.match(await page.locator('#saved-drawings img').getAttribute('src'), /^data:image\/png/);
    await context.close();
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

test('community retry and owner checks do not duplicate a successful post', async () => {
  const values = new Map(); let posts = 0;
  const storage = {
    async get(key) { return Array.isArray(key) ? new Map(key.filter(k => values.has(k)).map(k => [k, values.get(k)])) : values.get(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) values.set(k, v); else values.set(key, value); },
    async transaction(fn) { return fn(this); }, async setAlarm() {}, async deleteAlarm() {},
  };
  const record = new Drawing({storage}, {COMMUNITY_PUBLISHER_TOKEN:'synthetic-token'});
  const image = {mime:'image/png', buffer:png};
  assert.ok(await record.save(id, 'owner', 'Title', 'Artist', image));
  assert.equal(await record.save(id, 'other', 'Title', 'Artist', image), null);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { posts++; return new Response(null, {status:201}); };
  try { assert.equal(await record.broadcast(), true); assert.equal(await record.broadcast(), true); assert.equal(posts, 1); }
  finally { globalThis.fetch = originalFetch; }
});
