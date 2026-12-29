// Reads the map from a loading-screen photo by matching the artwork behind the text, so it works in every
// language. The game slowly zooms that artwork, hence the search over zoom and offset.
import { SPLASH } from './splashdata.js';
const TW = 64, TH = 36, GW = 44, GH = 40;
// analysed window in 1080p units: the area between the two player columns
const X0 = 590, Y0 = 40, X1 = 1330, Y1 = 1010;
let bank = null;
function init() { if (bank) return; bank = Object.entries(SPLASH).map(([n, b]) => { const s = atob(b), a = new Float32Array(TW * TH * 3); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a[i * 2] = (c >> 4) * 17; a[i * 2 + 1] = (c & 15) * 17; } return { n, a }; }); }
/** Register the artwork of a map released after this build. rgb: 64x36x3. */
export function addSplash(n, rgb) { init(); if (!bank.some(b => b.n === n)) bank.push({ n, a: Float32Array.from(rgb) }); }

/** Least-squares plane mapping (homography, or affine when `aff`) from [x,y,u,v] pairs. */
export function fitPlane(P, aff) {
  const n = aff ? 6 : 8, M = Array.from({ length: n }, () => new Float64Array(n + 1)), add = (r, b) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += r[i] * r[j]; M[i][n] += r[i] * b; } };
  for (const [x, y, u, v] of P) { add([x, y, 1, 0, 0, 0, -u * x, -u * y], u); add([0, 0, 0, x, y, 1, -v * x, -v * y], v); }
  for (let i = 0; i < n; i++) M[i][i] += 1e-9;
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-14) return null; for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; } }
  const h = M.map((r, i) => r[n] / r[i]); return aff ? [...h, 0, 0] : h;
}

/** teams: slots with pixel positions, as returned by interpret(). */
export function readSplash(img, teams) {
  init(); const NX = x => (x - 960) / 960, NY = y => (y - 540) / 960, W = img.width, P = [];
  teams.forEach((t, k) => t.forEach((s, r) => { if (s && s.x != null && s.score > .6) P.push([NX(k ? 1810 : 110), NY(234 + 166.8 * r), s.x / W, s.y / W]); })); if (P.length < 4) return null;
  const h = fitPlane(P, P.length < 8); if (!h) return null;
  const G = new Float32Array(GW * GH * 3), V = new Uint8Array(GW * GH), { data, height: H, ch: C } = img; let nv = 0;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const lx = X0 + (x + .5) * (X1 - X0) / GW, ly = Y0 + (y + .5) * (Y1 - Y0) / GH;
    if (ly > 130 && ly < 370 && lx > 780 && lx < 1140) continue; // map name and mode
    if (Math.abs(lx - 960) + Math.abs(ly - 552) < 165) continue;  // VS diamond
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const u0 = NX(lx + (i - 1.5) * 4), v0 = NY(ly + (j - 1.5) * 6), w = h[6] * u0 + h[7] * v0 + 1, u = Math.round((h[0] * u0 + h[1] * v0 + h[2]) / w * W), v = Math.round((h[3] * u0 + h[4] * v0 + h[5]) / w * W);
      if (u < 0 || v < 0 || u >= W || v >= H) continue; const o = (v * W + u) * C; r += data[o]; g += data[o + 1]; b += data[o + 2]; n++;
    }
    if (n < 8) continue; const o = (y * GW + x) * 3; G[o] = r / n; G[o + 1] = g / n; G[o + 2] = b / n; V[y * GW + x] = 1; nv++;
  }
  if (nv < GW * GH * .4) return null;
  // the overlay darkens the artwork unevenly: flatten slow gradients on both sides before comparing
  const flat = (S, w, hh, mask) => { const out = new Float32Array(w * hh * 3), R = 9; for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { if (mask && !mask[y * w + x]) continue; for (let c = 0; c < 3; c++) { let s = 0, n = 0, e = 0; for (let v = Math.max(0, y - R); v <= Math.min(hh - 1, y + R); v += 2) for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u += 2) { if (mask && !mask[v * w + u]) continue; const z = S[(v * w + u) * 3 + c]; s += z; e += z * z; n++; } s /= n; out[(y * w + x) * 3 + c] = (S[(y * w + x) * 3 + c] - s) / (Math.sqrt(Math.max(0, e / n - s * s)) + 6); } } return out; };
  const g = flat(G, GW, GH, V), res = [];
  for (const b of bank) {
    let best = -1, at = null; const T = new Float32Array(GW * GH * 3);
    for (let z = 1; z <= 1.4; z += .08) for (const oy of [-.05, 0, .05]) for (const ox of [-.04, 0, .04]) {
      const k = 1 / z; let bad = 0;
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
        const lx = (X0 + (x + .5) * (X1 - X0) / GW) / 1920, ly = (Y0 + (y + .5) * (Y1 - Y0) / GH) / 1080, u = ((lx - .5) * k + .5 + ox) * TW - .5, v = ((ly - .5) * k + .5 + oy) * TH - .5;
        const ui = Math.max(0, Math.min(TW - 2, Math.floor(u))), vi = Math.max(0, Math.min(TH - 2, Math.floor(v))), fu = Math.max(0, Math.min(1, u - ui)), fv = Math.max(0, Math.min(1, v - vi)); if (u < -1 || v < -1 || u > TW || v > TH) bad++;
        for (let c = 0; c < 3; c++) { const o = (vi * TW + ui) * 3 + c; T[(y * GW + x) * 3 + c] = (1 - fv) * ((1 - fu) * b.a[o] + fu * b.a[o + 3]) + fv * ((1 - fu) * b.a[o + TW * 3] + fu * b.a[o + TW * 3 + 3]); }
      }
      if (bad > GW * GH * .12) continue;
      const t = quick(T, V); let s = 0, a = 0, d = 0; for (let i = 0; i < GW * GH; i++) if (V[i]) for (let c = 0; c < 3; c++) { const p = g[i * 3 + c], q = t[i * 3 + c]; s += p * q; a += p * p; d += q * q; }
      s /= Math.sqrt(a * d) + 1e-9; if (s > best) { best = s; at = { z, ox, oy }; }
    }
    res.push({ map: b.n, score: best, at });
  }
  res.sort((a, b) => b.score - a.score); const m = res[0].score - res[1].score;
  return { map: res[0].map, score: res[0].score, margin: m, second: res[1].map, sure: res[0].score > .5 && m > .12, at: res[0].at };
}
// box-filter version of `flat` with running sums (called thousands of times)
const I = new Float64Array((GW + 1) * (GH + 1)), J = new Float64Array((GW + 1) * (GH + 1)), O = new Float32Array(GW * GH * 3);
function quick(S) {
  const R = 9, w1 = GW + 1;
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < GH; y++) { let a = 0, b = 0; for (let x = 0; x < GW; x++) { const z = S[(y * GW + x) * 3 + c]; a += z; b += z * z; const i = (y + 1) * w1 + x + 1; I[i] = I[i - w1] + a; J[i] = J[i - w1] + b; } }
    for (let y = 0; y < GH; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(GH, y + R + 1); for (let x = 0; x < GW; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(GW, x + R + 1), n = (x1 - x0) * (y1 - y0), s = (I[y1 * w1 + x1] - I[y0 * w1 + x1] - I[y1 * w1 + x0] + I[y0 * w1 + x0]) / n, e = (J[y1 * w1 + x1] - J[y0 * w1 + x1] - J[y1 * w1 + x0] + J[y0 * w1 + x0]) / n; O[(y * GW + x) * 3 + c] = (S[(y * GW + x) * 3 + c] - s) / (Math.sqrt(Math.max(0, e - s * s)) + 6); } }
  }
  return O;
}
