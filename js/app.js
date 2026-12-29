import { firebaseConfig } from './config.js';
import * as G from './game.js';
import { PACKS, pickPhrases, cleanCustom } from './prompts.js';
import { stripImage, sendImage } from './share.js';
import { qrMatrix } from './qr.js';
import { createPad, decode, paint, replay, INKS, INK_ORDER, PEN_SIZES, TOOLS, ERASER } from './pad.js';
import { h, s, real, face, randomFace, HATS, withExtra } from './dom.js';
import { logo, mascot } from './logo.js';
import { VERSION } from './version.js';
import * as C from './club.js';
import { settings as prefs, setSetting, applyTheme, THEMES, EARNED, sfx, buzz, confetti, funName } from './fx.js';

const query = new URLSearchParams(location.search);
const dev = ['localhost', '127.0.0.1'].includes(location.hostname);
const slot = dev ? query.get('p') : null; // lets dev/table.html run several phones on one page
const boxKey = (k) => `not-a-horse:${slot ?? ''}:${k}`;
const box = {
  get(k, fallback = null) { try { return JSON.parse(localStorage.getItem(boxKey(k))) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(boxKey(k), JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  del(k) { try { localStorage.removeItem(boxKey(k)); } catch { /* storage blocked */ } },
};

const GRACE = 5000; // after the timer ends, before others fill in for a missing player
const AWAY = 30000; // offline this long and the strips move on without you
const HOST_AWAY = 10000;
const REACTIONS = ['😂', '😮', '👏', '❤️', '💀'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let db;
let S = {};
let screen = { key: null };
let dailyOpen = false; // the daily doodle is a page of its own, outside any room
let dailyRun = 0;
let installPrompt = null;
const me = { name: box.get('name', ''), face: box.get('face', randomFace()) };
const app = document.getElementById('app');
const bar = document.getElementById('timer');

const room = (p) => `rooms/${S.code}/${p}`;
const order = () => S.meta?.order ?? [];
const myIndex = () => order().indexOf(db.uid);
const nameOf = (id) => S.meta?.roster?.[id]?.name ?? S.players?.[id]?.name ?? 'Someone';
const faceOf = (id) => S.meta?.roster?.[id]?.face ?? S.players?.[id]?.face ?? 0;
const isHost = () => S.meta?.host === db.uid;
const isDone = (id) => !!S.done?.[S.meta.round]?.[S.meta.step]?.[id];
const turnKey = () => `${S.meta.round}:${S.meta.step}`;
const byJoined = (players) => (a, b) => players[a].joined - players[b].joined || (a < b ? -1 : 1);

// ---------- small UI helpers ----------
let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}
const button = (label, onclick, cls = 'btn', extra = {}) => h('button', { type: 'button', class: cls, onclick, ...extra }, label);

function dialog(title, body, actions = []) {
  const d = h('dialog', { class: 'dialog', 'aria-label': title, onclose: () => d.remove() },
    h('h2', {}, title), body,
    h('div', { class: 'stack' },
      actions.map(([label, fn, cls]) => button(label, () => { d.close(); fn(); }, cls)),
      button('Close', () => d.close(), 'btn quiet')));
  document.body.append(d);
  d.showModal();
}
function choice(label, options, value, onpick, wrap = false) {
  return h('fieldset', { class: 'choice' }, h('legend', {}, label),
    h('div', { class: wrap ? 'choice-row wrap' : 'choice-row' }, options.map(([id, text]) => h('label', {},
      h('input', { type: 'radio', name: label, value: id, checked: id === value, disabled: !onpick, onchange: () => onpick(id) }),
      h('span', {}, text)))));
}
const howTo = () => dialog('How to play', h('ol', { class: 'rules' },
  h('li', {}, 'Everyone picks a secret phrase. It becomes the top of your paper strip.'),
  h('li', {}, 'Strips get passed round. Draw the phrase you are given, with no letters or numbers.'),
  h('li', {}, 'The next player sees only your drawing and writes what they think it is. Then that gets drawn, and so on.'),
  h('li', {}, 'At the end, unfold each strip together and give a sticker to the page that made you laugh most. Most stickers wins.')));
const installHelp = () => dialog('Add the game to your phone', h('ul', { class: 'rules' },
  h('li', {}, h('b', {}, 'iPhone: '), 'open this page in Safari, tap Share, then Add to Home Screen.'),
  h('li', {}, h('b', {}, 'Android: '), 'open this page in Chrome, tap the menu, then Add to Home screen or Install app.')));

// ---------- rooms ----------
async function createRoom(wanted = null) {
  for (let tries = 0; tries < (wanted ? 1 : 12); tries++) {
    const code = wanted ?? G.makeCode();
    try {
      if (db.kind === 'practice' && await db.get(`rooms/${code}/meta`)) { if (wanted) throw new Error('taken'); continue; }
      await db.update({
        [`index/${code}`]: db.serverTime(),
        [`rooms/${code}/meta`]: { host: db.uid, club: clubForNewRoom(wanted), phase: 'lobby', round: 0, settings: { pack: 'family', pace: 'normal', mode: 'classic', custom: '' } },
        [`rooms/${code}/players/${db.uid}`]: { name: me.name, face: me.face, joined: db.now(), online: true },
      });
      db.tidy(code).catch((e) => console.warn('tidy', e));
      enter(code);
      return;
    } catch (e) { console.warn('room code not available', e); }
  }
  throw new Error('Could not start a room. Check your connection and try again.');
}
// "Our room": a code the group keeps. Rooms are tidied away after a few days, so if it is gone the first
// person back sets it up again with the same code, and everyone else just joins it.
async function openOurRoom(code) {
  if (await db.get(`rooms/${code}/meta`)) return joinRoom(code);
  try { await createRoom(code); } catch { await joinRoom(code); }
}
const ourRoom = () => box.get('friends');
// "Our room" carries its group's memory with it. Other rooms share the host phone's own.
function clubForNewRoom(wanted) {
  if (wanted && C.isClubId(box.get('friendsClub'))) return box.get('friendsClub');
  let mine = box.get('myClub');
  if (!C.isClubId(mine)) box.set('myClub', (mine = C.newClubId()));
  return mine;
}
function rememberClub(meta) {
  if (!C.isClubId(meta?.club)) return;
  if (ourRoom() === S.code) box.set('friendsClub', meta.club);
  const names = Object.values(S.players ?? {}).map((p) => p.name).slice(0, 6);
  const rest = box.get('clubs', []).filter((c) => c.id !== meta.club);
  box.set('clubs', [{ id: meta.club, code: S.code, names, at: Date.now() }, ...rest].slice(0, 6));
}
function tvDialog() {
  const url = `${siteLink()}?tv=${S.code ?? ''}`;
  dialog('Show the game on a TV', h('div', { class: 'stack' },
    h('p', {}, 'The phones still do the playing. The TV shows the room code, who is still drawing, each strip as it unfolds, and the scores.'),
    h('ol', { class: 'rules' },
      h('li', {}, 'On the TV, open its web browser.'),
      h('li', {}, 'Go to this address:'),
      h('li', {}, h('b', { class: 'tvlink' }, url.replace(/^https?:\/\//, '')))),
    h('p', { class: 'note' }, 'You can also cast a phone or laptop browser tab to the TV. The room code is filled in for you.')),
  [['Copy the address', async () => { try { await navigator.clipboard.writeText(url); toast('Address copied.'); } catch { toast(url); } }, 'btn quiet']]);
}
function tvHelp() {
  dialog('Use this screen as a TV', h('p', {}, 'Open the game in the TV\'s browser (or cast a browser tab). This screen then shows the room, and the phones keep playing. You type in the room code from a phone.'),
    [['Open the TV screen', () => { location.href = `${siteLink()}?tv=1`; }, 'btn']]);
}
function toggleOurRoom() {
  if (ourRoom() === S.code) { box.del('friends'); box.del('friendsClub'); toast('Forgotten. Your next room will be a new one.'); }
  else { box.set('friends', S.code); box.set('friendsClub', S.meta?.club ?? null); toast(`${S.code} is now your room. It shows on the home screen.`); }
}
async function joinRoom(raw) {
  const code = G.cleanCode(raw);
  if (!G.isCode(code)) throw new Error('The room code is a five-letter word.');
  const [meta, players] = await Promise.all([db.get(`rooms/${code}/meta`), db.get(`rooms/${code}/players`)]);
  if (!meta || !players) throw new Error(`There is no room called ${code}. Check the code with your host.`);
  const mine = players[db.uid];
  if (!mine && Object.keys(players).length >= G.MAX_PLAYERS) throw new Error(`That room is full (${G.MAX_PLAYERS} players).`);
  const taken = Object.entries(players).filter(([id]) => id !== db.uid).map(([, p]) => p.name);
  await db.update({
    [`rooms/${code}/players/${db.uid}`]: { name: mine?.name ?? G.uniqueName(me.name, taken), face: me.face, joined: mine?.joined ?? db.now(), online: true },
  });
  enter(code);
}
function enter(code) {
  S = { code, offs: [], sent: {}, awaySince: {}, fxSeen: {} };
  const mine = S;
  box.set('last', { code, at: Date.now() });
  const watch = (name, after) => S.offs.push(db.on(room(name), (v) => {
    if (S !== mine) return;
    S[name] = v;
    after?.(v);
    render();
  }));
  watch('players', (v) => {
    if (v?.[db.uid]) S.joined = true;
    else if (S.joined) exitRoom('You are no longer in that room.');
  });
  watch('meta', (v) => {
    if (!v && S.joined) exitRoom('That room has closed.');
    else if (v && S.players) rememberClub(v);
  });
  watch('done');
  watch('votes');
  watch('fav');
  watch('duel');
  watch('sabotage');
  watch('fx', floatReactions);
  S.stopPresence = db.presence(room(`players/${db.uid}/online`));
  render();
}
function exitRoom(message) {
  S.offs?.forEach((off) => off());
  S.stopPresence?.().catch(() => {});
  S = {};
  box.del('last');
  if (message) toast(message);
  render();
}
async function leaveRoom() {
  const { code, players = {}, meta } = S;
  const others = Object.keys(players).filter((id) => id !== db.uid).sort(byJoined(players));
  S.offs.forEach((off) => off());
  S.offs = [];
  try {
    await S.stopPresence?.();
    if (!others.length) await db.update({ [`rooms/${code}`]: null, [`index/${code}`]: null });
    else {
      if (meta?.host === db.uid) {
        const heir = others.find((id) => players[id].online) ?? others[0];
        await db.tx(`rooms/${code}/meta`, (m) => ({ ...m, host: heir }));
      }
      await db.update({ [`rooms/${code}/players/${db.uid}`]: null });
    }
  } catch (e) { console.warn('leave', e); }
  exitRoom();
}
const askLeave = () => dialog('Leave this room?', h('p', {}, 'The others can carry on without you.'), [['Leave room', leaveRoom, 'btn']]);

async function startRound() {
  if (S.starting) return;
  S.starting = true;
  try {
    const { round, phase } = S.meta;
    const make = S.meta.settings.game === 'duel' ? G.startDuel : G.startRound;
    if (!make(S.meta, S.players, 0)) { toast(make === G.startDuel ? 'A duel needs exactly 2 players online.' : `You need at least ${G.MIN_PLAYERS} players online.`); return; }
    // Nobody writes pages between rounds, so this is the safe moment to clear the last one.
    if (round && phase !== 'lobby') await keepFavourites().catch((e) => console.warn('hall of fame', e));
    if (round) await db.update({ [room('entries')]: null, [room('done')]: null, [room('votes')]: null, [room('fav')]: null, [room('duel')]: null, [room('sabotage')]: null });
    const jokes = S.meta.settings.jokes === 'on' && club('games')
      ? C.insideJokes(C.listOf(await db.get(club('games')).catch(() => null))).join('\n') : '';
    await db.tx(room('meta'), (m) => (m.round === round && m.phase === phase ? make({ ...m, jokes }, S.players, db.now()) : undefined));
  } catch (e) {
    console.warn(e);
    toast('Could not start the round. Try again.');
  } finally { S.starting = false; }
}

// ---------- the group's long memory ----------
const club = (p) => (C.isClubId(S.meta?.club) ? `clubs/${S.meta.club}/${p}` : null);
// Write once: several phones may try, the first one wins.
async function keep(path, value) {
  try { if (await db.get(path)) return false; await db.update({ [path]: value }); return true; } catch { return false; }
}
async function recordGame() {
  const m = S.meta;
  const path = club(`games/${C.gameKey(m)}`);
  if (!path || S.recorded === path || myIndex() < 0) return;
  S.recorded = path;
  if (m.phase === 'duelend') { await keep(path, C.duelRecord(m, db.now())); return; }
  const [entries, votes] = await Promise.all([db.get(room(`entries/${m.round}`)), db.get(room(`votes/${m.round}`))]);
  if (!entries) return;
  const record = C.chainRecord(m, entries, votes, db.now());
  await keep(path, record);
  // The strip with the most stickers goes straight into the Hall of Fame.
  const best = record.strips.reduce((b, s, i) => (s.st > (record.strips[b]?.st ?? 0) ? i : b), -1);
  if (best >= 0) await keep(club(`fame/${C.fameKey(m, best)}`), C.fameRecord(m, best, entries[best], db.now()));
}
async function keepFavourites() {
  const m = S.meta;
  const top = G.favourites(S.fav?.[m.round], order()).top;
  if (!top.length || !club('fame')) return;
  const entries = await db.get(room(`entries/${m.round}`));
  await Promise.all(top.map((c) => keep(club(`fame/${C.fameKey(m, c)}`), C.fameRecord(m, c, entries?.[c], db.now()))));
}
const finishNight = () => db.tx(room('meta'), (m) => (m.phase === 'scores' || m.phase === 'duelend' ? { ...m, phase: 'finale' } : undefined)).catch(() => {});

// The host's own phrases, plus the group's inside jokes when that is switched on.
const ownPhrases = () => [S.meta.settings.custom, S.meta.jokes].filter(Boolean).join('\n');

// The host can rename anyone, at any point. The name is also updated on the strips already in play.
function renameDialog(id) {
  const input = h('input', { id: 'rename', maxlength: 14, autocomplete: 'off', value: nameOf(id), 'aria-label': 'New name' });
  const save = async () => {
    const typed = input.value.trim().replace(/\s+/g, ' ').slice(0, 14);
    if (!typed || !isHost() || !S.players?.[id]) return;
    const name = G.uniqueName(typed, Object.entries(S.players).filter(([other]) => other !== id).map(([, p]) => p.name));
    try {
      await db.update({ [room(`players/${id}/name`)]: name });
      await db.tx(room('meta'), (m) => (m.roster?.[id] ? { ...m, roster: { ...m.roster, [id]: { ...m.roster[id], name } } } : undefined));
    } catch (e) { console.warn('rename', e); toast('Could not rename them.'); }
  };
  dialog(`Rename ${nameOf(id)}`, input, [['Save', save, 'btn']]);
}
const renameAnyone = () => dialog('Rename a player', h('ul', { class: 'people' }, Object.keys(S.players ?? {}).sort(byJoined(S.players)).map((id) =>
  personRow(id, button('Rename', (e) => { e.currentTarget.closest('dialog').close(); renameDialog(id); }, 'link', { 'aria-label': `Rename ${nameOf(id)}` })))));

// ---------- playing a turn ----------
async function submit(entry, round = S.meta.round, step = S.meta.step) {
  const chain = G.chainFor(myIndex(), step, order().length);
  const paths = [room(`entries/${round}/${chain}/${step}`), room(`done/${round}/${step}/${db.uid}`)];
  S.sent[`${round}:${step}`] = true;
  sfx('hand');
  box.del('draft');
  render();
  try {
    await db.update({ [paths[0]]: { by: db.uid, ...entry }, [paths[1]]: true });
  } catch (e) { console.warn('page was already filled', e); }
}
async function fillMissing(id) {
  const { round, step, settings } = S.meta;
  const type = G.typeOf(step);
  const chain = G.chainFor(order().indexOf(id), step, order().length);
  const strip = room(`entries/${round}/${chain}`);
  const donePath = room(`done/${round}/${step}/${id}`);
  const entry = { by: id, type, missing: true };
  try {
    if (type === 'phrase') [entry.text] = pickPhrases(settings.pack, 1, new Set(), Math.random, ownPhrases());
    if (type === 'guess') {
      const pages = Object.values(await db.get(strip) ?? {}).filter((p) => p?.text);
      entry.text = pages.at(-1)?.text ?? 'A mystery';
    }
    await db.update({ [`${strip}/${step}`]: entry, [donePath]: true });
  } catch { /* they handed it in just in time, or someone else filled it first */ }
}
function skipMe() {
  S.sent[turnKey()] = true;
  fillMissing(db.uid);
  render();
}

let advancing = null;
// Every phone checks this, so the game carries on even if the host's phone is locked.
function maybeAdvance() {
  const m = S.meta;
  if (!m || m.phase !== 'play' || myIndex() < 0 || advancing === turnKey() || !order().every(isDone)) return;
  advancing = turnKey();
  const { round, step } = m;
  db.tx(room('meta'), (v) => G.nextStep(v, round, step, db.now()))
    .catch((e) => console.warn('advance', e)).finally(() => { advancing = null; });
}

function tick() {
  const m = S.meta;
  if (!m || !S.players) { bar.hidden = true; return; }
  const now = db.now();
  for (const id of new Set([...order(), m.host])) {
    if (S.players[id]?.online) delete S.awaySince[id];
    else S.awaySince[id] ??= now;
  }
  // If the host vanishes, the longest-standing player still here takes over.
  if (now - (S.awaySince[m.host] ?? now) > HOST_AWAY) {
    const heir = Object.keys(S.players).filter((id) => S.players[id].online).sort(byJoined(S.players))[0];
    if (heir === db.uid) {
      const old = m.host;
      S.awaySince[old] = now;
      db.tx(room('meta'), (v) => (v.host === old ? { ...v, host: db.uid } : undefined)).catch(() => {});
    }
  }
  const duel = m.phase === 'duel';
  const stop = duel ? m.duel.deadline : m.deadline;
  const timed = (m.phase === 'play' || (duel && m.duel.status === 'live')) && stop > 0;
  bar.hidden = !timed;
  if (timed) {
    const left = Math.max(0, stop - now);
    const secs = Math.ceil(left / 1000);
    const span = duel ? G.duelSeconds(m.settings.pace, m.duel.turn) : G.turnSeconds(m.settings, m.round, m.step);
    bar.style.setProperty('--left', Math.min(1, left / (span * 1000)));
    bar.classList.toggle('hurry', secs <= 10);
    if (bar.firstElementChild.textContent !== String(secs)) bar.firstElementChild.textContent = secs;
    if (!duel && !left && screen.expire && !S.sent[turnKey()]) screen.expire();
  }
  if (duel && myIndex() >= 0) { duelTick(now); screen.tick?.(); }
  if (m.phase === 'play' && myIndex() >= 0 && now - (S.lastFill ?? 0) > 2000) {
    const late = order().filter((id) => !isDone(id) && (
      (timed && now > m.deadline + GRACE + myIndex() * 200) || now - (S.awaySince[id] ?? now) > AWAY));
    if (late.length) { S.lastFill = now; late.forEach(fillMissing); }
  }
  maybeAdvance();
}

// Any phone may end a duel turn or start the next one, so it never waits on one phone. The transactions make sure it happens once.
function duelTick(now) {
  const { round, duel: d } = S.meta;
  const key = `${round}:${d.turn}:${d.status}`;
  if (S.duelBusy === key) return;
  const run = (fn) => { S.duelBusy = key; db.tx(room('meta'), fn).catch(() => {}).finally(() => { setTimeout(() => { if (S.duelBusy === key) S.duelBusy = null; }, 1000); }); };
  if (d.status === 'live') { if (d.deadline && now > d.deadline + 300) run((m) => G.duelEnd(m, d.turn, db.now())); }
  else if (now >= d.nextAt + (d.answer ? 0 : 1500)) run((m) => G.duelNext(m, d.turn, db.now()));
}

// ---------- screens ----------
function viewKey() {
  if (!S.code) return dailyOpen ? `daily:${dailyRun}` : 'home';
  const m = S.meta;
  if (!m || !S.players) return 'loading';
  if (m.phase === 'lobby') return 'lobby';
  if (m.phase === 'scores') return `scores:${m.round}`;
  if (m.phase === 'finale') return `finale:${m.round}`;
  if (m.phase === 'duelend') return `duelEnd:${m.round}`;
  if (m.phase === 'duel') return myIndex() < 0 ? `watch:${m.round}` : `${m.duel.drawer === db.uid ? 'duelDraw' : 'duelGuess'}:${m.round}:${m.duel.turn}`;
  if (m.phase === 'reveal') return `reveal:${m.round}:${m.reveal.chain}`;
  if (myIndex() < 0) return `watch:${m.round}`;
  return `${isDone(db.uid) || S.sent[turnKey()] ? 'wait' : G.typeOf(m.step)}:${turnKey()}`;
}
// A screen is built once per turn and then only updated, so typing and drawing are never interrupted.
function render() {
  const key = viewKey();
  if (key !== screen.key) {
    const [kind] = key.split(':');
    screen = { key, ...SCREENS[kind]() };
    document.body.dataset.screen = kind;
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
    app.replaceChildren(screen.el);
    scrollTo(0, 0);
    if (['phrase', 'draw', 'guess', 'duelDraw', 'duelGuess'].includes(kind)) { sfx('turn'); buzz(60); }
    if (kind === 'scores') { sfx('win'); buzz([40, 60, 40, 60, 140]); if (S.meta?.totals && Object.values(S.meta.totals).some(Boolean)) confetti(); }
    keepAwake();
  }
  screen.update?.();
  maybeAdvance();
}

const topBar = (title, note) => h('header', { class: 'top' },
  h('div', {}, h('h1', {}, title), (note || teamLine()) && h('p', { class: 'note' }, [note, teamLine()].filter(Boolean).join(' · '))),
  button('Menu', () => dialog(`Room ${S.code}`, h('p', {}, `Hosted by ${nameOf(S.meta?.host)}. Version ${VERSION}.`),
    [['How to play', howTo, 'btn quiet'], ['Hall of Fame', () => hallDialog(S.meta?.club), 'btn quiet'], ['Settings', settingsDialog, 'btn quiet'], ...(isHost() ? [['Rename a player', renameAnyone, 'btn quiet']] : []), [ourRoom() === S.code ? 'Forget our room' : 'Make this our room', toggleOurRoom, 'btn quiet'], ['Show on a TV', tvDialog, 'btn quiet'], ['Leave room', askLeave, 'btn quiet']]), 'btn small quiet'));
const teamOf = (id) => (S.meta?.phase !== 'lobby' && S.meta?.teams?.[id] !== undefined ? G.TEAMS[S.meta.teams[id]] : null);
const teamLine = () => { const t = teamOf(db.uid); return t ? `${t.dot} ${t.name}` : ''; };
const personRow = (id, extra) => h('li', { class: S.players?.[id]?.online ? null : 'away' },
  face(faceOf(id)), h('span', { class: 'who' }, teamOf(id) ? `${teamOf(id).dot} ${nameOf(id)}` : nameOf(id)), extra);

// Runs fn only when the values it depends on have changed.
function whenChanged(deps, fn) {
  let last;
  return () => {
    const now = JSON.stringify(deps());
    if (now === last) return;
    last = now;
    fn();
  };
}

const siteLink = () => `${location.origin}${location.pathname}`;
async function shareGame() {
  const data = { title: "That's Not a Horse", text: "Think you can draw? Play That's Not a Horse with me.", url: siteLink() };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); toast('Link copied.'); }
  } catch (e) { if (e.name !== 'AbortError') toast(`Share this link instead: ${data.url}`); }
}
// Clears the offline copy and reloads, so a phone that is stuck on an old version catches up.
async function refreshGame() {
  try {
    for (const k of await caches.keys()) await caches.delete(k);
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    // The host lets browsers reuse a file for ten minutes, so fetch this page's files again before reloading.
    const mine = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(siteLink()));
    await Promise.all([location.href, ...mine].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
  } catch (e) { console.warn('refresh', e); }
  location.reload();
}
function settingsDialog() {
  const toggle = (key, label) => h('label', { class: 'switch' },
    h('input', { type: 'checkbox', checked: prefs[key], onchange: (e) => { setSetting(key, e.target.checked); if (key === 'sound') sfx('pop'); else buzz(30); } }),
    h('span', {}, label));
  const themes = h('fieldset', { class: 'choice' }, h('legend', {}, 'Theme'),
    h('div', { class: 'choice-row wrap' }, THEMES.filter(([id]) => !EARNED[id] || EARNED[id].got(box.get('stats', { rounds: 0 }))).map(([id, name]) => h('label', {},
      h('input', { type: 'radio', name: 'theme', value: id, checked: prefs.theme === id, onchange: () => { setSetting('theme', id); sfx('pop'); } }),
      h('span', {}, name)))));
  dialog('Settings', h('div', { class: 'stack' }, toggle('sound', 'Sound effects'), toggle('vibrate', 'Vibration (Android)'), themes));
}
const aboutGame = () => dialog('About', h('div', { class: 'about' },
  h('img', { src: 'icons/icon-192.png', width: 96, height: 96, alt: '' }),
  h('p', { class: 'about-name' }, "That's Not a Horse"),
  h('p', {}, `Version ${VERSION}`),
  h('p', {}, 'Created by Bill Parsons')));

// The top of the home screen: the version on the left, a three-dot menu on the right.
function homeBar() {
  const items = [['Refresh', refreshGame], ['Share', shareGame], ['My stats', statsDialog], ['Settings', settingsDialog], ['About', aboutGame]];
  const list = h('ul', { class: 'popmenu', role: 'menu', hidden: true },
    items.map(([label, fn]) => h('li', { role: 'none' },
      button(label, () => { close(); fn(); }, 'popitem', { role: 'menuitem' }))));
  const kebab = h('button', { type: 'button', class: 'kebab', 'aria-label': 'More options', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => {
    e.stopPropagation();
    if (list.hidden) open(); else close();
  } }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [5, 12, 19].map((cy) => s('circle', { cx: 12, cy, r: 2.2, fill: 'currentColor', stroke: 'none' }))));
  const away = (e) => { if (!list.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { close(); kebab.focus(); } };
  function open() {
    list.hidden = false;
    kebab.setAttribute('aria-expanded', 'true');
    list.querySelector('button').focus();
    document.addEventListener('click', away);
    document.addEventListener('keydown', esc);
  }
  function close() {
    list.hidden = true;
    kebab.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', away);
    document.removeEventListener('keydown', esc);
  }
  return h('header', { class: 'home-bar' }, h('span', {}), h('div', { class: 'kebab-wrap' }, kebab, list));
}

// The round's gallery: every strip as a tile, and everyone picks one favourite (not their own).
function galleryFor(round) {
  const { turns } = S.meta;
  const ids = order().slice();
  const n = ids.length;
  const tiles = [];
  const list = h('ul', { class: 'tiles' });
  const el = h('section', { class: 'sheet stack gallery', hidden: true }, h('h2', {}, 'Gallery'),
    h('p', { class: 'note' }, 'Pick your favourite strip. You cannot pick your own.'), list);
  const mine = () => S.fav?.[round]?.[db.uid];
  const pick = (chain) => { sfx('pop'); buzz(20); db.update({ [room(`fav/${round}/${db.uid}`)]: chain }).catch(() => toast('Your pick did not save. Try again.')); };
  const save = async (chain, pages) => {
    try {
      const items = Array.from({ length: turns + 1 }, (_, step) => {
        const e = pages[step] ?? { missing: true };
        const type = G.typeOf(step);
        return { by: nameOf(ids[G.authorOf(chain, step, n)]), verb: { phrase: 'started with', draw: 'drew', guess: 'guessed' }[type], text: e.text, strokes: type === 'draw' ? decode(e.art) : null, missing: e.missing };
      });
      const blob = await stripImage({ title: `${nameOf(ids[chain])}'s strip`, subtitle: `"${pages[0]?.text ?? '...'}" became "${pages[turns]?.text ?? '...'}"`, items, siteLink: siteLink().replace(/^https?:\/\//, '') });
      if (await sendImage(blob, `not-a-horse-strip-${chain + 1}`) === 'saved') toast('Saved to your downloads.');
    } catch (e) { console.warn('gallery image', e); toast('Could not make the picture.'); }
  };
  db.get(room(`entries/${round}`)).then((all) => {
    const strips = all ?? {};
    ids.forEach((id, chain) => {
      const pages = strips[chain] ?? {};
      const first = decode(pages[1]?.art);
      const thumb = h('canvas', { width: 400, height: 400, role: 'img', 'aria-label': `A drawing from ${nameOf(id)}'s strip` });
      paint(thumb, first);
      const count = h('span', { class: 'votes' });
      const vote = button('Favourite', () => pick(chain), 'btn small quiet');
      const t = { chain, count, vote, el: h('li', { class: 'tile' }, thumb,
        h('p', { class: 'by' }, `${nameOf(id)}'s strip`),
        h('p', { class: 'says' }, `"${pages[0]?.text ?? '...'}" became "${pages[turns]?.text ?? '...'}"`),
        h('div', { class: 'row' }, vote, button('Save', () => save(chain, pages), 'btn small quiet'),
          club('fame') && myIndex() >= 0 && button('Keep', async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            await keep(club(`fame/${C.fameKey(S.meta, chain)}`), C.fameRecord(S.meta, chain, pages, db.now()));
            b.textContent = 'In the Hall';
          }, 'btn small quiet'), count)) };
      tiles.push(t);
      list.append(t.el);
    });
    el.hidden = !tiles.length;
    update();
  }).catch(() => {});
  function update() {
    const f = G.favourites(S.fav?.[round], ids);
    for (const t of tiles) {
      const ownStrip = ids[t.chain] === db.uid;
      t.vote.disabled = ownStrip || myIndex() < 0;
      t.vote.textContent = mine() === t.chain ? 'Your favourite' : 'Favourite';
      t.vote.setAttribute('aria-pressed', String(mine() === t.chain));
      const c = f.counts[t.chain] ?? 0;
      t.count.textContent = `${f.top.includes(t.chain) ? '⭐ ' : ''}${c} vote${c === 1 ? '' : 's'}`;
      t.el.classList.toggle('lead', f.top.includes(t.chain));
    }
  }
  return { el, update: whenChanged(() => [S.fav?.[round]], update) };
}

// Colour, tool and pen-size pickers for a pad (the duel drawing screen).
function drawTools(pad) {
  const radios = (name, label, items, checked, pick, inner) => h('div', { class: name, role: 'radiogroup', 'aria-label': label },
    items.map((it, i) => h('label', { title: it[0] },
      h('input', { type: 'radio', name, checked: i === checked, 'aria-label': it[0], onchange: () => pick(i) }), inner(it, i))));
  return [
    radios('inks', 'Colour', INK_ORDER.map((n) => [...INKS[n], n]), 0, (pos) => pad.setInk(INK_ORDER[pos]),
      ([, c, n]) => h('span', { class: n === ERASER ? 'eraser' : null, style: `--c:${c}` }, n === ERASER && 'Rub')),
    radios('toolbar', 'Tool', TOOLS, 0, (pos) => pad.setTool(TOOLS[pos][0]), ([, label]) => h('span', {}, label)),
    radios('nibs', 'Pen size', PEN_SIZES, 1, pad.setNib, ([, w]) => h('span', { style: `--w:${6 + w / 2.4}px` })),
  ];
}

// Shown on a duel screen when the other player has gone quiet, so nobody is stuck waiting.
function awayBox() {
  const el = h('div', {});
  const other = () => order().find((id) => id !== db.uid);
  const update = whenChanged(() => [S.players?.[other()]?.online, Math.floor(db.now() / 4000)], () => {
    const id = other();
    const gone = id && S.players?.[id]?.online === false && db.now() - (S.awaySince[id] ?? db.now()) > 8000;
    el.replaceChildren(...real([gone && h('div', { class: 'sheet stack' }, h('p', { class: 'note' }, `${nameOf(id)} seems to have gone. They can rejoin with the code, or you can stop here.`),
      button('Stop the duel', () => db.tx(room('meta'), (m) => (m.phase === 'duel' || m.phase === 'duelend' ? { ...m, phase: 'lobby' } : undefined)).catch(() => {}), 'btn small quiet'))]));
  });
  return { el, update };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const andList = (names) => (names.length > 3 ? `${names.length}-way tie` : names.join(' and '));
function finaleCards(f) {
  if (!f.rounds) return [h('p', { class: 'lead' }, 'Nothing to report. Play a round first.')];
  const card = (icon, what, who, note) => h('div', { class: 'sheet prize' }, h('span', { class: 'big', 'aria-hidden': 'true' }, icon),
    h('div', {}, h('p', { class: 'note' }, what), h('b', {}, who), note && h('p', { class: 'note' }, note)));
  return [
    f.champion && card('🏆', "Tonight's champion", andList(f.champion.names), plural(f.champion.count, 'sticker')),
    f.artist && card('🎨', 'Best artist', andList(f.artist.names), `${plural(f.artist.count, 'sticker')} for drawings`),
    f.guesser && card('😂', 'Funniest guesser', andList(f.guesser.names), `${plural(f.guesser.count, 'sticker')} for guesses`),
    f.top && card('⭐', 'Strip of the night', `${f.top.owner}'s strip`, `"${f.top.first}" became "${f.top.last}"`),
    f.wreck && card('🚂', 'Biggest trainwreck', `"${f.wreck.first}"`, `ended up as "${f.wreck.last}"`),
    f.duo && card('🤝', 'Best duo', f.duo.names.join(' and '), `${f.duo.score} points`),
    !f.champion && !f.duo && !f.wreck && h('p', { class: 'lead' }, 'No stickers tonight. Be nicer to each other.'),
  ];
}

// The Hall of Fame: saved strips and the season table for a group, kept after the room is gone.
function hallDialog(chosen) {
  const clubs = box.get('clubs', []);
  let id = C.isClubId(chosen) ? chosen : clubs[0]?.id;
  if (!id) { dialog('Hall of Fame', h('p', {}, 'Nothing here yet. Play a round with your group and the best strips are kept here.')); return; }
  let tab = 'strips';
  const body = h('div', { class: 'stack hall' });
  const pick = (options, value, onpick) => h('div', { class: 'tabs', role: 'tablist' }, options.map(([v, label]) =>
    button(label, () => onpick(v), v === value ? 'btn small' : 'btn small quiet', { role: 'tab', 'aria-selected': String(v === value) })));
  const strip = (f) => {
    const pages = C.famePages(f);
    const holder = h('ol', { class: 'fame-pages' });
    const open = () => {
      if (holder.childElementCount) return;
      holder.replaceChildren(...pages.map((p) => {
        let shown;
        if (p.type === 'draw' && p.art !== undefined) { shown = h('canvas', { width: 600, height: 600, role: 'img', 'aria-label': `A drawing by ${p.by}` }); paint(shown, decode(p.art)); }
        else shown = h('p', {}, p.missing ? '(ran out of time)' : p.text);
        return h('li', {}, h('p', { class: 'note' }, `${p.by} ${{ phrase: 'started with', draw: 'drew', guess: 'guessed' }[p.type] ?? ''}`), shown);
      }));
    };
    return h('details', { class: 'fame', ontoggle: open },
      h('summary', {}, h('b', {}, f.title), h('span', { class: 'note' }, ` ${new Date(f.at).toLocaleDateString()}`),
        h('span', { class: 'says' }, `"${pages[0]?.text ?? '...'}" became "${pages.at(-1)?.text ?? '...'}"`)),
      holder, button('Remove from the Hall', async (e) => {
        const holderEl = e.currentTarget.closest('details');
        await db.update({ [`clubs/${id}/fame/${f.key}`]: null }).then(() => holderEl.remove()).catch(() => toast('Could not remove it.'));
      }, 'link'));
  };
  const seasonTable = (games) => {
    const months = [...new Set(games.map((g) => C.monthOf(g.at)))].sort().reverse();
    if (!months.length) return [h('p', {}, 'No finished games yet.')];
    return months.map((m, i) => {
      const t = C.table(games.filter((g) => C.monthOf(g.at) === m));
      const current = m === C.monthOf(db.now());
      return h('section', { class: 'stack' }, h('h3', {}, C.monthName(m)),
        !current && t.rows[0]?.pts > 0 && h('p', {}, `🏆 Champion: ${t.rows[0].name}`),
        (current || i === 0) && t.rows.length > 0 && h('table', { class: 'season' },
          h('thead', {}, h('tr', {}, ['Player', 'Stickers', 'Wins', 'Rounds'].map((c) => h('th', {}, c)))),
          h('tbody', {}, t.rows.map((r, k) => h('tr', {}, h('td', {}, `${current && k === 0 && r.pts > 0 ? '👑 ' : ''}${r.name}`), h('td', {}, String(r.pts)), h('td', {}, String(r.wins)), h('td', {}, String(r.rounds)))))),
        t.duos[0] && h('p', { class: 'note' }, `Best duo: ${t.duos[0].names.join(' and ')}, ${t.duos[0].score} points`));
    });
  };
  let load = 0;
  const draw = async () => {
    const mine = ++load;
    const head = [
      clubs.length > 1 && pick(clubs.map((c) => [c.id, c.names?.slice(0, 3).join(', ') || c.code]), id, (v) => { id = v; draw(); }),
      pick([['strips', 'Best strips'], ['season', 'Season table']], tab, (v) => { tab = v; draw(); }),
    ];
    body.replaceChildren(...real([...head, h('p', { role: 'status' }, 'Loading...')]));
    try {
      const node = await db.get(`clubs/${id}/${tab === 'strips' ? 'fame' : 'games'}`);
      if (mine !== load) return;
      const list = C.listOf(node);
      body.replaceChildren(...real([...head, tab === 'season' ? seasonTable(list)
        : list.length ? list.reverse().slice(0, 40).map(strip) : h('p', {}, 'No strips saved yet. The most-stickered one each round lands here, and you can press Keep on any other.')]));
    } catch (e) { console.warn('hall', e); if (mine === load) body.replaceChildren(...real([...head, h('p', {}, 'Could not load it. Check your connection.')])); }
  };
  draw();
  dialog('Hall of Fame', body);
}

// Offered while you wait, if the next turn is a drawing one. One card per round.
function sabotageBox() {
  const el = h('div', {});
  const { round, step, turns } = S.meta;
  const update = whenChanged(() => [S.sabotage?.[round]?.[db.uid]], () => {
    const next = step + 1;
    if (S.meta.settings.sabotage !== 'on' || next > turns || G.typeOf(next) !== 'draw' || myIndex() < 0) { el.replaceChildren(); return; }
    const used = S.sabotage?.[round]?.[db.uid];
    if (used) { el.replaceChildren(h('p', { class: 'note' }, `Your card for this round is played: ${G.CARDS[used.card]} on ${nameOf(used.to)}.`)); return; }
    const who = h('select', { 'aria-label': 'Who to sabotage' }, order().filter((id) => id !== db.uid).map((id) => h('option', { value: id }, nameOf(id))));
    const play = (card) => { sfx('pop'); buzz(40); db.update({ [room(`sabotage/${round}/${db.uid}`)]: { to: who.value, card, step: next } }).catch(() => toast('The card did not play.')); };
    el.replaceChildren(h('div', { class: 'sheet stack sabotage' }, h('b', {}, 'Sabotage card (one per round)'), who,
      h('div', { class: 'row' }, Object.entries(G.CARDS).map(([id, label]) => button(label, () => play(id), 'btn small quiet')))));
  });
  return { el, update };
}

// ---------- daily doodle ----------
const openDaily = () => { dailyOpen = true; dailyRun++; render(); };
const closeDaily = () => { dailyOpen = false; render(); };
function dailyClub() {
  const known = [box.get('dailyClub'), box.get('friendsClub'), box.get('clubs', [])[0]?.id].find(C.isClubId);
  return known ?? clubForNewRoom(null);
}

const SCREENS = {
  daily() {
    const day = C.dayOf(db.now());
    const clubs = box.get('clubs', []);
    const id = dailyClub();
    const at = `clubs/${id}`;
    const prompt = C.dailyPrompt(day);
    const body = h('div', { class: 'stack' }, h('p', { role: 'status' }, 'Loading...'));
    const drawing = () => {
      const canvas = h('canvas', { class: 'page', role: 'img', 'aria-label': 'Drawing page' });
      const undo = button('Undo', () => pad.undo(), 'btn small quiet');
      const clear = button('Clear', () => pad.clear(), 'btn small quiet');
      const done = button('Hand it in', async () => {
        done.disabled = true;
        try { await db.update({ [`${at}/daily/${day}/${db.uid}`]: { name: me.name, face: me.face, art: pad.art() } }); sfx('hand'); openDaily(); }
        catch (e) { console.warn('daily', e); done.disabled = false; toast('Could not hand it in. Check your connection.'); }
      }, 'btn');
      const key = `daily:${day}`;
      const draft = box.get('draft');
      let pad = null;
      pad = createPad(canvas, {
        strokes: draft?.key === key ? decode(draft.art) : [],
        onChange({ count }) { undo.disabled = clear.disabled = done.disabled = !count; if (pad) box.set('draft', { key, art: pad.art() }); },
      });
      body.className = 'turn';
      body.replaceChildren(canvas, ...drawTools(pad).map((el, i) => (i === 2 ? h('div', { class: 'tools' }, el, undo, clear) : el)), done,
        h('p', { class: 'note' }, "Hand yours in to see everyone else's."));
    };
    const gallery = (entries, votes, before) => {
      const t = C.dailyTally(entries, votes);
      const mine = votes?.[db.uid];
      const vote = async (who) => {
        sfx('pop');
        await db.update({ [`${at}/dvote/${day}/${db.uid}`]: who }).then(openDaily).catch(() => toast('Your pick did not save.'));
      };
      const share = async () => {
        try {
          const blob = await stripImage({ title: 'Daily doodle', subtitle: `"${prompt}"`, items: [{ by: entries[db.uid].name, verb: 'drew', strokes: decode(entries[db.uid].art) }], siteLink: siteLink().replace(/^https?:\/\//, '') });
          if (await sendImage(blob, `not-a-horse-daily-${day}`) === 'saved') toast('Saved to your downloads.');
        } catch (e) { console.warn('daily image', e); toast('Could not make the picture.'); }
      };
      body.className = 'stack';
      body.replaceChildren(...real([
        before && h('p', { class: 'sheet' }, `⭐ Yesterday's favourite: ${before}`),
        h('div', { class: 'sheet stack' }, h('ul', { class: 'tiles' }, Object.entries(entries).map(([who, e]) => {
          const canvas = h('canvas', { width: 400, height: 400, role: 'img', 'aria-label': `${e.name}'s doodle` });
          paint(canvas, decode(e.art));
          const n = t.counts[who] ?? 0;
          return h('li', { class: t.top.includes(who) ? 'tile lead' : 'tile' }, canvas, h('p', { class: 'by' }, e.name),
            h('div', { class: 'row' }, who !== db.uid && button(mine === who ? 'Your favourite' : 'Favourite', () => vote(who), 'btn small quiet', { 'aria-pressed': String(mine === who) }),
              h('span', { class: 'votes' }, `${t.top.includes(who) ? '⭐ ' : ''}${n} vote${n === 1 ? '' : 's'}`)));
        }))),
        Object.keys(entries).length < 2 && h('p', { class: 'note' }, 'Only yours so far. Tell your group to draw theirs, then check back.'),
        button('Check for new ones', openDaily, 'btn quiet'),
        button('Share my doodle', share, 'btn quiet'),
      ]));
    };
    (async () => {
      const get = (p) => db.get(`${at}/${p}`);
      const prior = C.dayOf(db.now() - 86400000);
      const [entries, votes, was, wasVotes] = await Promise.all([get(`daily/${day}`), get(`dvote/${day}`), get(`daily/${prior}`), get(`dvote/${prior}`)]);
      const won = C.dailyTally(was, wasVotes).top.map((w) => was[w].name).join(' and ');
      if (entries?.[db.uid]) gallery(entries, votes, won); else drawing();
    })().catch((e) => { console.warn('daily', e); body.replaceChildren(h('p', {}, 'Could not load it. Check your connection.')); });
    const picker = clubs.length > 1 && h('div', { class: 'tabs', 'aria-label': 'Which group' }, clubs.map((c) =>
      button(c.names?.slice(0, 3).join(', ') || c.code, () => { box.set('dailyClub', c.id); openDaily(); }, c.id === id ? 'btn small' : 'btn small quiet')));
    return {
      el: h('section', { class: 'stack' }, h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Daily doodle'), h('p', { class: 'note' }, new Date(db.now()).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }))), button('Back', closeDaily, 'btn small quiet')),
        picker, h('p', { class: 'phrase' }, prompt), body),
    };
  },

  loading: () => ({ el: h('section', { class: 'middle' }, logo(), h('p', { role: 'status' }, 'Connecting...')) }),

  home() {
    const linked = G.cleanCode(query.get('r') ?? '');
    const error = h('p', { class: 'error', role: 'alert' });
    const faceBtn = h('button', {
      type: 'button', class: 'face-btn', 'aria-label': 'Change your face',
      onclick: () => {
        me.face = randomFace();
        box.set('face', me.face);
        faceBtn.replaceChildren(face(me.face));
      },
    }, face(me.face));
    const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'nickname', enterkeyhint: 'done', value: me.name, placeholder: 'Name or nickname' });
    const code = h('input', { id: 'code', class: 'code-input', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', value: linked, placeholder: 'HORSE' });
    let busy = false;
    const go = (fn) => async () => {
      if (busy) return;
      error.textContent = '';
      me.name = name.value.trim().replace(/\s+/g, ' ').slice(0, 14);
      if (!me.name) { me.name = funName(); name.value = me.name; } // no name typed: hand out a silly one
      box.set('name', me.name);
      box.set('face', me.face);
      busy = true;
      el.setAttribute('aria-busy', 'true');
      try { await fn(); } catch (e) { error.textContent = e.message || 'Something went wrong. Try again.'; }
      busy = false;
      el.removeAttribute('aria-busy');
    };
    const join = go(() => joinRoom(code.value));
    const joinForm = h('form', { class: 'field', onsubmit: (e) => { e.preventDefault(); join(); } },
      h('label', { for: 'code' }, 'Room code'),
      h('div', { class: 'row' }, code, h('button', { class: linked ? 'btn' : 'btn quiet' }, 'Join')));
    const start = button('Start a room', go(() => createRoom()), linked || ourRoom() ? 'btn quiet' : 'btn');
    const ours = ourRoom() && !linked && h('div', { class: 'field' },
      button(`Our room ${ourRoom()}`, go(() => openOurRoom(ourRoom())), 'btn'),
      h('p', { class: 'note' }, 'Joins it, or sets it up again with the same code if it has been cleared away.'));
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const el = h('section', { class: 'home' }, homeBar(), h('div', { class: 'home-main' }, logo(),
      h('p', { class: 'lead' }, 'Draw it badly. Pass it on. Argue about it later.'),
      h('div', { class: 'sheet stack' },
        h('div', { class: 'field' }, h('label', { for: 'name' }, 'Your name'), h('div', { class: 'row' }, faceBtn, name)),
        linked ? [joinForm, start] : [ours, start, joinForm], error),
      button('Daily doodle', go(async () => openDaily()), 'btn quiet'),
      h('div', { class: 'links' }, button('Hall of Fame', () => hallDialog(box.get('friendsClub')), 'link'), button('How to play', howTo, 'link'), button('Use as a TV', tvHelp, 'link'),
        !standalone && button('Add to home screen', () => {
          if (installPrompt) installGame(); else installHelp();
        }, 'link')),
      db.kind === 'practice' && h('p', { class: 'note' }, 'Practice mode: online play is not connected yet, so only tabs in this browser can join.'),
      ));
    return { el };
  },

  lobby() {
    const link = `${location.origin}${location.pathname}?r=${S.code}`;
    const m = qrMatrix(link);
    const qr = m && s('svg', { viewBox: `-3 -3 ${m.length + 6} ${m.length + 6}`, class: 'qr', role: 'img', 'aria-label': 'QR code to join this room', 'shape-rendering': 'crispEdges' },
      s('path', { d: m.flatMap((r, y) => r.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') }));
    const share = async () => {
      try {
        if (navigator.share) await navigator.share({ title: "That's Not a Horse", text: `Join my That's Not a Horse room: ${S.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied.'); }
      } catch (e) { if (e.name !== 'AbortError') toast(`Share this code instead: ${S.code}`); }
    };
    const list = h('ul', { class: 'people' });
    const count = h('h2', {});
    const controls = h('div', {});
    const action = h('div', { class: 'go' });
    const setting = (k) => (v) => db.tx(room('meta'), (x) => ({ ...x, settings: { ...x.settings, [k]: v } }))
      .catch(() => toast('That setting did not save.'));
    const custom = h('textarea', { id: 'custom', rows: 3, maxlength: 1300, placeholder: 'One per line, up to 20', 'aria-label': 'Your own phrases',
      onchange: (e) => setting('custom')(cleanCustom(e.target.value).join('\n')) });
    const customBox = h('div', { class: 'sheet stack' }, h('label', { for: 'custom', class: 'note' }, 'Your own phrases (optional)'), custom);
    const remove = (id) => db.update({ [room(`players/${id}`)]: null }).catch(() => toast('Could not remove them.'));
    return {
      el: h('section', { class: 'stack' }, topBar('Get everyone in'),
        h('div', { class: 'sheet ticket' },
          h('div', {}, h('p', { class: 'note' }, 'Room code'), h('p', { class: 'code' }, S.code), button('Share link', share, 'btn small')), qr),
        h('div', { class: 'sheet' }, count, list), controls, action),
      update: whenChanged(() => [S.players, S.meta.settings, S.meta.host], () => {
        const ids = Object.keys(S.players).sort(byJoined(S.players));
        const online = ids.filter((id) => S.players[id].online).length;
        const duel = S.meta.settings.game === 'duel';
        const short = (duel ? 2 : G.MIN_PLAYERS) - online;
        const crowded = duel && online > 2;
        count.textContent = `${online} ${online === 1 ? 'player' : 'players'} here`;
        list.replaceChildren(...ids.map((id) => personRow(id, [
          id === S.meta.host && h('span', { class: 'tag' }, 'Host'),
          !S.players[id].online && h('span', { class: 'tag' }, 'Away'),
          isHost() && button('Rename', () => renameDialog(id), 'link', { 'aria-label': `Rename ${S.players[id].name}` }),
          isHost() && id !== db.uid && button('Remove', () => remove(id), 'link', { 'aria-label': `Remove ${S.players[id].name}` })])));
        const focused = controls.contains(document.activeElement) ? document.activeElement.value : null;
        controls.replaceChildren(
          h('div', { class: 'sheet stack' },
            choice('Game', [['chain', 'Chain game (3 to 12 players)'], ['duel', 'Pictionary duel (2 players)']], S.meta.settings.game ?? 'chain', isHost() && setting('game'), true),
            duel && h('p', { class: 'note' }, 'One draws, the other guesses live. Faster guesses score more for both of you. Three turns each.'),
            !duel && online === 2 && h('p', { class: 'note' }, 'Just the two of you? Try the Pictionary duel.'),
            choice('Phrases', Object.entries(PACKS).map(([id, p]) => [id, p.group === 'Adults' ? `${p.label}` : p.label]), S.meta.settings.pack, isHost() && setting('pack'), true),
            !duel && choice('Game mode', Object.entries(G.MODES), S.meta.settings.mode ?? 'classic', isHost() && setting('mode'), true),
            choice('Pace', Object.entries(G.PACE).map(([id, p]) => [id, p.label]), S.meta.settings.pace, isHost() && setting('pace'), true),
            !duel && choice('Teams', [['off', 'Everyone for themselves'], ['two', 'Two teams']], S.meta.settings.teams ?? 'off', isHost() && setting('teams'), true),
            !duel && choice('Surprise rounds', [['off', 'Off'], ['on', 'On']], S.meta.settings.surprise ?? 'off', isHost() && setting('surprise'), true),
            !duel && choice('Sabotage cards', [['off', 'Off'], ['on', 'On']], S.meta.settings.sabotage ?? 'off', isHost() && setting('sabotage'), true),
            choice('Inside jokes', [['off', 'Off'], ['on', 'Mix them in']], S.meta.settings.jokes ?? 'off', isHost() && setting('jokes'), true),
            S.meta.settings.jokes === 'on' && h('p', { class: 'note' }, "Your group's old phrases and wildest guesses come back as prompts, once you have played a few rounds."),
            S.meta.settings.pace === 'panic' && h('p', { class: 'note' }, 'Panic: every turn is shorter than the one before.'),
            !duel && S.meta.settings.teams === 'two' && h('p', { class: 'note' }, 'Teams are picked when the round starts. Stickers add up for the whole team.')),
          isHost() ? customBox : (cleanCustom(S.meta.settings.custom).length
            ? h('p', { class: 'note' }, `${nameOf(S.meta.host)} added ${cleanCustom(S.meta.settings.custom).length} phrase(s) of their own.`) : null));
        if (document.activeElement !== custom) custom.value = cleanCustom(S.meta.settings.custom).join('\n');
        action.replaceChildren(isHost()
            ? button(short > 0 ? `Waiting for ${short} more` : crowded ? 'A duel is for exactly 2' : 'Start the game', startRound, 'btn', { disabled: short > 0 || crowded })
            : h('p', { class: 'status', role: 'status' }, `Waiting for ${nameOf(S.meta.host)} to start.`));
        if (focused) controls.querySelector(`input[value="${CSS.escape(focused)}"]`)?.focus();
      }),
    };
  },

  phrase() {
    const seen = new Set(box.get('seen', []));
    const list = h('div', { class: 'stack' });
    const own = h('input', { id: 'own', maxlength: 60, placeholder: 'Something you can draw', autocomplete: 'off', enterkeyhint: 'done' });
    const use = (text) => submit({ type: 'phrase', text });
    let options;
    const deal = () => {
      options = pickPhrases(S.meta.settings.pack, 3, seen, Math.random, ownPhrases());
      options.forEach((p) => seen.add(p));
      box.set('seen', [...seen].slice(-60));
      list.replaceChildren(...options.map((p) => button(p, () => use(p), 'sheet pick')));
    };
    deal();
    return {
      el: h('section', { class: 'stack' }, topBar('Pick a phrase', 'Keep it secret until the end.'), list,
        button('Deal me three more', deal, 'btn quiet'),
        h('form', { class: 'field', onsubmit: (e) => { e.preventDefault(); const t = own.value.trim(); if (t) use(t); else own.focus(); } },
          h('label', { for: 'own' }, 'Or write your own'),
          h('div', { class: 'row' }, own, h('button', { class: 'btn' }, 'Use it')))),
      expire: () => use(own.value.trim() || options[0]),
    };
  },

  draw() {
    const { round, step } = S.meta;
    const chain = G.chainFor(myIndex(), step, order().length);
    const key = `${S.code}:${round}:${step}`;
    const phrase = h('p', { class: 'phrase', 'aria-live': 'polite' }, '...');
    db.get(room(`entries/${round}/${chain}/${step - 1}`))
      .then((e) => { phrase.textContent = e?.text ?? 'Draw anything you like'; })
      .catch(() => { phrase.textContent = 'Could not load the phrase. Draw anything you like.'; });
    const twist = G.twistFor(S.meta.settings, round, step);
    const hits = Object.entries(S.sabotage?.[round] ?? {}).map(([by, c]) => ({ ...c, by })).filter((c) => c.to === db.uid && c.step === step && G.CARDS[c.card]);
    const effects = new Set([twist, ...hits.map((c) => c.card)].filter(Boolean));
    const canvas = h('canvas', { class: 'page', role: 'img', 'aria-label': 'Drawing page' });
    const hint = h('p', { class: 'note', role: 'status' });
    const undo = button('Undo', () => pad.undo(), 'btn small quiet');
    const redo = button('Redo', () => pad.redo(), 'btn small quiet');
    redo.disabled = true;
    const clear = button('Clear', () => pad.clear(), 'btn small quiet');
    const done = button('Hand it in', () => submit({ type: 'draw', art: pad.art() }, round, step), 'btn');
    const draft = box.get('draft');
    let pad = null;
    pad = createPad(canvas, {
      flip: effects.has('flip'),
      limit: effects.has('oneline') ? 1 : 0,
      strokes: draft?.key === key ? decode(draft.art) : [],
      onChange({ count, full, canRedo }) {
        for (const b of [undo, clear, done]) b.disabled = !count;
        redo.disabled = !canRedo;
        hint.textContent = full ? 'The page is full. Undo something to keep drawing.' : '';
        if (pad) box.set('draft', { key, art: pad.art() }); // survives the phone closing the app
      },
    });
    if (effects.has('thick')) pad.setNib(2);
    const radios = (name, label, items, checked, pick, inner) => h('div', { class: name, role: 'radiogroup', 'aria-label': label },
      items.map((it, i) => h('label', { title: it[0] },
        h('input', { type: 'radio', name, checked: i === checked, 'aria-label': it[0], onchange: () => pick(i) }), inner(it, i))));
    return {
      el: h('section', { class: ['turn', ...[...effects].map((e) => `twist-${e}`)].join(' ') }, topBar('Draw this'),
        hits.map((c) => h('p', { class: 'twist', role: 'status' }, h('b', {}, 'Sabotage! '), `${nameOf(c.by)} played ${G.CARDS[c.card]} on you.`)),
        twist && h('p', { class: 'twist', role: 'status' }, h('b', {}, `${G.TWISTS[twist][0]}: `), G.TWISTS[twist][1]),
        phrase, effects.has('blind') ? h('div', { class: 'blindwrap' }, canvas) : canvas,
        radios('inks', 'Colour', INK_ORDER.map((n) => [...INKS[n], n]), 0, (pos) => pad.setInk(INK_ORDER[pos]),
          ([, c, n]) => h('span', { class: n === ERASER ? 'eraser' : null, style: `--c:${c}` }, n === ERASER && 'Rub')),
        radios('toolbar', 'Tool', TOOLS, 0, (pos) => pad.setTool(TOOLS[pos][0]), ([, label]) => h('span', {}, label)),
        h('div', { class: 'tools' }, radios('nibs', 'Pen size', PEN_SIZES, 1, pad.setNib, ([, w]) => h('span', { style: `--w:${6 + w / 2.4}px` })), undo, redo, clear),
        hint, done),
      expire() { const art = pad.art(); if (art) submit({ type: 'draw', art }, round, step); else skipMe(); },
    };
  },

  guess() {
    const { round, step } = S.meta;
    const chain = G.chainFor(myIndex(), step, order().length);
    const canvas = h('canvas', { class: 'page', width: 1000, height: 1000, role: 'img', 'aria-label': 'The drawing you were passed' });
    const hint = h('p', { class: 'note', role: 'status' });
    db.get(room(`entries/${round}/${chain}/${step - 1}`)).then((e) => {
      const strokes = decode(e?.art);
      paint(canvas, strokes);
      if (!strokes.length) hint.textContent = `${nameOf(e?.by)} handed in a blank page. Make something up.`;
    }).catch(() => { hint.textContent = 'The drawing did not load. Make something up.'; });
    const input = h('input', { id: 'guess', maxlength: 60, autocomplete: 'off', enterkeyhint: 'send', placeholder: 'It looks like...' });
    const send = () => { const text = input.value.trim(); if (text) submit({ type: 'guess', text }, round, step); else input.focus(); };
    return {
      el: h('section', { class: 'turn' }, topBar('What is this?'), canvas, hint,
        h('form', { class: 'field', onsubmit: (e) => { e.preventDefault(); send(); } },
          h('label', { for: 'guess' }, 'Your guess'),
          h('div', { class: 'row' }, input, h('button', { class: 'btn' }, 'Send')))),
      expire() { if (input.value.trim()) send(); else skipMe(); },
    };
  },

  wait() {
    const list = h('ul', { class: 'people' });
    const status = h('p', { class: 'lead', role: 'status' });
    const extra = h('div', {});
    const left = () => order().filter((id) => !isDone(id) && id !== db.uid);
    const skip = () => left().forEach(fillMissing);
    const sabotage = sabotageBox();
    return {
      el: h('section', { class: 'stack' }, topBar('Handed in'), status, sabotage.el, h('div', { class: 'sheet' }, list), extra),
      update() { sabotage.update(); this.people(); },
      people: whenChanged(() => [left(), order().map((id) => !!S.players[id]?.online), isHost()], () => {
        const waiting = left();
        status.textContent = waiting.length ? `Waiting for ${waiting.length === 1 ? nameOf(waiting[0]) : `${waiting.length} more`}.` : 'Passing the strips on.';
        list.replaceChildren(...order().map((id) => personRow(id, h('span', { class: 'tag' },
          !waiting.includes(id) ? 'Done' : S.players[id]?.online ? 'Still going' : 'Away'))));
        extra.replaceChildren(...real([isHost() && waiting.length > 0 && button('Carry on without them', () => dialog('Skip the players still going?',
          h('p', {}, 'Their page is filled in automatically and the strips move on.'), [['Skip them', skip, 'btn']]), 'btn quiet wide')]));
      }),
    };
  },

  // ---------- Pictionary duel ----------
  duelDraw() {
    const { round } = S.meta;
    const { turn, turns } = S.meta.duel;
    const key = `${S.code}:${round}:${turn}`;
    const total = G.duelSeconds(S.meta.settings.pace, turn) * 1000;
    const saved = box.get('duelPhrase');
    let { text, swaps } = saved?.key === key ? saved : { text: null, swaps: 0 };
    const deal = () => {
      const seen = new Set(box.get('seen', []));
      [text] = pickPhrases(S.meta.settings.pack, 1, seen, Math.random, ownPhrases());
      seen.add(text);
      box.set('seen', [...seen].slice(-60));
      box.set('duelPhrase', { key, text, swaps });
    };
    if (!text) deal();
    const phrase = h('p', { class: 'phrase', 'aria-live': 'polite' }, text);
    const canvas = h('canvas', { class: 'page', role: 'img', 'aria-label': 'Drawing page' });
    const undo = button('Undo', () => pad.undo(), 'btn small quiet');
    const redo = button('Redo', () => pad.redo(), 'btn small quiet');
    const clear = button('Clear', () => pad.clear(), 'btn small quiet');
    const pad = createPad(canvas, { onChange({ count, canRedo }) { undo.disabled = clear.disabled = !count; redo.disabled = !canRedo; } });
    const swap = button('Different phrase', () => { swaps++; deal(); phrase.textContent = text; sendHint(0); update(); }, 'btn small quiet');
    const pass = button('Pass', () => db.tx(room('meta'), (m) => G.duelEnd(m, turn, db.now(), 'pass')).catch(() => {}), 'btn small quiet');
    const list = h('ul', { class: 'duelguesses', 'aria-label': 'Guesses so far' });
    const banner = h('p', { class: 'verdict', role: 'status' });
    const away = awayBox();
    let hintLevel = -1;
    const sendHint = (level) => { hintLevel = level; db.update({ [room('duel/hint')]: { turn, mask: G.maskFor(text, level) } }).catch(() => {}); };
    let lastArt = null;
    let lastAt = 0;
    let answered = false;
    let celebrated = false;
    const judged = new Set();
    const live = () => S.meta.duel.turn === turn && S.meta.duel.status === 'live';
    const flush = () => {
      const art = pad.art().split(';').filter((p) => p && !p.endsWith(':,')).join(';');
      if (art === lastArt) return;
      lastArt = art;
      db.update({ [room('duel/live')]: { turn, art } }).catch(() => {});
    };
    const update = whenChanged(() => [S.duel?.guesses?.[turn], S.meta.duel.status, S.meta.duel.points, swaps], () => {
      const d = S.meta.duel;
      const guesses = Object.entries(S.duel?.guesses?.[turn] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
      list.replaceChildren(...guesses.slice(-6).map(([, g]) => h('li', {}, `${nameOf(g.by)}: ${g.text}`)));
      const other = order().find((id) => id !== db.uid);
      banner.textContent = d.status === 'solved' ? `🎉 ${nameOf(other)} got it! +${d.points} for each of you.`
        : d.status === 'timeout' ? "⏱ Time's up. Nobody got it." : d.status === 'pass' ? 'You passed this one.' : '';
      canvas.classList.toggle('locked', d.status !== 'live');
      pass.disabled = swap.disabled = d.status !== 'live';
      swap.hidden = swaps >= 2;
      if (d.status === 'solved' && !celebrated) { celebrated = true; sfx('win'); buzz([40, 60, 40]); if (!calm()) confetti(); }
    });
    sendHint(0);
    flush();
    return {
      el: h('section', { class: 'turn' }, topBar('Draw this', `Turn ${turn + 1} of ${turns} · score ${S.meta.duel.score}`), away.el,
        h('p', { class: 'note' }, 'Do not say it out loud. They are watching you draw.'), phrase, canvas,
        ...drawTools(pad).map((el, i) => (i === 2 ? h('div', { class: 'tools' }, el, undo, redo, clear) : el)),
        h('div', { class: 'tools' }, swap, pass), banner, list),
      update() { update(); away.update(); },
      tick() {
        const d = S.meta.duel;
        const now = db.now();
        if (d.status === 'live') {
          const frac = total ? (now - d.started) / total : (now - d.started) / 135000;
          const level = frac >= 0.75 ? 2 : frac >= 0.5 ? 1 : 0;
          if (level > hintLevel) sendHint(level);
          if (now - lastAt > 350) { lastAt = now; flush(); }
          for (const [k, g] of Object.entries(S.duel?.guesses?.[turn] ?? {})) {
            if (judged.has(k)) continue;
            judged.add(k);
            if (g.by !== db.uid && G.closeEnough(g.text, text)) db.tx(room('meta'), (m) => G.duelSolve(m, turn, db.now())).catch(() => {});
          }
        } else if (!answered) {
          answered = true;
          flush();
          db.tx(room('meta'), (m) => G.duelAnswer(m, turn, text)).catch(() => {});
        }
      },
    };
  },

  duelGuess() {
    const { turn, turns, drawer } = S.meta.duel;
    const canvas = h('canvas', { class: 'page', width: 1000, height: 1000, role: 'img', 'aria-label': `${nameOf(drawer)}'s drawing, live` });
    const mask = h('p', { class: 'mask', 'aria-label': 'Hint' }, '...');
    const input = h('input', { id: 'guess', maxlength: 60, autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Type a guess' });
    const send = () => {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      const k = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      db.update({ [room(`duel/guesses/${turn}/${k}`)]: { by: db.uid, text } }).catch(() => toast('That guess did not send.'));
      sfx('pop');
      input.value = '';
      input.focus();
    };
    const list = h('ul', { class: 'duelguesses', 'aria-label': 'Your guesses' });
    const banner = h('p', { class: 'verdict', role: 'status' });
    const away = awayBox();
    let painted = null;
    let celebrated = false;
    const update = whenChanged(() => [S.duel?.guesses?.[turn], S.meta.duel.status, S.meta.duel.points, S.meta.duel.answer], () => {
      const d = S.meta.duel;
      const mine = Object.entries(S.duel?.guesses?.[turn] ?? {}).filter(([, g]) => g.by === db.uid).sort(([a], [b]) => (a < b ? -1 : 1));
      list.replaceChildren(...mine.slice(-5).reverse().map(([, g], i) => h('li', {}, `${d.status === 'solved' && i === 0 ? '✓' : '✗'} ${g.text}`)));
      const was = d.answer ? ` It was: ${d.answer}.` : '';
      banner.textContent = d.status === 'solved' ? `🎉 You got it! +${d.points} for each of you.${was}`
        : d.status === 'timeout' ? `⏱ Time's up.${was}` : d.status === 'pass' ? `${nameOf(drawer)} passed.${was}` : '';
      input.disabled = d.status !== 'live';
      if (d.status === 'solved' && !celebrated) { celebrated = true; sfx('win'); buzz([40, 60, 40]); if (!calm()) confetti(); }
    });
    return {
      el: h('section', { class: 'turn' }, topBar('What is it?', `Turn ${turn + 1} of ${turns} · score ${S.meta.duel.score}`), away.el, canvas, mask,
        h('form', { class: 'field', onsubmit: (e) => { e.preventDefault(); send(); } },
          h('label', { for: 'guess' }, `${nameOf(drawer)} is drawing. Keep guessing!`),
          h('div', { class: 'row' }, input, h('button', { class: 'btn' }, 'Guess'))), banner, list),
      update() {
        const l = S.duel?.live;
        if (l?.turn === turn && l.art !== painted) { painted = l.art; paint(canvas, decode(painted)); }
        const hint = S.duel?.hint;
        mask.textContent = hint?.turn === turn ? hint.mask : '...';
        update();
        away.update();
      },
    };
  },

  duelEnd() {
    const d = S.meta.duel;
    const per = d.history;
    const best = Math.max(d.score, box.get('duelBest', 0));
    const record = d.score >= box.get('duelBest', 0) && d.score > 0;
    box.set('duelBest', best);
    const solved = per.filter((p) => p.status === 'solved').length;
    const title = !solved ? 'Not a single one' : solved === per.length ? 'A perfect duo!' : `${solved} of ${per.length} guessed`;
    const [a, b] = order();
    const foot = h('div', { class: 'stack' });
    const settings = () => db.tx(room('meta'), (m) => (m.phase === 'duelend' ? { ...m, phase: 'lobby' } : undefined)).catch(() => {});
    recordGame().catch((e) => console.warn('record', e));
    return {
      el: h('section', { class: 'stack' }, topBar(title, 'Pictionary duel'), d.score > 0 && mascot('cheer'),
        h('div', { class: 'sheet teams' }, h('div', { class: 'team' }, h('span', {}, `${nameOf(a)} and ${nameOf(b)}`), h('b', {}, String(d.score)),
          h('span', { class: 'tag' }, record ? 'New best!' : `Best ${best}`))),
        h('ol', { class: 'sheet people duelrows' }, per.map((p) => h('li', {},
          h('span', { class: 'who' }, `${p.status === 'solved' ? '✓' : '✗'} ${p.answer ?? '?'}`),
          h('span', { class: 'tag' }, `${nameOf(p.drawer)} drew`), h('b', {}, p.points ? `+${p.points}` : '0')))), foot),
      update: whenChanged(() => [S.meta.host], () => foot.replaceChildren(...(isHost()
        ? [button('Rematch with the same crew', startRound), button('Finish the night', finishNight, 'btn quiet'), button('Change settings', settings, 'btn quiet')]
        : [h('p', { class: 'status' }, `Waiting for ${nameOf(S.meta.host)} to start the next game.`)]))),
    };
  },

  finale() {
    const body = h('div', { class: 'stack' }, h('p', { class: 'lead', role: 'status' }, 'Counting up the night...'));
    const foot = h('div', { class: 'stack' });
    const back = () => db.tx(room('meta'), (m) => (m.phase === 'finale' ? { ...m, phase: 'lobby' } : undefined)).catch(() => {});
    // Give the last round's record a moment to arrive before adding up.
    setTimeout(async () => {
      const games = C.listOf(club('games') ? await db.get(club('games')).catch(() => null) : null);
      const f = C.finale(games, db.now());
      body.replaceChildren(...real(finaleCards(f)));
      if (f.champion) { sfx('win'); if (!calm()) confetti(); }
    }, 900);
    return {
      el: h('section', { class: 'stack' }, topBar("That's the night", 'The awards show'), mascot('cheer'), body,
        button('Hall of Fame', () => hallDialog(S.meta.club), 'btn quiet'), foot),
      update: whenChanged(() => [S.meta.host], () => foot.replaceChildren(...(isHost()
        ? [button('Back to the lobby', back)]
        : [h('p', { class: 'status' }, `Waiting for ${nameOf(S.meta.host)}.`)]))),
    };
  },

  watch: () => ({
    el: h('section', { class: 'stack' }, topBar('Round in progress'),
      h('p', { class: 'lead' }, 'You are in for the next one. Stay here and you can watch the strips unfold.')),
  }),

  reveal() {
    const { round, turns, reveal: { chain } } = S.meta;
    const n = order().length;
    const owner = order()[chain];
    let pages = null;
    let shown = -1;
    let failed = false;
    const load = () => {
      failed = false;
      return db.get(room(`entries/${round}/${chain}`)).then((v) => { pages = v ?? {}; }).catch(() => { failed = true; }).then(render);
    };
    const strip = h('ol', { class: 'strip' });
    const foot = h('div', { class: 'stack' });
    const verdict = h('p', { class: 'verdict', role: 'status' });
    const authorAt = (step) => order()[G.authorOf(chain, step, n)];
    const mayVote = (step) => step > 0 && myIndex() >= 0 && !pages[step]?.missing && authorAt(step) !== db.uid;
    const vote = (step) => { sfx('pop'); buzz(20); return db.update({ [room(`votes/${round}/${chain}/${db.uid}`)]: step })
      .catch(() => toast('Your sticker did not stick. Try again.')); };
    const next = (from) => db.tx(room('meta'), (m) => G.nextReveal(m, round, chain, from, S.votes?.[round]))
      .catch(() => toast('Could not turn the page. Try again.'));
    const react = (e) => {
      sfx('pop');
      S.fxN = (S.fxN ?? Date.now()) + 1;
      db.update({ [room(`fx/${db.uid}`)]: { e, n: S.fxN } }).catch(() => {});
    };
    const addPage = (step, animate) => {
      const e = pages[step] ?? { missing: true };
      const type = G.typeOf(step);
      const by = authorAt(step);
      const who = `${nameOf(by)} ${{ phrase: 'started with', draw: 'drew', guess: 'guessed' }[type]}`;
      let body;
      if (type === 'draw') {
        const strokes = decode(e.art);
        if (!strokes.length) body = h('p', { class: 'blank' }, 'Nothing at all');
        else {
          body = h('canvas', { width: 1000, height: 1000, role: 'img', 'aria-label': `${nameOf(by)}'s drawing` });
          if (animate) { setTimeout(() => replay(body, strokes), 400); }
          else paint(body, strokes);
        }
      } else body = h('p', { class: 'says' }, e.text ?? '...');
      if (animate) sfx('page');
      strip.append(h('li', { class: animate ? 'fold' : null, 'data-step': step },
        h('p', { class: 'by' }, face(faceOf(by)), who, e.missing && type !== 'draw' && ' (ran out of time)'), body));
    };
    let saving = false;
    const saveStrip = async () => {
      if (saving) return;
      saving = true;
      updateFoot();
      try {
        const items = Array.from({ length: turns + 1 }, (_, step) => {
          const e = pages[step] ?? { missing: true };
          const type = G.typeOf(step);
          return { by: nameOf(authorAt(step)), verb: { phrase: 'started with', draw: 'drew', guess: 'guessed' }[type], text: e.text, strokes: type === 'draw' ? decode(e.art) : null, missing: e.missing };
        });
        const blob = await stripImage({ title: `${nameOf(owner)}'s strip`, subtitle: verdict.textContent, items, siteLink: siteLink().replace(/^https?:\/\//, '') });
        const how = await sendImage(blob, `not-a-horse-strip-${chain + 1}`);
        if (how === 'saved') toast('Saved to your downloads.');
      } catch (e) { console.warn('strip image', e); toast('Could not make the picture.'); }
      saving = false;
      updateFoot();
    };
    const updateFoot = whenChanged(() => [shown, S.votes?.[round]?.[chain], isHost(), saving], () => {
      const finished = shown === turns;
      const votes = S.votes?.[round]?.[chain] ?? {};
      const mine = votes[db.uid];
      if (finished) {
        const [first, last] = [pages[0]?.text ?? '...', pages[turns]?.text ?? '...'];
        verdict.textContent = G.survived(first, last) ? 'It survived! The phrase made it all the way.'
          : /\bhorse\b/i.test(last) && !/\bhorse\b/i.test(first) ? `"${first}" became "${last}". Fine. It IS a horse.` : `"${first}" became "${last}"`;
        for (const li of strip.children) {
          const step = Number(li.dataset.step);
          li.querySelector('.sticker')?.remove();
          if (mayVote(step)) {
            li.append(button(mine === step ? 'Your sticker is here' : 'Give my sticker', () => vote(step),
              `sticker${mine === step ? ' on' : ''}`, { 'aria-pressed': String(mine === step) }));
          }
        }
      }
      const label = !finished ? 'Unfold the next page' : chain < n - 1 ? `Open ${nameOf(order()[chain + 1])}'s strip` : 'See who won';
      const from = shown;
      foot.replaceChildren(...real([
        finished && h('p', { class: 'note', role: 'status' },
          `${Object.keys(votes).length} of ${n} stickers given.${mine || myIndex() < 0 ? '' : ' Pick your favourite page.'}`),
        finished && button(saving ? 'Making the picture...' : 'Save or share this strip', saveStrip, 'btn small quiet', { disabled: saving }),
        owner === db.uid || isHost() ? button(label, () => next(from))
          : h('p', { class: 'status' }, finished ? `${nameOf(owner)} opens the next one.` : `${nameOf(owner)} is unfolding this strip.`)]));
    });
    load();
    return {
      el: h('section', { class: 'stack reveal' }, topBar(`${nameOf(owner)}'s strip`, `Strip ${chain + 1} of ${n}`), strip, verdict,
        h('div', { class: 'dock' }, foot,
          h('div', { class: 'reactions' }, REACTIONS.map((r, i) => button(r, () => react(i), 'react', { 'aria-label': `React ${r}` }))))),
      update() {
        if (failed) { foot.replaceChildren(button('This strip did not load. Try again', load)); return; }
        if (!pages) return;
        const target = S.meta.reveal.shown;
        let turned = false;
        if (shown < target) {
          const catchUp = shown < 0 && target > 0;
          while (shown < target) { shown++; addPage(shown, !catchUp); }
          turned = true;
        }
        updateFoot();
        if (turned && shown) {
          // At the end, stop where the last sticker button and the verdict clear the bottom bar.
          const [stop, block] = shown === turns ? [verdict, 'end'] : [strip.lastElementChild, 'center'];
          requestAnimationFrame(() => stop.scrollIntoView({ block, behavior: calm() ? 'auto' : 'smooth' }));
        }
      },
    };
  },

  scores() {
    const round = G.tally(S.votes?.[S.meta.round], order());
    const totals = S.meta.totals ?? {};
    const ids = [...new Set([...order(), ...Object.keys(totals).filter((id) => S.players[id])])]
      .sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
    const top = totals[ids[0]] ?? 0;
    const winnerIds = top ? ids.filter((id) => totals[id] === top) : [];
    const won = G.awards(S.meta && S.votes?.[S.meta.round], order());
    const names = (list, tail = '') => (list.length > 3 ? `${list.length}-way tie` : list.length === 1 ? `${nameOf(list[0])}${tail}`
      : `${list.slice(0, -1).map(nameOf).join(', ')} and ${nameOf(list.at(-1))}`);
    const prizes = [
      won.artist && ['🎨', 'Best artist', `${names(won.artist.ids)} (${won.artist.count})`],
      won.guesser && ['😂', 'Funniest guesser', `${names(won.guesser.ids)} (${won.guesser.count})`],
      won.strip && ['⭐', 'Strip of the round', `${names(won.strip.owners, "'s strip")} (${won.strip.count} stickers)`],
    ].filter(Boolean);
    recordRound(S.code, S.meta.round, round[db.uid] ?? 0, Object.values(round).length ? Math.max(...Object.values(round)) : 0);
    const winners = winnerIds.map(nameOf);
    const tt = S.meta.teamTotals ?? {};
    const teamRound = [0, 1].map((t) => Object.entries(round).reduce((n, [id, v]) => n + (S.meta.teams?.[id] === t ? v : 0), 0));
    const teamTop = Math.max(tt[0] ?? 0, tt[1] ?? 0);
    const title = S.meta.teams && teamTop
      ? ((tt[0] ?? 0) === (tt[1] ?? 0) ? 'The teams are level' : `${G.TEAMS[(tt[0] ?? 0) > (tt[1] ?? 0) ? 0 : 1].name} are winning`)
      : !top ? 'No stickers given' : winners.length > 1 ? 'It is a tie' : `${winners[0]} is winning`;
    const teamBanner = S.meta.teams && h('div', { class: 'sheet teams', 'aria-label': 'Team scores' }, G.TEAMS.map((t, i) => h('div', { class: 'team' },
      h('span', {}, `${t.dot} ${t.name}`), h('b', {}, String(tt[i] ?? 0)), teamRound[i] > 0 && h('span', { class: 'tag' }, `+${teamRound[i]} this round`))));
    const gallery = galleryFor(S.meta.round);
    const foot = h('div', { class: 'stack' });
    const settings = () => db.tx(room('meta'), (m) => (m.phase === 'scores' ? { ...m, phase: 'lobby' } : undefined)).catch(() => {});
    recordGame().catch((e) => console.warn('record', e));
    return {
      el: h('section', { class: 'stack' }, topBar(title, `After round ${S.meta.round}`),
        top > 0 && mascot('cheer'), teamBanner,
        prizes.length > 0 && h('ul', { class: 'sheet awards', 'aria-label': 'Awards' }, prizes.map(([icon, what, who]) =>
          h('li', {}, h('span', { 'aria-hidden': 'true' }, icon), h('span', {}, h('b', {}, `${what}: `), who)))),
        h('ol', { class: 'sheet people scores' }, ids.map((id) => personRow(id, [
          winnerIds.includes(id) && h('span', { class: 'crown', role: 'img', 'aria-label': 'Winner' }, '👑'),
          round[id] && h('span', { class: 'tag' }, `+${round[id]} this round`), h('b', {}, String(totals[id] ?? 0))]))), gallery.el, foot),
      update() {
        gallery.update();
        this.foot();
      },
      foot: whenChanged(() => [S.meta.host], () => foot.replaceChildren(...(isHost()
        ? [button('Rematch with the same crew', startRound), button('Finish the night', finishNight, 'btn quiet'), button('Change settings', settings, 'btn quiet')]
        : [h('p', { class: 'status' }, `Waiting for ${nameOf(S.meta.host)} to start the next round.`)]))),
    };
  },
};

function floatReactions(fx) {
  const first = !S.fxReady;
  S.fxReady = true;
  for (const [id, r] of Object.entries(fx ?? {})) {
    if (S.fxSeen[id] === r.n) continue;
    S.fxSeen[id] = r.n;
    if (first || !REACTIONS[r.e] || S.meta?.phase !== 'reveal') continue;
    const el = h('div', { class: 'float', style: `left:${10 + Math.random() * 70}%`, 'aria-hidden': 'true' }, REACTIONS[r.e], h('small', {}, nameOf(id)));
    document.body.append(el);
    setTimeout(() => el.remove(), 2200);
  }
}

let lock = null;
async function keepAwake() {
  const want = S.meta && S.meta.phase !== 'lobby' && !document.hidden;
  try {
    if (want && !lock) {
      lock = await navigator.wakeLock?.request('screen') ?? null;
      lock?.addEventListener('release', () => { lock = null; });
    } else if (!want && lock) await lock.release();
  } catch { lock = null; }
}

// ---------- new versions ----------
// Asks the server which version is published. An older copy updates itself, but only at a safe moment:
// on the home screen or in the lobby (the room is rejoined by itself), never in the middle of a game.
let offered = null; // the newer version we know about
async function checkForUpdate() {
  try {
    const text = await (await fetch(`js/version.js?check=${Date.now()}`, { cache: 'no-store' })).text();
    const latest = /VERSION = '(\d{4}\.\d{2}\.\d{2}\.\d{2})'/.exec(text)?.[1];
    // The numbers are zero-padded, so plain text order is date order.
    if (!latest || latest <= VERSION) return;
    offered = latest;
    applyUpdate();
  } catch { /* offline or blocked: try again later */ }
}
let updating = false;
function applyUpdate() {
  if (!offered || updating) return;
  const typing = document.activeElement?.matches('textarea, input:not([type=radio]):not([type=checkbox])');
  const safe = (query.has('tv') || ['home', 'lobby'].includes(document.body.dataset.screen)) && !typing && !document.querySelector('dialog[open]');
  // If reloading did not bring the new version, do not loop: leave it to the button.
  let tried = false;
  try { tried = sessionStorage.getItem(`updated:${slot ?? ''}`) === offered; } catch { tried = true; }
  if (safe && !tried) {
    updating = true;
    sessionStorage.setItem(`updated:${slot ?? ''}`, offered);
    document.getElementById('update')?.remove();
    toast('Updating to the new version...');
    setTimeout(refreshGame, 900);
    return;
  }
  const note = tried ? `A new version is ready (${offered}).` : 'A new version will load after this game.';
  const shown = document.getElementById('update');
  if (shown?.dataset.note === note || S.dismissed === offered) return;
  const banner = h('div', { id: 'update', role: 'status', 'data-note': note }, h('span', {}, note),
    tried && button('Refresh', refreshGame, 'btn small'),
    button('OK', () => { S.dismissed = offered; banner.remove(); }, 'link', { 'aria-label': 'Dismiss update notice' }));
  shown?.remove();
  document.body.append(banner);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
function watchForUpdates() {
  checkForUpdate();
  setInterval(checkForUpdate, 5 * 60000);
  setInterval(applyUpdate, 2000);
}

// ---------- stats kept on this phone only ----------
function recordRound(code, round, mine, best) {
  const key = `${code}:${round}`;
  if (!code || box.get('statsFor') === key) return;
  box.set('statsFor', key);
  const t = box.get('stats', { rounds: 0, stickers: 0, wins: 0, bestRound: 0 });
  const next = { rounds: t.rounds + 1, stickers: t.stickers + mine, wins: t.wins + (mine > 0 && mine === best ? 1 : 0), bestRound: Math.max(t.bestRound, mine) };
  box.set('stats', next);
  const won = [...HATS.filter((x) => x.got(next) && !x.got(t)).map((x) => x.name),
    ...Object.entries(EARNED).filter(([, x]) => x.got(next) && !x.got(t)).map(([id]) => `${id} theme`)];
  if (won.length) toast(`Unlocked: ${won.join(' and ')}! See My stats.`);
}
function statsDialog() {
  const t = box.get('stats', { rounds: 0, stickers: 0, wins: 0, bestRound: 0 });
  const wear = (extra) => { me.face = withExtra(me.face, extra); box.set('face', me.face); toast('Looking good. It shows the next time you join a room.'); if (!S.code) { screen.key = null; render(); } };
  const rewards = h('ul', { class: 'rules plain unlocks' }, HATS.map((x) => h('li', {}, face(withExtra(me.face, x.extra)), h('span', {}, h('b', {}, `${x.name} `), x.got(t) ? 'Unlocked' : `Locked: ${x.how}`),
    x.got(t) && button('Wear', () => wear(x.extra), 'btn small quiet'))),
    Object.entries(EARNED).map(([id, x]) => h('li', {}, h('span', {}, h('b', {}, `${id[0].toUpperCase()}${id.slice(1)} theme `), x.got(t) ? 'Unlocked: pick it in Settings' : `Locked: ${x.how}`))));
  dialog('My stats', h('div', { class: 'stack' }, t.rounds
    ? h('ul', { class: 'rules plain' },
      h('li', {}, h('b', {}, `${t.rounds} `), 'rounds played'),
      h('li', {}, h('b', {}, `${t.stickers} `), 'stickers earned'),
      h('li', {}, h('b', {}, `${t.wins} `), 'rounds won'),
      h('li', {}, h('b', {}, `${t.bestRound} `), 'stickers in your best round'))
    : h('p', {}, 'Nothing yet. Play a round and your stickers will show up here. They are kept on this phone only.'), h('h3', {}, 'Rewards'), rewards));
}

// ---------- small touches ----------
document.addEventListener('click', (e) => { if (e.target.closest?.('button, .choice label, .switch')) sfx('tap'); }, true);
function welcome() {
  if (slot || box.get('welcomed')) return;
  box.set('welcomed', true);
  dialog('Welcome!', h('ol', { class: 'rules' },
    h('li', {}, h('b', {}, 'Pick '), 'a secret phrase.'),
    h('li', {}, h('b', {}, 'Draw '), 'the phrase you are handed, then pass it on.'),
    h('li', {}, h('b', {}, 'Guess '), 'what the next drawing is. Nobody gets it right.'),
    h('li', {}, 'Then unfold the strips together and give out stickers.')),
  [["Let's play", () => {}, 'btn']]);
}

// ---------- boot ----------
// Android Chrome says when the game can be installed. We keep that offer and show our own banner,
// but only on the home screen (never mid-game), and not again for a week after "Not now".
const WEEK = 7 * 86400000;
async function installGame() {
  const offer = installPrompt;
  installPrompt = null;
  document.getElementById('install')?.remove();
  try { await offer?.prompt(); await offer?.userChoice; } catch (e) { console.warn('install', e); }
}
function offerInstall() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!installPrompt || standalone || S.code || document.getElementById('install')) return;
  if (Date.now() - box.get('installNo', 0) < WEEK) return;
  const banner = h('div', { id: 'install', role: 'status' },
    h('span', {}, "You can install this game on your phone."),
    button('Install', installGame, 'btn small'),
    button('Not now', () => { box.set('installNo', Date.now()); banner.remove(); }, 'link', { 'aria-label': 'Dismiss install notice' }));
  document.body.append(banner);
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; offerInstall(); });
addEventListener('appinstalled', () => { installPrompt = null; document.getElementById('install')?.remove(); });
document.addEventListener('visibilitychange', keepAwake);
navigator.serviceWorker?.register(`./sw.js?v=${VERSION}`).catch((e) => console.warn('service worker', e));

async function boot() {
  app.replaceChildren(SCREENS.loading().el);
  try {
    const emulator = dev && query.has('emu');
    const config = emulator ? { apiKey: 'demo', projectId: 'demo-horse', databaseURL: 'https://demo-horse-default-rtdb.firebaseio.com' } : firebaseConfig;
    const online = config && !(dev && query.has('local'));
    const { createBackend } = await import(online ? './backend-firebase.js' : './backend-local.js');
    db = await createBackend({ config, emulator, slot });
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('section', { class: 'middle' }, logo(),
      h('p', { class: 'lead' }, navigator.onLine ? 'Could not reach the game server.' : 'You are offline. The game needs a connection to play with others.'),
      button('Try again', () => location.reload())));
    return;
  }
  watchForUpdates();
  if (query.has('tv')) { // a big screen: only watches the room
    const { startTv } = await import('./tv.js');
    startTv({ db, code: query.get('tv'), box, link: siteLink(), version: VERSION });
    return;
  }
  const banner = document.getElementById('offline');
  let offlineTimer;
  db.onConnection((up) => {
    clearTimeout(offlineTimer);
    if (up) banner.hidden = true;
    else offlineTimer = setTimeout(() => { banner.hidden = false; }, 3000);
  });
  setInterval(tick, 250);
  setTimeout(() => { if (!S.code) welcome(); }, 900);
  // Coming back after the phone closed the app: go straight back to the room.
  const last = box.get('last');
  const linked = G.cleanCode(query.get('r') ?? '');
  if (last && me.name && Date.now() - last.at < 3 * 3600000 && (!linked || linked === last.code)) {
    try {
      if (await db.get(`rooms/${last.code}/players/${db.uid}`)) { await joinRoom(last.code); return; }
    } catch (e) { console.warn('rejoin', e); }
    box.del('last');
  }
  render();
}
applyTheme();
document.getElementById('version').textContent = `Version ${VERSION}`;
boot();
