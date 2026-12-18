// Real multiplayer: Firebase Realtime Database with anonymous sign-in.
const SDK = 'https://www.gstatic.com/firebasejs/12.8.0';
const DAY = 86400000;

export async function createBackend({ config, emulator, slot }) {
  const [{ initializeApp }, A, D] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-database.js`),
  ]);
  const app = initializeApp(config);
  // A dev "slot" gives each test phone on one page its own identity.
  const auth = A.initializeAuth(app, {
    persistence: slot ? A.inMemoryPersistence : [A.indexedDBLocalPersistence, A.browserLocalPersistence],
  });
  const db = D.getDatabase(app);
  if (emulator) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    D.connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  await auth.authStateReady();
  const user = auth.currentUser ?? (await A.signInAnonymously(auth)).user;

  let skew = 0;
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { skew = s.val() ?? 0; });
  const now = () => Date.now() + skew;
  const connected = (cb) => D.onValue(D.ref(db, '.info/connected'), (s) => cb(s.val() === true));

  return {
    kind: 'firebase',
    uid: user.uid,
    now,
    serverTime: () => D.serverTimestamp(),
    on: (path, cb) => D.onValue(D.ref(db, path), (s) => cb(s.val()), (e) => console.warn(path, e.code)),
    get: async (path) => (await D.get(D.ref(db, path))).val(),
    update: (map) => D.update(D.ref(db), map),
    tx: async (path, fn) => (await D.runTransaction(
      D.ref(db, path), (v) => (v === null ? null : fn(v)), { applyLocally: false })).committed,
    presence(path) {
      const r = D.ref(db, path);
      const off = connected(async (up) => {
        if (!up) return;
        try { await D.onDisconnect(r).set(false); await D.set(r, true); } catch { /* no longer in the room */ }
      });
      return async () => { off(); await D.onDisconnect(r).cancel(); };
    },
    onConnection: connected,
    // Abandoned rooms would slowly fill the free tier, so codes are filed by day, and the rules
    // let anyone list and clear a day once it is over two days old. Failures here never affect play.
    async tidy(code) {
      const today = Math.floor(now() / DAY);
      const drop = (path) => D.remove(D.ref(db, path)).catch(() => {});
      await D.set(D.ref(db, `days/${today}/t`), D.serverTimestamp()).catch(() => {}); // already open today
      await D.set(D.ref(db, `days/${today}/codes/${code}`), true);
      const old = Array.from({ length: 28 }, (_, i) => today - 3 - i);
      await Promise.all(old.map(async (day) => {
        const found = (await D.get(D.ref(db, `days/${day}`)).catch(() => null))?.val();
        if (!found) return;
        for (const c of Object.keys(found.codes ?? {})) { await drop(`rooms/${c}`); await drop(`index/${c}`); }
        await drop(`days/${day}`);
      }));
    },
  };
}
