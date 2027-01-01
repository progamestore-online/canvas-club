const MAX_ART = 768 * 1024;

async function candidate(canvas, mime, quality) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, quality));
  if (!blob || blob.size > MAX_ART || !['image/webp', 'image/png'].includes(blob.type)) return null;
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte);
  const webp = String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8, 12)) === 'WEBP';
  return (blob.type === 'image/png' ? png : webp) ? blob : null;
}

export async function encodeForPublish(canvas) {
  for (const quality of [.85, .70, .55]) {
    const blob = await candidate(canvas, 'image/webp', quality);
    if (blob) return blob;
  }
  const png = await candidate(canvas, 'image/png');
  if (png) return png;
  for (const scale of [.75, .56, .42]) {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.floor(canvas.width * scale));
    off.height = Math.max(1, Math.floor(canvas.height * scale));
    off.getContext('2d').drawImage(canvas, 0, 0, off.width, off.height);
    const blob = await candidate(off, 'image/webp', .70) || await candidate(off, 'image/png');
    if (blob) return blob;
  }
  return null;
}
