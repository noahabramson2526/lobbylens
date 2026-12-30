// Decides whether a stream shows the player's match.
//
// NO    only when a clearly read agent is not on the board for that side. Two living players are enough for a no.
// YES   from a look at which nobody is visibly dead: every visible agent is on the board, players covered by an
//       overlay are left out of the count, and at least six agents agree in total. Looks with dead players can add up
//       to a yes only once all ten agents have been seen, or when the same places stay empty round after round
//       (then something on the stream covers them).
//       One whole team is only a last resort (`last`): all five of a side read in one look and on the board as one team,
//       while the other side stays completely covered at several looks over a minute. Dead players do not count as
//       covered, they are back next round. Popular teams repeat (1 in 428 pairs of real teams). Two and three never count.
// OPEN  everything else: too few agents yet, or only looks at which somebody was already dead.
// Score, match time and map never decide; they only move the confidence. Anything below SHOW is kept out of the results
// but stays under watch. 20% was the best cutoff in simulated searches of 2,800 streams, see TESTING.md.
//
// Agents are indices into the agent list. A target is {teams:[[..],[..]], sure:[[..],[..]], map, mapSure, t0, score, t0Sure};
// team 0 is the player's own. sure (optional) marks which board agents are certain; a doubtful one can support a match
// but the agent actually seen in its place never counts against it.

export const MIN_MATCHED = 6;
export const SHOW = .2;
/** How many more agents the board needs before a search makes sense. */
export const missing = teams => Math.max(0, MIN_MATCHED - teams.flat().filter(x => x != null).length);
/** Only one whole team is known: a search is possible, but much less certain. */
export const teamOnly = teams => missing(teams) > 0 && teams.some(t => t.length === 5 && t.every(x => x != null));
// Prior probability that an arbitrary live VALORANT stream is in this very match (region, rank and time already
// make most streams impossible, but there are still thousands of simultaneous matches).
const PRIOR = 1 / 3000;
// Shortest plausible round (buy phase + action + round end), in seconds.
export const MIN_ROUND = 50;

/** Everything seen so far in the match a stream is showing. */
export class Track {
  constructor() { this.reset(); this.frames = 0; this.hud = 0; this.last = 0; this.low = 0; }
  reset() { this.own = new Map(); this.foe = new Map(); this.score = null; this.scoreT = 0; this.map = null; this.since = 0; this.seen = 0; this.full = null; this.peak = null; this.team = [null, null]; this.cover = [null, null]; this.rounds = new Set(); this.view = null; this.low = 0; }
  /** obs: result of readHud, t: capture time in ms. */
  add(obs, t) {
    this.frames++; this.last = t; if (!obs) return; this.hud++;
    const whole = side => side.filter(a => !a.part), clash = (m, side) => { const s = new Set(); for (const [k, v] of m) if (v.sure) s.add(k); for (const a of whole(side)) if (a.sure) s.add(a.agent); return s.size > 5; };
    // a new match started: a side would need a sixth agent, or the score went backwards twice in a row (one misread digit is not enough)
    const lower = this.score && obs.score && (obs.score[0] < this.score[0] || obs.score[1] < this.score[1]); this.low = lower ? this.low + 1 : obs.score ? 0 : this.low;
    if (clash(this.own, obs.left) || clash(this.foe, obs.right) || this.low >= 2) { const { frames, hud, last } = this; this.reset(); Object.assign(this, { frames, hud, last }); }
    if (!this.since) this.since = t; this.seen++;
    for (const [m, side] of [[this.own, obs.left], [this.foe, obs.right]]) for (const a of side) {
      const e = m.get(a.agent) || { n: 0, sure: false, q: 0 }; e.n++; if (!a.part) { e.w = (e.w || 0) + 1; e.sure = e.sure || a.sure || e.w >= 2; } e.q = Math.max(e.q, a.score); m.set(a.agent, e);
    }
    [obs.left, obs.right].forEach((side, s) => { if (side.length === 5) this.team[s] = side.map(a => a.agent); }); // a whole team at one look
    // cover[s]: looks at which side s was read whole while the other one was completely covered
    [obs.left, obs.right].forEach((side, s) => { if (side.length === 5 && (obs.hidden || [0, 0])[1 - s] === 5) { const c = this.cover[s] = this.cover[s] || { n: 0, from: t }; c.n++; c.to = t; } });
    if (obs.score && !this.low) { this.score = obs.score; this.scoreT = t; this.rounds.add(obs.score.join()); }
    const n = obs.left.length + obs.right.length; this.view = { n, dead: obs.dead || [0, 0], hidden: obs.hidden || [0, 0], clean: !!obs.clean, t };
    const look = { n, hidden: obs.hidden || [0, 0], t, own: obs.left.map(a => a.agent), foe: obs.right.map(a => a.agent) };
    if (obs.clean && (!this.full || n >= this.full.n)) this.full = look; if (!this.peak || n >= this.peak.n) this.peak = look;
  }
}

/** Agent popularity, learned while scanning; used to judge how surprising a coincidence would be. */
export class Popularity {
  /** start: optional per-agent pick rates measured on real streams; unknown agents start at 0.2 */
  constructor(K, start) { this.n = 40; this.c = Float64Array.from({ length: K }, (_, i) => 40 * (start && start[i] || .2)); }
  add(agents) { if (agents.size === 5) { this.n++; for (const a of agents.keys()) this.c[a]++; } }
  p(a) { return Math.min(.75, Math.max(.05, this.c[a] / this.n)); }
}

/** The look that may decide a yes: the best one with nobody dead, or after four rounds the fullest one (places still empty by then are covered). */
const decisive = tr => tr.full || (tr.seen >= 12 && (tr.rounds.size >= 4 || tr.last - tr.since > 480000) ? tr.peak : null);

function orient(tr, best, A, B, pop, sA, sB) {
  const r = { matched: 0, hard: [], soft: [], hits: [[], []], logLR: 0, full: 0, whole: [] };
  for (const [s, seen, team, sure, whole] of [[0, tr.own, A, sA, best && best.own], [1, tr.foe, B, sB, best && best.foe]]) {
    const known = team.filter(x => x != null), free = 5 - known.length; let extra = [];
    for (const [a, e] of seen) if (known.includes(a)) { r.matched++; r.hits[s].push(a); r.logLR -= 1.05 * Math.log(pop.p(a)); /* >1: five picks per team exclude each other; checked against 24,000 real mismatched comparisons */ } else extra.push([a, e]);
    if (whole) r.full += whole.filter(a => known.includes(a)).length;
    if (!free && tr.team[s] && tr.team[s].every(a => known.includes(a))) r.whole.push(s);
    let doubt = sure ? team.filter((x, i) => x != null && !sure[i] && !seen.has(x)).length : 0;
    extra.sort((x, y) => y[1].sure - x[1].sure || y[1].q - x[1].q); extra = extra.slice(free); // unknown board places absorb the clearest agents first
    for (const [a, e] of extra) if (!e.sure) r.soft.push(a); else if (doubt > 0) { doubt--; r.soft.push(a); } else r.hard.push(a);
  }
  return r;
}

/** How well a displayed score fits the match time: {fit, why, weight}. Only used for confidence. */
export function scoreCheck(target, score, t, swapped) {
  if (!score || !target.t0) return { fit: null, weight: 0 };
  const el = (t - target.t0) / 1000, slack = target.t0Sure ? 30 : 240, R = score[0] + score[1];
  const base = target.score ? (swapped ? [target.score[1], target.score[0]] : target.score) : [0, 0];
  const most = base[0] + base[1] + Math.max(0, Math.floor((el + slack) / MIN_ROUND)) + 1;
  if (R > most) return { fit: false, why: 'ahead', weight: -3.5 };
  if (target.score && (score[0] > base[0] + (el + slack) / MIN_ROUND + 1 || score[1] > base[1] + (el + slack) / MIN_ROUND + 1)) return { fit: false, why: 'score', weight: -3 };
  // stream delay can make a broadcast lag, so being behind only counts when it is extreme
  const expect = base[0] + base[1] + el / 105;
  if (expect - R > 9) return { fit: false, why: 'behind', weight: -3 };
  const width = Math.max(2, Math.min(24, most - Math.max(0, expect - 5))); // share of arbitrary matches that would also fit
  return { fit: true, weight: expect - R > 5 ? -.7 : Math.log(24 / width) };
}

/** extra: log weight from what is known about the streamer (fit.js); like score, time and map it only moves the percentage.
 *  Evaluate one stream. status: match (yes) | open | conflict (no) | none (no HUD seen yet) */
export function evaluate(target, tr, pop, nMaps = 7, extra = 0) {
  if (!tr.own.size && !tr.foe.size) return { status: 'none', matched: 0, p: 0 };
  const [A, B] = target.teams, [sA, sB] = target.sure || [], best = decisive(tr), n = orient(tr, best, A, B, pop, sA, sB), s = orient(tr, best, B, A, pop, sB, sA), key = x => x.matched - 3 * x.hard.length - x.soft.length;
  const swapped = key(s) > key(n), r = swapped ? s : n; let lr = r.logLR - Math.LN2; // two orientations were tried
  lr += extra - 1.6 * r.soft.length;
  let mapFit = null; const m = tr.map; if (m && target.map) { mapFit = m.name === target.map; const w = m.sure ? 1 : .5; lr += mapFit ? w * Math.log(nMaps) : -(m.sure ? (target.mapSure === false ? 1.6 : m.by === 'scene' ? 2.5 : 4) : .8); }
  const sc = scoreCheck(target, tr.score, tr.scoreT, swapped); lr += sc.weight;
  const o = Math.exp(Math.min(40, lr)) * PRIOR, p = o / (1 + o);
  const out = { matched: r.matched, hard: r.hard, soft: r.soft, hits: r.hits, swapped, p, score: tr.score, scoreFit: sc.fit, map: m, mapFit, seen: tr.seen, full: best, fullHit: r.full, view: tr.view, near: r.hard.length === 1 && r.matched >= 4 && ((tr.own.get(r.hard[0]) || tr.foe.get(r.hard[0])).n < 2), ahead: sc.why === 'ahead' };
  if (r.hard.length) return { ...out, status: 'conflict', p: 0 };
  const all = tr.own.size === 5 && tr.foe.size === 5 && !r.soft.length; // everybody has been seen over several looks
  const enough = r.matched >= MIN_MATCHED && (all || best && r.full >= Math.min(best.n - r.soft.length, MIN_MATCHED));
  const one = !enough && r.whole.length && !r.soft.length ? swapped ? 1 - r.whole[0] : r.whole[0] : null; // the board's team that was seen whole, when that is all there is
  const c = one === null ? null : tr.cover[r.whole[0]], far = one === null ? null : target.teams[1 - one];
  const last = one !== null && r.matched === 5 && (far.every(a => a == null) || !!c && c.n >= 3 && c.to - c.from >= 60000);
  return { ...out, all, one, last, covered: !!c, status: enough ? 'match' : 'open' };
}

export const label = p => p >= .9 ? 'Very likely' : p >= .6 ? 'Likely' : 'Possible';
