// Plays a whole match across the phones on table.html, through the real buttons and canvas.
// In the console: await bot.play()
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const docs = () => [...document.querySelectorAll('iframe:not(#tvframe)')].map((f) => f.contentDocument); // a TV frame is not a player
const screenOf = (d) => d.body?.dataset.screen;
async function until(what, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Timed out: ${what}. Screens: ${docs().map(screenOf).join(', ')}`);
    await sleep(40);
  }
}
const find = (d, label) => [...d.querySelectorAll('button')].find((b) => label.test(b.textContent) && !b.disabled);
const press = async (d, label) => {
  const b = await until(`button ${label}`, () => find(d, label));
  if (window.botPace) await sleep(window.botPace); // set window.botPace = 800 to watch a match in slow motion
  b.click();
};

function scribble(d, seed) {
  const c = d.querySelector('canvas.page');
  const b = c.getBoundingClientRect();
  const fire = (type, x, y) => c.dispatchEvent(new d.defaultView.PointerEvent(type, {
    pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: b.left + x * b.width, clientY: b.top + y * b.height,
  }));
  for (let k = 0; k < 3; k++) {
    d.querySelectorAll('.inks input')[(seed + k * 3) % 9].click();
    const at = (t) => [0.5 + (0.12 + k * 0.1) * Math.cos(t * (seed % 3 + 1)), 0.5 + (0.12 + k * 0.1) * Math.sin(t * (k + 1))];
    fire('pointerdown', ...at(0));
    for (let t = 0.1; t < 6.3; t += 0.1) fire('pointermove', ...at(t));
    fire('pointerup', ...at(6.3));
  }
}

export async function join() {
  const all = docs();
  await until('home screens', () => all.every((d) => screenOf(d) === 'home'));
  all.forEach((d, i) => { d.getElementById('name').value = ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal'][i]; });
  await press(all[0], /Start a room/);
  const code = (await until('room code', () => all[0].querySelector('.code'))).textContent;
  for (const d of all.slice(1)) { d.getElementById('code').value = code.toLowerCase(); await press(d, /^Join$/); }
  await until('everyone in', () => all.every((d) => d.querySelectorAll('.people li').length === all.length));
  return code;
}

export async function round() {
  const all = docs();
  const n = all.length;
  const turns = n % 2 ? n - 1 : n;
  const names = all.map((_, i) => ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal'][i]);
  await press(all[0], /Start the game|Play another round/);
  const picks = {};
  for (let step = 0; step <= turns; step++) {
    const want = step === 0 ? 'phrase' : step % 2 ? 'draw' : 'guess';
    await until(`everyone on ${want}`, () => all.every((d) => screenOf(d) === want));
    for (const [i, d] of all.entries()) {
      if (want === 'phrase') {
        const b = d.querySelectorAll('.pick')[i % 3];
        picks[names[i]] = b.textContent;
        b.click();
      } else if (want === 'draw') {
        await until('phrase shown', () => d.querySelector('.phrase').textContent !== '...');
        scribble(d, i + step);
        await press(d, /Hand it in/);
      } else {
        d.getElementById('guess').value = `${names[i]} guess ${step}`;
        await press(d, /^Send$/);
      }
    }
  }
  const strips = [];
  for (let chain = 0; chain < n; chain++) {
    await until('same strip everywhere', () => all.every((d) => screenOf(d) === 'reveal' && d.querySelector('.top .note').textContent.startsWith(`Strip ${chain + 1} of ${n}`)));
    // Seats follow joining order, so read whose strip this is from the screen.
    const owner = all[0].querySelector('h1').textContent.replace(/'s strip$/, '');
    const presenter = all[names.indexOf(owner)];
    for (let shown = 0; shown <= turns; shown++) {
      await until(`page ${shown}`, () => all.every((d) => d.querySelectorAll('.strip li').length === shown + 1));
      if (shown < turns) await press(presenter, /Unfold the next page/);
    }
    const list = [...all[0].querySelectorAll('.strip li')].map((li) => `${li.querySelector('.by').textContent}: ${li.querySelector('.says')?.textContent ?? (li.querySelector('canvas') ? '[drawing]' : '[blank]')}`);
    if (!list[0].endsWith(picks[owner])) throw new Error(`Wrong phrase on strip ${chain}: ${list[0]}`);
    strips.push(list);
    for (const d of all) (await until('a sticker button', () => d.querySelector('.sticker'))).click();
    await until('all votes', () => all.every((d) => d.querySelector('.dock .note')?.textContent.startsWith(`${n} of ${n}`)));
    await press(presenter, /Open .*strip|See who won/);
  }
  await until('scores', () => all.every((d) => screenOf(d) === 'scores'));
  const scores = all.map((d) => [...d.querySelectorAll('.scores li')].map((li) => `${li.querySelector('.who').textContent} ${li.querySelector('b').textContent}`).join(', '));
  if (new Set(scores).size !== 1) throw new Error('Phones disagree on the scores');
  return { strips, scores: scores[0], title: all[0].querySelector('h1').textContent };
}

export async function play() { const code = await join(); return { code, ...(await round()) }; }
