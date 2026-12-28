// A "club" is the long memory of a group: finished games and saved strips that outlive the room.
// This file is pure (no DOM, no network) so it can be unit tested.
import * as G from './game.js';
import { PACKS } from './prompts.js';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const newClubId = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => LETTERS[b % 36]).join('');
export const isClubId = (id) => /^[a-z0-9]{20}$/.test(id ?? '');
export const monthOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const monthName = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' });
export const gameKey = (meta) => `g${meta.started ?? 0}-${meta.round}`;

const person = (meta, id) => ({ name: meta.roster?.[id]?.name ?? 'Someone', face: meta.roster?.[id]?.face ?? 0 });

// What is remembered about a finished chain round. entries is entries/{round}, votes is votes/{round}.
export function chainRecord(meta, entries, votes, at) {
  const n = meta.order.length;
  const people = Object.fromEntries(meta.order.map((id) => [id, { ...person(meta, id), pts: 0, draw: 0, guess: 0 }]));
  const stickers = meta.order.map(() => 0);
  for (const [chain, byVoter] of Object.entries(votes ?? {})) {
    for (const [voter, step] of Object.entries(byVoter ?? {})) {
      const author = meta.order[G.authorOf(Number(chain), step, n)];
      if (!author || author === voter || !(step > 0)) continue;
      people[author].pts++;
      people[author][G.typeOf(step)]++;
      stickers[Number(chain)]++;
    }
  }
  const strips = meta.order.map((id, chain) => {
    const pages = entries?.[chain] ?? {};
    const first = pages[0]?.missing ? '' : pages[0]?.text ?? '';
    const last = pages[meta.turns]?.missing ? '' : pages[meta.turns]?.text ?? '';
    return { owner: person(meta, id).name, first, last, st: stickers[chain] };
  });
  return { at, kind: 'chain', people, strips };
}

export function duelRecord(meta, at) {
  const d = meta.duel;
  const people = Object.fromEntries(meta.order.map((id) => [id, person(meta, id)]));
  return { at, kind: 'duel', people, score: d.score, solved: (d.history ?? []).filter((p) => p.status === 'solved').length, turns: d.turns };
}

// A strip as it is kept in the Hall of Fame.
export function fameRecord(meta, chain, pages, at) {
  const n = meta.order.length;
  const list = Array.from({ length: meta.turns + 1 }, (_, step) => {
    const e = pages?.[step] ?? { missing: true };
    return { by: person(meta, meta.order[G.authorOf(chain, step, n)]).name, type: G.typeOf(step), ...(e.missing ? { missing: true } : e.art !== undefined ? { art: e.art } : { text: e.text ?? '' }) };
  });
  return { at, title: `${person(meta, meta.order[chain]).name}'s strip`, pages: JSON.stringify(list) };
}
export const famePages = (record) => { try { const v = JSON.parse(record?.pages); return Array.isArray(v) ? v : []; } catch { return []; } };
export const fameKey = (meta, chain) => `${gameKey(meta)}-c${chain}`;

// ---------- daily doodle ----------
export const dayOf = (at) => { const d = new Date(at); return `${monthOf(at)}-${String(d.getDate()).padStart(2, '0')}`; };
// Everyone gets the same phrase on the same date, with no server needed.
export const dailyPrompt = (day) => {
  let n = 0;
  for (const c of day) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  const list = PACKS.family.phrases;
  return list[n % list.length];
};
// votes: { voterId: artistId }. Votes for yourself or for someone who did not draw do not count.
export function dailyTally(entries, votes) {
  const counts = {};
  for (const [voter, pick] of Object.entries(votes ?? {})) if (voter !== pick && entries?.[pick]) counts[pick] = (counts[pick] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  return { counts, top: max ? Object.keys(counts).filter((id) => counts[id] === max) : [] };
}

// Running totals over a list of game records.
export function table(games) {
  const rows = new Map();
  const duos = new Map();
  for (const g of games) {
    if (g.kind === 'duel') {
      const ids = Object.keys(g.people ?? {}).sort();
      const key = ids.join();
      const best = duos.get(key);
      if (!best || g.score > best.score) duos.set(key, { names: ids.map((id) => g.people[id].name), score: g.score });
      continue;
    }
    const top = Math.max(0, ...Object.values(g.people ?? {}).map((p) => p.pts ?? 0));
    for (const [id, p] of Object.entries(g.people ?? {})) {
      const r = rows.get(id) ?? { id, pts: 0, wins: 0, rounds: 0, draw: 0, guess: 0 };
      r.name = p.name; r.face = p.face;
      r.pts += p.pts ?? 0; r.draw += p.draw ?? 0; r.guess += p.guess ?? 0;
      r.wins += top > 0 && p.pts === top ? 1 : 0;
      r.rounds += 1;
      rows.set(id, r);
    }
  }
  return {
    rows: [...rows.values()].sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.name.localeCompare(b.name)),
    duos: [...duos.values()].sort((a, b) => b.score - a.score),
  };
}

export const listOf = (node) => Object.entries(node ?? {}).map(([key, v]) => ({ key, ...v })).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));

// The end-of-night show: everything played in the last eight hours.
export function finale(games, now) {
  const tonight = games.filter((g) => now - g.at < 8 * 3600000);
  const t = table(tonight);
  const best = (key) => {
    const max = Math.max(0, ...t.rows.map((r) => r[key]));
    return max ? { names: t.rows.filter((r) => r[key] === max).map((r) => r.name), count: max } : null;
  };
  const strips = tonight.flatMap((g) => g.strips ?? []).filter((s) => s.first && s.last);
  const top = strips.filter((s) => s.st > 0).sort((a, b) => b.st - a.st)[0] ?? null;
  const wrecks = strips.filter((s) => !G.survived(s.first, s.last));
  const wreck = wrecks.sort((a, b) => b.st - a.st || b.last.length - a.last.length).find((s) => s !== top) ?? wrecks[0] ?? null;
  return { rounds: tonight.length, champion: best('pts'), artist: best('draw'), guesser: best('guess'), top, wreck, duo: t.duos[0] ?? null, rows: t.rows };
}

// Old phrases and wild final guesses, to be dealt again as prompts.
export function insideJokes(games, rand = Math.random, count = 20) {
  const pool = [...new Set(games.flatMap((g) => (g.strips ?? []).flatMap((s) => [s.st > 0 ? s.first : '', G.survived(s.first, s.last) ? '' : s.last]))
    .map((t) => String(t ?? '').trim()).filter((t) => t.length >= 4 && t.length <= 60))];
  const out = [];
  while (pool.length && out.length < count) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
