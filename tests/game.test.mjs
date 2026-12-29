import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';
import * as C from '../js/club.js';
import { WORDS } from '../js/words.js';
import { PACKS, pickPhrases, cleanCustom } from '../js/prompts.js';
import { encode, decode, INKS, ERASER, INK_ORDER } from '../js/pad.js';
import { qrMatrix } from '../js/qr.js';

const people = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`u${i}`, { name: `P${i}`, face: i, joined: i, online: true }]));
const lobby = { host: 'u0', phase: 'lobby', round: 0, settings: { pack: 'family', pace: 'normal' } };

test('every group size passes strips fairly', () => {
  for (let n = G.MIN_PLAYERS; n <= G.MAX_PLAYERS; n++) {
    const turns = G.turnsFor(n);
    assert.equal(G.typeOf(turns), 'guess', `${n} players must end on a guess`);
    for (let step = 0; step <= turns; step++) {
      const chains = new Set();
      for (let p = 0; p < n; p++) {
        const c = G.chainFor(p, step, n);
        assert.equal(G.authorOf(c, step, n), p);
        chains.add(c);
      }
      assert.equal(chains.size, n, 'each strip is with exactly one player');
    }
    for (let c = 0; c < n; c++) {
      const hands = Array.from({ length: turns }, (_, i) => G.authorOf(c, i + 1, n));
      assert.equal(new Set(hands).size, turns, 'nobody gets the same strip twice');
      assert.ok(hands.slice(1).every((p) => p !== c), 'nobody guesses or redraws their own strip');
    }
  }
});

test('a whole round moves phrase to reveal to scores, and repeat calls do nothing', () => {
  let m = G.startRound(lobby, people(4), 1000);
  assert.equal(m.deadline, 46000);
  for (let step = 0; step <= m.turns; step++) {
    assert.equal(G.nextStep(m, 1, step + 1, 0), undefined);
    const next = G.nextStep(m, 1, step, 0);
    assert.equal(G.nextStep(next, 1, step, 0), undefined, 'a second phone cannot skip a turn');
    m = next;
  }
  assert.equal(m.phase, 'reveal');
  const votes = { 0: { u0: 2, u1: 1, u2: 1 } };
  let pages = 0;
  while (m.phase === 'reveal') {
    const { chain, shown } = m.reveal;
    const next = G.nextReveal(m, 1, chain, shown, votes);
    assert.equal(G.nextReveal(next, 1, chain, shown, votes), undefined);
    m = next;
    pages++;
  }
  assert.equal(pages, 4 * 5);
  assert.deepEqual(m.totals, { u0: 2, u1: 1 });
});

test('rounds need 3 online players and skip people who are away', () => {
  assert.equal(G.startRound(lobby, people(2), 0), undefined);
  const p = people(4);
  p.u1.online = false;
  assert.deepEqual(G.startRound(lobby, p, 0).order, ['u0', 'u2', 'u3']);
});

test('votes for your own page do not count', () => {
  assert.deepEqual(G.tally({ 0: { u0: 1 } }, ['u0', 'u1', 'u2', 'u3']), {});
});

test('small text helpers', () => {
  assert.ok(G.survived('A penguin late for work', 'penguin late for work!'));
  assert.ok(!G.survived('', ''));
  assert.equal(G.uniqueName('Sam', ['sam', 'Sam 2']), 'Sam 3');
  assert.ok(G.uniqueName('ABCDEFGHIJKLMN', ['ABCDEFGHIJKLMN']).length <= 14);
  assert.equal(G.cleanCode(' ho-r se! '), 'HORSE');
  assert.ok(G.isCode('HORSE') && G.isCode('BCDF') && !G.isCode('HOR') && !G.isCode('ABCD'));
  assert.ok(G.isCode(G.makeCode()) && G.makeCode().length === 5);
  assert.ok(WORDS.length > 1500 && WORDS.every((w) => /^[a-z]{5}$/.test(w)) && new Set(WORDS).size === WORDS.length);
});

test('phrases are unique, short enough and dealt without repeats', () => {
  const all = Object.entries(PACKS).filter(([id]) => id !== 'mix').flatMap(([, p]) => p.phrases); // the mix reuses the others
  assert.equal(new Set(all.map((p) => p.toLowerCase())).size, all.length);
  assert.ok(all.every((p) => p.length <= 60));
  const seen = new Set();
  for (let i = 0; i < 20; i++) for (const p of pickPhrases('adult', 3, seen)) { assert.ok(!seen.has(p)); seen.add(p); }
  assert.equal(pickPhrases('adult', 3, new Set(PACKS.adult.phrases)).length, 3);
});

test('drawings survive the trip and junk is ignored', () => {
  const art = [[0, 1, [10, 10, 20, 35, 0, 1000]], [9, 2, [500, 500]]];
  assert.deepEqual(decode(encode(art)), art);
  for (const junk of [null, 5, '', 'x', '99,0:1,2', '0,0:1', '0,0:1,NaN', '<img>', {}]) assert.deepEqual(decode(junk), []);
});

test('QR sizes fit the link length', () => {
  assert.equal(qrMatrix('https://example.github.io/thats-not-a-horse/?r=BCDF').length, 29);
  assert.equal(qrMatrix('x'.repeat(107)), null);
});

test('the mix pack, custom phrases and twists', () => {
  assert.equal(PACKS.mix.phrases.length, Object.entries(PACKS).filter(([id, p]) => id !== 'mix' && p.group === 'Family').reduce((n, [, p]) => n + p.phrases.length, 0));
  assert.ok(!PACKS.mix.phrases.some((p) => PACKS.adult.phrases.includes(p)));
  assert.deepEqual(cleanCustom('  one  \n\n two   words \n' + 'x'.repeat(80)), ['one', 'two words', 'x'.repeat(60)]);
  assert.equal(cleanCustom(Array.from({ length: 30 }, (_, i) => `p${i}`).join('\n')).length, 20);
  assert.ok(pickPhrases('family', 3, new Set(), Math.random, 'Only mine').includes('Only mine'));
  assert.equal(new Set(pickPhrases('mix', 3, new Set(), Math.random, '')).size, 3);
  assert.equal(G.twistFor({ mode: 'classic' }, 1, 1), null);
  assert.equal(G.twistFor({ mode: 'blind' }, 1, 1), 'blind');
  assert.equal(G.twistFor({ mode: 'blind' }, 1, 0), null); // step 0 is the phrase, not a drawing
  assert.equal(G.twistFor(undefined, 1, 1), null);
  const seen = new Set(Array.from({ length: 12 }, (_, r) => G.twistFor({ mode: 'mystery' }, r, 1)));
  assert.ok(seen.size > 1 && [...seen].every((t) => t in G.TWISTS));
  assert.ok(G.PACE.blitz.draw < G.PACE.quick.draw);
});

test('fill strokes and the new colours survive the trip', () => {
  const art = [[10, 1, [100, 100, 150, 150]], [3, 3, [420, 380]], [9, 2, [500, 500]]];
  assert.deepEqual(decode(encode(art)), art);
  assert.deepEqual(decode('99,0:1,2'), []);   // unknown colour
  assert.deepEqual(decode('0,7:1,2'), []);    // unknown pen size
  assert.equal(INKS[ERASER][0], 'Eraser');    // the eraser keeps its place so saved pictures still read the same
  assert.equal(INK_ORDER.at(-1), ERASER);
  assert.equal(new Set(INK_ORDER).size, INKS.length);
});

test('awards go to the right people', () => {
  const order = ['a', 'b', 'c', 'd'];
  // chain 0: step 1 is drawn by authorOf(0, 1), step 2 guessed by authorOf(0, 2)
  const drawer = order[G.authorOf(0, 1, 4)];
  const guesser = order[G.authorOf(0, 2, 4)];
  const [v1, v2, v3] = order.filter((p) => p !== drawer && p !== guesser);
  const votes = { 0: { [v1]: 1, [v2]: 1, [v3]: 2 } };
  const w = G.awards(votes, order);
  assert.deepEqual(w.artist, { ids: [drawer], count: 2 });
  assert.deepEqual(w.guesser, { ids: [guesser], count: 1 });
  assert.deepEqual(w.strip, { owners: ['a'], count: 3 });
  // nobody votes for themselves, and an empty round gives no awards
  assert.deepEqual(G.awards({ 0: { [drawer]: 1 } }, order), { artist: null, guesser: null, strip: null });
  assert.deepEqual(G.awards(undefined, order), { artist: null, guesser: null, strip: null });
});

test('panic pace shrinks, teams add up, favourites ignore your own strip', () => {
  assert.equal(G.secondsFor('normal', 1), 80);
  assert.equal(G.secondsFor('relaxed', 1), 0);
  const draws = [1, 3, 5, 7].map((s) => G.secondsFor('panic', s));
  assert.deepEqual(draws, [...draws].sort((a, b) => b - a));
  assert.ok(draws[3] < draws[0] && draws.every((d) => d >= 8));
  assert.ok(G.secondsFor('panic', 8) >= 8 && G.secondsFor('panic', 0) === 20);
  assert.equal(G.deadlineFor('panic', 3, 1000), 1000 + G.secondsFor('panic', 3) * 1000);

  const players = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, i) => [id, { name: id, face: 0, joined: i, online: true }]));
  const solo = G.startRound({ settings: { pace: 'normal' } }, players, 0);
  assert.equal(solo.teams, null);
  const two = G.startRound({ settings: { pace: 'normal', teams: 'two' } }, players, 0);
  assert.deepEqual(two.teams, { a: 0, b: 1, c: 0, d: 1 });
  // a vote is { voter: stepVoted } per chain; stickers go to the page's author
  const votes = { 0: { b: 1, c: 1 }, 1: { a: 2 } };
  const meta = { ...two, phase: 'reveal', reveal: { chain: 3, shown: two.turns } };
  const end = G.nextReveal(meta, 1, 3, two.turns, votes);
  assert.equal(end.phase, 'scores');
  const sum = Object.values(end.teamTotals).reduce((x, y) => x + y, 0);
  assert.equal(sum, Object.values(end.totals).reduce((x, y) => x + y, 0));
  assert.equal(G.nextReveal({ ...meta, teams: null }, 1, 3, two.turns, votes).teamTotals, undefined);

  const order = ['a', 'b', 'c', 'd'];
  const fav = G.favourites({ a: 0, b: 0, c: 1, d: 1, z: 2, x: 9 }, order);
  assert.deepEqual(fav.counts, { 0: 1, 1: 2 }); // a voting for own strip, a stranger and a bad chain are ignored
  assert.deepEqual(fav.top, [1]);
  assert.deepEqual(G.favourites(undefined, order), { counts: {}, max: 0, top: [] });
});

test('duel: needs exactly two, scores faster guesses higher, alternates drawers and ends', () => {
  const players = { a: { name: 'A', face: 0, joined: 1, online: true }, b: { name: 'B', face: 0, joined: 2, online: true } };
  const meta = { host: 'a', phase: 'lobby', round: 0, settings: { pace: 'normal' } };
  assert.equal(G.startDuel(meta, { ...players, c: { name: 'C', face: 0, joined: 3, online: true } }, 0), undefined);
  assert.equal(G.startDuel(meta, { a: players.a }, 0), undefined);
  let m = G.startDuel(meta, players, 1000);
  assert.equal(m.phase, 'duel');
  delete m.duel.history; // Firebase does not keep empty lists
  assert.equal(m.duel.drawer, 'a');
  assert.equal(m.duel.deadline, 1000 + 80000);
  assert.equal(G.duelEnd(m, 0, 1000 + 79000), undefined, 'not out of time yet');
  const fast = G.duelSolve(m, 0, 1000 + 8000);
  const slow = G.duelSolve(m, 0, 1000 + 78000);
  assert.ok(fast.duel.points > slow.duel.points);
  assert.equal(G.duelSolve(fast, 0, 9999), undefined, 'a turn only scores once');
  assert.equal(G.duelNext(fast, 0, fast.duel.nextAt - 1), undefined, 'results stay up a moment');
  m = G.duelAnswer(fast, 0, 'a cow');
  m = G.duelNext(m, 0, fast.duel.nextAt);
  assert.equal(m.duel.drawer, 'b');
  assert.equal(m.duel.score, fast.duel.points);
  assert.equal(m.duel.history[0].answer, 'a cow');
  for (let t = 1; t < G.DUEL_TURNS; t++) {
    m = G.duelEnd(m, t, m.duel.deadline + 1);
    m = G.duelNext(m, t, m.duel.nextAt);
  }
  assert.equal(m.phase, 'duelend');
  assert.equal(m.duel.history.length, G.DUEL_TURNS);
  assert.equal(G.duelEnd({ ...m, phase: 'duel' }, 3, 0, 'pass'), undefined);
});

test('duel: forgiving guesses and hints', () => {
  assert.ok(G.closeEnough('FireTruck!', 'a fire truck'));
  assert.ok(G.closeEnough('fire trick', 'fire truck'));
  assert.ok(!G.closeEnough('cat', 'car'));
  assert.ok(!G.closeEnough('', 'cat'));
  assert.equal(G.maskFor('big cat', 0), '_ _ _   _ _ _');
  assert.equal(G.maskFor('big cat', 1), 'b _ _   c _ _');
  assert.ok(G.duelSeconds('panic', 5) < G.duelSeconds('panic', 0));
  assert.equal(G.duelSeconds('relaxed', 2), 0);
});

test('club: a round is remembered, and tables and the finale add up', () => {
  let m = G.startRound(lobby, people(4), 5000);
  const entries = Object.fromEntries(m.order.map((_, c) => [c, { 0: { type: 'phrase', text: `start ${c}` }, 1: { type: 'draw', art: '0,1:1,1' }, [m.turns]: { type: 'guess', text: c ? `end ${c}` : 'start 0' } }]));
  const votes = { 0: { u1: 1 }, 1: { u0: 1, u2: 1 } };
  const rec = C.chainRecord(m, entries, votes, 6000);
  assert.equal(rec.strips[1].st, 2);
  assert.equal(Object.values(rec.people).reduce((n, p) => n + p.pts, 0), 3);
  assert.equal(C.table([rec, rec]).rows[0].pts, 4);
  const f = C.finale([rec], 7000);
  assert.equal(f.rounds, 1);
  assert.equal(f.top.first, 'start 1');
  assert.notEqual(f.wreck.first, 'start 0', 'a strip that survived is not a trainwreck');
  assert.equal(C.finale([rec], 6000 + 9 * 3600000).rounds, 0);
  assert.equal(C.famePages(C.fameRecord(m, 0, entries[0], 1)).length, m.turns + 1);
  assert.ok(C.insideJokes([rec]).includes('end 1'));
  assert.ok(C.isClubId(C.newClubId()));
});

test('surprise rounds appear on some drawing turns and a speed round is short', () => {
  const on = { pace: 'normal', mode: 'classic', surprise: 'on' };
  assert.equal(G.twistFor(on, 1, 1), 'oneline');
  assert.equal(G.twistFor(on, 1, 3), null);
  assert.equal(G.twistFor(on, 1, 5), 'speed');
  assert.equal(G.turnSeconds(on, 1, 5), 15);
  assert.equal(G.twistFor({ ...on, pace: 'relaxed' }, 1, 5), 'offhand');
  assert.equal(G.twistFor({ ...on, mode: 'blind' }, 1, 1), 'blind');
  assert.equal(G.twistFor({ pace: 'normal' }, 1, 1), null);
});

test('daily doodle: same phrase all day, and only fair votes count', () => {
  assert.equal(C.dailyPrompt('2026-12-27'), C.dailyPrompt('2026-12-27'));
  assert.notEqual(C.dailyPrompt('2026-12-27'), C.dailyPrompt('2026-12-28'));
  const t = C.dailyTally({ a: {}, b: {} }, { a: 'a', b: 'a', c: 'a', d: 'zz' });
  assert.deepEqual(t.counts, { a: 2 });
  assert.deepEqual(t.top, ['a']);
});
