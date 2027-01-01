import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

// Set PLAYWRIGHT_MODULE and CHROME_PATH to run this browser regression locally.
const playwrightPath = process.env.PLAYWRIGHT_MODULE;
test('touch stroke followed by toolbar taps activates each action once', { skip: !playwrightPath }, async () => {
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const file = join(process.cwd(), 'public', path === '/' ? 'index.html' : path.slice(1));
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(file)];
      const contents = await readFile(file); res.writeHead(200, { 'Content-Type': type || 'application/octet-stream' }); res.end(contents);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    for (const [width, height] of [[320,844],[390,844],[430,932],[844,320],[844,390],[932,430]]) {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, acceptDownloads: true });
      try {
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        const cdp = await context.newCDPSession(page);
        const pixels = () => page.locator('#paper').evaluate(canvas => canvas.toDataURL());
        const initial = await pixels();
        const canvas = await page.locator('#paper').boundingBox();
        const x = canvas.x + canvas.width * .45, y = canvas.y + canvas.height * .45;
        for (let repetition = 0; repetition < 2; repetition++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 20, y: y + 15 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          const drawn = await pixels();
          assert.notEqual(drawn, initial, `${width}x${height}: drawing`);
          await page.waitForTimeout(500);
          await page.locator('#undo').tap();
          assert.ok((await pixels()) === initial, `${width}x${height}: undo repetition ${repetition}`);
          await page.locator('#redo').tap();
          assert.ok((await pixels()) === drawn, `${width}x${height}: redo`);
          await page.locator('#undo').tap();
          assert.ok((await pixels()) === initial, `${width}x${height}: repeated undo`);
        }
        await page.locator('[data-panel="color-panel"]').tap();
        assert.equal(await page.locator('[data-panel="color-panel"]').getAttribute('aria-expanded'), 'true');
        await page.locator('#palette button').nth(1).tap();
        assert.equal(await page.locator('#color').inputValue(), '#428d99');
        await page.locator('[data-panel="color-panel"]').tap();
        assert.equal(await page.locator('[data-panel="color-panel"]').getAttribute('aria-expanded'), 'false');
        await page.locator('#eraser').tap();
        assert.equal(await page.locator('#eraser').getAttribute('aria-pressed'), 'true');
        await page.locator('#eraser').tap();
        assert.equal(await page.locator('#eraser').getAttribute('aria-pressed'), 'false');
        const eraser = await page.locator('#eraser').boundingBox();
        const ex = eraser.x + eraser.width / 2, ey = eraser.y + eraser.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ex, y: ey }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ex + 20, y: ey }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await page.locator('#eraser').getAttribute('aria-pressed'), 'false', 'drag does not activate');
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ex, y: ey }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        assert.equal(await page.locator('#eraser').getAttribute('aria-pressed'), 'false', 'cancel does not activate');
        await page.locator('[data-panel="brush-panel"]').tap();
        await page.locator('#brushes button').nth(1).tap();
        assert.equal(await page.locator('#brushes button').nth(1).getAttribute('aria-pressed'), 'true');
        await page.locator('[data-panel="mark-panel"]').tap();
        await page.locator('#size').fill('80');
        await page.locator('#symmetry').selectOption('2');
        await page.locator('[data-panel="actions-panel"]').tap();
        const download = page.waitForEvent('download');
        await page.locator('#export').tap(); await download;
        await page.locator('a[href="#gallery"]').tap();
        assert.equal(await page.locator('#saved-drawings .gallery-card').count(), 1);
        await page.locator('#saved-drawings .gallery-card').tap();
        assert.equal(await page.locator('#drawing-viewer').evaluate(el => el.open), true);
        await page.locator('#drawing-viewer form button').tap();
        await page.goBack();
        assert.equal(await page.locator('#studio').isVisible(), true);
        await page.locator('#redo').click();
        assert.notEqual(await pixels(), initial, 'mouse redo');
        await page.keyboard.press('Control+z');
        assert.equal(await pixels(), initial, 'keyboard undo');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});


