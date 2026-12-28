// Vector drawing: strokes are [colour, size, [x,y,x,y...]] on a 1000 x 1000 page.
export const INKS = [
  ['Ink', '#1c1433'], ['Red', '#e5322d'], ['Orange', '#ff8a1f'], ['Yellow', '#ffd21f'],
  ['Green', '#1f9d55'], ['Blue', '#2f6bff'], ['Purple', '#8a3ffc'], ['Pink', '#ff6fae'],
  ['Brown', '#8a5a3b'], ['Eraser', '#ffffff'],
  ['Sky', '#5ac8fa'], ['Mint', '#7fe0bd'], ['Lime', '#a6d608'], ['Teal', '#12a4a4'],
  ['Navy', '#1d2f8c'], ['Maroon', '#8c1d2f'], ['Peach', '#ffb38a'], ['Grey', '#8a8a8a'],
];
export const ERASER = 9;
// The order the colours are shown in: the eraser goes last.
export const INK_ORDER = [...INKS.keys()].filter((i) => i !== ERASER).concat(ERASER);
export const NIBS = [['Thin', 8], ['Medium', 20], ['Thick', 52], ['Fill', 0]];
export const PEN_SIZES = NIBS.slice(0, 3);
const FILL = 3; // a stroke with this size is a paint-bucket tap at one point
export const TOOLS = [['pen', 'Pen'], ['fill', 'Fill'], ['line', 'Line'], ['box', 'Box'], ['circle', 'Circle']];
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
// Paint bucket: floods the area around the point with the stroke's colour. Faint edge pixels count as part of the area.
function floodFill(canvas, [c, , p]) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const hgt = canvas.height;
  const k = w / PAGE;
  const sx = Math.min(w - 1, Math.max(0, Math.round(p[0] * k)));
  const sy = Math.min(hgt - 1, Math.max(0, Math.round(p[1] * k)));
  const img = ctx.getImageData(0, 0, w, hgt);
  const d = img.data;
  const at = (x, y) => (y * w + x) * 4;
  const i0 = at(sx, sy);
  const [tr, tg, tb] = [d[i0], d[i0 + 1], d[i0 + 2]];
  const hex = INKS[c][1];
  const [fr, fg, fb] = [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
  const near = (i) => Math.abs(d[i] - tr) <= 70 && Math.abs(d[i + 1] - tg) <= 70 && Math.abs(d[i + 2] - tb) <= 70;
  const seen = new Uint8Array(w * hgt);
  const stack = [sx, sy];
  while (stack.length) {
    const y = stack.pop();
    let x = stack.pop();
    while (x > 0 && !seen[y * w + x - 1] && near(at(x - 1, y))) x--;
    let up = false;
    let down = false;
    while (x < w && !seen[y * w + x] && near(at(x, y))) {
      seen[y * w + x] = 1;
      const i = at(x, y);
      d[i] = fr; d[i + 1] = fg; d[i + 2] = fb; d[i + 3] = 255;
      for (const [ny, flag] of [[y - 1, 0], [y + 1, 1]]) {
        if (ny < 0 || ny >= hgt) continue;
        const ok = !seen[ny * w + x] && near(at(x, ny));
        const was = flag ? down : up;
        if (ok && !was) stack.push(x, ny);
        if (flag) down = ok; else up = ok;
      }
      x++;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function paint(canvas, strokes) {
  const ctx = wipe(canvas);
  for (const stroke of strokes) {
    if (stroke[1] === FILL) { floodFill(canvas, stroke); continue; }
    style(ctx, stroke);
    for (let i = 0; i < stroke[2].length; i += 2) segment(ctx, stroke[2], i);
    finish(ctx, stroke[2]);
  }
}

// The corner points of a shape dragged from a to b, with extra points along the edges so the line stays straight.
function shapePoints(tool, [x0, y0], [x1, y1]) {
  const pts = [];
  const side = (ax, ay, bx, by, n = 8) => { for (let i = 0; i < n; i++) pts.push(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n); };
  if (tool === 'line') return [x0, y0, x1, y1];
  if (tool === 'box') {
    side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
    pts.push(x0, y0);
  } else {
    const [cx, cy, rx, ry] = [(x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2];
    for (let i = 0; i <= 36; i++) pts.push(cx + rx * Math.cos((i / 36) * 2 * Math.PI), cy + ry * Math.sin((i / 36) * 2 * Math.PI));
  }
  return pts.map(Math.round);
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
      if (strokes[si][1] === FILL) floodFill(canvas, strokes[si]);
      else { style(ctx, strokes[si]); segment(ctx, p, pi); }
      pi += 2;
      drawn++;
      if (pi >= p.length) { if (strokes[si][1] !== FILL) finish(ctx, p); si++; pi = 0; }
    }
    if (drawn < total) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// flip: the page is shown turned upside down, so touches are turned over too and the stored picture ends up upside down.
export function createPad(canvas, { strokes = [], onChange, flip = false, limit = 0 }) {
  canvas.width = PAGE;
  canvas.height = PAGE;
  const ctx = canvas.getContext('2d');
  let ink = 0;
  let nib = 1;
  let live = null;
  let pointer = null;
  let used = 0;
  let tool = 'pen';
  let anchor = null;
  const undone = [];
  const full = () => used > MAX_CHARS;
  const changed = () => {
    used = encode(strokes).length;
    onChange?.({ count: strokes.length, full: full(), canRedo: undone.length > 0 });
  };
  const where = (e) => {
    const b = canvas.getBoundingClientRect();
    const fit = (v) => Math.max(0, Math.min(PAGE, Math.round(v * PAGE)));
    return [
      fit(flip ? 1 - (e.clientX - b.left) / b.width : (e.clientX - b.left) / b.width),
      fit(flip ? 1 - (e.clientY - b.top) / b.height : (e.clientY - b.top) / b.height),
    ];
  };
  const add = (e) => {
    const [x, y] = where(e);
    const p = live[2];
    if (p.length && Math.hypot(x - p.at(-2), y - p.at(-1)) < 4) return;
    p.push(x, y);
    used += 8;
    segment(ctx, p, p.length - 2);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (pointer !== null || full() || (limit && strokes.length >= limit) || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    if (tool === 'fill') {
      const stroke = [ink, FILL, where(e)];
      floodFill(canvas, stroke);
      strokes.push(stroke);
      undone.length = 0;
      changed();
      return;
    }
    pointer = e.pointerId;
    try { canvas.setPointerCapture(pointer); } catch { /* pointer already released */ }
    live = [ink, nib, []];
    if (tool === 'pen') {
      style(ctx, live);
      add(e);
    } else anchor = where(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    if (tool !== 'pen') {
      live[2] = shapePoints(tool, anchor, where(e));
      paint(canvas, [...strokes, live]);
      return;
    }
    const list = e.getCoalescedEvents?.() ?? [];
    for (const m of list.length ? list : [e]) if (!full()) add(m);
  });
  const end = (e) => {
    if (e.pointerId !== pointer) return;
    const shape = tool !== 'pen';
    if (shape) {
      const [a, b] = [anchor, where(e)];
      live[2] = Math.hypot(a[0] - b[0], a[1] - b[1]) < 12 ? [] : shapePoints(tool, a, b);
    } else finish(ctx, live[2]);
    if (live[2].length) { strokes.push(live); undone.length = 0; }
    live = null;
    pointer = null;
    anchor = null;
    if (shape) paint(canvas, strokes);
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
    setTool: (t) => { if (!live) tool = t; },
    undo() { if (live) return; const last = strokes.pop(); if (last) { undone.push(last); paint(canvas, strokes); changed(); } },
    redo() { if (live || !undone.length) return; strokes.push(undone.pop()); paint(canvas, strokes); changed(); },
    clear() { if (!live) { strokes.length = 0; undone.length = 0; paint(canvas, strokes); changed(); } },
    art: () => encode(live ? [...strokes, live] : strokes),
  };
}
