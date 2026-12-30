// Round-score reader. Glyphs 0-9 (12x15, 4 bit) were averaged from real HUD frames in the tuning set.
const GLYPHS = 'AAAAAAAAAAAAAAAAAAA2YwAAAASoikAAABlxGIAAABpQBZEAACpABKIAAClABKIAACpABKEAABlABZEAABhwB4AAAASneUAAAAA2YwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADYgAAAABd9gAAAAF79wAAAAAU1wAAAAAC1wAAAAAC1wAAAAAC1wAAAAAC1wAAAAAC1wAAAAACtwAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABHcwAAAAbJm0AAABhxGpAAAAEQCZAAAAAAO2AAAAABmRAAAAAHswAAAABbQAAAAAO3AAAAABnqiFAAAAV3d0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFXcwAAAAe4m0AAABZAKnAAAAAAGnAAAAADejAAAAAXyyAAAAABSmAAAAAAB5EAABZAGYEAAAeomkAAAAFXYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABQQAAAAAEogAAAAAJcAAAAAA6QAAAAAGIIgAAAAOkKSAAAAiROzAAACumjYIAACiZvqMAAAABS1AAAAAAFBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANmZiAAABi4hzAAABhQAAAAAAdiEAAAAAjKpxAAAAaDSWAAAAEQBYEAAAAABnEAAAVRKHAAAAWZmUAAAAA2UwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABUQAAAAAGkQAAAAAqUAAAAAB5IAAAAAPLYgAAAAfJmkAAABpxGJEAACowBKEAABlgB5EAAAWoikAAAAA1UgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANVVTAAABrbzrEAABqCPaAAAAMgPVAAAAAAfBAAAAAByAAAAAAG0wAAAAAboAAAAAA9YAAAAACLIAAAAABUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1YwAAAASXiUAAAAhwGHAAABlgB3AAAAaUalAAAASqqzAAABdiJ3AAABggA4EAAChABYEAAAWVaVAAAAFGZRAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1UgAAAAWqmkAAABqBGKEAACtQBrIAACtxGKEAAAa5rYAAAAFHzDAAAAACpgAAAAAFogAAAAAqYAAAAAAmEAAAAAAAAAAAAAAAAAAA';
const W = 44, H = 26, MAX = 24, GW = 12, GH = 15;
let bank = null;
function build() {
  const s = atob(GLYPHS), g = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); g[i * 2] = c >> 4; g[i * 2 + 1] = c & 15; }
  bank = [];
  for (let n = 0; n <= MAX; n++) {
    const t = new Float32Array(W * H), ds = n < 10 ? [[n, 0]] : n === 11 ? [[1, -8], [1, 8]] : n < 20 ? [[1, -9.5], [n - 10, 7]] : n === 21 ? [[2, -7], [1, 9]] : [[2, -8.5], [n - 20, 8.5]];
    for (const [d, dx] of ds) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + .5 - W / 2 - dx) / 2 + GW / 2 - .5, v = (y + .5 - H / 2) / 2 + GH / 2 - .5, a = Math.floor(u), b = Math.floor(v), f = u - a, h = v - b; if (a < 0 || a >= GW - 1 || b < 0 || b >= GH - 1) continue;
      const q = (d * GH + b) * GW + a, z = (1 - h) * (g[q] * (1 - f) + g[q + 1] * f) + h * (g[q + GW] * (1 - f) + g[q + GW + 1] * f); if (z > t[y * W + x]) t[y * W + x] = z;
    }
    let m = 0, e = 0; for (const v of t) m += v; m /= t.length; for (let i = 0; i < t.length; i++) { t[i] -= m; e += t[i] * t[i]; } e = 1 / Math.sqrt(e);
    for (let i = 0; i < t.length; i++) t[i] *= e; bank.push(t);
  }
}
const J = 2, BW = W + 2 * J, BH = H + 2 * J, B = new Float32Array(BW * BH), S = new Float32Array(MAX + 1);
// Half-size copies pick the few numbers worth comparing in full.
const w2 = W / 2, h2 = H / 2, P2 = new Float32Array(w2 * h2), C2 = new Float32Array(MAX + 1); let half = null;
const halve = () => { half = bank.map(t => { const o = new Float32Array(w2 * h2); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[(y >> 1) * w2 + (x >> 1)] += t[y * W + x]; return o; }); };
function one(img, cx, cy, sx, sy) {
  const { data, width: iw, height: ih } = img, C = img.ch; S.fill(-1); C2.fill(-1); if (!half) halve();
  const L = i => data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11;
  for (let y = 0; y < BH; y++) { // resample once with a margin, then try small shifts
    let v = cy + (y + .5 - BH / 2) * sy - .5; v = v < 0 ? 0 : v > ih - 1.001 ? ih - 1.001 : v; const vi = v | 0, fv = v - vi;
    for (let x = 0; x < BW; x++) { let u = cx + (x + .5 - BW / 2) * sx - .5; u = u < 0 ? 0 : u > iw - 1.001 ? iw - 1.001 : u; const ui = u | 0, fu = u - ui, p = (vi * iw + ui) * C, q = p + iw * C; B[y * BW + x] = (1 - fv) * ((1 - fu) * L(p) + fu * L(p + C)) + fv * ((1 - fu) * L(q) + fu * L(q + C)); }
  }
  const energy = (dx, dy) => { let mu = 0, e = 0; for (let y = 0; y < H; y++) for (let x = 0, o = (y + dy) * BW + dx; x < W; x++) { const z = B[o + x]; mu += z; e += z * z; } mu /= W * H; e -= mu * mu * W * H; return e < W * H * 9 ? 0 : 1 / Math.sqrt(e); };
  for (let dy = 0; dy <= 2 * J; dy += 2) for (let dx = 0; dx <= 2 * J; dx += 2) {
    const e = energy(dx, dy); if (!e) continue; for (let y = 0; y < h2; y++) for (let x = 0, o = (y * 2 + dy) * BW + dx; x < w2; x++, o += 2) P2[y * w2 + x] = (B[o] + B[o + 1] + B[o + BW] + B[o + BW + 1]) / 4;
    for (let n = 0; n <= MAX; n++) { const t = half[n]; let s = 0; for (let i = 0; i < P2.length; i++) s += t[i] * P2[i]; s *= e; if (s > C2[n]) C2[n] = s; }
  }
  const top = Array.from(C2.keys()).sort((a, b) => C2[b] - C2[a]).slice(0, 6); if (C2[top[0]] < .4) return { n: top[0], q: 0, m: 0 }; // nothing here looks like a number
  for (let dy = 0; dy <= 2 * J; dy++) for (let dx = 0; dx <= 2 * J; dx++) {
    const e = energy(dx, dy); if (!e) continue;
    for (const n of top) { const t = bank[n]; let s = 0; for (let y = 0, i = 0; y < H; y++) for (let x = 0, o = (y + dy) * BW + dx; x < W; x++, i++) s += t[i] * B[o + x]; s *= e; if (s > S[n]) S[n] = s; }
  }
  let a = 0, b = -1; for (let n = 1; n <= MAX; n++) if (S[n] > S[a]) { b = a; a = n; } else if (b < 0 || S[n] > S[b]) b = n;
  return { n: a, q: S[a], m: S[a] - S[b] };
}
/** Returns [own, enemy] or null. s0 = pixels per 1080p unit, st = horizontal stretch. */
export function readScore(img, cx, cy, s0, st) {
  if (!bank) build();
  const l = one(img, cx - 137 * s0 * st, cy, s0 * st, s0), r = one(img, cx + 137 * s0 * st, cy, s0 * st, s0);
  const ok = z => z.q > 0.62 && z.m > 0.05;
  if (!ok(l) || !ok(r)) return null;
  // reject impossible scores: past 13 only overtime (difference of at most two) is legal
  const hi = Math.max(l.n, r.n), lo = Math.min(l.n, r.n); if (hi > 13 && hi - lo > 2) return null;
  return [l.n, r.n];
}
