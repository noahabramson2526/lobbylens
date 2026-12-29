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

/** Build one bank at resolution t. bank.sets[mirror][k] = {idx, w, f}: active samples, weights, filter. */
export function buildBank(icons, t = 24, rows = 1) { // rows < 1 keeps only the upper part of each portrait
  const bank = { t, K: icons.length, names: icons.map(i => i.name), sets: [[], []] };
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
      bank.sets[m].push({ idx: Uint16Array.from(idx), w: Float32Array.from(w), f: Float32Array.from(v) });
    }
  }
  return bank;
}

/** Sample a patch centred at (cx,cy), sw x sh source pixels, to t x t x 3. Coordinates are clamped. */
export function samplePatch(img, cx, cy, sw, sh, t, out) {
  const { data, width: W, height: H } = img, C = img.ch;
  const sx = sw / t, sy = sh / t, n = Math.max(1, Math.min(4, Math.round(Math.max(sx, sy)))), inv = 1 / (n * n), tn = t * n;
  const xs = new Int32Array(tn), xf = new Float32Array(tn);
  for (let i = 0; i < tn; i++) { let u = cx - sw / 2 + (i + .5) / n * sx - .5; u = u < 0 ? 0 : u > W - 1.001 ? W - 1.001 : u; xs[i] = u; xf[i] = u - xs[i]; }
  out.fill(0);
  for (let j = 0; j < tn; j++) {
    let v = cy - sh / 2 + (j + .5) / n * sy - .5; v = v < 0 ? 0 : v > H - 1.001 ? H - 1.001 : v;
    const vi = v | 0, fv = v - vi, r0 = vi * W * C, r1 = r0 + W * C, oy = ((j / n) | 0) * t;
    for (let i = 0; i < tn; i++) {
      const fu = xf[i], p = r0 + xs[i] * C, q = r1 + xs[i] * C, a = (1 - fu) * (1 - fv), b = fu * (1 - fv), c = (1 - fu) * fv, d = fu * fv, o = (oy + ((i / n) | 0)) * 3;
      out[o] += a * data[p] + b * data[p + C] + c * data[q] + d * data[q + C];
      out[o + 1] += a * data[p + 1] + b * data[p + C + 1] + c * data[q + 1] + d * data[q + C + 1];
      out[o + 2] += a * data[p + 2] + b * data[p + C + 2] + c * data[q + 2] + d * data[q + C + 2];
    }
  }
  if (n > 1) for (let i = 0; i < out.length; i++) out[i] *= inv;
}

/** Masked NCC of one patch against every agent (or just the indices in `only`); keeps the running maximum per agent in `best`. Returns the top score. */
export function correlate(bank, mirror, p, best, only) {
  const set = bank.sets[mirror], n = only ? only.length : set.length; let top = -1;
  for (let z = 0; z < n; z++) {
    const k = only ? only[z] : z;
    const { idx, w, f } = set[k]; let dot = 0, mu = 0, e = 0;
    for (let i = 0, q = 0; i < idx.length; i++, q += 3) {
      const j = idx[i], a = w[i], r = p[j], g = p[j + 1], b = p[j + 2];
      dot += r * f[q] + g * f[q + 1] + b * f[q + 2]; mu += a * (r + g + b); e += a * (r * r + g * g + b * b);
    }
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
