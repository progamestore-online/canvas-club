const feedURL = 'https://mcp.progamestore.online/v1/community/posts';
const topic = 'drawing';
const slug = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const drawingId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function gameURL(value, game) {
  try {
    const url = new URL(value);
    if (url.origin === `https://${game}.progamestore.online` && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return undefined;
  }
}

function drawingPost(post) {
  if (!post || post.topic !== topic || !Number.isSafeInteger(post.id) ||
      typeof post.game !== 'string' || !slug.test(post.game) || typeof post.text !== 'string') return;
  const url = gameURL(post.url, post.game);
  if (!url) return;
  return {
    id: post.id,
    title: post.text,
    credit: [post.author, post.gameName].filter((name) => typeof name === 'string' && name).join(' · '),
    image: gameURL(post.previewUrl, post.game),
    url,
  };
}

export function mountGallery() {
  const list = document.querySelector('#gallery-drawings');
  const status = document.querySelector('#gallery-status');
  const moreButton = document.querySelector('#gallery-more');
  const refreshButton = document.querySelector('#gallery-refresh');
  const viewer = document.querySelector('#drawing-viewer');
  const viewerTitle = document.querySelector('#drawing-title');
  const viewerImage = document.querySelector('#drawing-image');
  const viewerError = document.querySelector('#drawing-error');
  const seen = new Set();
  let cursor;
  let pending = false;
  let showingOlder = false;
  let latest;

  function openDrawing(title, image) {
    viewerTitle.textContent = title;
    viewerImage.alt = title;
    viewerImage.hidden = false;
    viewerError.hidden = true;
    viewerImage.src = image;
    if (!viewer.open) viewer.showModal();
  }

  viewerImage.addEventListener('error', () => {
    viewerImage.hidden = true;
    viewerError.textContent = 'This drawing is unavailable.';
    viewerError.hidden = false;
  });

  function appendDrawing(post) {
    if (seen.has(post.id)) return;
    seen.add(post.id);
    const item = document.createElement('li');
    const card = document.createElement(post.image ? 'button' : 'a');
    card.className = 'gallery-card';
    if (post.image) {
      card.type = 'button';
      card.addEventListener('click', () => openDrawing(post.title, post.image));
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => { image.hidden = true; });
      image.src = post.image;
      card.append(image);
    } else {
      card.href = post.url;
    }
    const title = document.createElement('strong');
    title.textContent = post.title;
    const credit = document.createElement('span');
    credit.className = 'gallery-credit';
    credit.textContent = post.credit;
    card.append(title, credit);
    item.append(card);
    list.append(item);
  }

  async function load({ more = false, quiet = false } = {}) {
    if (pending || (more && !cursor)) return;
    pending = true;
    if (!quiet) {
      refreshButton.disabled = true;
      moreButton.disabled = true;
      status.textContent = more ? 'Loading more drawings…' : 'Loading drawings…';
    }
    try {
      const url = new URL(feedURL);
      url.searchParams.set('topic', topic);
      if (more) url.searchParams.set('before', cursor);
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Feed unavailable');
      const { posts, next } = await response.json();
      const drawings = posts.map(drawingPost).filter(Boolean);
      const signature = JSON.stringify(drawings);
      if (more || !quiet || signature !== latest) {
        if (!more) {
          list.replaceChildren();
          seen.clear();
          latest = signature;
        }
        for (const drawing of drawings) appendDrawing(drawing);
      }
      showingOlder = more;
      cursor = Number.isSafeInteger(next) && next > 0 && (!more || next < cursor) ? next : undefined;
      status.textContent = seen.size ? '' : 'No drawings have been published yet.';
    } catch {
      if (!quiet || !seen.size) status.textContent = 'Could not load drawings. Try Refresh.';
    } finally {
      pending = false;
      refreshButton.disabled = false;
      moreButton.disabled = false;
      moreButton.hidden = !cursor;
    }
  }

  const refresh = () => load();
  refreshButton.addEventListener('click', refresh);
  moreButton.addEventListener('click', () => void load({ more: true }));
  void refresh();
  setInterval(() => {
    if (!document.hidden && !showingOlder && !list.contains(document.activeElement)) void load({ quiet: true });
  }, 15000);

  const sharedId = new URL(location.href).searchParams.get('drawing');
  if (sharedId && drawingId.test(sharedId)) {
    openDrawing('Shared Canvas Club drawing', `/art/${sharedId}.webp`);
  }
  return refresh;
}
