// Finds the ten agents in a photo or screenshot of the match loading screen (or of the in-game HUD).
// 1. multi-scale sliding NCC proposes portraits anywhere in the picture;
// 2. RANSAC looks for evenly spaced lines of portraits (columns on the loading screen, rows in the HUD), which
//    tolerates tilt, perspective and layout changes between game versions;
// 3. every slot on those lines, including ones the proposals missed, is re-sampled and classified at full resolution.
import { correlate, samplePatches, top2 } from './agents.js';
import { fitPlane } from './mapphoto.js';

/** Box-filter resize to w x h RGB. */
export function resize(img, w, h) {
  const { data, width: W, height: H, ch: C } = img, out = new Uint8ClampedArray(w * h * 3), kx = W / w, ky = H / h;
  const n = Math.max(1, Math.min(6, Math.round(Math.max(kx, ky)))), inv = 1 / (n * n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) { const v = Math.min(H - 1, ((y + (j + .5) / n) * ky) | 0) * W; for (let i = 0; i < n; i++) { const o = (v + Math.min(W - 1, ((x + (i + .5) / n) * kx) | 0)) * C; r += data[o]; g += data[o + 1]; b += data[o + 2]; } }
    const o = (y * w + x) * 3; out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv;
  }
  return { data: out, width: w, height: h, ch: 3 };
}

/** Slide every agent over the image at one scale. bank.t pixels in `im` equal one portrait. */
export function propose(im, bank, mirrors = 2, min = 0.68) {
  const { data, width: W, height: H } = im, t = bank.t, nx = W - t + 1, ny = H - t + 1, out = []; if (nx < 1 || ny < 1) return out;
  const best = new Float32Array(nx * ny).fill(-1), who = new Uint8Array(nx * ny);
  // skip flat areas quickly with a luminance variance test on integral images
  const I = new Float64Array((W + 1) * (H + 1)), Q = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let a = 0, b = 0; for (let x = 0; x < W; x++) { const o = (y * W + x) * 3, l = (data[o] + data[o + 1] + data[o + 2]) / 3; a += l; b += l * l; const i = (y + 1) * (W + 1) + x + 1; I[i] = I[i - W - 1] + a; Q[i] = Q[i - W - 1] + b; } }
  const live = []; const A = t * t;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (W + 1) + x, b = a + t, c = a + t * (W + 1), d = c + t, s = I[d] - I[b] - I[c] + I[a], q = Q[d] - Q[b] - Q[c] + Q[a]; if (q / A - (s / A) ** 2 > 90) live.push(y * nx + x); }
  // sums per pixel, and the same for 2 x 2 blocks, which serve as a quick pre-check: a portrait never scores much lower there
  const N = W * H, S = new Float32Array(N), Z = new Float32Array(N), D = new Float32Array(N * 3), S2 = new Float32Array(N), Z2 = new Float32Array(N), pre = bank.pre, cut = min - .16;
  for (let i = 0, o = 0; i < N; i++, o += 3) { const r = data[o], g = data[o + 1], b = data[o + 2]; S[i] = r + g + b; Z[i] = r * r + g * g + b * b; }
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x, o = i * 3, q = o + W * 3, r = (data[o] + data[o + 3] + data[q] + data[q + 3]) / 4, g = (data[o + 1] + data[o + 4] + data[q + 1] + data[q + 4]) / 4, b = (data[o + 2] + data[o + 5] + data[q + 2] + data[q + 5]) / 4; D[o] = r; D[o + 1] = g; D[o + 2] = b; S2[i] = r + g + b; Z2[i] = r * r + g * g + b * b; }
  const cells = Array.from({ length: pre.n }, (_, i) => ((i / pre.u) | 0) * 2 * W + i % pre.u * 2);
  for (let m = 0; m < mirrors; m++) for (let k = 0; k < bank.K; k++) {
    const { idx, w, f } = bank.sets[m][k], n = idx.length, off = new Int32Array(n), d = pre.d[m], from = k * pre.n * 4;
    for (let i = 0; i < n; i++) { const p = idx[i] / 3; off[i] = ((p / t) | 0) * W + p % t; }
    for (const g of live) {
      const o = ((g / nx) | 0) * W + g % nx; let dot = 0, mu = 0, e = 0;
      for (let i = 0, q = from; i < cells.length; i++, q += 4) { const j = o + cells[i], a = d[q], c = j * 3; dot += D[c] * d[q + 1] + D[c + 1] * d[q + 2] + D[c + 2] * d[q + 3]; mu += a * S2[j]; e += a * Z2[j]; }
      if (dot < 0 || dot * dot < cut * cut * (e - mu * mu)) continue; dot = mu = e = 0;
      for (let i = 0, q = 0; i < n; i++, q += 3) { const j = o + off[i], a = w[i], c = j * 3; dot += data[c] * f[q] + data[c + 1] * f[q + 1] + data[c + 2] * f[q + 2]; mu += a * S[j]; e += a * Z[j]; }
      const v = e - mu * mu; if (v < 30 || dot < min * 5) continue; const s = dot / Math.sqrt(v); if (s > best[g]) { best[g] = s; who[g] = k * 2 + m; }
    }
  }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { // non-maximum suppression
    const s = best[y * nx + x]; if (s < min) continue; let ok = true;
    for (let v = Math.max(0, y - 3); ok && v <= Math.min(ny - 1, y + 3); v++) for (let u = Math.max(0, x - 3); u <= Math.min(nx - 1, x + 3); u++) { const z = best[v * nx + u]; if (z > s || (z === s && (v < y || (v === y && u < x)))) { ok = false; break; } }
    if (ok) out.push({ x: (x + t / 2) / W, y: (y + t / 2) / H, size: t / W, agent: who[y * nx + x] >> 1, m: who[y * nx + x] & 1, q: s });
  }
  return out;
}


/** Sample a (possibly rotated) square patch: centre, side and unit x-axis direction in image pixels. */
function sampleRot(img, cx, cy, size, ux, uy, t, out) {
  const { data, width: W, height: H, ch: C } = img, n = Math.max(1, Math.min(5, Math.round(size / t))), inv = 1 / (n * n), d = size / (t * n);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = (x * n + i + .5) * d - size / 2, e = (y * n + j + .5) * d - size / 2;
      let u = cx + a * ux - e * uy - .5, v = cy + a * uy + e * ux - .5; u = u < 0 ? 0 : u > W - 1.001 ? W - 1.001 : u; v = v < 0 ? 0 : v > H - 1.001 ? H - 1.001 : v;
      const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, o = (vi * W + ui) * C, q = o + W * C, k0 = (1 - fu) * (1 - fv), k1 = fu * (1 - fv), k2 = (1 - fu) * fv, k3 = fu * fv;
      r += k0 * data[o] + k1 * data[o + C] + k2 * data[q] + k3 * data[q + C]; g += k0 * data[o + 1] + k1 * data[o + C + 1] + k2 * data[q + 1] + k3 * data[q + C + 1]; b += k0 * data[o + 2] + k1 * data[o + C + 2] + k2 * data[q + 2] + k3 * data[q + C + 2];
    }
    const o = (y * t + x) * 3; out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv;
  }
}

/** Classify a portrait near (x,y); searches a small neighbourhood and both orientations. */
function look(img, bank, x, y, size, ux, uy, mirrors, wide, fast) {
  const p = new Float32Array(bank.t ** 2 * 3); let best = null; const off = fast ? [-.1, 0, .1] : wide ? [-.14, -.07, 0, .07, .14] : [-.06, 0, .06], zs = fast ? [.9, 1, 1.11] : wide ? [.88, .96, 1.05, 1.15] : [.95, 1.04];
  for (const m of mirrors) {
    const s = new Float32Array(bank.K).fill(.4); let top = -1, at = { x, y, size }; // agents dropped by the pre-check score below this
    if (ux === 1 && !uy) { for (const z of zs) { const d = off.map(o => o * size); samplePatches(img, x, y, size * z, size * z, bank.t, d, d, p, (_, dx, dy) => { const q = correlate(bank, m, p, s); if (q > top) { top = q; at = { x: x + dx, y: y + dy, size: size * z }; } }, 5); } } // upright: shifted copies share the work
    else for (const z of zs) for (const dy of off) for (const dx of off) {
      const cx = x + (dx * ux - dy * uy) * size, cy = y + (dx * uy + dy * ux) * size; sampleRot(img, cx, cy, size * z, ux, uy, bank.t, p);
      const q = correlate(bank, m, p, s); if (q > top) { top = q; at = { x: cx, y: cy, size: size * z }; }
    }
    const t = top2(s); if (!best || t.score > best.score) best = { agent: t.k, score: t.score, margin: t.margin, second: t.second, m, ...at };
  }
  return best;
}

/** Find the best evenly spaced line of >=3 portraits. vertical: loading-screen columns; otherwise HUD rows. */
function findLines(P, vertical) {
  const A = vertical ? 'y' : 'x', B = vertical ? 'x' : 'y', out = [], lim = vertical ? [1.02, 1.95] : [1.2, 2.3];
  for (const a of P) for (const b of P) {
    const d = b[A] - a[A], s = (a.size + b.size) / 2; if (d < s * lim[0] || Math.abs(b[B] - a[B]) > d * .22 || Math.abs(a.size - b.size) > s * .3) continue;
    for (let k = 1; k <= 4; k++) {
      const st = d / k; if (st < s * lim[0] || st > s * lim[1]) continue;
      const sb = (b[B] - a[B]) / k, hit = []; let q = 0;
      for (const c of P) { const r = Math.round((c[A] - a[A]) / st); if (Math.abs(r) > 4 || Math.abs(c.size - s) > s * .3) continue; const e = Math.hypot(c[A] - a[A] - r * st, c[B] - a[B] - r * sb) / s; if (e < .22) { const o = hit.find(h => h.r === r); if (!o) { hit.push({ r, c }); q += c.q; } else if (c.q > o.c.q) { q += c.q - o.c.q; o.c = c; } } }
      if (hit.length < 3) continue; const rs = hit.map(h => h.r); if (Math.max(...rs) - Math.min(...rs) > 4) continue;
      out.push({ n: hit.length, q, hit, st, sb, s, a });
    }
  }
  return out.sort((x, y) => y.n - x.n || y.q - x.q);
}
/** Least-squares line position = p0 + r * dp through the hits. */
function refit(hit) {
  const n = hit.length, mr = hit.reduce((s, h) => s + h.r, 0) / n, mx = hit.reduce((s, h) => s + h.c.x, 0) / n, my = hit.reduce((s, h) => s + h.c.y, 0) / n; let rr = 0, rx = 0, ry = 0, rs = 0; const ms = hit.reduce((s, h) => s + h.c.size, 0) / n;
  for (const h of hit) { const d = h.r - mr; rr += d * d; rx += d * (h.c.x - mx); ry += d * (h.c.y - my); rs += d * (h.c.size - ms); }
  const dx = rx / rr, dy = ry / rr, ds = Math.abs(rs / rr) < ms * .03 ? rs / rr : 0; return r => ({ x: mx + dx * (r - mr), y: my + dy * (r - mr), size: ms + ds * (r - mr) });
}

/** Turn proposals into up to two groups of slots. Returns [{slots:[...], n, m, vertical}] ordered left to right. */
export function groups(img, banks, dets, vertical) {
  const W = img.width, H = img.height, P0 = dets.map(d => ({ x: d.x * W, y: d.y * H, size: d.size * W, q: d.q, m: d.m, agent: d.agent })).sort((a, b) => b.q - a.q).slice(0, 220);
  // confirm proposals at full resolution; this removes nearly all false ones
  const P = P0.map(d => { const r = look(img, banks.lo, d.x, d.y, d.size, 1, 0, [d.m], true, true); return { ...r, q: r.score }; }).filter(d => d.score > .66 && d.margin > .06);
  const keep = []; for (const d of P.sort((a, b) => b.q - a.q)) if (!keep.some(k => Math.hypot(k.x - d.x, k.y - d.y) < Math.min(k.size, d.size) * .5)) keep.push(d);
  const found = []; let pool = keep;
  for (let g = 0; g < 2; g++) {
    const l = findLines(pool, vertical)[0]; if (!l) break;
    const at = refit(l.hit), d = at(1), o = at(0), L = Math.hypot(d.x - o.x, d.y - o.y), ux = vertical ? (d.y - o.y) / L : (d.x - o.x) / L, uy = vertical ? -(d.x - o.x) / L : (d.y - o.y) / L;
    const m = l.hit.reduce((s, h) => s + (h.c.m ? 1 : -1), 0) > 0 ? 1 : 0, rs = l.hit.map(h => h.r), lo = Math.min(...rs), hi = Math.max(...rs), read = new Map();
    const get = r => { if (!read.has(r)) { const p = at(r); read.set(r, p.x < 0 || p.y < 0 || p.x > W || p.y > H ? null : look(img, banks.hi, p.x, p.y, p.size, ux, uy, [m], false)); } return read.get(r); };
    let best = null; for (let s = hi - 4; s <= lo; s++) { let q = 0; for (let r = s; r < s + 5; r++) { const z = get(r); if (z) q += Math.max(0, z.score - .5) + (z.margin > .1 ? .2 : 0); } if (!best || q > best.q) best = { s, q }; }
    found.push({ n: l.n, m, vertical, hit: l.hit, size: l.s, slots: [0, 1, 2, 3, 4].map(i => get(best.s + i)), line: at });
    pool = pool.filter(p => !l.hit.some(h => h.c === p) && (vertical ? Math.abs(p.x - o.x) > l.s * 3 : Math.abs(p.x - (at(best.s + 2).x)) > l.s * 3));
  }
  return found.sort((a, b) => a.line(0).x - b.line(0).x);
}

// Loading-screen layout of the current game version, 1080p units (measured from real frames).
const LX = [110, 1810], LY = r => 234 + 166.8 * r, LS = 114, NX = x => (x - 960) / 960, NY = y => (y - 540) / 960;

/** Similarity transform (shift, scale, rotation) through point pairs, as a plane mapping. */
function fitSim(P) {
  const n = P.length; let mx = 0, my = 0, mu = 0, mv = 0; for (const [x, y, u, v] of P) { mx += x / n; my += y / n; mu += u / n; mv += v / n; }
  let a = 0, b = 0, d = 0; for (const [x, y, u, v] of P) { const X = x - mx, Y = y - my, U = u - mu, V = v - mv; a += X * U + Y * V; b += X * V - Y * U; d += X * X + Y * Y; }
  a /= d; b /= d; return [a, -b, mu - a * mx + b * my, b, a, mv - b * mx - a * my, 0, 0];
}

/** Lock all ten slots to one perspective-correct plane, from two columns or from one clear column. Returns null if the layout does not fit. */
function lock(img, banks, g) {
  const at = (H, m, r) => { const p = (x, y) => { const a = NX(x), b = NY(y), w = H[6] * a + H[7] * b + 1; return [(H[0] * a + H[1] * b + H[2]) / w, (H[3] * a + H[4] * b + H[5]) / w]; }, c = p(LX[m], LY(r)), e = p(LX[m] + LS / 2, LY(r)), d = p(LX[m] - LS / 2, LY(r)), L = Math.hypot(e[0] - d[0], e[1] - d[1]); return { x: c[0], y: c[1], size: L, ux: (e[0] - d[0]) / L, uy: (e[1] - d[1]) / L }; };
  const inside = p => p.x > 0 && p.y > 0 && p.x < img.width && p.y < img.height && p.size > 6 && p.size < img.width * .15;
  const value = s => s ? Math.max(0, s.score - .5) + (s.margin > .1 ? .2 : 0) : 0, mir = [0, 0]; // the loading screen shows both teams unmirrored
  const strong = l => { const z = l.hit.filter(h => h.c.score > .74 && h.c.margin > .12); return z.length >= 2 ? z : l.hit; }, hits = g.map(strong);
  let best = null; const range = l => { const rs = l.map(h => h.r), o = []; for (let s = -Math.min(...rs); s <= 4 - Math.max(...rs); s++) o.push(s); return o; };
  if (hits.length === 2) for (const a of range(hits[0])) for (const b of range(hits[1])) {
    const P = [...hits[0].map(h => [NX(LX[0]), NY(LY(h.r + a)), h.c.x, h.c.y]), ...hits[1].map(h => [NX(LX[1]), NY(LY(h.r + b)), h.c.x, h.c.y])], H = fitPlane(P, true); if (!H) continue;
    let err = 0; for (const [x, y, u, v] of P) { const w = H[6] * x + H[7] * y + 1; err = Math.max(err, Math.hypot((H[0] * x + H[1] * y + H[2]) / w - u, (H[3] * x + H[4] * y + H[5]) / w - v)); }
    const c = at(H, 0, 2); if (!inside(c) || err > c.size * .6 || c.size / g[0].size > 1.35 || c.size / g[0].size < .7 || Math.abs(Math.atan2(c.uy, c.ux)) > .5) continue;
    const up = at(H, 0, 1), dn = at(H, 0, 3), l = at(H, 0, 2), rr = at(H, 1, 2), vx = dn.x - up.x, vy = dn.y - up.y, hx = rr.x - l.x, hy = rr.y - l.y, shear = Math.abs((vx * hx + vy * hy) / Math.hypot(vx, vy) / Math.hypot(hx, hy));
    const aspect = Math.abs(Math.log(Math.hypot(hx, hy) / Math.hypot(vx, vy) / (1700 / 333.6)));
    let q = -err / c.size - 6 * shear - aspect; for (const m of [0, 1]) for (let r = 0; r < 5; r++) { const p = at(H, m, r); if (inside(p)) q += value(look(img, banks.lo, p.x, p.y, p.size, p.ux, p.uy, [mir[m]], true, true)); }
    if (!best || q > best.q) best = { q, H };
  }
  for (const [m, l] of hits.entries()) { // a webcam may hide most of the other column
    if (l.length < 3) continue;
    for (const side of [0, 1]) for (const s of range(l)) { const H = fitSim(l.map(h => [NX(LX[side]), NY(LY(h.r + s)), h.c.x, h.c.y])), c = at(H, side, 2); if (!inside(c) || Math.abs(Math.log(c.size / g[m].size)) > .3) continue; let q = -.15; for (const k of [0, 1]) for (let r = 0; r < 5; r++) { const p = at(H, k, r); if (inside(p)) q += value(look(img, banks.lo, p.x, p.y, p.size, p.ux, p.uy, [mir[k]], true, true)); } if (!best || q > best.q) best = { q, H }; }
  }
  if (!best) return null; let H = best.H, teams = null;
  for (let it = 0; it < 3; it++) { // refit on every slot that reads well, then read again
    teams = [0, 1].map(m => [0, 1, 2, 3, 4].map(r => { const p = at(H, m, r); return inside(p) ? look(img, it < 2 ? banks.lo : banks.hi, p.x, p.y, p.size, p.ux, p.uy, [mir[m]], it < 1, it < 2) : null; }));
    if (it === 2) break; const P = []; teams.forEach((t, m) => t.forEach((s, r) => { if (s && s.score > .7 && s.margin > .1) P.push([NX(LX[m]), NY(LY(r)), s.x, s.y]); }));
    if (P.length >= 5 && P.some(p => p[0] < 0) && P.some(p => p[0] > 0)) { const h = fitPlane(P, P.length < 8 || it < 1); if (h) H = h; }
  }
  return teams;
}

// In-game HUD: two rows on one straight line, enemy side mirrored, living players packed towards the centre.
const HX = (m, k) => 960 + (m ? 1 : -1) * (230 + 65.8 * k), HY = 49.4, HS = 40;
/** Place all ten HUD slots from whichever portraits were recognised. */
function lockHud(img, banks, g) {
  const at = (H, m, k) => { const p = (x, y) => { const a = NX(x), b = NY(y); return [H[0] * a + H[1] * b + H[2], H[3] * a + H[4] * b + H[5]]; }, c = p(HX(m, k), HY), e = p(HX(m, k) + HS / 2, HY), d = p(HX(m, k) - HS / 2, HY), L = Math.hypot(e[0] - d[0], e[1] - d[1]); return { x: c[0], y: c[1], size: L, ux: (e[0] - d[0]) / L, uy: (e[1] - d[1]) / L }; };
  const inside = p => p.x > 0 && p.y > 0 && p.x < img.width && p.y < img.height && p.size > 6, value = s => s ? Math.max(0, s.score - .5) + (s.margin > .1 ? .2 : -.05) : 0; let best = null;
  for (const l of g) { const rs = l.hit.map(h => h.r), lo = Math.min(...rs), hi = Math.max(...rs);
    for (const side of [0, 1]) { if (l.hit.some(h => h.c.score > .8 && h.c.m !== side)) continue;
      for (let s = -lo; s <= 4 - hi; s++) {
        const H = fitSim(l.hit.map(h => { const k = side ? h.r + s : 4 - h.r - s; return [NX(HX(side, k)), NY(HY), h.c.x, h.c.y]; })), c = at(H, side, 2); if (!inside(c) || Math.abs(Math.log(c.size / l.size)) > .22) continue;
        let q = 0; for (const m of [0, 1]) for (let k = 0; k < 5; k++) { const p = at(H, m, k); if (inside(p)) q += value(look(img, banks.lo, p.x, p.y, p.size, p.ux, p.uy, [m], true, true)); } if (!best || q > best.q) best = { q, H };
      } } }
  if (!best) return null; let H = best.H, teams = null;
  for (let it = 0; it < 3; it++) {
    teams = [0, 1].map(m => [0, 1, 2, 3, 4].map(k => { const p = at(H, m, k); return inside(p) ? look(img, it < 2 ? banks.lo : banks.hi, p.x, p.y, p.size, p.ux, p.uy, [m], it < 1, it < 2) : null; })); if (it === 2) break;
    const P = []; teams.forEach((t, m) => t.forEach((s, k) => { if (s && s.score > .7 && s.margin > .1) P.push([NX(HX(m, k)), NY(HY), s.x, s.y]); })); if (P.length >= 3) H = fitSim(P);
  }
  return teams;
}

/** Portrait widths to try, as fractions of picture width. */
export const SCALES_LOADING = [.0565, .05, .0445, .0395, .064, .035, .072, .031, .0275]; // most likely first
export const SCALES_HUD = [.0195, .0175, .0157, .0216, .014, .024];

export function proposeAt(img, bank, frac, mirrors) { const w = Math.round(bank.t / frac); return propose(resize(img, w, Math.round(w * img.height / img.width)), bank, mirrors); }

/** Grade a slot for the review screen. */
export const grade = s => !s ? 'none' : s.score >= .78 && s.margin >= .16 ? 'sure' : s.score >= .6 && s.margin >= .07 ? 'check' : 'none';

/** Interpret proposals. kind: 'loading' | 'hud'. Returns {kind, teams:[[slot x5],[slot x5]]} or null. */
export function interpret(img, banks, dets, kind) {
  const g = groups(img, banks, dets, kind === 'loading'); if (!g.length) return null;
  if (kind === 'hud') { const t = lockHud(img, banks, g); return t && { kind, teams: t, n: t.flat().filter(x => grade(x) !== 'none').length, locked: true }; }
  const none = [null, null, null, null, null], solo = g.length === 1 || g[1].line(0).x - g[0].line(0).x < g[0].size * 3, first = solo && g.length === 2 && g[1].n > g[0].n ? g[1] : g[0], right = first.line(0).x > img.width / 2;
  const use = solo ? [first] : g, plain = solo ? right ? [none, first.slots] : [first.slots, none] : [g[0].slots, g[1].slots];
  const locked = kind === 'loading' && lock(img, banks, use), total = t => t.flat().reduce((s, x) => s + (x && x.margin > .1 ? Math.max(0, x.score - .5) : 0), 0);
  const teams = locked && total(locked) >= total(plain) * .75 ? locked : plain;
  if (solo && teams !== locked && first.n < 4) return null;
  return { kind, teams, n: teams.flat().filter(x => grade(x) !== 'none').length, locked: teams === locked };
}

/** Whole photo pipeline, independent of where the work runs (workers in the app, inline in tests).
 *  run(job, arg) performs: propose, interpret, squeeze, splash. width = how many propose jobs to run at once. */
export async function readPhoto(run, width = 3) {
  const search = async (scales, kind, good) => {
    let dets = [], best = null; for (let i = 0; i < scales.length; i += width) { dets = dets.concat(...await Promise.all(scales.slice(i, i + width).map((scale, j) => run('propose', { scale, mirrors: kind === 'hud' ? 2 : 1 }, j)))); const q = await run('interpret', { dets, kind }); if (q && (!best || q.n > best.n)) best = q; if (best && best.n >= good) break; } return best; };
  const worth = r => r ? r.teams.flat().reduce((a, x) => a + (x && x.margin > .1 ? Math.max(0, x.score - .5) : 0), 0) + (r.map && r.map.sure ? 1.5 : 0) : 0;
  const attempt = async f => { await run('squeeze', { k: f }); const r = await search(f === 1 ? SCALES_LOADING : SCALES_LOADING.map(s => s * 1.12), 'loading', 7); if (r) r.map = await run('splash', { teams: r.teams }); return r; };
  let r = await attempt(1);
  if (!r || r.n < 6 || !(r.map && r.map.sure)) { const u = await search(SCALES_HUD, 'hud', 5); if (u && u.n >= 4 && worth(u) > worth(r)) { u.map = null; return u; } }
  // map artwork and portraits check each other; when they disagree, the game may be stretched (4:3, 16:10): undo that and compare
  for (const f of [.75, .85]) if (!(r && r.n >= 6 && r.map && r.map.sure)) { const q = await attempt(f); if (worth(q) > worth(r) + .15) r = q; }
  return r;
}
