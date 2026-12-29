// Background worker: downloads preview strips, decodes them and runs all recognition off the main thread.
import { buildBank } from './agents.js';
import { decodeTop } from './jpeg.js';
import { readHud } from './hud.js';
import { readMap, addShape } from './minimap.js';
import { proposeAt, interpret, resize } from './photo.js';
import { readSplash, addSplash } from './mapphoto.js';

let banks = null, rangeOK = true;
const FIRST = 12288;

/** First `n` bytes of an image. Uses a Range request; if the browser insists on a preflight (the CDN rejects those),
 *  falls back to reading the stream and cancelling it early. */
async function head(url, n, from = 0) {
  if (rangeOK) {
    try { const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + n - 1}` }, cache: 'no-store' }); if (!r.ok || /404_/.test(r.url)) return null; const b = new Uint8Array(await r.arrayBuffer()); if (r.status === 206 || !from) return b; }
    catch (e) { if (e.name === 'AbortError') throw e; const t = await stream(url, n + from).catch(() => null); if (!t) throw e; rangeOK = false; return from ? t.subarray(from) : t; }
  }
  const t = await stream(url, n + from); return t && (from ? t.subarray(from) : t);
}
async function stream(url, n) {
  const c = new AbortController(), r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok || /404_/.test(r.url)) { c.abort(); return null; }
  const rd = r.body.getReader(), parts = []; let len = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); len += value.length; if (len >= n) { rd.cancel().catch(() => {}); c.abort(); break; } }
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

/** Columns 13-87% cover the HUD even when a 4:3 image is stretched to 16:9. */
async function hud({ url, w, h }) {
  let b = await head(url, FIRST), used = 0; if (!b) return { gone: true, bytes: 0 };
  const rows = Math.ceil(h * .078), x0 = w * .13, x1 = w * .87; let im = decodeTop(b, rows, x0, x1);
  if (im && !im.complete && b.length >= FIRST) { const more = await head(url, FIRST, FIRST).catch(() => null); if (more) { b = join(b, more); im = decodeTop(b, rows, x0, x1); } }
  used = b.length; if (!im) return { bad: true, bytes: used }; if (im.height < 32) return { bad: true, bytes: used };
  return { hud: readHud(im, banks), t: Date.now(), bytes: used, full: !rangeOK };
}
async function minimap({ url, h, stretch }) {
  let b = await head(url, 98304); if (!b) return null; const rows = Math.ceil(h * .44), im = decodeTop(b, rows, 0, h * 16 / 9 * .25 * stretch);
  if (!im || im.height < rows * .7) return null; return { map: readMap(im, h / 1080, stretch), bytes: b.length };
}
const slim = r => r && { kind: r.kind, n: r.n, locked: r.locked, one: r.one, teams: r.teams.map(t => t.map(s => s && { agent: s.agent, score: s.score, margin: s.margin, second: s.second, x: s.x, y: s.y, size: s.size })) };
let photo = null, original = null;
const jobs = {
  init({ icons, extra }) { banks = { tiny: buildBank(icons, 8), lo: buildBank(icons, 12), hi: buildBank(icons, 24) }; for (const [n, a] of extra.shapes) addShape(n, a); for (const [n, a] of extra.splashes) addSplash(n, a); return true; },
  hud, minimap,
  photo({ data, width, height }) { original = photo = { data, width, height, ch: 4 }; return true; },
  squeeze({ k }) { photo = k === 1 ? original : resize(original, Math.round(original.width * k), original.height); return true; },
  propose({ scale, mirrors }) { return proposeAt(photo, banks.tiny, scale, mirrors); },
  strip() { // a clean 16:9-ish screenshot can be read directly
    const { width: W, height: H } = photo, s = W / H; if (s < 1.5 || s > 1.9) return null; return readHud({ ...photo, x0: 0, fullW: W, fullH: H }, banks);
  },
  interpret({ dets, kind }) { return slim(interpret(photo, banks, dets, kind)); },
  splash({ teams }) { const r = readSplash(photo, teams); return r && { map: r.map, score: r.score, margin: r.margin, sure: r.sure }; },
  drop() { photo = original = null; return true; }
};
self.onmessage = async e => { const { id, job, arg } = e.data; try { self.postMessage({ id, ok: await jobs[job](arg) }); } catch (x) { self.postMessage({ id, err: String(x && x.message || x) }); } };
