// Small worker pool. Network waits happen inside the workers, so each one runs several jobs at once.
export class Pool {
  constructor(src, n) { this.url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); this.w = Array.from({ length: n }, () => this._new()); this.p = new Map(); this.id = 0; }
  _new() { const w = new Worker(this.url); w.load = 0; w.at = Date.now(); w.onmessage = e => this._done(w, e.data); w.onerror = e => console.error('worker', e.message); return w; }
  _done(w, m) { w.at = Date.now(); const p = this.p.get(m.id); if (!p) return; this.p.delete(m.id); w.load--; m.err !== undefined ? p.no(new Error(m.err)) : p.ok(m.ok); }
  run(job, arg, worker) { const w = worker !== undefined ? this.w[worker % this.w.length] : this.w.reduce((a, b) => b.load < a.load ? b : a); w.load++; const id = ++this.id; return new Promise((ok, no) => { this.p.set(id, { ok, no, w }); if (job === 'init') this.first = arg; w.postMessage({ id, job, arg }); }); }
  /** Replace workers that have stopped answering (the phone may end them while the app is in the background). */
  repair() {
    this.w.forEach((w, i) => { if (!w.load || Date.now() - w.at < 30000) return; w.terminate(); this.w[i] = this._new(); if (this.first) this.run('init', this.first, i); for (const [id, p] of this.p) if (p.w === w) { this.p.delete(id); p.no(new Error('worker lost')); } });
  }
  all(job, arg) { return Promise.all(this.w.map((_, i) => this.run(job, arg, i))); }
}
