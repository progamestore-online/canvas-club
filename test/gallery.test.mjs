import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingPost, pageFeed, verifiedURL } from '../public/gallery.js';

test('only the known Canvas Club artwork route is linked', () => {
  const sourceId = '018789ab-cdef-4123-a567-123456789abc';
  const post = { game: 'canvas-club', sourceId, url: `https://canvas-club.progamestore.online/?drawing=${sourceId}` };
  assert.equal(verifiedURL(post), post.url);
  assert.equal(verifiedURL({ ...post, game: 'other' }), undefined);
  assert.equal(verifiedURL({ ...post, url: 'https://canvas-club.progamestore.online/' }), undefined);
  assert.equal(verifiedURL({ ...post, url: `${post.url}&next=https://example.com` }), undefined);
  assert.equal(verifiedURL({ ...post, url: `https://evil.example/?drawing=${sourceId}` }), undefined);
});

test('feed pages distinguish invalid pagination from an exhausted feed', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ posts: [], next: null });
    assert.deepEqual(await pageFeed({ game: true }), { posts: [], next: undefined });
    globalThis.fetch = async () => Response.json({ posts: [] });
    await assert.rejects(pageFeed({ game: true }), /Invalid feed page/);
    globalThis.fetch = async () => Response.json({ posts: [], next: 10 });
    await assert.rejects(pageFeed({ game: true, before: 10 }), /Invalid feed page/);
  } finally { globalThis.fetch = original; }
});

test('sign-in names on older Canvas Club posts are never shown', () => {
  const post = { id: 1, game: 'canvas-club', gameName: 'Canvas Club', topic: 'drawing', text: 'Cat', author: 'A Name' };
  for (const postedAt of ['2027-01-01T08:42:20.424Z', undefined]) {
    const shown = drawingPost({ ...post, postedAt });
    assert.equal(shown.author, '');
    assert.equal(shown.credit, 'Canvas Club');
  }
  const recent = drawingPost({ ...post, postedAt: '2027-01-03T08:42:20.424Z' });
  assert.equal(recent.author, 'A Name');
  assert.equal(recent.credit, 'A Name · Canvas Club');
  const other = drawingPost({ ...post, game: 'influenca', gameName: 'Influenca', postedAt: '2027-01-01T08:42:20.424Z' });
  assert.equal(other.author, 'A Name');
});
