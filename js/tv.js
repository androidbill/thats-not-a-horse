// The TV screen. It only watches a room: it never plays, never moves the game on and never writes anything but its own "I am a TV" mark.
import { h, s, face } from './dom.js';
import * as G from './game.js';
import * as C from './club.js';
import { decode, paint, replay } from './pad.js';
import { qrMatrix } from './qr.js';
import { PACKS } from './prompts.js';
import { logo, mascot } from './logo.js';
import { confetti, sfx } from './fx.js';

const VERB = { phrase: 'started with', draw: 'drew', guess: 'guessed' };

export async function startTv({ db, code, box, link, version }) {
  document.body.dataset.screen = 'tv';
  const root = document.getElementById('app');
  root.classList.add('tv-root');
  let T = {};
  let view = null;
  let key = '';
  let offs = [];
  let timer = null;

  const nameOf = (id) => T.meta?.roster?.[id]?.name ?? T.players?.[id]?.name ?? 'Someone';
  const faceOf = (id) => T.meta?.roster?.[id]?.face ?? T.players?.[id]?.face ?? 0;
  const order = () => T.meta?.order ?? [];
  const joinLink = () => `${link}?r=${code}`;
  const exit = () => { location.href = link; };

  async function wakeLock() {
    try { if (navigator.wakeLock && !document.hidden) await navigator.wakeLock.request('screen'); } catch { /* optional */ }
  }
  document.addEventListener('visibilitychange', wakeLock);
  wakeLock();

  // ---------- choosing a room ----------
  function picker(message) {
    clearInterval(timer);
    offs.forEach((off) => off());
    offs = [];
    const input = h('input', { id: 'tvcode', class: 'tv-code-input', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'HORSE', value: box.get('tvCode') ?? '' });
    const error = h('p', { class: 'error', role: 'alert' }, message ?? '');
    const form = h('form', { class: 'tv-form', onsubmit: (e) => { e.preventDefault(); connect(G.cleanCode(input.value)); } },
      h('label', { for: 'tvcode' }, 'Room code from the phones'), input, h('button', { class: 'btn' }, 'Show this room'), error,
      h('button', { type: 'button', class: 'link', onclick: exit }, 'Leave TV mode'));
    root.replaceChildren(h('section', { class: 'tv tv-pick' }, logo(), h('h1', {}, 'TV screen'),
      h('p', { class: 'lead' }, 'Phones play. This screen shows the room code, who is still drawing, and every strip as it unfolds.'), form));
    input.focus();
  }

  async function connect(want) {
    if (!G.isCode(want)) { picker('The room code is a five-letter word.'); return; }
    try {
      if (!(await db.get(`rooms/${want}/meta`))) { picker(`There is no room called ${want}. Start one on a phone first.`); return; }
      code = want;
      box.set('tvCode', code);
      history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(location.search)), tv: code })}`); // a reload comes back to this room
      await db.update({ [`rooms/${code}/tvs/${db.uid}`]: true }); // lets this screen read the room
    } catch (e) { console.warn('tv', e); picker('Could not connect to that room.'); return; }
    T = {};
    key = '';
    for (const name of ['meta', 'players', 'done', 'votes', 'fav', 'duel']) {
      offs.push(db.on(`rooms/${code}/${name}`, (v) => { T[name] = v; if (name === 'meta' && v === null) closed(); else render(); }));
    }
    timer = setInterval(() => view?.update?.(), 250);
    render();
  }
  function closed() {
    clearInterval(timer);
    offs.forEach((off) => off());
    offs = [];
    root.replaceChildren(h('section', { class: 'tv tv-pick' }, logo(), h('h1', {}, 'That room has closed'),
      h('button', { class: 'btn', onclick: () => picker() }, 'Show another room')));
  }

  // ---------- views ----------
  const chips = (ids, doneFor) => h('ul', { class: 'tv-chips' }, ids.map((id) =>
    h('li', { class: [T.players?.[id]?.online === false ? 'away' : '', doneFor?.(id) ? 'done' : ''].join(' ').trim() },
      face(faceOf(id)), h('span', { class: 'who' }, nameOf(id)), doneFor?.(id) && h('span', { class: 'tick', 'aria-label': 'done' }, '✓'))));

  function lobby() {
    const m = qrMatrix(joinLink());
    const qr = m && s('svg', { viewBox: `-3 -3 ${m.length + 6} ${m.length + 6}`, class: 'tv-qr', role: 'img', 'aria-label': 'QR code to join', 'shape-rendering': 'crispEdges' },
      s('path', { d: m.flatMap((r, y) => r.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') }));
    const list = h('div', {});
    const status = h('p', { class: 'tv-status', role: 'status' });
    const el = h('section', { class: 'tv tv-lobby' },
      h('div', { class: 'tv-left' }, logo(),
        h('p', { class: 'tv-say' }, 'Join on your phone'), h('p', { class: 'tv-url' }, link.replace(/^https?:\/\//, '')),
        h('p', { class: 'tv-say' }, 'Room code'), h('div', { class: 'tv-coderow' }, h('p', { class: 'tv-code' }, code), qr)),
      h('div', { class: 'tv-right' }, h('h2', {}, 'Who is here'), list, status));
    return {
      el,
      update() {
        const ids = Object.keys(T.players ?? {}).sort((a, b) => (T.players[a].joined - T.players[b].joined) || (a < b ? -1 : 1));
        list.replaceChildren(chips(ids));
        const st = T.meta?.settings ?? {};
        const online = ids.filter((id) => T.players[id].online).length;
        const short = (st.game === 'duel' ? 2 : G.MIN_PLAYERS) - online;
        status.textContent = `${PACKS[st.pack]?.label ?? 'Everyday silly'} · ${G.MODES[st.mode ?? 'classic'] ?? 'Classic'} · ${G.PACE[st.pace]?.label ?? 'Normal'}. ${
          short > 0 ? `Waiting for ${short} more player${short > 1 ? 's' : ''}.` : `Waiting for ${nameOf(T.meta?.host)} to start.`}`;
      },
    };
  }

  function play() {
    const { round, step, turns } = T.meta;
    const type = G.typeOf(step);
    const headline = { phrase: 'Pick a secret phrase', draw: 'Draw it!', guess: 'What is it?' }[type];
    const sub = { phrase: 'Phones out. Choose something drawable.', draw: 'Draw the phrase on your phone.', guess: 'Look at the drawing, then say what it is.' }[type];
    const clock = h('p', { class: 'tv-clock', role: 'timer' });
    const list = h('div', {});
    const twist = G.twistFor(T.meta.settings, round, step);

    return {
      el: h('section', { class: 'tv tv-play' }, h('p', { class: 'tv-step' }, `Round ${round} · page ${step + 1} of ${turns + 1}`),
        h('h1', {}, headline), h('p', { class: 'tv-say' }, sub), twist && h('p', { class: 'tv-twist' }, `${G.TWISTS[twist][0]}: ${G.TWISTS[twist][1]}`), clock, list),
      update() {
        const left = T.meta.deadline ? Math.max(0, Math.ceil((T.meta.deadline - db.now()) / 1000)) : null;
        clock.textContent = left === null ? '' : left;
        clock.hidden = left === null;
        list.replaceChildren(chips(order(), (id) => !!T.done?.[round]?.[step]?.[id]));
      },
    };
  }

  function reveal() {
    const { round, reveal: r, turns } = T.meta;
    const chain = r.chain;
    const n = order().length;
    const owner = order()[chain];
    let pages = null;
    let shown = -1;
    const stage = h('div', { class: 'tv-stage' });
    const film = h('ol', { class: 'tv-film' });
    const foot = h('p', { class: 'tv-foot', role: 'status' });
    const authorAt = (step) => order()[G.authorOf(chain, step, n)];
    db.get(`rooms/${code}/entries/${round}/${chain}`).then((v) => { pages = v ?? {}; view?.update(); }).catch(() => { pages = {}; view?.update(); });
    const card = (step, big, animate) => {
      const e = pages[step] ?? { missing: true };
      const type = G.typeOf(step);
      let body;
      if (type === 'draw') {
        const strokes = decode(e.art);
        if (!strokes.length) body = h('p', { class: 'tv-text' }, e.missing ? '(ran out of time)' : 'Nothing at all');
        else { body = h('canvas', { width: 1000, height: 1000 }); if (animate) setTimeout(() => replay(body, strokes), 300); else paint(body, strokes); }
      } else body = h('p', { class: 'tv-text' }, e.missing ? '(ran out of time)' : e.text ?? '...');
      const by = authorAt(step);
      return h('div', { class: `tv-card${type === 'draw' ? ' art' : ''}` }, body,
        big && h('p', { class: 'tv-by' }, face(faceOf(by)), `${nameOf(by)} ${VERB[type]}`));
    };
    return {
      el: h('section', { class: 'tv tv-reveal' },
        h('header', {}, h('h1', {}, `${nameOf(owner)}'s strip`), h('p', { class: 'tv-step' }, `Strip ${chain + 1} of ${n}`)), stage, film, foot),
      update() {
        const target = T.meta.reveal?.shown;
        if (!pages || target === undefined || target === shown) { this.votes?.(); return; }
        const fresh = shown >= 0;
        shown = target;
        if (fresh) sfx('page');
        stage.replaceChildren(card(shown, true, fresh));
        film.replaceChildren(...Array.from({ length: shown + 1 }, (_, step) => h('li', { class: step === shown ? 'now' : '' }, card(step, false, false))));
        this.votes();
      },
      votes() {
        if (shown !== turns) { foot.textContent = ''; return; }
        const [first, last] = [pages[0]?.text ?? '...', pages[turns]?.text ?? '...'];
        const given = Object.keys(T.votes?.[round]?.[chain] ?? {}).length;
        foot.textContent = `${G.survived(first, last) ? 'It survived!' : `"${first}" became "${last}"`}  ·  ${given} of ${n} stickers given`;
      },
    };
  }

  function scores() {
    const round = T.meta.round;
    const totals = T.meta.totals ?? {};
    const ids = [...new Set([...order(), ...Object.keys(totals)])].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
    const top = totals[ids[0]] ?? 0;
    const gained = G.tally(T.votes?.[round], order());
    const won = G.awards(T.votes?.[round], order());
    const names = (list) => (list.length > 3 ? `${list.length}-way tie` : list.map(nameOf).join(' and '));
    const prizes = [
      won.artist && ['🎨', 'Best artist', `${names(won.artist.ids)} (${won.artist.count})`],
      won.guesser && ['😂', 'Funniest guesser', `${names(won.guesser.ids)} (${won.guesser.count})`],
      won.strip && ['⭐', 'Strip of the round', `${won.strip.owners.length === 1 ? `${nameOf(won.strip.owners[0])}'s strip` : names(won.strip.owners)} (${won.strip.count} stickers)`],
    ].filter(Boolean);
    if (top) { sfx('win'); confetti(); }
    const tt = T.meta.teamTotals ?? {};
    const teamTop = Math.max(tt[0] ?? 0, tt[1] ?? 0);
    const title = T.meta.teams && teamTop
      ? ((tt[0] ?? 0) === (tt[1] ?? 0) ? 'The teams are level' : `${G.TEAMS[(tt[0] ?? 0) > (tt[1] ?? 0) ? 0 : 1].name} are winning`)
      : !top ? 'No stickers given' : ids.filter((id) => totals[id] === top).length > 1 ? 'It is a tie' : `${nameOf(ids[0])} is winning`;
    const favLine = h('p', { class: 'tv-say' });
    return {
      update() {
        const f = G.favourites(T.fav?.[round], order());
        favLine.textContent = f.top.length ? `⭐ Gallery favourite: ${f.top.map((c) => `${nameOf(order()[c])}'s strip`).join(' and ')} (${f.max} vote${f.max === 1 ? '' : 's'})` : 'On your phones: vote for your favourite strip in the gallery.';
      },
      el: h('section', { class: 'tv tv-scores' }, top > 0 && mascot('cheer'), h('h1', {}, title),
        T.meta.teams && h('div', { class: 'tv-teams' }, G.TEAMS.map((t, i) => h('div', { class: 'tv-team' }, `${t.dot} ${t.name}`, h('b', {}, String(tt[i] ?? 0))))),
        h('p', { class: 'tv-step' }, `After round ${round}`),
        h('div', { class: 'tv-board' },
          h('ol', { class: 'tv-rank', style: `--n:${ids.length}` }, ids.map((id) => h('li', {}, face(faceOf(id)), h('span', { class: 'who' }, nameOf(id)),
            top > 0 && totals[id] === top && h('span', { class: 'crown' }, '👑'), gained[id] && h('span', { class: 'tag' }, `+${gained[id]}`), h('b', {}, String(totals[id] ?? 0))))),
          prizes.length > 0 && h('ul', { class: 'tv-prizes' }, prizes.map(([icon, what, who]) => h('li', {}, h('span', {}, icon), h('span', {}, h('b', {}, `${what}: `), who))))),
        favLine, h('p', { class: 'tv-say' }, `${nameOf(T.meta.host)} can start the next round from their phone.`)),
    };
  }

  function duel() {
    const { turn, turns, drawer } = T.meta.duel;
    const canvas = h('canvas', { width: 1000, height: 1000, role: 'img', 'aria-label': 'The live drawing' });
    const mask = h('p', { class: 'tv-mask' });
    const head = h('h1', {});
    const clock = h('p', { class: 'tv-clock', role: 'timer' });
    const list = h('ul', { class: 'tv-guesses' });
    const result = h('p', { class: 'tv-say', role: 'status' });
    let painted = null;
    let celebrated = false;
    paint(canvas, []);
    return {
      el: h('section', { class: 'tv tv-duel' }, canvas,
        h('div', {}, h('p', { class: 'tv-step' }, `Turn ${turn + 1} of ${turns}`), head, mask, clock, result, list)),
      update() {
        const d = T.meta.duel;
        const l = T.duel?.live;
        if (l?.turn === turn && l.art !== painted) { painted = l.art; paint(canvas, decode(painted)); }
        head.textContent = `${nameOf(drawer)} is drawing · score ${d.score}`;
        const hint = T.duel?.hint;
        mask.textContent = d.answer ? d.answer : hint?.turn === turn ? hint.mask : '';
        const left = d.status === 'live' && d.deadline ? Math.max(0, Math.ceil((d.deadline - db.now()) / 1000)) : null;
        clock.textContent = left ?? '';
        clock.hidden = left === null;
        const guesses = Object.values(T.duel?.guesses?.[turn] ?? {});
        list.replaceChildren(...guesses.slice(-6).map((g) => h('li', {}, `${nameOf(g.by)}: ${g.text}`)));
        result.textContent = d.status === 'solved' ? `🎉 Got it! +${d.points} each` : d.status === 'timeout' ? "⏱ Time's up" : d.status === 'pass' ? 'Passed' : '';
        if (d.status === 'solved' && !celebrated) { celebrated = true; sfx('win'); confetti(); }
      },
    };
  }

  function duelEnd() {
    const d = T.meta.duel;
    const [a, b] = order();
    const solved = d.history.filter((p) => p.status === 'solved').length;
    if (d.score > 0) { sfx('win'); confetti(); }
    return {
      el: h('section', { class: 'tv tv-scores' }, d.score > 0 && mascot('cheer'),
        h('h1', {}, `${nameOf(a)} and ${nameOf(b)}: ${d.score} points`), h('p', { class: 'tv-step' }, `${solved} of ${d.history.length} guessed`),
        h('ol', { class: 'tv-rank', style: `--n:${d.history.length}` }, d.history.map((p) => h('li', {},
          h('span', { class: 'who' }, `${p.status === 'solved' ? '✓' : '✗'} ${p.answer ?? '?'}`), h('span', { class: 'tag' }, `${nameOf(p.drawer)} drew`), h('b', {}, p.points ? `+${p.points}` : '0')))),
        h('p', { class: 'tv-say' }, `${nameOf(T.meta.host)} can start the next game from their phone.`)),
    };
  }

  function finale() {
    const list = h('div', { class: 'tv-finale' });
    const club = T.meta.club;
    setTimeout(async () => {
      const games = C.listOf(C.isClubId(club) ? await db.get(`clubs/${club}/games`).catch(() => null) : null);
      const f = C.finale(games, db.now());
      const card = (icon, what, who, note) => h('div', { class: 'tv-team' }, `${icon} ${what}`, h('b', {}, who), note && h('span', {}, note));
      list.replaceChildren(...[
        f.champion && card('🏆', 'Champion', f.champion.names.join(' and '), `${f.champion.count} stickers`),
        f.artist && card('🎨', 'Best artist', f.artist.names.join(' and ')),
        f.guesser && card('😂', 'Funniest guesser', f.guesser.names.join(' and ')),
        f.top && card('⭐', 'Strip of the night', `${f.top.owner}'s`, `"${f.top.first}" became "${f.top.last}"`),
        f.wreck && card('🚂', 'Trainwreck', `"${f.wreck.first}"`, `ended as "${f.wreck.last}"`),
        f.duo && card('🤝', 'Best duo', f.duo.names.join(' and '), `${f.duo.score} points`),
      ].filter(Boolean));
      if (f.champion) { sfx('win'); confetti(); }
    }, 900);
    return { el: h('section', { class: 'tv tv-scores' }, mascot('cheer'), h('h1', {}, "That's the night"), list) };
  }

  function render() {
    const m = T.meta;
    if (!m || !T.players) return;
    const next = m.phase === 'lobby' ? 'lobby' : m.phase === 'duel' ? `duel:${m.round}:${m.duel.turn}` : m.phase === 'duelend' ? `duelEnd:${m.round}` : m.phase === 'finale' ? `finale:${m.round}` : m.phase === 'play' ? `play:${m.round}:${m.step}` : m.phase === 'reveal' ? `reveal:${m.round}:${m.reveal.chain}` : `scores:${m.round}`;
    if (next !== key) {
      key = next;
      view = { lobby, play, reveal, scores, duel, duelEnd, finale }[next.split(':')[0]]();
      root.replaceChildren(view.el);
    }
    view.update?.();
  }

  const given = G.cleanCode(code ?? '');
  if (G.isCode(given)) connect(given); else picker();
  return { version };
}
