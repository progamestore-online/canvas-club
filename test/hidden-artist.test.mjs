import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(specifier, context);
} });
const { default: worker, Drawing } = await import('../worker.mjs');
const game = 'https://canvas-club.progamestore.online';
const png = readFileSync(new URL('./fixtures/canvas.png', import.meta.url));
const drawingId = (n) => `018789ab-cdef-4123-a567-12345678900${n}`;
const account = { id: 'google:1234567890', name: 'Realfirst Reallast', email: 'real@example.com', picture: 'https://photos.example/real.jpg' };

function world() {
  const records = new Map();
  const env = {
    COMMUNITY_PUBLISHER_TOKEN: 'test-secret',
    AUTH: { async fetch(_url, options) { return Response.json({ ...account, id: options.headers.Cookie.split('=')[1] }); } },
    DRAWINGS: { getByName(name) {
      if (!records.has(name)) {
        const items = new Map();
        const storage = {
          items,
          async get(key) { return Array.isArray(key) ? new Map(key.filter(k => items.has(k)).map(k => [k, items.get(k)])) : items.get(key); },
          async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) items.set(k, v); else items.set(key, value); },
          async transaction(fn) { return fn(this); },
          async setAlarm() {}, async deleteAlarm() {},
        };
        records.set(name, Object.assign(new Drawing({ storage }, env), { items }));
      }
      return records.get(name);
    } },
  };
  return { env, records };
}
async function withFeed(run) {
  const real = globalThis.fetch; const sent = [];
  globalThis.fetch = async (_url, options) => { sent.push(JSON.parse(options.body)); return new Response('{}', { status: 201 }); };
  try { await run(sent); } finally { globalThis.fetch = real; }
}
const share = (env, n, who) => worker.fetch(new Request(`${game}/api/publish?id=${drawingId(n)}&title=Rain`, {
  method: 'POST', headers: { origin: game, 'content-type': 'image/png', cookie: 'pgs_token=' + who }, body: png,
}), env);

test('a shared drawing carries a made-up name and nothing from the sign-in', () => withFeed(async (sent) => {
  const { env, records } = world();
  assert.equal((await share(env, 1, 'google:1')).status, 201);
  assert.equal((await share(env, 2, 'google:1')).status, 201);
  assert.equal(sent.length, 2);
  assert.match(sent[0].author, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(sent[1].author, sent[0].author, 'one artist keeps one name');
  const everything = JSON.stringify(sent) + JSON.stringify([...records.values()].map(r => [...r.items].filter(([k]) => k !== 'image')));
  for (const secret of ['Realfirst', 'Reallast', 'real@example.com', 'photos.example']) assert.ok(!everything.includes(secret), secret);
  assert.ok(!JSON.stringify(sent).includes('google:1'), 'the account id is never sent');
}));

test('a drawing saved before made-up names is sent without its old name', () => withFeed(async (sent) => {
  const { env } = world();
  const drawing = env.DRAWINGS.getByName(drawingId(3));
  drawing.items.set('meta', { id: drawingId(3), owner: 'google:1', title: 'Old', author: account.name, mime: 'image/png' });
  await drawing.alarm();
  assert.equal(sent[0].author, 'PGS artist');
}));

test("an artist's record cannot be opened as a drawing", async () => {
  const { env } = world();
  assert.equal((await worker.fetch(new Request(`${game}/art/artist:google:1.webp`), env)).status, 404);
});
