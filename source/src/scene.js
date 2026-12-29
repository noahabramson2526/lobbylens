// Recognises the map from the scenery (wall, floor and sky colours) when the minimap is hidden by a webcam.
// One frame is only a hint; log-probabilities are added up over several looks at the same match.
import { SCENE } from './scenedata.js';

export const W = 160, H = 90;
// Parts of the picture that show scenery: no HUD bar, minimap, kill feed, buy text, weapon or bottom HUD.
const mask = new Uint8Array(W * H);
for (let y = 9; y < 82; y++) for (let x = 0; x < W; x++) if (!(y < 43 && x < 56) && !(y < 52 && x >= 118) && !(y >= 58 && x >= 100) && !(y < 20 && x >= 60 && x < 100) && !(y >= 58 && x < 36)) mask[y * W + x] = 1;

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c > .04045 ? ((c + .055) / 1.055) ** 2.4 : c / 12.92; });
const CB = Float32Array.from({ length: 1101 }, (_, i) => { const t = i / 1000; return t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; });

/** Average an image ({data,width,height,ch}) down to 160 x 90 RGB. */
export function shrink(img) {
  const { data, width: w, height: h, ch } = img, out = new Uint8ClampedArray(W * H * 3);
  for (let y = 0; y < H; y++) { const y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
    for (let x = 0; x < W; x++) { const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)); let r = 0, g = 0, b = 0, n = 0;
      for (let v = y0; v < y1; v++) for (let u = x0, p = (v * w + x0) * ch; u < x1; u++, p += ch) { r += data[p]; g += data[p + 1]; b += data[p + 2]; n++; }
      const o = (y * W + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; } }
  return out;
}

/** Colour and edge statistics of a 160 x 90 RGB picture. Returns null for menus, black screens and flashes. */
export function features(px) {
  const n = W * H, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), G = new Float32Array(n); let sum = 0, sq = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const r = LIN[px[i * 3]], g = LIN[px[i * 3 + 1]], b = LIN[px[i * 3 + 2]];
    const x = CB[Math.round((.412453 * r + .35758 * g + .180423 * b) / .950456 * 1000)], y = CB[Math.round((.212671 * r + .71516 * g + .072169 * b) * 1000)], z = CB[Math.round((.019334 * r + .119193 * g + .950227 * b) / 1.088754 * 1000)];
    L[i] = (116 * y - 16) * 2.55; A[i] = 500 * (x - y); B[i] = 200 * (y - z); G[i] = .299 * px[i * 3] + .587 * px[i * 3 + 1] + .114 * px[i * 3 + 2];
    if (mask[i]) { sum += G[i]; sq += G[i] * G[i]; cnt++; }
  }
  const mean = sum / cnt, sd = Math.sqrt(Math.max(0, sq / cnt - mean * mean)); if (mean < 34 || mean > 225 || sd < 9) return null;
  const f = [], hist = (nh, ns, nv, y0, y1) => {
    const h = new Float32Array(nh * ns * nv); let c = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!mask[i]) continue; c++;
      const a = A[i], b = B[i]; let t = Math.atan2(b, a) / (2 * Math.PI); t -= Math.floor(t); const hh = Math.min(nh - 1, Math.floor(t * nh)), s = Math.min(ns - 1, Math.floor(Math.sqrt(Math.sqrt(a * a + b * b) / 60) * ns)), v = Math.min(nv - 1, Math.max(0, Math.floor(L[i] / 256 * nv))); h[(hh * ns + s) * nv + v]++; }
    for (const z of h) f.push(Math.sqrt(z / c));
  };
  hist(12, 4, 4, 0, H); hist(8, 3, 3, 0, 45); hist(8, 3, 3, 45, H); hist(24, 4, 1, 0, H);
  const o = new Float32Array(9); let m = 0, k = 0;
  for (let y = 10; y < 81; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!mask[i]) continue;
    const gx = G[i - W + 1] + 2 * G[i + 1] + G[i + W + 1] - G[i - W - 1] - 2 * G[i - 1] - G[i + W - 1], gy = G[i + W - 1] + 2 * G[i + W] + G[i + W + 1] - G[i - W - 1] - 2 * G[i - W] - G[i - W + 1], e = Math.hypot(gx, gy); let t = Math.atan2(gy, gx) / Math.PI; t -= Math.floor(t); o[Math.min(8, Math.floor(t * 9))] += e; m += e; k++; }
  for (const z of o) f.push(Math.sqrt(z / (m + 1e-6))); f.push(Math.log1p(m / k) / 4);
  return f;
}

/** Log-probability per known map for one frame, or null when the frame says nothing. */
export function classify(f) {
  if (!SCENE) return null; const { maps, mu, sd, w, b } = SCENE, K = maps.length, z = new Float64Array(K);
  for (let k = 0; k < K; k++) { let s = b[k]; const u = w[k]; for (let i = 0; i < f.length; i++) s += u[i] * (f[i] - mu[i]) * sd[i]; z[k] = s; }
  const top = Math.max(...z); let q = 0; for (let k = 0; k < K; k++) q += Math.exp(z[k] - top); return Array.from(z, v => v - top - Math.log(q));
}
export const readScene = img => { const f = features(shrink(img)); return f && classify(f); };

/** Add a look, unless it shows practically the same picture as the one before (a standing player proves nothing new). */
export function addLook(list, lp) { const p = list[list.length - 1]; if (p && lp.every((v, k) => Math.abs(Math.max(-6, v) - Math.max(-6, p[k])) <= .35)) return false; list.push(lp); return true; }

/**
 * Combine several looks at one match: {map, score, sure} or null. Only maps with plenty of training frames are ever
 * declared sure; the others are in the model so that they are not mistaken for a map of the current rotation.
 */
export function sceneVerdict(list) {
  if (!SCENE || !list.length) return null; const K = SCENE.maps.length, s = new Float64Array(K);
  for (const lp of list) for (let k = 0; k < K; k++) s[k] += Math.max(-SCENE.clip, lp[k]); // no single frame may decide alone
  let a = 0, b = -1; for (let k = 1; k < K; k++) if (s[k] > s[a]) { b = a; a = k; } else if (b < 0 || s[k] > s[b]) b = k;
  const lead = s[a] - s[b], map = SCENE.maps[a]; return { map, score: lead, sure: SCENE.solid.includes(map) && list.length >= SCENE.looks && lead >= SCENE.lead + SCENE.slope * list.length };
}
/** Maps the scenery check can be sure about. */
export const solidMaps = () => SCENE ? SCENE.solid : [];
export const sceneMaps = () => SCENE ? SCENE.maps : [];
