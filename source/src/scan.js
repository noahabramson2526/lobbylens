// Scan scheduler. Every stream is checked once as fast as possible; afterwards only streams that could still be the
// match are re-checked, so evidence builds up across rounds (dead agents reappear, delayed broadcasts catch up)
// while bandwidth and battery use fall sharply.
import { Track, Popularity, evaluate } from './match.js';
import { addLook, sceneVerdict, solidMaps } from './scene.js';
import { fit, firstLangs } from './fit.js';

const CDN = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_';
/** Unusual sizes make Twitch render a current frame instead of serving a preview cached for up to five minutes. */
export const frameUrl = (login, w, h) => `${CDN}${login.toLowerCase()}-${w}x${h}.jpg`;
/** Pick rates over 88 team line-ups read from live streams on 2026-12-29; the app keeps updating them while scanning. */
export const RATES = { Clove: .75, Chamber: .49, Jett: .48, Fade: .41, Reyna: .38, Sova: .31, Hush: .24, Phoenix: .24, Cypher: .19, Sage: .18, Neon: .18, Waylay: .14, Omen: .14, Skye: .13, Raze: .11, Yoru: .09, Deadlock: .07 };
const SIZES = 90; // distinct sizes; our own cached copies expire long before the cycle repeats
const STALE = 45000; // a picture older than this is a cached copy that somebody else asked for

export class Scanner {
  constructor({ pool, twitch, K, rates, onUpdate, small = false, parallel = 28, known = [], me = null }) { Object.assign(this, { pool, twitch, onUpdate, small, parallel }); this.known = new Set(known); this.me = me; // known: ids of streamers you remember
    this.pop = new Popularity(K, rates); this.s = new Map(); this.target = null; this.reset(); }
  reset() { this.s.clear(); this.done = 0; this.total = 0; this.listed = false; this.running = false; this.error = null; this.bytes = 0; this.frames = 0; this.gone = 0; this.stale = 0; this.t0 = 0; this.firstPass = 0; }
  get counts() { let live = 0, watch = 0; for (const x of this.s.values()) { if (!x.out) live++; if (!x.out && x.n && x.next < Infinity) watch++; } return { done: this.done, total: this.total, listed: this.listed, watch }; }

  start(signal) {
    this.signal = signal; this.running = true; this.t0 = Date.now(); this.pass = Math.floor(Date.now() / 1000) % SIZES;
    this.list = this._list(); this.loops = Array.from({ length: this.parallel }, () => this._loop());
    this.lister = setInterval(() => { if (!signal.aborted && this.listed && document.visibilityState === 'visible') this._list(true); }, 150000);
    signal.addEventListener('abort', () => { this.running = false; clearInterval(this.lister); this.onUpdate(); });
  }
  async _list(again) {
    try {
      await this.twitch.streams(page => { for (const u of page) { if (this.s.has(u.user_id)) continue; this.s.set(u.user_id, { id: u.user_id, login: u.user_login, name: u.user_name, lang: u.language, viewers: u.viewer_count, title: u.title, tags: u.tags, tr: new Track(), n: 0, miss: 0, fail: 0, next: 0, ev: null, fit: fit({ lang: u.language, title: u.title, tags: u.tags }, this.me) }); this.total++; } this.onUpdate(); }, this.signal, { first: [...this.known], langs: firstLangs(this.me && this.me.region) });
      this.listed = true; this.error = null;
    } catch (e) { if (!again) this.error = e; if (!again && !this.s.size) this.listed = true; }
    this.onUpdate();
  }
  /** Set or change the match to look for; everything already seen is re-evaluated at once. */
  setTarget(t) { this.target = t; const now = Date.now(); for (const x of this.s.values()) if (x.n) { x.out = false; this._judge(x, now); } this.onUpdate(); }

  _pick() {
    const now = Date.now(); let best = null, bp = -1;
    for (const x of this.s.values()) { if (x.busy || x.out || x.next > now) continue; const p = !x.n ? (this.known.has(x.id) ? 8 : x.fit.w < -.5 ? 2 + x.fit.w * .3 : 5 + x.fit.w * .5) + (x.fail ? -1 : 0) : x.ev && x.ev.status === 'match' ? 9 : x.ev && x.ev.status === 'open' ? 3 + x.ev.matched * .4 : 1; if (p > bp) { bp = p; best = x; if (p >= 9) break; } }
    return best;
  }
  async _loop() {
    while (!this.signal.aborted) {
      const x = document.visibilityState === 'visible' && navigator.onLine !== false ? this._pick() : null;
      if (!x) { await new Promise(r => setTimeout(r, 250)); continue; }
      x.busy = true; try { await this._look(x); } catch (e) { x.fail++; x.next = Date.now() + 1500 * x.fail; if (x.fail > 3) { x.out = true; if (!x.n) { x.n = 1; this.done++; } } } x.busy = false; this._tick();
    }
  }
  _tick() { if (this.listed && !this.firstPass && this.total && this.done >= this.total) { this.firstPass = Date.now() - this.t0; this.onUpdate(); } }
  async _look(x) {
    const v = (this.pass + x.n * 7 + x.fail) % SIZES, w = (this.small ? 640 : 960) + v, h = Math.round(w * 9 / 16), r = await this.pool.run('hud', { url: frameUrl(x.login, w, h), w, h, geo: x.geo });
    this.bytes += r.bytes || 0; this.frames++; if (r.full) this.small = true; // no partial downloads on this browser: use smaller images
    if (r.bad && x.fail < 2) throw new Error('bad image');
    if (!x.n++) this.done++; x.fail = 0;
    if (r.gone) { this.gone++; x.out = true; this._drop(x); this.onUpdate(); return; }
    // never step back in time, and rather ask again in another size than trust an old copy (it may show the match before)
    if (r.t < (x.at || 0) - 2000 || r.age > STALE && (x.old || 0) < 2) { x.old = (x.old || 0) + 1; this.stale++; x.next = x.old > 2 ? Date.now() + 15000 : 0; return; }
    x.old = 0; const had = x.tr.own.size + x.tr.foe.size; x.tr.add(r.hud, r.t || Date.now()); x.stretch = r.hud ? r.hud.stretch : x.stretch; x.miss = r.hud ? 0 : x.miss + 1; x.geo = r.hud ? r.hud.left.length + r.hud.right.length >= 4 ? r.hud.geo : x.geo : x.miss > 1 ? null : x.geo; x.at = r.t || Date.now();
    if (r.hud) for (const k of ['own', 'foe']) if (x.tr[k].size === 5 && !x.tr['p' + k]) { x.tr['p' + k] = 1; this.pop.add(x.tr[k]); }
    if (had > x.tr.own.size + x.tr.foe.size) { x.tr.pown = x.tr.pfoe = 0; x.mapTries = 0; x.scene = null; }
    this._judge(x, Date.now()); this.onUpdate();
  }
  /** Your region or rank changed. */
  setMe(me) { this.me = me; for (const x of this.s.values()) x.fit = fit(x, me); if (this.target) this.setTarget(this.target); }
  /** You said this streamer is not in your match: stop looking at them until you undo it or start a new match. */
  dismiss(id, on) { const x = this.s.get(id); if (!x) return; x.no = on; if (on) x.next = Infinity; else { x.out = false; x.next = 0; if (x.n) this._judge(x, Date.now()); } this.onUpdate(); }
  _judge(x, now) {
    if (x.no) { x.next = Infinity; return; }
    if (!this.target) { x.next = x.tr.own.size + x.tr.foe.size >= 10 ? now + 60000 : now + 25000 * (1 + x.miss); return; }
    const was = x.ev && x.ev.status, ev = x.ev = evaluate(this.target, x.tr, this.pop, 7, x.fit.w);
    if (ev.status === 'match') { x.next = now + (ev.p > .97 && ev.seen > 3 ? 40000 : 12000); if (was !== 'match') { x.found = x.found || now; this.onMatch && this.onMatch(x); } }
    // open: look often enough to catch the start of a round, when everybody is alive and all agents are shown
    else if (ev.status === 'open') x.next = now + (ev.matched >= 4 ? 9000 : 16000) + x.miss * 9000;
    else if (ev.status === 'none') x.next = now + Math.min(180000, 30000 * Math.max(1, x.miss));
    else { // conflict: drop, unless a delayed broadcast may still be showing the previous match or one reading looks off
      const settle = this.target.t0 ? this.target.t0 + 150000 : 0; x.rechecks = x.rechecks || 0;
      const late = ev.ahead && this.target.t0 ? this.target.t0 + 420000 : 0; // more rounds than your match can have: certainly an older match, so allow for a long stream delay
      if (ev.near && x.rechecks < 5) { x.rechecks++; x.next = now + 9000; } // one odd reading: look again before ruling the stream out
       else if (now < settle) x.next = settle + Math.random() * 20000; else if (now < late) x.next = late + Math.random() * 20000; else { x.next = Infinity; x.out = true; }
    }
    if ((ev.status === 'match' || ev.status === 'open' && ev.matched >= 5) && !x.tr.map && !x.mapBusy && (x.mapTries || 0) < 14) this._map(x);
  }
  /** Which map is the stream on? The scenery is checked every time, the minimap on the first few looks; whichever is sure first wins. */
  async _map(x) {
    const known = !this.target.map || solidMaps().includes(this.target.map); // the scenery check only knows the maps of the current rotation
    x.mapBusy = true; const k = x.mapTries = (x.mapTries || 0) + 1, tr = x.tr, since = tr.since, v = (this.pass + x.n * 5 + k) % SIZES, same = q => x.tr === tr && tr.since === since && !(q && q.age > STALE && Date.now() - q.age < since);
    try {
      const w = 320 + (v & ~1), r = known && await this.pool.run('scene', { url: frameUrl(x.login, w, Math.round(w * 9 / 16)) });
      if (r) { this.bytes += r.bytes; if (r.lp && same(r)) { addLook(x.scene = x.scene || [], r.lp); const m = sceneVerdict(x.scene); if (m && m.sure && known) tr.map = { name: m.map, sure: true, by: 'scene', score: m.score }; } }
      if (!tr.map && k <= 4 && same()) {
        const W = 1280 + v, h = Math.round(W * 9 / 16), q = await this.pool.run('minimap', { url: frameUrl(x.login, W, h), h, stretch: x.stretch || 1 });
        if (q) { this.bytes += q.bytes; if (q.map && q.map.sure && same(q)) tr.map = { name: q.map.map, sure: true, by: 'minimap', score: q.map.score }; }
      }
      if (tr.map && this.target && same()) { x.ev = evaluate(this.target, tr, this.pop, 7, x.fit.w); this.onUpdate(); }
    } catch {} finally { x.mapBusy = false; }
  }
  _drop(x) { x.next = Infinity; if (x.ev) x.ev = { ...x.ev, status: 'none' }; }
  /** Streams that fit so far but were only seen with somebody already dead, best first. */
  open(min = 5) { return [...this.s.values()].filter(x => !x.out && !x.no && x.ev && x.ev.status === 'open' && x.ev.matched >= min).sort((a, b) => b.ev.matched - a.ev.matched || b.ev.p - a.ev.p); }
  /** Current candidates, best first. */
  matches() { return [...this.s.values()].filter(x => !x.no && x.ev && x.ev.status === 'match').sort((a, b) => b.ev.p - a.ev.p || b.ev.matched - a.ev.matched); }
}
