// Practice mode: a tiny shared database in localStorage, so tabs in one browser can play together.
// Same interface as backend-firebase.js.
const KEY = 'not-a-horse-practice-db';
const read = () => JSON.parse(localStorage.getItem(KEY) ?? '{}');
const at = (tree, path) => path.split('/').reduce((n, k) => (n == null ? null : n[k] ?? null), tree);

function put(tree, path, value) {
  const keys = path.split('/');
  const last = keys.pop();
  let node = tree;
  for (const k of keys) node = node[k] ??= {};
  if (value === null || value === undefined) delete node[last];
  else node[last] = value;
}

export async function createBackend({ slot }) {
  const channel = new BroadcastChannel(KEY);
  const subs = new Set();
  const uidKey = `not-a-horse-practice-uid:${slot ?? ''}`;
  let uid = sessionStorage.getItem(uidKey);
  if (!uid) sessionStorage.setItem(uidKey, (uid = `p${Math.random().toString(36).slice(2, 10)}`));

  const emit = () => {
    const tree = read();
    for (const s of [...subs]) {
      const json = JSON.stringify(at(tree, s.path));
      if (json !== s.last) { s.last = json; s.cb(JSON.parse(json)); }
    }
  };
  channel.onmessage = emit;

  const change = (fn) => navigator.locks.request(KEY, () => {
    const tree = read();
    const result = fn(tree);
    localStorage.setItem(KEY, JSON.stringify(tree));
    channel.postMessage(1);
    queueMicrotask(emit);
    return result;
  });

  return {
    kind: 'practice',
    uid,
    now: () => Date.now(),
    serverTime: () => Date.now(),
    on(path, cb) {
      const s = { path, cb, last: undefined };
      subs.add(s);
      queueMicrotask(emit);
      return () => subs.delete(s);
    },
    get: async (path) => at(read(), path),
    update: (map) => change((tree) => {
      for (const [p, v] of Object.entries(map)) {
        if (v !== null && /^rooms\/\w+\/entries\//.test(p) && at(tree, p)) throw new Error('already submitted');
      }
      for (const [p, v] of Object.entries(map)) put(tree, p, v);
    }),
    tx: (path, fn) => change((tree) => {
      const next = fn(at(tree, path));
      if (next === undefined) return false;
      put(tree, path, next);
      return true;
    }),
    presence(path) {
      const parent = path.slice(0, path.lastIndexOf('/'));
      const mark = (v) => change((tree) => { if (at(tree, parent)) put(tree, path, v); });
      const gone = () => mark(false);
      const back = () => mark(true);
      addEventListener('pagehide', gone);
      addEventListener('pageshow', back);
      mark(true);
      return async () => { removeEventListener('pagehide', gone); removeEventListener('pageshow', back); };
    },
    onConnection: (cb) => { cb(true); return () => {}; },
    async tidy() { /* practice rooms live only in this browser */ },
  };
}
