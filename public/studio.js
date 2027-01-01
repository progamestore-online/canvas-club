import { mountGallery } from './gallery.js';
import { paintMark, styles } from './paint.js';
import { encodeForPublish } from './encode.js';

const $ = (selector) => document.querySelector(selector);
// Some mobile browsers omit a click after a canvas gesture even though the
// following control receives a complete touch pointer sequence. Activate a
// stationary touch on release, and discard only its matching native click.
let controlTouch;
let handledTouch;
document.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || !event.isPrimary) return;
  handledTouch = undefined;
  const control = event.target.closest('button, a[href]');
  if (!control || control.disabled) return;
  controlTouch = { id: event.pointerId, control, x: event.clientX, y: event.clientY, moved: false };
}, true);
document.addEventListener('pointermove', (event) => {
  if (controlTouch?.id === event.pointerId && Math.hypot(event.clientX - controlTouch.x, event.clientY - controlTouch.y) > 10) controlTouch.moved = true;
}, true);
document.addEventListener('pointercancel', (event) => {
  if (controlTouch?.id === event.pointerId) controlTouch = undefined;
}, true);
document.addEventListener('pointerup', (event) => {
  if (controlTouch?.id !== event.pointerId) return;
  const { control, moved, x, y } = controlTouch;
  controlTouch = undefined;
  if (moved || Math.hypot(event.clientX - x, event.clientY - y) > 10 || control.disabled ||
      !control.contains(document.elementFromPoint(event.clientX, event.clientY))) return;
  handledTouch = { id: event.pointerId, control, x: event.clientX, y: event.clientY, time: performance.now() };
  control.click();
}, true);
document.addEventListener('click', (event) => {
  if (!event.isTrusted || !handledTouch || performance.now() - handledTouch.time > 1000) return;
  const matchingPointer = event.pointerType === 'touch' && event.pointerId === handledTouch.id;
  const matchingLegacyClick = !event.pointerType && event.detail > 0 &&
    Math.hypot(event.clientX - handledTouch.x, event.clientY - handledTouch.y) <= 10;
  if (matchingPointer || matchingLegacyClick) {
    handledTouch = undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
const paper = $('#paper');
const context = paper.getContext('2d', { willReadFrequently: true });
const width = paper.width;
const height = paper.height;
const color = $('#color');
const size = $('#size');
const symmetry = $('#symmetry');
const palette = [
  ['Ultramarine', '#284881'], ['Lagoon', '#428d99'], ['Cypress', '#4e735d'], ['Celadon', '#91a888'],
  ['Saffron', '#d1a34c'], ['Terracotta', '#b76146'], ['Mulberry', '#89527a'], ['Night', '#312d46'],
];
const prompts = ['Weather across a night sky', 'A garden seen through water', 'Rhythms in an old tapestry', 'Light spilling over stone'];
const draftKey = 'canvas-club-draft-v1';
const settingsKey = 'canvas-club-studio-v1';
let brush = styles[0];
let erasing = false;
let stroke;
let hasDrawing = false;
let restored = false;
let pendingPost;
const undo = [];
const redo = [];
const maximumHistory = 18;

try {
  const previous = JSON.parse(localStorage.getItem(settingsKey));
  if (previous) {
    brush = styles.find((style) => style.id === previous.style) ?? brush;
    if (typeof previous.color === 'string' && /^#[\da-f]{6}$/i.test(previous.color)) color.value = previous.color;
    if (Number.isFinite(previous.size)) size.value = previous.size;
    const savedSymmetry = String(previous.symmetry);
    if (['1', '2', 'quad', '4', '6', '8', 'kaleidoscope'].includes(savedSymmetry)) symmetry.value = savedSymmetry;
  }
} catch {
  // Painting remains available when the browser blocks local storage.
}

function saveSettings() {
  try { localStorage.setItem(settingsKey, JSON.stringify(brushSettings())); } catch { /* Local storage is optional. */ }
}

$('#prompt').textContent = prompts[Math.floor(Date.now() / 86400000) % prompts.length];

function button(parent, label, action) {
  const item = document.createElement('button');
  item.type = 'button';
  item.textContent = label;
  item.addEventListener('click', action);
  parent.append(item);
  return item;
}

for (const style of styles) {
  const item = button($('#brushes'), style.name, () => {
    brush = style;
    erasing = false;
    $('#eraser').setAttribute('aria-pressed', 'false');
    $('#brush-description').textContent = brush.description;
    for (const control of $('#brushes').children) control.setAttribute('aria-pressed', String(control === item));
    saveSettings();
  });
  item.setAttribute('aria-pressed', String(style === brush));
  const sample = document.createElement('canvas');
  sample.className = 'brush-preview';
  sample.width = 108;
  sample.height = 50;
  sample.setAttribute('aria-hidden', 'true');
  const preview = sample.getContext('2d');
  for (let index = 0; index < 4; index++) {
    paintMark(preview, {
      style: style.id, x: 21 + 22 * index, y: 30 - 4 * index,
      angle: -0.65 + 0.3 * index, size: 26 + index, color: style.color, seed: 671 + index,
    });
  }
  item.prepend(sample);
}
$('#brush-description').textContent = brush.description;
for (const [name, value] of palette) {
  const item = button($('#palette'), '', () => {
    color.value = value;
    updatePalette();
    saveSettings();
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
color.addEventListener('change', saveSettings);
$('#size-value').value = size.value;
size.addEventListener('input', () => { $('#size-value').value = size.value; });
size.addEventListener('change', saveSettings);
symmetry.addEventListener('change', saveSettings);

const paperSurface = document.createElement('canvas');
paperSurface.width = width;
paperSurface.height = height;
const paperFinish = paperSurface.getContext('2d');
paperFinish.fillStyle = '#f6efdf';
paperFinish.fillRect(0, 0, width, height);
const fibers = paperFinish.getImageData(0, 0, width, height);
for (let pixel = 0; pixel < fibers.data.length; pixel += 4) {
  const grain = Math.random() * 11 - 6;
  fibers.data[pixel] += grain;
  fibers.data[pixel + 1] += grain;
  fibers.data[pixel + 2] += grain;
}
paperFinish.putImageData(fibers, 0, 0);

function blank() {
  context.drawImage(paperSurface, 0, 0);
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
    if (hasDrawing) localStorage.setItem(draftKey, paper.toDataURL('image/webp', .91));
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
    pressure: event.pointerType === 'pen' ? .78 + .44 * event.pressure : 1,
  };
}
function placeMark(settings, position, angle) {
  const x = position.x - width / 2;
  const y = position.y - height / 2;
  const seed = Math.floor(Math.random() * 2147483647);
  const mark = {
    style: settings.style, x: position.x, y: position.y, angle,
    size: settings.size * position.pressure, color: settings.color, seed,
  };
  const render = (value) => {
    if (settings.erasing) {
      context.save();
      context.beginPath();
      context.arc(value.x, value.y, value.size / 2, 0, Math.PI * 2);
      context.clip();
      context.drawImage(paperSurface, 0, 0);
      context.restore();
    } else paintMark(context, value);
  };
  const renderReflected = (sx, sy) => {
    context.save();
    context.translate(sx < 0 ? width : 0, sy < 0 ? height : 0);
    context.scale(sx, sy);
    render(mark);
    context.restore();
  };
  render(mark);
  if (settings.symmetry === '2' || settings.symmetry === 2) {
    renderReflected(-1, 1);
    return;
  }
  if (settings.symmetry === 'quad') {
    renderReflected(-1, 1);
    renderReflected(1, -1);
    renderReflected(-1, -1);
    return;
  }
  if (settings.symmetry === 'kaleidoscope') {
    for (let copy = 0; copy < 6; copy++) {
      const rotation = 2 * Math.PI * copy / 6;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      if (copy > 0) {
        render({
          ...mark,
          x: width / 2 + x * cos - y * sin,
          y: height / 2 + x * sin + y * cos,
          angle: angle + rotation,
        });
      }
      // Mirror across the sector axis for a 6-way dihedral kaleidoscope.
      const mx = x;
      const my = -y;
      context.save();
      context.translate(width / 2 + mx * cos - my * sin, height / 2 + mx * sin + my * cos);
      context.rotate(rotation - angle);
      context.scale(1, -1);
      render({ ...mark, x: 0, y: 0, angle: 0 });
      context.restore();
    }
    return;
  }
  const fold = Number(settings.symmetry);
  if (!Number.isFinite(fold) || fold < 4) return;
  for (let copy = 1; copy < fold; copy++) {
    const rotation = 2 * Math.PI * copy / fold;
    render({
      ...mark,
      x: width / 2 + x * Math.cos(rotation) - y * Math.sin(rotation),
      y: height / 2 + x * Math.sin(rotation) + y * Math.cos(rotation),
      angle: angle + rotation,
    });
  }
}

function brushSettings() {
  return { style: brush.id, color: color.value, size: Number(size.value), symmetry: symmetry.value, erasing };
}

function paintToward(target) {
  const from = stroke.position;
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const distance = Math.hypot(dx, dy);
  const spacing = Math.max(stroke.size * .71, 21);
  const steps = Math.min(12, Math.floor(distance / spacing));
  for (let step = 1; step <= steps; step++) {
    const part = step * spacing / distance;
    stroke.position = { x: from.x + dx * part, y: from.y + dy * part, pressure: target.pressure };
    placeMark(stroke, stroke.position, Math.atan2(dy, dx));
  }
}
paper.addEventListener('pointerdown', (event) => {
  if (stroke || event.button !== 0) return;
  remember();
  const position = point(event);
  stroke = { pointer: event.pointerId, position, ...brushSettings() };
  paper.setPointerCapture(event.pointerId);
  placeMark(stroke, position, Math.random() * Math.PI);
  hasDrawing = true;
});
paper.addEventListener('pointermove', (event) => {
  if (stroke?.pointer !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.();
  for (const sample of samples?.length ? samples : [event]) paintToward(point(sample));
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
$('#compose').onclick = () => {
  if (stroke) return;
  remember();
  blank();
  const settings = { ...brushSettings(), erasing: false };
  const accents = [settings.color, ...palette.slice(0, 7).map(([, pigment]) => pigment)];
  const offset = Math.floor(Math.random() * 7);
  const turning = Math.random() * Math.PI * 2;
  const radial = settings.symmetry === 'kaleidoscope' || Number(settings.symmetry) >= 4;
  const marks = radial ? 22 : 130;
  for (let index = 0; index < marks; index++) {
    const progress = index / marks;
    const angle = turning + progress * (radial ? .65 : 15.5);
    const radius = 18 + progress * height * .4;
    const pigment = index % 3 ? settings.color : accents[1 + (offset + Math.floor(progress * 4)) % 7];
    placeMark({ ...settings, color: pigment, size: settings.size * (.65 + .65 * Math.sin(progress * Math.PI)) }, {
      x: width / 2 + radius * Math.cos(angle) * (radial ? 1 : 1.27),
      y: height / 2 + radius * Math.sin(angle), pressure: 1,
    }, angle + Math.PI * .62);
  }
  hasDrawing = true;
  pendingPost = undefined;
  update();
};

document.addEventListener('keydown', (event) => {
  if ((!event.metaKey && !event.ctrlKey) || event.key.toLowerCase() !== 'z' || stroke ||
      event.target.matches?.('input, select, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  (event.shiftKey ? $('#redo') : $('#undo')).click();
});
$('#export').onclick = () => {
  const link = document.createElement('a');
  link.download = 'canvas-club.png';
  link.href = paper.toDataURL('image/png');
  try {
    const saved = JSON.parse(localStorage.getItem('canvas-club-saved-v1') || '[]');
    saved.unshift({ image: paper.toDataURL('image/webp', .75), date: new Date().toISOString() });
    localStorage.setItem('canvas-club-saved-v1', JSON.stringify(saved.slice(0, 12)));
    renderSaved();
  } catch { $('#status').textContent = 'PNG downloaded; device gallery storage is unavailable or full.'; }
  link.click();
};

const dialog = $('#post-dialog');
const refreshGallery = mountGallery();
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
    $('#post-error').textContent = 'Preparing drawing…';
    const image = await encodeForPublish(paper);
    if (!image) throw new Error('Could not prepare this drawing. Your draft is safe; please try again.');
    pendingPost ??= crypto.randomUUID();
    const query = new URLSearchParams({ id: pendingPost, title });
    $('#post-error').textContent = 'Publishing…';
    const response = await fetch('/api/publish?' + query, { method: 'POST', headers: { 'Content-Type': image.type }, body: image });
    const result = await response.json();
    if (response.status === 401 && result.signIn) {
      window.location.assign(result.signIn);
      return;
    }
    if (!response.ok) throw new Error(result.error ?? 'Could not publish this drawing.');
    pendingPost = undefined;
    dialog.close();
    $('#status').textContent = result.shared ? 'Published to the gallery.' : result.queued ? 'Drawing saved. Community publishing will retry automatically.' : 'Published to the local preview.';
    const link = document.createElement('a');
    link.href = result.url;
    link.textContent = ' Open drawing';
    $('#status').append(link);
    void refreshGallery();
  } catch (error) {
    $('#post-error').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

const panelButtons = [...document.querySelectorAll('[data-panel]')];
function closePanels(except) {
  for (const control of panelButtons) {
    const open = control.dataset.panel === except;
    document.getElementById(control.dataset.panel).hidden = !open;
    control.setAttribute('aria-expanded', String(open));
  }
}
for (const control of panelButtons) control.addEventListener('click', () => {
  closePanels(control.getAttribute('aria-expanded') === 'true' ? undefined : control.dataset.panel);
});
$('#eraser').addEventListener('click', () => {
  erasing = !erasing;
  $('#eraser').setAttribute('aria-pressed', String(erasing));
  closePanels();
});
paper.addEventListener('pointerdown', () => closePanels());
function selectView() {
  const gallery = location.hash === '#gallery';
  $('#studio').hidden = gallery;
  $('#gallery').hidden = !gallery;
  document.body.classList.toggle('paint-active', !gallery);
  for (const link of document.querySelectorAll('.topbar nav a')) {
    if (link.hash === (gallery ? '#gallery' : '#studio')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  closePanels();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', selectView);
selectView();
function renderSaved() {
  const list = $('#saved-drawings');
  list.replaceChildren();
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('canvas-club-saved-v1') || '[]'); } catch { /* Storage is optional. */ }
  if (!Array.isArray(saved)) saved = [];
  $('#saved-status').hidden = saved.length > 0;
  for (const entry of saved) {
    if (typeof entry?.image !== 'string' || !/^data:image\/(?:webp|png);base64,/i.test(entry.image)) continue;
    const item = document.createElement('li');
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'gallery-card';
    const image = document.createElement('img'); image.src = entry.image; image.alt = '';
    const label = document.createElement('strong'); label.textContent = 'Saved canvas';
    card.append(image, label);
    card.addEventListener('click', () => {
      $('#drawing-credit').hidden = true;
      $('#drawing-related').hidden = true;
      $('#drawing-retry').hidden = true;
      $('#drawing-title').textContent = 'Saved canvas';
      $('#drawing-image').alt = 'Saved canvas';
      $('#drawing-image').hidden = false;
      $('#drawing-error').hidden = true;
      $('#drawing-image').src = entry.image;
      $('#drawing-viewer').showModal();
    });
    item.append(card); list.append(item);
  }
}
renderSaved();
