// Background worker: downloads preview strips, decodes them and runs all recognition off the main thread.
import { buildBank } from './agents.js';
import { decodeTop } from './jpeg.js';
import { readHud } from './hud.js';
import { readMap, addShape } from './minimap.js';
import { readScene, sceneMaps, solidMaps } from './scene.js';
import { proposeAt, interpret, resize } from './photo.js';
import { readSplash, addSplash } from './mapphoto.js';

let banks = null, rangeOK = true, ranged = false; // ranged: partial downloads have worked, so a later failure is just the network
const FIRST = 12288, limit = () => AbortSignal.timeout ? { signal: AbortSignal.timeout(15000) } : {};
/** True for a live stream's picture, false when the stream is gone. Anything else (busy server, block) is an error to retry. */
function live(r) { if (/404_/.test(r.url) || r.status === 404) return false; if (!r.ok) throw new Error('status ' + r.status); return true; }

/** Twitch keeps every picture size for up to five minutes and states when that copy expires, so expiry minus lifetime is
 *  the moment the picture was made. Returns its age by this phone's clock, null when unknown; `Clock` in scan.js corrects it. */
function ageOf(r) {
  const life = /max-age=(\d+)/.exec(r.headers.get('cache-control') || ''), end = Date.parse(r.headers.get('expires') || '');
  return life && end > 0 ? Date.now() - end + life[1] * 1000 : null;
}

/** First `n` bytes of an image. Uses a Range request; if the browser insists on a preflight (the CDN rejects those),
 *  falls back to reading the stream and cancelling it early. */
async function head(url, n, from = 0) {
  if (rangeOK) {
    try { const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + n - 1}` }, cache: 'no-store', ...limit() }); if (!live(r)) return null; const age = ageOf(r), b = new Uint8Array(await r.arrayBuffer()); b.age = age; if (r.status === 206) ranged = rangeOK = true; if (r.status === 206 || !from) return b; }
    catch (e) { if (ranged || e.name !== 'TypeError') throw e; // a refused preflight shows up as a TypeError
      const t = await stream(url, n + from).catch(() => null); if (!t) throw e; rangeOK = false; return from ? t.subarray(from) : t; }
  }
  const t = await stream(url, n + from); return t && (from ? t.subarray(from) : t);
}
async function stream(url, n) {
  const c = new AbortController(), tm = setTimeout(() => c.abort(), 15000), r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!live(r)) { clearTimeout(tm); c.abort(); return null; }
  const age = ageOf(r), rd = r.body.getReader(), parts = []; let len = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); len += value.length; if (len >= n) { rd.cancel().catch(() => {}); c.abort(); break; } }
  clearTimeout(tm); const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } out.age = age; return out;
}
const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

/** Columns 11-89% cover the HUD even when a 4:3 image is stretched to 16:9. geo = geometry learned from an earlier look.
 *  whole: load all of the picture and hand it back too, so that the app can show exactly what was read. */
async function hud({ url, w, h, geo, whole }) {
  const t0 = Date.now(); let b = await head(url, whole ? 2e6 : FIRST), used = 0; if (!b) return { gone: true, bytes: 0 }; const now = Date.now(), took = now - t0, age = b.age;
  const rows = Math.ceil(h * .078), x0 = w * .11, x1 = w * .89; let im = decodeTop(b, rows, x0, x1);
  if (im && !im.complete && !whole && b.length >= FIRST) { const more = await head(url, FIRST, FIRST).catch(() => null); if (more) { b = join(b, more); im = decodeTop(b, rows, x0, x1); } }
  used = b.length; if (!im || im.height < 32) return { bad: true, now, age, took, bytes: used };
  return { hud: readHud(im, banks, geo), now, age, took, bytes: used, full: !rangeOK, pic: whole ? b.buffer : null };
}
async function minimap({ url, h, stretch }) {
  let b = await head(url, 98304); if (!b) return null; const rows = Math.ceil(h * .44), im = decodeTop(b, rows, 0, h * 16 / 9 * .25 * stretch);
  if (!im || im.height < rows * .7) return null; return { map: readMap(im, h / 1080, stretch), age: b.age, bytes: b.length };
}
/** Map from the scenery: one small preview of the whole frame. Returns log-probabilities per map, or null for unusable frames. */
async function scene({ url }) { const b = await head(url, 65536); if (!b) return null; const im = decodeTop(b); return im && im.complete ? { lp: readScene(im), age: b.age, bytes: b.length } : { lp: null, bytes: b.length }; }
const slim = r => r && { kind: r.kind, n: r.n, locked: r.locked, one: r.one, teams: r.teams.map(t => t.map(s => s && { agent: s.agent, score: s.score, margin: s.margin, second: s.second, x: s.x, y: s.y, size: s.size })) };
let photo = null, original = null;
const crop = (im, x, y, w, h) => { const d = new Uint8ClampedArray(w * h * im.ch); for (let r = 0; r < h; r++) { const o = ((y + r) * im.width + x) * im.ch; d.set(im.data.subarray(o, o + w * im.ch), r * w * im.ch); } return { data: d, width: w, height: h, ch: im.ch }; };
/** The game picture inside a screenshot: all of it, or the centred 16:9 part of a phone screenshot with black bars. */
function game() { const { width: W, height: H } = photo, s = W / H; if (s >= 1.5 && s <= 1.9) return photo; if (s > 1.9 && s < 2.4) { const w = Math.round(H * 16 / 9); return crop(photo, Math.round((W - w) / 2), 0, w, H); } return null; }
const corner = (g, st) => crop(g, 0, 0, Math.min(g.width, Math.ceil(g.height * 16 / 9 * .25 * st)), Math.ceil(g.height * .44)); // where the minimap is
const jobs = {
  init({ icons, extra }) { banks = { tiny: buildBank(icons, 8), lo: buildBank(icons, 12), hi: buildBank(icons, 24), top: buildBank(icons, 24, .5) }; for (const [n, a] of extra.shapes) addShape(n, a); for (const [n, a] of extra.splashes) addSplash(n, a); return true; },
  hud, minimap, scene,
  photo({ data, width, height, ch = 4 }) { original = photo = { data, width, height, ch }; return true; },
  squeeze({ k }) { photo = k === 1 ? original : resize(original, Math.round(original.width * k), original.height); return true; },
  propose({ scale, mirrors }) { return proposeAt(photo, banks.tiny, scale, mirrors); },
  strip() { // a clean screenshot can be read directly
    const g = game(); if (!g) return null; const r = readHud({ ...g, x0: 0, fullW: g.width, fullH: g.height }, banks); if (!r) return null;
    const m = readMap(corner(g, r.stretch), g.height / 1080, r.stretch); if (m && m.sure) return { ...r, map: { map: m.map, sure: true } };
    const lp = readScene(g); if (!lp) return r; const k = lp.indexOf(Math.max(...lp)), map = sceneMaps()[k]; // one picture of the scenery is only a hint
    return Math.exp(lp[k]) >= .7 && solidMaps().includes(map) ? { ...r, map: { map, sure: false } } : r;
  },
  interpret({ dets, kind }) { return slim(interpret(photo, banks, dets, kind)); },
  splash({ teams }) { const r = readSplash(photo, teams); return r && { map: r.map, score: r.score, margin: r.margin, sure: r.sure }; },
  drop() { photo = original = null; return true; }
};
self.onmessage = async e => { const { id, job, arg } = e.data; try { const ok = await jobs[job](arg); self.postMessage({ id, ok }, ok && ok.pic ? [ok.pic] : []); } catch (x) { self.postMessage({ id, err: String(x && x.message || x) }); } };
