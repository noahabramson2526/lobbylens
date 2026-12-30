// Checks against the real image server, run in a browser page: loadCheck(N, say, base, what).
// N: names of channels that may be live, say: prints a line, base: address of source/src, what: 'pace' or 'read'.
const pv = (n, w) => `https://static-cdn.jtvnw.net/previews-ttv/live_user_${n}-${w}x${Math.round(w * 9 / 16)}.jpg`;
const get = (n, w, bytes = 12288) => fetch(pv(n, w), { headers: { Range: `bytes=0-${bytes - 1}` }, cache: 'no-store' });
const dyn = new Function('u', 'return import(u)');
/** Import source files straight from the repository. */
async function modules(base, files) {
  const u = {}; for (const f of files) { let s = await (await fetch(base + f + '.js')).text(); s = s.replace(/from '\.\/(\w+)\.js'/g, (m, n) => `from '${u[n]}'`); u[f] = URL.createObjectURL(new Blob([s], { type: 'text/javascript' })); }
  const out = {}; for (const f of files) out[f] = await dyn(u[f]); return out;
}
async function alive(N) { const A = []; let i = 0; await Promise.all(Array.from({ length: 40 }, async () => { while (i < N.length) { const n = N[i++]; try { const r = await get(n, 640); if (r.ok && !/404_/.test(r.url)) A.push(n); } catch {} } })); return A; }
/** The app's own flow control for a whole scan's worth of fresh pictures: speed, errors, waiting times. */
async function pace(N, say, base, total) {
  const { scan } = await modules(base, ['scenedata', 'scene', 'match', 'fit', 'scan']), A = await alive(N); say(A.length + ' live: ' + A.join(' '));
  const f = new scan.Flow(), E = {}, S = [], Q = [], t0 = performance.now(), v0 = Math.floor(Math.random() * 90); let i = 0, a = 0, d = 0, bytes = 0;
  await new Promise(end => {
    const one = async k => {
      const w = 960 + (v0 + k % A.length + Math.floor(k / A.length) * 7) % 180, t = performance.now();
      try { const r = await get(A[k % A.length], w); bytes += (await r.arrayBuffer()).byteLength; const ms = performance.now() - t; E[r.status] = (E[r.status] || 0) + 1; if (Date.now() - Date.parse(r.headers.get('expires')) + 3e5 < 5000) { f.note(ms); Q.push(ms); } else E.old = (E.old || 0) + 1; } catch (e) { E[e] = (E[e] || 0) + 1; f.note(null); }
      a--; d++; const s = Math.floor((performance.now() - t0) / 1000); S[s] = (S[s] || 0) + 1; d >= total ? end() : pump();
    }, pump = () => { while (a < f.limit && i < total) { a++; one(i++); } }; pump();
  });
  Q.sort((x, y) => x - y); const q = p => Math.round(Q[Math.floor(Q.length * p)]);
  say(`${total} pictures in ${((performance.now() - t0) / 1000).toFixed(1)} s, ${(bytes / 1e6).toFixed(1)} MB | answers ${JSON.stringify(E)} | wait 10/50/90/99%: ${[.1, .5, .9, .99].map(q).join(' / ')} ms | asked at once at the end: ${f.limit}`); say('per second: ' + Array.from(S, x => x || 0).join(' '));
}
/** Two versions of the reader on the same live pictures. */
async function read(N, say, base, other) {
  const F = ['icondata', 'mapdata', 'agents', 'digits', 'jpeg', 'assets', 'hud'], load = async b => { const m = await modules(b, F), ic = m.assets.builtinIcons(), B = m.agents.buildBank; return { ...m, ic, banks: { lo: B(ic, 12), hi: B(ic, 24), top: B(ic, 24, .5) } }; };
  const O = await load(other), W = await load(base), A = await alive(N), key = r => r ? r.states.join('|') + ' ' + [r.left, r.right].map(s => s.map(a => a.agent + (a.sure ? '!' : '')).join()).join('|') + ' ' + r.score : 'none'; let same = 0, hud = 0, n = 0, i = 0, to = 0, tw = 0; const D = [], P = []; say(A.length + ' live');
  const v = Math.floor(Math.random() * 60); await Promise.all(Array.from({ length: 40 }, async () => { while (i < A.length * 3) { const c = A[i % A.length], w = 960 + v + 11 * Math.floor(i / A.length); i++; try { const r = await get(c, w, 24576); if (r.ok) P.push([c, w, new Uint8Array(await r.arrayBuffer())]); } catch {} } }));
  for (const [c, w, b] of P) { const go = E => { const t = performance.now(), im = E.jpeg.decodeTop(b, Math.ceil(w * 9 / 16 * .078), w * .11, w * .89), r = im && im.height > 31 ? E.hud.readHud(im, E.banks) : null; return [key(r), performance.now() - t, r]; }; const x = go(O), y = go(W); n++; to += x[1]; tw += y[1]; if (x[2] || y[2]) hud++; if (x[0] === y[0]) same++; else D.push(`${c} ${w}: OLD ${x[0]} NEW ${y[0]}`); if (n % 20 === 0) await new Promise(r => setTimeout(r)); }
  say(`${n} live pictures, ${hud} with a HUD, read the same ${same} | ms per picture ${(to / n).toFixed(1)} -> ${(tw / n).toFixed(1)}`); D.forEach(say);
}
return what === 'pace' ? pace(N, say, base, +arg || 1200) : read(N, say, base, arg);
