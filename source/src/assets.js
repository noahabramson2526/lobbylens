// Agent and map reference data: built-in descriptors, refreshed from valorant-api.com so new agents and maps work
// without an app update. Runs on the main thread; plain arrays are handed to the workers.
import { ICONS } from './icondata.js';
import { MAP_SHAPES } from './mapdata.js';
const API = 'https://valorant-api.com/v1/';

export function builtinIcons() {
  return Object.entries(ICONS).map(([name, b64]) => {
    const s = atob(b64), n = 576, rgba = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const v = s.charCodeAt(i * 2) << 8 | s.charCodeAt(i * 2 + 1), a = s.charCodeAt(n * 2 + (i >> 1)); rgba[i * 4] = (v >> 11) * 8 + 4; rgba[i * 4 + 1] = (v >> 5 & 63) * 4 + 2; rgba[i * 4 + 2] = (v & 31) * 8 + 4; rgba[i * 4 + 3] = (i & 1 ? a & 15 : a >> 4) * 17; }
    return { name, rgba, w: 24, h: 24 };
  });
}
export const builtinMaps = () => Object.keys(MAP_SHAPES);

async function pixels(url, w, h) {
  const r = await fetch(url); if (!r.ok) throw new Error('image ' + r.status); const bmp = await createImageBitmap(await r.blob());
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close && bmp.close(); return g.getImageData(0, 0, w, h).data;
}
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/** Returns {icons, urls, maps, extra:{shapes, splashes}, fresh}. Never throws: falls back to the built-in set. */
export async function loadAssets() {
  const icons = builtinIcons(), known = new Set(icons.map(i => i.name)), out = { icons, urls: {}, maps: builtinMaps(), extra: { shapes: [], splashes: [] }, fresh: false };
  let list = load('ll.assets');
  if (!list || Date.now() - list.t > 864e5) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
      const [a, m] = await Promise.all(['agents?isPlayableCharacter=true', 'maps'].map(p => fetch(API + p, { signal: ctl.signal }).then(r => r.json()))); clearTimeout(tm);
      list = { t: Date.now(), a: a.data.map(x => [x.displayName, x.displayIcon]), m: m.data.filter(x => x.displayIcon && x.tacticalDescription).map(x => [x.displayName, x.displayIcon, x.splash]) }; save('ll.assets', list);
    } catch { /* offline or API down: built-in data still works */ }
  }
  if (!list) return out;
  out.fresh = true;
  for (const [n, u] of list.a) out.urls[n] = u;
  for (const [n, u] of list.a) if (!known.has(n)) try { out.icons.push({ name: n, rgba: await pixels(u, 128, 128), w: 128, h: 128 }); } catch {}
  for (const [n, icon, splash] of list.m) if (!out.maps.includes(n)) try {
    const d = await pixels(icon, 256, 256), a = new Float32Array(4096); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const o = (y * 256 + x) * 4, r = d[o], g = d[o + 1], b = d[o + 2]; if (d[o + 3] > 100 && Math.max(r, g, b) - Math.min(r, g, b) < 60) a[(y >> 2) * 64 + (x >> 2)] += 1 / 16; }
    const s = await pixels(splash, 64, 36), rgb = new Float32Array(64 * 36 * 3); for (let i = 0; i < 64 * 36; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = s[i * 4 + c];
    out.maps.push(n); out.extra.shapes.push([n, a]); out.extra.splashes.push([n, rgb]);
  } catch {}
  out.icons.sort((x, y) => x.name.localeCompare(y.name)); out.maps.sort();
  return out;
}
