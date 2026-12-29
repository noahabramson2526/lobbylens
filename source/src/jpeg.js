// Partial baseline-JPEG decoder.
// Twitch previews are baseline JPEGs, whose rows are stored top to bottom. The VALORANT HUD sits in the
// top ~8% of the frame, so decoding (and downloading) only the first few MCU rows is enough. This decoder
// stops at the requested row, tolerates truncated files and skips the IDCT outside the requested columns.
const ZZ = new Uint8Array([0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]);
const C = new Float32Array(64);
for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) C[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * x + 1) * u * Math.PI / 16);
const EOF = { eof: 1 };

function huff(lens, vals) {
  // 9-bit fast table + canonical slow path
  const fast = new Int16Array(512).fill(-1), max = new Int32Array(18).fill(-1), off = new Int32Array(17);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    off[l] = k - code;
    for (let i = 0; i < lens[l - 1]; i++, k++, code++) {
      if (l <= 9) { const s = code << (9 - l), n = 1 << (9 - l); for (let j = 0; j < n; j++) fast[s + j] = (l << 8) | vals[k]; }
    }
    max[l] = lens[l - 1] ? code - 1 : -1; code <<= 1;
  }
  return { fast, max, off, vals };
}

/** Parse headers. Returns null when the stream is not a baseline JPEG or the header is incomplete. */
export function parseHeader(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const qt = [], dc = [], ac = []; let f = null, ri = 0, p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) { p++; continue; }
    const m = b[p + 1]; if (m === 0xff) { p++; continue; }
    const len = (b[p + 2] << 8) | b[p + 3], s = p + 4, e = p + 2 + len;
    if (e > b.length) return null;
    if (m === 0xdb) for (let q = s; q < e;) { const h = b[q++], t = new Float32Array(64); for (let i = 0; i < 64; i++) { t[ZZ[i]] = h >> 4 ? (b[q] << 8) | b[q + 1] : b[q]; q += h >> 4 ? 2 : 1; } qt[h & 15] = t; }
    else if (m === 0xc4) for (let q = s; q < e;) { const h = b[q++], l = b.subarray(q, q + 16); let n = 0; for (let i = 0; i < 16; i++) n += l[i]; q += 16; (h >> 4 ? ac : dc)[h & 15] = huff(l, b.slice(q, q + n)); q += n; }
    else if (m === 0xdd) ri = (b[s] << 8) | b[s + 1];
    else if (m === 0xc0 || m === 0xc1) {
      f = { h: (b[s + 1] << 8) | b[s + 2], w: (b[s + 3] << 8) | b[s + 4], c: [] };
      for (let i = 0; i < b[s + 5]; i++) { const q = s + 6 + i * 3; f.c.push({ id: b[q], h: b[q + 1] >> 4, v: b[q + 1] & 15, q: b[q + 2] }); }
    } else if (m >= 0xc2 && m <= 0xcf && m !== 0xc8 && m !== 0xcc) return null;
    else if (m === 0xda) {
      if (!f || b[s] !== f.c.length) return null;
      for (let i = 0; i < b[s]; i++) { const c = f.c.find(c => c.id === b[s + 1 + i * 2]); if (!c) return null; c.dc = dc[b[s + 2 + i * 2] >> 4]; c.ac = ac[b[s + 2 + i * 2] & 15]; c.qt = qt[c.q]; if (!c.dc || !c.ac || !c.qt) return null; }
      f.hm = Math.max(...f.c.map(c => c.h)); f.vm = Math.max(...f.c.map(c => c.v)); f.ri = ri; f.data = e; return f;
    }
    p = e;
  }
  return null;
}

/** Decode pixel rows [0,y1) and columns [x0,x1). `rows` tells how many pixel rows are valid. */
export function decodeTop(b, y1 = Infinity, x0 = 0, x1 = Infinity) {
  const f = parseHeader(b); if (!f) return null;
  const mw = 8 * f.hm, mh = 8 * f.vm, mx = Math.ceil(f.w / mw), my = Math.ceil(f.h / mh);
  const m0 = Math.max(0, Math.floor(x0 / mw)), m1 = Math.min(mx, Math.ceil(Math.min(x1, f.w) / mw)), rowsM = Math.min(my, Math.ceil(Math.min(y1, f.h) / mh));
  const W = (m1 - m0) * mw, H = rowsM * mh;
  for (const c of f.c) { c.sw = (m1 - m0) * c.h * 8; c.buf = new Uint8Array(c.sw * rowsM * c.v * 8); c.pred = 0; }
  let p = f.data, acc = 0, n = 0, dead = false; const L = b.length, blk = new Float32Array(64), tmp = new Float32Array(64);
  const fill = () => {
    while (n <= 24) {
      if (p >= L) { if (n < 0 || dead) throw EOF; dead = true; }
      let v = p < L ? b[p] : 0;
      if (v === 0xff) { const w = p + 1 < L ? b[p + 1] : 0xd9; if (w === 0) p += 2; else { v = 0; pad += 8; if (pad > 64) throw EOF; } } else if (p < L) p++; else { pad += 8; if (pad > 64) throw EOF; }
      acc = (acc << 8) | v; n += 8;
    }
  };
  let pad = 0;
  const sym = h => {
    if (n < 16) fill();
    const q = h.fast[(acc >>> (n - 9)) & 511]; if (q >= 0) { n -= q >> 8; return q & 255; }
    const w = (acc >>> (n - 16)) & 0xffff;
    for (let l = 10; l <= 16; l++) { const c = w >> (16 - l); if (c <= h.max[l]) { n -= l; return h.vals[c + h.off[l]]; } }
    throw EOF;
  };
  const bits = s => { if (n < s) fill(); n -= s; const v = (acc >>> n) & ((1 << s) - 1); return v < 1 << (s - 1) ? v - (1 << s) + 1 : v; };
  const idct = (o, sw, dst) => {
    for (let y = 0; y < 8; y++) { // rows
      const i = y * 8; let any = 0; for (let u = 1; u < 8; u++) if (blk[i + u] !== 0) { any = 1; break; }
      if (!any) { const v = blk[i] * C[0]; for (let x = 0; x < 8; x++) tmp[i + x] = v; continue; }
      for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += blk[i + u] * C[u * 8 + x]; tmp[i + x] = s; }
    }
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      let s = 128.5; for (let v = 0; v < 8; v++) s += tmp[v * 8 + x] * C[v * 8 + y];
      dst[o + y * sw + x] = s < 0 ? 0 : s > 255 ? 255 : s;
    }
  };
  let done = 0, rst = f.ri;
  try {
    for (let r = 0; r < rowsM; r++) {
      for (let m = 0; m < mx; m++) {
        if (f.ri && rst-- === 0) { // restart marker
          acc = 0; n = 0; pad = 0; while (p + 1 < L && !(b[p] === 0xff && b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7)) p++;
          p += 2; rst = f.ri - 1; for (const c of f.c) c.pred = 0;
        }
        const inx = m >= m0 && m < m1;
        for (const c of f.c) for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++) {
          const s = sym(c.dc); if (s) c.pred += bits(s);
          if (inx) { blk.fill(0); blk[0] = c.pred * c.qt[0]; }
          let hi = 0;
          for (let k = 1; k < 64; k++) {
            const rs = sym(c.ac), sz = rs & 15; k += rs >> 4;
            if (!sz) { if (rs === 0xf0) continue; break; }
            const val = bits(sz); if (inx && k < 64) { const z = ZZ[k]; blk[z] = val * c.qt[z]; hi = 1; }
          }
          if (inx) {
            const o = (r * c.v + v) * 8 * c.sw + ((m - m0) * c.h + h) * 8;
            if (hi) idct(o, c.sw, c.buf);
            else { let d = blk[0] * .125 + 128.5; d = d < 0 ? 0 : d > 255 ? 255 : d; for (let y = 0; y < 8; y++) c.buf.fill(d, o + y * c.sw, o + y * c.sw + 8); }
          }
        }
      }
      done = r + 1;
    }
  } catch (e) { if (e !== EOF) throw e; }
  // colour conversion (centred bilinear chroma upsampling, like libjpeg/ImageIO)
  const out = new Uint8Array(W * done * mh * 3), Y = f.c[0], Cb = f.c[1], Cr = f.c[2], h1 = done * mh;
  for (let y = 0; y < h1; y++) {
    if (!Cb) { for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; out[o] = out[o + 1] = out[o + 2] = Y.buf[y * Y.sw + x]; } continue; }
    const cy = (y + .5) * Cb.v / f.vm - .5, chh = done * Cb.v * 8, y0 = Math.max(0, Math.floor(cy)), y2 = Math.min(chh - 1, y0 + 1), fy = Math.max(0, cy - y0);
    for (let x = 0; x < W; x++) {
      const cx = (x + .5) * Cb.h / f.hm - .5, xa = cx < 0 ? 0 : cx | 0, xb = xa + 1 < Cb.sw ? xa + 1 : xa, fx = cx < 0 ? 0 : cx - xa;
      const a = (1 - fx) * (1 - fy), bb = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy, i0 = y0 * Cb.sw, i1 = y2 * Cb.sw;
      const u = a * Cb.buf[i0 + xa] + bb * Cb.buf[i0 + xb] + c * Cb.buf[i1 + xa] + d * Cb.buf[i1 + xb] - 128;
      const v = a * Cr.buf[i0 + xa] + bb * Cr.buf[i0 + xb] + c * Cr.buf[i1 + xa] + d * Cr.buf[i1 + xb] - 128;
      const l = Y.buf[((y * Y.v / f.vm) | 0) * Y.sw + ((x * Y.h / f.hm) | 0)] + .5, o = (y * W + x) * 3;
      const R = l + 1.402 * v, G = l - .344136 * u - .714136 * v, B = l + 1.772 * u;
      out[o] = R < 0 ? 0 : R > 255 ? 255 : R; out[o + 1] = G < 0 ? 0 : G > 255 ? 255 : G; out[o + 2] = B < 0 ? 0 : B > 255 ? 255 : B;
    }
  }
  return { data: out, width: W, height: h1, ch: 3, x0: m0 * mw, fullW: f.w, fullH: f.h, complete: done === rowsM, bytes: p };
}
