// Reads the in-game HUD from the top strip of a frame: up to five living agents per side.
import { samplePatch, correlate, top2 } from './agents.js';
import { readScore } from './digits.js';

// HUD geometry in 1080p units, measured from real frames. x is the distance from the screen centre.
export const HUD = { first: 230, step: 65.8, y: 49.4, size: 40, bottom: 84 };
// Horizontal stretch when players run 16:10, 3:2, 5:4 or 4:3 resolutions stretched to 16:9.
const STRETCH = [1, 4 / 3, 10 / 9, 1.25, 1.1852, 1.4222];
export const ACCEPT = 0.72, SURE = 0.79, MARGIN = 0.12, SURE_MARGIN = 0.2;

const FINE = [[0, 0], [-.8, 0], [.8, 0], [0, -.8], [0, .8]];
const scratch = {};
const patchBuf = t => scratch[t] || (scratch[t] = new Float32Array(t * t * 3));

/** Score one slot. (cx,cy,w,h) in image pixels; jit = jitter offsets in pixels. */
function slot(img, bank, mirror, cx, cy, w, h, jx, jy, best) {
  const p = patchBuf(bank.t); let top = -1, ox = 0, oy = 0; best.fill(-1);
  for (const dy of jy) for (const dx of jx) {
    samplePatch(img, cx + dx, cy + dy, w, h, bank.t, p);
    const s = correlate(bank, mirror, p, best); if (s > top) { top = s; ox = dx; oy = dy; }
  }
  return { top, ox, oy };
}

/**
 * img: {data,width,height,ch,x0,fullW,fullH} (x0 = column of the crop inside the full frame).
 * banks: {lo, hi}. geom: optional {cx, top, s, stretch} for a game window embedded in a larger scene.
 */
export function readHud(img, banks, geom) {
  const s0 = geom ? geom.s : img.fullH / 1080, cx0 = (geom ? geom.cx : img.fullW / 2) - (img.x0 || 0), top = geom ? geom.top : 0;
  const list = geom ? [geom.stretch] : STRETCH, lo = banks.lo, hi = banks.hi;
  const bl = new Float32Array(lo.K), bh = new Float32Array(hi.K);
  const j1 = [-2 * s0, 0, 2 * s0], sz = HUD.size * s0, y0 = top + HUD.y * s0;
  // 1. find the horizontal stretch from the two slots nearest the centre
  let g = null;
  for (const st of list) {
    let e = 0, dx = 0, dy = 0, w = 0;
    for (const m of [0, 1]) {
      let bestS = null;
      for (let k = 0; k < 2; k++) {
        const r = slot(img, lo, m, cx0 + (m ? 1 : -1) * (HUD.first + HUD.step * k) * s0 * st, y0, sz * st, sz, j1, j1, bl), t = top2(bl);
        if (t.score > 0.66 && t.margin > 0.08 && (!bestS || t.score > bestS.q)) bestS = { q: t.score, r };
        if (bestS && k === 0) break;
      }
      if (bestS) { e += bestS.q; dx += bestS.r.ox; dy += bestS.r.oy; w++; }
    }
    if (w && (!g || e > g.e + 0.03)) g = { st, e, dx: dx / w, dy: dy / w };
    if (g && g.st === 1 && g.e > 1.5) break; // both sides clearly at native aspect
  }
  if (!g) return null;
  // 2. classify every slot at full template resolution
  const j2x = [-1.5 * s0, 0, 1.5 * s0], sides = [[], []]; let n = 0;
  for (const m of [0, 1]) for (let k = 0; k < 5; k++) {
    const x = cx0 + (m ? 1 : -1) * (HUD.first + HUD.step * k) * s0 * g.st + g.dx;
    if (x < 0 || x > img.width) break;
    // shortlist with the small templates, decide with the large ones
    const a = slot(img, lo, m, x, y0 + g.dy, sz * g.st, sz, j2x, j2x, bl); if (a.top < .5) { sides[m].push(null); continue; }
    const short = Array.from(bl, (v, i) => [v, i]).sort((p, q) => q[0] - p[0]).slice(0, 6).map(v => v[1]), p = patchBuf(hi.t); bh.fill(-1);
    for (const [dx, dy] of FINE) { samplePatch(img, x + a.ox + dx * s0, y0 + g.dy + a.oy + dy * s0, sz * g.st, sz, hi.t, p); correlate(hi, m, p, bh, short); }
    const t = top2(bh), ok = t.score >= ACCEPT && t.margin >= MARGIN;
    if (ok) n++;
    sides[m].push(ok ? { agent: t.k, score: t.score, margin: t.margin, sure: t.score >= SURE && t.margin >= SURE_MARGIN, slot: k } : null);
  }
  // an agent appears once per team; living agents are packed towards the centre
  for (const s of sides) {
    const seen = new Map();
    for (let k = 0; k < s.length; k++) if (s[k]) { const o = seen.get(s[k].agent); if (o === undefined) seen.set(s[k].agent, k); else if (s[k].score > s[o].score) { s[o] = null; seen.set(s[k].agent, k); } else s[k] = null; }
  }
  const left = sides[0].filter(Boolean), right = sides[1].filter(Boolean);
  if (!left.length && !right.length) return null;
  if (left.length + right.length === 1 && !(left[0] || right[0]).sure) return null;
  return { left, right, stretch: g.st, score: readScore(img, cx0 + g.dx * .5, y0 + g.dy, s0, g.st) };
}
