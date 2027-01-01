const MAX_ART = 768 * 1024;
export const artId = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;

export function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function readDrawing(request) {
  const mime = request.headers.get('Content-Type');
  if (mime !== 'image/webp' && mime !== 'image/png') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ART) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let cursor = 0;
  for (const chunk of chunks) { bytes.set(chunk, cursor); cursor += chunk.byteLength; }
  const header = new TextDecoder().decode(bytes.slice(0, 12));
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (mime === 'image/webp' ? !header.startsWith('RIFF') || !header.endsWith('WEBP') : !png) return null;
  return { buffer: bytes.buffer, mime };
}

export async function publishCommunity(fetcher, secret, drawing) {
  const path = '/?drawing=' + drawing.id;
  const previewPath = '/art/' + drawing.id + '.webp';
  const response = await fetcher('https://mcp.progamestore.online/v1/community/posts?game=canvas-club', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceId: drawing.id, topic: 'drawing', text: drawing.title, author: drawing.author,
      path, previewPath,
    }),
    redirect: 'error',
  });
  return response.ok;
}
