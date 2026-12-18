// Vector drawing: strokes are [colour, size, [x,y,x,y...]] on a 1000 x 1000 page.
export const INKS = [
  ['Ink', '#1c1433'], ['Red', '#e5322d'], ['Orange', '#ff8a1f'], ['Yellow', '#ffd21f'],
  ['Green', '#1f9d55'], ['Blue', '#2f6bff'], ['Purple', '#8a3ffc'], ['Pink', '#ff6fae'],
  ['Brown', '#8a5a3b'], ['Eraser', '#ffffff'],
];
export const ERASER = INKS.length - 1;
export const NIBS = [['Thin', 8], ['Medium', 20], ['Thick', 52]];
const PAGE = 1000;
const MAX_CHARS = 110000;

export const encode = (strokes) => strokes.map(([c, s, p]) => {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) out.push(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return `${c},${s}:${out.join(',')}`;
}).join(';');

// Art arrives from other phones, so anything malformed is dropped instead of trusted.
export function decode(art) {
  if (typeof art !== 'string' || !art) return [];
  return art.split(';').flatMap((part) => {
    const [head, body] = part.split(':');
    const [c, s] = (head ?? '').split(',').map(Number);
    const d = (body ?? '').split(',').map(Number);
    if (!INKS[c] || !NIBS[s] || d.length < 2 || d.length % 2 || !d.every(Number.isFinite)) return [];
    for (let i = 2; i < d.length; i++) d[i] += d[i - 2];
    return [[c, s, d]];
  });
}

const style = (ctx, [c, s]) => {
  ctx.strokeStyle = INKS[c][1];
  ctx.lineWidth = NIBS[s][1];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
};

// Draws the piece of a stroke that ends at point index i. Curves run from midpoint to midpoint,
// so drawing live, repainting and replaying all give the same line.
function segment(ctx, p, i) {
  const mid = (a, b) => (p[a] + p[b]) / 2;
  ctx.beginPath();
  if (i === 0) {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[0] + 0.1, p[1]);
  } else if (i === 2) {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(mid(0, 2), mid(1, 3));
  } else {
    ctx.moveTo(mid(i - 4, i - 2), mid(i - 3, i - 1));
    ctx.quadraticCurveTo(p[i - 2], p[i - 1], mid(i - 2, i), mid(i - 1, i + 1));
  }
  ctx.stroke();
}
function finish(ctx, p) {
  const n = p.length;
  if (n < 4) return;
  ctx.beginPath();
  ctx.moveTo((p[n - 4] + p[n - 2]) / 2, (p[n - 3] + p[n - 1]) / 2);
  ctx.lineTo(p[n - 2], p[n - 1]);
  ctx.stroke();
}
function wipe(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / PAGE, 0, 0, canvas.height / PAGE, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, PAGE, PAGE);
  return ctx;
}
export function paint(canvas, strokes) {
  const ctx = wipe(canvas);
  for (const stroke of strokes) {
    style(ctx, stroke);
    for (let i = 0; i < stroke[2].length; i += 2) segment(ctx, stroke[2], i);
    finish(ctx, stroke[2]);
  }
}

// Redraws a picture stroke by stroke. Falls back to the finished picture when motion is unwanted.
export function replay(canvas, strokes) {
  const total = strokes.reduce((n, s) => n + s[2].length / 2, 0);
  if (!total || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    paint(canvas, strokes);
    return;
  }
  const ctx = wipe(canvas);
  const ms = Math.min(3200, 700 + total * 6);
  const t0 = performance.now();
  let si = 0;
  let pi = 0;
  let drawn = 0;
  const frame = (t) => {
    if (!canvas.isConnected) return;
    const want = Math.min(total, Math.ceil((Math.max(0, t - t0) / ms) * total));
    while (drawn < want) {
      const p = strokes[si][2];
      style(ctx, strokes[si]);
      segment(ctx, p, pi);
      pi += 2;
      drawn++;
      if (pi >= p.length) { finish(ctx, p); si++; pi = 0; }
    }
    if (drawn < total) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// flip: the page is shown turned upside down, so touches are turned over too and the stored picture ends up upside down.
export function createPad(canvas, { strokes = [], onChange, flip = false }) {
  canvas.width = PAGE;
  canvas.height = PAGE;
  const ctx = canvas.getContext('2d');
  let ink = 0;
  let nib = 1;
  let live = null;
  let pointer = null;
  let used = 0;
  const full = () => used > MAX_CHARS;
  const changed = () => {
    used = encode(strokes).length;
    onChange?.({ count: strokes.length, full: full() });
  };
  const add = (e) => {
    const b = canvas.getBoundingClientRect();
    const fit = (v) => Math.max(0, Math.min(PAGE, Math.round(v * PAGE)));
    const x = fit(flip ? 1 - (e.clientX - b.left) / b.width : (e.clientX - b.left) / b.width);
    const y = fit(flip ? 1 - (e.clientY - b.top) / b.height : (e.clientY - b.top) / b.height);
    const p = live[2];
    if (p.length && Math.hypot(x - p.at(-2), y - p.at(-1)) < 4) return;
    p.push(x, y);
    used += 8;
    segment(ctx, p, p.length - 2);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (pointer !== null || full() || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    pointer = e.pointerId;
    try { canvas.setPointerCapture(pointer); } catch { /* pointer already released */ }
    live = [ink, nib, []];
    style(ctx, live);
    add(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const list = e.getCoalescedEvents?.() ?? [];
    for (const m of list.length ? list : [e]) if (!full()) add(m);
  });
  const end = (e) => {
    if (e.pointerId !== pointer) return;
    finish(ctx, live[2]);
    strokes.push(live);
    live = null;
    pointer = null;
    changed();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  // iOS Safari still needs this to stop the page moving and the magnifier appearing.
  for (const t of ['touchstart', 'touchmove']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });

  paint(canvas, strokes);
  changed();
  return {
    setInk: (i) => { ink = i; },
    setNib: (i) => { nib = i; },
    undo() { if (!live && strokes.pop()) { paint(canvas, strokes); changed(); } },
    clear() { if (!live) { strokes.length = 0; paint(canvas, strokes); changed(); } },
    art: () => encode(live ? [...strokes, live] : strokes),
  };
}
