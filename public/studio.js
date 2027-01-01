const $ = (selector) => document.querySelector(selector);
const paper = $('#paper');
const context = paper.getContext('2d', { willReadFrequently: true });
const width = paper.width;
const height = paper.height;
const color = $('#color');
const size = $('#size');
const paints = { gouache: 'Gouache', wash: 'Watercolor', ink: 'Ink', chalk: 'Chalk', eraser: 'Eraser' };
const palette = [
  ['Cobalt', '#233d7b'], ['Azure', '#4f83bb'], ['Moss', '#54805a'], ['Mint', '#8ec3a5'],
  ['Ochre', '#d7a452'], ['Peach', '#eea383'], ['Rose', '#ba5270'], ['Charcoal', '#332e32'],
];
const prompts = ['Paint a place from memory', 'Draw light through a window', 'Paint something smaller than your thumb', 'Give today a color'];
const draftKey = 'canvas-club-draft-v1';
let brush = 'gouache';
let stroke;
let hasDrawing = false;
let restored = false;
let pendingPost;
const undo = [];
const redo = [];
const maximumHistory = 18;

$('#prompt').textContent = prompts[Math.floor(Date.now() / 86400000) % prompts.length];

function button(parent, label, action) {
  const item = document.createElement('button');
  item.type = 'button';
  item.textContent = label;
  item.addEventListener('click', action);
  parent.append(item);
  return item;
}

for (const [key, label] of Object.entries(paints)) {
  const item = button($('#brushes'), label, () => {
    brush = key;
    for (const control of $('#brushes').children) control.setAttribute('aria-pressed', String(control === item));
  });
  item.setAttribute('aria-pressed', String(key === brush));
}
for (const [name, value] of palette) {
  const item = button($('#palette'), '', () => {
    color.value = value;
    updatePalette();
  });
  item.setAttribute('aria-label', name);
  item.dataset.color = value;
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.setProperty('--swatch', value);
  item.append(swatch);
}

function updatePalette() {
  for (const item of $('#palette').children) item.setAttribute('aria-pressed', String(item.dataset.color === color.value));
}
updatePalette();
color.addEventListener('input', updatePalette);
size.addEventListener('input', () => { $('#size-value').value = size.value; });

function blank() {
  context.fillStyle = '#f9f5eb';
  context.fillRect(0, 0, width, height);
}
blank();

function snapshot() {
  return { bitmap: context.getImageData(0, 0, width, height), hasDrawing };
}
function restore(frame) {
  context.putImageData(frame.bitmap, 0, 0);
  hasDrawing = frame.hasDrawing;
}
function remember() {
  undo.push(snapshot());
  if (undo.length > maximumHistory) undo.shift();
  redo.length = 0;
}
function update(save = true) {
  $('#undo').disabled = !undo.length;
  $('#redo').disabled = !redo.length;
  $('#publish').disabled = !hasDrawing;
  if (!save || !restored) return;
  try {
    if (hasDrawing) localStorage.setItem(draftKey, paper.toDataURL('image/webp', .8));
    else localStorage.removeItem(draftKey);
  } catch {
    $('#status').textContent = 'This browser could not save the draft.';
  }
}

try {
  const previous = localStorage.getItem(draftKey);
  if (previous) {
    const image = new Image();
    image.onload = () => {
      if (!hasDrawing) { context.drawImage(image, 0, 0, width, height); hasDrawing = true; }
      restored = true;
      update(false);
    };
    image.onerror = () => { restored = true; };
    image.src = previous;
  } else restored = true;
} catch { restored = true; }
update(false);

function point(event) {
  const bounds = paper.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) * width / bounds.width,
    y: (event.clientY - bounds.top) * height / bounds.height,
    pressure: event.pointerType === 'pen' ? Math.max(.16, event.pressure) : 1,
  };
}
function dab(x, y, radius, type, pigment) {
  if (type === 'wash') {
    const wash = context.createRadialGradient(x, y, 0, x, y, radius);
    wash.addColorStop(0, pigment + '30');
    wash.addColorStop(.75, pigment + '20');
    wash.addColorStop(1, pigment + '00');
    context.fillStyle = wash;
  } else {
    context.fillStyle = type === 'eraser' ? '#f9f5eb' : type === 'chalk' ? pigment + '50' : pigment;
  }
  if (type === 'chalk') {
    for (let grain = 0; grain < 10; grain++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.sqrt(Math.random()) * radius;
      const grit = radius * (.04 + Math.random() * .1);
      context.fillRect(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, grit, grit);
    }
  } else {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
}
function paint(from, to) {
  const radius = stroke.size * to.pressure / 2;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.min(220, Math.max(1, Math.ceil(distance / Math.max(.75, radius * .22))));
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    dab(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, radius, stroke.brush, stroke.color);
  }
}
paper.addEventListener('pointerdown', (event) => {
  if (stroke || event.button !== 0) return;
  remember();
  const position = point(event);
  stroke = { pointer: event.pointerId, position, brush, size: Number(size.value), color: color.value };
  paper.setPointerCapture(event.pointerId);
  paint(position, position);
  if (brush !== 'eraser') hasDrawing = true;
});
paper.addEventListener('pointermove', (event) => {
  if (stroke?.pointer !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.();
  for (const sample of samples?.length ? samples : [event]) {
    const position = point(sample);
    paint(stroke.position, position);
    stroke.position = position;
  }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  paper.addEventListener(type, (event) => {
    if (stroke?.pointer !== event.pointerId) return;
    stroke = undefined;
    pendingPost = undefined;
    update();
  });
}
$('#undo').onclick = () => { if (undo.length) { redo.push(snapshot()); restore(undo.pop()); pendingPost = undefined; update(); } };
$('#redo').onclick = () => { if (redo.length) { undo.push(snapshot()); restore(redo.pop()); pendingPost = undefined; update(); } };
$('#new').onclick = () => { if (hasDrawing) { remember(); blank(); hasDrawing = false; pendingPost = undefined; update(); } };
$('#export').onclick = () => {
  const link = document.createElement('a');
  link.download = 'canvas-club.png';
  link.href = paper.toDataURL('image/png');
  link.click();
};

const dialog = $('#post-dialog');
$('#publish').onclick = () => { $('#post-error').textContent = ''; dialog.showModal(); };
$('#cancel').onclick = () => dialog.close();
$('#post-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = new FormData(event.target).get('title').trim();
  if (!title) return;
  const submit = $('#submit-post');
  if (submit.disabled) return;
  submit.disabled = true;
  $('#post-error').textContent = '';
  try {
    const image = await new Promise((resolve) => paper.toBlob(resolve, 'image/webp', .84));
    if (!image) throw new Error('Could not export your drawing.');
    pendingPost ??= crypto.randomUUID();
    const query = new URLSearchParams({ id: pendingPost, title });
    const response = await fetch('/api/publish?' + query, { method: 'POST', headers: { 'Content-Type': image.type }, body: image });
    const result = await response.json();
    if (response.status === 401 && result.signIn) {
      window.location.assign(result.signIn);
      return;
    }
    if (!response.ok) throw new Error(result.error ?? 'Could not publish this drawing.');
    dialog.close();
    $('#status').textContent = result.shared ? 'Published to the PGS community.' : result.queued ? 'Drawing saved. Community publishing will retry automatically.' : 'Published to the local preview.';
    const link = document.createElement('a');
    link.href = result.url;
    link.textContent = ' Open drawing';
    $('#status').append(link);
    void loadCommunity();
  } catch (error) {
    $('#post-error').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

async function loadCommunity() {
  const list = $('#community');
  try {
    const response = await fetch('https://mcp.progamestore.online/v1/community/posts?topic=drawing');
    if (!response.ok) throw new Error('Feed unavailable');
    const { posts } = await response.json();
    list.replaceChildren();
    for (const post of posts.slice(0, 3)) {
      const link = document.createElement('a');
      const url = new URL(post.url);
      if (url.origin !== `https://${post.game}.progamestore.online`) continue;
      link.href = url.href;
      link.textContent = post.text + ' · ' + post.gameName;
      list.append(link);
    }
    if (!list.childElementCount) list.textContent = 'No drawings yet.';
  } catch {
    list.textContent = 'The community feed is unavailable.';
  }
}
void loadCommunity();
setInterval(() => { if (!document.hidden) void loadCommunity(); }, 15000);

const sharedId = new URL(location.href).searchParams.get('drawing');
if (sharedId && /^[a-f0-9-]{36}$/.test(sharedId)) {
  const viewer = document.createElement('dialog');
  const frame = document.createElement('img');
  frame.alt = 'Shared Canvas Club drawing';
  frame.src = '/art/' + sharedId + '.webp';
  viewer.append(frame);
  button(viewer, 'Open studio', () => viewer.close());
  document.body.append(viewer);
  frame.onerror = () => { viewer.close(); $('#status').textContent = 'This drawing is unavailable.'; };
  viewer.showModal();
}
