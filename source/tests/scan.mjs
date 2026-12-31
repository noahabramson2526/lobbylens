// Tests of the scan itself: who is looked at when, how many at once, old copies, busy servers. Runs in virtual time with a stand-in Twitch.
import assert from 'assert';
let T = 1.8e12, Q = [], id = 0; const real = setImmediate, drop = i => { Q = Q.filter(x => x.id !== i); };
globalThis.setTimeout = (f, ms = 0) => { Q.push({ t: T + Math.max(0, ms), f, id: ++id }); return id; }; globalThis.clearTimeout = drop; globalThis.clearInterval = drop;
globalThis.setInterval = (f, ms) => { const i = ++id, go = () => { Q.push({ t: T + ms, f: go, id: i }); f(); }; Q.push({ t: T + ms, f: go, id: i }); return i; };
Date.now = () => T; globalThis.document = { visibilityState: 'visible' };
const { Scanner, Flow, Clock } = await import('../src/scan.js');
/** Let virtual time pass until `done` or for `ms`. */
async function pass(ms, done = () => false) { const end = T + ms; for (;;) { await new Promise(r => real(r)); if (done()) return; let e = null; for (const x of Q) if (!e || x.t < e.t || x.t === e.t && x.id < e.id) e = x; if (!e || e.t > end) { T = end; return; } Q.splice(Q.indexOf(e), 1); T = Math.max(T, e.t); e.f(); } }
let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, wait = () => { const u = rnd(); return u < .1 ? 400 + 600 * u : u < .5 ? 460 + 2100 * (u - .1) : u < .9 ? 1300 + 1375 * (u - .5) : 1850 + 8500 * (u - .9); }; // measured on Twitch
const r1 = {}; let n = 0; const ok = (c, m) => { assert(c, m); n++; };

const L = [0, 1, 2, 3, 4], R = [10, 11, 12, 13, 14], side = a => a.map(agent => ({ agent, sure: true, score: .9 }));
const see = (l, r, o = {}) => { const hidden = o.hidden || [0, 0], dead = [5 - l.length - hidden[0], 5 - r.length - hidden[1]]; return { left: side(l), right: side(r), score: o.score || [0, 0], hidden, dead, clean: !dead[0] && !dead[1], geo: {}, stretch: 1 }; };
const other = i => see([5, 6, 7, 8, 9], [15 + i % 5, 21, 22, 23, 24]);
/** One scan. what(login, moment) gives the reading; o: {n, clock, old, busy, target} */
async function scan(what, o = {}) {
  const N = o.n || 600, log = {}, full = {}, ever = new Set(), most = { now: 0, max: 0 }, names = [...o.extra || [], ...Array.from({ length: N }, (_, i) => 'user_' + i)];
  const twitch = { async streams(page) { if (o.cut && o.cut-- > 0) { page([]); await new Promise(r => setTimeout(r, 300)); throw new TypeError('Load failed'); } for (let i = 0; i < names.length; i += 100) { page(names.slice(i, i + 100).map(u => ({ user_id: u, user_login: u, user_name: u, language: 'en', viewer_count: 5, title: '', tags: [] }))); await new Promise(r => setTimeout(r, 150)); } } };
  const pool = { async run(job, { url, whole }) { const login = /live_user_(.+)-\d+x/.exec(url)[1]; if (job !== 'hud') return null; if (o.hang && o.hang(login, (log[login] || []).length)) { (log[login] = log[login] || []).push(T); return new Promise(() => {}); } const k = log[login] = log[login] || []; k.push(T); most.max = Math.max(most.max, ++most.now); const from = T, old = o.old && o.old(login, k.length), ms = old ? 60 : wait(); await new Promise(r => setTimeout(r, ms)); most.now--; if (o.busy && rnd() < o.busy) throw new Error('status 429'); if (o.gone && o.gone(login)) return { gone: true, bytes: 0 }; const lag = old ? 2e5 : 300; if (whole) (full[login] = full[login] || []).push(T); return { hud: what(login, T - lag, old), pic: whole ? 'picture of ' + T : null, now: T + (o.clock || 0), age: lag + (o.clock || 0), took: T - from, bytes: 9000 }; } };
  const s = new Scanner({ pool, twitch, K: 30, rates: o.common && Array(30).fill(o.common), onUpdate() { for (const x of [...s.matches(), ...s.open(), ...s.maybe()]) ever.add(x.login); }, wrong: o.wrong }), stop = new AbortController(), t0 = T; s.target = { teams: [L, R], map: null, t0: T - 30000, t0Sure: true, ...o.target }; if (o.common) s.pop.add = () => {}; s.start(stop.signal); await pass(3e5, () => s.firstPass);
  return { s, log, full, ever, most, t0, more: ms => pass(ms), end() { stop.abort(); Q = []; }, yes: () => s.matches().map(x => x.login).sort().join() };
}
{ // speed and completeness
  const r = await scan((u, t) => u === 'me' ? see(L, R) : other(+u.slice(5)), { n: 900, extra: ['me'] });
  ok(Object.keys(r.log).length === 901 && Object.entries(r.log).every(([u, k]) => k.length === 1 || u === 'me' && k[1] - k[0] < 8000 && (!k[2] || k[2] - k[1] > 11000)), 'everybody is looked at once, the match again at once to confirm it, then after 12 s'); ok(Object.keys(r.full).join() === 'me', 'whole pictures only of the match'); ok(r.s.firstPass < 20000, 'in under 20 s: ' + r.s.firstPass); ok(r.most.max > 100 && r.most.max <= 112, 'about a hundred at once: ' + r.most.max); ok(r.yes() === 'me', 'only the right one'); r.end();
}
{ // one whole team is a last resort: shown only after everybody was checked, when the other side stays covered and nothing better is there
  let back = 0, better = 0; const told = [], r = await scan((u, t) => u === 'cam' ? see(back ? [0, 1] : [], R, { hidden: [back ? 3 : 5, 0] }) : u === 'dead' ? see([], R) : u === 'half' ? see([0, 1], [10, 11, 12], { hidden: [3, 2] }) : u === 'me' && better ? see(L, R) : other(1), { n: 50, extra: ['cam', 'dead', 'half'] });
  r.s.onMatch = x => told.push(x.login); r.s._map = async () => {}; const all = () => [...r.s.matches(), ...r.s.open(), ...r.s.maybe()].map(x => x.login).join();
  ok(all() === '', 'nothing yet right after the first pass: ' + all()); const k = r.log.cam; await r.more(20000); ok(k.length >= 3 && k[1] - k[0] < 9000, 'but looked at again after 6 s'); await r.more(70000);
  ok(all() === 'cam', 'then the covered one, not the dead one nor two and three: ' + all()); back = 1; await r.more(12000); const e = r.s.s.get('cam').ev; ok(e.status === 'match' && e.matched === 7 && r.yes() === 'cam', 'two more seen: an ordinary result'); ok(told.join() === 'cam', 'told once: ' + told); r.end();
}
{ // a result needs a second, whole picture that agrees; what is shown is the very picture that was read
  const t1 = T, r = await scan((u, t) => u === 'me' ? t < t1 + 90000 ? see(L, R, { score: [0, 0] }) : other(3) : u === 'bait' ? (r1.bait = (r1.bait || 0) + 1) === 1 ? see(L, R) : other(2) : other(1), { n: 120, extra: ['me', 'bait'] }), S = r.s; S._map = async () => {};
  ok(r.log.bait.length >= 2 && !r.ever.has('bait'), 'fits at the first look, not at the second: never shown'); const x = S.s.get('me');
  for (let i = 0; i < 6; i++) { ok(r.yes() === 'me' && x.pic.data === 'picture of ' + x.pic.at && x.pic.at === x.at && r.full.me.includes(x.at), 'picture and reading are the same moment'); ok(T - x.pic.at < 31000, 'and never old: ' + (T - x.pic.at)); await r.more(9000); }
  await r.more(60000); ok(r.yes() === '' && x.pic === null, 'gone as soon as another match is on screen'); r.end();
}
{ // popular agents, so not likely yet: the card waits for the first check of the map instead of popping up and vanishing again
  const { evaluate } = await import('../src/match.js'), real = Scanner.prototype._map; Scanner.prototype._map = async function (x) { x.mapTries = (x.mapTries || 0) + 1; x.mapBusy = true; await new Promise(r => setTimeout(r, 6000)); x.tr.map = { name: x.login === 'bait' ? 'Haven' : 'Bind', sure: true }; x.mapBusy = false; x.ev = evaluate(this.target, x.tr, this.pop, 7, 0); this.onUpdate(); };
  const r = await scan(u => u === 'me' || u === 'bait' ? see(L, R) : other(1), { n: 80, extra: ['me', 'bait'], common: .42, target: { map: 'Bind', t0: null } }); await r.more(20000);
  ok(!r.ever.has('bait') && r.s.s.get('bait').ev.p < .05, 'other map: never shown'); ok(r.yes() === 'me', 'same map: shown'); Scanner.prototype._map = real; r.end();
}
{ // somebody who drops out of the results and fits again later comes back with a new picture
  const r = await scan(u => u === 'me' ? see(L, R) : other(1), { n: 60, extra: ['me'], common: .42, target: { map: 'Bind', t0: null } }), S = r.s, x = S.s.get('me'); S._map = async () => {}; await r.more(8000); ok(r.yes() === 'me', 'shown at first');
  x.tr.map = { name: 'Haven', sure: true }; S._judge(x, T); await r.more(90000); ok(r.yes() === '' && x.pic === null, 'dropped, and so is the picture'); x.tr.map = { name: 'Bind', sure: true }; S._judge(x, T); ok(r.yes() === '', 'not back before a new look'); await r.more(9000); ok(r.yes() === 'me' && T - x.pic.at < 10000, 'then with a new picture'); r.end();
}
{ // an old copy never becomes the picture
  const r = await scan((u, t, old) => u === 'me' ? see(L, R) : other(1), { n: 80, extra: ['me'], old: (u, k) => u === 'me' && k === 2 }); await r.more(4000); const x = r.s.s.get('me'); ok(r.yes() === 'me' && T - x.pic.at < 12000 && r.log.me.length >= 3, 'asked again for a fresh one'); r.end();
}
{ // the lower cutoff: only when nobody is likely, best three at most, never against the map; the rest stay behind the button
  const P = [[0, 1, 2, null, null], [10, 11, 12, null, null]], r = await scan(u => +u.slice(5) < 9 ? see([0, 1, 2, 20, 21], [10, 11, 12, 22, 23]) : other(1), { n: 60, target: { teams: P, map: 'Bind', t0: null } }), S = r.s; S._map = async () => {};
  const re = v => { S.pop.c = Float64Array.from({ length: 30 }, () => v); S.pop.n = 1; S.pop.add = () => {}; for (const x of S.s.values()) if (x.n && !x.out) S._judge(x, Date.now()); };
  re(.75); await r.more(40000); ok(S.matches().length === 0 && S.maybe().length === 0 && S.rest().length === 9, `very common agents: nobody shown, nine behind the button: ${S.matches().length} ${S.maybe().length} ${S.rest().length}`);
  re(.3); await r.more(20000); ok(S.matches().length === 0 && S.maybe().length === 3 && S.rest().length === 6, `three shown, six behind the button: ${S.matches().length} ${S.maybe().length} ${S.rest().length}`); ok(S.maybe().every(x => x.pic && x.ev.p >= .05 && x.ev.p < .2 && x.tr.seen >= 3), 'with their pictures, after three looks');
  const bad = S.maybe().map(x => x.login); S.s.get(bad[0]).tr.map = { name: 'Haven', sure: true }; re(.3); ok(!S.maybe().some(x => x.login === bad[0]) && S.rest().some(x => x.login === bad[0]), 'not with another map');
  const x = S.s.get(bad[1]); x.ev = { ...x.ev, p: .8 }; ok(S.maybe().length === 0 && S.matches().length === 1, 'none once somebody is likely'); r.end();
}
for (const [many, shown] of [[2, 2], [3, 3], [5, 0]]) { // weak ones, about 2%: shown when they are all that is left, not when there are more of them
  const P = [[0, 1, 2, null, null], [10, 11, 12, null, null]], r = await scan(u => +u.slice(5) < many ? see([0, 1, 2, 20, 21], [10, 11, 12, 22, 23]) : other(1), { n: 40, common: .375, target: { teams: P, map: null, t0: null } }), S = r.s; S._map = async () => {};
  await r.more(50000); const l = S.maybe(); ok(l.length === shown && S.rest().length === many - shown, `${many} left: ${l.length} shown, ${S.rest().length} behind the button`); ok(l.every(x => x.pic && x.ev.p >= .02 && x.ev.p < .05), 'with pictures'); if (!shown) ok(!Object.keys(r.full).length, 'no whole pictures loaded for those not shown'); r.end();
}
{ // only one team known, a search you asked for although it is less certain: the best five of all that fit
  const r = await scan(u => +u.slice(5) < 7 ? see([20, 21, 22, 23, 24], R) : other(1), { n: 50, common: .4, target: { teams: [Array(5).fill(null), R], map: null, t0: null } }), S = r.s; S._map = async () => {};
  await r.more(60000); ok(S.maybe().length === 5 && S.rest().length === 2 && !S.matches().length, `five shown, two behind the button: ${S.maybe().length} ${S.rest().length}`); r.end();
}
{ // opening the list of weak ones brings their pictures
  const P = [[0, 1, 2, null, null], [10, 11, 12, null, null]], r = await scan(u => +u.slice(5) < 4 ? see([0, 1, 2, 20, 21], [10, 11, 12, 22, 23]) : other(1), { n: 40, common: .75, target: { teams: P, map: null, t0: null } }), S = r.s; S._map = async () => {};
  await r.more(20000); const w = S.rest(); ok(w.length === 4 && w.every(x => !x.pic), 'no whole pictures while it is closed'); S.widen(w); await r.more(8000); ok(S.rest().length === 4 && S.rest().every(x => x.pic), 'within seconds after opening it'); const k = r.full.user_1.length; await r.more(45000); ok(r.full.user_1.length === k, 'then once a minute at most'); r.end();
}
for (const clock of [0, 3e5, -6e4, 4e7]) { // old copies, also as the very first answers, whatever the phone's clock says
  const r = await scan((u, t, old) => u === 'me' && !old ? see(L, R) : other(1), { n: 300, extra: ['me'], clock, old: (u, k) => k === 1 && (u === 'me' || +u.slice(5) % 5 < 2) });
  await r.more(3000); ok(r.yes() === 'me', 'an old copy never decides, clock off by ' + clock / 1000 + ' s'); r.end();
}
{ // a server that is too busy: slower, but nobody is lost
  const r = await scan(u => u === 'me' ? see(L, R) : other(1), { n: 400, extra: ['me'], busy: .1 }); ok(r.yes() === 'me' && [...r.s.s.values()].every(x => x.n), 'one in ten refused'); r.end();
}
{ const r = await scan(() => null, { n: 60, gone: u => u === 'user_7' }); await r.more(120000); ok(r.log.user_7.length === 1, 'a stream that ended is not asked for again'); ok(r.log.user_8.length > 1, 'one with nothing on screen is'); r.end(); }
{ // a loading screen: a stream with a delay may still show the match before, so the others are checked once more. Mid-game there is no need
  const a = await scan(() => other(1), { n: 40 }); await a.more(200000); ok(Object.values(a.log).every(k => k.length === 2), 'second look after about two and a half minutes'); a.end();
  const b = await scan(() => see([5, 6, 7, 8, 9], [15, 21, 22, 23, 24], { score: [2, 1] }), { n: 40, target: { score: [5, 3] } }); await b.more(200000); ok(Object.values(b.log).every(k => k.length === 1), 'none for a mid-game picture'); b.end();
}
{ // repairs itself: the list fails twice, some looks never come back
  const r = await scan(u => u === 'me' ? see(L, R) : other(1), { n: 300, extra: ['me'], cut: 2, hang: (u, k) => !k && +u.slice(5) % 10 === 3 });
  ok(r.s.listed && !r.s.error && r.yes() === 'me' && [...r.s.s.values()].every(x => x.n), 'list and lost looks are asked for again'); r.end();
}
{ // time unknown: the streamer still showed the match before when first looked at
  const t1 = T; const r = await scan((u, t) => u === 'me' && t > t1 + 60000 ? see(L, R) : other(1), { n: 200, extra: ['me'], target: { t0: null } }); await r.more(200000); ok(r.yes() === 'me', 'found on the second look'); r.end();
}
{ // marked wrong for this match: stays away in a new scan of the same match
  const r = await scan(() => see(L, R), { n: 3, wrong: u => u === 'user_1' }); await r.more(9000); ok(r.yes() === 'user_0,user_2', 'the marked one is left out: ' + r.yes()); r.end();
}
{ // how many at once
  const f = new Flow(); for (let i = 0; i < 400; i++) f.note(1300); ok(f.limit === 112, 'grows while the wait stays the same'); const g = new Flow(); for (let i = 0; i < 40; i++) g.note(1300); const top = g.limit; for (let i = 0; i < 120; i++) g.note(6000); ok(g.limit < top, 'shrinks when the wait gets much longer');
  const h = new Flow(); T += 1000; for (let i = 0; i < 40; i++) h.note(null, T - 500); ok(h.limit === 20, 'halves on failures'); for (let i = 0; i < 40; i++) h.note(null, T - 500); ok(h.limit === 20, 'only once for the same burst');
  const c = new Clock(); ok(c.age(2e5) > 1e5, 'the first picture can be an old copy'); ok(c.age(300) === 0 && c.age(5300) === 5000 && c.age(null) === 0, 'age against the freshest one');
}
console.log(n + ' scan tests passed');
