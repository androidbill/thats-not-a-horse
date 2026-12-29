// Pure game rules. No DOM and no network, so everything here can be unit tested.
import { WORDS } from './words.js';
export const MIN_PLAYERS = 3;
export const DUEL_TURNS = 6; // Pictionary duel: exactly two players, three turns drawing each
export const MAX_PLAYERS = 12;
const MAX_TURNS = 8;

export const PACE = {
  relaxed: { label: 'No timer', phrase: 0, draw: 0, guess: 0 },
  normal: { label: 'Normal', phrase: 45, draw: 80, guess: 45 },
  quick: { label: 'Quick', phrase: 25, draw: 45, guess: 25 },
  blitz: { label: 'Blitz', phrase: 15, draw: 30, guess: 15 },
  panic: { label: 'Panic', phrase: 20, draw: 70, guess: 35, shrinks: true }, // each turn gets shorter
};

// Teams: two squads, picked when a round starts, who add their stickers together.
export const TEAMS = [{ name: 'Red Rascals', dot: '🔴' }, { name: 'Blue Bandits', dot: '🔵' }];

export const makeCode = (rand = Math.random) => WORDS[Math.floor(rand() * WORDS.length)].toUpperCase();
export const cleanCode = (s) => String(s).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
// Rooms people kept from before codes were words have four consonants, and still open.
export const isCode = (code) => /^([A-Z]{5}|[BCDFGHJKLMNPQRSTVWXZ]{4})$/.test(code);

// A strip is page 0 (the phrase) plus an even number of turns: draw, guess, draw, guess...
// so it always finishes on a guess.
export const turnsFor = (n) => Math.min(n % 2 === 0 ? n : n - 1, MAX_TURNS);
// With an even group you draw your own phrase first. With an odd group it is passed on straight away.
const offsetFor = (n) => (n % 2 === 0 ? 0 : 1);
const mod = (a, n) => ((a % n) + n) % n;

export const typeOf = (step) => (step === 0 ? 'phrase' : step % 2 ? 'draw' : 'guess');
export const authorOf = (chain, step, n) =>
  step === 0 ? chain : mod(chain + step - 1 + offsetFor(n), n);
export const chainFor = (player, step, n) =>
  step === 0 ? player : mod(player - step + 1 - offsetFor(n), n);

// Seconds allowed for a turn. In Panic the time drops by a tenth each turn, never below 35% or 8 seconds.
export const secondsFor = (pace, step) => {
  const p = PACE[pace] ?? PACE.normal;
  const base = p[typeOf(step)];
  if (!base || !p.shrinks) return base;
  return Math.max(8, Math.round(base * Math.min(1, Math.max(0.35, 1 - 0.1 * (step - 1)))));
};
export const deadlineFor = (pace, step, now) => {
  const secs = secondsFor(pace, step);
  return secs ? now + secs * 1000 : 0;
};

// Twists change how a drawing turn works. Everyone gets the same twist on the same turn,
// because it is worked out from the room settings, the round and the step.
export const MODES = { classic: 'Classic', blind: 'Blind', mono: 'Black and white', flip: 'Upside down', mystery: 'Mystery' };
export const TWISTS = {
  blind: ['Blind round', "You can't see your lines while you draw."],
  mono: ['Black and white', 'Only one pen colour today.'],
  flip: ['Upside-down paper', 'The page is flipped. Your picture will arrive upside down.'],
  thick: ['Fat marker', 'Only the thickest pen is allowed.'],
  oneline: ['One line', 'One stroke, no lifting your finger. Undo to try again.'],
  speed: ['Speed round', 'Fifteen seconds. Go!'],
  offhand: ['Wrong hand', 'Draw with the hand you do not write with. Honour system.'],
};
const SURPRISES = ['oneline', 'speed', 'offhand'];
// Sabotage cards: one per player per round, aimed at someone's next drawing.
export const CARDS = { tiny: 'Tiny paper', mono: 'One colour', thick: 'Fat marker', flip: 'Upside-down paper' };
const MYSTERY = ['blind', 'mono', 'flip', 'thick'];
export function twistFor(settings, round, step) {
  if (typeOf(step) !== 'draw') return null;
  const mode = settings?.mode ?? 'classic';
  if (mode === 'mystery') return MYSTERY[(round * 3 + step) % MYSTERY.length];
  if (MYSTERY.includes(mode)) return mode;
  if (settings?.surprise !== 'on') return null;
  const k = round + (step - 1) / 2; // every other drawing turn is a surprise
  if (k % 2 !== 1) return null;
  const pick = SURPRISES[((k - 1) / 2) % SURPRISES.length];
  return pick === 'speed' && !PACE[settings.pace ?? 'normal']?.draw ? 'offhand' : pick; // no clock, no speed round
}
export const turnSeconds = (settings, round, step) =>
  (twistFor(settings, round, step) === 'speed' ? 15 : secondsFor(settings.pace, step));
const turnDeadline = (settings, round, step, now) => {
  const secs = turnSeconds(settings, round, step);
  return secs ? now + secs * 1000 : 0;
};

export function startRound(meta, players, now) {
  const order = Object.keys(players)
    .filter((id) => players[id].online)
    .sort((a, b) => players[a].joined - players[b].joined || (a < b ? -1 : 1))
    .slice(0, MAX_PLAYERS);
  if (order.length < MIN_PLAYERS) return undefined;
  const roster = Object.fromEntries(order.map((id) => [id, { name: players[id].name, face: players[id].face }]));
  const teams = meta.settings?.teams === 'two' ? Object.fromEntries(order.map((id, i) => [id, i % 2])) : null;
  return {
    ...meta, teams, started: now, phase: 'play', round: (meta.round ?? 0) + 1, step: 0, order, roster,
    turns: turnsFor(order.length), deadline: deadlineFor(meta.settings.pace, 0, now), reveal: null,
  };
}

// Each of these returns the next state, or undefined when someone else already made the move.
// Every phone can safely call them at once, so the game never depends on the host's phone.
export function nextStep(meta, round, step, now) {
  if (!meta || meta.phase !== 'play' || meta.round !== round || meta.step !== step) return undefined;
  if (step < meta.turns) {
    return { ...meta, step: step + 1, deadline: turnDeadline(meta.settings, round, step + 1, now) };
  }
  return { ...meta, phase: 'reveal', deadline: 0, reveal: { chain: 0, shown: 0 } };
}

export function nextReveal(meta, round, chain, shown, votes) {
  if (!meta || meta.phase !== 'reveal' || meta.round !== round) return undefined;
  if (meta.reveal.chain !== chain || meta.reveal.shown !== shown) return undefined;
  if (shown < meta.turns) return { ...meta, reveal: { chain, shown: shown + 1 } };
  if (chain < meta.order.length - 1) return { ...meta, reveal: { chain: chain + 1, shown: 0 } };
  const totals = { ...(meta.totals ?? {}) };
  const teamTotals = { ...(meta.teamTotals ?? {}) };
  for (const [id, n] of Object.entries(tally(votes, meta.order))) {
    totals[id] = (totals[id] ?? 0) + n;
    if (meta.teams && id in meta.teams) teamTotals[meta.teams[id]] = (teamTotals[meta.teams[id]] ?? 0) + n;
  }
  return { ...meta, phase: 'scores', reveal: null, totals, ...(meta.teams ? { teamTotals } : {}) };
}

// votes: { chain: { voterId: step } }. Returns stickers per player, ignoring votes for your own page.
export function tally(votes, order) {
  const out = {};
  for (const [chain, byVoter] of Object.entries(votes ?? {})) {
    for (const [voter, step] of Object.entries(byVoter ?? {})) {
      const author = order[authorOf(Number(chain), step, order.length)];
      if (author && author !== voter && step > 0) out[author] = (out[author] ?? 0) + 1;
    }
  }
  return out;
}

// Favourite-strip votes: { voterId: chainNumber }. Voting for your own strip, or for a strip that does not exist, does not count.
export function favourites(votes, order) {
  const counts = {};
  for (const [voter, chain] of Object.entries(votes ?? {})) {
    if (!order.includes(voter) || !Number.isInteger(chain) || chain < 0 || chain >= order.length || order[chain] === voter) continue;
    counts[chain] = (counts[chain] ?? 0) + 1;
  }
  const max = Math.max(0, ...Object.values(counts));
  return { counts, max, top: max ? Object.keys(counts).filter((c) => counts[c] === max).map(Number) : [] };
}

// Round awards worked out from the stickers: who drew best, who guessed funniest, and which strip got the most.
export function awards(votes, order) {
  const draw = {};
  const guess = {};
  const strips = {};
  for (const [chain, byVoter] of Object.entries(votes ?? {})) {
    for (const [voter, step] of Object.entries(byVoter ?? {})) {
      const author = order[authorOf(Number(chain), step, order.length)];
      if (!author || author === voter || !(step > 0)) continue;
      const tally = typeOf(step) === 'draw' ? draw : guess;
      tally[author] = (tally[author] ?? 0) + 1;
      strips[chain] = (strips[chain] ?? 0) + 1;
    }
  }
  const best = (m) => {
    const top = Math.max(0, ...Object.values(m));
    return top ? { ids: Object.keys(m).filter((k) => m[k] === top), count: top } : null;
  };
  const strip = best(strips);
  return { artist: best(draw), guesser: best(guess), strip: strip && { owners: strip.ids.map((c) => order[Number(c)]).filter(Boolean), count: strip.count } };
}

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFKD')
  .replace(/[^\p{L}\p{N} ]/gu, '').replace(/\b(a|an|the)\b/g, '').replace(/\s+/g, ' ').trim();
export const survived = (first, last) => plain(first) !== '' && plain(first) === plain(last);

export function uniqueName(name, taken) {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const next = `${name.slice(0, 11)} ${i}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

// ---------- Pictionary duel (exactly two players) ----------
// One draws a secret phrase while the other watches it appear and types guesses. Faster guesses score more,
// and both players get the same points, so the pair are playing together against the clock.
export const duelSeconds = (pace, turn) => {
  const p = PACE[pace] ?? PACE.normal;
  if (!p.draw) return 0;
  return p.shrinks ? Math.max(15, Math.round(p.draw * Math.max(0.4, 1 - 0.12 * turn))) : p.draw;
};
export const duelPoints = (left, total) => (total > 0 ? 2 + Math.round(3 * Math.max(0, Math.min(1, left / total))) : 3);

export function startDuel(meta, players, now) {
  const order = Object.keys(players)
    .filter((id) => players[id].online)
    .sort((a, b) => players[a].joined - players[b].joined || (a < b ? -1 : 1));
  if (order.length !== 2) return undefined;
  const roster = Object.fromEntries(order.map((id) => [id, { name: players[id].name, face: players[id].face }]));
  const secs = duelSeconds(meta.settings.pace, 0);
  return {
    ...meta, teams: null, started: now, phase: 'duel', round: (meta.round ?? 0) + 1, order, roster, reveal: null, deadline: 0,
    duel: { turn: 0, turns: DUEL_TURNS, drawer: order[0], status: 'live', score: 0, started: now, deadline: secs ? now + secs * 1000 : 0, history: [] },
  };
}
const duelLive = (meta, turn) => meta?.phase === 'duel' && meta.duel?.turn === turn;
// Guessed: both players score. Returns undefined if the turn was already settled.
export function duelSolve(meta, turn, now) {
  if (!duelLive(meta, turn) || meta.duel.status !== 'live') return undefined;
  const d = meta.duel;
  const total = duelSeconds(meta.settings.pace, turn) * 1000;
  const points = duelPoints(d.deadline ? d.deadline - now : 0, total);
  return { ...meta, duel: { ...d, status: 'solved', points, score: d.score + points, nextAt: now + 5000 } };
}
// Ran out of time, or the drawer passed.
export function duelEnd(meta, turn, now, status = 'timeout') {
  if (!duelLive(meta, turn) || meta.duel.status !== 'live') return undefined;
  if (status === 'timeout' && (!meta.duel.deadline || now < meta.duel.deadline)) return undefined;
  return { ...meta, duel: { ...meta.duel, status, points: 0, nextAt: now + 5000 } };
}
export function duelAnswer(meta, turn, text) {
  if (!duelLive(meta, turn) || meta.duel.status === 'live' || meta.duel.answer) return undefined;
  return { ...meta, duel: { ...meta.duel, answer: String(text).slice(0, 80) } };
}
export function duelNext(meta, turn, now) {
  if (!duelLive(meta, turn) || meta.duel.status === 'live' || now < meta.duel.nextAt) return undefined;
  const d = meta.duel;
  const history = [...(d.history ?? []), { drawer: d.drawer, status: d.status, points: d.points ?? 0, answer: d.answer ?? null }];
  if (turn + 1 >= d.turns) return { ...meta, phase: 'duelend', deadline: 0, duel: { ...d, history, status: 'over' } };
  const secs = duelSeconds(meta.settings.pace, turn + 1);
  return { ...meta, duel: { turn: turn + 1, turns: d.turns, drawer: meta.order[(turn + 1) % 2], status: 'live', score: d.score, started: now, deadline: secs ? now + secs * 1000 : 0, history } };
}

// Hint for the guesser: blanks, then the first letters of each word, then the last letters too.
export const maskFor = (text, level) => String(text ?? '').split(' ').map((w) => [...w].map((c, i, a) => {
  if (!/[\p{L}\p{N}]/u.test(c)) return c;
  return (level >= 1 && i === 0) || (level >= 2 && i === a.length - 1 && a.length > 2) ? c : '_';
}).join(' ')).join('   ');

const distance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
};
// Forgiving: ignores case, spacing, "a/the" and a small typo.
export const closeEnough = (guess, answer) => {
  const [a, b] = [plain(guess).replace(/ /g, ''), plain(answer).replace(/ /g, '')];
  if (!a || !b) return false;
  return a === b || distance(a, b) <= (b.length >= 10 ? 2 : b.length >= 5 ? 1 : 0);
};
