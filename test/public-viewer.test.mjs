import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const playwrightPath = process.env.PLAYWRIGHT_MODULE;
const id = '018789ab-cdef-4123-a567-123456789abc';
const other = '018789ab-cdef-4123-a567-123456789abd';
const third = '018789ab-cdef-4123-a567-123456789abe';
const post = (sourceId, number) => ({ id: number, game: 'canvas-club', gameName: 'Canvas Club',
  topic: 'drawing', sourceId, text: `Drawing ${number}`, author: `Artist ${number}`,
  url: `https://canvas-club.progamestore.online/?drawing=${sourceId}`,
  previewUrl: `https://canvas-club.progamestore.online/art/${sourceId}.webp`, owner: 'must-not-appear' });

test('public drawing viewer uses public pages and browser history', { skip: !playwrightPath }, async () => {
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      const file = join(process.cwd(), 'public', path === '/' ? 'index.html' : path.slice(1));
      const contents = await readFile(file);
      res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(file)] || 'application/octet-stream' });
      res.end(contents);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    let mode = 'match', imageFails = false;
    await page.route('https://mcp.progamestore.online/**', async route => {
      const url = new URL(route.request().url());
      const before = url.searchParams.get('before');
      if (mode === 'error' && before) return route.fulfill({ status: 503 });
      if (mode === 'related-error' && url.searchParams.has('game') && !before && await page.locator('#drawing-related').isVisible()) return route.fulfill({ status: 503 });
      if (mode === 'related-empty' && url.searchParams.has('game') && !before && await page.locator('#drawing-related').isVisible()) return route.fulfill({ json: { posts: [], next: null }, headers: { 'Access-Control-Allow-Origin': '*' } });
      let posts, next;
      if (!url.searchParams.has('game')) {
        posts = [post(id, 10), { ...post(other, 11), game: 'foreign', url: 'https://foreign.progamestore.online/post/1' }]; next = null;
      } else if (mode === 'empty') { posts = []; next = null; }
      else if (!before) { posts = [post(other, 20)]; next = 20; }
      else { posts = mode === 'absent' ? [] : [post(id, 10), post(third, 9)]; next = null; }
      await route.fulfill({ json: { posts, next }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.route('**/art/*.webp', route => imageFails ? route.fulfill({ status: 404 }) : route.fulfill({
      status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') }));
    const base = `http://127.0.0.1:${server.address().port}/`;
    await page.goto(`${base}?drawing=${id}`);
    await page.locator('#drawing-title').getByText('Drawing 10', { exact: true }).waitFor();
    assert.equal(await page.locator('#drawing-credit').textContent(), 'By Artist 10');
    assert.equal(await page.locator('#drawing-image').getAttribute('src'), `/art/${id}.webp`);
    await page.locator('#related-more').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#related-drawings .gallery-card').count(), 1);
    await page.locator('#related-more').click();
    await page.waitForFunction(() => document.querySelector('#related-more').hidden);
    assert.equal(await page.locator('#related-drawings .gallery-card').count(), 2);
    assert.doesNotMatch(await page.locator('#drawing-viewer').innerText(), /must-not-appear/);
    await page.reload();
    await page.locator('#drawing-credit').waitFor({ state: 'visible' });
    await page.locator('#drawing-viewer form button').click();
    await page.waitForFunction(() => !new URL(location.href).searchParams.has('drawing'));
    assert.equal(new URL(page.url()).searchParams.has('drawing'), false);
    await page.locator('a[href="#gallery"]').click();
    await page.locator('#gallery-drawings a').first().waitFor();
    assert.equal(await page.locator('#gallery-drawings a').count(), 1);
    assert.match(await page.locator('#gallery-drawings .unsupported-card').innerText(), /Source link unavailable/);
    await page.locator('#gallery-drawings a').first().click();
    await page.locator('#drawing-credit').waitFor({ state: 'visible' });
    await page.goBack();
    await page.locator('#drawing-viewer').waitFor({ state: 'hidden' });
    await page.goForward();
    await page.locator('#drawing-credit').waitFor({ state: 'visible' });
    await page.locator('#drawing-viewer form button').click();
    await page.waitForFunction(() => !new URL(location.href).searchParams.has('drawing'));
    mode = 'absent'; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('This drawing is unavailable.', { exact: true }).waitFor();
    mode = 'error'; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('Could not load this drawing. Please retry.').waitFor();
    mode = 'match'; await page.locator('#drawing-retry').click();
    await page.locator('#drawing-credit').waitFor({ state: 'visible' });
    mode = 'related-empty'; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('No related drawings yet.').waitFor();
    mode = 'related-error'; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('Could not load related drawings.').waitFor();
    mode = 'match'; await page.locator('#related-retry').click();
    await page.locator('#related-drawings .gallery-card').first().waitFor();
    await page.goto(`${base}?drawing=invalid`);
    await page.getByText('This drawing is unavailable.', { exact: true }).waitFor();
    imageFails = true; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('This drawing is unavailable.', { exact: true }).waitFor();
    imageFails = false; mode = 'empty'; await page.goto(`${base}?drawing=${id}`);
    await page.getByText('This drawing is unavailable.', { exact: true }).waitFor();
    mode = 'match';
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base}?drawing=${id}`);
      await page.locator('#drawing-credit').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#drawing-title').textContent(), 'Drawing 10');
    }
    await context.close();
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});
