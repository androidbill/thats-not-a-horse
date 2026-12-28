// Tiny element builder. Text always goes in as text, so names and guesses can never inject markup.
const SVG = 'http://www.w3.org/2000/svg';
export const real = (kids) => kids.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);

function make(el, props, kids) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...real(kids));
  return el;
}
export const h = (tag, props, ...kids) => make(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => make(document.createElementNS(SVG, tag), props, kids);

const SKINS = ['#ffd21f', '#ff8fb8', '#7fe0bd', '#9db4ff', '#ffa15c', '#c9a2ff', '#8fdcff', '#d4ee5e'];
const EYES = [
  'M14 18v3M26 18v3', 'M11 20q3-5 6 0M23 20q3-5 6 0', 'M12 17l5 5M17 17l-5 5M23 17l5 5M28 17l-5 5',
  'M11 19h6M23 19h6', 'M14 16a3 3 0 1 0 .1 0M26 18v3',
];
const MOUTHS = [
  'M12 27q8 8 16 0', 'M13 29h14', 'M13 31q7-7 14 0', 'M20 26a3.5 3.5 0 1 0 .1 0', 'M12 29q4-4 8 0t8 0',
];
export const FACES = SKINS.length * EYES.length * MOUTHS.length;

// Extras that sit on a face. A face number above FACES means the same face plus an extra (n / FACES picks it).
const EXTRAS = [
  null,
  ['M12 12L20 -1L28 12z', '#ff6fae', '#1c1433'],                       // party hat
  ['M9 15h22v5H9z', '#1c1433', '#1c1433'],                              // shades bar
  ['M13 28q7-5 14 0q-7 3-14 0z', '#3b2a1a', '#3b2a1a'],                 // moustache
  ['M8 15h10v8H8zM22 15h10v8H22z', 'none', '#1c1433'],                  // glasses
  ['M10 10l3-8l7 5l7-5l3 8z', '#ffd21f', '#1c1433'],                    // crown
  ['M5 11h30M11 11q0-8 9-8t9 8', '#8a5a3b', '#1c1433'],                 // cowboy hat
  ['M15 6L12 -2M25 6L28 -2M12 -2h.1M28 -2h.1', 'none', '#1c1433'],     // antennae
  ['M11 0q9-6 18 0q-9 6-18 0z', 'none', '#ffb300'],                     // halo (earned)
  ['M9 12L22 -6L31 12z', '#6b4bd6', '#1c1433'],                         // wizard hat (earned)
  ['M20 8l-9-6v12zM20 8l9-6v12z', '#e0314b', '#1c1433'],                // bow (earned)
  ['M20 8V0M20 0q-10-6-11 0q1 6 11 0q10-6 11 0q-1 6-11 0', '#35c2a0', '#1c1433'], // propeller (earned)
];
const FREE_EXTRAS = 8; // the rest have to be earned
export const HATS = [
  { extra: 8, name: 'Halo', how: 'Play 10 rounds', got: (t) => t.rounds >= 10 },
  { extra: 9, name: 'Wizard hat', how: 'Earn 25 stickers', got: (t) => t.stickers >= 25 },
  { extra: 10, name: 'Bow', how: 'Win 5 rounds', got: (t) => t.wins >= 5 },
  { extra: 11, name: 'Propeller', how: 'Get 5 stickers in one round', got: (t) => t.bestRound >= 5 },
];
export const withExtra = (n, extra) => (Math.abs(Math.trunc(n)) % FACES) + FACES * extra;
export const EXTRA_COUNT = EXTRAS.length;
export const randomFace = () => Math.floor(Math.random() * FACES * FREE_EXTRAS);

// A doodled face chosen by number. Decorative: the name is always written next to it.
export function face(n) {
  const i = Math.abs(Math.trunc(Number(n) || 0)) % FACES;
  const eyes = EYES[Math.floor(i / SKINS.length) % EYES.length];
  const mouth = MOUTHS[Math.floor(i / (SKINS.length * EYES.length))];
  const extra = EXTRAS[Math.floor(Math.abs(Math.trunc(Number(n) || 0)) / FACES) % EXTRAS.length];
  return s('svg', { viewBox: '-2 -6 44 46', class: 'face', 'aria-hidden': 'true', overflow: 'visible' },
    s('path', { d: 'M20 3C31 2 38 10 37 21S29 38 19 37 2 29 3 19 10 4 20 3z', fill: SKINS[i % SKINS.length] }),
    s('path', { d: eyes + mouth, fill: 'none', stroke: '#1c1433', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    extra && s('path', { d: extra[0], fill: extra[1], stroke: extra[2], 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}
