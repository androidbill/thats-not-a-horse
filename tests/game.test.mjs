import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';
import { PACKS, pickPhrases } from '../js/prompts.js';
import { encode, decode } from '../js/pad.js';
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
  assert.equal(G.cleanCode(' bc-d f '), 'BCDF');
  assert.match(G.makeCode(), /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
});

test('phrases are unique, short enough and dealt without repeats', () => {
  const all = Object.values(PACKS).flatMap((p) => p.phrases);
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
