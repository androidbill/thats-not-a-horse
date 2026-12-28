// Sound, vibration, themes and confetti. Sounds are synthesised in the browser, so there are no files to download.
const KEY = 'not-a-horse:settings';
const DEFAULTS = { sound: true, vibrate: true, theme: 'classic' };
export const THEMES = [['classic', 'Classic'], ['dark', 'Dark'], ['neon', 'Neon'], ['pastel', 'Pastel'], ['retro', 'Retro'], ['gold', 'Gold']];
// Themes that have to be earned before Settings offers them.
export const EARNED = { gold: { how: 'Play 20 rounds', got: (t) => t.rounds >= 20 } };

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* blocked or damaged: use defaults */ }
export const settings = { ...DEFAULTS, ...saved };
if (!THEMES.some(([id]) => id === settings.theme)) settings.theme = DEFAULTS.theme;

export function applyTheme() { document.body.dataset.theme = settings.theme; }
export function setSetting(key, value) {
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage blocked */ }
  if (key === 'theme') applyTheme();
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- sound ----------
let ctx = null;
function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// Phones only allow sound after a touch, so wake the audio on the first one.
addEventListener('pointerdown', () => { if (settings.sound) audio(); }, { once: true, capture: true });

function tone(c, { freq, at = 0, len = 0.12, type = 'sine', vol = 0.18, to = null }) {
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + len);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + len + 0.02);
}
function swish(c, { at = 0, len = 0.18, vol = 0.12 }) {
  const t = c.currentTime + at;
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1200, t);
  filter.frequency.exponentialRampToValueAtTime(3600, t + len);
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t);
}
const NOTE = { C5: 523, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319 };
const SOUNDS = {
  tap: (c) => tone(c, { freq: 520, to: 700, len: 0.05, vol: 0.07, type: 'triangle' }),
  turn: (c) => { tone(c, { freq: NOTE.E5, len: 0.14 }); tone(c, { freq: NOTE.A5, at: 0.12, len: 0.2 }); },
  hand: (c) => tone(c, { freq: 300, to: 760, len: 0.16, type: 'triangle', vol: 0.15 }),
  page: (c) => swish(c, {}),
  pop: (c) => tone(c, { freq: 700, to: 1200, len: 0.09, type: 'triangle', vol: 0.16 }),
  win: (c) => [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.G5, NOTE.C6, NOTE.E6].forEach((freq, i) => tone(c, { freq, at: i * 0.11, len: i === 6 ? 0.5 : 0.16, type: 'square', vol: 0.09 })),
};
export function sfx(name) {
  if (!settings.sound) return;
  try {
    const c = audio();
    if (c && c.state === 'running') SOUNDS[name]?.(c);
  } catch { /* sound is a bonus, never an error */ }
}

// ---------- vibration (Android; iPhone ignores it) ----------
export function buzz(pattern) {
  if (settings.vibrate) navigator.vibrate?.(pattern);
}

// ---------- confetti ----------
export function confetti() {
  if (calm()) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const colours = ['#ffe04a', '#ff6fae', '#3350e8', '#1f9d55', '#ff8a1f', '#8a3ffc', '#ffffff'];
  const bits = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 13 - 4,
    w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
    c: colours[Math.floor(Math.random() * colours.length)],
  }));
  const t0 = performance.now();
  const frame = (t) => {
    const age = t - t0;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.vy += 0.35; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.a += b.va;
      g.save();
      g.globalAlpha = Math.max(0, 1 - age / 3400);
      g.translate(b.x, b.y);
      g.rotate(b.a);
      g.fillStyle = b.c;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.restore();
    }
    if (age < 3400 && canvas.isConnected) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

// ---------- silly names for people who skip the name box ----------
const FIRST = ['Sneaky', 'Soggy', 'Captain', 'Wobbly', 'Grumpy', 'Fancy', 'Dizzy', 'Turbo', 'Sleepy', 'Mighty', 'Spicy', 'Cosmic', 'Funky', 'Tiny', 'Lucky'];
const LAST = ['Walrus', 'Soup', 'Noodle', 'Badger', 'Pickle', 'Llama', 'Waffle', 'Goose', 'Potato', 'Otter', 'Moose', 'Toast', 'Gecko', 'Muffin', 'Yeti'];
export function funName(rand = Math.random) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  for (let i = 0; i < 20; i++) {
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    if (name.length <= 14) return name;
  }
  return 'Mystery Horse';
}
