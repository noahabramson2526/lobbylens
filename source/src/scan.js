// Scan scheduler. Every stream is checked once as fast as possible; afterwards only streams that could still be the
// match are re-checked, so evidence builds up across rounds (dead agents reappear, delayed broadcasts catch up)
// while bandwidth and battery use fall sharply.
import { Track, Popularity, evaluate } from './match.js';

const CDN = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_';
/** Unusual sizes make Twitch render a current frame instead of serving a preview cached for up to five minutes. */
export const frameUrl = (login, w, h) => `${CDN}${login.toLowerCase()}-${w}x${h}.jpg`;
/** Pick rates over 88 team line-ups read from live streams on 2026-12-29; the app keeps updating them while scanning. */
export const RATES = { Clove: .75, Chamber: .49, Jett: .48, Fade: .41, Reyna: .38, Sova: .31, Hush: .24, Phoenix: .24, Cypher: .19, Sage: .18, Neon: .18, Waylay: .14, Omen: .14, Skye: .13, Raze: .11, Yoru: .09, Deadlock: .07 };
const SIZES = 90; // distinct sizes; cached copies expire long before the cycle repeats

export class Scanner {
  constructor({ pool, twitch, K, rates, onUpdate, small = false, parallel = 28 }) { Object.assign(this, { pool, twitch, onUpdate, small, parallel }); this.pop = new Popularity(K, rates); this.s = new Map(); this.target = null; this.reset(); }
  reset() { this.s.clear(); this.done = 0; this.total = 0; this.listed = false; this.running = false; this.error = null; this.bytes = 0; this.frames = 0; this.gone = 0; this.t0 = 0; this.firstPass = 0; }
  get counts() { let live = 0, watch = 0; for (const x of this.s.values()) { if (!x.out) live++; if (!x.out && x.n && x.next < Infinity) watch++; } return { done: this.done, total: this.total, listed: this.listed, watch }; }

  start(signal) {
    this.signal = signal; this.running = true; this.t0 = Date.now(); this.pass = Math.floor(Date.now() / 1000) % SIZES;
    this.list = this._list(); this.loops = Array.from({ length: this.parallel }, () => this._loop());
    this.lister = setInterval(() => { if (!signal.aborted && this.listed && document.visibilityState === 'visible') this._list(true); }, 150000);
    signal.addEventListener('abort', () => { this.running = false; clearInterval(this.lister); this.onUpdate(); });
  }
  async _list(again) {
    try {
      await this.twitch.streams(page => { for (const u of page) { if (this.s.has(u.user_id)) continue; this.s.set(u.user_id, { id: u.user_id, login: u.user_login, name: u.user_name, lang: u.language, viewers: u.viewer_count, title: u.title, tr: new Track(), n: 0, miss: 0, fail: 0, next: 0, ev: null }); this.total++; } this.onUpdate(); }, this.signal);
      this.listed = true; this.error = null;
    } catch (e) { if (!again) this.error = e; if (!again && !this.s.size) this.listed = true; }
    this.onUpdate();
  }
  /** Set or change the match to look for; everything already seen is re-evaluated at once. */
  setTarget(t) { this.target = t; const now = Date.now(); for (const x of this.s.values()) if (x.n) { x.out = false; this._judge(x, now); } this.onUpdate(); }

  _pick() {
    const now = Date.now(); let best = null, bp = -1;
    for (const x of this.s.values()) { if (x.busy || x.out || x.next > now) continue; const p = !x.n ? 5 + (x.fail ? -1 : 0) : x.ev && x.ev.status === 'match' ? 9 : x.ev && x.ev.status === 'partial' ? 3 + x.ev.matched * .4 : 1; if (p > bp) { bp = p; best = x; if (p >= 9) break; } }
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
    const v = (this.pass + x.n * 7 + x.fail) % SIZES, w = (this.small ? 640 : 960) + v, h = Math.round(w * 9 / 16), r = await this.pool.run('hud', { url: frameUrl(x.login, w, h), w, h });
    this.bytes += r.bytes || 0; this.frames++; if (r.full) this.small = true; // no partial downloads on this browser: use smaller images
    if (r.bad && x.fail < 2) throw new Error('bad image');
    if (!x.n++) this.done++; x.fail = 0;
    if (r.gone) { this.gone++; x.out = true; this._drop(x); this.onUpdate(); return; }
    const had = x.tr.own.size + x.tr.foe.size; x.tr.add(r.hud, r.t || Date.now()); x.stretch = r.hud ? r.hud.stretch : x.stretch; x.miss = r.hud ? 0 : x.miss + 1; x.at = r.t || Date.now();
    if (r.hud) for (const k of ['own', 'foe']) if (x.tr[k].size === 5 && !x.tr['p' + k]) { x.tr['p' + k] = 1; this.pop.add(x.tr[k]); }
    if (had > x.tr.own.size + x.tr.foe.size) { x.tr.pown = x.tr.pfoe = 0; x.mapTries = 0; }
    this._judge(x, Date.now()); this.onUpdate();
  }
  _judge(x, now) {
    if (!this.target) { x.next = x.tr.own.size + x.tr.foe.size >= 10 ? now + 60000 : now + 25000 * (1 + x.miss); return; }
    const was = x.ev && x.ev.status, ev = x.ev = evaluate(this.target, x.tr, this.pop);
    if (ev.status === 'match') {
      x.next = now + (ev.p > .97 && ev.seen > 3 ? 40000 : 12000); if (was !== 'match') { x.found = x.found || now; this.onMatch && this.onMatch(x); }
      if (!x.tr.map && (x.mapTries = x.mapTries || 0) < 5 && !x.mapBusy) this._map(x);
    } else if (ev.status === 'partial') x.next = now + (ev.matched >= 4 ? 11000 : 18000) + x.miss * 10000;
    else if (ev.status === 'none') x.next = now + Math.min(180000, 30000 * Math.max(1, x.miss));
    else { // conflict: drop, unless a delayed broadcast may still be showing the previous match or one reading looks off
      const settle = this.target.t0 ? this.target.t0 + 150000 : 0; x.rechecks = x.rechecks || 0;
      const late = ev.ahead && this.target.t0 ? this.target.t0 + 420000 : 0; // more rounds than your match can have: certainly an older match, so allow for a long stream delay
      if (ev.near && x.rechecks < 3) { x.rechecks++; x.next = now + 9000; } else if (now < settle) x.next = settle + Math.random() * 20000; else if (now < late) x.next = late + Math.random() * 20000; else { x.next = Infinity; x.out = true; }
    }
  }
  async _map(x) {
    x.mapBusy = true; x.mapTries++; const tr = x.tr, since = tr.since;
    try {
      const v = (this.pass + x.n * 5 + x.mapTries) % SIZES, w = 1280 + v, h = Math.round(w * 9 / 16), r = await this.pool.run('minimap', { url: frameUrl(x.login, w, h), h, stretch: x.stretch || 1 });
      if (r) { this.bytes += r.bytes; if (r.map && tr.since === since) { if (r.map.sure) tr.map = { name: r.map.map, sure: true, score: r.map.score }; else if (r.map.score > .55 && r.map.margin > .1) tr.maybe = r.map.map; } }
      if (tr.map && this.target) { x.ev = evaluate(this.target, tr, this.pop); if (x.ev.status === 'conflict') { x.next = Infinity; x.out = true; } this.onUpdate(); }
    } catch {} finally { x.mapBusy = false; }
  }
  _drop(x) { x.next = Infinity; if (x.ev) x.ev = { ...x.ev, status: 'none' }; }
  /** Current candidates, best first. */
  matches() { return [...this.s.values()].filter(x => x.ev && x.ev.status === 'match').sort((a, b) => b.ev.p - a.ev.p || b.ev.matched - a.ev.matched); }
}
