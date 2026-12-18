// Small QR encoder: byte mode, error level L, versions 1-5 (up to 106 bytes). Enough for a join link.
const DATA = [0, 19, 34, 55, 80, 108];
const ECC = [0, 7, 10, 15, 20, 26];
const EXP = []; const LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const f = rem[i];
    if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); });
  }
  return rem.slice(data.length);
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m) {
  const n = m.length; let p = 0; let dark = 0;
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]))];
  for (const line of lines) {
    const s = line.map(Number).join('');
    for (const run of s.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2;
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += m[r][c] ? 1 : 0;
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3;
  }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = DATA.findIndex((d, i) => i && bytes.length <= d - 2);
  if (v < 1) return null;
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(4, 4); push(bytes.length, 8); bytes.forEach((b) => push(b, 8));
  for (let i = 0; i < 4 && bits.length < DATA[v] * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const words = [];
  for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; words.length < DATA[v]; pad ^= 0xec ^ 0x11) words.push(pad);
  const stream = [...words, ...ecc(words, ECC[v])].flatMap((w) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (w >> i) & 1));

  const n = 17 + 4 * v;
  const grid = Array.from({ length: n }, () => Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (r, c, d) => { if (r >= 0 && c >= 0 && r < n && c < n) { grid[r][c] = !!d; fixed[r][c] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [R, C] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
    for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) {
      const d = Math.max(Math.abs(r), Math.abs(c));
      set(R + r, C + c, d !== 2 && d !== 4);
    }
  }
  if (v > 1) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
    set(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  const format = (m, mask, mark) => {
    const data = (1 << 3) | mask; let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((f >> i) & 1) === 1;
    const w = (r, c, d) => { m[r][c] = d; if (mark) fixed[r][c] = true; };
    for (let i = 0; i <= 5; i++) w(i, 8, bit(i));
    w(7, 8, bit(6)); w(8, 8, bit(7)); w(8, 7, bit(8));
    for (let i = 9; i < 15; i++) w(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) w(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) w(n - 15 + i, 8, bit(i));
    w(n - 8, 8, true);
  };
  format(grid, 0, true);
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
      const c = right - j;
      const r = ((right + 1) & 2) === 0 ? n - 1 - i : i;
      if (!fixed[r][c] && k < stream.length) grid[r][c] = stream[k++] === 1;
    }
  }
  return MASKS.map((fn, mask) => {
    const m = grid.map((row, r) => row.map((d, c) => (fixed[r][c] ? d : d !== fn(r, c))));
    format(m, mask, false);
    return m;
  }).reduce((best, m) => (penalty(m) < penalty(best) ? m : best));
}
