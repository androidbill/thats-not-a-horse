// Pure game rules. No DOM and no network, so everything here can be unit tested.
export const MIN_PLAYERS = 3;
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

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const makeCode = (rand = Math.random) =>
  Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(rand() * CODE_LETTERS.length)]).join('');
export const cleanCode = (s) =>
  [...String(s).toUpperCase()].filter((c) => CODE_LETTERS.includes(c)).join('').slice(0, 4);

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
};
const MYSTERY = ['blind', 'mono', 'flip', 'thick'];
export function twistFor(settings, round, step) {
  if (typeOf(step) !== 'draw') return null;
  const mode = settings?.mode ?? 'classic';
  if (mode === 'mystery') return MYSTERY[(round * 3 + step) % MYSTERY.length];
  return TWISTS[mode] ? mode : null;
}

export function startRound(meta, players, now) {
  const order = Object.keys(players)
    .filter((id) => players[id].online)
    .sort((a, b) => players[a].joined - players[b].joined || (a < b ? -1 : 1))
    .slice(0, MAX_PLAYERS);
  if (order.length < MIN_PLAYERS) return undefined;
  const roster = Object.fromEntries(order.map((id) => [id, { name: players[id].name, face: players[id].face }]));
  const teams = meta.settings?.teams === 'two' ? Object.fromEntries(order.map((id, i) => [id, i % 2])) : null;
  return {
    ...meta, teams, phase: 'play', round: (meta.round ?? 0) + 1, step: 0, order, roster,
    turns: turnsFor(order.length), deadline: deadlineFor(meta.settings.pace, 0, now), reveal: null,
  };
}

// Each of these returns the next state, or undefined when someone else already made the move.
// Every phone can safely call them at once, so the game never depends on the host's phone.
export function nextStep(meta, round, step, now) {
  if (!meta || meta.phase !== 'play' || meta.round !== round || meta.step !== step) return undefined;
  if (step < meta.turns) {
    return { ...meta, step: step + 1, deadline: deadlineFor(meta.settings.pace, step + 1, now) };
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
