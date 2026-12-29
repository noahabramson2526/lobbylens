#!/usr/bin/env python3
"""Retrain the scenery check (src/scenedata.js), for example after a map rotation or a map rework.

Put game frames (full 16:9 pictures, any size) into  frames/<Map>/<streamer>/<match>/*.png|jpg  and run
    python3 tools/train_scene.py frames
Needs numpy, opencv-python, scikit-learn and Node. About ten matches from different streamers per map are needed
before a map may be declared sure (list SOLID below); maps with fewer only teach the model what it does not know.
"""
import base64, glob, json, os, subprocess, sys, warnings
import cv2, numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

SOLID_MATCHES, CLIP, LOOKS, LEAD, SLOPE, C, RARE = 7, 3, 3, 5, .4, .01, .35
warnings.filterwarnings('ignore'); here = os.path.dirname(os.path.abspath(__file__)); X, Y, G, S = [], [], [], []
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*', '*', '*', '*'))):
    im = cv2.imread(f); m, g, s = f.split(os.sep)[-4:-1]
    if im is not None: X.append(cv2.resize(im, (160, 90), interpolation=cv2.INTER_AREA)[:, :, ::-1]); Y.append(m); G.append(g); S.append(m + '/' + g + '/' + s)
X, Y, G, S = map(np.array, (X, Y, G, S)); ALL = sorted(set(Y.tolist())); n = {m: len({s for s, y in zip(S, Y) if y == m}) for m in ALL}; SOLID = [m for m in ALL if n[m] >= SOLID_MATCHES]
print(len(X), 'frames; matches per map', n, '; may be declared sure:', SOLID)

def feat(x):
    x.astype(np.uint8).tofile('/tmp/scene_in.bin'); subprocess.run(['node', os.path.join(here, 'scene_features.mjs'), '/tmp/scene_in.bin', str(len(x)), '/tmp/scene_out.bin'], check=True, stdout=subprocess.DEVNULL)
    return np.fromfile('/tmp/scene_out.bin', np.float32).reshape(len(x), -1)
def aug(x, seed):  # other monitors, game settings and stream filters
    r = np.random.default_rng(seed); f = x.astype(np.float32); k = len(x); g = f @ np.array([.299, .587, .114], np.float32); u = lambda a, b: r.uniform(a, b, k)[:, None, None, None]
    sat, br, off, wb = u(.75, 1.35), u(.82, 1.2), u(-10, 10), 1 + r.normal(0, .03, (k, 3))[:, None, None, :]
    return ((g[..., None] + (f - g[..., None]) * sat) * br * wb + off).clip(0, 255).astype(np.uint8)
F = feat(X); FA = [feat(aug(X, i)) for i in range(3)]; good = ~np.isnan(F[:, 0])
def fit(tr):
    f = np.concatenate([F[tr]] + [a[tr] for a in FA]); y = np.concatenate([Y[tr]] * 4); s = np.concatenate([S[tr]] * 4); k = ~np.isnan(f[:, 0]); f, y, s = f[k], y[k], s[k]
    c = {q: (s == q).sum() for q in set(s)}; w = np.array([c[q] ** -.5 for q in s]); t = {m: w[y == m].sum() for m in set(y)}; w = np.array([a / t[m] * (1 if m in SOLID else RARE) for a, m in zip(w, y)]); w *= len(w) / w.sum()
    mu = f.mean(0); sd = 1 / (f.std(0) + .02); return mu, sd, LogisticRegression(C=C, max_iter=4000).fit((f - mu) * sd, y, sample_weight=w)
P = np.full((len(Y), len(ALL)), -12.)  # leave-streamer-out check
for tr, te in GroupKFold(min(12, len(set(G)))).split(X, Y, G):
    mu, sd, c = fit(tr); t = te[good[te]]
    if len(t):
        q = c.predict_log_proba((F[t] - mu) * sd)
        for i, m in enumerate(c.classes_): P[t, ALL.index(m)] = q[:, i]
sure, wrong = 0, []
for s in sorted(set(S)):
    p = P[(S == s) & good]
    for k in range(LOOKS, len(p) + 1):
        z = np.maximum(p[:k], -CLIP).sum(0); o = np.argsort(z)[::-1]
        if ALL[o[0]] in SOLID and z[o[0]] - z[o[1]] >= LEAD + SLOPE * k: sure += 1; wrong += [f'{s} read as {ALL[o[0]]} after {k} looks'] if ALL[o[0]] != s.split('/')[0] else []; break
print(f'streamers left out: single frames {np.mean(np.array(ALL)[P[good].argmax(1)] == Y[good]):.1%} right; {sure} of {len(set(S))} matches declared sure, {len(wrong)} of them wrong', *wrong)
mu, sd, c = fit(np.arange(len(Y)))
def q(a): a = np.array(a, float).ravel(); s = float(np.abs(a).max() / 32000); return s, base64.b64encode(np.round(a / s).astype('<i2').tobytes()).decode()
w, m, d = q(c.coef_), q(mu), q(sd); K = len(c.classes_)
open(os.path.join(here, '..', 'src', 'scenedata.js'), 'w').write(
    "// Weights of the scenery check, written by tools/train_scene.py. Only colour and edge statistics; no images are stored.\n"
    "const un = (s, b) => { const t = atob(b), o = new Float32Array(t.length / 2); for (let i = 0; i < o.length; i++) { const v = t.charCodeAt(i * 2) | t.charCodeAt(i * 2 + 1) << 8; o[i] = (v > 32767 ? v - 65536 : v) * s; } return o; };\n"
    f"const flat = un({w[0]!r}, '{w[1]}'), n = flat.length / {K};\n"
    f"export const SCENE = {{ maps: {json.dumps([str(x) for x in c.classes_])}, mu: un({m[0]!r}, '{m[1]}'), sd: un({d[0]!r}, '{d[1]}'), w: Array.from({{ length: {K} }}, (_, k) => flat.subarray(k * n, k * n + n)), b: {json.dumps([round(float(b), 5) for b in c.intercept_])}, solid: {json.dumps([str(x) for x in SOLID])}, clip: {CLIP}, looks: {LOOKS}, lead: {LEAD}, slope: {SLOPE} }};\n")
print('src/scenedata.js written')
