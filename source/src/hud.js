// Reads the in-game HUD from the top strip of a frame: up to five living agents per side.
import { samplePatch, samplePatches, correlate, scout, top2 } from './agents.js';
import { readScore } from './digits.js';

// HUD geometry in 1080p units, measured from real frames. x is the distance from the screen centre.
export const HUD = { first: 230.5, step: 66.05, y: 49.8, size: 40, bottom: 84 };
// Horizontal stretch when players run 16:10, 3:2, 5:4 or 4:3 resolutions stretched to 16:9.
const STRETCH = [1, 4 / 3, 10 / 9, 1.25, 1.1852, 1.4222];
export const ACCEPT = 0.72, SURE = 0.79, MARGIN = 0.12, SURE_MARGIN = 0.2;

const FINE = [[0, 0], [-.8, 0], [.8, 0], [0, -.8], [0, .8]];
const scratch = {};
const patchBuf = t => scratch[t] || (scratch[t] = new Float32Array(t * t * 3));

// The team bar is a tint over the scene: bar = gain * scene + offset. Fitted on empty slots of real streams (median error 2 of 255).
const BAR = [{ g: .637, o: [39.4, 76, 65.4] }, { g: .575, o: [88.2, 30.3, 34.7] }];

/** Mean colour of a box given in image pixels; null when it lies outside the image. */
function box(img, xa, xb, ya, yb) {
  const { data, width: W, height: H, ch } = img; xa = Math.round(xa); xb = Math.max(xa + 1, Math.round(xb)); ya = Math.round(ya); yb = Math.max(ya + 1, Math.round(yb));
  if (xa < 0 || ya < 0 || xb > W || yb > H) return null; let r = 0, g = 0, b = 0;
  for (let y = ya; y < yb; y++) for (let x = xa, p = (y * W + xa) * ch; x < xb; x++, p += ch) { r += data[p]; g += data[p + 1]; b += data[p + 2]; }
  const n = (xb - xa) * (yb - ya); return [r / n, g / n, b / n];
}

/** Scene colours just above and just below the bar for one column range, plus their mean. */
function sceneAt(img, xa, xb, cy, s) {
  const up = box(img, xa, xb, cy - 29 * s, cy - 21.5 * s), dn = box(img, xa, xb, cy + 23.6 * s, cy + 28 * s), bg = [];
  if (up) bg.push(up); if (dn) bg.push(dn); if (up && dn) bg.push([(up[0] + dn[0]) / 2, (up[1] + dn[1]) / 2, (up[2] + dn[2]) / 2]);
  return bg;
}
/** Tint offsets to accept on side m: the standard one, and the one measured on the always-empty inner tip of the bar
 *  (streams with colour filters or a saturated picture differ from the standard). x0 = screen centre in image pixels. */
export function barTints(img, m, x0, cy, s, st) {
  const { g, o } = BAR[m], sx = s * st, c = x0 + (m ? 1 : -1) * 199.5 * sx, xa = c - 6.5 * sx, xb = c + 6.5 * sx, v = box(img, xa, xb, cy - 12 * s, cy + 14 * s), out = [o]; if (!v) return out;
  let best = null, bd = 1e9; for (const q of sceneAt(img, xa, xb, cy, s)) { const t = [0, 1, 2].map(k => v[k] - g * q[k]), d = t.reduce((a, z, k) => a + (z - o[k]) ** 2, 0); if (d < bd) { bd = d; best = t; } }
  if (best && bd < 3 * 45 * 45) out.push(best); return out;
}
/** Share of a slot that looks like the bare team bar. A dead player leaves the bar empty; an overlay (webcam, banner,
 *  chat) replaces it. The scene colour is taken just above and just below the bar. */
export function bareBar(img, m, cx, cy, s, st, tints = [BAR[m].o]) {
  const { g } = BAR[m], sx = s * st, part = tints.map(() => 0); let n = 0;
  for (let c = 0; c < 6; c++) {
    const xa = cx + (-24 + 8 * c) * sx, xb = xa + 8 * sx, bg = sceneAt(img, xa, xb, cy, s);
    for (const [ya, yb] of [[-13, -3], [-3, 7], [7, 17]]) {
      const v = box(img, xa, xb, cy + ya * s, cy + yb * s); if (!v || !bg.length) continue; n++;
      tints.forEach((o, t) => { let e = 1e9; for (const q of bg) { let d = 0; for (let k = 0; k < 3; k++) d += (v[k] - g * q[k] - o[k]) ** 2; if (d < e) e = d; } part[t] += Math.max(0, Math.min(1, (20 - Math.sqrt(e / 3)) / 8)); }); // full marks up to 12 levels off, none from 20
    }
  }
  return n ? Math.max(...part) / n : 0;
}

/** Score one slot. (cx,cy,w,h) in image pixels; jit = jitter offsets in pixels. */
function slot(img, bank, mirror, cx, cy, w, h, jx, jy, best) {
  let top = -1, ox = 0, oy = 0; best.fill(-1);
  samplePatches(img, cx, cy, w, h, bank.t, jx, jy, patchBuf(bank.t), (p, dx, dy) => { const s = correlate(bank, mirror, p, best); if (s > top) { top = s; ox = dx; oy = dy; } });
  return { top, ox, oy };
}

/* ---------- geometry ---------- */
const X = (g, m, k) => g.cx + (m ? 1 : -1) * (HUD.first + HUD.step * k) * g.s * g.st;
const strong = t => t.score > .7 && t.margin > .1;

/** Best position of the portrait near (x,y): coarse search with the small templates. */
function seek(img, lo, m, x, y, g, reach, stepX, buf) {
  const jx = []; for (let d = -reach; d <= reach + .01; d += stepX) jx.push(d * g.s); const r = slot(img, lo, m, x, y, HUD.size * g.s * g.st, HUD.size * g.s, jx, [-1.2 * g.s, 1.2 * g.s], buf); return { ...top2(buf), x: x + r.ox, y: y + r.oy };
}
/** Least-squares centre and stretch from portraits whose slot numbers are known. */
function fit(P, g) {
  let n = 0, a = 0, b = 0, aa = 0, ab = 0, y = 0; for (const p of P) { const u = (p.m ? 1 : -1) * (HUD.first + HUD.step * p.k) * g.s; n++; a += u; b += p.x; aa += u * u; ab += u * p.x; y += p.y; }
  const d = n * aa - a * a; if (n < 2 || d < 1e-6 * aa) return { ...g, cx: g.cx + (b - a * g.st) / n - g.cx, y: y / n }; const st = (n * ab - a * b) / d; return { ...g, st, cx: (b - st * a) / n, y: y / n };
}
/** Walk outwards slot by slot, refining the geometry as portraits are found. */
function track(img, lo, g0, buf) {
  let g = g0, P = []; for (let k = 0; k < 5; k++) for (const m of [0, 1]) { const x = X(g, m, k); if (x < 4 || x > img.width - 4) continue; const r = seek(img, lo, m, x, g.y, g, P.length < 3 ? 8 : 5, P.length < 3 ? 2.7 : 2.5, buf); if (strong(r)) { P.push({ m, k, x: r.x, y: r.y, q: r.score }); if (P.length >= 2 && new Set(P.map(p => p.m + ':' + p.k)).size >= 2) { const f = fit(P, g); if (Math.abs(f.st / g0.st - 1) < .09) g = f; } } }
  return { g, P };
}
/** Full search along the bar for unusual setups: any horizontal stretch, or a HUD that is not centred. */
function sweep(img, lo, g0, buf) {
  const hits = [];
  for (const st of [1, 1.2, 1.44]) for (const m of [0, 1]) { const g = { ...g0, st };
    for (const h of scout(img, lo, m, g.y, HUD.size * g.s * st, HUD.size * g.s, 10 * g.s, img.width - 10 * g.s, 5 * g.s, 24 * g.s, .64, 9)) { const r = seek(img, lo, m, h.x, g.y, g, 4, 1.6, buf); if (strong(r)) hits.push({ m, x: r.x, y: r.y, q: r.score }); } }
  const H = []; for (const h of hits.sort((p, q) => q.q - p.q)) if (H.every(z => z.m !== h.m || Math.abs(z.x - h.x) > 16 * g0.s)) H.push(h);
  if (H.length < 3) return null; let best = null;
  const judge = (cx, st) => { if (st < .94 || st > 1.62) return; let q = 0; const P = []; for (const h of H) { const u = (h.m ? 1 : -1) * (h.x - cx) / (g0.s * st), k = Math.round((u - HUD.first) / HUD.step), e = Math.abs(u - HUD.first - HUD.step * k); if (k >= 0 && k < 5 && e < 4) { q += h.q * (1 - e / 8); P.push({ ...h, k }); } } q -= Math.abs(cx - g0.cx) / (400 * g0.s); if (P.length >= 3 && (!best || q > best.q)) best = { q, cx, st, P }; };
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) { const p = H[i], q = H[j];
    if (p.m !== q.m) { const [l, r] = p.m ? [q, p] : [p, q]; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const st = (r.x - l.x) / g0.s / (2 * HUD.first + HUD.step * (a + b)); judge(l.x + (HUD.first + HUD.step * a) * g0.s * st, st); } }
    else for (let d = 1; d < 5; d++) { const st = Math.abs(p.x - q.x) / g0.s / (HUD.step * d); for (let a = 0; a + d < 5; a++) { const inner = p.m ? Math.min(p.x, q.x) : Math.max(p.x, q.x); judge(inner - (p.m ? 1 : -1) * (HUD.first + HUD.step * a) * g0.s * st, st); } } }
  return best && fit(best.P, { ...g0, st: best.st, cx: best.cx });
}

/* ---------- slot states ---------- */
/** Brightness step of the health bar that sits under every living player's portrait. */
function healthBar(img, g, m, x) {
  const w = 14 * g.s * g.st, b = box(img, x - w, x + w, g.y + 28 * g.s, g.y + 31 * g.s), u = box(img, x - w, x + w, g.y + 21.6 * g.s, g.y + 24 * g.s); if (!b || !u) return 0;
  return (b[0] + b[1] + b[2] - u[0] - u[1] - u[2]) / 3;
}

/**
 * img: {data,width,height,ch,x0,fullW,fullH} (x0 = column of the crop inside the full frame).
 * banks: {lo, hi, top} (top = upper half of each portrait, for faces partly hidden by an overlay).
 * hint: geometry remembered from an earlier frame of the same stream, {cx, st} with cx as a share of the width.
 * Returns {left, right, seen:{left,right}, dead, clean, stretch, geo, score} or null when there is no HUD.
 *   left/right: agents that were read, {agent, score, margin, sure, part, slot}
 *   dead: empty places on [left, right]; clean: nobody is visibly dead; hidden: places covered by an overlay, per side
 */
export function readHud(img, banks, hint) {
  const s = img.fullH / 1080, c0 = img.fullW / 2 - (img.x0 || 0), lo = banks.lo, hi = banks.hi, bl = new Float32Array(lo.K), bh = new Float32Array(hi.K), y = HUD.y * s;
  const j1 = [-2 * s, 0, 2 * s], sz = HUD.size * s; let g = null, e0 = 0;
  // 1. horizontal stretch and centre, from the two places nearest the centre
  const tryAt = (st, cx) => {
    let e = 0, n = 0; for (const m of [0, 1]) { let b = null; for (let k = 0; k < 2 && !b; k++) { const r = slot(img, lo, m, cx + (m ? 1 : -1) * (HUD.first + HUD.step * k) * s * st, y, sz * st, sz, j1, j1, bl), t = top2(bl); if (t.score > .66 && t.margin > .08) b = { q: t.score, r }; } if (b) { e += b.q; n++; } }
    if (n && (!g || e > e0 + .03)) { g = { s, st, cx, y }; e0 = e; }
  };
  if (hint) tryAt(hint.st, hint.cx * img.fullW - (img.x0 || 0));
  if (e0 < 1.5) for (const st of STRETCH) { tryAt(st, c0); if (st === 1 && e0 > 1.5) break; }
  if (!g) return null;
  // 2. fit the exact geometry; fall back to a full sweep when the places do not line up
  let r = track(img, lo, g, bl), places = classify(r.g);
  const odd = p => p.flat().filter(z => z && z.state === 'h').length + (p.flat().filter(z => z && z.a).length < 3 ? 2 : 0);
  if (!hint && odd(places) >= 2) {
    const w = sweep(img, lo, { s, st: g.st, cx: c0, y }, bl), n = p => p.flat().filter(z => z && z.a && !z.a.part).length;
    if (w) {
      let q = track(img, lo, w, bl), p2 = classify(q.g);
      // a hole next to the score while players further out are alive: the whole row may be read one place off
      if (p2.some(o => !o[0].a && o.some(z => z.a))) for (const d of [-1, 1]) { const q3 = track(img, lo, { ...w, cx: w.cx + d * HUD.step * s * w.st }, bl), p3 = classify(q3.g); if (n(p3) > n(p2)) { q = q3; p2 = p3; } }
      if (n(p2) > n(places)) { r = q; places = p2; }
    }
  }
  g = r.g;

  /** Read all ten places: {state:'a' read | 'h' alive or covered | 'd' empty bar, a} */
  function classify(g) {
    const out = [[], []];
    for (const m of [0, 1]) { const tints = barTints(img, m, g.cx, g.y, g.s, g.st);
      for (let k = 0; k < 5; k++) {
        const x = X(g, m, k), w = 20 * g.s * g.st; if (x - w * .6 < 0 || x + w * .6 > img.width) { out[m].push({ state: 'o' }); continue; } // outside the picture
        const bare = bareBar(img, m, x, g.y, g.s, g.st, tints), hp = healthBar(img, g, m, x); if (bare > .97 && hp < 8) { out[m].push({ state: 'd', bare }); continue; }
        const a = slot(img, lo, m, x, g.y, sz * g.st, sz, [-1.5 * s, 0, 1.5 * s], [-1.5 * s, 0, 1.5 * s], bl); let got = null;
        const decide = (bank, ox, oy, list) => { const p = patchBuf(bank.t); bh.fill(.3); for (const [dx, dy] of FINE) { samplePatch(img, x + ox + dx * s, g.y + oy + dy * s, sz * g.st, sz, bank.t, p); correlate(bank, m, p, bh, list); } return top2(bh); };
        if (a.top >= .5) { const short = Array.from(bl, (v, i) => [v, i]).filter(p => p[0] > .3).sort((p, q) => q[0] - p[0]).slice(0, 6).map(v => v[1]), t = decide(hi, a.ox, a.oy, short); if (t.score >= ACCEPT && t.margin >= MARGIN) got = { agent: t.k, score: t.score, margin: t.margin, sure: t.score >= SURE && t.margin >= SURE_MARGIN, slot: k }; }
        if (!got && banks.top && bare < .75) { const t = decide(banks.top, 0, 0); if (t.score >= .84 && t.margin >= .16) got = { agent: t.k, score: t.score, margin: t.margin, sure: false, part: true, slot: k }; }
        out[m].push(got ? { state: 'a', a: got, bare, hp } : { state: bare >= .78 && hp < (m ? 14 : 45) || bare >= .6 && hp < (m ? 9 : 25) ? 'd' : 'h', bare, hp });
      } }
    // living players are packed towards the centre: everything inside a living one is alive, everything beyond a dead one is dead
    for (const [m, o] of out.entries()) {
      const seen = new Map(); o.forEach((z, k) => { if (!z.a) return; const q = seen.get(z.a.agent); if (q === undefined) seen.set(z.a.agent, k); else { const w = z.a.score > o[q].a.score ? q : k; o[w] = { state: 'h', bare: o[w].bare, hp: o[w].hp }; if (w === q) seen.set(z.a.agent, k); } });
      let last = -1; o.forEach((z, k) => { if (z.a && !z.a.part || z.a && z.hp > (m ? 14 : 45)) last = k; }); o.forEach((z, k) => { if (k < last && z.state === 'd') z.state = 'h'; });
      const f = o.findIndex((z, k) => k > last && z.state === 'd'); if (f >= 0) o.forEach((z, k) => { if (k > f && z.state !== 'o') { z.state = 'd'; z.a = null; } });
    }
    return out;
  }
  const side = m => places[m].filter(z => z.a).map(z => z.a), left = side(0), right = side(1), whole = left.concat(right).filter(a => !a.part);
  if (!whole.length || whole.length === 1 && !whole[0].sure) return null;
  const count = (m, st) => places[m].filter(z => st.includes(z.state)).length, dead = [count(0, 'd'), count(1, 'd')];
  return { left, right, dead, hidden: [count(0, 'ho'), count(1, 'ho')], clean: !dead[0] && !dead[1], stretch: g.st, geo: { cx: (g.cx + (img.x0 || 0)) / img.fullW, st: g.st }, score: readScore(img, g.cx, g.y, g.s, g.st), states: places.map(p => p.map(z => z.a ? z.a.part ? 'p' : 'A' : z.state).join('')), raw: places.map(p => p.map(z => [z.bare, z.hp])) };
}
