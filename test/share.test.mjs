import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishCommunity, readDrawing } from '../share.mjs';

test('publishes a drawing to Community with stable source and media links', async () => {
  let call;
  const id = '018789ab-cdef-4123-a567-123456789abc';
  const fetcher = async (url, options) => { call = { url, options }; return new Response(null, { status: 201 }); };
  assert.equal(await publishCommunity(fetcher, 'test-secret', { id, title:'City rain', artist:'Sunny Otter' }), true);
  assert.match(call.url, /community\/posts\?game=canvas-club$/);
  assert.deepEqual(JSON.parse(call.options.body), {
    sourceId:id, topic:'drawing', text:'City rain', author:'Sunny Otter', path:'/?drawing='+id, previewPath:'/art/'+id+'.webp',
  });
});

test('rejects unrecognized and oversized media before it can be published', async () => {
  const request = (body, type) => new Request('https://canvas-club.progamestore.online/api/publish', {
    method:'POST', headers:{ 'Content-Type':type }, body,
  });
  assert.equal(await readDrawing(request('not an image','image/webp')),null);
  assert.equal(await readDrawing(request('RIFF    WEBP','image/svg+xml')),null);
  assert.equal(await readDrawing(request(new Uint8Array(780 * 1024),'image/webp')),null);
});
