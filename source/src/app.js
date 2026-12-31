import { Pool } from './pool.js';
import { loadAssets } from './assets.js';
import { twitch, AuthError } from './twitch.js';
import { Scanner, RATES } from './scan.js';
import { readPhoto, grade } from './photo.js';
import { label, missing, teamOnly } from './match.js';
import { exifTime } from './exif.js';
import { book } from './book.js';
import { REGIONS, RANKS, spoken, upgrade } from './fit.js';
import WORKER from 'worker-source';

const $ = s => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); e.append(...kids.flat().filter(x => x != null && x !== false)); return e; };
const ls = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

const S = { assets: null, pool: null, board: blank(), scan: null, ctl: null, busy: '', note: '', view: 'edit', photoUrl: null };
function blank() { return { teams: [Array(5).fill(null), Array(5).fill(null)], map: null, mapSure: false, t0: null, t0Sure: false, score: null, from: 'hand', id: Date.now().toString(36) }; } // id: tells one match from the next in your answers // slot: {agent, state:'sure'|'check'}
const name = i => S.assets.icons[i].name, known = () => S.board.teams.flat().filter(Boolean).length;

/* ---------- portraits ---------- */
const drawn = new Map();
function fallback(i) { if (!drawn.has(i)) { const ic = S.assets.icons[i], c = h('canvas', { width: ic.w, height: ic.h }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(ic.rgba), ic.w, ic.h), 0, 0); drawn.set(i, c.toDataURL()); } return drawn.get(i); }
function portrait(i, flip, cls = '') { const n = name(i), img = h('img', { alt: n, class: 'por ' + cls + (flip ? ' flip' : ''), src: S.assets.urls[n] || fallback(i), loading: 'eager', decoding: 'async' }); img.onerror = () => { img.onerror = null; img.src = fallback(i); }; return img; }

/* ---------- board ---------- */
function board() {
  const b = S.board, tile = (t, r) => { const s = b.teams[t][r]; return h('button', { class: 'tile' + (s ? ' ' + s.state : ' empty'), type: 'button', onclick: () => pickAgent(t, r), 'aria-label': `${t ? 'Enemy' : 'Your'} team, player ${r + 1}: ${s ? name(s.agent) + (s.state === 'check' ? ', please check' : '') : 'not set'}` }, h('span', { class: 'pic' }, s ? portrait(s.agent, t === 1) : '+'), h('span', { class: 'nm' }, s ? name(s.agent) : 'Add', s && s.state === 'check' ? h('small', {}, 'Check') : null)); };
  return h('div', { class: 'board' },
    h('div', { class: 'team own' }, h('h2', {}, 'Your team'), [0, 1, 2, 3, 4].map(r => tile(0, r))),
    h('div', { class: 'mid' }, h('button', { type: 'button', class: 'map' + (b.map ? b.mapSure ? '' : ' check' : ' empty'), onclick: pickMap }, h('small', {}, 'Map'), h('strong', {}, b.map || 'Choose')), h('button', { type: 'button', class: 'swap', onclick: () => { b.teams.reverse(); if (b.score) b.score.reverse(); changed(); }, 'aria-label': 'Swap the two teams' }, '⇄'), b.score ? h('p', { class: 'sc' }, b.score.join('–')) : null),
    h('div', { class: 'team foe' }, h('h2', {}, 'Enemy team'), [0, 1, 2, 3, 4].map(r => tile(1, r))));
}
function changed() { S.board.touched = true; stop(); keep(); render(); } // other agents: the old results no longer count
const target = () => ({ teams: S.board.teams.map(t => t.map(s => s ? s.agent : null)), sure: S.board.teams.map(t => t.map(s => !!s && s.state === 'sure')), map: S.board.map, mapSure: S.board.mapSure, t0: S.board.t0, t0Sure: S.board.t0Sure, score: S.board.score, mid: S.board.kind === 'hud' });
function keep() { ls.set('ll.last', { t: Date.now(), names: S.board.teams.map(t => t.map(s => s && [name(s.agent), s.state])), map: S.board.map, mapSure: S.board.mapSure, t0: S.board.t0, t0Sure: S.board.t0Sure, score: S.board.score, kind: S.board.kind, id: S.board.id }); }
function restore() { const l = ls.get('ll.last'); if (!l || Date.now() - l.t > 36e5) return; const ix = Object.fromEntries(S.assets.icons.map((x, i) => [x.name, i])); S.board = { ...blank(), teams: l.names.map(t => t.map(s => s && ix[s[0]] !== undefined ? { agent: ix[s[0]], state: s[1] } : null)), map: l.map, mapSure: l.mapSure, t0: l.t0, t0Sure: l.t0Sure, score: l.score, kind: l.kind, ...(l.id ? { id: l.id } : {}) }; }

/** Empty the board: agents, map, score and time all belong to one match. `S.old` lets a wrong tap be undone until the board changes again. */
function reset() { stop(); const was = S.board, note = S.note; S.board = blank(); S.old = { was, note, on: S.board }; S.note = ''; keep(); render(); }
const resettable = () => S.old && S.old.on === S.board && !S.board.touched;
function resetRow() {
  if (S.busy) return null; const plain = (text, onclick) => h('button', { type: 'button', class: 'plain', onclick }, text);
  if (resettable()) return h('p', { class: 'gone' }, h('span', {}, 'Agents removed'), plain('Undo', () => { S.board = S.old.was; S.note = S.old.note; S.old = null; keep(); render(); }));
  return known() || S.board.map ? h('p', { class: 'gone' }, h('span', {}, ''), plain('Reset', reset)) : null;
}

/* ---------- sheets ---------- */
function sheet(title, body, onclose) { const d = h('dialog', { class: 'sheet', 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => d.close() }, 'Close')), h('div', { class: 'body' }, body)); d.addEventListener('close', () => { d.remove(); onclose && onclose(); }); d.addEventListener('click', e => { if (e.target === d) d.close(); }); document.body.append(d); d.showModal(); return d; }
function pickAgent(t, r) {
  const cur = S.board.teams[t][r], used = new Set(S.board.teams[t].filter((s, i) => s && i !== r).map(s => s.agent));
  const set = v => { S.board.teams[t][r] = v; d.close(); changed(); };
  const d = sheet(`${t ? 'Enemy' : 'Your'} team, player ${r + 1}`, [h('div', { class: 'grid' }, S.assets.icons.map((_, i) => h('button', { type: 'button', disabled: used.has(i), class: cur && cur.agent === i ? 'on' : '', onclick: () => set({ agent: i, state: 'sure' }) }, portrait(i), h('span', {}, name(i))))), cur ? h('button', { type: 'button', class: 'plain', onclick: () => set(null) }, 'Clear this player') : null]);
}
function pickMap() { const d = sheet('Map', h('div', { class: 'list' }, [...S.assets.maps, null].map(m => h('button', { type: 'button', class: S.board.map === m ? 'on' : '', onclick: () => { S.board.map = m; S.board.mapSure = true; d.close(); changed(); } }, m || 'I don’t know')))); }

/* ---------- photo ---------- */
async function onPhoto(file) {
  if (!file || S.busy) return; stop(); S.view = 'edit'; S.note = ''; S.busy = 'Reading your photo…'; S.board = blank(); render();
  try {
    const buf = new Uint8Array(await file.slice(0, 262144).arrayBuffer()), now = Date.now(), exact = exifTime(buf), shot = exact || file.lastModified || now, age = now - shot, fresh = age > -6e4 && age < 54e5;
    if (S.photoUrl) URL.revokeObjectURL(S.photoUrl); S.photoUrl = URL.createObjectURL(file);
    const img = new Image(); img.src = S.photoUrl; await img.decode(); const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight * .75)), W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
    const c = h('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data; c.width = c.height = 0;
    await S.pool.all('photo', { data: px, width: W, height: H });
    const b = blank(); b.from = 'photo'; if (fresh) { b.t0 = Math.min(now, shot); b.t0Sure = !!exact; }
    const strip = await S.pool.run('strip', {});
    if (strip && strip.left.length + strip.right.length >= 4) { // a mid-game screenshot
      b.teams = [strip.left, strip.right].map(s => [0, 1, 2, 3, 4].map(i => s[i] ? { agent: s[i].agent, state: s[i].sure ? 'sure' : 'check' } : null)); b.score = strip.score; b.kind = 'hud'; if (strip.map) { b.map = strip.map.map; b.mapSure = strip.map.sure; } b.gaps = strip.hidden[0] + strip.hidden[1] ? strip.clean ? ' (the others are covered in the picture)' : ' (the others are dead or covered)' : ' (dead players are not shown)';
    } else {
      const r = await readPhoto((job, arg, j) => job === 'squeeze' ? S.pool.all(job, arg) : S.pool.run(job, arg, j || 0), S.pool.w.length);
      if (r) { b.kind = r.kind; b.teams = r.teams.map(t => t.map(s => { const q = grade(s); return q === 'none' ? null : { agent: s.agent, state: q === 'sure' && (r.locked || r.kind === 'hud' || s.score > .86) ? 'sure' : 'check' }; })); dedupe(b); { const m = r.map; if (m && m.score > .3) { b.map = m.map; b.mapSure = m.sure; } } }
    }
    S.pool.all('drop', {}); const got = b.teams.flat().filter(Boolean).length; S.board = b;
    S.note = !got ? 'I couldn’t find any agent portraits. Retake the photo straight on, with the whole screen in frame, or add the agents by hand.' : got < 10 ? `Found ${got} of 10 agents${b.gaps || (b.kind === 'hud' ? ' (dead players are not shown)' : '')}. Add any you know.` : '';
    if (got && !fresh && b.kind !== 'hud') S.note += ' This photo looks old, so match time is ignored. Set it below if you know it.';
  } catch (e) { console.error(e); S.note = 'That image could not be opened. Try a JPEG, PNG or HEIC photo.'; }
  S.busy = ''; keep(); render();
  if (known() === 10 && S.board.mapSure && S.board.teams.flat().every(s => s.state === 'sure') && twitch.connected) go(); // nothing to review
}
function dedupe(b) { for (const t of b.teams) { const seen = new Map(); t.forEach((s, i) => { if (!s) return; const o = seen.get(s.agent); if (o !== undefined) { t[i].state = 'check'; t[o].state = 'check'; } else seen.set(s.agent, i); }); } }

/* ---------- scanning ---------- */
let lock = null;
async function awake(on) { try { if (on && !lock && 'wakeLock' in navigator) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { await lock.release(); lock = null; } } catch {} }
function begin(t) { stop(); S.weak = false; for (const c of cards.values()) if (c.url) URL.revokeObjectURL(c.url); cards.clear(); S.ctl = new AbortController(); S.scan = new Scanner({ pool: S.pool, twitch, K: S.assets.icons.length, rates: S.assets.icons.map(i => RATES[i.name]), small: ls.get('ll.small', false), known: Object.keys(book.known), wrong: id => book.mark(S.board.id, id) === false, me: me(), onUpdate: soon }); S.scan.onMatch = () => { if (navigator.vibrate) navigator.vibrate(60); }; if (t) S.scan.setTarget(t); S.scan.start(S.ctl.signal); }
function stop() { if (S.ctl) S.ctl.abort(); S.ctl = null; S.scan = null; awake(false); }
/** loose: search although only one whole team is known */
function go(loose) {
  if (!twitch.connected) return connect(() => go(loose)); const t = target(); if (missing(t.teams) && !(loose === true && teamOnly(t.teams))) return; S.view = 'scan'; S.note = '';
  begin(t); awake(true); // always from zero: a stream seen earlier may have been in another match then
  keep(); render(); scrollTo(0, 0);
}
let queued = false; function soon() { if (queued) return; queued = true; setTimeout(() => { queued = false; if (S.view === 'scan') live(); }, 180); }

/* ---------- results ---------- */
const LANG = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })(), lang = c => { try { return c === 'other' ? 'Other language' : LANG ? LANG.of(c) : c; } catch { return c; } };
const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`; };
const cards = new Map();
/** Show the very picture that was read, never another one. It is decoded first, so that a fresh one replaces the last without a flash. */
function picture(c, pic) {
  const old = c.url, url = pic ? URL.createObjectURL(new Blob([pic.data], { type: 'image/jpeg' })) : ''; c.pic = pic; c.url = url;
  const swap = () => { if (c.url === url) { if (url) c.img.src = url; else c.img.removeAttribute('src'); } if (old) URL.revokeObjectURL(old); };
  if (!url || !old) return swap(); const im = new Image(); im.src = url; im.decode().then(swap, swap);
}
function card(x) {
  let c = cards.get(x.id); if (!c) { const img = h('img', { alt: '', width: 640, height: 360, decoding: 'async' }); c = { pic: null, url: '', img, age: h('span', { class: 'age' }), root: h('article', { class: 'card' }) }; cards.set(x.id, c); }
  const e = x.ev, T = S.scan.target, url = 'https://www.twitch.tv/' + encodeURIComponent(x.login); if (c.pic !== x.pic) picture(c, x.pic);
  const lit = [new Set(e.swapped ? e.hits[1] : e.hits[0]), new Set(e.swapped ? e.hits[0] : e.hits[1])], row = k => h('div', { class: 'ev ' + (k ? 'foe' : 'own') }, T.teams[k].map(a => a == null ? h('span', { class: 'q' }, '?') : portrait(a, k === 1, lit[k].has(a) ? '' : 'dim')));
  const open = e.status === 'open' && !e.last, pct = Math.min(99, Math.round(e.p * 100)), f = e.full, v = e.view, cov = f ? 10 - f.n : 0, dead = v ? v.dead[0] + v.dead[1] : 0, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // one whole team, the other hidden: say what is missing and that the app keeps looking
  const far = e.one == null ? 0 : e.swapped ? e.one : 1 - e.one, off = v ? [v.hidden[far] && `${v.hidden[far]} covered`, v.dead[far] && `${v.dead[far]} dead`].filter(Boolean).join(', ') : '';
  const yellow = [0, 1].flatMap(k => T.teams[k].filter((a, i) => a != null && !T.sure[k][i] && !lit[k].has(a)));
  const facts = [
    e.one != null ? `All 5 of ${e.one ? 'the enemy team' : 'your team'} match${e.matched > 5 ? `, plus ${e.matched - 5} of ${e.one ? 'your team' : 'the enemy team'}` : ''}` : open ? f ? `${plural(e.matched, 'agent')} seen so far, none conflict` : `${plural(e.matched, 'agent')} seen so far, none conflict. Somebody was dead at every look` : !f || e.all && f.n < 10 ? 'All 10 agents match, seen over several looks' : `${e.fullHit} of ${f.n} visible agents match${cov ? `, ${plural(cov, 'player')} covered on stream` : ', nobody dead'}${e.soft.length > e.odd.length ? ` (${e.soft.length - e.odd.length} unclear)` : ''}`,
    e.odd.length ? `The stream shows ${e.odd.map(name).join(' and ')}, which is not on your board. Check ${yellow.length === 1 ? `${name(yellow[0])}, marked` : 'the players marked'} in yellow` : null,
    e.one != null ? `${e.matched > 5 ? 'The rest of' : 'Nobody on'} ${e.one ? 'your team' : 'the enemy team'} could${e.matched > 5 ? ' not' : ''} be seen${off ? ` (${off})` : ''}. Weak evidence: popular teams repeat` : open && dead ? `Last look: ${plural(dead, 'player')} dead` : null,
    e.map ? `${e.mapFit === false ? 'Map does not fit: ' : e.mapFit ? 'Map matches: ' : 'Map on stream: '}${e.map.name}${e.map.by === 'scene' ? ' (from the scenery)' : ''}` : 'Map not recognised yet',
    x.miss > 1 ? `No game on screen at the last ${x.miss} looks` : null,
    ...x.fit.why.map(([, t]) => t),
    e.score ? `Stream score ${(e.swapped ? [e.score[1], e.score[0]] : e.score).join('–')}${e.scoreFit === true ? ', fits the match time' : e.scoreFit === false ? ', does not fit the match time' : ''}` : null];
  const my = book.mark(S.board.id, x.id), kept = book.has(x.id), was = book.before(x.id, S.board.id);
  if (was.n) facts.unshift(`In your match ${was.n === 1 ? 'once' : `${was.n} times`} before, last on ${new Date(was.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`);
  c.age.textContent = x.pic ? 'Checked ' + ago(x.pic.at) : 'Loading the picture…'; const sig = JSON.stringify([facts, my, kept, open, pct, e.swapped, e.matched, lit.map(s => [...s]), T.teams, x.name]); if (c.sig === sig) return c.root; c.sig = sig; // only rebuild when something changed, so a tap is never lost
  const ans = (ok, t) => h('button', { type: 'button', class: my === ok ? 'on' : '', 'aria-pressed': String(my === ok), onclick: () => answer(x, my === ok ? null : ok) }, t);
  c.root.className = 'card ' + (my ? 'very-likely' : open ? 'open' : label(e.p).toLowerCase().replace(' ', '-')); c.root.replaceChildren(
    h('a', { class: 'shot', href: url, target: '_blank', rel: 'noopener', 'aria-label': `Watch ${x.name} on Twitch` }, c.img, c.age),
    h('div', { class: 'top' }, h('div', {}, h('h3', {}, x.name), h('p', {}, `${e.swapped ? 'Enemy team' : 'Your team'} · ${lang(x.lang)} · ${x.viewers.toLocaleString()} watching`)), h('div', { class: 'conf' }, my ? [h('strong', {}, 'Confirmed'), h('span', {}, 'by you')] : [h('strong', {}, open ? 'Checking' : label(e.p)), h('span', {}, open ? `${e.matched} fit so far` : pct < 1 ? '<1%' : `about ${pct}%`)])),
    h('div', { class: 'evs' }, row(0), row(1)), h('ul', {}, facts.filter(Boolean).map(f => h('li', {}, f))), h('a', { class: 'btn watch', href: url, target: '_blank', rel: 'noopener' }, 'Watch on Twitch'),
    h('div', { class: 'ans', role: 'group', 'aria-label': `Was ${x.name} in your match?` }, ans(true, 'Right'), ans(false, 'Wrong'), h('button', { type: 'button', class: kept ? 'on' : '', 'aria-pressed': String(kept), onclick: () => { book.remember(x, !kept); live(); } }, kept ? 'Remembered' : 'Remember')));
  return c.root;
}
/** Right or wrong: noted on this phone. Wrong hides the streamer for this match; right also remembers them. */
function answer(x, ok) { book.set(S.board.id, x, ok); if (S.scan) S.scan.dismiss(x.id, ok === false); live(); }
function live() {
  const s = S.scan, box = $('#live'); if (!s || !box) return; const c = s.counts, m = s.matches(), pc = c.total ? Math.round(c.done / c.total * 100) : 0;
  $('#bar').style.width = (c.listed ? pc : Math.min(pc, 95)) + '%'; $('#bar').parentElement.setAttribute('aria-valuenow', pc); $('#count').textContent = `Scanned ${c.done.toLocaleString()} / ${c.total.toLocaleString()} streamers`;
  $('#sub').textContent = !s.running ? 'Stopped.' : !c.total ? (s.error ? '' : 'Getting the list of live streams from Twitch…') : !c.listed ? 'Still loading the list…' : c.done < c.total ? '' : c.watch ? `Everyone checked. Re-checking ${c.watch.toLocaleString()} that could still match.` : 'Everyone checked.';
  const err = $('#err'); err.hidden = !s.error; if (s.error) err.replaceChildren(h('p', {}, s.error.message || 'Something went wrong.'), h('button', { type: 'button', class: 'btn', onclick: () => s.error instanceof AuthError ? connect(go) : go() }, s.error instanceof AuthError ? 'Connect Twitch' : 'Try again'));
  const yes = x => book.mark(S.board.id, x.id) === true, others = s.rest(), low = s.maybe(), mine = [...s.open(), ...low, ...others].filter(x => yes(x) && !m.includes(x)), rest = l => l.filter(x => !yes(x)), good = [...m.filter(x => x.ev.p >= .6 || yes(x)), ...mine], maybe = m.filter(x => !(x.ev.p >= .6 || yes(x))), wait = rest(s.open()).filter(x => !m.includes(x)).slice(0, 6), unlikely = rest(low), weak = rest(others), sec = (t, l, note) => l.length ? [h('h2', {}, t), note ? h('p', { class: 'hint' }, note) : null, ...l.map(card)] : [];
  const n = known(), tips = [n < 8 && 'more agents', !S.board.t0 && 'the match time'].filter(Boolean), more = tips.length ? ` To narrow it down, tap Edit and add ${tips.join(' and ')}.` : '';
  const no = [...s.s.values()].filter(x => x.no && x.n), all = [...sec(good.length === 1 ? 'Likely in your match' : `Likely in your match (${good.length})`, good), ...sec('Possible', maybe, 'Every visible agent matches, but these are popular picks, so another match could look the same. The map, the score or a newly visible player settles it.'), ...sec('Still checking', wait, 'Nothing conflicts so far, but not everyone was alive when we looked. The next round start decides.'),
    ...sec('Unlikely, but not ruled out', unlikely, 'Nobody better was found. No agent rules them out, but most of these turn out to be other matches.' + more),
    !good.length && !maybe.length && !wait.length && !unlikely.length && c.total && c.done >= c.total && c.listed ? h('p', { class: 'none' }, 'Nobody streaming your match so far. Most matches have no streamer in them. Keep this open and it will keep checking.') : null,
    weak.length ? h('p', { class: 'gone' }, h('span', {}, `${weak.length} weaker ${weak.length === 1 ? 'candidate' : 'candidates'}, most likely other matches`), h('button', { type: 'button', class: 'plain', 'aria-expanded': String(!!S.weak), onclick: () => { S.weak = !S.weak; live(); } }, S.weak ? 'Hide' : 'Show')) : null, ...(S.weak ? weak.slice(0, 20).map(card) : []),
    ...no.map(x => h('p', { class: 'gone', 'data-id': x.id }, h('span', {}, `${x.name}: marked wrong`), h('button', { type: 'button', class: 'plain', onclick: () => answer(x, null) }, 'Undo')))].filter(Boolean);
  s.widen([...(S.weak ? weak.slice(0, 20) : []), ...mine]);
  if (all.length !== box.children.length || all.some((e, i) => { const o = box.children[i]; return e !== o && (e.tagName === 'ARTICLE' || o.tagName === 'ARTICLE' || e.textContent !== o.textContent || e.dataset.id !== o.dataset.id); })) box.replaceChildren(...all); // leave the page alone when nothing moved
}
function scanView() {
  const b = S.board; return [h('section', { class: 'mini' }, h('div', { class: 'ev own' }, b.teams[0].map(s => s ? portrait(s.agent) : h('span', { class: 'q' }, '?'))), h('div', { class: 'm' }, b.map || 'Map ?'), h('div', { class: 'ev foe' }, b.teams[1].map(s => s ? portrait(s.agent, true) : h('span', { class: 'q' }, '?'))), h('button', { type: 'button', class: 'plain', onclick: () => { S.view = 'edit'; render(); } }, 'Edit')),
    h('section', { class: 'prog', 'aria-live': 'off' }, h('p', { id: 'count' }, 'Scanned 0 / 0 streamers'), h('div', { class: 'track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Scan progress' }, h('i', { id: 'bar' })), h('p', { id: 'sub', class: 'hint' }), h('div', { id: 'err', class: 'err', hidden: true })),
    h('section', { id: 'live', class: 'live' }), h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn quiet', onclick: () => { if (S.scan && S.scan.running) { S.ctl.abort(); awake(false); render(); } else { begin(target()); awake(true); render(); } } }, S.scan && S.scan.running ? 'Stop scanning' : 'Scan again'), h('button', { type: 'button', class: 'btn quiet', onclick: () => { stop(); S.board = blank(); S.view = 'edit'; S.note = ''; keep(); render(); } }, 'New match'))];
}

/* ---------- time ---------- */
function timeRow() {
  const b = S.board, now = () => b.t0 ? Math.max(0, Math.round((Date.now() - b.t0) / 6e4)) : null;
  const set = v => { b.t0 = v == null ? null : Date.now() - v * 6e4; b.t0Sure = v != null && 'typed'; b.touched = true; ign.checked = v == null; keep(); }; // changed in place: redrawing the page here would swallow the next tap
  const num = h('input', { id: 'mins', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 3, autocomplete: 'off', placeholder: '–', value: now() ?? '', onfocus: () => num.select(), onkeydown: e => { if (e.key === 'Enter') num.blur(); },
    oninput: () => { const v = num.value.replace(/\D/g, ''); if (v !== num.value) num.value = v; set(v === '' ? null : Math.min(120, +v)); }, onblur: () => { num.value = now() ?? ''; } });
  const ign = h('input', { type: 'checkbox', id: 'ign', checked: b.t0 == null, onchange: () => { set(ign.checked ? null : 0); num.value = now() ?? ''; } });
  return h('div', { class: 'time' }, h('label', { for: 'mins' }, h('strong', {}, b.kind === 'hud' ? 'Photo taken' : 'Match loaded'), h('span', {}, 'Minutes ago')), h('div', { class: 'step' }, num, h('label', { class: 'ign' }, ign, 'Ignore')));
}
/** What would make the result clearer right now. */
function tip(n) {
  if (S.board.teams.flat().some(s => s && s.state === 'check')) return 'Check the players marked in yellow: tap one to confirm or change it. While one is wrong, the right streamer ranks lower.';
  return n >= 6 && n < 8 ? 'Six agents are enough to search, but many matches share them. Eight or more give a clear answer.' : '';
}
function editView() {
  const n = known(), need = missing(target().teams), input = h('input', { type: 'file', accept: 'image/*', id: 'file', onchange: e => { onPhoto(e.target.files[0]); e.target.value = ''; } });
  return [h('section', { class: 'shoot' }, h('label', { class: 'btn main' + (S.busy ? ' off' : ''), for: 'file' }, S.busy || (n ? 'Use another photo' : 'Photograph loading screen')), input, S.busy ? h('div', { class: 'track' }, h('i', { class: 'run' })) : null, h('p', { class: 'hint' }, [S.note, n ? !S.busy && tip(n) : S.note ? '' : 'Take a photo or pick a screenshot of the screen that shows both teams. Or tap the players below to add them by hand.'].filter(Boolean).join(' '))),
    board(), resetRow(), n ? timeRow() : null, h('div', { class: 'time' }, h('div', {}, h('strong', {}, 'About you'), h('span', {}, mine() || 'Not set. Add it to find people faster')), h('div', { class: 'step' }, h('button', { type: 'button', onclick: about }, mine() ? 'Change' : 'Set'))), h('div', { class: 'foot stick' }, h('button', { type: 'button', class: 'btn main', disabled: need > 0 || !!S.busy, onclick: go }, need ? `Add ${need} more agent${need > 1 ? 's' : ''}` : 'Find streamers'), teamOnly(target().teams) && !S.busy ? h('button', { type: 'button', class: 'plain', onclick: () => go(true) }, 'Search with this team only (less certain)') : null, S.scan && !S.busy ? h('button', { type: 'button', class: 'plain', onclick: () => { S.view = 'scan'; S.scan.setTarget(target()); render(); live(); scrollTo(0, 0); } }, 'Back to results') : null), twitch.connected ? null : h('button', { type: 'button', class: 'plain', onclick: () => connect() }, 'Connect Twitch (one time)')];
}
function render() { const y = scrollY; $('#app').replaceChildren(...(S.view === 'scan' ? scanView() : editView()).filter(Boolean)); if (S.view === 'scan') live(); scrollTo(0, y); }

/* ---------- Twitch connection ---------- */
const copy = (t, b) => navigator.clipboard.writeText(t).then(() => { const o = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = o; }, 1200); }).catch(() => {});
function connect(then) {
  const ctl = new AbortController(), box = h('div'), nm = 'LobbyLens ' + Math.random().toString(36).slice(2, 7), field = (l, v) => h('div', { class: 'cp' }, h('div', {}, h('small', {}, l), h('code', {}, v)), h('button', { type: 'button', onclick: e => copy(v, e.currentTarget) }, 'Copy'));
  const err = h('p', { class: 'err', hidden: true }), fail = m => { err.textContent = m; err.hidden = false; };
  const step1 = () => { const inp = h('input', { id: 'cid', value: twitch.clientId, placeholder: '30 letters and numbers', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    box.replaceChildren(h('p', {}, 'Twitch only shares its stream list with registered apps, so you register your own copy once. It is free and takes about two minutes.'),
      h('ol', {}, h('li', {}, 'Open the ', h('a', { href: 'https://dev.twitch.tv/console/apps/create', target: '_blank', rel: 'noopener' }, 'Twitch developer console'), ' and log in. Twitch requires two-factor authentication to be on.'), h('li', {}, 'Fill in the form:', field('Name', nm), field('OAuth Redirect URL', 'https://localhost'), h('p', {}, 'Category: ', h('b', {}, 'Other'), '. Client Type: ', h('b', {}, 'Public'), '.')), h('li', {}, 'Tap Create, then Manage, and copy the ', h('b', {}, 'Client ID'), '.')),
      h('label', { for: 'cid' }, 'Client ID'), inp, err, h('button', { type: 'button', class: 'btn main', onclick: () => { const v = inp.value.trim(); if (!/^[a-z0-9]{25,40}$/i.test(v)) return fail('That does not look like a Client ID. It is about 30 letters and numbers.'); twitch.clientId = v; step2(); } }, 'Continue')); };
  const step2 = async () => { err.hidden = true; box.replaceChildren(h('p', {}, 'Asking Twitch for a code…')); try { const b = await twitch.begin(); box.replaceChildren(h('p', {}, 'Approve this code on Twitch. LobbyLens asks for no permissions; it can only read public stream lists.'), h('p', { class: 'code' }, b.code), h('a', { class: 'btn main', href: b.url, target: '_blank', rel: 'noopener' }, 'Open Twitch'), h('p', { class: 'hint' }, 'Come back here afterwards; this page notices by itself. If the Twitch app opens instead of a web page, go to twitch.tv/activate in Safari and type the code.')); if (await b.wait(ctl.signal)) { d.close(); render(); then && then(); } } catch (e) { step1(); fail(e instanceof AuthError ? e.message : 'Could not reach Twitch. Check your connection.'); } };
  const d = sheet('Connect Twitch', box, () => ctl.abort()); twitch.clientId ? step2() : step1();
}
const VERSION = '1.12';
const me = () => upgrade(ls.get('ll.me', null)) || {}, mine = () => { const m = me(); return [m.region && REGIONS[m.region], m.rank].filter(Boolean).join(' · '); };
/** Your region and rank. Both optional; clearing them brings back the plain order. */
function about() {
  const m = me(), said = h('p', { class: 'hint' }), say = () => { said.textContent = m.region ? `Order: ${spoken(m.region)}. Other languages go last.` : 'Pick a region and the likely languages are checked first.'; };
  const pick = (k, title, opts) => h('div', { class: 'row' }, h('label', { for: 'me-' + k }, h('strong', {}, title)), h('select', { id: 'me-' + k, onchange: e => { m[k] = e.target.value || null; ls.set('ll.me', m); say(); if (S.scan) S.scan.setMe({ ...m }); } }, h('option', { value: '' }, 'Not set'), opts.map(([v, t]) => h('option', { value: v, selected: m[k] === v }, t)))); say();
  sheet('About you', [pick('region', 'Region', Object.entries(REGIONS)), said, pick('rank', 'Rank', RANKS.map(r => [r, r])),
    h('p', { class: 'hint' }, 'Rank counts least, because many titles state a goal or an old rank. Choose Not set to switch it off.'), h('p', { class: 'hint' }, 'Nobody is skipped. This sets the order and shifts the percentage a little.')], () => { if (S.view === 'edit') render(); });
}
function people() {
  const box = h('div'), draw = () => { const l = Object.entries(book.known).sort((a, b) => b[1].t - a[1].t); box.replaceChildren(l.length ? h('p', { class: 'hint' }, 'When they are live, they are checked first.') : h('p', { class: 'hint' }, 'Nobody yet. Tap Remember on a result, or mark it right.'),
    ...l.map(([id, k]) => { const n = book.before(id).n; return h('div', { class: 'row' }, h('div', {}, h('strong', {}, k.name), h('span', {}, n ? `In your match ${n === 1 ? 'once' : n + ' times'}` : 'Remembered')), h('button', { type: 'button', class: 'btn quiet', onclick: () => { book.remember({ id }, false); draw(); if (S.view === 'scan') live(); } }, 'Forget')); })); }; draw(); sheet('Remembered streamers', box);
}
function settings() {
  const sm = h('input', { type: 'checkbox', id: 'sm', checked: ls.get('ll.small', false), onchange: e => ls.set('ll.small', e.target.checked) });
  const q = book.tally, kn = Object.keys(book.known).length;
  const d = sheet('Settings', [h('div', { class: 'row' }, h('div', {}, h('strong', {}, 'About you'), h('span', {}, mine() || 'Not set')), h('button', { type: 'button', class: 'btn quiet', onclick: () => { d.close(); about(); } }, mine() ? 'Change' : 'Set')),
    h('div', { class: 'row' }, h('label', { for: 'sm' }, h('strong', {}, 'Use less data'), h('span', {}, 'Smaller previews. Slightly less reliable on blurry streams.')), sm),
    h('div', { class: 'row' }, h('div', {}, h('strong', {}, 'Twitch'), h('span', {}, twitch.connected ? 'Connected' : 'Not connected')), h('button', { type: 'button', class: 'btn quiet', onclick: () => { d.close(); if (twitch.connected) { twitch.disconnect(); stop(); S.view = 'edit'; render(); } else connect(); } }, twitch.connected ? 'Disconnect' : 'Connect')), twitch.clientId ? h('div', { class: 'row' }, h('div', {}, h('strong', {}, 'Client ID'), h('span', {}, twitch.clientId)), h('button', { type: 'button', class: 'btn quiet', onclick: () => { d.close(); twitch.clientId = ''; stop(); S.view = 'edit'; render(); connect(); } }, 'Change')) : null,
    h('div', { class: 'row' }, h('div', {}, h('strong', {}, 'Remembered streamers'), h('span', {}, kn ? `${kn}, checked first when live` : 'None yet')), h('button', { type: 'button', class: 'btn quiet', onclick: () => { d.close(); people(); } }, 'Show')),
    q.right + q.wrong ? h('div', { class: 'row' }, h('div', {}, h('strong', {}, 'Your answers'), h('span', {}, `${q.right} right, ${q.wrong} wrong.${q.n ? ` The app gave these ${Math.round(q.said * 100)}% on average; ${Math.round(q.was * 100)}% were right.` : ''}${q.n && q.n < 20 ? ' Too few to judge yet.' : ''}`))) : null,
    h('p', { class: 'hint' }, 'Everything runs on this phone. Photos are never uploaded. Watching an opponent’s live stream to gain an advantage is stream sniping, which can get you reported.'), h('p', { class: 'hint' }, `Version ${VERSION}. Agents known: ${S.assets.icons.length}. Maps known: ${S.assets.maps.length}. ${S.assets.fresh ? 'Up to date.' : 'Using built-in data.'} Unofficial fan tool, not endorsed by Riot Games or Twitch. Agent images come from valorant-api.com.`)]);
}

/* ---------- start ---------- */
(async () => {
  $('#gear').addEventListener('click', settings); S.assets = await loadAssets();
  const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)); S.pool = new Pool(WORKER, n); await S.pool.all('init', { icons: S.assets.icons, extra: S.assets.extra }); restore(); render(); document.body.classList.add('ready');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.scan && S.scan.running && S.view === 'scan') awake(true); });
  setInterval(() => { if (S.view === 'scan' && S.scan && S.scan.running) soon(); }, 5000); window.__ll = S;
})().catch(e => { console.error(e); $('#app').replaceChildren(h('p', { class: 'err' }, 'LobbyLens could not start: ' + e.message)); });
