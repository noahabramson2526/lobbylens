// Identifies the map from the minimap's floor silhouette at any rotation, zoom and offset (the minimap may
// rotate with the player). Masked NCC evaluated in the Fourier domain on a 64x64 grid. Abstains when unsure.
import { MAP_SHAPES } from './mapdata.js';
const REGION = 450; // side of the analysed region in 1080p units
export const MAP_MIN = 0.6, MAP_MARGIN = 0.15;
const SRC = 64; // stored silhouette resolution
const shapes = new Map();

export function addShape(name, a64) { // a64: Float32Array(64*64), 0..1 floor coverage
  const w = new Float32Array(SRC * SRC); // halo: the map plus its immediate surroundings
  for (let y = 0; y < SRC; y++) for (let x = 0; x < SRC; x++) { let m = 0; for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) { const p = x + u, q = y + v; if (p >= 0 && q >= 0 && p < SRC && q < SRC && u * u + v * v <= 17 && a64[q * SRC + p] > m) m = a64[q * SRC + p]; } w[y * SRC + x] = m > .4 ? 1 : 0; }
  shapes.set(name, { a: a64, w });
}
function init() {
  if (shapes.size) return;
  for (const [n, b] of Object.entries(MAP_SHAPES)) { const s = atob(b), a = new Float32Array(SRC * SRC); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a[i * 2] = (c >> 4) / 15; a[i * 2 + 1] = (c & 15) / 15; } addShape(n, a); }
}
export function mapNames() { init(); return [...shapes.keys()]; }

/** Correlator on an N x N grid where S cells span the region. */
function correlator(N, S) {
  const LOG = Math.log2(N), COS = new Float32Array(N / 2), SIN = new Float32Array(N / 2), REV = new Uint8Array(N);
  for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = Math.sin(2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < LOG; b++) if (i >> b & 1) r |= (N / 2) >> b; REV[i] = r; }
  const fft1 = (re, im, o, st, inv) => {
    for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { const a = o + i * st, b = o + j * st; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
    for (let h = 1, k = N / 2; h < N; h <<= 1, k >>= 1) for (let j = 0; j < h; j++) {
      const c = COS[j * k], s = inv ? SIN[j * k] : -SIN[j * k];
      for (let i = j; i < N; i += h << 1) { const a = o + i * st, b = a + h * st, xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; }
    }
  };
  const fft2 = (z, inv) => { for (let y = 0; y < N; y++) fft1(z[0], z[1], y * N, 1, inv); for (let x = 0; x < N; x++) fft1(z[0], z[1], x, N, inv); };
  const cplx = () => [new Float32Array(N * N), new Float32Array(N * N)];
  const A = cplx(), B = cplx(), T = cplx(), X = cplx(), Y = cplx(), Z = cplx(), NEG = new Uint16Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) NEG[y * N + x] = ((N - y) % N) * N + (N - x) % N;
  let seen = 0;
  return {
    /** Load the image: probability that each cell is minimap floor (neutral grey, mid brightness). */
    load(img, s, st) {
      const { data, width, height, ch } = img, cell = REGION / S; seen = 0; for (const z of [A, B]) { z[0].fill(0); z[1].fill(0); }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const ux = (x + .5) * cell, uy = (y + .5) * cell; if ((ux - 225) ** 2 + (uy - 252) ** 2 > 212 ** 2) continue;
        let q = 0, n = 0; const ss = N === 32 ? 6 : 4;
        for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
          const px = Math.round((x + (i + .5) / ss) * cell * s * st), py = Math.round((y + (j + .5) / ss) * cell * s); if (px >= width || py >= height) continue;
          const o = (py * width + px) * ch, r = data[o], g = data[o + 1], b = data[o + 2], c = Math.max(r, g, b) - Math.min(r, g, b), l = (r + g + b) / 3; n++;
          if (c < 40 && l > 88 && l < 215) q += Math.exp(-c * c / 196) * Math.min(1, (l - 88) / 18) * Math.min(1, (215 - l) / 30);
        }
        if (n) { q /= n; A[0][y * N + x] = q; A[1][y * N + x] = 1; B[0][y * N + x] = q * q; seen += q; }
      }
      fft2(A); fft2(B); return seen / (S * S);
    },
    /** Best score of one silhouette at a given zoom and rotation over all offsets. */
    test(sh, sc, rot) {
      const size = 390 * sc / REGION * S, k = SRC / size, c = Math.cos(rot), q = Math.sin(rot), ss = Math.min(4, Math.max(1, Math.round(k))), R2 = size * size * .5;
      let sw = 0, sa = 0, saa = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // silhouette centred on (0,0), wrapped
        const dx0 = x < N / 2 ? x : x - N, dy0 = y < N / 2 ? y : y - N, i = y * N + x; let a = 0, w = 0;
        if (dx0 * dx0 + dy0 * dy0 < R2) for (let v = 0; v < ss; v++) for (let u = 0; u < ss; u++) {
          const dx = dx0 + (u + .5) / ss - .5, dy = dy0 + (v + .5) / ss - .5;
          const p = Math.floor((c * dx + q * dy) * k + SRC / 2), o = Math.floor((-q * dx + c * dy) * k + SRC / 2); if (p < 0 || o < 0 || p >= SRC || o >= SRC) continue;
          a += sh.a[o * SRC + p]; w += sh.w[o * SRC + p];
        }
        w = w > 0 ? 1 : 0; a = a / (ss * ss) * w; T[0][i] = a; T[1][i] = w; sw += w; sa += a; saa += a * a;
      }
      const best = { q: -1, sc, rot }; if (!sw || !sa) return best;
      fft2(T);
      for (let i = 0; i < N * N; i++) { // split packed spectra, correlate, repack two real results per inverse
        const j = NEG[i], tr = (T[0][i] + T[0][j]) / 2, ti = (T[1][i] - T[1][j]) / 2, wr = (T[1][i] + T[1][j]) / 2, wi = (T[0][j] - T[0][i]) / 2;
        const fr = (A[0][i] + A[0][j]) / 2, fi = (A[1][i] - A[1][j]) / 2, vr = (A[1][i] + A[1][j]) / 2, vi = (A[0][j] - A[0][i]) / 2, gr = B[0][i], gi = B[1][i];
        X[0][i] = fr * tr + fi * ti - (fi * wr - fr * wi); X[1][i] = fi * tr - fr * ti + (fr * wr + fi * wi);
        Y[0][i] = vr * tr + vi * ti - (vi * wr - vr * wi); Y[1][i] = vi * tr - vr * ti + (vr * wr + vi * wi);
        Z[0][i] = gr * wr + gi * wi; Z[1][i] = gi * wr - gr * wi;
      }
      fft2(X, 1); fft2(Y, 1); fft2(Z, 1);
      const z = 1 / (N * N), y0 = Math.floor(S * .22), y1 = Math.ceil(S * .9), x0 = Math.floor(S * .15), x1 = Math.ceil(S * .87);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * N + x, ft = X[0][i] * z, fw = X[1][i] * z, vt = Y[0][i] * z, vw = Y[1][i] * z, gw = Z[0][i] * z;
        if (vw < sw * .55) continue; // most of the map must fall inside the minimap circle
        const vf = gw - fw * fw / vw, va = saa * vt / sa - vt * vt / vw; if (vf < vw * .004 || va < vw * .004) continue;
        const s = (ft - fw * vt / vw) / Math.sqrt(vf * va); if (s > best.q) { best.q = s; best.x = x / S; best.y = y / S; }
      }
      return best;
    }
  };
}
let lo = null, hi = null;

/** img must contain the frame's top-left corner (450 x 465 units of 1080p). s = pixels per 1080p unit, st = horizontal
 *  stretch. Returns {map, score, margin, second, sure} or null when no minimap is visible. */
export function readMap(img, s, st = 1) {
  init(); lo = lo || correlator(32, 20); hi = hi || correlator(64, 40);
  if (hi.load(img, s, st) < .06) return null; lo.load(img, s, st);
  const res = [...shapes].map(([n, sh]) => { // coarse search over zoom and rotation
    const c = []; for (const sc of [.72, .84, .98, 1.14]) for (let a = 0; a < 24; a++) c.push(lo.test(sh, sc, a * Math.PI / 12));
    c.sort((a, b) => b.q - a.q); return { n, sh, c: c.slice(0, 3), q: c[0].q };
  }).sort((a, b) => b.q - a.q).slice(0, 6);
  for (const r of res) { // refine on the fine grid
    let b = r.c.map(h => hi.test(r.sh, h.sc, h.rot)).sort((a, b) => b.q - a.q)[0];
    for (const d of [7.5, 3.75]) { const p = b; for (const [f, a] of [[1, d], [1, -d], [.94, 0], [1.06, 0]]) { const t = hi.test(r.sh, p.sc * f, p.rot + a * Math.PI / 180); if (t.q > b.q) b = t; } }
    r.b = b; r.q = b.q;
  }
  res.sort((a, b) => b.q - a.q); const margin = res[0].q - res[1].q;
  return { map: res[0].n, score: res[0].q, margin, second: res[1].n, sure: res[0].q >= MAP_MIN && margin >= MAP_MARGIN, pose: res[0].b };
}
