// Checks database.rules.json against the real Firebase emulators:
//   firebase emulators:exec --project demo-horse "node --test tests/rules.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';

const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo';
const DB = 'http://127.0.0.1:9000';
const NS = 'demo-horse-default-rtdb';
const signUp = async () => {
  const r = await (await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  return { uid: r.localId, token: r.idToken };
};
const call = async (who, method, path, body, extra = '') => {
  const auth = who === 'admin' ? '' : who ? `&auth=${who.token}` : '';
  const r = await fetch(`${DB}/${path}.json?ns=${NS}${auth}${extra}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: who === 'admin' ? { authorization: 'Bearer owner' } : {},
  });
  return { ok: r.ok, status: r.status, data: await r.json() };
};
const yes = async (p, why) => { const r = await p; assert.ok(r.ok, `${why}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (p, why) => { const r = await p; assert.ok(!r.ok, `should be refused: ${why}`); assert.match(JSON.stringify(r.data), /denied|validate/i, why); };
const now = { '.sv': 'timestamp' };
const person = (name) => ({ name, face: 1, joined: 1, online: true });
const meta = (host) => ({ host, phase: 'lobby', round: 0, settings: { pack: 'family', pace: 'normal' } });
const create = (who, code) => call(who, 'PATCH', '', {
  [`index/${code}`]: now, [`rooms/${code}/meta`]: meta(who.uid), [`rooms/${code}/players/${who.uid}`]: person('Host'),
});

test('database rules', async () => {
  const [host, guest, outsider] = await Promise.all([signUp(), signUp(), signUp()]);
  await yes(call('admin', 'PUT', '', null), 'reset');

  // Creating and joining
  await no(call(null, 'PATCH', '', { 'rooms/BCDF/meta': meta('x') }), 'signed-out create');
  await no(call(host, 'PUT', 'rooms/BCDF/meta', meta(host.uid)), 'room without an index entry');
  await yes(create(host, 'BCDF'), 'create room');
  await no(create(outsider, 'BCDF'), 'taking over an existing code');
  await no(create(host, 'abcd'), 'bad room code');
  await yes(call(guest, 'GET', 'rooms/BCDF/meta'), 'look up a room to join');
  await yes(call(guest, 'PUT', `rooms/BCDF/players/${guest.uid}`, person('Guest')), 'join');
  await no(call(guest, 'PUT', `rooms/ZZZZ/players/${guest.uid}`, person('Guest')), 'join a room that does not exist');
  await no(call(guest, 'PUT', `rooms/BCDF/players/${guest.uid}/name`, 'x'.repeat(40)), 'huge name');
  await no(call(outsider, 'PUT', `rooms/BCDF/players/${guest.uid}`, person('Fake')), 'editing someone else');

  // Reading
  await no(call(outsider, 'GET', 'rooms'), 'list all rooms');
  await no(call(outsider, 'GET', 'index'), 'list all codes');
  await no(call(outsider, 'GET', 'rooms/BCDF/entries'), 'non-member reading pages');
  await no(call(outsider, 'PUT', 'rooms/BCDF/meta', meta(outsider.uid)), 'non-member changing the game');
  await no(call(outsider, 'DELETE', 'rooms/BCDF'), 'non-member deleting a fresh room');

  // A TV screen: watches only
  await no(call(outsider, 'PUT', 'rooms/ZZZZ/tvs/' + outsider.uid, true), 'a TV for a room that does not exist');
  await no(call(outsider, 'PUT', `rooms/BCDF/tvs/${guest.uid}`, true), 'registering a TV as someone else');
  await no(call(outsider, 'PUT', `rooms/BCDF/tvs/${outsider.uid}`, 'yes'), 'a TV that is not true');
  await yes(call(outsider, 'PUT', `rooms/BCDF/tvs/${outsider.uid}`, true), 'register a TV');
  await yes(call(outsider, 'GET', 'rooms/BCDF/entries'), 'a TV reading pages');
  await yes(call(outsider, 'GET', 'rooms/BCDF/votes'), 'a TV reading stickers');
  await no(call(outsider, 'PUT', `rooms/BCDF/votes/1/0/${outsider.uid}`, 1), 'a TV giving a sticker');
  await no(call(outsider, 'PUT', 'rooms/BCDF/entries/1/3/0', { by: outsider.uid, type: 'phrase', text: 'x' }), 'a TV writing a page');
  await no(call(outsider, 'PUT', 'rooms/BCDF/meta', meta(outsider.uid)), 'a TV changing the game');
  await yes(call(outsider, 'DELETE', `rooms/BCDF/tvs/${outsider.uid}`), 'switch the TV off');
  await no(call(outsider, 'GET', 'rooms/BCDF/entries'), 'reading pages after the TV is off');

  // Playing
  const page = (who, extra = {}) => ({ by: who.uid, type: 'phrase', text: 'A test', ...extra });
  await yes(call(host, 'PATCH', '', { 'rooms/BCDF/entries/1/0/0': page(host), [`rooms/BCDF/done/1/0/${host.uid}`]: true }), 'hand in a page');
  await no(call(host, 'PUT', 'rooms/BCDF/entries/1/0/0', page(host, { text: 'Changed' })), 'changing a page later');
  await no(call(guest, 'PUT', 'rooms/BCDF/entries/1/1/0', page(host)), 'forging a page');
  await yes(call(guest, 'PUT', 'rooms/BCDF/entries/1/1/0', page(host, { missing: true })), 'filling in for a missing player');
  await no(call(guest, 'PUT', 'rooms/BCDF/entries/1/2/1', { by: guest.uid, type: 'draw', art: 'x'.repeat(120001) }), 'oversized drawing');
  await yes(call(guest, 'PUT', `rooms/BCDF/votes/1/0/${guest.uid}`, 1), 'vote');
  await no(call(guest, 'PUT', `rooms/BCDF/votes/1/0/${host.uid}`, 1), 'voting for someone else');
  await yes(call(guest, 'PUT', `rooms/BCDF/votes/1/0/${guest.uid}`, 12), 'a sticker for page 12 of a big room');
  await no(call(guest, 'PUT', `rooms/BCDF/votes/1/0/${guest.uid}`, 13), 'a sticker for a page that cannot exist');
  await yes(call(guest, 'PUT', `rooms/BCDF/votes/1/0/${guest.uid}`, 1), 'vote again');
  await yes(call(guest, 'PUT', `rooms/BCDF/fx/${guest.uid}`, { e: 1, n: 5 }), 'reaction');
  await yes(call(guest, 'PUT', `rooms/BCDF/fav/1/${guest.uid}`, 0), 'pick a favourite strip');
  await yes(call(guest, 'PUT', `rooms/BCDF/fav/1/${guest.uid}`, 11), 'change the favourite');
  await no(call(guest, 'PUT', `rooms/BCDF/fav/1/${guest.uid}`, 12), 'a favourite strip that cannot exist');
  await no(call(guest, 'PUT', `rooms/BCDF/fav/1/${host.uid}`, 0), 'picking a favourite for someone else');
  await no(call(outsider, 'PUT', `rooms/BCDF/fav/1/${outsider.uid}`, 0), 'a non-player picking a favourite');
  await yes(call(guest, 'GET', 'rooms/BCDF/fav'), 'read the favourites');
  await yes(call(host, 'PATCH', '', { 'rooms/BCDF/entries': null, 'rooms/BCDF/done': null, 'rooms/BCDF/votes': null, 'rooms/BCDF/fav': null }), 'clear the last round');

  // Pictionary duel
  await yes(call(host, 'PUT', 'rooms/BCDF/meta/duel', { drawer: host.uid, turn: 0 }), 'start a duel turn');
  await yes(call(host, 'PUT', 'rooms/BCDF/duel/live', { turn: 0, art: '0,1:1,1,5,5' }), 'drawer streams the drawing');
  await no(call(guest, 'PUT', 'rooms/BCDF/duel/live', { turn: 0, art: '0,1:1,1,5,5' }), 'guesser drawing for the drawer');
  await no(call(host, 'PUT', 'rooms/BCDF/duel/live', { turn: 0, art: 'x'.repeat(120001) }), 'oversized live drawing');
  await yes(call(host, 'PUT', 'rooms/BCDF/duel/hint', { turn: 0, mask: '_ _ _' }), 'drawer sets a hint');
  await no(call(guest, 'PUT', 'rooms/BCDF/duel/hint', { turn: 0, mask: 'cat' }), 'guesser writing the hint');
  await yes(call(guest, 'PUT', 'rooms/BCDF/duel/guesses/0/g1', { by: guest.uid, text: 'a cow' }), 'send a guess');
  await no(call(guest, 'PUT', 'rooms/BCDF/duel/guesses/0/g2', { by: host.uid, text: 'a cow' }), 'guess in someone elses name');
  await no(call(guest, 'PUT', 'rooms/BCDF/duel/guesses/0/g1', { by: guest.uid, text: 'edited' }), 'editing a sent guess');
  await no(call(outsider, 'PUT', 'rooms/BCDF/duel/guesses/0/g3', { by: outsider.uid, text: 'hi' }), 'a non-player guessing');
  await yes(call(guest, 'GET', 'rooms/BCDF/duel'), 'read the duel');
  await no(call(outsider, 'GET', 'rooms/BCDF/duel'), 'a stranger reading the duel');
  await yes(call(host, 'PATCH', '', { 'rooms/BCDF/duel': null, 'rooms/BCDF/meta/duel': null }), 'clear the duel');

  // Sabotage cards
  await yes(call(guest, 'PUT', `rooms/BCDF/sabotage/1/${guest.uid}`, { to: host.uid, card: 'tiny', step: 1 }), 'play a card');
  await no(call(guest, 'PUT', `rooms/BCDF/sabotage/1/${guest.uid}`, { to: host.uid, card: 'mono', step: 1 }), 'a second card in one round');
  await no(call(host, 'PUT', `rooms/BCDF/sabotage/1/${host.uid}`, { to: guest.uid, card: 'nuke', step: 1 }), 'a card that does not exist');
  await yes(call(host, 'PATCH', '', { 'rooms/BCDF/sabotage': null }), 'clear the cards');

  // The group's long memory
  const c = 'clubs/abcdefghij0123456789';
  await yes(call(guest, 'PUT', `${c}/games/g1-1`, { at: 1, kind: 'chain', people: { x: { name: 'A' } } }), 'record a game');
  await no(call(host, 'PUT', `${c}/games/g1-1`, { at: 2, kind: 'chain', people: { x: { name: 'B' } } }), 'rewriting history');
  await yes(call(guest, 'PUT', `${c}/fame/g1-1-c0`, { at: 1, title: "A's strip", pages: '[]' }), 'keep a strip');
  await no(call(host, 'PUT', `${c}/fame/g1-1-c0`, { at: 1, title: 'x', pages: '[]' }), 'overwriting a kept strip');
  await yes(call(outsider, 'GET', `${c}/fame`), 'anyone holding the secret id can read');
  await no(call(outsider, 'GET', 'clubs'), 'listing every group');
  await no(call(outsider, 'GET', 'clubs/short'), 'a guessable id');
  await yes(call(host, 'DELETE', `${c}/fame/g1-1-c0`), 'remove a strip');
  await yes(call(guest, 'PUT', `${c}/daily/2026-12-27/${guest.uid}`, { name: 'B', face: 1, art: '0,1:1,1' }), 'daily doodle');
  await no(call(guest, 'PUT', `${c}/daily/2026-12-27/${host.uid}`, { name: 'B', face: 1, art: 'x' }), 'drawing as someone else');
  await yes(call(guest, 'PUT', `${c}/dvote/2026-12-27/${guest.uid}`, host.uid), 'daily vote');
  await no(call(guest, 'PUT', `${c}/dvote/2026-12-27/${host.uid}`, guest.uid), 'voting as someone else');

  // Renaming
  await yes(call(host, 'PUT', `rooms/BCDF/players/${guest.uid}/name`, 'Renamed'), 'host renaming a guest');
  await no(call(guest, 'PUT', `rooms/BCDF/players/${host.uid}/name`, 'Nope'), 'guest renaming the host');
  await no(call(host, 'PUT', `rooms/BCDF/players/${guest.uid}/name`, 'x'.repeat(17)), 'a name that is too long');
  await no(call(host, 'PUT', 'rooms/BCDF/players/nobody/name', 'Ghost'), 'naming someone who is not there');
  await no(call(host, 'PUT', `rooms/BCDF/players/${guest.uid}/face`, 3), 'host changing a face');

  // Five-letter word codes
  await yes(create(host, 'HORSE'), 'a room named with a word');
  await no(create(host, 'HORSES'), 'a code that is too long');
  await no(create(host, 'ABCD'), 'a four-letter code with vowels');

  // Leaving and removing
  await no(call(guest, 'DELETE', `rooms/BCDF/players/${host.uid}`), 'guest removing the host');
  await yes(call(host, 'DELETE', `rooms/BCDF/players/${guest.uid}`), 'host removing a guest');
  await no(call(guest, 'PUT', `rooms/BCDF/players/${guest.uid}/online`, true), 'removed phone reappearing on reconnect');
  await yes(call(host, 'PATCH', '', { 'rooms/BCDF': null, 'index/BCDF': null }), 'last player closing the room');

  // Day-old rooms can be cleared by anyone
  await yes(create(host, 'GHJK'), 'second room');
  await yes(call(host, 'PUT', 'days/100/t', now), 'open a day');
  await no(call(host, 'PUT', 'days/100/t', now), 'reopening a day');
  await yes(call(host, 'PUT', 'days/100/codes/GHJK', true), 'file a code');
  await no(call(outsider, 'PUT', 'days/100/codes/GHJK', true), 'filing a room you are not in');
  await no(call(outsider, 'GET', 'days/100'), 'listing recent codes');
  await no(call(outsider, 'DELETE', 'days/100'), 'clearing a recent day');
  const old = Date.now() - 3 * 86400000;
  await yes(call('admin', 'PATCH', '', { 'days/100/t': old, 'index/GHJK': old }), 'age it');
  assert.deepEqual((await yes(call(outsider, 'GET', 'days/100'), 'find old rooms')).codes, { GHJK: true });
  await yes(call(outsider, 'DELETE', 'rooms/GHJK'), 'clear old room');
  await yes(call(outsider, 'DELETE', 'index/GHJK'), 'clear old code');
  await yes(call(outsider, 'DELETE', 'days/100'), 'clear old day');
});
