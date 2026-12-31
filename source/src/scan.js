// Scan scheduler. Every stream is checked once as fast as possible; afterwards only streams that could still be the
// match are re-checked, so evidence builds up across rounds (dead agents reappear, delayed broadcasts catch up)
// while bandwidth and battery use fall sharply. A first look only loads the top of the picture. Whoever looks like a result
// is looked at again at once, this time with the whole picture: only if that one agrees too do they become a result, and it
// is this very picture that the app shows.
import { Track, Popularity, evaluate, MIN_ROUND, MIN_MATCHED, SHOW, LOW, FLOOR, teamOnly } from './match.js';
import { addLook, sceneVerdict, solidMaps } from './scene.js';
import { fit, firstLangs } from './fit.js';
import { AuthError } from './twitch.js';

const CDN = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_';
/** Unusual sizes make Twitch render a current frame instead of serving a preview cached for up to five minutes. */
export const frameUrl = (login, w, h) => `${CDN}${login.toLowerCase()}-${w}x${h}.jpg`;
/** Pick rates over 88 team line-ups read from live streams on 2026-12-29; the app keeps updating them while scanning. */
export const RATES = { Clove: .75, Chamber: .49, Jett: .48, Fade: .41, Reyna: .38, Sova: .31, Hush: .24, Phoenix: .24, Cypher: .19, Sage: .18, Neon: .18, Waylay: .14, Omen: .14, Skye: .13, Raze: .11, Yoru: .09, Deadlock: .07 };
const WIDTHS = 90, SIZES = 4 * WIDTHS; // distinct sizes, so that a new search never gets the pictures that an earlier one asked for
const size = (n, from, shape = 9 / 16) => { const w = from + n % WIDTHS; return [w, Math.round(w * shape) + Math.floor(n / WIDTHS) % 4]; };
const STALE = 45000; // a picture older than this is a cached copy that somebody else asked for

/** How many pictures to ask for at once. Twitch takes about a second to draw a fresh picture, whatever its size, so
 *  nearly all the time is waiting, and waiting for many at once costs the phone little. The number grows while pictures
 *  come back about as fast as before; it shrinks when they take much longer (slow network or phone) or fail. */
export class Flow {
  constructor(start = 40, most = 112) { this.limit = start; this.most = most; this.best = 0; this.took = []; this.bad = 0; this.at = Date.now(); this.cut = 0; this.healthy = true; }
  /** ms: how long a fresh picture took, or null for a failure. from: when it was asked for; answers to questions from before the last reduction say nothing about the new number. */
  note(ms, from = Infinity) {
    if (from < this.cut) return;
    if (ms === null) this.bad++; else this.took.push(ms);
    const n = this.took.length + this.bad; if (n < 6 || n < this.limit * .6 && Date.now() - this.at < 2500) return;
    const m = this.took.sort((a, b) => a - b)[this.took.length >> 1] || 0; this.healthy = this.bad < n * .3;
    const was = this.limit;
    if (this.bad > n * .15) this.limit = Math.max(6, this.limit >> 1);
    else { this.best = this.best ? Math.min(this.best * 1.03, m) : m; if (m <= this.best * 1.5 + 150) this.limit = Math.min(this.most, Math.ceil(this.limit * 1.5)); else if (m > this.best * 2.2 + 300) this.limit = Math.max(8, Math.floor(this.limit * .8)); }
    this.took = []; this.bad = 0; this.at = Date.now(); if (this.limit < was) this.cut = this.at;
  }
}

/** How old a picture really is. The freshest one so far shows how far the phone's clock is off. As long as only a few have
 *  come in, a big difference more likely means that they were all old copies, so the clock is then trusted within 20 s. */
export class Clock {
  constructor() { this.n = 0; this.off = Infinity; }
  age(raw) { if (raw == null) return 0; this.n++; this.off = Math.min(this.off, raw); return raw - (this.n < 12 ? Math.min(this.off, 20000) : this.off); }
}

export class Scanner {
  constructor({ pool, twitch, K, rates, onUpdate, small = false, known = [], wrong = () => false, me = null }) { Object.assign(this, { pool, twitch, onUpdate, small, wrong }); this.known = new Set(known); this.me = me; // known: ids of streamers you remember
    this.pop = new Popularity(K, rates); this.s = new Map(); this.target = null; this.reset(); }
  reset() { this.s.clear(); this.done = 0; this.total = 0; this.listed = false; this.running = false; this.error = null; this.bytes = 0; this.frames = 0; this.gone = 0; this.stale = 0; this.t0 = 0; this.firstPass = 0; this.active = 0; this.fulls = 0; this.due = Infinity; this.flow = new Flow(); this.clock = new Clock(); this.wide = new Set(); this.left = null; }
  get counts() { let live = 0, watch = 0; for (const x of this.s.values()) { if (!x.out) live++; if (!x.out && x.n && x.next < Infinity && !(x.ev && x.ev.status === 'conflict')) watch++; } return { done: this.done, total: this.total, listed: this.listed, watch }; }

  start(signal) {
    this.signal = signal; this.running = true; this.t0 = Date.now(); this.pass = Math.floor(Date.now() / 1000) % SIZES;
    this.list = this._list(); this._pump();
    this.lister = setInterval(() => { if (!signal.aborted && this.listed && document.visibilityState === 'visible') this._list(true); }, 150000);
    signal.addEventListener('abort', () => { this.running = false; clearInterval(this.lister); clearTimeout(this.timer); this.onUpdate(); });
  }
  /** Get the list of live streams. A failure (no signal, app left while loading) is repaired by itself; only a lost sign-in needs you. */
  async _list(again, tries = 0) {
    const signal = this.signal; try {
      await this.twitch.streams(page => { for (const u of page) { if (this.s.has(u.user_id)) continue; this.s.set(u.user_id, { id: u.user_id, login: u.user_login, name: u.user_name, lang: u.language, viewers: u.viewer_count, title: u.title, tags: u.tags, tr: new Track(), n: 0, miss: 0, fail: 0, next: 0, ev: null, no: this.wrong(u.user_id), fit: fit({ lang: u.language, title: u.title, tags: u.tags }, this.me) }); this.total++; } this._pump(); this.onUpdate(); }, this.signal, { first: [...this.known], langs: firstLangs(this.me && this.me.region) });
      this.listed = true; this.error = null;
    } catch (e) {
      if (signal.aborted) return;
      if (!again) { if (tries > 1 || e instanceof AuthError) this.error = e; if (!(e instanceof AuthError)) setTimeout(() => { if (!signal.aborted) this._list(false, tries + 1); }, Math.min(15000, 1500 * (tries + 1))); }
    }
    this.onUpdate();
  }
  /** Set or change the match to look for; everything already seen is re-evaluated at once. */
  setTarget(t) { this.target = t; const now = Date.now(); for (const x of this.s.values()) if (x.n) { x.out = false; this._judge(x, now); } this._pump(); this.onUpdate(); }
  /** Whether a stream is about to be shown, so that its next look has to bring the whole picture. */
  _wanted(x) { const e = x.ev; return !!e && e.status !== 'conflict' && !x.no && !x.out && (this._good(e) || !!this.firstPass && e.p >= FLOOR / 6 && this._left().includes(x) || this.wide.has(x) && (!x.pic || Date.now() - x.pic.at > 60000)); }
  _good(e) { return e.p >= SHOW && (e.status === 'match' || e.status === 'open' && (e.matched >= MIN_MATCHED || e.last && !!this.firstPass)); }
  _weak(e) { return e.status === 'match' || e.last || e.status === 'open' && (e.matched >= 5 || e.matched >= 3 && e.seen >= 6); }
  /** Everybody was checked and nobody is likely: rather show the best of what is left than lose the right one. If at most three
   *  streams are left that could fit, all of them down to 2%. If there are more, only the best three from LOW on, because below
   *  that nearly all are other matches with the same popular agents; those stay behind a button. Always after three looks. A
   *  search with one team only is less certain because you asked for it: the best five. Worked out anew at most every 0.4 s, unless `fresh`. */
  _left(fresh) {
    const now = Date.now(); if (!fresh && this.left && now - this.left.at < 400) return this.left.list; let list = [];
    if (this.firstPass && !this._with(e => this._good(e)).length) { const one = teamOnly(this.target.teams), l = this._with(e => e.p >= (one ? FLOOR / 6 : FLOOR) && this._weak(e)), often = l.filter(x => x.ev.seen >= 3); list = one ? often.slice(0, 5) : l.length <= 3 ? often : often.filter(x => x.ev.p >= LOW).slice(0, 3); }
    this.left = { at: now, list }; return list;
  }
  /** Streams that are on screen although they are weak (their list is open): these get a whole picture too, a new one every minute. */
  widen(list) { let some = false; this.wide = new Set(list); for (const x of list) if (!x.pic && !x.busy && (x.tried || 0) < 3 && x.next > Date.now()) { x.next = 0; some = true; } if (some) this._pump(); }


  /** The most promising stream that is due. Leaves the time of the next one in this.due. */
  _pick() {
    const now = Date.now(); let best = null, bp = -1; this.due = Infinity;
    for (const x of this.s.values()) { if (x.busy || x.out) continue; if (x.next > now) { if (x.next < this.due) this.due = x.next; continue; } const p = !x.n ? (this.known.has(x.id) ? 8 : x.fit.w < -.5 ? 2 + x.fit.w * .3 : 5 + x.fit.w * .5) + (x.fail ? -1 : 0) : !x.pic && this._wanted(x) ? 9.5 : x.ev && x.ev.status === 'match' && x.ev.p >= SHOW ? 9 : x.ev && (x.ev.status === 'open' || x.ev.status === 'match') ? 3 + x.ev.matched * .4 : 1; if (p > bp) { bp = p; best = x; if (p > 9) break; } }
    return best;
  }
  /** Keep as many looks going as the flow allows, then sleep until a look ends or the next stream is due. */
  _pump() {
    clearTimeout(this.timer); if (!this.running) return; let nap = 500;
    if (document.visibilityState === 'visible' && navigator.onLine !== false) while (this.active < this.flow.limit) { const x = this._pick(); if (!x) { nap = this.due - Date.now(); break; } this._work(x); }
    this.timer = setTimeout(() => this._pump(), Math.max(20, Math.min(1000, nap)));
  }
  async _work(x) {
    this.active++; x.busy = true; x.asked = Date.now();
    let late; const lost = new Promise((_, no) => { late = setTimeout(() => { this.pool.repair && this.pool.repair(); no(new Error('no answer')); }, 45000); }), look = this._look(x); look.catch(() => {});
    try { await Promise.race([look, lost]); } catch (e) { // a stream is only given up when its own picture keeps failing, not when the network does
      if (!e.picture) this.flow.note(null, x.asked); x.fail++; x.next = Date.now() + 1500 * Math.min(6, x.fail); if (x.fail > 3 && this.flow.healthy) { x.out = true; if (!x.n) { x.n = 1; this.done++; } }
    }
    clearTimeout(late); x.busy = false; this.active--; this._tick(); this._pump();
  }
  _tick() { if (this.listed && !this.firstPass && this.total && this.done >= this.total) { this.firstPass = Date.now() - this.t0; this.onUpdate(); } }
  async _look(x) {
    const whole = this._wanted(x), [w, h] = size(this.pass + x.n * 7 + x.fail + (x.old || 0) * 3, this.small ? 640 : 960), r = await this.pool.run('hud', { url: frameUrl(x.login, w, h), w, h, geo: x.geo, whole });
    this.bytes += r.bytes || 0; this.frames++; const age = this.clock.age(r.age), at = (r.now || Date.now()) - age; if (!r.gone && age <= 5000 && !whole) this.flow.note(r.took, x.asked); if (!r.gone && !r.full) this.fulls = -Infinity; else if (r.full && ++this.fulls > 5) this.small = true; // no partial downloads on this browser: use smaller images
    if (r.bad && x.fail < 2) throw Object.assign(new Error('bad image'), { picture: true });
    x.fail = 0; const seen = () => { if (!x.n++) this.done++; };
    if (r.gone) { seen(); this.gone++; x.out = true; this._drop(x); this.onUpdate(); return; }
    // never step back in time, and rather ask again in another size than trust an old copy (it may show the match before)
    if (at < (x.at || 0) - 2000 || age > STALE && (x.old || 0) < 2) { x.old = (x.old || 0) + 1; this.stale++; x.next = x.old > 2 ? Date.now() + 15000 : 0; return; }
    seen(); x.old = 0; const had = x.tr.own.size + x.tr.foe.size; x.tr.add(r.hud, at); x.stretch = r.hud ? r.hud.stretch : x.stretch; x.miss = r.hud ? 0 : x.miss + 1; x.geo = r.hud ? r.hud.left.length + r.hud.right.length >= 4 ? r.hud.geo : x.geo : x.miss > 1 ? null : x.geo; x.at = at;
    if (whole) { x.tried = (x.tried || 0) + 1; if (r.hud && age <= STALE) { x.pic = { data: r.pic, at }; x.tried = 0; } } else if (r.hud && !this.wide.has(x)) { x.pic = null; x.tried = 0; } // what you see is what was read, so a picture from before does not come back
    if (r.hud) for (const k of ['own', 'foe']) if (x.tr[k].size === 5 && !x.tr['p' + k]) { x.tr['p' + k] = 1; this.pop.add(x.tr[k]); }
    if (had > x.tr.own.size + x.tr.foe.size) { x.tr.pown = x.tr.pfoe = 0; x.mapTries = 0; x.scene = null; if (!whole) x.pic = null; } // another match has begun: the old picture shows the one before
    this._judge(x, Date.now()); this.onUpdate();
  }
  /** Your region or rank changed. */
  setMe(me) { this.me = me; for (const x of this.s.values()) x.fit = fit(x, me); if (this.target) this.setTarget(this.target); }
  /** You said this streamer is not in your match: stop looking at them until you undo it or start a new match. */
  dismiss(id, on) { const x = this.s.get(id); if (!x) return; x.no = on; if (on) x.next = Infinity; else { x.out = false; x.next = 0; if (x.n) this._judge(x, Date.now()); this._pump(); } this.onUpdate(); }
  /** The latest moment your match can have begun: with 5-3 on a mid-game picture, eight short rounds were already over. */
  get began() { const t = this.target; if (t && t.mid && !t.score && t.t0) return t.t0 - MIN_ROUND * 1000; if (t && !t.t0 && !t.score) return this.t0; /* time unknown: as if it began with the search */ return t && t.t0 ? t.t0 - (t.score ? (t.score[0] + t.score[1]) * MIN_ROUND * 1000 : 0) : 0; }
  _judge(x, now) {
    if (x.no) { x.next = Infinity; return; }
    if (!this.target) { x.next = x.tr.own.size + x.tr.foe.size >= 10 ? now + 60000 : now + 25000 * (1 + x.miss); return; }
    const was = x.ev && x.ev.status, ev = x.ev = evaluate(this.target, x.tr, this.pop, 7, x.fit.w);
    // one whole team while something covers the other: look again soon, in case somebody comes into view
    const chase = ev.status === 'open' && ev.covered && (x.chased || 0) < 12; if (chase) x.chased = (x.chased || 0) + 1;
    if (ev.status === 'match') { x.next = now + (ev.p > .97 && ev.seen > 3 ? 20000 : ev.p < SHOW && x.tr.map ? 30000 : 12000); if (was !== 'match') x.found = x.found || now; }
    // open: look often enough to catch the start of a round, when everybody is alive and all agents are shown
    else if (ev.status === 'open') x.next = now + (chase ? 6000 : ev.matched >= 4 ? 9000 : 16000) + x.miss * 9000;
    else if (ev.status === 'none') x.next = now + (now < this.began + 120000 ? 30000 : Math.min(180000, 30000 * Math.max(1, x.miss))); // your match has only just begun: streams with a delay are still loading
    else { // conflict: drop, unless a delayed broadcast may still be showing the previous match or one reading looks off
      const settle = this.began ? this.began + 150000 : 0; x.rechecks = x.rechecks || 0;
      const late = ev.ahead && this.began ? this.began + 420000 : 0; // more rounds than your match can have: certainly an older match, so allow for a long stream delay
      if (ev.near && x.rechecks < 5) { x.rechecks++; x.next = now + 9000; } // one odd reading: look again before ruling the stream out
       else if (now < settle) x.next = settle + Math.random() * 20000; else if (now < late) x.next = late + Math.random() * 20000; else { x.next = Infinity; x.out = true; }
    }
    if (ev.status === 'conflict') x.pic = null; else if (!x.pic && (x.tried || 0) < 3 && (this.firstPass && ev.p >= FLOOR / 6 && ev.p < SHOW && this._left(true), this._wanted(x))) x.next = now; // looks right: confirm it at once with the whole picture
    this._tell(x);
    if ((ev.status === 'match' || ev.status === 'open' && ev.matched >= 5) && !x.tr.map && !x.mapBusy && (x.mapTries || 0) < 14) this._map(x);
  }
  /** Which map is the stream on? The scenery is checked every time, the minimap on the first few looks; whichever is sure first wins. */
  async _map(x) {
    const known = !this.target.map || solidMaps().includes(this.target.map); // the scenery check only knows the maps of the current rotation
    x.mapBusy = true; const k = x.mapTries = (x.mapTries || 0) + 1, tr = x.tr, since = tr.since, v = this.pass + x.n * 5 + k, same = q => { const age = q ? this.clock.age(q.age) : 0; return x.tr === tr && tr.since === since && !(age > STALE && Date.now() - age < since); };
    try {
      const r = known && await this.pool.run('scene', { url: frameUrl(x.login, ...size(v & ~1, 320)) });
      if (r) { this.bytes += r.bytes; if (r.lp && same(r)) { addLook(x.scene = x.scene || [], r.lp); const m = sceneVerdict(x.scene); if (m && m.sure && known) tr.map = { name: m.map, sure: true, by: 'scene', score: m.score }; } }
      if (!tr.map && k <= 4 && same()) {
        const [W, h] = size(v, 1280), q = await this.pool.run('minimap', { url: frameUrl(x.login, W, h), h, stretch: x.stretch || 1 });
        if (q) { this.bytes += q.bytes; if (q.map && q.map.sure && same(q)) tr.map = { name: q.map.map, sure: true, by: 'minimap', score: q.map.score }; }
      }
      if (tr.map && this.target && same()) { x.ev = evaluate(this.target, tr, this.pop, 7, x.fit.w); this._tell(x); this.onUpdate(); }
    } catch {} finally { x.mapBusy = false; if (x.ev && x.pic) { this._tell(x); this.onUpdate(); } }
  }
  _drop(x) { x.next = Infinity; if (x.ev) x.ev = { ...x.ev, status: 'none' }; }
  /** Report a stream once, when it first becomes a result. */
  _tell(x) { if (!x.told && this.onMatch && this._ready(x) && x.ev.p >= SHOW && (x.ev.status === 'match' || x.ev.last && this.matches().includes(x))) { x.told = true; this.onMatch(x); } }
  /** Fit to be shown: the whole picture has confirmed it, and if it is not likely yet, the first check of the map is back too. */
  _ready(x) { return !!x.pic && (x.ev.p >= .6 || !this.target.map || !x.mapBusy || x.mapTries > 1); }
  _with(f) { return [...this.s.values()].filter(x => !x.out && !x.no && x.ev && f(x.ev, x)).sort((a, b) => b.ev.p - a.ev.p || b.ev.matched - a.ev.matched); }
  /** Results, best first. One whole team alone only counts once everybody was checked and nothing better turned up. */
  matches() { const m = this._with((e, x) => this._ready(x) && e.status === 'match' && e.p >= SHOW); return m.length || !this.firstPass ? m : this._with((e, x) => this._ready(x) && e.last && e.p >= SHOW); }
  /** Good candidates that were only seen with somebody dead so far, best first. */
  open() { return this._with((e, x) => this._ready(x) && e.status === 'open' && e.matched >= MIN_MATCHED && e.p >= SHOW); }
  /** What is shown when there is no result: see _left. */
  maybe() { return !this.firstPass || this.matches().length || this.open().length ? [] : this._left(true).filter(x => this._ready(x)); }
  /** All others that no agent contradicts: most likely other matches with the same popular agents. Only shown when asked for. */
  rest() { const shown = new Set([...this.matches(), ...this.open(), ...this.maybe()]); return this._with(e => this._weak(e)).filter(x => !shown.has(x)); }
}
