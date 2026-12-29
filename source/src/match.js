// Decides whether a stream shows the player's match, and how sure we are.
// Agents are indices into the agent list. A target is {teams:[[..],[..]], sure:[[..],[..]], map, mapSure, t0, score, t0Sure}; team 0 is the player's own.
// sure (optional) marks which target agents are certain; a doubtful one can support a match but never rule one out.

export const MIN_MATCHED = 6;
// Prior probability that an arbitrary live VALORANT stream is in this very match (region, rank and time already
// make most streams impossible, but there are still thousands of simultaneous matches).
const PRIOR = 1 / 3000;
// Shortest plausible round (buy phase + action + round end), in seconds.
const MIN_ROUND = 50;

/** Rolling evidence for one stream. */
export class Track {
  constructor() { this.reset(); this.frames = 0; this.hud = 0; this.last = 0; }
  reset() { this.own = new Map(); this.foe = new Map(); this.score = null; this.scoreT = 0; this.map = null; this.since = 0; this.seen = 0; }
  /** obs: {left,right,score} from readHud, t: capture time in ms. */
  add(obs, t) {
    this.frames++; this.last = t; if (!obs) return; this.hud++;
    // a new match started: the score went backwards or a side would need a sixth agent
    const lower = this.score && obs.score && (obs.score[0] < this.score[0] || obs.score[1] < this.score[1]);
    const merged = (m, side) => { const s = new Set(); for (const [k, v] of m) if (v.sure) s.add(k); for (const a of side) if (a.sure) s.add(a.agent); return s.size; };
    if (lower || merged(this.own, obs.left) > 5 || merged(this.foe, obs.right) > 5) { const f = this.frames, h = this.hud; this.reset(); this.frames = f; this.hud = h; }
    if (!this.since) this.since = t; this.seen++;
    for (const [m, side] of [[this.own, obs.left], [this.foe, obs.right]]) for (const a of side) {
      const e = m.get(a.agent) || { n: 0, sure: false, q: 0 }; e.n++; e.sure = e.sure || a.sure || e.n >= 2; e.q = Math.max(e.q, a.score); m.set(a.agent, e);
    }
    if (obs.score) { this.score = obs.score; this.scoreT = t; }
  }
}

/** Agent popularity, learned while scanning; used to judge how surprising a coincidence would be. */
export class Popularity {
  /** start: optional per-agent pick rates measured on real streams; unknown agents start at 0.2 */
  constructor(K, start) { this.n = 40; this.c = Float64Array.from({ length: K }, (_, i) => 40 * (start && start[i] || .2)); }
  add(agents) { if (agents.size === 5) { this.n++; for (const a of agents.keys()) this.c[a]++; } }
  p(a) { return Math.min(.75, Math.max(.05, this.c[a] / this.n)); }
}

function orient(tr, A, B, pop, sA, sB) {
  const r = { matched: 0, hard: [], soft: [], hits: [[], []], logLR: 0 };
  for (const [s, seen, team, sure] of [[0, tr.own, A, sA], [1, tr.foe, B, sB]]) {
    const known = team.filter(x => x != null), free = 5 - known.length; let extra = [];
    for (const [a, e] of seen) if (known.includes(a)) { r.matched++; r.hits[s].push(a); r.logLR -= 1.05 * Math.log(pop.p(a)); /* >1: five picks per team exclude each other; checked against 24,000 real mismatched comparisons */ } else extra.push([a, e]);
    let doubt = sure ? team.filter((x, i) => x != null && !sure[i] && !seen.has(x)).length : 0;
    extra.sort((x, y) => y[1].sure - x[1].sure || y[1].q - x[1].q); extra = extra.slice(free); // unknown target slots absorb the clearest agents first
    for (const [a, e] of extra) if (!e.sure) r.soft.push(a); else if (doubt > 0) { doubt--; r.soft.push(a); } else r.hard.push(a);
  }
  return r;
}

/** Is a displayed score possible at capture time t? Returns {ok, why, weight}. */
export function scoreCheck(target, score, t, swapped) {
  if (!score || !target.t0) return { ok: true, weight: 0 };
  const el = (t - target.t0) / 1000, slack = target.t0Sure ? 30 : 240, R = score[0] + score[1];
  const base = target.score ? (swapped ? [target.score[1], target.score[0]] : target.score) : [0, 0];
  const most = base[0] + base[1] + Math.max(0, Math.floor((el + slack) / MIN_ROUND)) + 1;
  if (R > most) return { ok: false, why: 'ahead' };
  if (target.score && (score[0] > base[0] + (el + slack) / MIN_ROUND + 1 || score[1] > base[1] + (el + slack) / MIN_ROUND + 1)) return { ok: false, why: 'score' };
  // stream delay can make a broadcast lag, so being behind only counts when it is extreme
  const expect = base[0] + base[1] + el / 105;
  if (expect - R > 9) return { ok: false, why: 'behind' };
  const width = Math.max(2, Math.min(24, most - Math.max(0, expect - 5))); // share of arbitrary matches that would also fit
  return { ok: true, weight: expect - R > 5 ? -.7 : Math.log(24 / width) };
}

/** Evaluate one stream. status: match | partial | conflict | none */
export function evaluate(target, tr, pop, nMaps = 7) {
  if (!tr.own.size && !tr.foe.size) return { status: 'none', matched: 0, p: 0 };
  const [A, B] = target.teams, [sA, sB] = target.sure || [], n = orient(tr, A, B, pop, sA, sB), s = orient(tr, B, A, pop, sB, sA), key = x => x.matched - 3 * x.hard.length - x.soft.length;
  const swapped = key(s) > key(n), r = swapped ? s : n, reasons = [];
  let conflict = r.hard.length ? 'agents' : null, lr = r.logLR - Math.LN2; // two orientations were tried
  lr -= 1.6 * r.soft.length;
  if (tr.map && target.map) { if (tr.map.name === target.map) lr += Math.log(nMaps); else if (tr.map.sure && target.mapSure !== false) conflict = conflict || 'map'; else lr -= tr.map.sure ? 1.6 : .5; }
  const sc = scoreCheck(target, tr.score, tr.scoreT, swapped); if (!sc.ok) conflict = conflict || sc.why; else lr += sc.weight;
  const o = Math.exp(Math.min(40, lr)) * PRIOR, p = o / (1 + o);
  const out = { matched: r.matched, hard: r.hard, soft: r.soft, hits: r.hits, swapped, p, score: tr.score, map: tr.map, seen: tr.seen, near: r.hard.length === 1 && r.matched >= 6, ahead: sc.why === 'ahead' };
  if (conflict) return { ...out, status: 'conflict', conflict, p: 0 };
  return { ...out, status: r.matched >= MIN_MATCHED ? 'match' : 'partial' };
}

export const label = p => p >= .9 ? 'Very likely' : p >= .6 ? 'Likely' : p >= .25 ? 'Possible' : 'Weak';
