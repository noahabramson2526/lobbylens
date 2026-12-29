// Reads a loading-screen photo or a mid-game screenshot from the command line, with the app's own worker code:
// node tests/photo.mjs picture.png
import fs from 'fs'; import { PNG } from 'pngjs'; import jpeg from 'jpeg-js';
import { resize, grade, readPhoto } from '../src/photo.js'; import { builtinIcons } from '../src/assets.js';
let reply; globalThis.self = { postMessage: m => reply = m }; await import('../src/worker.js');
const run = async (job, arg) => { await self.onmessage({ data: { id: 1, job, arg } }); if (reply.err !== undefined) throw new Error(reply.err); return reply.ok; };
const ic = builtinIcons(), name = a => ic[a].name; await run('init', { icons: ic, extra: { shapes: [], splashes: [] } });
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f), p = b[0] === 0xff ? jpeg.decode(b, { useTArray: true }) : PNG.sync.read(b); let im = { data: p.data, width: p.width, height: p.height, ch: 4 };
  const k = Math.min(1, 1600 / Math.max(im.width, im.height * .75)); if (k < 1) im = resize(im, Math.round(im.width * k), Math.round(im.height * k));
  const t = performance.now(); await run('photo', im); const s = await run('strip', {});
  const show = (teams, map) => console.log(f, Math.round(performance.now() - t) + ' ms', teams.map(g => g.join(', ')).join('  VS  ') + '  MAP ' + (map ? map.map + (map.sure ? '' : ' (check)') : '?'));
  if (s && s.left.length + s.right.length >= 4) { show([s.left, s.right].map(g => g.map(a => name(a.agent) + (a.sure ? '' : ' (check)'))), s.map); continue; }
  const r = await readPhoto((job, arg) => run(job, arg), 3); if (!r) { console.log(f, 'nothing found'); continue; }
  show(r.teams.map(g => g.map(s => { const q = grade(s); return q === 'none' ? '?' : name(s.agent) + (q === 'sure' ? '' : ' (check)'); })), r.map);
}
