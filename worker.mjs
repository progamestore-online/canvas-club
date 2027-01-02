import { DurableObject } from 'cloudflare:workers';
import { artistRecord, makeArtistName } from './artist-name.mjs';
import { artId, json, publishCommunity, readDrawing } from './share.mjs';

const gameOrigin = 'https://canvas-club.progamestore.online';
const authOrigin = 'https://auth.progamestore.online';
const contentPolicy = "default-src 'self'; connect-src 'self' https://mcp.progamestore.online; img-src 'self' https://*.progamestore.online blob: data:; style-src 'self'; frame-ancestors 'none'; base-uri 'none'";

// The PGS realtime scaffold reserved this class in its first migration.
export class RoomDO extends DurableObject {}

export class Drawing extends DurableObject {
  // Keeps one made-up name per artist. Called on the artist's own record, not on a drawing.
  async artistName() {
    return this.ctx.storage.transaction(async (transaction) => {
      const previous = await transaction.get('artistName');
      if (previous) return previous;
      const name = makeArtistName();
      await transaction.put('artistName', name);
      return name;
    });
  }

  async save(id, owner, title, artist, image) {
    return this.ctx.storage.transaction(async (transaction) => {
      const previous = await transaction.get('meta');
      if (previous) return previous.owner === owner ? previous : null;
      const meta = { id, owner, title, artist, mime: image.mime };
      await transaction.put({ meta, image: image.buffer });
      return meta;
    });
  }

  async broadcast() {
    const token = this.env.COMMUNITY_PUBLISHER_TOKEN;
    if (!token) return false;
    const values = await this.ctx.storage.get(['meta', 'shared', 'attempts']);
    if (values.get('shared')) return true;
    const drawing = values.get('meta');
    if (!drawing) return false;
    const attempts = (values.get('attempts') ?? 0) + 1;
    await this.ctx.storage.put('attempts', attempts);
    await this.ctx.storage.setAlarm(Date.now() + Math.min(900000, 2000 * 2 ** Math.min(9, attempts)));
    try {
      const fetcher = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
      if (!(await publishCommunity(fetcher, token, drawing))) return false;
      await this.ctx.storage.put('shared', true);
      await this.ctx.storage.deleteAlarm();
      return true;
    } catch {
      return false;
    }
  }

  async alarm() {
    await this.broadcast();
  }

  async fetch() {
    const data = await this.ctx.storage.get(['image', 'meta']);
    if (!data.has('image')) return new Response('Drawing unavailable', { status: 404 });
    return new Response(data.get('image'), {
      headers: {
        'Content-Type': data.get('meta')?.mime ?? 'image/webp',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
}

async function identify(request, env, local) {
  if (local) return { id: 'local-author' };
  const token = /(?:^|;\s*)pgs_token=([^;]+)/.exec(request.headers.get('Cookie') ?? '')?.[1];
  if (!token) return null;
  const response = await env.AUTH.fetch(authOrigin + '/me', {
    headers: { Cookie: 'pgs_token=' + token },
    redirect: 'error',
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Sign-in service unavailable');
  // Only the account id is read. The sign-in name and picture stay out of the game.
  const profile = await response.json();
  return typeof profile.id === 'string' && profile.id?.length
    ? { id: profile.id }
    : null;
}

async function publish(request, env, url, local) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Open Canvas Club directly to publish.' }, 403);
  const id = url.searchParams.get('id') ?? '';
  const title = url.searchParams.get('title')?.trim() ?? '';
  if (!artId.test(id) || !title || title.length > 100) return json({ error: 'Choose a title up to 100 characters.' }, 400);
  try {
    const user = await identify(request, env, local);
    if (!user) {
      const signIn = authOrigin + '/login?' + new URLSearchParams({ redirect: gameOrigin + '/' });
      return json({ error: 'Sign in to publish.', signIn }, 401);
    }
    if (!local && !env.COMMUNITY_PUBLISHER_TOKEN) return json({ error: 'Community publishing is unavailable.' }, 503);
    const image = await readDrawing(request);
    if (!image) return json({ error: 'Choose a valid drawing up to 768 KB.' }, 415);
    const record = env.DRAWINGS.getByName(id);
    const artist = await env.DRAWINGS.getByName(artistRecord(user.id)).artistName();
    const drawing = await record.save(id, user.id, title, artist, image);
    if (!drawing) return json({ error: 'Drawing id is already in use.' }, 409);
    const shared = !local && await record.broadcast();
    const queued = !local && !shared;
    return json({ url: '/?drawing=' + id, shared, queued }, queued ? 202 : 201);
  } catch {
    return json({ error: 'Publishing is temporarily unavailable. Try again.' }, 503);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const local = String(env.DEVELOPMENT) === '1' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.pathname === '/api/publish') return publish(request, env, url, local);
    if (url.pathname.startsWith('/art/')) {
      const id = url.pathname.slice('/art/'.length).replace(/\.webp$/, '');
      if (!artId.test(id) || request.method !== 'GET') return json({ error: 'Drawing unavailable' }, 404);
      return env.DRAWINGS.getByName(id).fetch(request);
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', contentPolicy);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { status: response.status, headers });
  },
};
