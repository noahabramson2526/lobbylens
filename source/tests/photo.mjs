// Reads a loading-screen or mid-game picture from the command line with the app's own code: node tests/photo.mjs picture.png
import fs from 'fs'; import { PNG } from 'pngjs'; import jpeg from 'jpeg-js';
import { buildBank } from '../src/agents.js'; import { interpret, proposeAt, resize, grade, readPhoto } from '../src/photo.js'; import { readSplash } from '../src/mapphoto.js'; import { builtinIcons } from '../src/assets.js';
const ic = builtinIcons(), banks = { tiny: buildBank(ic, 8), lo: buildBank(ic, 12), hi: buildBank(ic, 24) };
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f), p = b[0] === 0xff ? jpeg.decode(b, { useTArray: true }) : PNG.sync.read(b); let im = { data: p.data, width: p.width, height: p.height, ch: 4 };
  const k = Math.min(1, 1600 / Math.max(im.width, im.height * .75)); if (k < 1) im = resize(im, Math.round(im.width * k), Math.round(im.height * k));
  let ph = im; const J = { propose: a => proposeAt(ph, banks.tiny, a.scale, a.mirrors), interpret: a => interpret(ph, banks, a.dets, a.kind), squeeze: a => { ph = a.k === 1 ? im : resize(im, Math.round(im.width * a.k), im.height); }, splash: a => readSplash(ph, a.teams) };
  const t = performance.now(), r = await readPhoto(async (j, a) => J[j](a), 3);
  console.log(f, Math.round(performance.now() - t) + ' ms', r ? r.teams.map(g => g.map(s => { const q = grade(s); return q === 'none' ? '?' : ic[s.agent].name + (q === 'sure' ? '' : ' (check)'); }).join(', ')).join('  VS  ') + '  MAP ' + (r.map ? r.map.map + (r.map.sure ? '' : ' (check)') : '?') : 'nothing found');
}
