// The logo: hand-lettered title under a horse. It is definitely a horse.
import { s } from './dom.js';

const GLYPHS = { // path, width
  T: ['M0 0h24M12 0v36', 32], H: ['M0 0v36M24 0v36M0 18h24', 33], A: ['M0 36L12 0l12 36M5 24h14', 32],
  "'": ['M3 0v9', 12], N: ['M0 36V0l23 36V0', 32], O: ['M12 0Q0 1 0 18t12 18 12-18T12 0', 32],
  S: ['M22 5q-4-6-12-5-9 1-9 9 0 7 10 9 12 2 12 10 0 8-11 8-9 0-12-6', 31],
  R: ['M0 36V0h11q11 0 11 10t-11 10H0M11 20l12 16', 31], E: ['M22 0H0v36h22M0 18h17', 29], ' ': ['', 14],
};

function line(text, x, y, from) {
  return [...text].map((ch, i) => {
    const [d, width] = GLYPHS[ch];
    const tilt = [-3, 2, -1, 3, -2][(i + from) % 5];
    const el = d && s('g', { transform: `translate(${x} ${y + tilt / 2}) rotate(${tilt} 12 18)` },
      s('path', { class: 'letter', d, pathLength: 1, style: `--i:${i + from}` }));
    x += width;
    return el || null;
  });
}

const horse = (transform) => s('g', { class: 'horse', transform },
  s('path', { class: 'hair', d: 'M54 80q-24-10-27 10t-19 16M54 86q-15 2-17 14t-13 15' }),
  s('path', { d: 'M66 110l-4 42h-9M84 112l2 37h-9M103 112l-2 45h-9M122 111l5 38h-9M140 106l2 47h-9' }),
  s('path', { class: 'fill', d: 'M52 88q-4-22 24-24 40-4 66 0 22 4 18 28-2 22-26 22H76q-24 0-24-26z' }),
  s('path', { class: 'fill', d: 'M132 76l13-40q3-16 20-15 9 1 15 8l14 14q6 9-4 14-10 4-22-2h-5l-5 24' }),
  s('path', { class: 'hair', d: 'M147 20l-13 5 8 7-12 5 8 8-12 5 8 8-11 5' }),
  s('path', { d: 'M150 23l-3-15 12 12M163 20l5-13 6 15M176 49q8 3 13-3' }),
  s('circle', { class: 'eye', cx: 159, cy: 35, r: 7 }), s('circle', { class: 'eye', cx: 174, cy: 34, r: 4.5 }),
  s('circle', { class: 'dot', cx: 161, cy: 36, r: 2.5 }), s('circle', { class: 'dot', cx: 173, cy: 35, r: 1.8 }));

export const logo = () => s('svg', { viewBox: '0 0 290 242', class: 'wordmark', role: 'img', 'aria-label': "That's Not a Horse" },
  horse('translate(62 2) scale(.82)'), line("THAT'S NOT", 9, 148, 0), line('A HORSE', 48, 198, 9));

// The horse on its own, for celebrations. mood: 'cheer' hops about, 'calm' just blinks.
export const mascot = (mood = 'calm') => s('svg', { viewBox: '0 0 200 160', class: `mascot ${mood}`, 'aria-hidden': 'true' }, horse(''));
