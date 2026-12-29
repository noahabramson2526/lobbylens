// Feature extraction for train_scene.py, using the app's own code. usage: node scene_features.mjs in.bin count out.bin
import fs from 'fs'; import { features, W, H } from '../src/scene.js';
const [, , inp, n, out] = process.argv, b = fs.readFileSync(inp), N = +n, S = W * H * 3, rows = []; let dim = 0;
for (let i = 0; i < N; i++) { const f = features(b.subarray(i * S, i * S + S)); rows.push(f); if (f) dim = f.length; }
const o = new Float32Array(N * dim).fill(NaN); rows.forEach((f, i) => { if (f) o.set(f, i * dim); }); fs.writeFileSync(out, Buffer.from(o.buffer)); console.log(N, dim);
