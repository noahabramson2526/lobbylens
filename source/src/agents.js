// Template bank for VALORANT agent portraits. The same square icon is used by the in-game HUD, the match
// loading screen and the scoreboard; the enemy side is mirrored. Matching is masked, zero-mean, normalised
// cross-correlation (NCC), so it needs no training and newly released agents work as soon as their icon exists.

/** Area-average an RGBA icon (straight alpha) down to t x t. */
function shrink(rgba, w, h, t) {
  const out = new Float32Array(t * t * 4);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
    const x0 = x * w / t, x1 = (x + 1) * w / t, y0 = y * h / t, y1 = (y + 1) * h / t;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let v = Math.floor(y0); v < y1; v++) for (let u = Math.floor(x0); u < x1; u++) {
      const c = (Math.min(u + 1, x1) - Math.max(u, x0)) * (Math.min(v + 1, y1) - Math.max(v, y0));
      const i = (v * w + u) * 4, al = rgba[i + 3] / 255 * c;
      r += rgba[i] * al; g += rgba[i + 1] * al; b += rgba[i + 2] * al; a += al; n += c;
    }
    const o = (y * t + x) * 4;
    if (a > 1e-6) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
    out[o + 3] = a / n;
  }
  return out;
}

/** Weights, filters and active samples of every icon at resolution t. sets[mirror][k] = {idx, w, f}. */
function sets(icons, t, rows) {
  const out = [[], []];
  for (const ic of icons) {
    const s = shrink(ic.rgba, ic.w, ic.h, t);
    for (let m = 0; m < 2; m++) {
      const idx = [], w = [], v = []; let sw = 0;
      for (let y = 0; y < t * rows; y++) for (let x = 0; x < t; x++) {
        const src = (y * t + (m ? t - 1 - x : x)) * 4, a = s[src + 3]; if (a <= 0.5) continue;
        idx.push((y * t + x) * 3); w.push(a * a); sw += a * a; v.push(s[src], s[src + 1], s[src + 2]);
      }
      let mu = 0, e = 0; const n = idx.length;
      for (let i = 0; i < n; i++) { w[i] /= sw * 3; mu += w[i] * (v[i * 3] + v[i * 3 + 1] + v[i * 3 + 2]); }
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { v[i * 3 + c] -= mu; e += w[i] * v[i * 3 + c] ** 2; }
      e = 1 / Math.sqrt(e);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) v[i * 3 + c] *= e * w[i];
      out[m].push({ idx: Uint16Array.from(idx), w: Float32Array.from(w), f: Float32Array.from(v) });
    }
  }
  return out;
}

// Pre-check: every patch is first compared at a few pixels, and only agents that can still win are compared in full.
// On 229,000 patches of real and HUD-less pictures no agent scoring .5 or more in full stayed below this mark.
const COARSE = .4;

/** Build one bank at resolution t. rows < 1 keeps only the upper part of each portrait. */
export function buildBank(icons, t = 24, rows = 1) {
  const bank = { t, K: icons.length, names: icons.map(i => i.name), sets: sets(icons, t, rows), pre: null };
  const by = t >= 24 && rows === 1 ? 4 : t >= 12 ? 2 : 0; if (!by) return bank;
  // dense small version: [w, f0, f1, f2] per cell, masked cells are zero
  const u = t / by, h = Math.round(u * rows), c = sets(icons, u, rows), pack = m => { const a = new Float32Array(icons.length * u * h * 4); c[m].forEach((z, k) => z.idx.forEach((q, i) => { const o = (k * u * h + q / 3) * 4; a[o] = z.w[i]; a[o + 1] = z.f[i * 3]; a[o + 2] = z.f[i * 3 + 1]; a[o + 3] = z.f[i * 3 + 2]; })); return a; };
  bank.pre = { by, u, h, n: u * h, d: [pack(0), pack(1)] }; return bank;
}

/* ---------- sampling ---------- */
// A patch is a t x t grid of cells, each the mean of n x n bilinear samples. Both axes are independent, so the picture
// is first averaged along x for the rows needed and then along y; shifted copies of a patch share most of that work.
const axes = () => ({ lo: new Int32Array(24), w: new Float64Array(24 * 16), taps: 0 }), AX = axes(), AY = axes();
function axis(c, size, t, n, lim, A) {
  const s = size / t, taps = A.taps = Math.min(lim, 16, Math.ceil((n - 1) * s / n) + 2), q = 1 / n; A.w.fill(0, 0, t * taps);
  for (let k = 0, i = 0; k < t; k++) { let lo = 0;
    for (let j = 0; j < n; j++, i++) { let u = c - size / 2 + (i + .5) / n * s - .5; u = u < 0 ? 0 : u > lim - 1.001 ? lim - 1.001 : u; const v = u | 0, f = u - v; if (!j) A.lo[k] = lo = Math.min(v, lim - taps); A.w[k * taps + v - lo] += (1 - f) * q; A.w[k * taps + v - lo + 1] += f * q; } }
}
const grain = (sw, sh, t) => Math.max(1, Math.min(4, Math.round(Math.max(sw, sh) / t)));
let HB = new Float64Array(64 * 72);
/** Rows r0..r1 averaged along x. */
function across(img, t, r0, r1) {
  const { data, width: W, ch: C } = img, { lo, w, taps } = AX, need = (r1 - r0 + 1) * t * 3; if (HB.length < need) HB = new Float64Array(need * 2); const H = HB;
  for (let r = r0, o = 0; r <= r1; r++) { const row = r * W * C;
    for (let k = 0, z = 0; k < t; k++, o += 3) { let p = row + lo[k] * C, a = 0, b = 0, c = 0; for (let j = 0; j < taps; j++, z++, p += C) { const v = w[z]; a += v * data[p]; b += v * data[p + 1]; c += v * data[p + 2]; } H[o] = a; H[o + 1] = b; H[o + 2] = c; } }
}
/** The averaged rows combined along y. */
function down(t, r0, out) {
  const { lo, w, taps } = AY, H = HB, n = t * 3;
  for (let k = 0, z = 0, o = 0; k < t; k++, o += n) { let q = (lo[k] - r0) * n;
    for (let i = 0, v = w[z]; i < n; i++) out[o + i] = v * H[q + i]; z++;
    for (let j = 1; j < taps; j++, z++) { q += n; const v = w[z]; if (v !== 0) for (let i = 0; i < n; i++) out[o + i] += v * H[q + i]; } }
}
/** Sample a patch centred at (cx,cy), sw x sh source pixels, to t x t x 3. Coordinates are clamped. */
export function samplePatch(img, cx, cy, sw, sh, t, out) {
  const n = grain(sw, sh, t); axis(cx, sw, t, n, img.width, AX); axis(cy, sh, t, n, img.height, AY); const r0 = AY.lo[0]; across(img, t, r0, AY.lo[t - 1] + AY.taps - 1); down(t, r0, out);
}
/** Patches at every offset (dx of jx) x (dy of jy); visit(patch, dx, dy) may return true to stop. */
export function samplePatches(img, cx, cy, sw, sh, t, jx, jy, out, visit) {
  const n = grain(sw, sh, t); let y0 = jy[0], y1 = jy[0]; for (const d of jy) { if (d < y0) y0 = d; if (d > y1) y1 = d; }
  axis(cy + y0, sh, t, n, img.height, AY); const r0 = AY.lo[0]; axis(cy + y1, sh, t, n, img.height, AY); const r1 = AY.lo[t - 1] + AY.taps - 1;
  for (const dx of jx) { axis(cx + dx, sw, t, n, img.width, AX); across(img, t, r0, r1); for (const dy of jy) { axis(cy + dy, sh, t, n, img.height, AY); down(t, r0, out); if (visit(out, dx, dy)) return; } }
}

/* ---------- comparison ---------- */
const S = new Float64Array(576), Q = new Float64Array(576), small = new Float32Array(144 * 3), can = new Uint8Array(256);
/** Which agents may still win? Fills `list` and returns how many. small patch = p averaged by `by`. */
function shortlist(pre, t, mirror, p, K, list) {
  const { by, u, h, n } = pre, inv = 1 / (by * by), sm = small; sm.fill(0, 0, n * 3);
  for (let y = 0, i = 0; y < h * by; y++) { const o = ((y / by) | 0) * u * 3; for (let x = 0; x < t; x++, i += 3) { const q = o + ((x / by) | 0) * 3; sm[q] += p[i]; sm[q + 1] += p[i + 1]; sm[q + 2] += p[i + 2]; } }
  for (let i = 0, q = 0; i < n; i++, q += 3) { const r = sm[q] *= inv, g = sm[q + 1] *= inv, b = sm[q + 2] *= inv; S[i] = r + g + b; Q[i] = r * r + g * g + b * b; }
  return coarse(pre, mirror, sm, K, list);
}
/** Compare a small patch (S and Q filled in) with every agent. */
function coarse(pre, mirror, sm, K, list) {
  const d = pre.d[mirror], n = pre.n; let c = 0; top6 = lead6 = -1; let next = -1;
  for (let k = 0, o = 0; k < K; k++) {
    let dot = 0, mu = 0, e = 0; for (let i = 0, q = 0; i < n; i++, q += 3, o += 4) { const a = d[o]; dot += sm[q] * d[o + 1] + sm[q + 1] * d[o + 2] + sm[q + 2] * d[o + 3]; mu += a * S[i]; e += a * Q[i]; }
    const v = e - mu * mu, s = v > 6 ? dot / Math.sqrt(v) : 0; if (s > top6) { next = top6; top6 = s; } else if (s > next) next = s; if (s >= COARSE) list[c++] = k;
  }
  lead6 = top6 - next; return c;
}
let top6 = -1, lead6 = 0; // best small-scale score of the patch compared last, and its lead over the second best

/** Slide along a row of the picture at the small scale only. Returns [{x, q}], the peaks of the best agent score (plus
 *  half its lead, which ranks true portraits higher).
 *  cy, sw, sh: centre row and portrait size in pixels; step and gap: distance between positions and between peaks. */
export function scout(img, bank, mirror, cy, sw, sh, from, to, step, gap, min, most) {
  const { pre, K } = bank, { u, h, n } = pre, W = img.width, out = [], sums = scoutRows(img, cy, sh, u, h), cell = sw / u, inv = 1 / cell, sm = small;
  for (let x = from; x < to; x += step) {
    for (let j = 0, prev = 0; j <= u; j++) { // cell borders; beyond the picture its edge column is repeated
      const b = x - sw / 2 + j * cell, i = b <= 0 ? 0 : b >= W ? W - 1 : b | 0, f = b - i;
      for (let r = 0, o = i * 3, q = (j - 1) * 3; r < h; r++, o += (W + 1) * 3, q += u * 3) for (let c = 0; c < 3; c++) { const a = sums[o + c], v = a + (sums[o + c + 3] - a) * f, z = r * 3 + c; if (j) sm[q + c] = (v - edge[z]) * inv; edge[z] = v; }
    }
    for (let i = 0, q = 0; i < n; i++, q += 3) { const r = sm[q], g = sm[q + 1], b = sm[q + 2]; S[i] = r + g + b; Q[i] = r * r + g * g + b * b; }
    coarse(pre, mirror, sm, K, can); if (top6 > min) out.push({ x, q: top6 + lead6 / 2 });
  }
  out.sort((a, b) => b.q - a.q); const keep = []; for (const p of out) { if (keep.every(z => Math.abs(z.x - p.x) > gap)) keep.push(p); if (keep.length >= most) break; } return keep;
}
const edge = new Float64Array(72); let sumBuf = new Float64Array(0), sumKey = null;
/** Running sums along x of the bar averaged into h rows of cells; kept for the next call on the same rows. */
function scoutRows(img, cy, sh, u, h) {
  const W = img.width, key = [cy, sh, u, h].join(); if (sumKey && sumKey.img === img.data && sumKey.key === key) return sumBuf;
  const { data, ch: C } = img, need = h * (W + 1) * 3; if (sumBuf.length < need) sumBuf = new Float64Array(need); axis(cy, sh, u, grain(sh, sh, u), img.height, AY); const { lo, w, taps } = AY;
  for (let r = 0; r < h; r++) { let a = 0, b = 0, c = 0, o = r * (W + 1) * 3; sumBuf[o] = sumBuf[o + 1] = sumBuf[o + 2] = 0;
    for (let x = 0; x < W; x++) { for (let j = 0; j < taps; j++) { const v = w[r * taps + j], p = ((lo[r] + j) * W + x) * C; a += v * data[p]; b += v * data[p + 1]; c += v * data[p + 2]; } o += 3; sumBuf[o] = a; sumBuf[o + 1] = b; sumBuf[o + 2] = c; } }
  sumKey = { img: img.data, key }; return sumBuf;
}

/** Masked NCC of one patch against every agent (or just the indices in `only`); keeps the running maximum per agent in `best`. Returns the top score. */
export function correlate(bank, mirror, p, best, only) {
  const set = bank.sets[mirror], t = bank.t; let list = only, n = only ? only.length : bank.K, top = -1; top6 = -1;
  if (!only && bank.pre) { list = can; n = shortlist(bank.pre, t, mirror, p, bank.K, can); if (!n) return top; }
  for (let i = 0, q = 0; i < t * t; i++, q += 3) { const r = p[q], g = p[q + 1], b = p[q + 2]; S[i] = r + g + b; Q[i] = r * r + g * g + b * b; }
  for (let z = 0; z < n; z++) {
    const k = list ? list[z] : z, { idx, w, f } = set[k], c = idx.length; let dot = 0, mu = 0, e = 0;
    for (let i = 0, q = 0; i < c; i++, q += 3) { const j = idx[i], a = w[i], h = j / 3 | 0; dot += p[j] * f[q] + p[j + 1] * f[q + 1] + p[j + 2] * f[q + 2]; mu += a * S[h]; e += a * Q[h]; }
    const v = e - mu * mu, s = v > 30 ? dot / Math.sqrt(v) : 0;
    if (s > best[k]) best[k] = s; if (s > top) top = s;
  }
  return top;
}

/** Top-2 of a score vector. */
export function top2(s) {
  let a = 0, b = -1; for (let i = 1; i < s.length; i++) if (s[i] > s[a]) { b = a; a = i; } else if (b < 0 || s[i] > s[b]) b = i;
  return { k: a, score: s[a], margin: s[a] - s[b], second: b };
}
