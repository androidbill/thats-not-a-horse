// Turns one finished strip into a picture people can save or send.
import { paint } from './pad.js';

const TILE = 300;
const GAP = 16;
const PER_ROW = 3;
const HEAD = 120;
const FOOT = 70;
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(tryLine).width > width && line) { lines.push(line); line = word; } else line = tryLine;
  }
  if (line) lines.push(line);
  return lines;
}

// items: [{ by, verb, text? , strokes? , missing? }] in order. Returns a PNG blob.
export function stripImage({ title, subtitle, items, siteLink }) {
  const rows = Math.ceil(items.length / PER_ROW);
  const width = GAP + PER_ROW * (TILE + GAP);
  const rowH = TILE + 44 + GAP;
  const height = HEAD + rows * rowH + FOOT;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#3350e8';
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#ffe04a';
  g.textBaseline = 'alphabetic';
  g.font = `800 40px ${FONT}`;
  g.fillText(title, GAP + 8, 62, width - 2 * GAP - 16);
  g.fillStyle = '#ffffff';
  g.font = `600 24px ${FONT}`;
  g.fillText(subtitle, GAP + 8, 100, width - 2 * GAP - 16);

  const scratch = document.createElement('canvas');
  scratch.width = 600;
  scratch.height = 600;
  items.forEach((item, i) => {
    const x = GAP + (i % PER_ROW) * (TILE + GAP);
    const y = HEAD + Math.floor(i / PER_ROW) * rowH;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(x, y, TILE, TILE, 12);
    g.fill();
    if (item.strokes?.length) {
      paint(scratch, item.strokes);
      g.drawImage(scratch, x + 6, y + 6, TILE - 12, TILE - 12);
    } else {
      g.fillStyle = '#1c1433';
      g.font = `800 30px ${FONT}`;
      g.textAlign = 'center';
      const lines = wrap(g, item.missing ? '(ran out of time)' : item.text ?? '...', TILE - 36).slice(0, 6);
      lines.forEach((l, k) => g.fillText(l, x + TILE / 2, y + TILE / 2 - ((lines.length - 1) * 18) + k * 38 + 10, TILE - 24));
      g.textAlign = 'left';
    }
    g.fillStyle = '#ffffff';
    g.font = `700 22px ${FONT}`;
    g.fillText(`${item.by} ${item.verb}`, x + 4, y + TILE + 30, TILE - 8);
  });

  g.fillStyle = '#ffe04a';
  g.font = `800 26px ${FONT}`;
  g.fillText("That's Not a Horse", GAP + 8, height - 28);
  g.fillStyle = '#ffffff';
  g.font = `500 20px ${FONT}`;
  g.textAlign = 'right';
  g.fillText(siteLink, width - GAP - 8, height - 28, width / 2);
  g.textAlign = 'left';
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
}

// Opens the phone's share sheet with the picture, or saves it when sharing files is not possible.
export async function sendImage(blob, name) {
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "That's Not a Horse" });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.png` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'saved';
}
