// Capture time of a photo: EXIF DateTimeOriginal from a JPEG (camera) or a PNG (iPhone screenshot), null when there is none.
const text = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
export function exifTime(b) {
  if (b[0] === 0x89 && text(b, 1, 3) === 'PNG') { // chunks: length, name, data, checksum; the time comes before the picture data
    const d = new DataView(b.buffer, b.byteOffset, b.length); for (let p = 8; p + 8 < b.length;) { const len = d.getUint32(p), kind = text(b, p + 4, 4); if (kind === 'eXIf') return tiff(b.subarray(p + 8, p + 8 + len)); if (kind === 'IDAT') return null; p += 12 + len; }
    return null;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return null; let p = 2;
  while (p + 4 < b.length && b[p] === 0xff) {
    const m = b[p + 1], len = (b[p + 2] << 8) | b[p + 3];
    if (m === 0xe1 && text(b, p + 4, 4) === 'Exif') return tiff(b.subarray(p + 10, p + 2 + len));
    if (m === 0xda) return null; p += 2 + len;
  }
  return null;
}
function tiff(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.length); try {
    const le = d.getUint16(0) === 0x4949, u16 = o => d.getUint16(o, le), u32 = o => d.getUint32(o, le), str = (o, n) => String.fromCharCode(...b.subarray(o, o + n)).replace(/\0.*$/, '');
    const find = (ifd, tag) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
    const ex = find(u32(4), 0x8769); if (!ex) return null; const ifd = u32(ex + 8), t = find(ifd, 0x9003) || find(ifd, 0x9004); if (!t) return null;
    const s = str(u32(t + 8), 19).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/); if (!s) return null;
    const z = find(ifd, 0x9011) || find(ifd, 0x9010), off = z ? str(u32(z + 8), 6) : '', iso = `${s[1]}-${s[2]}-${s[3]}T${s[4]}:${s[5]}:${s[6]}` + (/^[+-]\d\d:\d\d$/.test(off) ? off : '');
    const v = new Date(iso).getTime(); return Number.isFinite(v) ? v : null;
  } catch { return null; }
}
