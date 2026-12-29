// What you told the app about streamers. Kept on this phone only.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const KNOWN = 'll.known', MARKS = 'll.marks', MAX = 400;

export const book = {
  /** Remembered streamers: {id: {login, name, t}} */
  get known() { return read(KNOWN, {}); },
  has(id) { return id in this.known; },
  remember(x, on = true) { const k = this.known; if (on) k[x.id] = { login: x.login, name: x.name, t: Date.now() }; else delete k[x.id]; write(KNOWN, k); },
  /** Every answer: {m: match, id, name, ok, p, t} */
  get marks() { return read(MARKS, []); },
  mark(m, id) { const e = this.marks.find(e => e.m === m && e.id === id); return e ? e.ok : null; },
  /** ok: true, false, or null to take the answer back. The percentage shown at the first answer is kept, so it can be compared later. */
  set(m, x, ok) {
    const all = this.marks, i = all.findIndex(e => e.m === m && e.id === x.id), old = all[i]; if (i >= 0) all.splice(i, 1);
    const auto = ok ? !this.has(x.id) || !!(old && old.auto) : false; if (old && old.auto && !ok) this.remember(x, false); // taking back “right” also forgets a streamer it had remembered
    if (ok !== null) all.push({ m, id: x.id, name: x.name, ok, p: old ? old.p : x.ev && x.ev.status === 'match' ? Math.min(99, Math.round(x.ev.p * 100)) / 100 : null, t: Date.now(), ...(auto ? { auto } : {}) });
    write(MARKS, all.slice(-MAX)); if (ok) this.remember(x);
  },
  /** Earlier matches with this streamer: {n, t} */
  before(id, m) { const l = this.marks.filter(e => e.id === id && e.ok && e.m !== m); return { n: l.length, t: l.length ? l[l.length - 1].t : 0 }; },
  /** How the percentage compares with your answers. */
  get tally() { const l = this.marks, r = l.filter(e => e.ok).length, q = l.filter(e => e.p != null); return { right: r, wrong: l.length - r, n: q.length, said: q.length ? q.reduce((a, e) => a + e.p, 0) / q.length : 0, was: q.length ? q.filter(e => e.ok).length / q.length : 0 }; }
};
