const feedURL = 'https://mcp.progamestore.online/v1/community/posts';
const drawingId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

// Canvas Club's legacy route is the only source route independently verified here.
export function verifiedURL(post) {
  if (post.game !== 'canvas-club' || !drawingId.test(post.sourceId || '')) return;
  try {
    const url = new URL(post.url);
    if (url.origin !== 'https://canvas-club.progamestore.online' || url.username || url.password ||
        url.pathname !== '/' || url.hash || url.searchParams.size !== 1 ||
        url.searchParams.get('drawing') !== post.sourceId) return;
    return url.href;
  } catch { return; }
}

// Posts from before this time carry the name from an artist's sign-in. Never show it.
const madeUpNamesSince = '2027-01-02T12:00:00.000Z';

function shownAuthor(post) {
  if (post.game === 'canvas-club' && !(post.postedAt >= madeUpNamesSince)) return '';
  return typeof post.author === 'string' ? post.author : '';
}

export function drawingPost(post) {
  if (!post || post.topic !== 'drawing' || !Number.isSafeInteger(post.id) ||
      typeof post.game !== 'string' || typeof post.text !== 'string') return;
  const url = verifiedURL(post);
  let image;
  try {
    const preview = new URL(post.previewUrl);
    if (url && preview.origin === 'https://canvas-club.progamestore.online' && !preview.username && !preview.password &&
        preview.pathname === `/art/${post.sourceId}.webp` && !preview.search && !preview.hash) image = preview.href;
  } catch { /* A preview is optional. */ }
  return { id: post.id, sourceId: post.sourceId, title: post.text,
    author: shownAuthor(post),
    credit: [shownAuthor(post), post.gameName].filter(name => typeof name === 'string' && name).join(' · '), url, image };
}

export async function pageFeed({ before, game = false } = {}) {
  const url = new URL(feedURL);
  url.searchParams.set('topic', 'drawing');
  if (game) url.searchParams.set('game', 'canvas-club');
  if (before !== undefined) url.searchParams.set('before', String(before));
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Feed unavailable');
  const data = await response.json();
  if (!Array.isArray(data.posts) || !(data.next === null ||
      (Number.isSafeInteger(data.next) && data.next > 0 && (before === undefined || data.next < before)))) {
    throw new Error('Invalid feed page');
  }
  return { posts: data.posts, next: data.next ?? undefined };
}

export function mountGallery() {
  const $ = selector => document.querySelector(selector);
  const list = $('#gallery-drawings'), status = $('#gallery-status'), more = $('#gallery-more');
  const refreshButton = $('#gallery-refresh'), viewer = $('#drawing-viewer');
  const title = $('#drawing-title'), credit = $('#drawing-credit'), image = $('#drawing-image');
  const error = $('#drawing-error'), retry = $('#drawing-retry');
  const related = $('#drawing-related'), relatedList = $('#related-drawings');
  const relatedStatus = $('#related-status'), relatedMore = $('#related-more'), relatedRetry = $('#related-retry');
  let cursor, pending = false, showingOlder = false, latest, generation = 0, activeId;
  let relatedCursor, relatedPending = false, relatedSeen = new Set();
  const seen = new Set();

  function card(post, target) {
    const item = document.createElement('li');
    const element = document.createElement(post.url ? 'a' : 'div');
    element.className = 'gallery-card' + (post.url ? '' : ' unsupported-card');
    if (post.url) {
      element.href = post.url;
      element.addEventListener('click', event => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const url = new URL(location.href);
        url.searchParams.set('drawing', post.sourceId);
        history.pushState({ ...history.state, canvasDrawing: true }, '', url);
        syncViewer();
      });
    }
    if (post.image) {
      const preview = document.createElement('img');
      preview.alt = ''; preview.loading = 'lazy'; preview.referrerPolicy = 'no-referrer';
      preview.addEventListener('error', () => { preview.hidden = true; });
      preview.src = post.image; element.append(preview);
    }
    const label = document.createElement('strong'); label.textContent = post.title;
    const attribution = document.createElement('span'); attribution.className = 'gallery-credit';
    attribution.textContent = post.credit;
    element.append(label, attribution);
    if (!post.url) {
      const unsupported = document.createElement('span'); unsupported.textContent = 'Source link unavailable';
      element.append(unsupported);
    }
    item.append(element); target.append(item);
  }

  async function load({ more: older = false, quiet = false } = {}) {
    if (pending || (older && !cursor)) return;
    pending = true; refreshButton.disabled = more.disabled = true;
    if (!quiet) status.textContent = older ? 'Loading more drawings…' : 'Loading drawings…';
    try {
      const data = await pageFeed({ before: older ? cursor : undefined });
      const posts = data.posts.map(drawingPost).filter(Boolean), signature = JSON.stringify(posts);
      if (older || !quiet || signature !== latest) {
        if (!older) { list.replaceChildren(); seen.clear(); latest = signature; }
        for (const post of posts) if (!seen.has(post.id)) { seen.add(post.id); card(post, list); }
      }
      showingOlder = older; cursor = data.next;
      status.textContent = seen.size ? '' : 'No drawings have been published yet.';
    } catch { if (!quiet || !seen.size) status.textContent = 'Could not load drawings. Try Refresh.'; }
    finally { pending = false; refreshButton.disabled = more.disabled = false; more.hidden = !cursor; }
  }

  function message(text, canRetry = false) {
    image.hidden = true; image.removeAttribute('src'); credit.hidden = true;
    error.textContent = text; error.hidden = false; retry.hidden = !canRetry;
  }

  async function loadRelated(token, older = false) {
    if (relatedPending || (older && !relatedCursor)) return;
    relatedPending = true; relatedMore.disabled = true; relatedRetry.hidden = true;
    relatedStatus.textContent = 'Loading related drawings…';
    try {
      const data = await pageFeed({ game: true, before: older ? relatedCursor : undefined });
      if (token !== generation) return;
      for (const raw of data.posts) {
        const post = drawingPost(raw);
        if (!post || raw.game !== 'canvas-club' || post.sourceId === activeId || relatedSeen.has(post.id)) continue;
        relatedSeen.add(post.id); card(post, relatedList);
      }
      relatedCursor = data.next;
      relatedStatus.textContent = relatedSeen.size ? '' : relatedCursor ? 'No other drawings on this page.' : 'No related drawings yet.';
    } catch {
      if (token !== generation) return;
      relatedStatus.textContent = 'Could not load related drawings.'; relatedRetry.hidden = false;
    } finally {
      if (token === generation) { relatedPending = false; relatedMore.disabled = false; relatedMore.hidden = !relatedCursor; }
    }
  }

  async function openPublic(id) {
    const token = ++generation; activeId = id;
    title.textContent = 'Shared drawing'; credit.hidden = true; image.hidden = true; image.removeAttribute('src');
    error.hidden = false; error.textContent = 'Loading drawing…'; retry.hidden = true;
    related.hidden = true; relatedList.replaceChildren(); relatedSeen = new Set(); relatedCursor = undefined;
    relatedPending = false; relatedMore.hidden = true; relatedRetry.hidden = true;
    if (!viewer.open) viewer.showModal();
    if (!drawingId.test(id)) { message('This drawing is unavailable.'); return; }
    try {
      let before;
      do {
        const data = await pageFeed({ game: true, before });
        if (token !== generation) return;
        const match = data.posts.find(post => post.game === 'canvas-club' && post.topic === 'drawing' && post.sourceId === id);
        if (match) {
          const post = drawingPost(match);
          if (!post || !post.url) { message('This drawing is unavailable.'); return; }
          title.textContent = post.title; credit.textContent = post.author ? `By ${post.author}` : '';
          credit.hidden = !post.author; error.hidden = true;
          image.alt = post.title; image.hidden = false; image.src = `/art/${id}.webp`;
          related.hidden = false; void loadRelated(token);
          return;
        }
        before = data.next;
      } while (before !== undefined);
      message('This drawing is unavailable.');
    } catch { if (token === generation) message('Could not load this drawing. Please retry.', true); }
  }

  function syncViewer() {
    const url = new URL(location.href);
    if (url.searchParams.has('drawing')) void openPublic(url.searchParams.get('drawing'));
    else { ++generation; activeId = undefined; if (viewer.open) viewer.close(); }
  }
  image.addEventListener('error', () => {
    if (activeId) { ++generation; related.hidden = true; message('This drawing is unavailable.'); }
    else { image.hidden = true; error.textContent = 'This drawing is unavailable.'; error.hidden = false; }
  });
  retry.addEventListener('click', () => void openPublic(activeId));
  relatedMore.addEventListener('click', () => void loadRelated(generation, true));
  relatedRetry.addEventListener('click', () => void loadRelated(generation, Boolean(relatedCursor)));
  viewer.addEventListener('close', () => {
    ++generation; activeId = undefined;
    const url = new URL(location.href);
    if (!url.searchParams.has('drawing')) return;
    if (history.state?.canvasDrawing) history.back();
    else { url.searchParams.delete('drawing'); history.replaceState(history.state, '', url); }
  });
  window.addEventListener('popstate', syncViewer);
  const refresh = () => load();
  refreshButton.addEventListener('click', refresh);
  more.addEventListener('click', () => void load({ more: true }));
  void refresh();
  setInterval(() => { if (!document.hidden && !showingOlder && !list.contains(document.activeElement)) void load({ quiet: true }); }, 15000);
  syncViewer();
  return refresh;
}
