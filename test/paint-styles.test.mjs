import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { styles } from '../public/paint.js';

const original = ['vangogh', 'knife', 'impressionist', 'watercolor', 'ornament', 'mosaic', 'marbling', 'cutpaper'];
const added = ['sumie', 'linocut', 'charcoal', 'stainedglass', 'chalk', 'splatter'];

test('paint styles include the six new drawing styles alongside the originals', () => {
  const ids = styles.map((style) => style.id);
  assert.deepEqual(ids.slice(0, original.length), original);
  for (const id of added) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length, 'style ids are unique');
  assert.equal(ids.length, 14);
  for (const style of styles) {
    assert.ok(style.name && style.description, style.id);
    assert.match(style.color, /^#[\da-f]{6}$/i, style.id);
  }
});

test('studio offers Quad mirror and Kaleidoscope beside the existing symmetry modes', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const select = html.match(/<select id="symmetry">([\s\S]*?)<\/select>/)?.[1] ?? '';
  const values = [...select.matchAll(/value="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(values, ['1', '2', 'quad', '4', '6', '8', 'kaleidoscope']);
  const studio = await readFile(new URL('../public/studio.js', import.meta.url), 'utf8');
  for (const value of values) assert.ok(studio.includes("'" + value + "'"), 'studio restores ' + value);
});

// Set PLAYWRIGHT_MODULE and CHROME_PATH to run the browser checks locally.
const playwrightPath = process.env.PLAYWRIGHT_MODULE;

async function serveStudio() {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
      const file = join(process.cwd(), 'public', path === '/' ? 'index.html' : path.slice(1));
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(file)];
      const contents = await readFile(file);
      res.writeHead(200, { 'Content-Type': type || 'application/octet-stream' });
      res.end(contents);
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

test('every style renders deterministically and distinctly from a seeded mark', { skip: !playwrightPath }, async () => {
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const server = await serveStudio();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const results = await page.evaluate(async (ids) => {
      const { paintMark } = await import('/paint.js');
      const draw = (style, seed) => {
        const canvas = document.createElement('canvas');
        canvas.width = 160; canvas.height = 160;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#f6efdf';
        ctx.fillRect(0, 0, 160, 160);
        paintMark(ctx, { style, x: 80, y: 80, angle: .4, size: 110, color: '#315bc3', seed });
        return ctx.getImageData(0, 0, 160, 160).data;
      };
      const blank = draw('none-such-style-blank', 1);
      const output = {};
      for (const id of ids) {
        const first = draw(id, 42);
        const again = draw(id, 42);
        let painted = 0;
        for (let i = 0; i < first.length; i += 4) {
          if (first[i] !== 246 || first[i + 1] !== 239 || first[i + 2] !== 223) painted++;
        }
        output[id] = { deterministic: first.every((value, i) => value === again[i]), painted, data: Array.from(first) };
      }
      return output;
    }, [...original, ...added, 'unknown-style']);
    const signature = (id) => results[id].data.join(',');
    for (const id of [...original, ...added]) {
      assert.ok(results[id].deterministic, id + ' deterministic');
      assert.ok(results[id].painted > 300, id + ' paints ' + results[id].painted + ' pixels');
    }
    assert.equal(signature('unknown-style'), signature('vangogh'), 'unknown styles fall back to Van Gogh');
    for (const id of added) {
      for (const other of [...original, ...added]) {
        if (other !== id) assert.notEqual(signature(id), signature(other), id + ' differs from ' + other);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('style panel lists all styles and new symmetry modes draw their copies on phones', { skip: !playwrightPath }, async () => {
  const { chromium } = createRequire(import.meta.url)(playwrightPath);
  const server = await serveStudio();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    for (const [width, height] of [[320, 844], [390, 844], [844, 390]]) {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
      try {
        const page = await context.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port + '/');
        const label = width + 'x' + height;
        await page.locator('[data-panel="brush-panel"]').tap();
        const buttons = page.locator('#brushes button');
        assert.equal(await buttons.count(), 14, label + ': style buttons');
        const layout = await page.evaluate(() => {
          const panel = document.querySelector('.tools').getBoundingClientRect();
          const items = [...document.querySelectorAll('#brushes button')].map((button) => button.getBoundingClientRect());
          const inside = items.every((r) => r.left >= panel.left - 1 && r.right <= panel.right + 1);
          let overlap = false;
          for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
            const a = items[i], b = items[j];
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap = true;
          }
          return { inside, overlap, touchSized: items.every((r) => r.height >= 44) };
        });
        assert.deepEqual(layout, { inside: true, overlap: false, touchSized: true }, label + ': style grid');
        const last = buttons.nth(13);
        await last.scrollIntoViewIfNeeded();
        await last.tap();
        assert.equal(await last.getAttribute('aria-pressed'), 'true', label + ': Action Splatter selectable');
        assert.match(await page.locator('#brush-description').textContent(), /Flung paint/);

        const pixels = () => page.locator('#paper').evaluate((canvas) => canvas.toDataURL());
        const quadrants = () => page.locator('#paper').evaluate((canvas) => {
          const ctx = canvas.getContext('2d');
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          const counts = [0, 0, 0, 0];
          for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
            const i = (y * canvas.width + x) * 4;
            if (Math.abs(data[i] - 246) + Math.abs(data[i + 1] - 239) + Math.abs(data[i + 2] - 223) > 30) {
              counts[(y < canvas.height / 2 ? 0 : 2) + (x < canvas.width / 2 ? 0 : 1)]++;
            }
          }
          return counts;
        });
        const paper = await page.locator('#paper').boundingBox();
        for (const mode of ['quad', 'kaleidoscope']) {
          await page.locator('[data-panel="mark-panel"]').tap();
          await page.locator('#symmetry').selectOption(mode);
          assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('canvas-club-studio-v1')).symmetry), mode, label + ': ' + mode + ' saved');
          const before = await pixels();
          await page.mouse.click(paper.x + paper.width * .7, paper.y + paper.height * .3);
          assert.notEqual(await pixels(), before, label + ': ' + mode + ' draws');
          const counts = await quadrants();
          assert.ok(counts.every((count) => count > 0), label + ': ' + mode + ' reaches every quadrant ' + counts.join(','));
          await page.locator('#undo').tap();
        }
        await page.reload();
        assert.equal(await page.locator('#symmetry').inputValue(), 'kaleidoscope', label + ': symmetry restored');
      } finally { await context.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
